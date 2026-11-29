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

export type ApplicationStatus =
  | 'applied'
  | 'under_review'
  | 'shortlisted'
  | 'assessment_pending'
  | 'interview_scheduled'
  | 'selected'
  | 'not_selected'
  | 'withdrawn';

export type JobStatus =
  | 'draft'
  | 'pending_approval'
  | 'published'
  | 'paused'
  | 'closed'
  | 'archived';

export type WorkplaceType = 'Remote' | 'Hybrid' | 'On-site';

export type SalaryDisclosureStatus = 'disclosed' | 'undisclosed';

export type InterviewStatus =
  | 'invited'
  | 'awaiting_response'
  | 'confirmed'
  | 'reschedule_requested'
  | 'cancelled'
  | 'completed'
  | 'no_show';

export type InterviewFormat = 'Video' | 'Phone' | 'In-person' | 'Technical Panel';

export type NotificationCategory =
  | 'application_updates'
  | 'interview_invitations'
  | 'interview_changes'
  | 'recruiter_messages'
  | 'job_deadline_reminders'
  | 'application_decisions'
  | 'offer_updates';

export interface ScreeningQuestion {
  id: string;
  prompt: string;
  required: boolean;
  type: 'text' | 'yes_no' | 'number';
}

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
  preferredTimeZone?: string;
}

export interface CandidateProfile {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  headline: string;
  bio: string;
  currentRole: string;
  currentCompany: string;
  totalExperienceYears: number;
  noticePeriod: string;
  currentCtcLabel: string;
  expectedCtcLabel: string;
  workAuthorization: string;
  preferredLocations: string[];
  preferredWorkplaceTypes: WorkplaceType[];
  preferredEmploymentTypes: ('Full-time' | 'Part-time' | 'Internship' | 'Contract')[];
  skills: string[];
  educationSummary: string;
  highestDegree: string;
  graduationYear: string;
  certifications: string[];
  languages: string[];
  portfolioUrl: string;
  linkedinUrl: string;
  githubUrl: string;
  openToWork: boolean;
  visibleToVerifiedHr: boolean;
  updatedAt: string;
}

export interface Organization {
  id: string;
  name: string;
  domain: string;
  website: string;
  city: string;
  industry?: string;
  description?: string;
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
  createdBy?: string;
  slug?: string;
  title: string;
  department: string;
  location: string;
  workplaceType?: WorkplaceType;
  country?: string;
  state?: string;
  city?: string;
  employmentType: 'Full-time' | 'Part-time' | 'Internship' | 'Contract';
  experienceMinYears: number;
  experienceMaxYears?: number;
  compensationRangeLabel: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: 'INR' | 'USD';
  salaryDisclosureStatus?: SalaryDisclosureStatus;
  educationRequirements?: string;
  requiredSkills: string[];
  preferredSkills: string[];
  description: string;
  responsibilities?: string[];
  benefits?: string[];
  recruitmentStages?: string[];
  screeningQuestions?: ScreeningQuestion[];
  requiredDocuments?: string[];
  applicationInstructions?: string;
  applicationDeadline?: string;
  allowReapplyAfterWithdraw?: boolean;
  status: JobStatus;
  publishedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PublicJobProjection extends JobOpening {
  organizationVerified: boolean;
  organizationCity?: string;
  organizationWebsite?: string;
  organizationIndustry?: string;
  organizationDescription?: string;
  isExpired: boolean;
  isOpenForApplications: boolean;
}

export interface ResumeSnapshotRecord {
  snapshotId: string;
  applicationId: string;
  candidateId: string;
  resumeVersionId: string;
  resumeLabel: string;
  fileName: string;
  mimeType: string;
  sourceType: 'career_studio' | 'uploaded_document';
  sha256Hash: string;
  frozenResumeData?: ResumeData;
  uploadedContentBase64?: string;
  textPreview: string;
  originalMetadata: {
    targetRole: string;
    templateId?: ResumeTemplateId;
    updatedAt: string;
  };
  submittedAt: string;
}

export interface ScreeningAnswer {
  questionId: string;
  prompt: string;
  answer: string;
}

export interface ApplicationConsentSnapshot {
  approved: boolean;
  policyVersion: string;
  consentedAt: string;
  disclosedFields: string[];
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
  candidatePhone?: string;
  candidateLocation?: string;
  resumeVersionId: string;
  resumeLabel: string;
  submittedResumeSnapshotId?: string;
  submittedResumeHash?: string;
  coverLetterSnapshot?: string;
  screeningAnswers?: ScreeningAnswer[];
  consentSnapshot?: ApplicationConsentSnapshot;
  idempotencyReference?: string;
  stage: ApplicationStage;
  applicationStatus?: ApplicationStatus;
  atsMatchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  recruiterNotes?: string;
  history: {
    stage: ApplicationStage;
    actorName: string;
    note: string;
    timestamp: string;
  }[];
  submittedAt?: string;
  updatedAt?: string;
  withdrawnAt?: string;
  createdAt: string;
}

export interface ApplicationEvent {
  eventId: string;
  applicationId: string;
  candidateId: string;
  organizationId: string;
  actorId: string;
  actorName: string;
  actorRole: PortalRole | 'system';
  eventType:
    | 'application_submitted'
    | 'application_received'
    | 'status_changed'
    | 'interview_invited'
    | 'interview_responded'
    | 'interview_rescheduled'
    | 'interview_cancelled'
    | 'message_sent'
    | 'application_withdrawn';
  previousStatus?: ApplicationStatus;
  newStatus?: ApplicationStatus;
  candidateVisibleMessage: string;
  createdAt: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface ApplicationPrivateRecord {
  applicationId: string;
  organizationId: string;
  internalNotes: string;
  privateAssessmentReferences: string[];
  reviewerReferences: string[];
  internalDecisionMetadata: Record<string, string>;
  updatedAt: string;
}

export interface SavedJobRecord {
  id: string;
  candidateId: string;
  jobId: string;
  organizationId: string;
  savedAt: string;
}

export interface InterviewInvite {
  interviewId: string;
  applicationId: string;
  jobId: string;
  jobTitle: string;
  organizationId: string;
  organizationName: string;
  candidateId: string;
  candidateName: string;
  createdBy: string;
  createdByName: string;
  interviewType: 'Technical' | 'HR' | 'Behavioral' | 'Assessment' | 'Final';
  interviewFormat: InterviewFormat;
  scheduledAt: string;
  durationMinutes: number;
  timeZone: string;
  locationOrMeetingReference: string;
  recruiterContact?: string;
  candidateResponse?: {
    action: 'accepted' | 'declined' | 'reschedule_requested';
    reason?: string;
    proposedAt?: string;
    respondedAt: string;
  };
  interviewStatus: InterviewStatus;
  instructions: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationMessage {
  messageId: string;
  applicationId: string;
  senderId: string;
  senderName: string;
  senderRole: PortalRole;
  recipientId: string;
  messageBody: string;
  messageType: 'recruiter_update' | 'candidate_reply' | 'interview_note';
  createdAt: string;
  readAt?: string;
}

export interface AppNotification {
  notificationId: string;
  recipientId: string;
  category: NotificationCategory;
  title: string;
  description: string;
  relatedApplicationId?: string;
  relatedJobId?: string;
  actionRoute: string;
  isRead: boolean;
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

export type FeedbackRecommendation = 'Strong Hire' | 'Hire' | 'Hold' | 'No Hire';

export interface HrFeedbackRatings {
  technicalDepth: number; // 1..5
  problemSolving: number; // 1..5
  communicationClarity: number; // 1..5
  roleAlignment: number; // 1..5
}

export interface HrEvaluationFeedback {
  id: string;
  applicationId: string;
  jobId: string;
  jobTitle: string;
  organizationId: string;
  organizationName: string;
  candidateId: string;
  candidateName: string;
  reviewerId: string;
  reviewerName: string;
  roundLabel: string;
  recommendation: FeedbackRecommendation;
  ratings: HrFeedbackRatings;
  overallScore: number; // 1.0 .. 5.0 (1 decimal)
  strengths: string;
  growthAreas: string;
  candidateSummary: string;
  internalCalibrationNotes?: string;
  sharedWithCandidate: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CandidateProcessFeedback {
  id: string;
  applicationId: string;
  jobId: string;
  jobTitle: string;
  organizationId: string;
  organizationName: string;
  candidateId?: string;
  candidateName: string;
  clarityRating: number; // 1..5
  communicationRating: number; // 1..5
  fairnessRating: number; // 1..5
  overallExperienceScore: number; // 1.0 .. 5.0
  comment: string;
  isAnonymous: boolean;
  createdAt: string;
}
