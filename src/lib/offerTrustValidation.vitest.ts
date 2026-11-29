import { describe, it, expect } from 'vitest';
import {
  isOfferExpired,
  sanitizeUploadFileName,
  toVerificationDisplayStatus,
  validateOfferUploadPayload,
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

  it('returns false when validUntil is undefined', () => {
    expect(isOfferExpired(undefined)).toBe(false);
  });

  it('returns false when validUntil is an empty string', () => {
    expect(isOfferExpired('')).toBe(false);
  });

  it('treats YYYY-MM-DD as valid through end of that day', () => {
    // A date in the past
    expect(isOfferExpired('2020-06-15')).toBe(true);
    // A date far in the future
    expect(isOfferExpired('2099-12-31')).toBe(false);
  });

  it('returns false for malformed date strings', () => {
    expect(isOfferExpired('not-a-date')).toBe(false);
  });
});

describe('sanitizeUploadFileName', () => {
  it('removes path traversal sequences', () => {
    expect(sanitizeUploadFileName('../../etc/passwd')).toBe('passwd');
  });

  it('handles Windows-style paths', () => {
    expect(sanitizeUploadFileName('C:\\Users\\attacker\\evil.pdf')).toBe('evil.pdf');
  });

  it('returns default name for empty/undefined input', () => {
    expect(sanitizeUploadFileName(undefined)).toBe('offer-document.txt');
    expect(sanitizeUploadFileName('')).toBe('offer-document.txt');
  });

  it('collapses multiple dots', () => {
    expect(sanitizeUploadFileName('fi...le.pdf')).toBe('fi.le.pdf');
  });
});

describe('toVerificationDisplayStatus', () => {
  it('returns Verified for Issuer-confirmed', () => {
    expect(toVerificationDisplayStatus('Issuer-confirmed')).toBe('Verified');
  });

  it('returns Verified for Record-matched', () => {
    expect(toVerificationDisplayStatus('Record-matched')).toBe('Verified');
  });

  it('returns Rejected for rejected status', () => {
    expect(toVerificationDisplayStatus('Rejected after investigation')).toBe('Rejected');
  });

  it('returns Expired when validUntil is past', () => {
    expect(toVerificationDisplayStatus('Issuer-confirmed', '2020-01-01')).toBe('Expired');
  });

  it('returns Expired when status is Expired', () => {
    expect(toVerificationDisplayStatus('Expired')).toBe('Expired');
  });

  it('returns Pending Verification for unresolved statuses', () => {
    expect(toVerificationDisplayStatus('AI-screened')).toBe('Pending Verification');
    expect(toVerificationDisplayStatus('Awaiting issuer')).toBe('Pending Verification');
  });
});

describe('validateOfferUploadPayload', () => {
  it('rejects empty text content', () => {
    const result = validateOfferUploadPayload({ fileName: 'offer.txt', textContent: '   ' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.statusCode).toBe(400);
  });

  it('rejects unsupported file extensions', () => {
    const result = validateOfferUploadPayload({ fileName: 'evil.exe', textContent: 'data' });
    expect(result.ok).toBe(false);
  });

  it('rejects oversized payloads', () => {
    const huge = 'A'.repeat(MAX_OFFER_UPLOAD_BYTES + 1);
    const result = validateOfferUploadPayload({ fileName: 'big.txt', textContent: huge });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.statusCode).toBe(413);
  });

  it('accepts a valid plain text offer', () => {
    const result = validateOfferUploadPayload({
      fileName: 'offer.txt',
      textContent: 'Offer ID: OFF-2026-TEST-0001\nSalary: 24 LPA',
    });
    expect(result.ok).toBe(true);
  });

  it('sanitizes the filename on success', () => {
    const result = validateOfferUploadPayload({
      fileName: '../../../sneaky-offer.txt',
      textContent: 'Offer ID: OFF-2026-TEST-0002',
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.sanitizedFileName).toBe('sneaky-offer.txt');
  });
});
