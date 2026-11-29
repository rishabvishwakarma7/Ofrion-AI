import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';

import { runDeterministicAtsAnalysis } from './src/lib/atsEngine';
import {
  appendLedgerBlock,
  createHolderBoundPresentation,
  generateEcdsaP256KeyPair,
  issueSelectiveDisclosureCredential,
  sha256Hex,
  signCanonicalPayload,
  verifyLedgerChain,
  verifyOfferPresentation,
} from './src/lib/cryptoTrust';
import {
  APPLICATION_STATUS_LABELS,
  buildCanonicalResumeText,
  buildPublicJobProjection,
  canTransitionApplicationStatus,
  canTransitionInterviewStatus,
  filterAndSortJobs,
  getNormalizedStatus,
  sanitizeApplicationForCandidate,
  sanitizeExternalUrl,
  toApplicationStage,
  toApplicationStatus,
  validateApplicationSubmission,
  type JobDiscoveryFilters,
  type JobSortMode,
} from './src/lib/jobManager';
import {
  parseStructuredOfferText,
  runOfferIntegrityComparison,
} from './src/lib/offerIntegrity';
import {
  canTransitionOfferLifecycle,
  isValidEnumValue,
  OFFER_INTEGRITY_STATUSES,
  validateOfferUploadPayload,
} from './src/lib/offerTrustValidation';
import { SlidingWindowRateLimiter } from './src/lib/rateLimiter';
import {
  computeOverallFeedbackScore,
  computeProcessExperienceScore,
  sanitizeHrFeedbackForCandidate,
  sanitizeProcessFeedbackForHr,
  validateHrFeedbackInput,
  validateProcessFeedbackInput,
} from './src/lib/hrFeedback';
import {
  enhanceResumeBulletWithGemini,
  evaluateInterviewAnswerWithGemini,
  extractOfferFieldsWithGemini,
  generateInterviewQuestionWithGemini,
  generateJobFitExplanationWithGemini,
  generateResumeAtsNarrativeWithGemini,
} from './src/server/geminiService';
import { buildCanonicalOfferText } from './src/server/seedData';
import { getDb, getVault, persistAll } from './src/server/store';
import type {
  ApplicationEvent,
  ApplicationMessage,
  ApplicationStage,
  ApplicationStatus,
  AppNotification,
  CandidateProcessFeedback,
  CandidateProfile,
  ClaimKey,
  EmploymentOffer,
  FeedbackRecommendation,
  HrEvaluationFeedback,
  HrFeedbackRatings,
  InterviewEvaluationTurn,
  InterviewFormat,
  InterviewInvite,
  JobApplication,
  JobStatus,
  LedgerBlock,
  NotificationCategory,
  OfferIntegrityStatus,
  OfferLifecycleStatus,
  PortalRole,
  RecruitmentTrendMetrics,
  ResumeData,
  ResumeSnapshotRecord,
  ResumeTemplateId,
  ScreeningAnswer,
  ScreeningQuestion,
  UserAccount,
  WorkplaceType,
} from './src/types/offertrust';

const PORT = 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface SessionPayload {
  userId: string;
  activeRole: PortalRole;
  isDemoSession?: boolean;
  exp: number;
}

interface AuthedRequest extends Request {
  authUser?: UserAccount;
  activeRole?: PortalRole;
  isDemoSession?: boolean;
}

function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (
    sig.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!parsed.userId || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function ensureCandidateProfileForUser(
  db: ReturnType<typeof getDb>,
  user: UserAccount
): CandidateProfile {
  if (!Array.isArray(db.candidateProfiles)) {
    db.candidateProfiles = [];
  }
  const existing = db.candidateProfiles.find((p) => p.userId === user.id);
  if (existing) return existing;

  const matchedResume = db.resumes.find((r) => r.candidateId === user.id);
  const created: CandidateProfile = {
    userId: user.id,
    fullName: user.name,
    email: user.email,
    phone: matchedResume?.data.phone || '',
    location: matchedResume?.data.location || 'India',
    headline: matchedResume?.data.headline || user.title,
    bio: matchedResume?.data.summary || '',
    currentRole: matchedResume?.data.experience[0]?.role || '',
    currentCompany: matchedResume?.data.experience[0]?.company || '',
    totalExperienceYears: matchedResume?.data.experience.length || 0,
    noticePeriod: '30 Days',
    currentCtcLabel: '',
    expectedCtcLabel: '',
    workAuthorization: 'India Citizen',
    preferredLocations: [matchedResume?.data.location || 'Bengaluru', 'Remote'],
    preferredWorkplaceTypes: ['Hybrid', 'Remote'],
    preferredEmploymentTypes: ['Full-time'],
    skills: matchedResume?.data.skills || [],
    educationSummary: matchedResume?.data.education[0]
      ? `${matchedResume.data.education[0].degree} · ${matchedResume.data.education[0].institution}`
      : '',
    highestDegree: matchedResume?.data.education[0]?.degree || '',
    graduationYear: matchedResume?.data.education[0]?.year || '',
    certifications: matchedResume?.data.certifications || [],
    languages: ['English'],
    portfolioUrl: '',
    linkedinUrl: '',
    githubUrl: '',
    openToWork: true,
    visibleToVerifiedHr: true,
    updatedAt: new Date().toISOString(),
  };
  db.candidateProfiles.push(created);
  return created;
}

function mapAuditToLedgerEvent(action: string): LedgerBlock['eventType'] | null {
  if (action.includes('KEY_ROTATED')) return 'KEY_ROTATION';
  if (action.includes('AMEND')) return 'OFFER_AMENDED';
  if (action.includes('OFFER_ISSUED')) return 'OFFER_SIGNED';
  if (action.includes('INTEGRITY')) return 'INTEGRITY_CHECK';
  if (action.includes('VERIF')) return 'PROOF_VERIFIED';
  return null;
}

function recordAudit(params: {
  actor: UserAccount;
  role: PortalRole;
  action: string;
  resourceType: string;
  resourceId: string;
  detail: string;
}): void {
  const db = getDb();
  const timestamp = new Date().toISOString();
  db.auditEvents.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actorId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.role,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    detail: params.detail,
    timestamp,
  });

  const ledgerType = mapAuditToLedgerEvent(params.action);
  if (ledgerType) {
    if (!Array.isArray(db.ledgerBlocks)) db.ledgerBlocks = [];
    db.ledgerBlocks.push(
      appendLedgerBlock(db.ledgerBlocks, {
        eventType: ledgerType,
        summary: params.detail,
        actorName: params.actor.name,
        resourceId: params.resourceId,
        payload: {
          action: params.action,
          resourceType: params.resourceType,
          resourceId: params.resourceId,
          actorId: params.actor.id,
        },
        timestamp,
      })
    );
  }
}

function buildRecruitmentTrends(db: ReturnType<typeof getDb>): RecruitmentTrendMetrics {
  const verifiedOffers = db.offers.filter(
    (o) => o.integrityStatus === 'Issuer-confirmed' || o.integrityStatus === 'Record-matched'
  ).length;
  const verifiedOfferRatePct =
    db.offers.length > 0 ? Math.round((verifiedOffers / db.offers.length) * 100) : 100;

  const integrityCleanCount = db.integrityCases.filter(
    (c) => c.recommendedOutcome === 'Record-matched' || c.humanDecision?.decision === 'Record-matched'
  ).length;
  const integrityFlaggedCount = db.integrityCases.filter(
    (c) => c.recommendedOutcome === 'Manual review'
  ).length;
  const duplicateAlertsCount = db.integrityCases.filter((c) => c.duplicateDetected).length;

  const roleMap = new Map<string, number[]>();
  for (const offer of db.offers) {
    const arr = roleMap.get(offer.jobTitle) ?? [];
    arr.push(offer.totalCtcInr);
    roleMap.set(offer.jobTitle, arr);
  }
  const compensationByRole = Array.from(roleMap.entries()).map(([role, ctcs]) => ({
    role,
    avgCtcInr: Math.round(ctcs.reduce((a, b) => a + b, 0) / ctcs.length),
    minCtcInr: Math.min(...ctcs),
    maxCtcInr: Math.max(...ctcs),
    count: ctcs.length,
  }));

  const avgAts =
    db.applications.length > 0
      ? Math.round(
          db.applications.reduce((sum, a) => sum + a.atsMatchScore, 0) / db.applications.length
        )
      : 82;

  return {
    verifiedOfferRatePct,
    integrityCleanCount,
    integrityFlaggedCount,
    duplicateAlertsCount,
    compensationByRole,
    campusPlacementReadinessPct: avgAts,
  };
}

function buildTransparencyMetrics(db: ReturnType<typeof getDb>) {
  const offersByOrg = new Map<string, EmploymentOffer[]>();
  for (const offer of db.offers) {
    const arr = offersByOrg.get(offer.organizationId) ?? [];
    arr.push(offer);
    offersByOrg.set(offer.organizationId, arr);
  }

  let verifiedOrganizations = 0;
  let pendingOrganizations = 0;
  const offersByCompany: { organizationName: string; offersIssued: number; avgCtcInr: number }[] = [];

  for (const org of db.organizations) {
    if (org.status === 'verified') {
      verifiedOrganizations += 1;
      const orgOffers = offersByOrg.get(org.id) ?? [];
      const avgCtc =
        orgOffers.length > 0
          ? Math.round(
              orgOffers.reduce((acc, cur) => acc + cur.totalCtcInr, 0) / orgOffers.length
            )
          : 0;
      offersByCompany.push({
        organizationName: org.name,
        offersIssued: orgOffers.length,
        avgCtcInr: avgCtc,
      });
    } else if (org.status === 'pending') {
      pendingOrganizations += 1;
    }
  }

  return {
    totalOffers: db.offers.length,
    verifiedOrganizations,
    pendingOrganizations,
    activeCredentials: db.credentials.filter((c) => c.status === 'Active').length,
    offersByCompany,
  };
}

function sanitizePresentationForVerifier(p: ReturnType<typeof getDb>['proofPresentations'][number]) {
  return {
    id: p.id,
    requestId: p.requestId,
    credentialId: p.credentialId,
    offerCode: p.offerCode,
    verifierOrgId: p.verifierOrgId,
    verifierOrgName: p.verifierOrgName,
    challenge: p.challenge,
    disclosedKeys: p.disclosedKeys,
    disclosures: p.disclosures,
    hiddenClaimKeys: p.hiddenClaimKeys,
    createdAt: p.createdAt,
    expiresAt: p.expiresAt,
    revoked: p.revoked,
    verificationResult: p.verificationResult,
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  const user = getDb().users.find((u) => u.id === payload.userId);
  if (!user || !user.roles.includes(payload.activeRole)) {
    res.status(403).json({ error: 'User role authorization mismatch.' });
    return;
  }
  req.authUser = user;
  req.activeRole = payload.activeRole;
  req.isDemoSession = Boolean(payload.isDemoSession);
  next();
}

function requireRole(allowed: PortalRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !req.activeRole || !allowed.includes(req.activeRole)) {
      res.status(403).json({ error: 'Insufficient portal permissions for this action.' });
      return;
    }
    next();
  };
}

function computeCompensationBand(totalCtcInr: number): string {
  const lakhs = totalCtcInr / 100000;
  const lower = Math.floor(lakhs / 5) * 5;
  const upper = lower + 5;
  return `₹${lower}L – ₹${upper}L CTC Band`;
}

function buildAllPublicJobs(db: ReturnType<typeof getDb>) {
  const orgById = new Map(db.organizations.map((o) => [o.id, o]));
  return (db.jobs || []).map((job) => buildPublicJobProjection(job, orgById.get(job.organizationId)));
}

function summarizeSnapshot(snap: ResumeSnapshotRecord) {
  return {
    snapshotId: snap.snapshotId,
    applicationId: snap.applicationId,
    resumeVersionId: snap.resumeVersionId,
    resumeLabel: snap.resumeLabel,
    fileName: snap.fileName,
    mimeType: snap.mimeType,
    sourceType: snap.sourceType,
    sha256Hash: snap.sha256Hash,
    originalMetadata: snap.originalMetadata,
    submittedAt: snap.submittedAt,
  };
}

function hydrateHrApplication(
  db: ReturnType<typeof getDb>,
  app: JobApplication,
  privateByAppId?: Map<string, (typeof db.applicationPrivate)[number]>
): JobApplication {
  const priv = privateByAppId
    ? privateByAppId.get(app.id)
    : (db.applicationPrivate || []).find((p) => p.applicationId === app.id);
  return {
    ...app,
    applicationStatus: getNormalizedStatus(app),
    recruiterNotes: priv?.internalNotes ?? app.recruiterNotes ?? '',
  };
}

function appendApplicationEvent(
  db: ReturnType<typeof getDb>,
  event: Omit<ApplicationEvent, 'eventId' | 'createdAt'> & { createdAt?: string }
): ApplicationEvent {
  if (!Array.isArray(db.applicationEvents)) db.applicationEvents = [];
  const full: ApplicationEvent = {
    ...event,
    eventId: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: event.createdAt || new Date().toISOString(),
  };
  db.applicationEvents.push(full);
  return full;
}

function createNotificationSafe(
  db: ReturnType<typeof getDb>,
  params: {
    recipientId: string;
    category: NotificationCategory;
    title: string;
    description: string;
    relatedApplicationId?: string;
    relatedJobId?: string;
    actionRoute: string;
  }
): void {
  try {
    if (!Array.isArray(db.notifications)) db.notifications = [];
    const now = Date.now();
    const duplicateRecent = db.notifications.find(
      (n) =>
        n.recipientId === params.recipientId &&
        n.category === params.category &&
        n.relatedApplicationId === params.relatedApplicationId &&
        n.title === params.title &&
        now - Date.parse(n.createdAt) < 10_000
    );
    if (duplicateRecent) return;

    const notif: AppNotification = {
      notificationId: `notif-${now}-${Math.random().toString(36).slice(2, 6)}`,
      recipientId: params.recipientId,
      category: params.category,
      title: params.title,
      description: params.description,
      relatedApplicationId: params.relatedApplicationId,
      relatedJobId: params.relatedJobId,
      actionRoute: params.actionRoute,
      isRead: false,
      createdAt: new Date(now).toISOString(),
    };
    db.notifications.unshift(notif);
  } catch (err) {
    console.warn('Non-fatal notification creation failure:', err);
  }
}

function verifyHrOrgAccess(
  db: ReturnType<typeof getDb>,
  user: UserAccount
): { ok: true; org: NonNullable<ReturnType<typeof db.organizations.find>> } | { ok: false; status: number; error: string } {
  const org = db.organizations.find((o) => o.id === user.organizationId);
  if (!org) {
    return { ok: false, status: 403, error: 'No organization membership found for this account.' };
  }
  if (org.status !== 'verified') {
    return {
      ok: false,
      status: 403,
      error: `Organization "${org.name}" is ${org.status} and cannot perform recruitment operations.`,
    };
  }
  const hasActiveAuth = db.issuerAuthorizations.some(
    (a) => a.userId === user.id && a.organizationId === org.id
  );
  const revokedAuth = db.issuerAuthorizations.find(
    (a) => a.userId === user.id && a.organizationId === org.id && a.status !== 'active'
  );
  if (hasActiveAuth && revokedAuth && !db.issuerAuthorizations.some((a) => a.userId === user.id && a.organizationId === org.id && a.status === 'active')) {
    return {
      ok: false,
      status: 403,
      error: 'Your HR authorization for this organization has been suspended or revoked.',
    };
  }
  return { ok: true, org };
}

export function createApiApp(options?: {
  authRateLimitMax?: number;
  apiActionRateLimitMax?: number;
}) {
  const app = express();
  const authLimiter = new SlidingWindowRateLimiter(options?.authRateLimitMax ?? 40, 60_000);
  const sensitiveActionLimiter = new SlidingWindowRateLimiter(
    options?.apiActionRateLimitMax ?? 60,
    60_000
  );

  const applyRateLimit =
    (limiter: SlidingWindowRateLimiter, bucketPrefix: string) =>
    (req: Request, res: Response, next: NextFunction): void => {
      const clientKey = `${bucketPrefix}:${req.ip || req.socket.remoteAddress || 'local'}`;
      const decision = limiter.check(clientKey);
      if (!decision.allowed) {
        res.setHeader('Retry-After', String(decision.retryAfterSeconds));
        res.status(429).json({
          error: `Too many requests. Please retry after ${decision.retryAfterSeconds} second(s).`,
        });
        return;
      }
      next();
    };

  // Security headers (preserve iframe compatibility; no X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '12mb' }));

  // Handle malformed JSON request bodies cleanly without leaking stack traces
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request payload.' });
      return;
    }
    next(err);
  });

  // ==========================================
  // PUBLIC TRUST ENDPOINTS (Minimal Data Only)
  // ==========================================

  app.get('/api/bootstrap', (_req, res) => {
    const db = getDb();
    res.json({
      personas: db.users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        title: u.title,
        avatarUrl: u.avatarUrl,
        roles: u.roles,
        primaryRole: u.primaryRole,
        organizationId: u.organizationId,
        isAuthorizedIssuer: u.isAuthorizedIssuer,
      })),
      verifiedOrganizations: db.organizations
        .filter((o) => o.status === 'verified')
        .map((o) => ({
          id: o.id,
          name: o.name,
          domain: o.domain,
          city: o.city,
          status: o.status,
        })),
      publishedJobs: buildAllPublicJobs(db).filter((j) => j.status === 'published'),
      publicKeysCount: db.publicSigningKeys.filter((k) => k.status === 'active').length,
      stats: {
        verifiedOffersCount: db.offers.filter(
          (o) => o.integrityStatus === 'Issuer-confirmed' || o.integrityStatus === 'Record-matched'
        ).length,
        verifiedOrgsCount: db.organizations.filter((o) => o.status === 'verified').length,
        proofsVerifiedCount: db.proofPresentations.filter((p) => p.verificationResult?.valid).length,
        ledgerBlocksCount: db.ledgerBlocks?.length ?? 0,
        ledgerValid: verifyLedgerChain(db.ledgerBlocks || []).valid,
      },
      recruitmentTrends: buildRecruitmentTrends(db),
    });
  });

  app.get('/api/public/verify/:offerCode', applyRateLimit(sensitiveActionLimiter, 'pub_verify'), (req, res) => {
    const code = String(req.params.offerCode || '').trim().toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Offer code is required.' });
      return;
    }
    const db = getDb();
    const offer = db.offers.find((o) => o.offerCode.toUpperCase() === code);
    if (!offer) {
      res.status(404).json({
        found: false,
        offerCode: code,
        message: 'No authoritative offer record found for this identifier.',
      });
      return;
    }
    const key = db.publicSigningKeys.find((k) => k.keyId === offer.keyId);
    // Privacy Rule: Never expose exact salary, candidate PII, or raw PDF on public lookup
    res.json({
      found: true,
      offerCode: offer.offerCode,
      issuerOrganization: offer.organizationName,
      jobTitle: offer.jobTitle,
      issueDate: offer.issueDate,
      validUntil: offer.validUntil,
      integrityStatus: offer.integrityStatus,
      lifecycleStatus: offer.lifecycleStatus,
      currentVersion: offer.currentVersion,
      keyId: offer.keyId,
      keyStatus: key?.status ?? 'unknown',
      documentSha256Prefix: offer.documentHashSha256.slice(0, 16) + '…',
      privacyNotice:
        'Candidate identity, exact compensation, and full document remain protected. Request an OfferProof presentation from the candidate for selective claim verification.',
    });
  });

  // ==========================================
  // SESSION & ACCOUNT REGISTRATION
  // ==========================================

  // Demo Persona Switcher — non-production convenience only; never authenticates real access control
  app.post('/api/auth/session', applyRateLimit(authLimiter, 'auth'), (req, res) => {
    const { userId, role } = req.body as { userId?: string; role?: PortalRole };
    const db = getDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    const targetRole = role && user.roles.includes(role) ? role : user.primaryRole;
    const token = signSessionToken({
      userId: user.id,
      activeRole: targetRole,
      isDemoSession: true,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
    res.json({ token, user, activeRole: targetRole, isDemoSession: true });
  });

  app.post('/api/auth/login', applyRateLimit(authLimiter, 'auth'), (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPassword = String(password || '');
    if (!cleanEmail.includes('@') || !rawPassword) {
      res.status(400).json({ error: 'Valid email address and password are required.' });
      return;
    }

    const db = getDb();
    const vault = getVault();
    const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const storedHash = vault.userPasswords?.[user.id];
    if (!storedHash) {
      res.status(401).json({
        error:
          'This seeded preview account does not use a password. Use Quick Demo Access below or create a new account.',
      });
      return;
    }
    if (!verifyPassword(rawPassword, storedHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signSessionToken({
      userId: user.id,
      activeRole: user.primaryRole,
      isDemoSession: false,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
    res.json({ token, user, activeRole: user.primaryRole, isDemoSession: false });
  });

  app.post('/api/auth/register-candidate', applyRateLimit(authLimiter, 'auth'), (req, res) => {
    const { name, email, headline, password, location } = req.body as {
      name?: string;
      email?: string;
      headline?: string;
      password?: string;
      location?: string;
    };
    if (!name?.trim() || !email?.includes('@')) {
      res.status(400).json({ error: 'Valid full name and email address are required.' });
      return;
    }
    if (typeof password === 'string' && password.length > 0 && password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }
    const db = getDb();
    const vault = getVault();
    const existing = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const holderKeys = generateEcdsaP256KeyPair();
    const cleanHeadline = headline?.trim() || 'Software Engineer';
    const cleanLocation = location?.trim() || 'Bengaluru, India';
    const newUser: UserAccount = {
      id: `user-${Date.now()}`,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      title: cleanHeadline,
      avatarUrl: '/src/assets/images/avatar_candidate_aarav_1795928870988.jpg',
      roles: ['candidate'],
      primaryRole: 'candidate',
      holderPublicKeyPem: holderKeys.publicKeyPem,
      preferredTimeZone: 'Asia/Kolkata',
    };
    db.users.push(newUser);
    vault.holderPrivateKeys[newUser.id] = holderKeys.privateKeyPem;
    if (password && password.length >= 6) {
      if (!vault.userPasswords) vault.userPasswords = {};
      vault.userPasswords[newUser.id] = hashPassword(password);
    }
    db.resumes.push({
      id: `res-${Date.now()}`,
      candidateId: newUser.id,
      label: 'Primary Resume v1',
      templateId: 'modern-minimal',
      targetRole: cleanHeadline,
      updatedAt: new Date().toISOString(),
      data: {
        fullName: newUser.name,
        email: newUser.email,
        phone: '',
        location: cleanLocation,
        headline: cleanHeadline,
        summary: 'Detail-oriented engineer building reliable web and backend systems.',
        skills: ['TypeScript', 'React', 'Node.js'],
        experience: [],
        internships: [],
        education: [],
        projects: [],
        certifications: [],
        achievements: [],
      },
    });
    if (!Array.isArray(db.candidateProfiles)) db.candidateProfiles = [];
    db.candidateProfiles.push({
      userId: newUser.id,
      fullName: newUser.name,
      email: newUser.email,
      phone: '',
      location: cleanLocation,
      headline: cleanHeadline,
      bio: '',
      currentRole: '',
      currentCompany: '',
      totalExperienceYears: 0,
      noticePeriod: '30 Days',
      currentCtcLabel: '',
      expectedCtcLabel: '',
      workAuthorization: 'India Citizen',
      preferredLocations: [cleanLocation],
      preferredWorkplaceTypes: ['Hybrid', 'Remote'],
      preferredEmploymentTypes: ['Full-time'],
      skills: ['TypeScript', 'React', 'Node.js'],
      educationSummary: '',
      highestDegree: '',
      graduationYear: '',
      certifications: [],
      languages: ['English'],
      portfolioUrl: '',
      linkedinUrl: '',
      githubUrl: '',
      openToWork: true,
      visibleToVerifiedHr: true,
      updatedAt: new Date().toISOString(),
    });
    persistAll();
    const token = signSessionToken({
      userId: newUser.id,
      activeRole: 'candidate',
      isDemoSession: false,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
    res.status(201).json({ token, user: newUser, activeRole: 'candidate', isDemoSession: false });
  });

  // ==========================================
  // ROLE-SCOPED WORKSPACE SNAPSHOT
  // ==========================================

  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const role = req.activeRole!;

    if (role === 'candidate') {
      const resumes = db.resumes.filter((r) => r.candidateId === user.id);
      const atsReports = db.atsReports.filter((a) => a.candidateId === user.id);
      const interviewSessions = db.interviewSessions.filter((s) => s.candidateId === user.id);
      const applications = db.applications
        .filter((a) => a.candidateId === user.id)
        .map(sanitizeApplicationForCandidate);
      const savedJobs = (db.savedJobs || []).filter((s) => s.candidateId === user.id);
      const savedJobIds = new Set(savedJobs.map((s) => s.jobId));
      const allPublic = buildAllPublicJobs(db);
      const publicJobs = allPublic.filter(
        (j) => j.status === 'published' || savedJobIds.has(j.id)
      );
      const applicationEvents = (db.applicationEvents || []).filter(
        (e) => e.candidateId === user.id
      );
      const interviewInvites = (db.interviewInvites || []).filter(
        (i) => i.candidateId === user.id
      );
      const candidateAppIds = new Set(applications.map((a) => a.id));
      const applicationMessages = (db.applicationMessages || []).filter((m) =>
        candidateAppIds.has(m.applicationId)
      );
      const notifications = (db.notifications || []).filter((n) => n.recipientId === user.id);
      const resumeSnapshots = (db.resumeSnapshots || [])
        .filter((s) => s.candidateId === user.id)
        .map(summarizeSnapshot);
      const offers = db.offers.filter((o) => o.candidateId === user.id);
      const credentials = db.credentials.filter((c) => c.holderUserId === user.id);
      const proofRequests = db.proofRequests.filter((p) => p.candidateId === user.id);
      const proofPresentations = db.proofPresentations.filter(
        (p) => p.holderUserId === user.id
      );
      const integrityCases = db.integrityCases.filter(
        (c) => c.submittedByUserId === user.id
      );

      const candidateProfile = ensureCandidateProfileForUser(db, user);
      const hrFeedbacks = (db.hrFeedbacks || [])
        .filter((fb) => fb.candidateId === user.id)
        .map(sanitizeHrFeedbackForCandidate)
        .filter((fb): fb is HrEvaluationFeedback => fb !== null);
      const candidateProcessFeedbacks = (db.candidateProcessFeedbacks || []).filter(
        (fb) => fb.candidateId === user.id
      );

      res.json({
        role,
        user,
        isDemoSession: Boolean(req.isDemoSession),
        candidateProfile,
        resumes,
        resumeSnapshots,
        atsReports,
        interviewSessions,
        jobs: publicJobs,
        applications,
        applicationEvents,
        savedJobs,
        interviewInvites,
        applicationMessages,
        notifications,
        hrFeedbacks,
        candidateProcessFeedbacks,
        offers,
        credentials,
        proofRequests,
        proofPresentations,
        integrityCases,
        verifiedOrganizations: db.organizations.filter((o) => o.status === 'verified'),
        fraudReports: db.fraudReports.filter((f) => f.reporterId === user.id),
        blacklistRecords: db.blacklistRecords,
        ledgerBlocks: (db.ledgerBlocks || []).slice(-12).reverse(),
        ledgerVerification: verifyLedgerChain(db.ledgerBlocks || []),
        recruitmentTrends: buildRecruitmentTrends(db),
        transparencyMetrics: buildTransparencyMetrics(db),
        auditEvents: db.auditEvents.slice(0, 25),
      });
      return;
    }

    if (role === 'hr') {
      const orgId = user.organizationId;
      const org = db.organizations.find((o) => o.id === orgId);
      const jobs = db.jobs.filter((j) => j.organizationId === orgId);
      const privateByAppId = new Map(
        (db.applicationPrivate || []).map((p) => [p.applicationId, p])
      );
      const applications = db.applications
        .filter((a) => a.organizationId === orgId)
        .map((a) => hydrateHrApplication(db, a, privateByAppId));
      const applicationEvents = (db.applicationEvents || []).filter(
        (e) => e.organizationId === orgId
      );
      const applicationPrivate = (db.applicationPrivate || []).filter(
        (p) => p.organizationId === orgId
      );
      const interviewInvites = (db.interviewInvites || []).filter(
        (i) => i.organizationId === orgId
      );
      const orgAppIds = new Set(applications.map((a) => a.id));
      const appliedCandidateIds = new Set(applications.map((a) => a.candidateId));
      const profileByUserId = new Map(
        (db.candidateProfiles || []).map((p) => [p.userId, p])
      );
      const applicationMessages = (db.applicationMessages || []).filter((m) =>
        orgAppIds.has(m.applicationId)
      );
      const notifications = (db.notifications || []).filter((n) => n.recipientId === user.id);
      const resumeSnapshots = (db.resumeSnapshots || [])
        .filter((s) => orgAppIds.has(s.applicationId))
        .map(summarizeSnapshot);
      const offers = db.offers.filter((o) => o.organizationId === orgId);
      const integrityCases = db.integrityCases.filter(
        (c) => c.submittedByUserId === user.id || c.organizationId === orgId
      );
      const proofRequests = db.proofRequests.filter((p) => p.verifierOrgId === orgId);
      // Enforced selective disclosure: verifier only receives disclosed claims, never full credential object
      const incomingPresentations = db.proofPresentations
        .filter((p) => p.verifierOrgId === orgId)
        .map(sanitizePresentationForVerifier);

      const candidateDirectory = db.users
        .filter((u) => u.roles.includes('candidate'))
        .map((u) => {
          const prof = profileByUserId.get(u.id) || ensureCandidateProfileForUser(db, u);
          const appliedToOrg = appliedCandidateIds.has(u.id);
          if (!appliedToOrg && (!prof.visibleToVerifiedHr || org?.status !== 'verified')) {
            return null;
          }
          return {
            id: u.id,
            name: prof.fullName || u.name,
            email: prof.email || u.email,
            title: prof.headline || u.title,
            location: prof.location,
            totalExperienceYears: prof.totalExperienceYears,
            noticePeriod: prof.noticePeriod,
            skills: prof.skills,
            openToWork: prof.openToWork,
            appliedToOrg,
          };
        })
        .filter(Boolean);

      const orgJobIds = new Set(jobs.map((j) => j.id));
      const interviewSessions = db.interviewSessions.filter(
        (s) => (s.jobId ? orgJobIds.has(s.jobId) : false) || s.mode === 'hr_evaluated'
      );
      const hrFeedbacks = (db.hrFeedbacks || []).filter((fb) => fb.organizationId === orgId);
      const candidateProcessFeedbacks = (db.candidateProcessFeedbacks || [])
        .filter((fb) => fb.organizationId === orgId)
        .map(sanitizeProcessFeedbackForHr);

      res.json({
        role,
        user,
        isDemoSession: Boolean(req.isDemoSession),
        organization: org,
        jobs,
        applications,
        applicationEvents,
        applicationPrivate,
        interviewInvites,
        applicationMessages,
        notifications,
        hrFeedbacks,
        candidateProcessFeedbacks,
        resumeSnapshots,
        offers,
        integrityCases,
        proofRequests,
        incomingPresentations,
        candidateDirectory,
        interviewSessions,
        authorizations: db.issuerAuthorizations.filter((a) => a.organizationId === orgId),
        fraudReports: db.fraudReports.filter(
          (f) => f.reporterId === user.id || f.targetId === orgId
        ),
        blacklistRecords: db.blacklistRecords,
        recruitmentTrends: buildRecruitmentTrends(db),
        transparencyMetrics: buildTransparencyMetrics(db),
        auditEvents: db.auditEvents.slice(0, 25),
        ledgerBlocks: (db.ledgerBlocks || []).slice(-12).reverse(),
        ledgerVerification: verifyLedgerChain(db.ledgerBlocks || []),
      });
      return;
    }

    if (role === 'company_admin') {
      const orgId = user.organizationId;
      const org = db.organizations.find((o) => o.id === orgId);
      const members = db.users
        .filter((u) => u.organizationId === orgId)
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          title: u.title,
          roles: u.roles,
          isAuthorizedIssuer: u.isAuthorizedIssuer,
        }));
      const orgOffers = db.offers.filter((o) => o.organizationId === orgId);
      const orgOfferCodes = new Set(orgOffers.map((o) => o.offerCode));
      res.json({
        role,
        user,
        isDemoSession: Boolean(req.isDemoSession),
        organization: org,
        members,
        issuerAuthorizations: db.issuerAuthorizations.filter((a) => a.organizationId === orgId),
        publicSigningKeys: db.publicSigningKeys.filter((k) => k.organizationId === orgId),
        offers: orgOffers,
        integrityCases: db.integrityCases.filter(
          (c) => c.organizationId === orgId || c.submittedByUserId === user.id
        ),
        incomingPresentations: db.proofPresentations
          .filter((p) => p.verifierOrgId === orgId || orgOfferCodes.has(p.offerCode))
          .map(sanitizePresentationForVerifier),
        fraudReports: db.fraudReports.filter(
          (f) => f.reporterId === user.id || f.targetId === orgId
        ),
        blacklistRecords: db.blacklistRecords,
        verificationEventsCount: db.proofPresentations.filter(
          (p) => p.verificationResult?.valid && orgOfferCodes.has(p.offerCode)
        ).length,
        recruitmentTrends: buildRecruitmentTrends(db),
        transparencyMetrics: buildTransparencyMetrics(db),
        auditEvents: db.auditEvents.slice(0, 25),
        ledgerBlocks: (db.ledgerBlocks || []).slice(-12).reverse(),
        ledgerVerification: verifyLedgerChain(db.ledgerBlocks || []),
      });
      return;
    }

    // platform_admin
    res.json({
      role,
      user,
      isDemoSession: Boolean(req.isDemoSession),
      organizations: db.organizations,
      issuerAuthorizations: db.issuerAuthorizations,
      publicSigningKeys: db.publicSigningKeys,
      fraudReports: db.fraudReports,
      blacklistRecords: db.blacklistRecords,
      auditEvents: db.auditEvents.slice(0, 60),
      integrityCases: db.integrityCases,
      incomingPresentations: db.proofPresentations.map(sanitizePresentationForVerifier),
      ledgerBlocks: (db.ledgerBlocks || []).slice(-20).reverse(),
      ledgerVerification: verifyLedgerChain(db.ledgerBlocks || []),
      recruitmentTrends: buildRecruitmentTrends(db),
      transparencyMetrics: buildTransparencyMetrics(db),
    });
  });

  // ==========================================
  // CANDIDATE PROFILE & HR PROFILE ACCESS
  // ==========================================

  app.get('/api/candidate/profile', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const profile = ensureCandidateProfileForUser(db, req.authUser!);
    res.json(profile);
  });

  app.put('/api/candidate/profile', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const profile = ensureCandidateProfileForUser(db, user);
    const body = req.body as Partial<CandidateProfile>;

    const fullName = String(body.fullName ?? profile.fullName).trim();
    if (!fullName) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }

    const urlChecks: { field: string; val: string }[] = [
      { field: 'Portfolio URL', val: String(body.portfolioUrl ?? profile.portfolioUrl) },
      { field: 'LinkedIn URL', val: String(body.linkedinUrl ?? profile.linkedinUrl) },
      { field: 'GitHub URL', val: String(body.githubUrl ?? profile.githubUrl) },
    ];
    const cleanUrls: string[] = [];
    for (const chk of urlChecks) {
      const check = sanitizeExternalUrl(chk.val);
      if (!check.valid) {
        res.status(400).json({ error: `${chk.field}: ${check.error}` });
        return;
      }
      cleanUrls.push(check.value);
    }

    const toStringArray = (val: unknown, fallback: string[]) =>
      Array.isArray(val)
        ? val.map((x) => String(x || '').trim()).filter(Boolean)
        : fallback;

    const expYears = Number(body.totalExperienceYears ?? profile.totalExperienceYears);

    Object.assign(profile, {
      fullName,
      phone: String(body.phone ?? profile.phone).trim(),
      location: String(body.location ?? profile.location).trim(),
      headline: String(body.headline ?? profile.headline).trim(),
      bio: String(body.bio ?? profile.bio).trim(),
      currentRole: String(body.currentRole ?? profile.currentRole).trim(),
      currentCompany: String(body.currentCompany ?? profile.currentCompany).trim(),
      totalExperienceYears: Number.isFinite(expYears) && expYears >= 0 ? Math.min(50, expYears) : profile.totalExperienceYears,
      noticePeriod: String(body.noticePeriod ?? profile.noticePeriod).trim(),
      currentCtcLabel: String(body.currentCtcLabel ?? profile.currentCtcLabel).trim(),
      expectedCtcLabel: String(body.expectedCtcLabel ?? profile.expectedCtcLabel).trim(),
      workAuthorization: String(body.workAuthorization ?? profile.workAuthorization).trim(),
      preferredLocations: toStringArray(body.preferredLocations, profile.preferredLocations),
      preferredWorkplaceTypes: Array.isArray(body.preferredWorkplaceTypes)
        ? body.preferredWorkplaceTypes.filter((w): w is WorkplaceType =>
            ['Remote', 'Hybrid', 'On-site'].includes(w)
          )
        : profile.preferredWorkplaceTypes,
      preferredEmploymentTypes: Array.isArray(body.preferredEmploymentTypes)
        ? body.preferredEmploymentTypes.filter(
            (e): e is CandidateProfile['preferredEmploymentTypes'][number] =>
              ['Full-time', 'Part-time', 'Internship', 'Contract'].includes(e)
          )
        : profile.preferredEmploymentTypes,
      skills: toStringArray(body.skills, profile.skills),
      educationSummary: String(body.educationSummary ?? profile.educationSummary).trim(),
      highestDegree: String(body.highestDegree ?? profile.highestDegree).trim(),
      graduationYear: String(body.graduationYear ?? profile.graduationYear).trim(),
      certifications: toStringArray(body.certifications, profile.certifications),
      languages: toStringArray(body.languages, profile.languages),
      portfolioUrl: cleanUrls[0],
      linkedinUrl: cleanUrls[1],
      githubUrl: cleanUrls[2],
      openToWork: typeof body.openToWork === 'boolean' ? body.openToWork : profile.openToWork,
      visibleToVerifiedHr:
        typeof body.visibleToVerifiedHr === 'boolean'
          ? body.visibleToVerifiedHr
          : profile.visibleToVerifiedHr,
      updatedAt: new Date().toISOString(),
    });

    user.name = profile.fullName;
    if (profile.headline) {
      user.title = profile.headline;
    }

    persistAll();
    res.json({ profile, user });
  });

  app.get(
    '/api/hr/candidates/:candidateId/profile',
    requireAuth,
    requireRole(['hr', 'company_admin']),
    (req: AuthedRequest, res) => {
      const db = getDb();
      const hrUser = req.authUser!;
      const org = db.organizations.find((o) => o.id === hrUser.organizationId);
      const targetUser = db.users.find(
        (u) => u.id === req.params.candidateId && u.roles.includes('candidate')
      );
      if (!targetUser) {
        res.status(404).json({ error: 'Candidate profile not found.' });
        return;
      }

      const profile = ensureCandidateProfileForUser(db, targetUser);
      const applicationsAtOrg = db.applications
        .filter(
          (a) => a.candidateId === targetUser.id && a.organizationId === hrUser.organizationId
        )
        .map((a) => ({
          id: a.id,
          jobId: a.jobId,
          jobTitle: a.jobTitle,
          stage: a.stage,
          applicationStatus: getNormalizedStatus(a),
          atsMatchScore: a.atsMatchScore,
          submittedAt: a.submittedAt || a.createdAt,
        }));

      const hasAppliedAtOrg = applicationsAtOrg.length > 0;
      const isDiscoverableToVerifiedHr =
        org?.status === 'verified' && profile.visibleToVerifiedHr;

      if (!hasAppliedAtOrg && !isDiscoverableToVerifiedHr) {
        res.status(403).json({
          error:
            'Candidate profile is private and only accessible after an application or verified directory opt-in.',
        });
        return;
      }

      const resumesSummary = db.resumes
        .filter((r) => r.candidateId === targetUser.id)
        .map((r) => ({
          id: r.id,
          label: r.label,
          targetRole: r.targetRole,
          updatedAt: r.updatedAt,
          skillsCount: r.data.skills.length,
        }));

      res.json({
        profile,
        avatarUrl: targetUser.avatarUrl,
        applicationsAtOrg,
        resumesSummary,
      });
    }
  );

  // ==========================================
  // CANDIDATE CAREER STUDIO, ATS & INTERVIEW
  // ==========================================

  app.post('/api/resumes', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const { id, label, templateId, targetRole, data } = req.body as {
      id?: string;
      label: string;
      templateId: ResumeTemplateId;
      targetRole: string;
      data: ResumeData;
    };
    if (!label?.trim() || !data?.fullName?.trim()) {
      res.status(400).json({ error: 'Resume label and full name are required.' });
      return;
    }
    const db = getDb();
    const user = req.authUser!;
    const existing = id ? db.resumes.find((r) => r.id === id && r.candidateId === user.id) : null;
    if (existing) {
      existing.label = label.trim();
      existing.templateId = templateId;
      existing.targetRole = targetRole.trim();
      existing.data = data;
      existing.updatedAt = new Date().toISOString();
      persistAll();
      res.json(existing);
      return;
    }

    const created = {
      id: `res-${Date.now()}`,
      candidateId: user.id,
      label: label.trim(),
      templateId: templateId || 'modern-minimal',
      targetRole: targetRole?.trim() || 'Software Engineer',
      data,
      updatedAt: new Date().toISOString(),
    };
    db.resumes.unshift(created);
    persistAll();
    res.status(201).json(created);
  });

  app.post('/api/ai/resume-assist', requireAuth, requireRole(['candidate']), async (req, res) => {
    const { bullet, role, targetJd } = req.body as {
      bullet?: string;
      role?: string;
      targetJd?: string;
    };
    if (!bullet?.trim()) {
      res.status(400).json({ error: 'Please provide a bullet point to enhance.' });
      return;
    }
    try {
      const result = await enhanceResumeBulletWithGemini({
        bullet: bullet.trim(),
        role: role?.trim() || 'Software Engineer',
        targetJd,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini AI resume assistant unavailable.',
      });
    }
  });

  app.post('/api/ats/analyze', requireAuth, requireRole(['candidate']), async (req: AuthedRequest, res) => {
    const { resumeVersionId, targetJobTitle, jobDescription, jobId, includeAiNarrative } =
      req.body as {
        resumeVersionId?: string;
        targetJobTitle?: string;
        jobDescription?: string;
        jobId?: string;
        includeAiNarrative?: boolean;
      };
    const db = getDb();
    const user = req.authUser!;
    const resume = db.resumes.find(
      (r) => r.id === resumeVersionId && r.candidateId === user.id
    );
    if (!resume) {
      res.status(404).json({ error: 'Selected resume version not found.' });
      return;
    }
    const job = jobId ? db.jobs.find((j) => j.id === jobId) : undefined;
    const jdText = jobDescription?.trim() || job?.description || '';
    const title = targetJobTitle?.trim() || job?.title || resume.targetRole;
    if (!jdText) {
      res.status(400).json({ error: 'Job description or target opening is required.' });
      return;
    }

    const report = runDeterministicAtsAnalysis({
      resume: resume.data,
      resumeVersionId: resume.id,
      resumeLabel: resume.label,
      candidateId: user.id,
      targetJobTitle: title,
      jobDescription: jdText,
      requiredSkillsOverride: job?.requiredSkills,
      preferredSkillsOverride: job?.preferredSkills,
    });

    if (includeAiNarrative) {
      try {
        report.aiInsights = await generateResumeAtsNarrativeWithGemini({
          resume: resume.data,
          targetJobTitle: title,
          jobDescription: jdText,
          matchedKeywords: report.matchedKeywords,
          missingRequiredSkills: report.missingRequiredSkills,
        });
      } catch (err) {
        report.aiInsights = `Gemini narrative unavailable (${err instanceof Error ? err.message : 'API error'}); showing transparent deterministic breakdown above.`;
      }
    }

    db.atsReports.unshift(report);
    persistAll();
    res.json(report);
  });

  app.post('/api/interviews/start', requireAuth, async (req: AuthedRequest, res) => {
    const { jobTitle, interviewType, difficulty, mode, jobId, recordingConsentGiven, candidateId } =
      req.body as {
        jobTitle?: string;
        interviewType?: 'Technical' | 'HR' | 'Behavioral' | 'Resume-Based';
        difficulty?: 'Entry' | 'Mid' | 'Senior';
        mode?: 'candidate_practice' | 'hr_evaluated';
        jobId?: string;
        recordingConsentGiven?: boolean;
        candidateId?: string;
      };
    if (!recordingConsentGiven) {
      res.status(400).json({
        error: 'Explicit candidate AI interview notice and consent acknowledgment is required.',
      });
      return;
    }
    const db = getDb();
    const user = req.authUser!;
    const targetCandidate =
      req.activeRole === 'hr' && candidateId
        ? db.users.find((u) => u.id === candidateId)
        : user;
    if (!targetCandidate) {
      res.status(404).json({ error: 'Candidate not found.' });
      return;
    }

    const resume = db.resumes.find((r) => r.candidateId === targetCandidate.id);
    const resolvedTitle = jobTitle?.trim() || 'Senior Frontend Engineer';
    const resolvedType = interviewType || 'Technical';
    const resolvedDifficulty = difficulty || 'Mid';

    let questionPayload: { question: string; rubricFocus: string };
    try {
      questionPayload = await generateInterviewQuestionWithGemini({
        jobTitle: resolvedTitle,
        interviewType: resolvedType,
        difficulty: resolvedDifficulty,
        previousQuestions: [],
        resumeSummary: resume?.data.summary,
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `Failed to generate interview question via Gemini: ${err.message}`
            : 'Gemini API unavailable.',
      });
      return;
    }

    const session = {
      id: `intv-${Date.now()}`,
      candidateId: targetCandidate.id,
      candidateName: targetCandidate.name,
      mode: mode || (req.activeRole === 'hr' ? 'hr_evaluated' : 'candidate_practice'),
      jobId,
      jobTitle: resolvedTitle,
      interviewType: resolvedType,
      difficulty: resolvedDifficulty,
      recordingConsentGiven: true,
      turns: [],
      status: 'active' as const,
      createdAt: new Date().toISOString(),
    };
    db.interviewSessions.unshift(session);
    persistAll();
    res.status(201).json({ session, nextQuestion: questionPayload });
  });

  app.post('/api/interviews/:id/answer', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const session = db.interviewSessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Interview session not found.' });
      return;
    }
    const { question, answer, finishSession } = req.body as {
      question?: string;
      answer?: string;
      finishSession?: boolean;
    };
    if (!question?.trim() || !answer?.trim()) {
      res.status(400).json({ error: 'Both question and candidate answer are required.' });
      return;
    }

    try {
      const category: InterviewEvaluationTurn['category'] =
        session.interviewType === 'HR'
          ? 'HR'
          : session.interviewType === 'Behavioral'
          ? 'Behavioral'
          : session.interviewType === 'Resume-Based'
          ? 'Resume-Deep-Dive'
          : 'Technical';

      const evaluation = await evaluateInterviewAnswerWithGemini({
        jobTitle: session.jobTitle,
        question: question.trim(),
        category,
        candidateAnswer: answer.trim(),
      });
      session.turns.push(evaluation);

      let nextQuestion: { question: string; rubricFocus: string } | null = null;
      if (finishSession) {
        session.status = 'completed';
      } else {
        nextQuestion = await generateInterviewQuestionWithGemini({
          jobTitle: session.jobTitle,
          interviewType: session.interviewType,
          difficulty: session.difficulty,
          previousQuestions: session.turns.map((t) => t.question),
        });
      }
      persistAll();
      res.json({ session, evaluation, nextQuestion });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini interview evaluation failed.',
      });
    }
  });

  // ==========================================
  // STAGE 1–6: JOB APPLICATION MANAGER ROUTES
  // ==========================================

  app.get('/api/jobs', (req, res) => {
    const db = getDb();
    const allPublic = buildAllPublicJobs(db);
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const workplaceType =
      typeof req.query.workplaceType === 'string'
        ? (req.query.workplaceType as JobDiscoveryFilters['workplaceType'])
        : undefined;
    const employmentType =
      typeof req.query.employmentType === 'string'
        ? (req.query.employmentType as JobDiscoveryFilters['employmentType'])
        : undefined;
    const experienceBand =
      typeof req.query.experienceBand === 'string'
        ? (req.query.experienceBand as JobDiscoveryFilters['experienceBand'])
        : undefined;
    const skills =
      typeof req.query.skills === 'string'
        ? req.query.skills.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
    const sort = (typeof req.query.sort === 'string' ? req.query.sort : 'relevant') as JobSortMode;
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));

    const filtered = filterAndSortJobs(
      allPublic,
      {
        query: q,
        workplaceType,
        employmentType,
        experienceBand,
        country: typeof req.query.country === 'string' ? req.query.country : undefined,
        state: typeof req.query.state === 'string' ? req.query.state : undefined,
        city: typeof req.query.city === 'string' ? req.query.city : undefined,
        salaryMinLpa: req.query.salaryMinLpa ? Number(req.query.salaryMinLpa) : undefined,
        salaryMaxLpa: req.query.salaryMaxLpa ? Number(req.query.salaryMaxLpa) : undefined,
        includeUndisclosedSalary: req.query.includeUndisclosedSalary === 'true',
        skills,
        education: typeof req.query.education === 'string' ? req.query.education : undefined,
        verifiedOnly: req.query.verifiedOnly === 'true',
        fresherFriendly: req.query.fresherFriendly === 'true',
        recentlyPostedDays: req.query.recentlyPostedDays
          ? Number(req.query.recentlyPostedDays)
          : undefined,
        includeClosed: req.query.includeClosed === 'true',
      },
      sort
    );

    const start = (page - 1) * pageSize;
    res.json({
      items: filtered.slice(start, start + pageSize),
      total: filtered.length,
      page,
      pageSize,
    });
  });

  app.get('/api/jobs/:jobId', (req, res) => {
    const db = getDb();
    const job = db.jobs.find((j) => j.id === req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job opening not found.' });
      return;
    }
    const org = db.organizations.find((o) => o.id === job.organizationId);
    res.json(buildPublicJobProjection(job, org));
  });

  // Saved Jobs
  app.get('/api/me/saved-jobs', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const saved = (db.savedJobs || []).filter((s) => s.candidateId === user.id);
    const items = saved
      .map((record) => {
        const job = db.jobs.find((j) => j.id === record.jobId);
        if (!job) return null;
        const org = db.organizations.find((o) => o.id === job.organizationId);
        return {
          ...record,
          job: buildPublicJobProjection(job, org),
        };
      })
      .filter(Boolean);
    res.json({ items });
  });

  app.post('/api/jobs/:jobId/save', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const job = db.jobs.find((j) => j.id === req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job opening not found.' });
      return;
    }
    if (!Array.isArray(db.savedJobs)) db.savedJobs = [];
    const existing = db.savedJobs.find(
      (s) => s.candidateId === user.id && s.jobId === job.id
    );
    if (existing) {
      res.json(existing);
      return;
    }
    const record = {
      id: `save-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      candidateId: user.id,
      jobId: job.id,
      organizationId: job.organizationId,
      savedAt: new Date().toISOString(),
    };
    db.savedJobs.unshift(record);
    persistAll();
    res.status(201).json(record);
  });

  app.delete('/api/jobs/:jobId/save', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    if (!Array.isArray(db.savedJobs)) db.savedJobs = [];
    const before = db.savedJobs.length;
    db.savedJobs = db.savedJobs.filter(
      (s) => !(s.candidateId === user.id && s.jobId === req.params.jobId)
    );
    if (db.savedJobs.length !== before) {
      persistAll();
    }
    res.json({ removed: before !== db.savedJobs.length, jobId: req.params.jobId });
  });

  // Smart Apply (Idempotent + Frozen Snapshot + Consent + Screening + Resilient Notifications)
  const handleSubmitJobApplication = (req: AuthedRequest, res: Response) => {
    const db = getDb();
    const user = req.authUser!;
    const jobId = req.params.jobId || (req.body as { jobId?: string }).jobId;
    const {
      resumeVersionId,
      uploadedDocument,
      coverLetter,
      screeningAnswers,
      consentApproved,
      idempotencyReference,
      candidatePhone,
      candidateLocation,
    } = req.body as {
      resumeVersionId?: string;
      uploadedDocument?: { fileName: string; mimeType: string; contentBase64: string } | null;
      coverLetter?: string;
      screeningAnswers?: ScreeningAnswer[];
      consentApproved?: boolean;
      idempotencyReference?: string;
      candidatePhone?: string;
      candidateLocation?: string;
    };

    const job = db.jobs.find((j) => j.id === jobId);
    const org = job ? db.organizations.find((o) => o.id === job.organizationId) : undefined;
    const resume = resumeVersionId
      ? db.resumes.find((r) => r.id === resumeVersionId)
      : uploadedDocument
      ? undefined
      : db.resumes.find((r) => r.candidateId === user.id);

    const validation = validateApplicationSubmission({
      candidateId: user.id,
      job,
      org,
      resume: resume || null,
      uploadedDocument: uploadedDocument || null,
      existingApplications: db.applications,
      idempotencyReference,
      screeningAnswers: screeningAnswers || [],
      consentApproved: consentApproved ?? true,
      candidateName: user.name,
      candidateEmail: user.email,
    });

    if (validation.idempotentReplay) {
      res.status(200).json(sanitizeApplicationForCandidate(validation.idempotentReplay));
      return;
    }
    if (!validation.ok) {
      res.status(validation.statusCode || 400).json({ error: validation.error });
      return;
    }

    const nowIso = new Date().toISOString();
    const applicationId = `app-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const snapshotId = `snap-${applicationId}`;

    let canonicalText = '';
    let snapshotHash = '';
    let resumeLabel = '';
    let snapshotRecord: ResumeSnapshotRecord;

    if (uploadedDocument) {
      const buf = Buffer.from(uploadedDocument.contentBase64, 'base64');
      snapshotHash = sha256Hex(buf.toString('base64'));
      const textPreview =
        uploadedDocument.mimeType === 'text/plain'
          ? buf.toString('utf8').slice(0, 4000)
          : `PDF Attachment: ${uploadedDocument.fileName} (${buf.byteLength} bytes) · SHA-256 ${snapshotHash}`;
      resumeLabel = uploadedDocument.fileName;
      snapshotRecord = {
        snapshotId,
        applicationId,
        candidateId: user.id,
        resumeVersionId: `upload-${Date.now()}`,
        resumeLabel,
        fileName: uploadedDocument.fileName,
        mimeType: uploadedDocument.mimeType,
        sourceType: 'uploaded_document',
        sha256Hash: snapshotHash,
        uploadedContentBase64: uploadedDocument.contentBase64,
        textPreview,
        originalMetadata: {
          targetRole: job!.title,
          updatedAt: nowIso,
        },
        submittedAt: nowIso,
      };
      canonicalText = textPreview;
    } else {
      const frozenData = structuredClone(resume!.data);
      canonicalText = buildCanonicalResumeText(frozenData);
      snapshotHash = sha256Hex(canonicalText);
      resumeLabel = resume!.label;
      snapshotRecord = {
        snapshotId,
        applicationId,
        candidateId: user.id,
        resumeVersionId: resume!.id,
        resumeLabel,
        fileName: `${user.name.replace(/\s+/g, '_')}_${resume!.label.replace(/[^a-z0-9]+/gi, '_')}.json`,
        mimeType: 'application/json',
        sourceType: 'career_studio',
        sha256Hash: snapshotHash,
        frozenResumeData: frozenData,
        textPreview: canonicalText,
        originalMetadata: {
          targetRole: resume!.targetRole,
          templateId: resume!.templateId,
          updatedAt: resume!.updatedAt,
        },
        submittedAt: nowIso,
      };
    }

    const ats = resume
      ? runDeterministicAtsAnalysis({
          resume: resume.data,
          resumeVersionId: resume.id,
          resumeLabel: resume.label,
          candidateId: user.id,
          targetJobTitle: job!.title,
          jobDescription: job!.description,
          requiredSkillsOverride: job!.requiredSkills,
          preferredSkillsOverride: job!.preferredSkills,
        })
      : {
          compatibilityScore: 70,
          matchedKeywords: job!.requiredSkills.filter((s) =>
            canonicalText.toLowerCase().includes(s.toLowerCase())
          ),
          missingRequiredSkills: job!.requiredSkills.filter(
            (s) => !canonicalText.toLowerCase().includes(s.toLowerCase())
          ),
        };

    if (!Array.isArray(db.resumeSnapshots)) db.resumeSnapshots = [];
    db.resumeSnapshots.unshift(snapshotRecord);

    const normalizedAnswers: ScreeningAnswer[] = (job!.screeningQuestions || []).map((q) => {
      const found = (screeningAnswers || []).find((a) => a.questionId === q.id);
      return {
        questionId: q.id,
        prompt: q.prompt,
        answer: found?.answer?.trim() || '',
      };
    });

    const application: JobApplication = {
      id: applicationId,
      jobId: job!.id,
      jobTitle: job!.title,
      organizationId: job!.organizationId,
      organizationName: job!.organizationName,
      candidateId: user.id,
      candidateName: user.name,
      candidateEmail: user.email,
      candidatePhone: candidatePhone?.trim() || resume?.data.phone || '',
      candidateLocation: candidateLocation?.trim() || resume?.data.location || '',
      resumeVersionId: snapshotRecord.resumeVersionId,
      resumeLabel,
      submittedResumeSnapshotId: snapshotId,
      submittedResumeHash: snapshotHash,
      coverLetterSnapshot: coverLetter?.trim() || '',
      screeningAnswers: normalizedAnswers,
      consentSnapshot: {
        approved: true,
        policyVersion: 'OFRION-CANDIDATE-PRIVACY-2026-v1',
        consentedAt: nowIso,
        disclosedFields: [
          'Candidate name, email, phone & location',
          `Frozen Resume Snapshot (${resumeLabel})`,
          ...(coverLetter?.trim() ? ['Cover letter'] : []),
          ...(normalizedAnswers.length > 0 ? ['Screening question answers'] : []),
        ],
      },
      idempotencyReference: idempotencyReference?.trim() || `auto-${applicationId}`,
      stage: 'Applied',
      applicationStatus: 'applied',
      atsMatchScore: ats.compatibilityScore,
      matchedSkills: ats.matchedKeywords,
      missingSkills: ats.missingRequiredSkills,
      history: [
        {
          stage: 'Applied',
          actorName: user.name,
          note: `Submitted frozen snapshot "${resumeLabel}" (${snapshotHash.slice(0, 12)}…).`,
          timestamp: nowIso,
        },
      ],
      submittedAt: nowIso,
      updatedAt: nowIso,
      createdAt: nowIso,
    };

    db.applications.unshift(application);

    if (!Array.isArray(db.applicationPrivate)) db.applicationPrivate = [];
    db.applicationPrivate.unshift({
      applicationId,
      organizationId: job!.organizationId,
      internalNotes: '',
      privateAssessmentReferences: [],
      reviewerReferences: [],
      internalDecisionMetadata: {},
      updatedAt: nowIso,
    });

    const submitEvent = appendApplicationEvent(db, {
      applicationId,
      candidateId: user.id,
      organizationId: job!.organizationId,
      actorId: user.id,
      actorName: user.name,
      actorRole: 'candidate',
      eventType: 'application_submitted',
      newStatus: 'applied',
      candidateVisibleMessage: `Application submitted with frozen snapshot "${resumeLabel}" (SHA-256 ${snapshotHash.slice(0, 12)}…).`,
      metadata: { snapshotId, sha256Prefix: snapshotHash.slice(0, 16) },
      createdAt: nowIso,
    });

    createNotificationSafe(db, {
      recipientId: user.id,
      category: 'application_updates',
      title: `Application submitted · ${job!.title}`,
      description: `Your application to ${job!.organizationName} is recorded with frozen resume snapshot ${snapshotHash.slice(0, 10)}….`,
      relatedApplicationId: applicationId,
      relatedJobId: job!.id,
      actionRoute: 'applications',
    });

    const orgHrs = db.users.filter(
      (u) => u.organizationId === job!.organizationId && u.roles.includes('hr')
    );
    for (const hrUser of orgHrs) {
      createNotificationSafe(db, {
        recipientId: hrUser.id,
        category: 'application_updates',
        title: `New applicant · ${user.name} for ${job!.title}`,
        description: `Review frozen resume snapshot "${resumeLabel}" in Jobs & Pipeline.`,
        relatedApplicationId: applicationId,
        relatedJobId: job!.id,
        actionRoute: 'pipeline',
      });
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'APPLICATION_SUBMITTED',
      resourceType: 'application',
      resourceId: applicationId,
      detail: `Submitted application to ${job!.title} (${job!.organizationName}) with frozen snapshot SHA-256 ${snapshotHash.slice(0, 16)}….`,
    });

    persistAll();
    res.status(201).json({
      application: sanitizeApplicationForCandidate(application),
      snapshot: summarizeSnapshot(snapshotRecord),
      event: submitEvent,
    });
  };

  app.post('/api/jobs/:jobId/applications', requireAuth, requireRole(['candidate']), handleSubmitJobApplication);
  app.post('/api/applications', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const { jobId, resumeVersionId } = req.body as { jobId?: string; resumeVersionId?: string };
    req.params.jobId = jobId || '';
    req.body = { ...req.body, resumeVersionId, consentApproved: req.body?.consentApproved ?? true };
    handleSubmitJobApplication(req, res);
  });

  app.get('/api/me/applications', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const items = db.applications
      .filter((a) => a.candidateId === user.id)
      .map(sanitizeApplicationForCandidate);
    res.json({ items });
  });

  app.get('/api/applications/:applicationId', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const role = req.activeRole!;
    const appRecord = db.applications.find((a) => a.id === req.params.applicationId);
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const isCandidateOwner = role === 'candidate' && appRecord.candidateId === user.id;
    const isAuthorizedOrgHr =
      (role === 'hr' || role === 'company_admin') &&
      appRecord.organizationId === user.organizationId;

    if (!isCandidateOwner && !isAuthorizedOrgHr) {
      res.status(403).json({ error: 'You do not have permission to view this application.' });
      return;
    }

    const events = (db.applicationEvents || []).filter(
      (e) => e.applicationId === appRecord.id
    );
    const messages = (db.applicationMessages || []).filter(
      (m) => m.applicationId === appRecord.id
    );
    const interviews = (db.interviewInvites || []).filter(
      (i) => i.applicationId === appRecord.id
    );
    const snapshot = (db.resumeSnapshots || []).find(
      (s) => s.snapshotId === appRecord.submittedResumeSnapshotId
    );
    const privateRecord = isAuthorizedOrgHr
      ? (db.applicationPrivate || []).find((p) => p.applicationId === appRecord.id)
      : undefined;

    res.json({
      application: isAuthorizedOrgHr
        ? hydrateHrApplication(db, appRecord)
        : sanitizeApplicationForCandidate(appRecord),
      events,
      messages,
      interviews,
      snapshot: snapshot ? summarizeSnapshot(snapshot) : null,
      ...(isAuthorizedOrgHr ? { privateRecord } : {}),
    });
  });

  app.get('/api/applications/:applicationId/snapshot', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const role = req.activeRole!;
    const appRecord = db.applications.find((a) => a.id === req.params.applicationId);
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const isCandidateOwner = role === 'candidate' && appRecord.candidateId === user.id;
    const isAuthorizedOrgHr =
      (role === 'hr' || role === 'company_admin') &&
      appRecord.organizationId === user.organizationId;
    if (!isCandidateOwner && !isAuthorizedOrgHr) {
      res.status(403).json({ error: 'Forbidden: snapshot access restricted to owner or hiring organization.' });
      return;
    }

    const snapshot = (db.resumeSnapshots || []).find(
      (s) => s.snapshotId === appRecord.submittedResumeSnapshotId || s.applicationId === appRecord.id
    );
    if (!snapshot) {
      res.status(404).json({ error: 'Submitted resume snapshot not found.' });
      return;
    }
    res.json(snapshot);
  });

  app.get('/api/applications/:applicationId/events', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const role = req.activeRole!;
    const appRecord = db.applications.find((a) => a.id === req.params.applicationId);
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const allowed =
      (role === 'candidate' && appRecord.candidateId === user.id) ||
      ((role === 'hr' || role === 'company_admin') &&
        appRecord.organizationId === user.organizationId);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    res.json({
      events: (db.applicationEvents || []).filter((e) => e.applicationId === appRecord.id),
    });
  });

  app.post('/api/applications/:id/withdraw', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const { reason } = (req.body || {}) as { reason?: string };
    const appRecord = db.applications.find(
      (a) => a.id === req.params.id && a.candidateId === user.id
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const prevStatus = getNormalizedStatus(appRecord);
    const check = canTransitionApplicationStatus(prevStatus, 'withdrawn', 'candidate');
    if (!check.allowed) {
      res.status(409).json({ error: check.reason });
      return;
    }

    const nowIso = new Date().toISOString();
    appRecord.stage = 'Withdrawn';
    appRecord.applicationStatus = 'withdrawn';
    appRecord.withdrawnAt = nowIso;
    appRecord.updatedAt = nowIso;
    appRecord.history.push({
      stage: 'Withdrawn',
      actorName: user.name,
      note: reason?.trim() || 'Withdrawn by candidate.',
      timestamp: nowIso,
    });

    const withdrawEvent = appendApplicationEvent(db, {
      applicationId: appRecord.id,
      candidateId: user.id,
      organizationId: appRecord.organizationId,
      actorId: user.id,
      actorName: user.name,
      actorRole: 'candidate',
      eventType: 'application_withdrawn',
      previousStatus: prevStatus,
      newStatus: 'withdrawn',
      candidateVisibleMessage: reason?.trim()
        ? `Application withdrawn by candidate (${reason.trim()}).`
        : 'Application withdrawn by candidate.',
      createdAt: nowIso,
    });

    // Cancel any open interview invites associated with this withdrawn application
    for (const inv of db.interviewInvites || []) {
      if (
        inv.applicationId === appRecord.id &&
        ['invited', 'awaiting_response', 'confirmed', 'reschedule_requested'].includes(
          inv.interviewStatus
        )
      ) {
        inv.interviewStatus = 'cancelled';
        inv.updatedAt = nowIso;
        appendApplicationEvent(db, {
          applicationId: appRecord.id,
          candidateId: user.id,
          organizationId: appRecord.organizationId,
          actorId: user.id,
          actorName: user.name,
          actorRole: 'candidate',
          eventType: 'interview_cancelled',
          candidateVisibleMessage: `Scheduled ${inv.interviewType} interview cancelled due to application withdrawal.`,
          createdAt: nowIso,
        });
      }
    }

    const orgHrs = db.users.filter(
      (u) => u.organizationId === appRecord.organizationId && u.roles.includes('hr')
    );
    for (const hrUser of orgHrs) {
      createNotificationSafe(db, {
        recipientId: hrUser.id,
        category: 'application_updates',
        title: `Application withdrawn · ${user.name}`,
        description: `${user.name} withdrew their application for ${appRecord.jobTitle}.`,
        relatedApplicationId: appRecord.id,
        relatedJobId: appRecord.jobId,
        actionRoute: 'pipeline',
      });
    }

    persistAll();
    res.json({
      application: sanitizeApplicationForCandidate(appRecord),
      event: withdrawEvent,
    });
  });

  app.post('/api/applications/:applicationId/messages', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const { messageBody } = req.body as { messageBody?: string };
    if (!messageBody?.trim()) {
      res.status(400).json({ error: 'Message body is required.' });
      return;
    }
    const appRecord = db.applications.find(
      (a) => a.id === req.params.applicationId && a.candidateId === user.id
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const hrRecipient = db.users.find(
      (u) => u.organizationId === appRecord.organizationId && u.roles.includes('hr')
    );
    const nowIso = new Date().toISOString();
    const msg: ApplicationMessage = {
      messageId: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      applicationId: appRecord.id,
      senderId: user.id,
      senderName: user.name,
      senderRole: 'candidate',
      recipientId: hrRecipient?.id || appRecord.organizationId,
      messageBody: messageBody.trim(),
      messageType: 'candidate_reply',
      createdAt: nowIso,
    };
    if (!Array.isArray(db.applicationMessages)) db.applicationMessages = [];
    db.applicationMessages.push(msg);

    if (hrRecipient) {
      createNotificationSafe(db, {
        recipientId: hrRecipient.id,
        category: 'recruiter_messages',
        title: `Message from ${user.name} · ${appRecord.jobTitle}`,
        description: messageBody.trim().slice(0, 120),
        relatedApplicationId: appRecord.id,
        relatedJobId: appRecord.jobId,
        actionRoute: 'pipeline',
      });
    }
    persistAll();
    res.status(201).json(msg);
  });

  app.post('/api/applications/:applicationId/process-feedback', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const appRecord = db.applications.find(
      (a) => a.id === req.params.applicationId && a.candidateId === user.id
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const {
      clarityRating,
      communicationRating,
      fairnessRating,
      comment,
      isAnonymous,
    } = req.body as {
      clarityRating?: number;
      communicationRating?: number;
      fairnessRating?: number;
      comment?: string;
      isAnonymous?: boolean;
    };

    const validation = validateProcessFeedbackInput({
      clarityRating,
      communicationRating,
      fairnessRating,
      comment,
    });
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    if (!Array.isArray(db.candidateProcessFeedbacks)) {
      db.candidateProcessFeedbacks = [];
    }

    const nowIso = new Date().toISOString();
    const overallExperienceScore = computeProcessExperienceScore(
      clarityRating!,
      communicationRating!,
      fairnessRating!
    );
    const existing = db.candidateProcessFeedbacks.find(
      (item) => item.applicationId === appRecord.id && item.candidateId === user.id
    );

    let saved: CandidateProcessFeedback;
    if (existing) {
      existing.clarityRating = clarityRating!;
      existing.communicationRating = communicationRating!;
      existing.fairnessRating = fairnessRating!;
      existing.overallExperienceScore = overallExperienceScore;
      existing.comment = comment!.trim();
      existing.isAnonymous = Boolean(isAnonymous);
      existing.createdAt = nowIso;
      saved = existing;
    } else {
      saved = {
        id: `cpfb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        applicationId: appRecord.id,
        jobId: appRecord.jobId,
        jobTitle: appRecord.jobTitle,
        organizationId: appRecord.organizationId,
        organizationName: appRecord.organizationName,
        candidateId: user.id,
        candidateName: user.name,
        clarityRating: clarityRating!,
        communicationRating: communicationRating!,
        fairnessRating: fairnessRating!,
        overallExperienceScore,
        comment: comment!.trim(),
        isAnonymous: Boolean(isAnonymous),
        createdAt: nowIso,
      };
      db.candidateProcessFeedbacks.unshift(saved);
    }

    const hrRecipient = db.users.find(
      (u) => u.organizationId === appRecord.organizationId && u.roles.includes('hr')
    );
    if (hrRecipient) {
      const displayActor = Boolean(isAnonymous) ? 'Anonymous Candidate' : user.name;
      createNotificationSafe(db, {
        recipientId: hrRecipient.id,
        category: 'recruiter_messages',
        title: `Hiring experience feedback · ${appRecord.jobTitle}`,
        description: `${displayActor} rated the recruitment process ${overallExperienceScore}/5.`,
        relatedApplicationId: appRecord.id,
        relatedJobId: appRecord.jobId,
        actionRoute: 'feedback',
      });
    }

    persistAll();
    res.status(201).json(saved);
  });

  // Stage 6: Candidate-Private Job Fit Intelligence
  app.post('/api/jobs/:jobId/fit-analysis', requireAuth, requireRole(['candidate']), async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const { resumeVersionId, includeAiExplanation } = req.body as {
      resumeVersionId?: string;
      includeAiExplanation?: boolean;
    };
    const job = db.jobs.find((j) => j.id === req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job opening not found.' });
      return;
    }
    const resume = db.resumes.find(
      (r) => r.id === resumeVersionId && r.candidateId === user.id
    );
    if (!resume) {
      res.status(404).json({ error: 'Selected resume version not found in your Career Studio.' });
      return;
    }

    const ats = runDeterministicAtsAnalysis({
      resume: resume.data,
      resumeVersionId: resume.id,
      resumeLabel: resume.label,
      candidateId: user.id,
      targetJobTitle: job.title,
      jobDescription: job.description,
      requiredSkillsOverride: job.requiredSkills,
      preferredSkillsOverride: job.preferredSkills,
    });

    const relevantProjects = resume.data.projects
      .filter((p) => {
        const txt = `${p.name} ${p.techStack} ${p.summary}`.toLowerCase();
        return [...job.requiredSkills, ...job.preferredSkills].some((s) =>
          txt.includes(s.toLowerCase())
        );
      })
      .map((p) => `${p.name} (${p.techStack}): ${p.summary}`);

    const educationMatch = job.educationRequirements
      ? resume.data.education.length > 0
        ? `Listed ${resume.data.education.map((e) => e.degree).join(', ')} compared against "${job.educationRequirements}".`
        : `No formal education section detected; role notes "${job.educationRequirements}".`
      : 'No mandatory degree restriction specified.';

    let aiDetails: Awaited<ReturnType<typeof generateJobFitExplanationWithGemini>> | null = null;
    let aiUnavailableNote: string | null = null;

    if (includeAiExplanation) {
      try {
        aiDetails = await generateJobFitExplanationWithGemini({
          jobTitle: job.title,
          companyName: job.organizationName,
          requiredSkills: job.requiredSkills,
          preferredSkills: job.preferredSkills,
          jobDescription: job.description,
          resume: resume.data,
          matchedSkills: ats.matchedKeywords,
          missingRequiredSkills: ats.missingRequiredSkills,
        });
      } catch (err) {
        aiUnavailableNote =
          err instanceof Error ? err.message : 'Gemini explanation unavailable.';
      }
    }

    res.json({
      privateToCandidate: true,
      disclaimer:
        'Private diagnostic analysis for your preparation only. Never auto-disclosed to employers and never used for automated rejection.',
      jobId: job.id,
      jobTitle: job.title,
      resumeVersionId: resume.id,
      resumeLabel: resume.label,
      atsReport: ats,
      relevantProjects,
      educationMatch,
      aiExplanation: aiDetails,
      aiUnavailableNote,
    });
  });

  // ==========================================
  // INTERVIEW MANAGEMENT & NOTIFICATIONS
  // ==========================================

  app.get('/api/me/interviews', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const items = (db.interviewInvites || []).filter((i) => i.candidateId === user.id);
    res.json({ items, preferredTimeZone: user.preferredTimeZone || 'Asia/Kolkata' });
  });

  app.patch('/api/me/preferences/timezone', requireAuth, (req: AuthedRequest, res) => {
    const { timeZone } = req.body as { timeZone?: string };
    if (!timeZone?.trim()) {
      res.status(400).json({ error: 'Time zone identifier is required.' });
      return;
    }
    try {
      Intl.DateTimeFormat('en-US', { timeZone: timeZone.trim() }).format(new Date());
    } catch {
      res.status(400).json({ error: 'Invalid IANA time zone identifier.' });
      return;
    }
    req.authUser!.preferredTimeZone = timeZone.trim();
    persistAll();
    res.json({ preferredTimeZone: req.authUser!.preferredTimeZone });
  });

  app.post('/api/interviews/:interviewId/respond', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const { action, reason, proposedAt } = req.body as {
      action?: 'accepted' | 'declined' | 'reschedule_requested';
      reason?: string;
      proposedAt?: string;
    };
    const invite = (db.interviewInvites || []).find(
      (i) => i.interviewId === req.params.interviewId && i.candidateId === user.id
    );
    if (!invite) {
      res.status(404).json({ error: 'Interview invitation not found.' });
      return;
    }

    const targetStatus =
      action === 'accepted'
        ? 'confirmed'
        : action === 'declined'
        ? 'cancelled'
        : action === 'reschedule_requested'
        ? 'reschedule_requested'
        : null;

    if (!targetStatus) {
      res.status(400).json({ error: 'Response action must be accepted, declined, or reschedule_requested.' });
      return;
    }
    if ((action === 'declined' || action === 'reschedule_requested') && !reason?.trim()) {
      res.status(400).json({ error: 'Please provide a brief reason when declining or requesting a reschedule.' });
      return;
    }

    const check = canTransitionInterviewStatus(invite.interviewStatus, targetStatus, 'candidate');
    if (!check.allowed) {
      res.status(409).json({ error: check.reason });
      return;
    }

    const nowIso = new Date().toISOString();
    invite.interviewStatus = targetStatus;
    invite.candidateResponse = {
      action: action!,
      reason: reason?.trim(),
      proposedAt: proposedAt?.trim(),
      respondedAt: nowIso,
    };
    invite.updatedAt = nowIso;

    const ev = appendApplicationEvent(db, {
      applicationId: invite.applicationId,
      candidateId: user.id,
      organizationId: invite.organizationId,
      actorId: user.id,
      actorName: user.name,
      actorRole: 'candidate',
      eventType: 'interview_responded',
      candidateVisibleMessage:
        action === 'accepted'
          ? `Candidate confirmed ${invite.interviewType} interview invitation.`
          : action === 'declined'
          ? `Candidate declined ${invite.interviewType} interview (${reason?.trim()}).`
          : `Candidate requested reschedule for ${invite.interviewType} interview (${reason?.trim()}).`,
      createdAt: nowIso,
    });

    const hrRecipient = db.users.find((u) => u.id === invite.createdBy) ||
      db.users.find((u) => u.organizationId === invite.organizationId && u.roles.includes('hr'));
    if (hrRecipient) {
      createNotificationSafe(db, {
        recipientId: hrRecipient.id,
        category: 'interview_changes',
        title: `Interview ${action === 'accepted' ? 'confirmed' : action === 'declined' ? 'declined' : 'reschedule requested'} · ${user.name}`,
        description: `${invite.jobTitle}${reason?.trim() ? ` — ${reason.trim()}` : ''}`,
        relatedApplicationId: invite.applicationId,
        relatedJobId: invite.jobId,
        actionRoute: 'pipeline',
      });
    }

    persistAll();
    res.json({ interview: invite, event: ev });
  });

  app.get('/api/me/notifications', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));

    let list = (db.notifications || []).filter((n) => n.recipientId === user.id);
    if (category && category !== 'all') {
      list = list.filter((n) => n.category === category);
    }
    const start = (page - 1) * pageSize;
    res.json({
      items: list.slice(start, start + pageSize),
      total: list.length,
      unreadCount: (db.notifications || []).filter((n) => n.recipientId === user.id && !n.isRead).length,
      page,
      pageSize,
    });
  });

  app.patch('/api/me/notifications/:notificationId/read', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const notif = (db.notifications || []).find(
      (n) => n.notificationId === req.params.notificationId && n.recipientId === user.id
    );
    if (!notif) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    notif.isRead = true;
    persistAll();
    res.json(notif);
  });

  app.post('/api/me/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    let updatedCount = 0;
    for (const n of db.notifications || []) {
      if (n.recipientId === user.id && !n.isRead) {
        n.isRead = true;
        updatedCount += 1;
      }
    }
    if (updatedCount > 0) persistAll();
    res.json({ updatedCount });
  });

  // ==========================================
  // HR JOBS, PIPELINE, INTERVIEWS & MESSAGES
  // ==========================================

  app.post('/api/jobs', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const org = access.org;
    const {
      title,
      department,
      location,
      workplaceType,
      country,
      state,
      city,
      employmentType,
      experienceMinYears,
      experienceMaxYears,
      compensationRangeLabel,
      salaryMin,
      salaryMax,
      salaryDisclosureStatus,
      educationRequirements,
      requiredSkills,
      preferredSkills,
      responsibilities,
      benefits,
      recruitmentStages,
      screeningQuestions,
      applicationDeadline,
      description,
      status,
    } = req.body as {
      title?: string;
      department?: string;
      location?: string;
      workplaceType?: WorkplaceType;
      country?: string;
      state?: string;
      city?: string;
      employmentType?: 'Full-time' | 'Part-time' | 'Internship' | 'Contract';
      experienceMinYears?: number;
      experienceMaxYears?: number;
      compensationRangeLabel?: string;
      salaryMin?: number;
      salaryMax?: number;
      salaryDisclosureStatus?: 'disclosed' | 'undisclosed';
      educationRequirements?: string;
      requiredSkills?: string[];
      preferredSkills?: string[];
      responsibilities?: string[];
      benefits?: string[];
      recruitmentStages?: string[];
      screeningQuestions?: ScreeningQuestion[];
      applicationDeadline?: string;
      description?: string;
      status?: JobStatus;
    };
    if (!title?.trim() || !description?.trim()) {
      res.status(400).json({ error: 'Job title and description are required.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const resolvedStatus: JobStatus = status || 'published';
    const created = {
      id: `job-${Date.now()}`,
      organizationId: org.id,
      organizationName: org.name,
      createdBy: user.id,
      slug: title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title: title.trim(),
      department: department?.trim() || 'Engineering',
      location: location?.trim() || city?.trim() || 'Bengaluru, Karnataka',
      workplaceType: workplaceType || 'Hybrid',
      country: country?.trim() || 'India',
      state: state?.trim() || '',
      city: city?.trim() || '',
      employmentType: employmentType || 'Full-time',
      experienceMinYears: Number(experienceMinYears) || 0,
      experienceMaxYears: experienceMaxYears ? Number(experienceMaxYears) : undefined,
      compensationRangeLabel:
        salaryDisclosureStatus === 'undisclosed'
          ? 'Compensation Not Disclosed'
          : compensationRangeLabel?.trim() || 'Competitive CTC',
      salaryMin: salaryMin ? Number(salaryMin) : undefined,
      salaryMax: salaryMax ? Number(salaryMax) : undefined,
      salaryCurrency: 'INR' as const,
      salaryDisclosureStatus: salaryDisclosureStatus || 'disclosed',
      educationRequirements: educationRequirements?.trim() || '',
      requiredSkills: (requiredSkills || []).filter(Boolean),
      preferredSkills: (preferredSkills || []).filter(Boolean),
      responsibilities: (responsibilities || []).filter(Boolean),
      benefits: (benefits || []).filter(Boolean),
      recruitmentStages:
        recruitmentStages && recruitmentStages.length > 0
          ? recruitmentStages
          : ['Application Review', 'Technical Interview', 'HR Discussion', 'Final Selection'],
      screeningQuestions: screeningQuestions || [],
      applicationDeadline:
        applicationDeadline || new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString(),
      allowReapplyAfterWithdraw: true,
      description: description.trim(),
      status: resolvedStatus,
      publishedAt: resolvedStatus === 'published' ? nowIso : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.jobs.unshift(created);
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'JOB_PUBLISHED',
      resourceType: 'job',
      resourceId: created.id,
      detail: `Created role "${created.title}" (${created.status}) for ${org.name}.`,
    });
    persistAll();
    res.status(201).json(created);
  });

  app.patch('/api/hr/jobs/:jobId', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const job = db.jobs.find(
      (j) => j.id === req.params.jobId && j.organizationId === user.organizationId
    );
    if (!job) {
      res.status(404).json({ error: 'Job opening not found in your organization.' });
      return;
    }
    const { status, applicationDeadline, compensationRangeLabel, title, description } = req.body as {
      status?: JobStatus;
      applicationDeadline?: string;
      compensationRangeLabel?: string;
      title?: string;
      description?: string;
    };
    if (status) {
      job.status = status;
      if (status === 'published' && !job.publishedAt) {
        job.publishedAt = new Date().toISOString();
      }
    }
    if (applicationDeadline) job.applicationDeadline = applicationDeadline;
    if (compensationRangeLabel) job.compensationRangeLabel = compensationRangeLabel;
    if (title?.trim()) job.title = title.trim();
    if (description?.trim()) job.description = description.trim();
    job.updatedAt = new Date().toISOString();

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'JOB_UPDATED',
      resourceType: 'job',
      resourceId: job.id,
      detail: `Updated role "${job.title}" status to ${job.status}.`,
    });
    persistAll();
    res.json(job);
  });

  app.get('/api/hr/jobs/:jobId/applications', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const job = db.jobs.find(
      (j) => j.id === req.params.jobId && j.organizationId === user.organizationId
    );
    if (!job) {
      res.status(404).json({ error: 'Job opening not found in your organization.' });
      return;
    }
    const items = db.applications
      .filter((a) => a.jobId === job.id && a.organizationId === user.organizationId)
      .map((a) => hydrateHrApplication(db, a));
    res.json({ items });
  });

  const handleHrStatusUpdate = (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const db = getDb();
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const appId = req.params.applicationId || req.params.id;
    const appRecord = db.applications.find(
      (a) => a.id === appId && a.organizationId === user.organizationId
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found in your organization.' });
      return;
    }
    const { stage, status, recruiterNotes, candidateMessage } = req.body as {
      stage?: ApplicationStage;
      status?: ApplicationStatus;
      recruiterNotes?: string;
      candidateMessage?: string;
    };

    const prevStatus = getNormalizedStatus(appRecord);
    const targetStatus = status || (stage ? toApplicationStatus(stage) : prevStatus);
    const targetStage = toApplicationStage(targetStatus);

    if (targetStatus !== prevStatus) {
      const check = canTransitionApplicationStatus(prevStatus, targetStatus, req.activeRole!);
      if (!check.allowed) {
        res.status(409).json({ error: check.reason });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    appRecord.stage = targetStage;
    appRecord.applicationStatus = targetStatus;
    appRecord.updatedAt = nowIso;

    // Store internal recruiter notes strictly in separate private collection!
    if (!Array.isArray(db.applicationPrivate)) db.applicationPrivate = [];
    let priv = db.applicationPrivate.find((p) => p.applicationId === appRecord.id);
    if (!priv) {
      priv = {
        applicationId: appRecord.id,
        organizationId: appRecord.organizationId,
        internalNotes: '',
        privateAssessmentReferences: [],
        reviewerReferences: [user.id],
        internalDecisionMetadata: {},
        updatedAt: nowIso,
      };
      db.applicationPrivate.unshift(priv);
    }
    if (typeof recruiterNotes === 'string') {
      priv.internalNotes = recruiterNotes;
      priv.updatedAt = nowIso;
    }

    const publicTimelineMsg =
      candidateMessage?.trim() ||
      (targetStatus !== prevStatus
        ? `Application status updated to ${APPLICATION_STATUS_LABELS[targetStatus]} by ${appRecord.organizationName}.${
            targetStatus === 'selected'
              ? ' Official offer issuance is managed separately in Offer Passport.'
              : ''
          }`
        : undefined);

    if (publicTimelineMsg) {
      appRecord.history.push({
        stage: targetStage,
        actorName: user.name,
        note: publicTimelineMsg,
        timestamp: nowIso,
      });
    }

    let createdEvent: ApplicationEvent | null = null;
    if (targetStatus !== prevStatus) {
      createdEvent = appendApplicationEvent(db, {
        applicationId: appRecord.id,
        candidateId: appRecord.candidateId,
        organizationId: appRecord.organizationId,
        actorId: user.id,
        actorName: user.name,
        actorRole: req.activeRole!,
        eventType: 'status_changed',
        previousStatus: prevStatus,
        newStatus: targetStatus,
        candidateVisibleMessage: publicTimelineMsg!,
        createdAt: nowIso,
      });

      const notifCat: NotificationCategory =
        targetStatus === 'selected' || targetStatus === 'not_selected'
          ? 'application_decisions'
          : 'application_updates';
      createNotificationSafe(db, {
        recipientId: appRecord.candidateId,
        category: notifCat,
        title: `${APPLICATION_STATUS_LABELS[targetStatus]} · ${appRecord.jobTitle}`,
        description: publicTimelineMsg!,
        relatedApplicationId: appRecord.id,
        relatedJobId: appRecord.jobId,
        actionRoute: 'applications',
      });
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'APPLICATION_STATUS_UPDATED',
      resourceType: 'application',
      resourceId: appRecord.id,
      detail: `Updated ${appRecord.candidateName} (${appRecord.jobTitle}) from ${prevStatus} to ${targetStatus}.`,
    });

    persistAll();
    res.json({
      application: hydrateHrApplication(db, appRecord),
      event: createdEvent,
      privateRecord: priv,
    });
  };

  app.patch('/api/hr/applications/:applicationId/status', requireAuth, requireRole(['hr', 'company_admin']), handleHrStatusUpdate);
  app.patch('/api/applications/:id/stage', requireAuth, requireRole(['hr', 'company_admin']), handleHrStatusUpdate);

  app.post('/api/hr/applications/:applicationId/interviews', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const appRecord = db.applications.find(
      (a) => a.id === req.params.applicationId && a.organizationId === user.organizationId
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found in your organization.' });
      return;
    }
    if (getNormalizedStatus(appRecord) === 'withdrawn') {
      res.status(409).json({ error: 'Cannot schedule interview for a withdrawn application.' });
      return;
    }

    const {
      interviewType,
      interviewFormat,
      scheduledAt,
      durationMinutes,
      timeZone,
      locationOrMeetingReference,
      instructions,
    } = req.body as {
      interviewType?: InterviewInvite['interviewType'];
      interviewFormat?: InterviewFormat;
      scheduledAt?: string;
      durationMinutes?: number;
      timeZone?: string;
      locationOrMeetingReference?: string;
      instructions?: string;
    };

    if (!scheduledAt || Number.isNaN(Date.parse(scheduledAt))) {
      res.status(400).json({ error: 'Valid UTC scheduledAt timestamp is required.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const invite: InterviewInvite = {
      interviewId: `intv-inv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      applicationId: appRecord.id,
      jobId: appRecord.jobId,
      jobTitle: appRecord.jobTitle,
      organizationId: appRecord.organizationId,
      organizationName: appRecord.organizationName,
      candidateId: appRecord.candidateId,
      candidateName: appRecord.candidateName,
      createdBy: user.id,
      createdByName: user.name,
      interviewType: interviewType || 'Technical',
      interviewFormat: interviewFormat || 'Video',
      scheduledAt: new Date(scheduledAt).toISOString(),
      durationMinutes: Math.max(15, Math.min(240, Number(durationMinutes) || 45)),
      timeZone: timeZone || 'Asia/Kolkata',
      locationOrMeetingReference:
        locationOrMeetingReference?.trim() ||
        `https://meet.ofrion.in/session/${appRecord.id}-${Date.now().toString(36)}`,
      recruiterContact: user.email,
      interviewStatus: 'awaiting_response',
      instructions:
        instructions?.trim() ||
        'Please test your microphone and review your frozen resume snapshot prior to the session.',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (!Array.isArray(db.interviewInvites)) db.interviewInvites = [];
    db.interviewInvites.unshift(invite);

    const prevStatus = getNormalizedStatus(appRecord);
    appRecord.stage = 'Interview scheduled';
    appRecord.applicationStatus = 'interview_scheduled';
    appRecord.updatedAt = nowIso;
    appRecord.history.push({
      stage: 'Interview scheduled',
      actorName: user.name,
      note: `${invite.interviewType} (${invite.interviewFormat}) interview invitation sent.`,
      timestamp: nowIso,
    });

    const ev = appendApplicationEvent(db, {
      applicationId: appRecord.id,
      candidateId: appRecord.candidateId,
      organizationId: appRecord.organizationId,
      actorId: user.id,
      actorName: user.name,
      actorRole: req.activeRole!,
      eventType: 'interview_invited',
      previousStatus: prevStatus,
      newStatus: 'interview_scheduled',
      candidateVisibleMessage: `${invite.interviewType} (${invite.interviewFormat}) interview invitation sent by ${appRecord.organizationName}.`,
      createdAt: nowIso,
    });

    createNotificationSafe(db, {
      recipientId: appRecord.candidateId,
      category: 'interview_invitations',
      title: `Interview invitation · ${appRecord.organizationName}`,
      description: `${invite.interviewType} (${invite.interviewFormat}) scheduled for ${appRecord.jobTitle}. Please confirm or request reschedule.`,
      relatedApplicationId: appRecord.id,
      relatedJobId: appRecord.jobId,
      actionRoute: 'interviews',
    });

    persistAll();
    res.status(201).json({
      interview: invite,
      application: hydrateHrApplication(db, appRecord),
      event: ev,
    });
  });

  app.patch('/api/hr/interviews/:interviewId', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const invite = (db.interviewInvites || []).find(
      (i) => i.interviewId === req.params.interviewId && i.organizationId === user.organizationId
    );
    if (!invite) {
      res.status(404).json({ error: 'Interview invitation not found in your organization.' });
      return;
    }

    const { scheduledAt, interviewStatus, instructions, reason } = req.body as {
      scheduledAt?: string;
      interviewStatus?: InterviewInvite['interviewStatus'];
      instructions?: string;
      reason?: string;
    };
    const nowIso = new Date().toISOString();
    let eventType: ApplicationEvent['eventType'] = 'interview_rescheduled';
    let message = `Interview details updated by ${user.name}.`;

    if (scheduledAt && !Number.isNaN(Date.parse(scheduledAt))) {
      invite.scheduledAt = new Date(scheduledAt).toISOString();
      invite.interviewStatus = 'awaiting_response';
      eventType = 'interview_rescheduled';
      message = `Interview rescheduled by ${invite.organizationName}${reason ? ` (${reason})` : ''}. Please confirm updated slot.`;
    }
    if (interviewStatus) {
      const check = canTransitionInterviewStatus(invite.interviewStatus, interviewStatus, req.activeRole!);
      if (!check.allowed) {
        res.status(409).json({ error: check.reason });
        return;
      }
      invite.interviewStatus = interviewStatus;
      if (interviewStatus === 'cancelled') {
        eventType = 'interview_cancelled';
        message = `Interview cancelled by ${invite.organizationName}${reason ? `: ${reason}` : '.'}`;
      }
    }
    if (instructions?.trim()) {
      invite.instructions = instructions.trim();
    }
    invite.updatedAt = nowIso;

    const ev = appendApplicationEvent(db, {
      applicationId: invite.applicationId,
      candidateId: invite.candidateId,
      organizationId: invite.organizationId,
      actorId: user.id,
      actorName: user.name,
      actorRole: req.activeRole!,
      eventType,
      candidateVisibleMessage: message,
      createdAt: nowIso,
    });

    createNotificationSafe(db, {
      recipientId: invite.candidateId,
      category: 'interview_changes',
      title: `Interview update · ${invite.organizationName}`,
      description: message,
      relatedApplicationId: invite.applicationId,
      relatedJobId: invite.jobId,
      actionRoute: 'interviews',
    });

    persistAll();
    res.json({ interview: invite, event: ev });
  });

  app.post('/api/hr/applications/:applicationId/messages', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const appRecord = db.applications.find(
      (a) => a.id === req.params.applicationId && a.organizationId === user.organizationId
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found in your organization.' });
      return;
    }
    const { messageBody } = req.body as { messageBody?: string };
    if (!messageBody?.trim()) {
      res.status(400).json({ error: 'Message body is required.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const msg: ApplicationMessage = {
      messageId: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      applicationId: appRecord.id,
      senderId: user.id,
      senderName: user.name,
      senderRole: req.activeRole!,
      recipientId: appRecord.candidateId,
      messageBody: messageBody.trim(),
      messageType: 'recruiter_update',
      createdAt: nowIso,
    };
    if (!Array.isArray(db.applicationMessages)) db.applicationMessages = [];
    db.applicationMessages.push(msg);

    const ev = appendApplicationEvent(db, {
      applicationId: appRecord.id,
      candidateId: appRecord.candidateId,
      organizationId: appRecord.organizationId,
      actorId: user.id,
      actorName: user.name,
      actorRole: req.activeRole!,
      eventType: 'message_sent',
      candidateVisibleMessage: `Message received from ${user.name} (${appRecord.organizationName}).`,
      createdAt: nowIso,
    });

    createNotificationSafe(db, {
      recipientId: appRecord.candidateId,
      category: 'recruiter_messages',
      title: `Message from ${user.name} · ${appRecord.organizationName}`,
      description: messageBody.trim().slice(0, 140),
      relatedApplicationId: appRecord.id,
      relatedJobId: appRecord.jobId,
      actionRoute: 'applications',
    });

    persistAll();
    res.status(201).json({ message: msg, event: ev });
  });

  // HR Structured Feedback & Candidate Experience Reviews
  app.get('/api/hr/feedback', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const orgId = user.organizationId!;
    const hrFeedbacks = (db.hrFeedbacks || []).filter((fb) => fb.organizationId === orgId);
    const candidateProcessFeedbacks = (db.candidateProcessFeedbacks || [])
      .filter((fb) => fb.organizationId === orgId)
      .map(sanitizeProcessFeedbackForHr);

    res.json({ hrFeedbacks, candidateProcessFeedbacks });
  });

  app.post('/api/hr/feedback', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = req.body as {
      applicationId?: string;
      roundLabel?: string;
      recommendation?: FeedbackRecommendation;
      ratings?: HrFeedbackRatings;
      strengths?: string;
      growthAreas?: string;
      candidateSummary?: string;
      internalCalibrationNotes?: string;
      sharedWithCandidate?: boolean;
    };

    const validation = validateHrFeedbackInput(body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const appRecord = db.applications.find((a) => a.id === body.applicationId);
    if (!appRecord) {
      res.status(404).json({ error: 'Candidate application not found.' });
      return;
    }
    if (appRecord.organizationId !== user.organizationId) {
      res.status(403).json({
        error: 'Access denied: you can only submit structured feedback for applications in your organization.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const ratings: HrFeedbackRatings = {
      technicalDepth: body.ratings!.technicalDepth,
      problemSolving: body.ratings!.problemSolving,
      communicationClarity: body.ratings!.communicationClarity,
      roleAlignment: body.ratings!.roleAlignment,
    };
    const sharedWithCandidate = Boolean(body.sharedWithCandidate);
    const created: HrEvaluationFeedback = {
      id: `hrfb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      applicationId: appRecord.id,
      jobId: appRecord.jobId,
      jobTitle: appRecord.jobTitle,
      organizationId: appRecord.organizationId,
      organizationName: appRecord.organizationName,
      candidateId: appRecord.candidateId,
      candidateName: appRecord.candidateName,
      reviewerId: user.id,
      reviewerName: user.name,
      roundLabel: body.roundLabel!.trim(),
      recommendation: body.recommendation!,
      ratings,
      overallScore: computeOverallFeedbackScore(ratings),
      strengths: body.strengths!.trim(),
      growthAreas: (body.growthAreas || '').trim() || 'None noted for this round.',
      candidateSummary: body.candidateSummary!.trim(),
      internalCalibrationNotes: body.internalCalibrationNotes?.trim() || undefined,
      sharedWithCandidate,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (!Array.isArray(db.hrFeedbacks)) db.hrFeedbacks = [];
    db.hrFeedbacks.unshift(created);

    let event: ApplicationEvent | null = null;
    if (sharedWithCandidate) {
      event = appendApplicationEvent(db, {
        applicationId: appRecord.id,
        candidateId: appRecord.candidateId,
        organizationId: appRecord.organizationId,
        actorId: user.id,
        actorName: user.name,
        actorRole: req.activeRole!,
        eventType: 'message_sent',
        candidateVisibleMessage: `Constructive evaluation feedback shared for "${created.roundLabel}" by ${user.name}.`,
        createdAt: nowIso,
      });

      createNotificationSafe(db, {
        recipientId: appRecord.candidateId,
        category: 'application_updates',
        title: `Interview feedback shared · ${appRecord.organizationName}`,
        description: `${user.name} shared constructive feedback for ${created.roundLabel} (${appRecord.jobTitle}).`,
        relatedApplicationId: appRecord.id,
        relatedJobId: appRecord.jobId,
        actionRoute: 'applications',
      });
    }

    db.auditEvents.unshift({
      id: `aud-${Date.now()}`,
      actorId: user.id,
      actorName: user.name,
      actorRole: req.activeRole!,
      action: 'HR_FEEDBACK_RECORDED',
      resourceType: 'application',
      resourceId: appRecord.id,
      detail: `Submitted ${created.roundLabel} scorecard (${created.recommendation}, ${created.overallScore}/5) · shared=${sharedWithCandidate}.`,
      timestamp: nowIso,
    });

    persistAll();
    res.status(201).json({ feedback: created, event });
  });

  app.patch('/api/hr/feedback/:feedbackId', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const existing = (db.hrFeedbacks || []).find((f) => f.id === req.params.feedbackId);
    if (!existing) {
      res.status(404).json({ error: 'Feedback scorecard not found.' });
      return;
    }
    if (existing.organizationId !== user.organizationId) {
      res.status(403).json({
        error: 'Access denied: scorecard belongs to another organization.',
      });
      return;
    }

    const body = req.body as {
      roundLabel?: string;
      recommendation?: FeedbackRecommendation;
      ratings?: HrFeedbackRatings;
      strengths?: string;
      growthAreas?: string;
      candidateSummary?: string;
      internalCalibrationNotes?: string;
      sharedWithCandidate?: boolean;
    };

    const nextCandidate = {
      applicationId: existing.applicationId,
      roundLabel: body.roundLabel ?? existing.roundLabel,
      recommendation: body.recommendation ?? existing.recommendation,
      ratings: body.ratings ?? existing.ratings,
      strengths: body.strengths ?? existing.strengths,
      growthAreas: body.growthAreas ?? existing.growthAreas,
      candidateSummary: body.candidateSummary ?? existing.candidateSummary,
    };
    const validation = validateHrFeedbackInput(nextCandidate);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const wasShared = existing.sharedWithCandidate;
    const nowIso = new Date().toISOString();
    existing.roundLabel = nextCandidate.roundLabel.trim();
    existing.recommendation = nextCandidate.recommendation;
    existing.ratings = { ...nextCandidate.ratings };
    existing.overallScore = computeOverallFeedbackScore(nextCandidate.ratings);
    existing.strengths = nextCandidate.strengths.trim();
    existing.growthAreas = (nextCandidate.growthAreas || '').trim() || 'None noted.';
    existing.candidateSummary = nextCandidate.candidateSummary.trim();
    if (body.internalCalibrationNotes !== undefined) {
      existing.internalCalibrationNotes = body.internalCalibrationNotes.trim() || undefined;
    }
    if (body.sharedWithCandidate !== undefined) {
      existing.sharedWithCandidate = Boolean(body.sharedWithCandidate);
    }
    existing.updatedAt = nowIso;

    let event: ApplicationEvent | null = null;
    if (!wasShared && existing.sharedWithCandidate) {
      event = appendApplicationEvent(db, {
        applicationId: existing.applicationId,
        candidateId: existing.candidateId,
        organizationId: existing.organizationId,
        actorId: user.id,
        actorName: user.name,
        actorRole: req.activeRole!,
        eventType: 'message_sent',
        candidateVisibleMessage: `Constructive evaluation feedback shared for "${existing.roundLabel}" by ${user.name}.`,
        createdAt: nowIso,
      });

      createNotificationSafe(db, {
        recipientId: existing.candidateId,
        category: 'application_updates',
        title: `Interview feedback shared · ${existing.organizationName}`,
        description: `${user.name} shared constructive feedback for ${existing.roundLabel} (${existing.jobTitle}).`,
        relatedApplicationId: existing.applicationId,
        relatedJobId: existing.jobId,
        actionRoute: 'applications',
      });
    }

    persistAll();
    res.json({ feedback: existing, event });
  });

  // ==========================================
  // OFFERS & ISSUER DIGITAL SIGNATURES
  // ==========================================

  app.post('/api/offers/issue', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();

    // Server-side Issuer Authorization & Organization Verification Check
    const org = db.organizations.find((o) => o.id === user.organizationId);
    if (!org || org.status !== 'verified') {
      res.status(403).json({ error: 'Organization must be verified to issue signed offers.' });
      return;
    }
    const authRecord = db.issuerAuthorizations.find(
      (a) =>
        a.userId === user.id &&
        a.organizationId === org.id &&
        a.status === 'active'
    );
    if (!authRecord) {
      res.status(403).json({
        error: 'You are not an authorized offer issuer for this organization.',
      });
      return;
    }
    const signingKey = db.publicSigningKeys.find(
      (k) => k.keyId === authRecord.keyId && k.status === 'active'
    );
    const privateKeyPem = signingKey ? vault.issuerPrivateKeys[signingKey.keyId] : undefined;
    if (!signingKey || !privateKeyPem) {
      res.status(500).json({ error: 'Active organization signing key not available in KMS vault.' });
      return;
    }

    const {
      candidateId,
      jobTitle,
      department,
      employmentType,
      fixedSalaryInr,
      variableSalaryInr,
      joiningBonusInr,
      joiningDate,
      validUntil,
      benefitsSummary,
    } = req.body as {
      candidateId?: string;
      jobTitle?: string;
      department?: string;
      employmentType?: 'Full-time' | 'Internship' | 'Contract';
      fixedSalaryInr?: number;
      variableSalaryInr?: number;
      joiningBonusInr?: number;
      joiningDate?: string;
      validUntil?: string;
      benefitsSummary?: string;
    };

    const candidate = db.users.find((u) => u.id === candidateId && u.roles.includes('candidate'));
    if (!candidate || !jobTitle?.trim() || !fixedSalaryInr) {
      res.status(400).json({ error: 'Candidate, job title, and fixed salary are required.' });
      return;
    }

    const fixed = Math.round(Number(fixedSalaryInr));
    const variable = Math.round(Number(variableSalaryInr || 0));
    const bonus = Math.round(Number(joiningBonusInr || 0));
    const totalCtcInr = fixed + variable + bonus;
    const issueDate = new Date().toISOString().slice(0, 10);
    const orgPrefix = org.name.replace(/[^A-Z]/gi, '').slice(0, 4).toUpperCase() || 'CORP';
    const offerCode = `OFF-2026-${orgPrefix}-${Math.floor(1000 + Math.random() * 9000)}`;

    const canonicalText = buildCanonicalOfferText({
      offerCode,
      organizationName: org.name,
      candidateName: candidate.name,
      jobTitle: jobTitle.trim(),
      totalCtcInr,
      fixedSalaryInr: fixed,
      variableSalaryInr: variable,
      joiningBonusInr: bonus,
      issueDate,
      joiningDate: joiningDate || '2027-02-01',
      benefitsSummary: benefitsSummary?.trim() || 'Medical Insurance, ESOPs, Hybrid Work Allowance',
    });
    const docHash = sha256Hex(canonicalText);
    const signatureBase64 = signCanonicalPayload(
      { offerCode, version: 1, hash: docHash },
      privateKeyPem
    );

    const newOffer: EmploymentOffer = {
      id: `offer-${Date.now()}`,
      offerCode,
      organizationId: org.id,
      organizationName: org.name,
      candidateId: candidate.id,
      candidateName: candidate.name,
      candidateEmail: candidate.email,
      jobTitle: jobTitle.trim(),
      department: department?.trim() || 'Engineering',
      employmentType: employmentType || 'Full-time',
      totalCtcInr,
      fixedSalaryInr: fixed,
      variableSalaryInr: variable,
      joiningBonusInr: bonus,
      compensationBand: computeCompensationBand(totalCtcInr),
      issueDate,
      joiningDate: joiningDate || '2027-02-01',
      validUntil: validUntil || '2026-12-31',
      benefitsSummary: benefitsSummary?.trim() || 'Medical Insurance, ESOPs, Hybrid Work Allowance',
      lifecycleStatus: 'Offered',
      integrityStatus: 'Issuer-confirmed',
      issuerId: user.id,
      issuerName: user.name,
      keyId: signingKey.keyId,
      currentVersion: 1,
      documentHashSha256: docHash,
      canonicalSummaryText: canonicalText,
      versions: [
        {
          version: 1,
          totalCtcInr,
          fixedSalaryInr: fixed,
          variableSalaryInr: variable,
          joiningBonusInr: bonus,
          jobTitle: jobTitle.trim(),
          joiningDate: joiningDate || '2027-02-01',
          benefitsSummary: benefitsSummary?.trim() || 'Medical Insurance, ESOPs, Hybrid Work Allowance',
          reason: 'Initial digitally signed offer issuance.',
          issuerId: user.id,
          issuerName: user.name,
          keyId: signingKey.keyId,
          documentHashSha256: docHash,
          signatureBase64,
          timestamp: new Date().toISOString(),
        },
      ],
    };

    db.offers.unshift(newOffer);

    // Mint OfferProof W3C-style Selective Disclosure Credential automatically for Candidate's Offer Passport
    const holderPubKey = candidate.holderPublicKeyPem || generateEcdsaP256KeyPair().publicKeyPem;
    const credential = issueSelectiveDisclosureCredential({
      id: `cred-${Date.now()}`,
      offerId: newOffer.id,
      offerCode: newOffer.offerCode,
      issuerOrgId: org.id,
      issuerName: org.name,
      issuerKeyId: signingKey.keyId,
      issuerPrivateKeyPem: privateKeyPem,
      holderUserId: candidate.id,
      holderPublicKeyPem: holderPubKey,
      claims: {
        offerExists: true,
        offerStatus: 'Offered (Verified Active)',
        issuerName: org.name,
        jobTitle: newOffer.jobTitle,
        issueDate: newOffer.issueDate,
        compensationBand: newOffer.compensationBand,
        exactCompensation: `₹${totalCtcInr.toLocaleString('en-IN')} CTC (Fixed ₹${fixed.toLocaleString('en-IN')} + Variable ₹${variable.toLocaleString('en-IN')} + Bonus ₹${bonus.toLocaleString('en-IN')})`,
      },
    });
    db.credentials.unshift(credential);

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFER_ISSUED_AND_SIGNED',
      resourceType: 'offer',
      resourceId: newOffer.offerCode,
      detail: `Signed offer for ${candidate.name} (${newOffer.jobTitle}) using key ${signingKey.keyId} and minted OfferProof credential ${credential.id}.`,
    });
    persistAll();
    res.status(201).json({ offer: newOffer, credential });
  });

  app.post('/api/offers/:id/amend', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();
    const offer = db.offers.find(
      (o) => o.id === req.params.id && o.organizationId === user.organizationId
    );
    if (!offer) {
      res.status(404).json({ error: 'Offer not found in your organization.' });
      return;
    }
    const authRecord = db.issuerAuthorizations.find(
      (a) => a.userId === user.id && a.organizationId === offer.organizationId && a.status === 'active'
    );
    if (!authRecord) {
      res.status(403).json({ error: 'Issuer authorization required to amend signed offers.' });
      return;
    }
    const privateKeyPem = vault.issuerPrivateKeys[authRecord.keyId];
    if (!privateKeyPem) {
      res.status(500).json({ error: 'Signing key unavailable.' });
      return;
    }

    const { fixedSalaryInr, variableSalaryInr, joiningBonusInr, joiningDate, reason } = req.body as {
      fixedSalaryInr?: number;
      variableSalaryInr?: number;
      joiningBonusInr?: number;
      joiningDate?: string;
      reason?: string;
    };
    if (!reason?.trim()) {
      res.status(400).json({ error: 'An explicit amendment reason is required for OfferChange Radar.' });
      return;
    }

    const fixed = Math.round(Number(fixedSalaryInr ?? offer.fixedSalaryInr));
    const variable = Math.round(Number(variableSalaryInr ?? offer.variableSalaryInr));
    const bonus = Math.round(Number(joiningBonusInr ?? offer.joiningBonusInr));
    const total = fixed + variable + bonus;
    const nextVersion = offer.currentVersion + 1;
    const nextJoining = joiningDate || offer.joiningDate;

    const canonicalText = buildCanonicalOfferText({
      offerCode: offer.offerCode,
      organizationName: offer.organizationName,
      candidateName: offer.candidateName,
      jobTitle: offer.jobTitle,
      totalCtcInr: total,
      fixedSalaryInr: fixed,
      variableSalaryInr: variable,
      joiningBonusInr: bonus,
      issueDate: offer.issueDate,
      joiningDate: nextJoining,
      benefitsSummary: offer.benefitsSummary,
    });
    const docHash = sha256Hex(canonicalText);
    const sig = signCanonicalPayload(
      { offerCode: offer.offerCode, version: nextVersion, hash: docHash },
      privateKeyPem
    );

    offer.fixedSalaryInr = fixed;
    offer.variableSalaryInr = variable;
    offer.joiningBonusInr = bonus;
    offer.totalCtcInr = total;
    offer.compensationBand = computeCompensationBand(total);
    offer.joiningDate = nextJoining;
    offer.currentVersion = nextVersion;
    offer.documentHashSha256 = docHash;
    offer.canonicalSummaryText = canonicalText;
    offer.versions.push({
      version: nextVersion,
      totalCtcInr: total,
      fixedSalaryInr: fixed,
      variableSalaryInr: variable,
      joiningBonusInr: bonus,
      jobTitle: offer.jobTitle,
      joiningDate: nextJoining,
      benefitsSummary: offer.benefitsSummary,
      reason: reason.trim(),
      issuerId: user.id,
      issuerName: user.name,
      keyId: authRecord.keyId,
      documentHashSha256: docHash,
      signatureBase64: sig,
      timestamp: new Date().toISOString(),
    });

    // Supersede old credentials and mint updated active credential
    for (const c of db.credentials) {
      if (c.offerId === offer.id && c.status === 'Active') {
        c.status = 'Superseded';
      }
    }
    const candidate = db.users.find((u) => u.id === offer.candidateId);
    if (candidate?.holderPublicKeyPem) {
      const updatedCred = issueSelectiveDisclosureCredential({
        id: `cred-${Date.now()}`,
        offerId: offer.id,
        offerCode: offer.offerCode,
        issuerOrgId: offer.organizationId,
        issuerName: offer.organizationName,
        issuerKeyId: authRecord.keyId,
        issuerPrivateKeyPem: privateKeyPem,
        holderUserId: candidate.id,
        holderPublicKeyPem: candidate.holderPublicKeyPem,
        claims: {
          offerExists: true,
          offerStatus: `${offer.lifecycleStatus} (v${nextVersion} Amended)`,
          issuerName: offer.organizationName,
          jobTitle: offer.jobTitle,
          issueDate: offer.issueDate,
          compensationBand: offer.compensationBand,
          exactCompensation: `₹${total.toLocaleString('en-IN')} CTC (Fixed ₹${fixed.toLocaleString('en-IN')} + Variable ₹${variable.toLocaleString('en-IN')} + Bonus ₹${bonus.toLocaleString('en-IN')})`,
        },
      });
      db.credentials.unshift(updatedCred);
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFER_AMENDED',
      resourceType: 'offer',
      resourceId: offer.offerCode,
      detail: `Amended to v${nextVersion} (₹${total.toLocaleString('en-IN')} CTC). Reason: ${reason.trim()}`,
    });
    persistAll();
    res.json(offer);
  });

  app.get('/api/offers', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const role = req.activeRole!;
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let scoped = db.offers;
    if (role === 'candidate') {
      scoped = scoped.filter((o) => o.candidateId === user.id);
    } else if (role === 'hr' || role === 'company_admin') {
      scoped = scoped.filter((o) => o.organizationId === user.organizationId);
    }
    if (statusFilter && statusFilter !== 'all') {
      scoped = scoped.filter(
        (o) => o.lifecycleStatus === statusFilter || o.integrityStatus === statusFilter
      );
    }
    if (q) {
      scoped = scoped.filter(
        (o) =>
          o.offerCode.toLowerCase().includes(q) ||
          o.candidateName.toLowerCase().includes(q) ||
          o.jobTitle.toLowerCase().includes(q) ||
          o.organizationName.toLowerCase().includes(q)
      );
    }
    const start = (page - 1) * pageSize;
    res.json({
      items: scoped.slice(start, start + pageSize),
      total: scoped.length,
      page,
      pageSize,
    });
  });

  app.patch('/api/offers/:id/lifecycle', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const offer = db.offers.find((o) => o.id === req.params.id);
    if (!offer) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
    const { status, withdrawalReason } = req.body as {
      status: OfferLifecycleStatus;
      withdrawalReason?: string;
    };
    const isCandidateOwner = req.activeRole === 'candidate' && offer.candidateId === user.id;
    const isOrgHr =
      (req.activeRole === 'hr' || req.activeRole === 'company_admin') &&
      offer.organizationId === user.organizationId;

    if (!isCandidateOwner && !isOrgHr) {
      res.status(403).json({ error: 'Not authorized to update this offer lifecycle.' });
      return;
    }

    const transition = canTransitionOfferLifecycle(
      offer.lifecycleStatus,
      status,
      req.activeRole!,
      offer.validUntil
    );
    if (!transition.allowed) {
      res.status(transition.statusCode).json({ error: transition.reason });
      return;
    }

    offer.lifecycleStatus = status;
    if (status === 'Withdrawn') {
      offer.withdrawalReason = withdrawalReason?.trim() || 'Withdrawn by issuing organization.';
      for (const c of db.credentials) {
        if (c.offerId === offer.id && c.status === 'Active') {
          c.status = 'Revoked';
        }
      }
    }
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFER_LIFECYCLE_UPDATED',
      resourceType: 'offer',
      resourceId: offer.offerCode,
      detail: `Offer lifecycle status changed to ${status}.`,
    });
    persistAll();
    res.json(offer);
  });

  // ==========================================
  // FLAGSHIP ENGINE 1: OFFERINTEGRITY
  // ==========================================

  app.get('/api/integrity-cases', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const role = req.activeRole!;
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let scoped = db.integrityCases;
    if (role === 'candidate') {
      scoped = scoped.filter((c) => c.submittedByUserId === user.id);
    } else if (role === 'hr' || role === 'company_admin') {
      scoped = scoped.filter(
        (c) => c.submittedByUserId === user.id || c.organizationId === user.organizationId
      );
    }
    if (statusFilter && statusFilter !== 'all') {
      scoped = scoped.filter((c) => c.recommendedOutcome === statusFilter);
    }
    if (q) {
      scoped = scoped.filter(
        (c) =>
          c.fileName.toLowerCase().includes(q) ||
          (c.matchedOfferCode || '').toLowerCase().includes(q) ||
          c.extractedFields.companyName.toLowerCase().includes(q) ||
          c.extractedFields.candidateName.toLowerCase().includes(q)
      );
    }
    const start = (page - 1) * pageSize;
    res.json({
      items: scoped.slice(start, start + pageSize),
      total: scoped.length,
      page,
      pageSize,
    });
  });

  app.post(
    '/api/offerintegrity/analyze',
    requireAuth,
    applyRateLimit(sensitiveActionLimiter, 'offerintegrity'),
    async (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const db = getDb();
      const { fileName, textContent, pdfBase64, mimeType, useGeminiExtraction } = req.body as {
        fileName?: string;
        textContent?: string;
        pdfBase64?: string;
        mimeType?: string;
        useGeminiExtraction?: boolean;
      };

      const uploadCheck = validateOfferUploadPayload({
        fileName,
        textContent,
        pdfBase64,
        mimeType,
      });
      if (!uploadCheck.ok) {
        res.status(uploadCheck.statusCode).json({ error: uploadCheck.error });
        return;
      }

      let extracted = textContent?.trim()
        ? parseStructuredOfferText(textContent.trim(), uploadCheck.sanitizedFileName)
        : parseStructuredOfferText('', uploadCheck.sanitizedFileName);

      if (useGeminiExtraction || pdfBase64) {
        try {
          extracted = await extractOfferFieldsWithGemini({
            textContent: textContent?.trim(),
            pdfBase64: pdfBase64?.trim(),
            mimeType: uploadCheck.resolvedMimeType,
          });
        } catch (err) {
          if (pdfBase64 && !textContent?.trim()) {
            res.status(502).json({
              error:
                err instanceof Error
                  ? `Gemini document extraction unavailable: ${err.message}`
                  : 'Gemini document extraction unavailable.',
            });
            return;
          }
        }
      }

      const integrityCase = runOfferIntegrityComparison({
        caseId: `oic-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        submittedByUserId: user.id,
        submittedByName: user.name,
        fileName: uploadCheck.sanitizedFileName,
        rawBytesOrText: uploadCheck.rawBytesOrText,
        extractedFields: extracted,
        authoritativeOffers: db.offers,
        existingCases: db.integrityCases,
      });

      db.integrityCases.unshift(integrityCase);
      recordAudit({
        actor: user,
        role: req.activeRole!,
        action: 'OFFERINTEGRITY_SCAN',
        resourceType: 'integrity_case',
        resourceId: integrityCase.id,
        detail: `Scanned "${integrityCase.fileName}" (${integrityCase.recommendedOutcome}). Hash matched: ${integrityCase.hashMatched}.`,
      });
      persistAll();
      res.status(201).json(integrityCase);
    }
  );

  app.post('/api/offerintegrity/:id/decision', requireAuth, requireRole(['hr', 'company_admin', 'platform_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const item = db.integrityCases.find((c) => c.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Verification case not found.' });
      return;
    }
    if (
      req.activeRole !== 'platform_admin' &&
      item.organizationId &&
      item.organizationId !== user.organizationId &&
      item.submittedByUserId !== user.id
    ) {
      res.status(403).json({
        error: 'Access denied: you can only review integrity cases scoped to your organization.',
      });
      return;
    }
    const { decision, rationale } = req.body as {
      decision: OfferIntegrityStatus;
      rationale?: string;
    };
    if (!isValidEnumValue(decision, OFFER_INTEGRITY_STATUSES)) {
      res.status(400).json({ error: 'Invalid verification decision status.' });
      return;
    }
    if (!rationale?.trim()) {
      res.status(400).json({ error: 'Human reviewer rationale is required.' });
      return;
    }
    item.humanDecision = {
      decision,
      reviewerId: user.id,
      reviewerName: user.name,
      rationale: rationale.trim(),
      decidedAt: new Date().toISOString(),
    };
    item.recommendedOutcome = decision;
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERINTEGRITY_HUMAN_DECISION',
      resourceType: 'integrity_case',
      resourceId: item.id,
      detail: `Human decision: ${decision}. Rationale: ${rationale.trim()}`,
    });
    persistAll();
    res.json(item);
  });

  // ==========================================
  // FLAGSHIP ENGINE 2: OFFERPROOF & WALLET
  // ==========================================

  app.post('/api/offerproof/request', requireAuth, requireRole(['hr']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const org = db.organizations.find((o) => o.id === user.organizationId);
    if (!org || org.status !== 'verified') {
      res.status(403).json({ error: 'Verified organization required to request OfferProof.' });
      return;
    }
    const { candidateId, purpose, requestedClaims } = req.body as {
      candidateId?: string;
      purpose?: string;
      requestedClaims?: ClaimKey[];
    };
    const candidate = db.users.find((u) => u.id === candidateId);
    if (!candidate || !purpose?.trim() || !requestedClaims?.length) {
      res.status(400).json({ error: 'Candidate, verification purpose, and at least one claim are required.' });
      return;
    }

    const requestRecord = {
      id: `preq-${Date.now()}`,
      verifierOrgId: org.id,
      verifierOrgName: org.name,
      verifierUserId: user.id,
      verifierUserName: user.name,
      candidateId: candidate.id,
      candidateName: candidate.name,
      purpose: purpose.trim(),
      requestedClaims,
      challenge: `chal-${crypto.randomBytes(6).toString('hex')}`,
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    db.proofRequests.unshift(requestRecord);
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERPROOF_REQUEST_CREATED',
      resourceType: 'proof_request',
      resourceId: requestRecord.id,
      detail: `Requested claims [${requestedClaims.join(', ')}] from ${candidate.name} for "${purpose.trim()}".`,
    });
    persistAll();
    res.status(201).json(requestRecord);
  });

  app.post('/api/offerproof/present', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();
    const { requestId, credentialId, selectedClaims, expiryMinutes } = req.body as {
      requestId?: string;
      credentialId?: string;
      selectedClaims?: ClaimKey[];
      expiryMinutes?: number;
    };

    const proofReq = db.proofRequests.find(
      (r) => r.id === requestId && r.candidateId === user.id
    );
    if (!proofReq) {
      res.status(404).json({ error: 'Verification request not found for your account.' });
      return;
    }
    const credential = db.credentials.find(
      (c) => c.id === credentialId && c.holderUserId === user.id
    );
    if (!credential) {
      res.status(404).json({ error: 'Selected OfferProof credential not found in your wallet.' });
      return;
    }
    const holderPrivateKeyPem = vault.holderPrivateKeys[user.id];
    if (!holderPrivateKeyPem) {
      res.status(500).json({ error: 'Holder binding key unavailable.' });
      return;
    }
    if (!selectedClaims || selectedClaims.length === 0) {
      res.status(400).json({ error: 'Select at least one claim to disclose.' });
      return;
    }

    const presentation = createHolderBoundPresentation({
      presentationId: `pres-${Date.now()}`,
      requestId: proofReq.id,
      credential,
      selectedClaims,
      holderPrivateKeyPem,
      verifierOrgId: proofReq.verifierOrgId,
      verifierOrgName: proofReq.verifierOrgName,
      challenge: proofReq.challenge,
      expiryMinutes: expiryMinutes || 1440,
    });

    db.proofPresentations.unshift(presentation);
    proofReq.status = 'presented';
    proofReq.presentationId = presentation.id;
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERPROOF_PRESENTATION_GENERATED',
      resourceType: 'presentation',
      resourceId: presentation.id,
      detail: `Generated selective disclosure for ${proofReq.verifierOrgName}. Disclosed: [${selectedClaims.join(', ')}]. Hidden: [${presentation.hiddenClaimKeys.join(', ')}].`,
    });
    persistAll();
    res.status(201).json(presentation);
  });

  app.post('/api/offerproof/presentations/:id/revoke', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const pres = db.proofPresentations.find(
      (p) => p.id === req.params.id && p.holderUserId === user.id
    );
    if (!pres) {
      res.status(404).json({ error: 'Presentation not found.' });
      return;
    }
    pres.revoked = true;
    const reqObj = db.proofRequests.find((r) => r.id === pres.requestId);
    if (reqObj) reqObj.status = 'revoked';
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERPROOF_PRESENTATION_REVOKED',
      resourceType: 'presentation',
      resourceId: pres.id,
      detail: `Candidate revoked future access to presentation ${pres.id}.`,
    });
    persistAll();
    res.json(pres);
  });

  app.post('/api/offerproof/verify/:presentationId', requireAuth, requireRole(['hr']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const pres = db.proofPresentations.find(
      (p) => p.id === req.params.presentationId && p.verifierOrgId === user.organizationId
    );
    if (!pres) {
      res.status(404).json({ error: 'Presentation not found for your organization.' });
      return;
    }
    const credential = db.credentials.find((c) => c.id === pres.credentialId);
    const proofReq = db.proofRequests.find((r) => r.id === pres.requestId);
    if (!credential || !proofReq) {
      res.status(404).json({ error: 'Linked credential or challenge request not found.' });
      return;
    }
    const issuerKey = db.publicSigningKeys.find((k) => k.keyId === credential.issuerKeyId);
    if (!issuerKey) {
      res.status(404).json({ error: 'Issuer public key not found in trust registry.' });
      return;
    }

    const result = verifyOfferPresentation({
      presentation: pres,
      credential,
      issuerPublicKeyPem: issuerKey.publicKeyPem,
      issuerKeyActive: issuerKey.status === 'active',
      expectedChallenge: proofReq.challenge,
      expectedVerifierOrgId: user.organizationId!,
    });

    pres.verificationResult = {
      valid: result.valid,
      checkedAt: new Date().toISOString(),
      checks: result.checks,
      summary: result.summary,
    };
    proofReq.status = result.valid ? 'verified' : 'revoked';

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERPROOF_VERIFIED',
      resourceType: 'presentation',
      resourceId: pres.id,
      detail: `Verification outcome: ${result.valid ? 'VALID' : 'FAILED'} — ${result.summary}`,
    });
    persistAll();

    // Never return undisclosed claims!
    res.json({
      presentationId: pres.id,
      verificationResult: pres.verificationResult,
      disclosedClaims: result.disclosedClaims,
      hiddenClaimKeys: pres.hiddenClaimKeys,
    });
  });

  // ==========================================
  // COMPANY ADMIN: KEYS, ISSUERS & TEAM
  // ==========================================

  app.post('/api/company/issuers', requireAuth, requireRole(['company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const { name, email, roleTitle } = req.body as {
      name?: string;
      email?: string;
      roleTitle?: string;
    };
    if (!name?.trim() || !email?.includes('@')) {
      res.status(400).json({ error: 'Valid issuer name and corporate email required.' });
      return;
    }
    const activeKey = db.publicSigningKeys.find(
      (k) => k.organizationId === user.organizationId && k.status === 'active'
    );
    if (!activeKey) {
      res.status(400).json({ error: 'Organization has no active signing key.' });
      return;
    }

    let member = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!member) {
      member = {
        id: `user-${Date.now()}`,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        title: `${roleTitle?.trim() || 'HR Manager'} · ${user.organizationId}`,
        avatarUrl: '/src/assets/images/avatar_hr_priya_1795928869800.jpg',
        roles: ['hr'],
        primaryRole: 'hr',
        organizationId: user.organizationId,
        isAuthorizedIssuer: true,
      };
      db.users.push(member);
    } else {
      member.isAuthorizedIssuer = true;
      if (!member.roles.includes('hr')) member.roles.push('hr');
    }

    const authRecord = {
      id: `auth-${Date.now()}`,
      organizationId: user.organizationId!,
      userId: member.id,
      issuerName: member.name,
      issuerEmail: member.email,
      roleTitle: roleTitle?.trim() || 'Authorized HR Signatory',
      keyId: activeKey.keyId,
      status: 'active' as const,
      authorizedAt: new Date().toISOString(),
    };
    db.issuerAuthorizations.unshift(authRecord);
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'ISSUER_AUTHORIZED',
      resourceType: 'issuer_authorization',
      resourceId: authRecord.id,
      detail: `Authorized ${member.name} (${member.email}) to sign offers under key ${activeKey.keyId}.`,
    });
    persistAll();
    res.status(201).json(authRecord);
  });

  app.patch('/api/company/issuers/:id/status', requireAuth, requireRole(['company_admin', 'platform_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const record = db.issuerAuthorizations.find((a) => a.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Issuer authorization not found.' });
      return;
    }
    if (req.activeRole === 'company_admin' && record.organizationId !== user.organizationId) {
      res.status(403).json({ error: 'Cross-organization authorization change forbidden.' });
      return;
    }
    const { status } = req.body as { status?: 'active' | 'revoked' | 'suspended' };
    if (!isValidEnumValue(status, ['active', 'revoked', 'suspended'])) {
      res.status(400).json({ error: 'Issuer status must be active, suspended, or revoked.' });
      return;
    }
    record.status = status;
    const member = db.users.find((u) => u.id === record.userId);
    if (member) {
      member.isAuthorizedIssuer = status === 'active';
    }
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'ISSUER_STATUS_UPDATED',
      resourceType: 'issuer_authorization',
      resourceId: record.id,
      detail: `Updated issuer ${record.issuerName} status to ${status}.`,
    });
    persistAll();
    res.json(record);
  });

  app.post('/api/company/keys/rotate', requireAuth, requireRole(['company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();
    const orgId = user.organizationId!;

    for (const k of db.publicSigningKeys) {
      if (k.organizationId === orgId && k.status === 'active') {
        k.status = 'rotated';
      }
    }

    const kp = generateEcdsaP256KeyPair();
    const newKeyId = `key-${orgId.replace('org-', '')}-p256-${Date.now()}`;
    vault.issuerPrivateKeys[newKeyId] = kp.privateKeyPem;
    const publicRecord = {
      keyId: newKeyId,
      organizationId: orgId,
      algorithm: 'ECDSA-P256-SHA256' as const,
      publicKeyPem: kp.publicKeyPem,
      fingerprint: kp.fingerprint,
      status: 'active' as const,
      createdAt: new Date().toISOString(),
    };
    db.publicSigningKeys.unshift(publicRecord);

    // Update active issuer authorizations to sign with new key
    for (const auth of db.issuerAuthorizations) {
      if (auth.organizationId === orgId && auth.status === 'active') {
        auth.keyId = newKeyId;
      }
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'SIGNING_KEY_ROTATED',
      resourceType: 'signing_key',
      resourceId: newKeyId,
      detail: `Rotated ECDSA P-256 signing key to ${newKeyId} (fingerprint ${kp.fingerprint}). Private key retained strictly in server KMS vault.`,
    });
    persistAll();
    res.status(201).json(publicRecord);
  });

  // ==========================================
  // PLATFORM ADMIN: GOVERNANCE, FRAUD & APPEALS
  // ==========================================

  app.get('/api/audit-events', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize || 20)));
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';

    let events = db.auditEvents;
    if (action && action !== 'all') {
      events = events.filter((ev) => ev.action === action);
    }
    if (q) {
      events = events.filter(
        (ev) =>
          ev.action.toLowerCase().includes(q) ||
          ev.detail.toLowerCase().includes(q) ||
          ev.actorName.toLowerCase().includes(q) ||
          ev.resourceId.toLowerCase().includes(q)
      );
    }
    const start = (page - 1) * pageSize;
    res.json({
      items: events.slice(start, start + pageSize),
      total: events.length,
      page,
      pageSize,
    });
  });

  app.post('/api/admin/organizations/:id/review', requireAuth, requireRole(['platform_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();
    const org = db.organizations.find((o) => o.id === req.params.id);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }
    const { status, reviewReason } = req.body as {
      status?: 'verified' | 'rejected' | 'suspended';
      reviewReason?: string;
    };
    if (!isValidEnumValue(status, ['verified', 'rejected', 'suspended'])) {
      res.status(400).json({ error: 'Organization review status must be verified, suspended, or rejected.' });
      return;
    }
    if (!reviewReason?.trim()) {
      res.status(400).json({ error: 'Review reason is required for audit compliance.' });
      return;
    }
    org.status = status;
    org.reviewReason = reviewReason.trim();

    if (status === 'verified') {
      const hasKey = db.publicSigningKeys.some(
        (k) => k.organizationId === org.id && k.status === 'active'
      );
      if (!hasKey) {
        const kp = generateEcdsaP256KeyPair();
        const keyId = `key-${org.id.replace('org-', '')}-p256-${Date.now()}`;
        vault.issuerPrivateKeys[keyId] = kp.privateKeyPem;
        db.publicSigningKeys.unshift({
          keyId,
          organizationId: org.id,
          algorithm: 'ECDSA-P256-SHA256',
          publicKeyPem: kp.publicKeyPem,
          fingerprint: kp.fingerprint,
          status: 'active',
          createdAt: new Date().toISOString(),
        });
      }
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'ORGANIZATION_REVIEWED',
      resourceType: 'organization',
      resourceId: org.id,
      detail: `Organization "${org.name}" marked ${status}. Reason: ${reviewReason.trim()}`,
    });
    persistAll();
    res.json(org);
  });

  app.post(
    '/api/fraud-reports',
    requireAuth,
    applyRateLimit(sensitiveActionLimiter, 'fraud_reports'),
    (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const db = getDb();
      const { targetType, targetId, targetLabel, relatedOfferCode, integrityCaseId, reasonSummary, evidenceDetails } =
        req.body as {
          targetType?: 'offer_document' | 'organization' | 'candidate' | 'hr_member';
          targetId?: string;
          targetLabel?: string;
          relatedOfferCode?: string;
          integrityCaseId?: string;
          reasonSummary?: string;
          evidenceDetails?: string;
        };
      const resolvedTargetType = targetType || 'offer_document';
      if (
        !isValidEnumValue(resolvedTargetType, [
          'offer_document',
          'organization',
          'candidate',
          'hr_member',
        ])
      ) {
        res.status(400).json({ error: 'Invalid fraud report target category.' });
        return;
      }
      if (!targetLabel?.trim() || !reasonSummary?.trim()) {
        res.status(400).json({ error: 'Target label and reason summary are required.' });
        return;
      }
      const report = {
        id: `fr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        reporterId: user.id,
        reporterName: user.name,
        targetType: resolvedTargetType,
        targetId: targetId || `ref-${Date.now()}`,
        targetLabel: targetLabel.trim(),
        relatedOfferCode: relatedOfferCode?.trim(),
        integrityCaseId,
        reasonSummary: reasonSummary.trim(),
        evidenceDetails: evidenceDetails?.trim() || 'Submitted via OFRION Portal.',
        status: 'submitted' as const,
        investigationNotes: [
          `${new Date().toISOString().slice(0, 10)}: Report logged by ${user.name}. Pending human investigation.`,
        ],
        createdAt: new Date().toISOString(),
      };
      db.fraudReports.unshift(report);
      recordAudit({
        actor: user,
        role: req.activeRole!,
        action: 'FRAUD_REPORT_SUBMITTED',
        resourceType: 'fraud_report',
        resourceId: report.id,
        detail: `Submitted report on "${report.targetLabel}": ${report.reasonSummary}`,
      });
      persistAll();
      res.status(201).json(report);
    }
  );

  app.post('/api/admin/fraud-reports/:id/decide', requireAuth, requireRole(['platform_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const report = db.fraudReports.find((f) => f.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Fraud report not found.' });
      return;
    }
    const { status, decisionRationale, addToRestrictedBlacklist } = req.body as {
      status?: 'under_investigation' | 'substantiated' | 'dismissed';
      decisionRationale?: string;
      addToRestrictedBlacklist?: boolean;
    };
    if (!isValidEnumValue(status, ['under_investigation', 'substantiated', 'dismissed'])) {
      res.status(400).json({ error: 'Fraud report decision must be under_investigation, substantiated, or dismissed.' });
      return;
    }
    if (!decisionRationale?.trim()) {
      res.status(400).json({ error: 'Decision rationale is required.' });
      return;
    }
    report.status = status;
    report.assignedReviewerName = user.name;
    report.decisionRationale = decisionRationale.trim();
    report.investigationNotes.push(
      `${new Date().toISOString().slice(0, 10)} (${user.name}): Marked ${status} — ${decisionRationale.trim()}`
    );

    if (status === 'substantiated' && addToRestrictedBlacklist) {
      const blId = `bl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      report.blacklistedRecordId = blId;
      db.blacklistRecords.unshift({
        id: blId,
        entityType: report.targetType === 'organization' ? 'organization' : report.targetType === 'hr_member' ? 'hr_member' : 'candidate',
        entityId: report.targetId,
        entityName: report.targetLabel,
        fraudReportId: report.id,
        authorizedByAdminName: user.name,
        evidenceSummary: report.evidenceDetails,
        decisionExplanation: decisionRationale.trim(),
        status: 'active_restriction',
        appeals: [],
        createdAt: new Date().toISOString(),
        nextReviewDate: '2027-03-01',
      });
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'FRAUD_INVESTIGATION_DECIDED',
      resourceType: 'fraud_report',
      resourceId: report.id,
      detail: `Marked ${status}${addToRestrictedBlacklist ? ' + Restricted Blacklist entry authorized' : ''}.`,
    });
    persistAll();
    res.json(report);
  });

  app.post('/api/admin/blacklist/:id/appeal', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const bl = db.blacklistRecords.find((b) => b.id === req.params.id);
    if (!bl) {
      res.status(404).json({ error: 'Restricted record not found.' });
      return;
    }
    const { explanation, supportingEvidence, action, appealId, resolutionNote } = req.body as {
      explanation?: string;
      supportingEvidence?: string;
      action?: 'submit' | 'uphold' | 'overturn';
      appealId?: string;
      resolutionNote?: string;
    };

    const resolvedAction = action || 'submit';
    if (!isValidEnumValue(resolvedAction, ['submit', 'uphold', 'overturn'])) {
      res.status(400).json({ error: 'Invalid appeal action.' });
      return;
    }

    if (resolvedAction === 'uphold' || resolvedAction === 'overturn') {
      if (req.activeRole !== 'platform_admin') {
        res.status(403).json({ error: 'Only Platform Administrators can resolve appeals.' });
        return;
      }
      const appeal = bl.appeals.find((a) => a.id === appealId);
      if (!appeal) {
        res.status(404).json({ error: 'Appeal entry not found.' });
        return;
      }
      if (appeal.status !== 'pending_review') {
        res.status(409).json({ error: 'This appeal has already been resolved.' });
        return;
      }
      appeal.status = resolvedAction === 'overturn' ? 'overturned' : 'upheld';
      appeal.resolutionNote = resolutionNote?.trim() || `Appeal ${appeal.status} by ${user.name}.`;
      appeal.resolvedAt = new Date().toISOString();
      bl.status = resolvedAction === 'overturn' ? 'lifted_after_appeal' : 'active_restriction';
      recordAudit({
        actor: user,
        role: req.activeRole!,
        action: 'BLACKLIST_APPEAL_RESOLVED',
        resourceType: 'blacklist',
        resourceId: bl.id,
        detail: `Appeal ${appeal.status} for "${bl.entityName}".`,
      });
      persistAll();
      res.json(bl);
      return;
    }

    if (bl.status === 'lifted_after_appeal') {
      res.status(409).json({ error: 'Restriction has already been lifted after appeal.' });
      return;
    }
    if (!explanation?.trim()) {
      res.status(400).json({ error: 'Appeal explanation is required.' });
      return;
    }
    bl.status = 'under_appeal';
    bl.appeals.push({
      id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      appellantName: user.name,
      explanation: explanation.trim(),
      supportingEvidence: supportingEvidence?.trim() || 'Submitted for review',
      status: 'pending_review',
      submittedAt: new Date().toISOString(),
    });
    persistAll();
    res.json(bl);
  });

  // Global sanitized error handler — never expose internal stack traces to callers
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err instanceof Error ? err.message : err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
    }
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  // ==========================================
  // VITE MIDDLEWARE (DEV) OR STATIC DIST (PROD)
  // ==========================================

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OFRION server running at http://localhost:${PORT}`);
  });
}

if (process.env.OFRION_NO_AUTOSTART !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start OFRION server:', err);
    process.exit(1);
  });
}
