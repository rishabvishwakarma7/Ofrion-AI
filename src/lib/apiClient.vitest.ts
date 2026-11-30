import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiRequest, getMemorySessionToken, setMemorySessionToken } from './apiClient';

describe('apiClient', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    setMemorySessionToken(null);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    setMemorySessionToken(null);
  });

  it('stores session token in memory and attaches Bearer & JSON headers automatically', async () => {
    setMemorySessionToken('tok-secret-123');
    expect(getMemorySessionToken()).toBe('tok-secret-123');

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await apiRequest<{ ok: boolean }>('/api/workspace', {
      method: 'POST',
      body: JSON.stringify({ test: 1 }),
    });
    expect(result.ok).toBe(true);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer tok-secret-123');
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('throws parsed API error messages and fallback status messages on non-2xx responses', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Unauthorized action' }), { status: 403 })
    ) as unknown as typeof fetch;

    await expect(apiRequest('/api/offers')).rejects.toThrow('Unauthorized action');

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response('not json', { status: 500 })) as unknown as typeof fetch;
    await expect(apiRequest('/api/offers')).rejects.toThrow('Request failed (500)');
  });

  it('forwards external abort signals and surfaces timeout errors after 15s', async () => {
    vi.useFakeTimers();

    globalThis.fetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        if (init?.signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    }) as unknown as typeof fetch;

    const pending = apiRequest('/api/slow');
    const rejectionAssertion = expect(pending).rejects.toThrow('Request timed out. Please retry.');
    await vi.advanceTimersByTimeAsync(15000);
    await rejectionAssertion;

    const externalController = new AbortController();
    externalController.abort();
    await expect(
      apiRequest('/api/aborted', { signal: externalController.signal })
    ).rejects.toThrow();
  });
});
