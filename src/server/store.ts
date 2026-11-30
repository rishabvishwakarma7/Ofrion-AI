import crypto from 'node:crypto';
import { buildCanonicalResumeText, getNormalizedStatus } from '../lib/jobManager.ts';
import { createInitialSeed, type KeyVault, type OfferTrustDatabase } from './seedData.ts';

function sha256HexSync(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function awaitSafeHelpers() {
  return { buildCanonicalResumeText, getNormalizedStatus };
}

let cachedDb: OfferTrustDatabase | null = null;
let cachedVault: KeyVault | null = null;

function ensureLoaded(): { db: OfferTrustDatabase; vault: KeyVault } {
  if (cachedDb && cachedVault) {
    return { db: cachedDb, vault: cachedVault };
  }

  const seeded = createInitialSeed();
  cachedDb = seeded.db;
  cachedVault = seeded.vault;

  // Ensure all optional arrays are initialised
  if (!Array.isArray(cachedDb.ledgerBlocks)) cachedDb.ledgerBlocks = [];
  if (!Array.isArray(cachedDb.resumeSnapshots)) cachedDb.resumeSnapshots = [];
  if (!Array.isArray(cachedDb.applicationEvents)) cachedDb.applicationEvents = [];
  if (!Array.isArray(cachedDb.applicationPrivate)) cachedDb.applicationPrivate = [];
  if (!Array.isArray(cachedDb.savedJobs)) cachedDb.savedJobs = [];
  if (!Array.isArray(cachedDb.interviewInvites)) cachedDb.interviewInvites = [];
  if (!Array.isArray(cachedDb.applicationMessages)) cachedDb.applicationMessages = [];
  if (!Array.isArray(cachedDb.notifications)) cachedDb.notifications = [];
  if (!Array.isArray(cachedDb.hrFeedbacks)) cachedDb.hrFeedbacks = [];
  if (!Array.isArray(cachedDb.candidateProcessFeedbacks)) cachedDb.candidateProcessFeedbacks = [];
  if (!Array.isArray(cachedDb.candidateProfiles)) cachedDb.candidateProfiles = [];

  // Backfill resume snapshots for legacy applications
  const { buildCanonicalResumeText, getNormalizedStatus } = awaitSafeHelpers();
  for (const app of cachedDb.applications || []) {
    const hasSnap = cachedDb.resumeSnapshots.some(
      (s) => s.snapshotId === app.submittedResumeSnapshotId || s.applicationId === app.id
    );
    if (!hasSnap) {
      const matchedResume =
        cachedDb.resumes.find((r) => r.id === app.resumeVersionId) ||
        cachedDb.resumes.find((r) => r.candidateId === app.candidateId);
      const textPreview = matchedResume
        ? buildCanonicalResumeText(matchedResume.data)
        : `Legacy Resume Snapshot: ${app.resumeLabel} for ${app.candidateName}`;
      const snapId = `snap-${app.id}`;
      const hash = sha256HexSync(textPreview);
      cachedDb.resumeSnapshots.push({
        snapshotId: snapId,
        applicationId: app.id,
        candidateId: app.candidateId,
        resumeVersionId: app.resumeVersionId,
        resumeLabel: app.resumeLabel,
        fileName: `${app.candidateName.replace(/\s+/g, '_')}_Snapshot.json`,
        mimeType: 'application/json',
        sourceType: 'career_studio',
        sha256Hash: hash,
        frozenResumeData: matchedResume ? structuredClone(matchedResume.data) : undefined,
        textPreview,
        originalMetadata: {
          targetRole: matchedResume?.targetRole || app.jobTitle,
          templateId: matchedResume?.templateId,
          updatedAt: matchedResume?.updatedAt || app.createdAt,
        },
        submittedAt: app.submittedAt || app.createdAt,
      });
      app.submittedResumeSnapshotId = snapId;
      app.submittedResumeHash = hash;
      app.submittedAt = app.submittedAt || app.createdAt;
      app.updatedAt = app.updatedAt || app.createdAt;
      app.applicationStatus = getNormalizedStatus(app);
    }

    if (!cachedDb.applicationPrivate.some((p) => p.applicationId === app.id)) {
      cachedDb.applicationPrivate.push({
        applicationId: app.id,
        organizationId: app.organizationId,
        internalNotes: app.recruiterNotes || '',
        privateAssessmentReferences: [],
        reviewerReferences: [],
        internalDecisionMetadata: {},
        updatedAt: app.updatedAt || app.createdAt,
      });
    }

    if (!cachedDb.applicationEvents.some((e) => e.applicationId === app.id)) {
      cachedDb.applicationEvents.push({
        eventId: `ev-bf-${app.id}`,
        applicationId: app.id,
        candidateId: app.candidateId,
        organizationId: app.organizationId,
        actorId: app.candidateId,
        actorName: app.candidateName,
        actorRole: 'candidate',
        eventType: 'application_submitted',
        newStatus: getNormalizedStatus(app),
        candidateVisibleMessage: `Application submitted with frozen snapshot "${app.resumeLabel}".`,
        createdAt: app.submittedAt || app.createdAt,
      });
    }
  }

  if (!cachedVault.userPasswords || typeof cachedVault.userPasswords !== 'object') {
    cachedVault.userPasswords = {};
  }

  const admin = cachedDb.users?.find((u) => u.id === 'user-ananya');
  if (admin && admin.title.includes('OfferTrust')) {
    admin.title = 'Trust & Governance Director · OFRION';
  }

  return { db: cachedDb, vault: cachedVault };
}

export function getDb(): OfferTrustDatabase {
  return ensureLoaded().db;
}

export function getVault(): KeyVault {
  return ensureLoaded().vault;
}

/** No-op on Vercel — data lives in memory only. */
export function persistAll(): void {
  // In-memory mode: no filesystem writes needed.
}

export function resetSeedData(): void {
  cachedDb = null;
  cachedVault = null;
  ensureLoaded();
}
