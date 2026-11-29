export type PortalRole = 'candidate' | 'hr' | 'company_admin' | 'platform_admin';

export type OrganizationStatus = 'pending' | 'verified' | 'suspended' | 'rejected';

export type OfferLifecycleStatus =
  | 'Offered'
  | 'Accepted'
  | 'Declined'
  | 'Withdrawn'
  | 'Joined';

export type OfferIntegrityStatus =
  | 'Pending verification'
  | 'AI-screened'
  | 'Awaiting issuer'
  | 'Issuer-confirmed'
  | 'Record-matched'
  | 'Manual review'
  | 'Rejected after investigation'
  | 'Superseded'
  | 'Expired';

export type CredentialStatus = 'Active' | 'Expired' | 'Revoked' | 'Suspended' | 'Superseded';

export type ApplicationStage =
  | 'Applied'
  | 'Under review'
  | 'Shortlisted'
  | 'Interview scheduled'
  | 'Assessment pending'
  | 'Selected'
  | 'Rejected'
  | 'Withdrawn';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  title: string;
  avatarUrl: string;
  roles: PortalRole[];
  primaryRole: PortalRole;
  organizationId?: string;
  isAuthorizedIssuer?: boolean;
  holderPublicKeyPem?: string;
}

export interface Organization {
  id: string;
  name: string;
  domain: string;
  website: string;
  city: string;
  registrationId: string;
  authorizedRepName: string;
  authorizedRepEmail: string;
  status: OrganizationStatus;
  evidenceSummary: string;
  reviewReason?: string;
  createdAt: string;
}

export interface IssuerAuthorization {
  id: string;
  organizationId: string;
  userId: string;
  issuerName: string;
  issuerEmail: string;
  roleTitle: string;
  keyId: string;
  status: 'active' | 'revoked' | 'suspended';
  authorizedAt: string;
}

export interface PublicSigningKey {
  keyId: string;
  organizationId: string;
  algorithm: 'ECDSA-P256-SHA256';
  publicKeyPem: string;
  fingerprint: string;
  status: 'active' | 'rotated' | 'revoked';
  createdAt: string;
  revokedAt?: string;
}

export interface ResumeExperience {
  id: string;
  company: string;
  role: string;
  duration: string;
  location: string;
  bullets: string[];
}

export interface ResumeEducation {
  id: string;
  institution: string;
  degree: string;
  year: string;
  score: string;
}

export interface ResumeProject {
  id: string;
  name: string;
  techStack: string;
  summary: string;
  link?: string;
}

export interface ResumeData {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  headline: string;
  summary: string;
  skills: string[];
  experience: ResumeExperience[];
  internships: ResumeExperience[];
  education: ResumeEducation[];
  projects: ResumeProject[];
  certifications: string[];
  achievements: string[];
}

export type ResumeTemplateId = 'classic-executive' | 'modern-minimal' | 'technical-compact';

export interface ResumeVersion {
  id: string;
  candidateId: string;
  label: string;
  templateId: ResumeTemplateId;
  targetRole: string;
  data: ResumeData;
  updatedAt: string;
}

export interface AtsAnalysisReport {
  id: string;
  candidateId: string;
  resumeVersionId: string;
  resumeLabel: string;
  targetJobTitle: string;
  compatibilityScore: number;
  methodologyNote: string;
  breakdown: {
    requiredSkillsScore: number;
    preferredSkillsScore: number;
    experienceRelevanceScore: number;
    completenessScore: number;
    formattingScore: number;
  };
  matchedKeywords: string[];
  missingRequiredSkills: string[];
  missingPreferredSkills: string[];
  evidenceSnippets: string[];
  formattingIssues: string[];
  recommendations: {
    title: string;
    reason: string;
    priority: 'High' | 'Medium' | 'Low';
  }[];
  aiInsights?: string;
  createdAt: string;
}

export interface InterviewEvaluationTurn {
  questionId: string;
  question: string;
  category: 'Technical' | 'Behavioral' | 'HR' | 'Resume-Deep-Dive';
  candidateAnswer: string;
  scores: {
    technicalCorrectness: number;
    conceptualUnderstanding: number;
    problemSolving: number;
    relevance: number;
    communicationClarity: number;
    completeness: number;
  };
  overallTurnScore: number;
  evidenceFeedback: string;
  suggestedImprovement: string;
}

export interface InterviewSession {
  id: string;
  candidateId: string;
  candidateName: string;
  mode: 'candidate_practice' | 'hr_evaluated';
  jobId?: string;
  jobTitle: string;
  interviewType: 'Technical' | 'HR' | 'Behavioral' | 'Resume-Based';
  difficulty: 'Entry' | 'Mid' | 'Senior';
  recordingConsentGiven: boolean;
  turns: InterviewEvaluationTurn[];
  humanReviewerNotes?: string;
  status: 'active' | 'completed';
  createdAt: string;
}

export interface JobOpening {
  id: string;
  organizationId: string;
  organizationName: string;
  title: string;
  department: string;
  location: string;
  employmentType: 'Full-time' | 'Internship' | 'Contract';
  experienceMinYears: number;
  compensationRangeLabel: string;
  requiredSkills: string[];
  preferredSkills: string[];
  description: string;
  status: 'published' | 'paused' | 'closed';
  createdAt: string;
}

export interface JobApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  organizationId: string;
  organizationName: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  resumeVersionId: string;
  resumeLabel: string;
  stage: ApplicationStage;
  atsMatchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  recruiterNotes: string;
  history: {
    stage: ApplicationStage;
    actorName: string;
    note: string;
    timestamp: string;
  }[];
  createdAt: string;
}

export interface OfferVersionEntry {
  version: number;
  totalCtcInr: number;
  fixedSalaryInr: number;
  variableSalaryInr: number;
  joiningBonusInr: number;
  jobTitle: string;
  joiningDate: string;
  benefitsSummary: string;
  reason: string;
  issuerId: string;
  issuerName: string;
  keyId: string;
  documentHashSha256: string;
  signatureBase64: string;
  timestamp: string;
}

export interface EmploymentOffer {
  id: string;
  offerCode: string;
  organizationId: string;
  organizationName: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  jobTitle: string;
  department: string;
  employmentType: 'Full-time' | 'Internship' | 'Contract';
  totalCtcInr: number;
  fixedSalaryInr: number;
  variableSalaryInr: number;
  joiningBonusInr: number;
  compensationBand: string;
  issueDate: string;
  joiningDate: string;
  validUntil: string;
  benefitsSummary: string;
  lifecycleStatus: OfferLifecycleStatus;
  integrityStatus: OfferIntegrityStatus;
  issuerId: string;
  issuerName: string;
  keyId: string;
  currentVersion: number;
  documentHashSha256: string;
  canonicalSummaryText: string;
  versions: OfferVersionEntry[];
  withdrawalReason?: string;
}

export interface OfferIntegrityExtractedFields {
  companyName: string;
  candidateName: string;
  jobTitle: string;
  offerCode: string;
  offerDate: string;
  joiningDate: string;
  totalCtcInr: number;
  fixedSalaryInr: number;
  variableSalaryInr: number;
  joiningBonusInr: number;
  benefits: string;
  extractionConfidence: number;
  extractionSource: 'gemini-pdf' | 'gemini-text' | 'structured-parser';
}

export interface OfferIntegrityDiffField {
  field: string;
  label: string;
  submittedValue: string;
  authoritativeValue: string;
  severity: 'match' | 'minor_variance' | 'critical_mismatch';
  explanation: string;
}

export interface OfferIntegrityCase {
  id: string;
  submittedByUserId: string;
  submittedByName: string;
  organizationId?: string;
  matchedOfferId?: string;
  matchedOfferCode?: string;
  fileName: string;
  fileSizeBytes: number;
  uploadedSha256: string;
  authoritativeSha256?: string;
  hashMatched: boolean;
  duplicateDetected: boolean;
  duplicateCaseIds: string[];
  extractedFields: OfferIntegrityExtractedFields;
  fieldDiffs: OfferIntegrityDiffField[];
  anomalyIndicators: string[];
  recommendedOutcome: OfferIntegrityStatus;
  humanDecision?: {
    decision: OfferIntegrityStatus;
    reviewerId: string;
    reviewerName: string;
    rationale: string;
    decidedAt: string;
  };
  createdAt: string;
}

export type ClaimKey =
  | 'offerExists'
  | 'offerStatus'
  | 'issuerName'
  | 'jobTitle'
  | 'issueDate'
  | 'compensationBand'
  | 'exactCompensation';

export interface SignedOfferCredential {
  id: string;
  credentialUrn: string;
  offerId: string;
  offerCode: string;
  issuerOrgId: string;
  issuerName: string;
  issuerKeyId: string;
  holderUserId: string;
  holderPublicKeyPem: string;
  status: CredentialStatus;
  issuedAt: string;
  expiresAt: string;
  claims: Record<ClaimKey, string | boolean>;
  claimDigests: Record<ClaimKey, string>;
  disclosures: Record<ClaimKey, { salt: string; key: ClaimKey; value: string | boolean }>;
  issuerSignatureBase64: string;
  payloadDigestHex: string;
}

export interface OfferProofRequest {
  id: string;
  verifierOrgId: string;
  verifierOrgName: string;
  verifierUserId: string;
  verifierUserName: string;
  candidateId: string;
  candidateName: string;
  purpose: string;
  requestedClaims: ClaimKey[];
  challenge: string;
  expiresAt: string;
  status: 'pending' | 'presented' | 'verified' | 'revoked' | 'expired';
  presentationId?: string;
  createdAt: string;
}

export interface OfferProofPresentation {
  id: string;
  requestId: string;
  credentialId: string;
  offerCode: string;
  holderUserId: string;
  holderPublicKeyPem: string;
  verifierOrgId: string;
  verifierOrgName: string;
  challenge: string;
  disclosedKeys: ClaimKey[];
  disclosures: Partial<Record<ClaimKey, { salt: string; key: ClaimKey; value: string | boolean }>>;
  hiddenClaimKeys: ClaimKey[];
  holderBindingSignatureBase64: string;
  createdAt: string;
  expiresAt: string;
  revoked: boolean;
  verificationResult?: {
    valid: boolean;
    checkedAt: string;
    checks: {
      issuerSignatureValid: boolean;
      issuerKeyActive: boolean;
      claimDigestsValid: boolean;
      holderBindingValid: boolean;
      challengeAndAudienceValid: boolean;
      notExpired: boolean;
      credentialStatusActive: boolean;
    };
    summary: string;
  };
}

export interface FraudReport {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: 'offer_document' | 'organization' | 'candidate' | 'hr_member';
  targetId: string;
  targetLabel: string;
  relatedOfferCode?: string;
  integrityCaseId?: string;
  reasonSummary: string;
  evidenceDetails: string;
  status: 'submitted' | 'under_investigation' | 'substantiated' | 'dismissed' | 'appealed';
  assignedReviewerName?: string;
  investigationNotes: string[];
  decisionRationale?: string;
  blacklistedRecordId?: string;
  createdAt: string;
}

export interface RestrictedBlacklistRecord {
  id: string;
  entityType: 'organization' | 'candidate' | 'hr_member';
  entityId: string;
  entityName: string;
  fraudReportId: string;
  authorizedByAdminName: string;
  evidenceSummary: string;
  decisionExplanation: string;
  status: 'active_restriction' | 'under_appeal' | 'lifted_after_appeal';
  appeals: {
    id: string;
    appellantName: string;
    explanation: string;
    supportingEvidence: string;
    status: 'pending_review' | 'upheld' | 'overturned';
    resolutionNote?: string;
    submittedAt: string;
    resolvedAt?: string;
  }[];
  createdAt: string;
  nextReviewDate: string;
}

export interface AuditEvent {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  detail: string;
  timestamp: string;
}

export interface LedgerBlock {
  blockIndex: number;
  timestamp: string;
  eventType: 'GENESIS' | 'OFFER_SIGNED' | 'OFFER_AMENDED' | 'INTEGRITY_CHECK' | 'KEY_ROTATION' | 'PROOF_VERIFIED';
  summary: string;
  actorName: string;
  resourceId: string;
  payloadHash: string;
  previousHash: string;
  blockHash: string;
}

export interface RecruitmentTrendMetrics {
  verifiedOfferRatePct: number;
  integrityCleanCount: number;
  integrityFlaggedCount: number;
  duplicateAlertsCount: number;
  compensationByRole: {
    role: string;
    avgCtcInr: number;
    minCtcInr: number;
    maxCtcInr: number;
    count: number;
  }[];
  campusPlacementReadinessPct: number;
}

