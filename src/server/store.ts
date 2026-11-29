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
      let dirty = false;
      if (!Array.isArray(cachedDb.ledgerBlocks) || cachedDb.ledgerBlocks.length === 0) {
        const seeded = createInitialSeed();
        cachedDb.ledgerBlocks = seeded.db.ledgerBlocks;
        dirty = true;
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
