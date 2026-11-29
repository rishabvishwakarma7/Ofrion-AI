import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canTransitionOfferLifecycle,
  isOfferExpired,
  isValidEnumValue,
  MAX_OFFER_UPLOAD_BYTES,
  sanitizeUploadFileName,
  toVerificationDisplayStatus,
  validateOfferUploadPayload,
} from './offerTrustValidation';
import { SlidingWindowRateLimiter } from './rateLimiter';
import {
  parseStructuredOfferText,
  runOfferIntegrityComparison,
} from './offerIntegrity';
import { createInitialSeed } from '../server/seedData';

describe('OfferTrust Validation & Business Rules (Unit Tests)', () => {
  it('sanitizes filenames against path traversal and special characters', () => {
    assert.equal(sanitizeUploadFileName('../../etc/passwd'), 'passwd');
    assert.equal(sanitizeUploadFileName('C:\\fakepath\\..evil..offer.pdf'), 'evil.offer.pdf');
    assert.equal(sanitizeUploadFileName('...///'), 'offer-document.txt');
    assert.equal(sanitizeUploadFileName(undefined), 'offer-document.txt');
  });

  it('rejects empty, unsupported, malformed-base64, non-PDF magic, and oversized offer uploads', () => {
    const empty = validateOfferUploadPayload({ fileName: 'empty.txt', textContent: '   ' });
    assert.equal(empty.ok, false);
    if (!empty.ok) assert.equal(empty.statusCode, 400);

    const badExt = validateOfferUploadPayload({
      fileName: 'malware.exe',
      textContent: 'Offer ID: OFF-1',
    });
    assert.equal(badExt.ok, false);
    if (!badExt.ok) assert.equal(badExt.statusCode, 400);

    const badMime = validateOfferUploadPayload({
      fileName: 'offer.txt',
      textContent: 'Offer ID: OFF-1',
      mimeType: 'application/javascript',
    });
    assert.equal(badMime.ok, false);
    if (!badMime.ok) assert.equal(badMime.statusCode, 400);

    const badBase64 = validateOfferUploadPayload({
      fileName: 'offer.pdf',
      pdfBase64: '!!!not-valid-base64!!!',
      mimeType: 'application/pdf',
    });
    assert.equal(badBase64.ok, false);
    if (!badBase64.ok) assert.equal(badBase64.statusCode, 400);

    const fakePdf = validateOfferUploadPayload({
      fileName: 'fake.pdf',
      pdfBase64: Buffer.from('MZ executable masquerading as pdf').toString('base64'),
      mimeType: 'application/pdf',
    });
    assert.equal(fakePdf.ok, false);
    if (!fakePdf.ok) {
      assert.equal(fakePdf.statusCode, 400);
      assert.match(fakePdf.error, /%PDF/);
    }

    const hugeText = 'A'.repeat(MAX_OFFER_UPLOAD_BYTES + 16);
    const oversized = validateOfferUploadPayload({ fileName: 'huge.txt', textContent: hugeText });
    assert.equal(oversized.ok, false);
    if (!oversized.ok) assert.equal(oversized.statusCode, 413);

    const validPdf = validateOfferUploadPayload({
      fileName: '../clean-offer.pdf',
      pdfBase64: Buffer.from('%PDF-1.4\nOffer ID: OFF-2026-ACME-4092').toString('base64'),
      mimeType: 'application/pdf',
    });
    assert.equal(validPdf.ok, true);
    if (validPdf.ok) {
      assert.equal(validPdf.sanitizedFileName, 'clean-offer.pdf');
      assert.equal(validPdf.resolvedMimeType, 'application/pdf');
    }
  });

  it('evaluates offer expiry and maps integrity statuses to standard UI display categories', () => {
    const fixedNow = new Date('2026-12-15T12:00:00Z');
    assert.equal(isOfferExpired('2026-12-01', fixedNow), true);
    assert.equal(isOfferExpired('2026-12-15', fixedNow), false);
    assert.equal(isOfferExpired('2027-01-15', fixedNow), false);
    assert.equal(isOfferExpired('', fixedNow), false);

    assert.equal(toVerificationDisplayStatus('Record-matched'), 'Verified');
    assert.equal(toVerificationDisplayStatus('Issuer-confirmed'), 'Verified');
    assert.equal(toVerificationDisplayStatus('Manual review'), 'Pending Verification');
    assert.equal(toVerificationDisplayStatus('Awaiting issuer'), 'Pending Verification');
    assert.equal(toVerificationDisplayStatus('Rejected after investigation'), 'Rejected');
    assert.equal(toVerificationDisplayStatus('Expired'), 'Expired');
    assert.equal(
      toVerificationDisplayStatus('Record-matched', '2026-12-01', fixedNow),
      'Expired'
    );
  });

  it('enforces candidate and HR offer lifecycle state transitions and blocks expired/terminal mutations', () => {
    const now = new Date('2026-12-15T12:00:00Z');

    assert.equal(
      canTransitionOfferLifecycle('Offered', 'Accepted', 'candidate', '2027-01-01', now).allowed,
      true
    );
    assert.equal(
      canTransitionOfferLifecycle('Accepted', 'Joined', 'candidate', '2027-01-01', now).allowed,
      true
    );
    assert.equal(
      canTransitionOfferLifecycle('Offered', 'Declined', 'candidate', '2027-01-01', now).allowed,
      true
    );

    const expiredAccept = canTransitionOfferLifecycle(
      'Offered',
      'Accepted',
      'candidate',
      '2026-12-01',
      now
    );
    assert.equal(expiredAccept.allowed, false);
    if (!expiredAccept.allowed) assert.equal(expiredAccept.statusCode, 409);

    const terminalChange = canTransitionOfferLifecycle(
      'Joined',
      'Declined',
      'candidate',
      '2027-01-01',
      now
    );
    assert.equal(terminalChange.allowed, false);
    if (!terminalChange.allowed) assert.equal(terminalChange.statusCode, 409);

    const candWithdraw = canTransitionOfferLifecycle(
      'Offered',
      'Withdrawn',
      'candidate',
      '2027-01-01',
      now
    );
    assert.equal(candWithdraw.allowed, false);
    if (!candWithdraw.allowed) assert.equal(candWithdraw.statusCode, 403);

    assert.equal(
      canTransitionOfferLifecycle('Offered', 'Withdrawn', 'hr', '2027-01-01', now).allowed,
      true
    );
    const hrAccept = canTransitionOfferLifecycle('Offered', 'Accepted', 'hr', '2027-01-01', now);
    assert.equal(hrAccept.allowed, false);
    if (!hrAccept.allowed) assert.equal(hrAccept.statusCode, 403);
  });

  it('enforces sliding-window rate limits cleanly and resets after expiry', () => {
    let clock = 1_000_000;
    const limiter = new SlidingWindowRateLimiter(2, 10_000);

    const r1 = limiter.check('client-a', clock);
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);

    clock += 1000;
    const r2 = limiter.check('client-a', clock);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);

    clock += 1000;
    const r3 = limiter.check('client-a', clock);
    assert.equal(r3.allowed, false);
    assert.ok(r3.retryAfterSeconds >= 8);

    // Different client unaffected
    assert.equal(limiter.check('client-b', clock).allowed, true);

    // Window expires
    clock += 10_500;
    assert.equal(limiter.check('client-a', clock).allowed, true);
  });

  it('detects authentic, tampered, duplicate, and expired offers in forensic comparison', () => {
    const { db } = createInitialSeed();
    const seededOffer = db.offers[0];
    assert.ok(seededOffer);

    const tamperedText = [
      `Offer ID: ${seededOffer.offerCode}`,
      `Company: ${seededOffer.organizationName}`,
      `Candidate: ${seededOffer.candidateName}`,
      `Role: ${seededOffer.jobTitle}`,
      `Total CTC: INR 35,00,000`,
      `Fixed Salary: INR 32,00,000`,
    ].join('\n');

    const tamperedResult = runOfferIntegrityComparison({
      caseId: 'ic-test-tampered',
      submittedByUserId: 'user-priya',
      submittedByName: 'Priya Nair',
      fileName: 'tampered.txt',
      rawBytesOrText: tamperedText,
      extractedFields: parseStructuredOfferText(tamperedText, 'tampered.txt'),
      authoritativeOffers: db.offers,
      existingCases: [],
    });

    assert.equal(tamperedResult.recommendedOutcome, 'Manual review');
    assert.equal(tamperedResult.hashMatched, false);
    assert.ok(tamperedResult.fieldDiffs.some((d) => d.severity === 'critical_mismatch'));

    const dupText = [
      `Offer ID: ${seededOffer.offerCode}`,
      `Company: ${seededOffer.organizationName}`,
      `Candidate: ${seededOffer.candidateName}`,
      `Role: ${seededOffer.jobTitle}`,
      `Total CTC: INR ${seededOffer.totalCtcInr}`,
      `Fixed Salary: INR ${seededOffer.fixedSalaryInr}`,
    ].join('\n');

    const dupResult = runOfferIntegrityComparison({
      caseId: 'ic-test-dup',
      submittedByUserId: 'user-vikram',
      submittedByName: 'Vikram Rao',
      fileName: 'dup-check.txt',
      rawBytesOrText: dupText,
      extractedFields: parseStructuredOfferText(dupText, 'dup-check.txt'),
      authoritativeOffers: db.offers,
      existingCases: [tamperedResult],
    });
    assert.equal(dupResult.duplicateDetected, true);

    // Expired offer detection
    const expiredOffer = { ...seededOffer, validUntil: '2020-01-01' };
    const expiredText = expiredOffer.canonicalSummaryText;

    const expiredResult = runOfferIntegrityComparison({
      caseId: 'ic-test-expired',
      submittedByUserId: 'user-priya',
      submittedByName: 'Priya Nair',
      fileName: 'expired-match.txt',
      rawBytesOrText: expiredText,
      extractedFields: parseStructuredOfferText(expiredText, 'expired-match.txt'),
      authoritativeOffers: [expiredOffer],
      existingCases: [],
    });
    assert.equal(expiredResult.recommendedOutcome, 'Expired');
    assert.ok(expiredResult.anomalyIndicators.some((a) => /expired/i.test(a)));
  });

  it('validates strict enum membership', () => {
    assert.equal(isValidEnumValue('verified', ['pending', 'verified'] as const), true);
    assert.equal(isValidEnumValue('hacked', ['pending', 'verified'] as const), false);
  });
});
