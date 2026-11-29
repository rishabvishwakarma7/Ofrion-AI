import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildCanonicalResumeText, getNormalizedStatus } from '../lib/jobManager';
import { createInitialSeed, type KeyVault, type OfferTrustDatabase } from './seedData';

function sha256HexSync(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function awaitSafeHelpers() {
  return { buildCanonicalResumeText, getNormalizedStatus };
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'offertrust-db.json');
const VAULT_FILE = path.join(DATA_DIR, 'kms-vault.json');

let cachedDb: OfferTrustDatabase | null = null;
let cachedVault: KeyVault | null = null;

function ensureLoaded(): { db: OfferTrustDatabase; vault: KeyVault } {
  if (cachedDb && cachedVault) {
    return { db: cachedDb, vault: cachedVault };
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (fs.existsSync(DB_FILE) && fs.existsSync(VAULT_FILE)) {
    try {
      cachedDb = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) as OfferTrustDatabase;
      cachedVault = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf8')) as KeyVault;
      const seeded = createInitialSeed();
      let dirty = false;
      if (!Array.isArray(cachedDb.ledgerBlocks) || cachedDb.ledgerBlocks.length === 0) {
        cachedDb.ledgerBlocks = seeded.db.ledgerBlocks;
        dirty = true;
      }
      if (!Array.isArray(cachedDb.resumeSnapshots)) {
        cachedDb.resumeSnapshots = seeded.db.resumeSnapshots;
        dirty = true;
      }
      if (!Array.isArray(cachedDb.applicationEvents)) {
        cachedDb.applicationEvents = seeded.db.applicationEvents;
        dirty = true;
      }
      if (!Array.isArray(cachedDb.applicationPrivate)) {
        cachedDb.applicationPrivate = seeded.db.applicationPrivate;
        dirty = true;
      }
      if (!Array.isArray(cachedDb.savedJobs)) {
        cachedDb.savedJobs = seeded.db.savedJobs;
        dirty = true;
      }
      if (!Array.isArray(cachedDb.interviewInvites)) {
        cachedDb.interviewInvites = seeded.db.interviewInvites;
        dirty = true;
      }
      if (!Array.isArray(cachedDb.applicationMessages)) {
        cachedDb.applicationMessages = seeded.db.applicationMessages;
        dirty = true;
      }
      if (!Array.isArray(cachedDb.notifications)) {
        cachedDb.notifications = seeded.db.notifications;
        dirty = true;
      }
      if (!Array.isArray(cachedDb.hrFeedbacks)) {
        cachedDb.hrFeedbacks = seeded.db.hrFeedbacks;
        dirty = true;
      }
      if (!Array.isArray(cachedDb.candidateProcessFeedbacks)) {
        cachedDb.candidateProcessFeedbacks = seeded.db.candidateProcessFeedbacks;
        dirty = true;
      }
      // Enrich seeded jobs & organizations if missing new discovery fields
      for (const seededJob of seeded.db.jobs) {
        const existingJob = cachedDb.jobs?.find((j) => j.id === seededJob.id);
        if (!existingJob) {
          cachedDb.jobs = [...(cachedDb.jobs || []), seededJob];
          dirty = true;
        } else if (!existingJob.workplaceType || !existingJob.recruitmentStages) {
          Object.assign(existingJob, {
            ...seededJob,
            status: existingJob.status,
          });
          dirty = true;
        }
      }
      for (const seededApp of seeded.db.applications) {
        const existingApp = cachedDb.applications?.find((a) => a.id === seededApp.id);
        if (existingApp && !existingApp.submittedResumeSnapshotId) {
          Object.assign(existingApp, {
            ...seededApp,
            stage: existingApp.stage,
          });
          dirty = true;
        }
      }
      // Backfill snapshots, events, and private records for any legacy applications created before Stage 2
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
          dirty = true;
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
          dirty = true;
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
          dirty = true;
        }
      }
      if (!cachedVault.userPasswords || typeof cachedVault.userPasswords !== 'object') {
        cachedVault.userPasswords = {};
        dirty = true;
      }
      if (!Array.isArray(cachedDb.candidateProfiles)) {
        cachedDb.candidateProfiles = seeded.db.candidateProfiles;
        dirty = true;
      }
      for (const user of cachedDb.users || []) {
        if (!user.roles.includes('candidate')) continue;
        if (!cachedDb.candidateProfiles.some((p) => p.userId === user.id)) {
          const seededMatch = seeded.db.candidateProfiles.find((p) => p.userId === user.id);
          if (seededMatch) {
            cachedDb.candidateProfiles.push(seededMatch);
          } else {
            const matchedResume = cachedDb.resumes?.find((r) => r.candidateId === user.id);
            cachedDb.candidateProfiles.push({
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
            });
          }
          dirty = true;
        }
      }
      const admin = cachedDb.users?.find((u) => u.id === 'user-ananya');
      if (admin && admin.title.includes('OfferTrust')) {
        admin.title = 'Trust & Governance Director · OFRION';
        dirty = true;
      }
      if (dirty) persistAll();
      return { db: cachedDb, vault: cachedVault };
    } catch {
      // Fall through to clean seed if corrupted
    }
  }

  const seeded = createInitialSeed();
  cachedDb = seeded.db;
  cachedVault = seeded.vault;
  persistAll();
  return { db: cachedDb, vault: cachedVault };
}

export function getDb(): OfferTrustDatabase {
  return ensureLoaded().db;
}

export function getVault(): KeyVault {
  return ensureLoaded().vault;
}

export function persistAll(): void {
  if (!cachedDb || !cachedVault) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const dbTmp = `${DB_FILE}.tmp`;
  const vaultTmp = `${VAULT_FILE}.tmp`;
  fs.writeFileSync(dbTmp, JSON.stringify(cachedDb, null, 2), 'utf8');
  fs.renameSync(dbTmp, DB_FILE);
  fs.writeFileSync(vaultTmp, JSON.stringify(cachedVault, null, 2), 'utf8');
  fs.renameSync(vaultTmp, VAULT_FILE);
}

export function resetSeedData(): void {
  const seeded = createInitialSeed();
  cachedDb = seeded.db;
  cachedVault = seeded.vault;
  persistAll();
}
