/**
 * verifyStore.ts
 *
 * Persistent store for anonymous verification sessions and their associated
 * verification records. Completely separate from the main OFRION seeded-user
 * database — no dependency on UserAccount or PortalRole.
 *
 * Session ownership is enforced by a server-generated high-entropy token
 * whose SHA-256 hash is stored here (the raw token is only ever sent in an
 * HttpOnly cookie — never persisted on the server).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type VerificationStatus =
  | 'pending'
  | 'processing'
  | 'complete'
  | 'error';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export interface ExtractedOfferFields {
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

export interface FieldDiff {
  field: string;
  label: string;
  submittedValue: string;
  authoritativeValue: string;
  severity: 'match' | 'minor_variance' | 'critical_mismatch' | 'unverifiable';
  explanation: string;
}

export interface CompanyVerification {
  companyNameSubmitted: string;
  registrationIdFound: boolean;
  domainMatch: boolean;
  statusInRegistry: 'verified' | 'pending' | 'not_found';
  verifiedName?: string;
  verifiedDomain?: string;
  notes: string;
}

export interface RecruiterVerification {
  recruiterNameMentioned: string;
  organizationMatch: boolean;
  authorizationStatus: 'authorized' | 'not_found' | 'revoked' | 'unknown';
  notes: string;
}

export interface FraudIndicator {
  type: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface RiskAssessment {
  overallScore: number;      // 0–100  (0 = clean, 100 = very high risk)
  level: RiskLevel;
  hashMatch: boolean;
  fieldMismatchCount: number;
  criticalMismatchCount: number;
  duplicateDetected: boolean;
  companyVerified: boolean;
  recruiterAuthorized: boolean;
  fraudIndicators: FraudIndicator[];
  summary: string;
}

export interface VerificationRecord {
  id: string;
  sessionId: string;           // anonymous session PK reference
  createdAt: string;
  updatedAt: string;
  status: VerificationStatus;

  // Document metadata (no raw bytes stored — only hash + preview)
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  documentSha256: string;

  // Extracted & compared data
  extractedFields: ExtractedOfferFields;
  companyVerification: CompanyVerification;
  recruiterVerification: RecruiterVerification;
  fieldDiffs: FieldDiff[];
  fraudIndicators: FraudIndicator[];
  riskAssessment: RiskAssessment;

  // Matched authoritative record (if any)
  matchedOfferId?: string;
  matchedOfferCode?: string;
  authoritativeSha256?: string;
  hashMatched: boolean;
  duplicateDetected: boolean;
  duplicateVerificationIds: string[];
  anomalyIndicators: string[];

  // Human-readable report (generated on demand)
  reportGeneratedAt?: string;
  errorMessage?: string;
}

export interface AnonymousSession {
  id: string;                   // random session ID (not secret)
  tokenHash: string;            // SHA-256(raw cookie token)
  createdAt: string;
  expiresAt: string;
  lastActivityAt: string;
  requestCount: number;         // for rate-limiting
  uploadCount: number;          // for quota enforcement
  ipHash: string;               // hashed client IP for abuse tracking
  verificationIds: string[];    // ordered list of verification IDs
}

export interface VerifyStore {
  sessions: AnonymousSession[];
  verifications: VerificationRecord[];
  auditLogs: VerifyAuditLog[];
}

export interface VerifyAuditLog {
  id: string;
  sessionId: string;
  action: string;
  resourceId: string;
  detail: string;
  ipHash: string;
  timestamp: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Persistence
// ─────────────────────────────────────────────────────────────────────────────

const DATA_DIR = path.resolve(process.cwd(), '.data');
const VERIFY_FILE = path.join(DATA_DIR, 'verify-store.json');

let cache: VerifyStore | null = null;

function emptyStore(): VerifyStore {
  return { sessions: [], verifications: [], auditLogs: [] };
}

export function getVerifyStore(): VerifyStore {
  if (cache) return cache;

  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  if (fs.existsSync(VERIFY_FILE)) {
    try {
      cache = JSON.parse(fs.readFileSync(VERIFY_FILE, 'utf8')) as VerifyStore;
      // Ensure all required arrays exist on old files
      if (!Array.isArray(cache.sessions)) cache.sessions = [];
      if (!Array.isArray(cache.verifications)) cache.verifications = [];
      if (!Array.isArray(cache.auditLogs)) cache.auditLogs = [];
      return cache;
    } catch {
      // corrupted — start fresh
    }
  }

  cache = emptyStore();
  persistVerifyStore();
  return cache;
}

export function persistVerifyStore(): void {
  if (!cache) return;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${VERIFY_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), 'utf8');
  fs.renameSync(tmp, VERIFY_FILE);
}

// ─────────────────────────────────────────────────────────────────────────────
// Session helpers
// ─────────────────────────────────────────────────────────────────────────────

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;   // 7 days
export const MAX_REQUESTS_PER_SESSION = 200;
export const MAX_UPLOADS_PER_SESSION = 20;

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function hashIp(ip: string): string {
  return crypto.createHash('sha256').update(ip + 'ofrion-ip-salt').digest('hex').slice(0, 16);
}

export function generateRawToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function createAnonymousSession(ipHash: string): {
  session: AnonymousSession;
  rawToken: string;
} {
  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const session: AnonymousSession = {
    id: `vsess-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
    tokenHash,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
    lastActivityAt: now.toISOString(),
    requestCount: 0,
    uploadCount: 0,
    ipHash,
    verificationIds: [],
  };
  const store = getVerifyStore();
  store.sessions.push(session);
  persistVerifyStore();
  return { session, rawToken };
}

export function findSessionByToken(rawToken: string): AnonymousSession | null {
  if (!rawToken) return null;
  const hash = hashToken(rawToken);
  const store = getVerifyStore();
  const session = store.sessions.find((s) => s.tokenHash === hash) ?? null;
  if (!session) return null;
  if (Date.parse(session.expiresAt) < Date.now()) return null; // expired
  return session;
}

export function touchSession(session: AnonymousSession): void {
  session.lastActivityAt = new Date().toISOString();
  session.requestCount += 1;
  persistVerifyStore();
}

/** Remove expired sessions (called opportunistically on session creation) */
export function pruneExpiredSessions(): void {
  const store = getVerifyStore();
  const now = Date.now();
  const before = store.sessions.length;
  store.sessions = store.sessions.filter((s) => Date.parse(s.expiresAt) > now);
  if (store.sessions.length !== before) persistVerifyStore();
}

// ─────────────────────────────────────────────────────────────────────────────
// Verification helpers
// ─────────────────────────────────────────────────────────────────────────────

export function getVerificationsForSession(sessionId: string): VerificationRecord[] {
  const store = getVerifyStore();
  return store.verifications.filter((v) => v.sessionId === sessionId);
}

export function getVerificationById(
  id: string,
  sessionId: string
): VerificationRecord | null {
  const store = getVerifyStore();
  const v = store.verifications.find((r) => r.id === id);
  if (!v || v.sessionId !== sessionId) return null; // ownership check
  return v;
}

export function appendVerifyAudit(params: {
  sessionId: string;
  action: string;
  resourceId: string;
  detail: string;
  ipHash: string;
}): void {
  const store = getVerifyStore();
  store.auditLogs.push({
    id: `val-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    sessionId: params.sessionId,
    action: params.action,
    resourceId: params.resourceId,
    detail: params.detail,
    ipHash: params.ipHash,
    timestamp: new Date().toISOString(),
  });
  // Keep audit log bounded
  if (store.auditLogs.length > 5000) {
    store.auditLogs = store.auditLogs.slice(-4000);
  }
}
