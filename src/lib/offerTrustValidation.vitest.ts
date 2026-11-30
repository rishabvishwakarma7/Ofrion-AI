import { describe, it, expect } from 'vitest';
import {
  isOfferExpired,
  sanitizeUploadFileName,
  getFileExtension,
  toVerificationDisplayStatus,
  validateOfferUploadPayload,
  canTransitionOfferLifecycle,
  isValidEnumValue,
  OFFER_LIFECYCLE_STATUSES,
  MAX_OFFER_UPLOAD_BYTES,
} from './offerTrustValidation';

describe('isOfferExpired', () => {
  it('returns false when validUntil is in the future', () => {
    const future = new Date(Date.now() + 86400000).toISOString();
    expect(isOfferExpired(future)).toBe(false);
  });

  it('returns true when validUntil is in the past', () => {
    expect(isOfferExpired('2020-01-01T00:00:00.000Z')).toBe(true);
  });

  it('returns false when validUntil is undefined or blank', () => {
    expect(isOfferExpired(undefined)).toBe(false);
    expect(isOfferExpired('   ')).toBe(false);
  });

  it('treats YYYY-MM-DD as valid through end of that day', () => {
    expect(isOfferExpired('2020-06-15')).toBe(true);
    expect(isOfferExpired('2099-12-31')).toBe(false);
  });

  it('returns false for malformed date strings', () => {
    expect(isOfferExpired('not-a-date')).toBe(false);
  });
});

describe('sanitizeUploadFileName & getFileExtension', () => {
  it('removes path traversal sequences and leading separators', () => {
    expect(sanitizeUploadFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeUploadFileName('...hidden.txt')).toBe('hidden.txt');
  });

  it('handles Windows-style paths and unsafe characters', () => {
    expect(sanitizeUploadFileName('C:\\Users\\attacker\\evil offer$1.pdf')).toBe('evil_offer_1.pdf');
  });

  it('returns default name for empty/undefined input', () => {
    expect(sanitizeUploadFileName(undefined)).toBe('offer-document.txt');
    expect(sanitizeUploadFileName('')).toBe('offer-document.txt');
  });

  it('collapses multiple dots and extracts lowercase extension', () => {
    expect(sanitizeUploadFileName('fi...le.PDF')).toBe('fi.le.PDF');
    expect(getFileExtension('document.PDF')).toBe('.pdf');
    expect(getFileExtension('noext')).toBe('');
  });
});

describe('toVerificationDisplayStatus', () => {
  it('maps statuses across Verified, Rejected, Expired, and Pending Verification', () => {
    expect(toVerificationDisplayStatus('Issuer-confirmed')).toBe('Verified');
    expect(toVerificationDisplayStatus('Record-matched')).toBe('Verified');
    expect(toVerificationDisplayStatus('Rejected after investigation')).toBe('Rejected');
    expect(toVerificationDisplayStatus('Issuer-confirmed', '2020-01-01')).toBe('Expired');
    expect(toVerificationDisplayStatus('Expired')).toBe('Expired');
    expect(toVerificationDisplayStatus('AI-screened')).toBe('Pending Verification');
    expect(toVerificationDisplayStatus('Awaiting issuer')).toBe('Pending Verification');
  });
});

describe('validateOfferUploadPayload', () => {
  it('rejects empty text and base64 inputs', () => {
    const result = validateOfferUploadPayload({ fileName: 'offer.txt', textContent: '   ' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.statusCode).toBe(400);
  });

  it('rejects unsupported file extensions and unsupported MIME types', () => {
    const badExt = validateOfferUploadPayload({ fileName: 'evil.exe', textContent: 'data' });
    expect(badExt.ok).toBe(false);
    if (!badExt.ok) expect(badExt.statusCode).toBe(400);

    const badMime = validateOfferUploadPayload({
      fileName: 'offer.txt',
      textContent: 'data',
      mimeType: 'application/x-msdownload',
    });
    expect(badMime.ok).toBe(false);
    if (!badMime.ok) expect(badMime.statusCode).toBe(400);
  });

  it('rejects oversized text payloads with 413', () => {
    const huge = 'A'.repeat(MAX_OFFER_UPLOAD_BYTES + 1);
    const result = validateOfferUploadPayload({ fileName: 'big.txt', textContent: huge });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.statusCode).toBe(413);
  });

  it('validates base64 PDFs, strips data URL prefixes, rejects spoofed PDF headers and bad base64', () => {
    const validPdf = Buffer.from('%PDF-1.4\noffer test content').toString('base64');
    const okPdf = validateOfferUploadPayload({
      fileName: 'offer.pdf',
      pdfBase64: `data:application/pdf;base64,${validPdf}`,
      mimeType: 'application/pdf',
    });
    expect(okPdf.ok).toBe(true);
    if (okPdf.ok) {
      expect(okPdf.resolvedMimeType).toBe('application/pdf');
      expect(Buffer.isBuffer(okPdf.rawBytesOrText)).toBe(true);
    }

    const fakePdf = Buffer.from('NOT-A-PDF-HEADER').toString('base64');
    const spoofRes = validateOfferUploadPayload({
      fileName: 'fake.pdf',
      pdfBase64: fakePdf,
      mimeType: 'application/pdf',
    });
    expect(spoofRes.ok).toBe(false);
    if (!spoofRes.ok) expect(spoofRes.statusCode).toBe(400);

    const invalidB64 = validateOfferUploadPayload({
      fileName: 'bad.png',
      pdfBase64: '!!!not-valid-base64!!!',
      mimeType: 'image/png',
    });
    expect(invalidB64.ok).toBe(false);

    const okImage = validateOfferUploadPayload({
      fileName: 'scan.png',
      pdfBase64: Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64'),
      mimeType: 'image/png',
    });
    expect(okImage.ok).toBe(true);
  });

  it('rejects oversized base64 uploads with 413', () => {
    const oversizedBuf = Buffer.alloc(MAX_OFFER_UPLOAD_BYTES + 4, 0x41);
    oversizedBuf.write('%PDF-', 0, 'ascii');
    const res = validateOfferUploadPayload({
      fileName: 'huge.pdf',
      pdfBase64: oversizedBuf.toString('base64'),
      mimeType: 'application/pdf',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.statusCode).toBe(413);
  });

  it('accepts valid plain text and sanitizes traversal paths', () => {
    const result = validateOfferUploadPayload({
      fileName: '../../../sneaky-offer.txt',
      textContent: 'Offer ID: OFF-2026-TEST-0002',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.sanitizedFileName).toBe('sneaky-offer.txt');
      expect(result.byteLength).toBeGreaterThan(0);
    }
  });
});

describe('canTransitionOfferLifecycle & isValidEnumValue', () => {
  const now = new Date('2026-11-15T12:00:00.000Z');

  it('rejects invalid target statuses and same-state transitions', () => {
    const invalid = canTransitionOfferLifecycle('Offered', 'Unknown' as never, 'candidate');
    expect(invalid.allowed).toBe(false);
    if (!invalid.allowed) expect(invalid.statusCode).toBe(400);

    const same = canTransitionOfferLifecycle('Offered', 'Offered', 'candidate');
    expect(same.allowed).toBe(false);
    if (!same.allowed) expect(same.statusCode).toBe(409);
  });

  it('blocks transitions out of terminal states', () => {
    for (const term of ['Withdrawn', 'Declined', 'Joined'] as const) {
      const res = canTransitionOfferLifecycle(term, 'Accepted', 'candidate');
      expect(res.allowed).toBe(false);
      if (!res.allowed) expect(res.statusCode).toBe(409);
    }
  });

  it('enforces candidate rules including expiry and prerequisite states', () => {
    expect(canTransitionOfferLifecycle('Offered', 'Withdrawn', 'candidate').allowed).toBe(false);
    expect(
      canTransitionOfferLifecycle('Offered', 'Accepted', 'candidate', '2026-11-01', now).allowed
    ).toBe(false);
    expect(
      canTransitionOfferLifecycle('Accepted', 'Declined', 'candidate', '2027-01-01', now).allowed
    ).toBe(false);
    expect(
      canTransitionOfferLifecycle('Offered', 'Joined', 'candidate', '2027-01-01', now).allowed
    ).toBe(false);

    expect(
      canTransitionOfferLifecycle('Offered', 'Accepted', 'candidate', '2027-01-01', now).allowed
    ).toBe(true);
    expect(
      canTransitionOfferLifecycle('Accepted', 'Joined', 'candidate', '2027-01-01', now).allowed
    ).toBe(true);
  });

  it('enforces HR, company_admin, and unauthorized role lifecycle rules', () => {
    expect(canTransitionOfferLifecycle('Offered', 'Accepted', 'hr').allowed).toBe(false);
    expect(canTransitionOfferLifecycle('Offered', 'Joined', 'hr').allowed).toBe(false);
    expect(canTransitionOfferLifecycle('Offered', 'Withdrawn', 'hr').allowed).toBe(true);
    expect(canTransitionOfferLifecycle('Accepted', 'Joined', 'company_admin').allowed).toBe(true);
    expect(canTransitionOfferLifecycle('Offered', 'Withdrawn', 'platform_admin').allowed).toBe(false);
  });

  it('validates enum membership safely', () => {
    expect(isValidEnumValue('Accepted', OFFER_LIFECYCLE_STATUSES)).toBe(true);
    expect(isValidEnumValue('Invalid', OFFER_LIFECYCLE_STATUSES)).toBe(false);
    expect(isValidEnumValue(42, OFFER_LIFECYCLE_STATUSES)).toBe(false);
  });
});
