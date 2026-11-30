import { describe, it, expect } from 'vitest';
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
  'Joining Bonus: INR 1,00,000',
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
  validUntil: '2099-12-31',
  benefitsSummary: 'Health Insurance, ESOPs',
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

describe('offerIntegrity', () => {
  it('parses LPA shorthand and handles missing fields with sensible fallbacks', () => {
    const lpaParsed = parseStructuredOfferText(
      'Dear Riya Sen,\nCompany: RazorEdge Labs\nRole: Backend Engineer\nTotal CTC: 24.5 LPA\n',
      'razoredge.txt'
    );
    expect(lpaParsed.candidateName).toBe('Riya Sen');
    expect(lpaParsed.companyName).toBe('RazorEdge Labs');
    expect(lpaParsed.totalCtcInr).toBe(2450000);
    expect(lpaParsed.benefits).toContain('razoredge.txt');

    const minimal = parseStructuredOfferText('Unstructured note', '');
    expect(minimal.companyName).toBe('Unknown Organization');
    expect(minimal.candidateName).toBe('Unknown Candidate');
    expect(minimal.extractionConfidence).toBe(0.74);
  });

  it('returns Record-matched when SHA-256 and all fields match', () => {
    const extracted = parseStructuredOfferText(canonicalText, 'acme.txt');
    const result = runOfferIntegrityComparison({
      caseId: 'case-1',
      submittedByUserId: 'user-vikram',
      submittedByName: 'Vikram Rao',
      fileName: 'acme.txt',
      rawBytesOrText: canonicalText,
      extractedFields: extracted,
      authoritativeOffers: [baseOffer],
      existingCases: [],
    });
    expect(result.hashMatched).toBe(true);
    expect(result.recommendedOutcome).toBe('Record-matched');
    expect(result.fieldDiffs.every((d) => d.severity === 'match')).toBe(true);
  });

  it('detects re-exported file (AI-screened), minor variance, and expired offers', () => {
    const reexported = canonicalText + '\n';
    const extracted = parseStructuredOfferText(reexported, 'reexport.pdf');
    const reexportRes = runOfferIntegrityComparison({
      caseId: 'case-reexp',
      submittedByUserId: 'user-vikram',
      submittedByName: 'Vikram Rao',
      fileName: 'reexport.pdf',
      rawBytesOrText: reexported,
      extractedFields: extracted,
      authoritativeOffers: [baseOffer],
      existingCases: [],
    });
    expect(reexportRes.hashMatched).toBe(false);
    expect(reexportRes.recommendedOutcome).toBe('AI-screened');

    const expiredOffer = { ...baseOffer, validUntil: '2020-01-01' };
    const expiredRes = runOfferIntegrityComparison({
      caseId: 'case-exp',
      submittedByUserId: 'user-vikram',
      submittedByName: 'Vikram Rao',
      fileName: 'acme.txt',
      rawBytesOrText: canonicalText,
      extractedFields: parseStructuredOfferText(canonicalText, 'acme.txt'),
      authoritativeOffers: [expiredOffer],
      existingCases: [],
    });
    expect(expiredRes.recommendedOutcome).toBe('Expired');
  });

  it('flags critical CTC tampering for Manual review and detects duplicate & unmatched offers', () => {
    const tampered = canonicalText.replace('INR 22,00,000', 'INR 29,50,000');
    const tamperedRes = runOfferIntegrityComparison({
      caseId: 'case-tamper',
      submittedByUserId: 'user-vikram',
      submittedByName: 'Vikram Rao',
      fileName: 'tampered.pdf',
      rawBytesOrText: tampered,
      extractedFields: parseStructuredOfferText(tampered, 'tampered.pdf'),
      authoritativeOffers: [baseOffer],
      existingCases: [],
    });
    expect(tamperedRes.recommendedOutcome).toBe('Manual review');
    expect(tamperedRes.fieldDiffs.find((d) => d.field === 'totalCtcInr')?.severity).toBe(
      'critical_mismatch'
    );

    const dupRes = runOfferIntegrityComparison({
      caseId: 'case-dup',
      submittedByUserId: 'user-other',
      submittedByName: 'Other HR',
      fileName: 'dup.pdf',
      rawBytesOrText: tampered,
      extractedFields: parseStructuredOfferText(tampered, 'dup.pdf'),
      authoritativeOffers: [baseOffer],
      existingCases: [tamperedRes],
    });
    expect(dupRes.duplicateDetected).toBe(true);

    const unmatched = runOfferIntegrityComparison({
      caseId: 'case-unmatched',
      submittedByUserId: 'user-vikram',
      submittedByName: 'Vikram Rao',
      fileName: 'ghost.txt',
      rawBytesOrText: 'Offer ID: OFF-9999-GHOST-1\nCompany: Ghost Corp',
      extractedFields: parseStructuredOfferText(
        'Offer ID: OFF-9999-GHOST-1\nCompany: Ghost Corp',
        'ghost.txt'
      ),
      authoritativeOffers: [baseOffer],
      existingCases: [],
    });
    expect(unmatched.recommendedOutcome).toBe('Awaiting issuer');
  });
});
