import type {
  EmploymentOffer,
  OfferIntegrityCase,
  OfferIntegrityDiffField,
  OfferIntegrityExtractedFields,
  OfferIntegrityStatus,
} from '../types/offertrust';
import { sha256Hex } from './cryptoTrust.ts';
import { isOfferExpired } from './offerTrustValidation.ts';

export function parseStructuredOfferText(
  rawText: string,
  fallbackFileName: string
): OfferIntegrityExtractedFields {
  const lines = rawText.split(/\r?\n/).map((l) => l.trim());
  const text = lines.join('\n');

  const extractAfterLabel = (patterns: RegExp[]): string => {
    for (const pat of patterns) {
      const m = text.match(pat);
      if (m && m[1]) return m[1].trim();
    }
    return '';
  };

  const extractInr = (patterns: RegExp[]): number => {
    for (const pat of patterns) {
      const m = text.match(pat);
      if (m && m[1]) {
        const cleaned = m[1].replace(/[,\s]/g, '');
        const num = Number(cleaned);
        if (!Number.isNaN(num) && num > 0) {
          // Heuristic: if written like "22" or "28.5" next to LPA, convert to INR
          if (/lpa|lakhs/i.test(m[0]) && num < 500) {
            return Math.round(num * 100000);
          }
          return Math.round(num);
        }
      }
    }
    return 0;
  };

  const offerCode = extractAfterLabel([
    /Offer\s*(?:ID|Code|Ref(?:erence)?)\s*[:#-]\s*([A-Z0-9-]{6,40})/i,
    /(OFF-\d{4}-[A-Z0-9-]+-\d+)/i,
  ]);

  const companyName = extractAfterLabel([
    /Company\s*(?:Name)?\s*[:\-]\s*([^\n]+)/i,
    /Issued\s*By\s*[:\-]\s*([^\n]+)/i,
    /Organization\s*[:\-]\s*([^\n]+)/i,
  ]) || 'Unknown Organization';

  const candidateName = extractAfterLabel([
    /Candidate\s*(?:Name)?\s*[:\-]\s*([^\n]+)/i,
    /Dear\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)+)/,
  ]) || 'Unknown Candidate';

  const jobTitle = extractAfterLabel([
    /(?:Role|Position|Job\s*Title|Designation)\s*[:\-]\s*([^\n]+)/i,
  ]) || 'Software Engineer';

  const offerDate = extractAfterLabel([
    /(?:Offer\s*Date|Issued\s*On|Date)\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]+\s+\d{4})/i,
  ]);

  const joiningDate = extractAfterLabel([
    /(?:Joining\s*Date|Start\s*Date|DOJ)\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]+\s+\d{4})/i,
  ]);

  const totalCtcInr = extractInr([
    /(?:Total\s*CTC|Annual\s*CTC|CTC)\s*[:\-]\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)(?:\s*LPA)?/i,
  ]);

  const fixedSalaryInr = extractInr([
    /(?:Fixed\s*(?:Salary|Pay|Component)|Base\s*Salary)\s*[:\-]\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)(?:\s*LPA)?/i,
  ]);

  const variableSalaryInr = extractInr([
    /(?:Variable\s*(?:Salary|Pay|Bonus)?|Performance\s*Bonus)\s*[:\-]\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)(?:\s*LPA)?/i,
  ]);

  const joiningBonusInr = extractInr([
    /(?:Joining\s*Bonus|Sign-on\s*Bonus)\s*[:\-]\s*(?:INR|Rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)(?:\s*LPA)?/i,
  ]);

  const benefits =
    extractAfterLabel([/Benefits\s*[:\-]\s*([^\n]+)/i]) ||
    (fallbackFileName ? `Extracted from ${fallbackFileName}` : 'Standard benefits');

  return {
    companyName,
    candidateName,
    jobTitle,
    offerCode,
    offerDate,
    joiningDate,
    totalCtcInr,
    fixedSalaryInr,
    variableSalaryInr,
    joiningBonusInr,
    benefits,
    extractionConfidence: offerCode && totalCtcInr > 0 ? 0.91 : 0.74,
    extractionSource: 'structured-parser',
  };
}

function normStr(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export interface RunOfferIntegrityParams {
  caseId: string;
  submittedByUserId: string;
  submittedByName: string;
  fileName: string;
  rawBytesOrText: string | Buffer;
  extractedFields: OfferIntegrityExtractedFields;
  authoritativeOffers: EmploymentOffer[];
  existingCases: OfferIntegrityCase[];
}

export function runOfferIntegrityComparison(
  params: RunOfferIntegrityParams
): OfferIntegrityCase {
  const uploadedSha256 = sha256Hex(params.rawBytesOrText);
  const { extractedFields } = params;

  const matchedOffer = params.authoritativeOffers.find((offer) => {
    if (
      extractedFields.offerCode &&
      normStr(offer.offerCode) === normStr(extractedFields.offerCode)
    ) {
      return true;
    }
    return (
      normStr(offer.candidateName) === normStr(extractedFields.candidateName) &&
      normStr(offer.organizationName).includes(normStr(extractedFields.companyName).split(' ')[0] || '')
    );
  });

  const duplicateCases = params.existingCases.filter(
    (c) =>
      c.uploadedSha256 === uploadedSha256 ||
      (extractedFields.offerCode &&
        normStr(c.extractedFields.offerCode) === normStr(extractedFields.offerCode) &&
        c.submittedByUserId !== params.submittedByUserId)
  );

  const anomalyIndicators: string[] = [];
  const fieldDiffs: OfferIntegrityDiffField[] = [];
  let hashMatched = false;
  const offerExpired = matchedOffer ? isOfferExpired(matchedOffer.validUntil) : false;

  if (matchedOffer) {
    if (offerExpired) {
      anomalyIndicators.push(
        `Offer validity period expired on ${matchedOffer.validUntil}. Confirm renewed issuance with the employer before acting on this offer.`
      );
    }
    hashMatched = matchedOffer.documentHashSha256 === uploadedSha256;
    if (!hashMatched) {
      anomalyIndicators.push(
        'SHA-256 byte fingerprint differs from the authoritative issuer-signed offer document. (Note: re-exporting a PDF can alter hashes without tampering; inspect field comparisons below.)'
      );
    }

    const compareText = (
      field: string,
      label: string,
      sub: string,
      auth: string
    ): OfferIntegrityDiffField => {
      const same = normStr(sub) === normStr(auth);
      return {
        field,
        label,
        submittedValue: sub || '—',
        authoritativeValue: auth || '—',
        severity: same ? 'match' : 'critical_mismatch',
        explanation: same
          ? 'Matches authoritative issuer record.'
          : `Submitted value ("${sub || 'empty'}") differs from issuer record ("${auth}").`,
      };
    };

    const compareCurrency = (
      field: string,
      label: string,
      sub: number,
      auth: number
    ): OfferIntegrityDiffField => {
      const diff = sub - auth;
      const same = diff === 0;
      return {
        field,
        label,
        submittedValue: sub > 0 ? formatInr(sub) : 'Not detected',
        authoritativeValue: formatInr(auth),
        severity: same ? 'match' : Math.abs(diff) <= 5000 ? 'minor_variance' : 'critical_mismatch',
        explanation: same
          ? 'Exact INR amount matches signed issuer ledger.'
          : `Variance of ${diff > 0 ? '+' : ''}${formatInr(diff)} relative to issuer record.`,
      };
    };

    fieldDiffs.push(
      compareText('companyName', 'Issuing Organization', extractedFields.companyName, matchedOffer.organizationName),
      compareText('candidateName', 'Candidate Name', extractedFields.candidateName, matchedOffer.candidateName),
      compareText('jobTitle', 'Job Title', extractedFields.jobTitle, matchedOffer.jobTitle),
      compareCurrency('totalCtcInr', 'Total Annual CTC', extractedFields.totalCtcInr, matchedOffer.totalCtcInr),
      compareCurrency('fixedSalaryInr', 'Fixed Compensation', extractedFields.fixedSalaryInr, matchedOffer.fixedSalaryInr),
      compareCurrency('variableSalaryInr', 'Variable Pay', extractedFields.variableSalaryInr, matchedOffer.variableSalaryInr),
      compareText('joiningDate', 'Joining Date', extractedFields.joiningDate, matchedOffer.joiningDate)
    );

    const criticalMismatches = fieldDiffs.filter((d) => d.severity === 'critical_mismatch');
    if (criticalMismatches.length > 0) {
      anomalyIndicators.push(
        `${criticalMismatches.length} substantive field discrepancy(s) found vs. issuer record (${criticalMismatches.map((d) => d.label).join(', ')}).`
      );
    }
  } else {
    anomalyIndicators.push(
      'No matching authoritative issuer record found in OFRION registry. Request issuer confirmation before relying on this offer.'
    );
  }

  if (duplicateCases.length > 0) {
    anomalyIndicators.push(
      `Duplicate or cross-submission signal detected across ${duplicateCases.length} prior verification case(s).`
    );
  }

  let recommendedOutcome: OfferIntegrityStatus = 'Awaiting issuer';
  if (matchedOffer) {
    const hasCritical = fieldDiffs.some((d) => d.severity === 'critical_mismatch');
    if (offerExpired && !hasCritical) {
      recommendedOutcome = 'Expired';
    } else if (hashMatched && !hasCritical) {
      recommendedOutcome = 'Record-matched';
    } else if (!hasCritical && !hashMatched) {
      recommendedOutcome = 'AI-screened';
    } else {
      recommendedOutcome = 'Manual review';
    }
  }

  return {
    id: params.caseId,
    submittedByUserId: params.submittedByUserId,
    submittedByName: params.submittedByName,
    organizationId: matchedOffer?.organizationId,
    matchedOfferId: matchedOffer?.id,
    matchedOfferCode: matchedOffer?.offerCode,
    fileName: params.fileName,
    fileSizeBytes:
      typeof params.rawBytesOrText === 'string'
        ? Buffer.byteLength(params.rawBytesOrText, 'utf8')
        : params.rawBytesOrText.byteLength,
    uploadedSha256,
    authoritativeSha256: matchedOffer?.documentHashSha256,
    hashMatched,
    duplicateDetected: duplicateCases.length > 0,
    duplicateCaseIds: duplicateCases.map((c) => c.id),
    extractedFields,
    fieldDiffs,
    anomalyIndicators,
    recommendedOutcome,
    createdAt: new Date().toISOString(),
  };
}
