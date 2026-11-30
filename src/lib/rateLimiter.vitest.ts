import { describe, it, expect, beforeEach } from 'vitest';
import { SlidingWindowRateLimiter } from './rateLimiter';

describe('SlidingWindowRateLimiter', () => {
  let limiter: SlidingWindowRateLimiter;

  beforeEach(() => {
    limiter = new SlidingWindowRateLimiter(3, 60_000);
  });

  it('allows requests up to the max limit', () => {
    expect(limiter.check('user-1').allowed).toBe(true);
    expect(limiter.check('user-1').allowed).toBe(true);
    expect(limiter.check('user-1').allowed).toBe(true);
  });

  it('blocks the request after limit is exceeded', () => {
    limiter.check('user-1');
    limiter.check('user-1');
    limiter.check('user-1');
    const result = limiter.check('user-1');
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('decrements remaining count with each request', () => {
    const r1 = limiter.check('user-1');
    expect(r1.remaining).toBe(2);
    const r2 = limiter.check('user-1');
    expect(r2.remaining).toBe(1);
    const r3 = limiter.check('user-1');
    expect(r3.remaining).toBe(0);
  });

  it('different keys do not interfere with each other', () => {
    limiter.check('user-a');
    limiter.check('user-a');
    limiter.check('user-a');
    // user-a is now blocked
    expect(limiter.check('user-a').allowed).toBe(false);
    // user-b should still be allowed
    expect(limiter.check('user-b').allowed).toBe(true);
  });

  it('clears all buckets with clear()', () => {
    limiter.check('user-1');
    limiter.check('user-1');
    limiter.check('user-1');
    limiter.clear();
    expect(limiter.check('user-1').allowed).toBe(true);
  });

  it('allows requests again after the window expires', () => {
    const now = Date.now();
    limiter.check('user-1', now);
    limiter.check('user-1', now);
    limiter.check('user-1', now);
    expect(limiter.check('user-1', now).allowed).toBe(false);

    // Simulate time passing beyond the 60s window
    const future = now + 61_000;
    expect(limiter.check('user-1', future).allowed).toBe(true);
  });

  it('prunes expired buckets and evicts oldest active bucket when maxBuckets is reached', () => {
    const capped = new SlidingWindowRateLimiter(2, 60_000, 2);
    const t0 = 1_000_000;
    capped.check('old-user', t0);
    capped.check('old-user', t0);
    capped.check('mid-user', t0 + 20_000);

    // At capacity (2), still within window -> adding third key evicts 'old-user'
    expect(capped.check('new-user', t0 + 30_000).allowed).toBe(true);
    expect(capped.check('old-user', t0 + 31_000).allowed).toBe(true);

    // Expired buckets are cleaned up when window elapses
    expect(capped.check('fresh-user', t0 + 200_000).allowed).toBe(true);
  });
});
