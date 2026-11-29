/**
 * verifyEngine.ts
 *
 * Core offer-verification logic for the anonymous Offer Verification module.
 *
 * Responsibilities:
 * - Parse submitted document text or PDF bytes
 * - Match against OFRION's authoritative offer registry (read-only access)
 * - Verify company registry presence
 * - Verify recruiter authorization status
 * - Compute field-level diffs
 * - Produce a scored risk assessment
 *
 * This module has NO dependency on UserAccount, session tokens, or HTTP.
 * It only reads from the main OFRION DB (never writes to it).
 */

import crypto from 'node:crypto';
import { getDb } from './store';
import { parseStructuredOfferText } from '../lib/offerIntegrity';
import type {
  CompanyVerification,
  ExtractedOfferFields,
  FieldDiff,
  FraudIndicator,
  RecruiterVerification,
  RiskAssessment,
  RiskLevel,
  VerificationRecord,
} from './verifyStore';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function sha256(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function normStr(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

function formatInr(n: number): string {
  if (n <= 0) return 'Not detected';
  return `₹${n.toLocaleString('en-IN')}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Company verification (against OFRION org registry)
// ─────────────────────────────────────────────────────────────────────────────

function verifyCompany(companyNameSubmitted: string): CompanyVerification {
  const db = getDb();
  if (!companyNameSubmitted.trim()) {
    return {
      companyNameSubmitted,
      registrationIdFound: false,
      domainMatch: false,
      statusInRegistry: 'not_found',
      notes: 'No company name could be extracted from the submitted document.',
    };
  }

  const norm = normStr(companyNameSubmitted);
  const matched = db.organizations.find((o) => {
    const oNorm = normStr(o.name);
    // Fuzzy: either exact match, or submitted name contains org name first word
    const firstWord = oNorm.split(' ')[0];
    return oNorm === norm || norm.includes(firstWord);
  });

  if (!matched) {
    return {
      companyNameSubmitted,
      registrationIdFound: false,
      domainMatch: false,
      statusInRegistry: 'not_found',
      notes: `"${companyNameSubmitted}" was not found in the OFRION verified employer registry. This may indicate a spoofed company name, or the company may not yet be registered with OFRION.`,
    };
  }

  return {
    companyNameSubmitted,
    registrationIdFound: true,
    domainMatch: normStr(matched.name).includes(normStr(companyNameSubmitted).split(' ')[0]),
    statusInRegistry: matched.status === 'verified' ? 'verified' : 'pending',
    verifiedName: matched.name,
    verifiedDomain: matched.domain,
    notes:
      matched.status === 'verified'
        ? `Company name matches OFRION registry entry for "${matched.name}" (${matched.domain}). Registration verified.`
        : `Company "${matched.name}" is registered but not yet verified in OFRION (status: ${matched.status}).`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Recruiter / issuer verification
// ─────────────────────────────────────────────────────────────────────────────

function verifyRecruiter(
  companyVerification: CompanyVerification,
  extractedFields: ExtractedOfferFields
): RecruiterVerification {
  const db = getDb();

  if (companyVerification.statusInRegistry === 'not_found') {
    return {
      recruiterNameMentioned: 'Unknown',
      organizationMatch: false,
      authorizationStatus: 'unknown',
      notes: 'Cannot verify recruiter because the issuing company was not found in the registry.',
    };
  }

  // Find the organization
  const org = db.organizations.find(
    (o) => normStr(o.name).includes(normStr(extractedFields.companyName).split(' ')[0])
  );
  if (!org) {
    return {
      recruiterNameMentioned: 'Unknown',
      organizationMatch: false,
      authorizationStatus: 'unknown',
      notes: 'Organization record not found for recruiter authorization check.',
    };
  }

  // Check if any active issuer authorization exists for this org
  const activeAuths = db.issuerAuthorizations.filter(
    (a) => a.organizationId === org.id && a.status === 'active'
  );

  if (activeAuths.length === 0) {
    return {
      recruiterNameMentioned: org.authorizedRepName,
      organizationMatch: true,
      authorizationStatus: 'not_found',
      notes: `No active authorized signatories found for "${org.name}". The document may have been issued by an unauthorized party.`,
    };
  }

  return {
    recruiterNameMentioned: org.authorizedRepName,
    organizationMatch: true,
    authorizationStatus: 'authorized',
    notes: `${activeAuths.length} active authorized signator${activeAuths.length === 1 ? 'y' : 'ies'} confirmed for "${org.name}".`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Field-diff comparison (submitted vs. authoritative)
// ─────────────────────────────────────────────────────────────────────────────

function buildFieldDiffs(
  extracted: ExtractedOfferFields,
  authOffer: ReturnType<typeof getDb>['offers'][number] | null
): FieldDiff[] {
  if (!authOffer) {
    // No authoritative record — all fields unverifiable
    return [
      {
        field: 'authoritativeRecord',
        label: 'Authoritative Issuer Record',
        submittedValue: extracted.offerCode || '(not detected)',
        authoritativeValue: 'Not found in OFRION registry',
        severity: 'unverifiable',
        explanation:
          'No matching authoritative offer record found. The offer code or company name does not match any registered offer in OFRION. Request issuer confirmation directly.',
      },
    ];
  }

  const compareText = (
    field: string,
    label: string,
    sub: string,
    auth: string
  ): FieldDiff => {
    const same = normStr(sub || '') === normStr(auth || '');
    const empty = !sub.trim();
    return {
      field,
      label,
      submittedValue: sub || '—',
      authoritativeValue: auth || '—',
      severity: empty ? 'unverifiable' : same ? 'match' : 'critical_mismatch',
      explanation: empty
        ? `Could not extract "${label}" from the submitted document.`
        : same
        ? `Matches authoritative issuer record.`
        : `Submitted "${sub}" differs from issuer record "${auth}".`,
    };
  };

  const compareCurrency = (
    field: string,
    label: string,
    sub: number,
    auth: number
  ): FieldDiff => {
    const diff = sub - auth;
    const same = diff === 0;
    const empty = sub <= 0;
    return {
      field,
      label,
      submittedValue: empty ? 'Not detected' : formatInr(sub),
      authoritativeValue: formatInr(auth),
      severity: empty
        ? 'unverifiable'
        : same
        ? 'match'
        : Math.abs(diff) <= 5000
        ? 'minor_variance'
        : 'critical_mismatch',
      explanation: empty
        ? `Could not extract ${label} amount.`
        : same
        ? `Exact INR amount matches signed issuer ledger.`
        : `Variance of ${diff > 0 ? '+' : ''}${formatInr(diff)} relative to issuer record.`,
    };
  };

  return [
    compareText('companyName', 'Issuing Organization', extracted.companyName, authOffer.organizationName),
    compareText('candidateName', 'Candidate Name', extracted.candidateName, authOffer.candidateName),
    compareText('jobTitle', 'Job Title / Designation', extracted.jobTitle, authOffer.jobTitle),
    compareCurrency('totalCtcInr', 'Total Annual CTC', extracted.totalCtcInr, authOffer.totalCtcInr),
    compareCurrency('fixedSalaryInr', 'Fixed Compensation', extracted.fixedSalaryInr, authOffer.fixedSalaryInr),
    compareCurrency('variableSalaryInr', 'Variable Pay', extracted.variableSalaryInr, authOffer.variableSalaryInr),
    compareText('joiningDate', 'Joining Date', extracted.joiningDate, authOffer.joiningDate),
    compareText('offerCode', 'Offer Code / Reference ID', extracted.offerCode, authOffer.offerCode),
  ];
}

// ─────────────────────────────────────────────────────────────────────────────
// Fraud indicators
// ─────────────────────────────────────────────────────────────────────────────

function detectFraudIndicators(params: {
  extracted: ExtractedOfferFields;
  fieldDiffs: FieldDiff[];
  hashMatched: boolean;
  authOffer: ReturnType<typeof getDb>['offers'][number] | null;
  companyVerification: CompanyVerification;
  recruiterVerification: RecruiterVerification;
  duplicateDetected: boolean;
}): FraudIndicator[] {
  const indicators: FraudIndicator[] = [];
  const {
    extracted,
    fieldDiffs,
    hashMatched,
    authOffer,
    companyVerification,
    recruiterVerification,
    duplicateDetected,
  } = params;

  if (!authOffer) {
    indicators.push({
      type: 'NO_REGISTRY_MATCH',
      description:
        'No authoritative offer record found in OFRION for the submitted offer code and company name.',
      severity: 'warning',
    });
  }

  if (authOffer && !hashMatched) {
    indicators.push({
      type: 'FILE_HASH_MISMATCH',
      description:
        'The submitted document byte fingerprint (SHA-256) does not match the issuer-signed reference. Note: legitimate PDF re-exports can alter hashes; inspect field diffs below for substantive changes.',
      severity: 'warning',
    });
  }

  const criticalDiffs = fieldDiffs.filter((d) => d.severity === 'critical_mismatch');
  for (const diff of criticalDiffs) {
    indicators.push({
      type: `FIELD_MISMATCH_${diff.field.toUpperCase()}`,
      description: `${diff.label}: ${diff.explanation}`,
      severity: 'critical',
    });
  }

  if (companyVerification.statusInRegistry === 'not_found') {
    indicators.push({
      type: 'COMPANY_NOT_IN_REGISTRY',
      description: `The company name "${extracted.companyName}" is not present in the OFRION verified employer registry.`,
      severity: 'warning',
    });
  }

  if (companyVerification.statusInRegistry === 'pending') {
    indicators.push({
      type: 'COMPANY_UNVERIFIED',
      description: `"${companyVerification.verifiedName}" is registered with OFRION but has not yet been fully verified.`,
      severity: 'info',
    });
  }

  if (recruiterVerification.authorizationStatus === 'not_found') {
    indicators.push({
      type: 'NO_AUTHORIZED_SIGNATORY',
      description:
        'No active authorized HR signatory found for this organization. The document may have been issued outside the authorized channel.',
      severity: 'warning',
    });
  }

  if (recruiterVerification.authorizationStatus === 'revoked') {
    indicators.push({
      type: 'REVOKED_SIGNATORY',
      description: 'The signatory associated with this organization has had their authorization revoked.',
      severity: 'critical',
    });
  }

  if (duplicateDetected) {
    indicators.push({
      type: 'DUPLICATE_SUBMISSION',
      description:
        'This document has been submitted for verification previously in this session or matches another active record.',
      severity: 'warning',
    });
  }

  if (extracted.totalCtcInr > 0 && extracted.fixedSalaryInr > extracted.totalCtcInr) {
    indicators.push({
      type: 'INVALID_SALARY_ARITHMETIC',
      description:
        `Fixed salary (${formatInr(extracted.fixedSalaryInr)}) cannot exceed total CTC (${formatInr(extracted.totalCtcInr)}). This suggests data extraction error or document tampering.`,
      severity: 'warning',
    });
  }

  return indicators;
}

// ─────────────────────────────────────────────────────────────────────────────
// Risk scoring
// ─────────────────────────────────────────────────────────────────────────────

function computeRiskAssessment(params: {
  fieldDiffs: FieldDiff[];
  fraudIndicators: FraudIndicator[];
  hashMatched: boolean;
  authOffer: ReturnType<typeof getDb>['offers'][number] | null;
  companyVerification: CompanyVerification;
  recruiterVerification: RecruiterVerification;
  duplicateDetected: boolean;
}): RiskAssessment {
  const {
    fieldDiffs,
    fraudIndicators,
    hashMatched,
    authOffer,
    companyVerification,
    recruiterVerification,
    duplicateDetected,
  } = params;

  let score = 0;

  // No registry match is a significant risk signal
  if (!authOffer) score += 30;

  // Hash mismatch (non-zero because it could be PDF re-export, not necessarily fraud)
  if (authOffer && !hashMatched) score += 15;

  const criticalDiffs = fieldDiffs.filter((d) => d.severity === 'critical_mismatch');
  const minorDiffs = fieldDiffs.filter((d) => d.severity === 'minor_variance');

  score += criticalDiffs.length * 20;
  score += minorDiffs.length * 5;

  if (companyVerification.statusInRegistry === 'not_found') score += 15;
  if (companyVerification.statusInRegistry === 'pending') score += 5;
  if (recruiterVerification.authorizationStatus === 'not_found') score += 10;
  if (recruiterVerification.authorizationStatus === 'revoked') score += 25;
  if (duplicateDetected) score += 10;

  const criticalFraud = fraudIndicators.filter((f) => f.severity === 'critical').length;
  score += criticalFraud * 10;

  score = Math.min(100, score);

  const level: RiskLevel =
    score >= 70 ? 'critical' :
    score >= 45 ? 'high' :
    score >= 20 ? 'medium' :
    'low';

  let summary: string;
  if (score < 10 && authOffer && hashMatched) {
    summary = 'Document matches the authoritative issuer record exactly. All fields verified. Risk is minimal.';
  } else if (score < 20) {
    summary = 'Document broadly matches the issuer record. Minor or no discrepancies detected.';
  } else if (criticalDiffs.length > 0) {
    summary = `${criticalDiffs.length} substantive field discrepanc${criticalDiffs.length === 1 ? 'y' : 'ies'} found (${criticalDiffs.map((d) => d.label).join(', ')}). Manual investigation recommended.`;
  } else if (!authOffer) {
    summary = 'No matching issuer record found in OFRION registry. Cannot confirm authenticity without direct issuer verification.';
  } else {
    summary = `Risk score ${score}/100. ${fraudIndicators.length} signal(s) detected. Review the field comparison and anomaly indicators below.`;
  }

  return {
    overallScore: score,
    level,
    hashMatch: hashMatched,
    fieldMismatchCount: criticalDiffs.length + minorDiffs.length,
    criticalMismatchCount: criticalDiffs.length,
    duplicateDetected,
    companyVerified: companyVerification.statusInRegistry === 'verified',
    recruiterAuthorized: recruiterVerification.authorizationStatus === 'authorized',
    fraudIndicators,
    summary,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Main entry point
// ─────────────────────────────────────────────────────────────────────────────

export interface RunVerificationInput {
  verificationId: string;
  sessionId: string;
  fileName: string;
  fileBytes: Buffer;         // raw uploaded bytes (never persisted)
  mimeType: string;
  textContent?: string;      // extracted text (from PDF or plain text upload)
  extractedFields?: ExtractedOfferFields; // if Gemini already extracted
  existingDocumentSha256s: string[];  // from prior verifications in this session
}

export function runOfferVerification(input: RunVerificationInput): Omit<VerificationRecord, 'sessionId'> {
  const db = getDb();
  const documentSha256 = sha256(input.fileBytes);
  const now = new Date().toISOString();

  // ── 1. Field extraction ───────────────────────────────────────────────────
  const extracted: ExtractedOfferFields = input.extractedFields ??
    parseStructuredOfferText(input.textContent ?? '', input.fileName) as ExtractedOfferFields;

  // ── 2. Authoritative offer lookup ─────────────────────────────────────────
  const authOffer = db.offers.find((o) => {
    if (extracted.offerCode && normStr(o.offerCode) === normStr(extracted.offerCode)) return true;
    return (
      normStr(o.candidateName) === normStr(extracted.candidateName) &&
      extracted.companyName &&
      normStr(o.organizationName).includes(normStr(extracted.companyName).split(' ')[0])
    );
  }) ?? null;

  // ── 3. Hash comparison ────────────────────────────────────────────────────
  const hashMatched = !!authOffer && authOffer.documentHashSha256 === documentSha256;

  // ── 4. Duplicate detection (within session and globally) ──────────────────
  const duplicateDetected =
    input.existingDocumentSha256s.includes(documentSha256) ||
    db.integrityCases.some((c) => c.uploadedSha256 === documentSha256);

  const duplicateVerificationIds = input.existingDocumentSha256s.includes(documentSha256)
    ? ['previous-in-session']
    : [];

  // ── 5. Anomaly signals ────────────────────────────────────────────────────
  const anomalyIndicators: string[] = [];
  if (!authOffer) {
    anomalyIndicators.push(
      'No matching authoritative issuer record found in OFRION registry. Request issuer confirmation before relying on this offer.'
    );
  } else if (!hashMatched) {
    anomalyIndicators.push(
      'SHA-256 byte fingerprint differs from the authoritative issuer-signed offer document. Note: re-exporting a PDF can alter hashes without tampering; inspect field comparisons below.'
    );
  }
  if (duplicateDetected) {
    anomalyIndicators.push('Duplicate document hash detected — this file has been submitted before.');
  }

  // ── 6. Company & recruiter checks ─────────────────────────────────────────
  const companyVerification = verifyCompany(extracted.companyName);
  const recruiterVerification = verifyRecruiter(companyVerification, extracted);

  // ── 7. Field diffs ────────────────────────────────────────────────────────
  const fieldDiffs = buildFieldDiffs(extracted, authOffer);

  const criticalFieldDiffs = fieldDiffs.filter((d) => d.severity === 'critical_mismatch');
  if (criticalFieldDiffs.length > 0) {
    anomalyIndicators.push(
      `${criticalFieldDiffs.length} substantive field discrepanc${criticalFieldDiffs.length === 1 ? 'y' : 'ies'} found vs. issuer record (${criticalFieldDiffs.map((d) => d.label).join(', ')}).`
    );
  }

  // ── 8. Fraud indicators ───────────────────────────────────────────────────
  const fraudIndicators = detectFraudIndicators({
    extracted,
    fieldDiffs,
    hashMatched,
    authOffer,
    companyVerification,
    recruiterVerification,
    duplicateDetected,
  });

  // ── 9. Risk assessment ────────────────────────────────────────────────────
  const riskAssessment = computeRiskAssessment({
    fieldDiffs,
    fraudIndicators,
    hashMatched,
    authOffer,
    companyVerification,
    recruiterVerification,
    duplicateDetected,
  });

  return {
    id: input.verificationId,
    createdAt: now,
    updatedAt: now,
    status: 'complete',
    fileName: input.fileName,
    fileSizeBytes: input.fileBytes.byteLength,
    mimeType: input.mimeType,
    documentSha256,
    extractedFields: extracted,
    companyVerification,
    recruiterVerification,
    fieldDiffs,
    fraudIndicators,
    riskAssessment,
    matchedOfferId: authOffer?.id,
    matchedOfferCode: authOffer?.offerCode,
    authoritativeSha256: authOffer?.documentHashSha256,
    hashMatched,
    duplicateDetected,
    duplicateVerificationIds,
    anomalyIndicators,
  };
}
