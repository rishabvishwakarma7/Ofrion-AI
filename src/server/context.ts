import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  appendLedgerBlock,
  verifyLedgerChain,
} from '../lib/cryptoTrust.ts';
import {
  buildPublicJobProjection,
  getNormalizedStatus,
} from '../lib/jobManager.ts';
import { SlidingWindowRateLimiter } from '../lib/rateLimiter.ts';
import { getDb } from './store.ts';
import type {
  ApplicationEvent,
  AppNotification,
  CandidateProfile,
  EmploymentOffer,
  JobApplication,
  LedgerBlock,
  NotificationCategory,
  PortalRole,
  RecruitmentTrendMetrics,
  ResumeSnapshotRecord,
  UserAccount,
} from '../types/offertrust';

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export interface SessionPayload {
  userId: string;
  activeRole: PortalRole;
  isDemoSession?: boolean;
  exp: number;
}

export interface AuthedRequest extends Request {
  authUser?: UserAccount;
  activeRole?: PortalRole;
  isDemoSession?: boolean;
}

export function parsePositiveInt(
  raw: unknown,
  fallback: number,
  min = 1,
  max = 100
): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

export function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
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

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function applyRateLimit(limiter: SlidingWindowRateLimiter, bucketPrefix: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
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
}

export function ensureCandidateProfileForUser(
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

export function recordAudit(params: {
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

export function buildRecruitmentTrends(db: ReturnType<typeof getDb>): RecruitmentTrendMetrics {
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

export function buildTransparencyMetrics(db: ReturnType<typeof getDb>) {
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

export function sanitizePresentationForVerifier(
  p: ReturnType<typeof getDb>['proofPresentations'][number]
) {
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

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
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

export function requireRole(allowed: PortalRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !req.activeRole || !allowed.includes(req.activeRole)) {
      res.status(403).json({ error: 'Insufficient portal permissions for this action.' });
      return;
    }
    next();
  };
}

export function computeCompensationBand(totalCtcInr: number): string {
  const lakhs = totalCtcInr / 100000;
  const lower = Math.floor(lakhs / 5) * 5;
  const upper = lower + 5;
  return `₹${lower}L – ₹${upper}L CTC Band`;
}

export function buildAllPublicJobs(db: ReturnType<typeof getDb>) {
  const orgById = new Map(db.organizations.map((o) => [o.id, o]));
  return (db.jobs || []).map((job) => buildPublicJobProjection(job, orgById.get(job.organizationId)));
}

export function summarizeSnapshot(snap: ResumeSnapshotRecord) {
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

export function hydrateHrApplication(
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

export function appendApplicationEvent(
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

export function createNotificationSafe(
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

export function verifyHrOrgAccess(
  db: ReturnType<typeof getDb>,
  user: UserAccount
):
  | { ok: true; org: NonNullable<ReturnType<typeof db.organizations.find>> }
  | { ok: false; status: number; error: string } {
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
  const hasAnyAuthRecord = db.issuerAuthorizations.some(
    (a) => a.userId === user.id && a.organizationId === org.id
  );
  const hasActiveAuth = db.issuerAuthorizations.some(
    (a) => a.userId === user.id && a.organizationId === org.id && a.status === 'active'
  );
  if (hasAnyAuthRecord && !hasActiveAuth) {
    return {
      ok: false,
      status: 403,
      error: 'Your HR authorization for this organization has been suspended or revoked.',
    };
  }
  return { ok: true, org };
}

export { verifyLedgerChain };
