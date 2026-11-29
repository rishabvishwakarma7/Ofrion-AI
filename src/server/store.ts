import fs from 'node:fs';
import path from 'node:path';
import { createInitialSeed, type KeyVault, type OfferTrustDatabase } from './seedData';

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
