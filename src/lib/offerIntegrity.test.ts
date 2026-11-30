import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256Hex } from './cryptoTrust';
import { parseStructuredOfferText, runOfferIntegrityComparison } from './offerIntegrity';
import type { EmploymentOffer } from '../types/offertrust';

const canonicalText = [
  'Offer ID: OFF-2026-ACME-4092',
  'Company: Acme FinTech India Pvt. Ltd.',
  'Candidate: Aarav Mehta',
  'Role: Senior Frontend Engineer',
  'Total CTC: INR 22,00,000',
  'Fixed Salary: INR 19,00,000',
  'Variable Salary: INR 2,00,000',
  'Joining Date: 2027-01-15',
].join('\n');

const baseOffer: EmploymentOffer = {
  id: 'offer-1',
  offerCode: 'OFF-2026-ACME-4092',
  organizationId: 'org-acme',
  organizationName: 'Acme FinTech India Pvt. Ltd.',
  candidateId: 'user-aarav',
  candidateName: 'Aarav Mehta',
  candidateEmail: 'aarav.mehta@example.in',
  jobTitle: 'Senior Frontend Engineer',
  department: 'Product Engineering',
  employmentType: 'Full-time',
  totalCtcInr: 2200000,
  fixedSalaryInr: 1900000,
  variableSalaryInr: 200000,
  joiningBonusInr: 100000,
  compensationBand: '₹20L – ₹25L CTC Band',
  issueDate: '2026-11-10',
  joiningDate: '2027-01-15',
  validUntil: '2026-12-15',
  benefitsSummary: 'Health Insurance, ESOPs, Hybrid Stipend',
  lifecycleStatus: 'Offered',
  integrityStatus: 'Issuer-confirmed',
  issuerId: 'user-priya',
  issuerName: 'Priya Nair',
  keyId: 'key-acme-v1',
  currentVersion: 1,
  documentHashSha256: sha256Hex(canonicalText),
  canonicalSummaryText: canonicalText,
  versions: [],
};

test('OfferIntegrity confirms exact Record-matched when SHA-256 and fields match', () => {
  const extracted = parseStructuredOfferText(canonicalText, 'acme-offer.txt');
  const result = runOfferIntegrityComparison({
    caseId: 'case-1',
    submittedByUserId: 'user-hr-2',
    submittedByName: 'Vikram Rao',
    fileName: 'acme-offer.txt',
    rawBytesOrText: canonicalText,
    extractedFields: extracted,
    authoritativeOffers: [baseOffer],
    existingCases: [],
  });

  assert.equal(result.hashMatched, true);
  assert.equal(result.recommendedOutcome, 'Record-matched');
  assert.equal(
    result.fieldDiffs.every((d) => d.severity === 'match'),
    true
  );
});

test('OfferIntegrity detects inflated CTC modification and recommends Manual review', () => {
  const tamperedText = canonicalText
    .replace('INR 22,00,000', 'INR 28,50,000')
    .replace('INR 19,00,000', 'INR 25,00,000');
  const extracted = parseStructuredOfferText(tamperedText, 'acme-offer-edited.pdf');

  const result = runOfferIntegrityComparison({
    caseId: 'case-2',
    submittedByUserId: 'user-hr-2',
    submittedByName: 'Vikram Rao',
    fileName: 'acme-offer-edited.pdf',
    rawBytesOrText: tamperedText,
    extractedFields: extracted,
    authoritativeOffers: [baseOffer],
    existingCases: [],
  });

  assert.equal(result.hashMatched, false);
  assert.equal(result.recommendedOutcome, 'Manual review');
  const ctcDiff = result.fieldDiffs.find((d) => d.field === 'totalCtcInr');
  assert.ok(ctcDiff);
  assert.equal(ctcDiff.severity, 'critical_mismatch');
});

test('OfferIntegrity flags duplicate offer submission and unverified external offer codes', () => {
  const extracted = parseStructuredOfferText(canonicalText, 'duplicate-offer.txt');
  const firstCase = runOfferIntegrityComparison({
    caseId: 'case-orig',
    submittedByUserId: 'user-hr-2',
    submittedByName: 'Vikram Rao',
    fileName: 'orig.txt',
    rawBytesOrText: canonicalText,
    extractedFields: extracted,
    authoritativeOffers: [baseOffer],
    existingCases: [],
  });

  const duplicateResult = runOfferIntegrityComparison({
    caseId: 'case-dup',
    submittedByUserId: 'user-hr-2',
    submittedByName: 'Vikram Rao',
    fileName: 'dup.txt',
    rawBytesOrText: canonicalText,
    extractedFields: extracted,
    authoritativeOffers: [baseOffer],
    existingCases: [firstCase],
  });
  assert.equal(duplicateResult.duplicateDetected, true);

  const spoofText = [
    'Offer ID: OFF-9999-FAKE-0001',
    'Company: Unknown Shell Corp',
    'Candidate: Aarav Mehta',
    'Role: Principal Architect',
    'Total CTC: INR 45,00,000',
    'Fixed Salary: INR 40,00,000',
  ].join('\n');
  const spoofExtracted = parseStructuredOfferText(spoofText, 'spoof.txt');
  const spoofResult = runOfferIntegrityComparison({
    caseId: 'case-spoof',
    submittedByUserId: 'user-hr-2',
    submittedByName: 'Vikram Rao',
    fileName: 'spoof.txt',
    rawBytesOrText: spoofText,
    extractedFields: spoofExtracted,
    authoritativeOffers: [baseOffer],
    existingCases: [],
  });
  assert.equal(spoofResult.hashMatched, false);
  assert.notEqual(spoofResult.recommendedOutcome, 'Record-matched');
});

