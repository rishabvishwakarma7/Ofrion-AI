import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

process.env.OFRION_NO_AUTOSTART = '1';

const DB_FILE = path.resolve(process.cwd(), '.data/offertrust-db.json');
const VAULT_FILE = path.resolve(process.cwd(), '.data/kms-vault.json');

let server: http.Server;
let baseUrl = '';
let dbBackup: string | null = null;
let vaultBackup: string | null = null;

async function apiCall<T = unknown>(
  route: string,
  options: { method?: string; token?: string; body?: unknown; rawBody?: string } = {}
): Promise<{ status: number; data: T; headers: Headers }> {
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body:
      options.rawBody !== undefined
        ? options.rawBody
        : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data, headers: res.headers };
}

async function demoSessionAs(userId: string, role?: string) {
  const res = await apiCall<{ token: string; isDemoSession: boolean }>('/api/auth/session', {
    method: 'POST',
    body: { userId, role },
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.isDemoSession, true);
  return res.data.token;
}

describe('OFRION OfferTrust End-to-End Workflows, Security & Negative Tests', () => {
  before(async () => {
    if (fs.existsSync(DB_FILE)) dbBackup = fs.readFileSync(DB_FILE, 'utf8');
    if (fs.existsSync(VAULT_FILE)) vaultBackup = fs.readFileSync(VAULT_FILE, 'utf8');

    const { resetSeedData } = await import('./store');
    resetSeedData();

    const { createApiApp } = await import('../../server');
    const app = createApiApp({ authRateLimitMax: 200, apiActionRateLimitMax: 200 });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (dbBackup !== null) {
      fs.writeFileSync(DB_FILE, dbBackup, 'utf8');
    } else if (fs.existsSync(DB_FILE)) {
      fs.unlinkSync(DB_FILE);
    }
    if (vaultBackup !== null) {
      fs.writeFileSync(VAULT_FILE, vaultBackup, 'utf8');
    } else if (fs.existsSync(VAULT_FILE)) {
      fs.unlinkSync(VAULT_FILE);
    }
  });

  it('rejects unauthenticated requests and malformed JSON payloads cleanly without stack traces', async () => {
    const unauthWorkspace = await apiCall('/api/workspace');
    assert.equal(unauthWorkspace.status, 401);

    const unauthOffers = await apiCall('/api/offers');
    assert.equal(unauthOffers.status, 401);

    const unauthAnalyze = await apiCall('/api/offerintegrity/analyze', {
      method: 'POST',
      body: { fileName: 'x.txt', textContent: 'hello' },
    });
    assert.equal(unauthAnalyze.status, 401);

    const malformed = await apiCall<{ error: string; stack?: string }>('/api/auth/session', {
      method: 'POST',
      rawBody: '{"userId": "broken',
    });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.data.stack, undefined);
    assert.match(malformed.data.error, /Malformed JSON/);
  });

  it('distinguishes passwordless Demo Mode sessions from registered credential logins', async () => {
    const demoToken = await demoSessionAs('user-aarav', 'candidate');
    const demoWs = await apiCall<{ isDemoSession: boolean }>('/api/workspace', {
      token: demoToken,
    });
    assert.equal(demoWs.status, 200);
    assert.equal(demoWs.data.isDemoSession, true);

    const uniqueEmail = `testcand.${Date.now()}@example.com`;
    const reg = await apiCall<{ token: string; isDemoSession: boolean }>(
      '/api/auth/register-candidate',
      {
        method: 'POST',
        body: {
          name: 'Priya Verma',
          email: uniqueEmail,
          headline: 'Backend Engineer',
          password: 'Password123!',
        },
      }
    );
    assert.equal(reg.status, 201);
    assert.equal(reg.data.isDemoSession, false);

    const login = await apiCall<{ token: string; isDemoSession: boolean }>('/api/auth/login', {
      method: 'POST',
      body: { email: uniqueEmail, password: 'Password123!' },
    });
    assert.equal(login.status, 200);
    assert.equal(login.data.isDemoSession, false);

    const ws = await apiCall<{ isDemoSession: boolean }>('/api/workspace', {
      token: login.data.token,
    });
    assert.equal(ws.status, 200);
    assert.equal(ws.data.isDemoSession, false);
  });

  it('executes end-to-end offer issuance, public verification, acceptance, and Joined lifecycle with RBAC/IDOR checks', async () => {
    const hrToken = await demoSessionAs('user-priya', 'hr');
    const candidateToken = await demoSessionAs('user-aarav', 'candidate');
    const regOther = await apiCall<{ token: string }>('/api/auth/register-candidate', {
      method: 'POST',
      body: {
        name: 'Karan Negi',
        email: `karan.${Date.now()}@example.com`,
        headline: 'Full Stack Developer',
        password: 'Password123!',
      },
    });
    assert.equal(regOther.status, 201);
    const otherCandidateToken = regOther.data.token;

    // Candidate cannot issue offers (RBAC 403)
    const forbiddenIssue = await apiCall('/api/offers/issue', {
      method: 'POST',
      token: candidateToken,
      body: { candidateId: 'user-aarav', jobTitle: 'SDE', fixedSalaryInr: 1200000 },
    });
    assert.equal(forbiddenIssue.status, 403);

    // HR issues ECDSA-signed offer
    const issued = await apiCall<{ offer: { id: string; offerCode: string; totalCtcInr: number } }>(
      '/api/offers/issue',
      {
        method: 'POST',
        token: hrToken,
        body: {
          candidateId: 'user-aarav',
          jobTitle: 'Staff Platform Engineer',
          department: 'Infrastructure',
          fixedSalaryInr: 2400000,
          variableSalaryInr: 300000,
          joiningBonusInr: 100000,
          joiningDate: '2027-03-01',
          validUntil: '2027-12-31',
        },
      }
    );
    assert.equal(issued.status, 201);
    const offerId = issued.data.offer.id;
    const offerCode = issued.data.offer.offerCode;

    // Public verification confirms offer without exposing private candidate compensation
    const pubVerify = await apiCall<{ found: boolean; offerCode: string; exactCompensation?: unknown }>(
      `/api/public/verify/${encodeURIComponent(offerCode)}`
    );
    assert.equal(pubVerify.status, 200);
    assert.equal(pubVerify.data.found, true);
    assert.equal(pubVerify.data.exactCompensation, undefined);

    // Other candidate cannot mutate Aarav's offer (IDOR 403)
    const idorAttempt = await apiCall(`/api/offers/${offerId}/lifecycle`, {
      method: 'PATCH',
      token: otherCandidateToken,
      body: { status: 'Accepted' },
    });
    assert.equal(idorAttempt.status, 403);

    // Aarav accepts then marks Joined
    const accepted = await apiCall<{ lifecycleStatus: string }>(`/api/offers/${offerId}/lifecycle`, {
      method: 'PATCH',
      token: candidateToken,
      body: { status: 'Accepted' },
    });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.data.lifecycleStatus, 'Accepted');

    const joined = await apiCall<{ lifecycleStatus: string }>(`/api/offers/${offerId}/lifecycle`, {
      method: 'PATCH',
      token: candidateToken,
      body: { status: 'Joined' },
    });
    assert.equal(joined.status, 200);
    assert.equal(joined.data.lifecycleStatus, 'Joined');

    // Terminal state transition blocked (409)
    const postJoined = await apiCall(`/api/offers/${offerId}/lifecycle`, {
      method: 'PATCH',
      token: candidateToken,
      body: { status: 'Declined' },
    });
    assert.equal(postJoined.status, 409);

    // Paginated offers endpoint
    const paged = await apiCall<{ items: unknown[]; total: number; page: number; pageSize: number }>(
      '/api/offers?page=1&pageSize=1&status=Joined',
      { token: hrToken }
    );
    assert.equal(paged.status, 200);
    assert.equal(paged.data.items.length, 1);
    assert.ok(paged.data.total >= 1);
  });

  it('validates file uploads, prevents path traversal, detects tampering/duplicates, and enforces review authorization', async () => {
    const hrToken = await demoSessionAs('user-priya', 'hr');
    const candidateToken = await demoSessionAs('user-aarav', 'candidate');

    // Unsupported extension rejected
    const badExt = await apiCall('/api/offerintegrity/analyze', {
      method: 'POST',
      token: hrToken,
      body: { fileName: 'payload.exe', textContent: 'Offer ID: OFF-2026-ACME-4092' },
    });
    assert.equal(badExt.status, 400);

    // Fake PDF header rejected
    const badPdf = await apiCall('/api/offerintegrity/analyze', {
      method: 'POST',
      token: hrToken,
      body: {
        fileName: 'offer.pdf',
        mimeType: 'application/pdf',
        pdfBase64: Buffer.from('not-a-pdf').toString('base64'),
      },
    });
    assert.equal(badPdf.status, 400);

    // Oversized file >5MB rejected with 413
    const tooLarge = await apiCall('/api/offerintegrity/analyze', {
      method: 'POST',
      token: hrToken,
      body: {
        fileName: 'huge.txt',
        textContent: 'X'.repeat(5 * 1024 * 1024 + 32),
      },
    });
    assert.equal(tooLarge.status, 413);

    // Tampered submission + path traversal filename sanitized
    const tampered = await apiCall<{
      id: string;
      fileName: string;
      recommendedOutcome: string;
      duplicateDetected: boolean;
    }>('/api/offerintegrity/analyze', {
      method: 'POST',
      token: hrToken,
      body: {
        fileName: '../../tampered-ctc.txt',
        textContent: [
          'Offer ID: OFF-2026-ACME-4092',
          'Company: Acme FinTech India Pvt. Ltd.',
          'Candidate: Aarav Mehta',
          'Role: Senior Frontend Engineer',
          'Total CTC: INR 34,00,000',
          'Fixed Salary: INR 30,00,000',
        ].join('\n'),
      },
    });
    assert.equal(tampered.status, 201);
    assert.equal(tampered.data.fileName, 'tampered-ctc.txt');
    assert.equal(tampered.data.recommendedOutcome, 'Manual review');

    // Candidate cannot record HR human decision (403)
    const candDecision = await apiCall(`/api/offerintegrity/${tampered.data.id}/decision`, {
      method: 'POST',
      token: candidateToken,
      body: { decision: 'Record-matched', rationale: 'Self approving' },
    });
    assert.equal(candDecision.status, 403);

    // Invalid enum decision rejected (400)
    const invalidEnum = await apiCall(`/api/offerintegrity/${tampered.data.id}/decision`, {
      method: 'POST',
      token: hrToken,
      body: { decision: 'ArbitraryStatus', rationale: 'Test' },
    });
    assert.equal(invalidEnum.status, 400);

    // HR rejects tampered offer after investigation
    const rejected = await apiCall<{ humanDecision: { decision: string } }>(
      `/api/offerintegrity/${tampered.data.id}/decision`,
      {
        method: 'POST',
        token: hrToken,
        body: {
          decision: 'Rejected after investigation',
          rationale: 'CTC altered from authoritative issuer record.',
        },
      }
    );
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.humanDecision.decision, 'Rejected after investigation');
  });

  it('enforces consent-based OfferProof selective disclosure keeping exactCompensation private unless opted-in', async () => {
    const candidateToken = await demoSessionAs('user-aarav', 'candidate');
    const hrToken = await demoSessionAs('user-vikram', 'hr');

    const wsCand = await apiCall<{
      credentials: { id: string; status: string }[];
      proofRequests: { id: string; status: string }[];
    }>('/api/workspace', { token: candidateToken });
    const activeCred = wsCand.data.credentials.find((c) => c.status === 'Active');
    assert.ok(activeCred);

    const reqRes = await apiCall<{ id: string }>('/api/offerproof/request', {
      method: 'POST',
      token: hrToken,
      body: {
        candidateId: 'user-aarav',
        requestedClaims: ['offerExists', 'issuerName', 'compensationBand'],
        purpose: 'Verify prior offer band without reading exact CTC',
      },
    });
    assert.equal(reqRes.status, 201);

    const presRes = await apiCall<{
      id: string;
      disclosedKeys: string[];
      hiddenClaimKeys: string[];
      disclosures: Record<string, unknown>;
    }>('/api/offerproof/present', {
      method: 'POST',
      token: candidateToken,
      body: {
        requestId: reqRes.data.id,
        credentialId: activeCred.id,
        selectedClaims: ['offerExists', 'issuerName', 'compensationBand'],
        expiryMinutes: 60,
      },
    });
    assert.equal(presRes.status, 201);
    assert.ok(!presRes.data.disclosedKeys.includes('exactCompensation'));
    assert.ok(presRes.data.hiddenClaimKeys.includes('exactCompensation'));
    assert.equal(presRes.data.disclosures.exactCompensation, undefined);

    const verifyValid = await apiCall<{
      verificationResult: { valid: boolean };
      disclosedClaims: Record<string, unknown>;
    }>(`/api/offerproof/verify/${presRes.data.id}`, { method: 'POST', token: hrToken });
    assert.equal(verifyValid.status, 200);
    assert.equal(verifyValid.data.verificationResult.valid, true);
    assert.equal(verifyValid.data.disclosedClaims.exactCompensation, undefined);

    // Candidate revokes future verifier access
    const revokeRes = await apiCall<{ revoked: boolean }>(
      `/api/offerproof/presentations/${presRes.data.id}/revoke`,
      { method: 'POST', token: candidateToken }
    );
    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.data.revoked, true);

    const verifyRevoked = await apiCall<{ verificationResult: { valid: boolean } }>(
      `/api/offerproof/verify/${presRes.data.id}`,
      { method: 'POST', token: hrToken }
    );
    assert.equal(verifyRevoked.status, 200);
    assert.equal(verifyRevoked.data.verificationResult.valid, false);
  });

  it('supports fraud reporting, admin evidence substantiation, blacklist restriction, appeal resolution, and paginated audit logs', async () => {
    const candidateToken = await demoSessionAs('user-aarav', 'candidate');
    const adminToken = await demoSessionAs('user-ananya', 'platform_admin');

    // Invalid fraud targetType rejected
    const badFraud = await apiCall('/api/fraud-reports', {
      method: 'POST',
      token: candidateToken,
      body: {
        targetType: 'invalid_type',
        targetLabel: 'Bogus',
        reasonSummary: 'Test',
      },
    });
    assert.equal(badFraud.status, 400);

    const reportRes = await apiCall<{ id: string }>('/api/fraud-reports', {
      method: 'POST',
      token: candidateToken,
      body: {
        targetType: 'offer_document',
        targetLabel: 'Spoofed Recruiter Offer.pdf',
        reasonSummary: 'Requested refundable security fee in INR.',
        evidenceDetails: 'SHA-256 fingerprint & spoofed header domain attached.',
      },
    });
    assert.equal(reportRes.status, 201);

    // Candidate cannot decide fraud reports (403)
    const candDecide = await apiCall(`/api/admin/fraud-reports/${reportRes.data.id}/decide`, {
      method: 'POST',
      token: candidateToken,
      body: { status: 'substantiated', decisionRationale: 'Should fail' },
    });
    assert.equal(candDecide.status, 403);

    const adminDecide = await apiCall<{ status: string }>(
      `/api/admin/fraud-reports/${reportRes.data.id}/decide`,
      {
        method: 'POST',
        token: adminToken,
        body: {
          status: 'substantiated',
          decisionRationale: 'Confirmed fraudulent deposit demand.',
          addToRestrictedBlacklist: true,
        },
      }
    );
    assert.equal(adminDecide.status, 200);
    assert.equal(adminDecide.data.status, 'substantiated');

    // Inspect pending appeal and overturn it cleanly, then reject duplicate resolution
    const adminWs = await apiCall<{
      blacklistRecords: {
        id: string;
        status: string;
        appeals: { id: string; status: string }[];
      }[];
    }>('/api/workspace', { token: adminToken });

    const targetBl = adminWs.data.blacklistRecords.find((b) =>
      b.appeals.some((a) => a.status === 'pending_review')
    );
    assert.ok(targetBl);
    const pendingAppeal = targetBl.appeals.find((a) => a.status === 'pending_review')!;

    const overturned = await apiCall<{ status: string }>(
      `/api/admin/blacklist/${targetBl.id}/appeal`,
      {
        method: 'POST',
        token: adminToken,
        body: {
          action: 'overturn',
          appealId: pendingAppeal.id,
          resolutionNote: 'Verified corrected signatory registry.',
        },
      }
    );
    assert.equal(overturned.status, 200);
    assert.equal(overturned.data.status, 'lifted_after_appeal');

    // Second resolution on lifted restriction blocked with 409
    const duplicateAppeal = await apiCall(`/api/admin/blacklist/${targetBl.id}/appeal`, {
      method: 'POST',
      token: adminToken,
      body: {
        action: 'uphold',
        appealId: pendingAppeal.id,
        resolutionNote: 'Duplicate check',
      },
    });
    assert.equal(duplicateAppeal.status, 409);

    // Paginated audit events endpoint
    const auditPage = await apiCall<{ items: unknown[]; total: number; page: number; pageSize: number }>(
      '/api/audit-events?page=1&pageSize=5',
      { token: adminToken }
    );
    assert.equal(auditPage.status, 200);
    assert.ok(auditPage.data.items.length <= 5);
    assert.ok(auditPage.data.total >= 5);
  });

  it('enforces sliding-window HTTP rate limiting (429 + Retry-After) on auth and sensitive endpoints', async () => {
    const { createApiApp } = await import('../../server');
    const limitedApp = createApiApp({ authRateLimitMax: 2, apiActionRateLimitMax: 2 });
    const limitedServer = await new Promise<http.Server>((resolve) => {
      const s = limitedApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = limitedServer.address();
    const limitedUrl =
      addr && typeof addr === 'object' ? `http://127.0.0.1:${addr.port}` : '';

    try {
      for (let i = 0; i < 2; i += 1) {
        const okRes = await fetch(`${limitedUrl}/api/auth/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: 'user-aarav', role: 'candidate' }),
        });
        assert.equal(okRes.status, 200);
      }

      const blockedRes = await fetch(`${limitedUrl}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'user-aarav', role: 'candidate' }),
      });
      assert.equal(blockedRes.status, 429);
      assert.ok(blockedRes.headers.get('retry-after'));
    } finally {
      await new Promise<void>((resolve) => limitedServer.close(() => resolve()));
    }
  });

  it('clamps invalid pagination parameters, supports rotated-key OfferProof verification while blocking revoked keys, and blocks suspended HR amendments', async () => {
    const hrPriyaToken = await demoSessionAs('user-priya', 'hr');
    const hrVikramToken = await demoSessionAs('user-vikram', 'hr');
    const companyAdminToken = await demoSessionAs('user-rohan', 'company_admin');
    const candidateToken = await demoSessionAs('user-aarav', 'candidate');

    // Invalid pagination query strings must safely fallback without returning 500 or empty slice due to NaN
    const badPagedOffers = await apiCall<{ page: number; pageSize: number; items: unknown[] }>(
      '/api/offers?page=abc&pageSize=-5',
      { token: hrPriyaToken }
    );
    assert.equal(badPagedOffers.status, 200);
    assert.equal(badPagedOffers.data.page, 1);
    assert.ok(badPagedOffers.data.pageSize >= 1);

    const badAuditPage = await apiCall<{ page: number; pageSize: number }>(
      '/api/audit-events?page=NaN&pageSize=0',
      { token: companyAdminToken }
    );
    assert.equal(badAuditPage.status, 200);
    assert.equal(badAuditPage.data.page, 1);
    assert.ok(badAuditPage.data.pageSize >= 1);

    // Issue a credential before Acme rotates its signing key, then confirm OfferProof STILL verifies under the rotated key
    const wsCand = await apiCall<{ credentials: { id: string; issuerKeyId: string; status: string }[] }>(
      '/api/workspace',
      { token: candidateToken }
    );
    const acmeCred = wsCand.data.credentials.find((c) => c.status === 'Active');
    assert.ok(acmeCred);

    const proofReqRes = await apiCall<{ id: string }>('/api/offerproof/request', {
      method: 'POST',
      token: hrVikramToken,
      body: {
        candidateId: 'user-aarav',
        requestedClaims: ['offerExists', 'issuerName'],
        purpose: 'Rotated key verification check',
      },
    });
    assert.equal(proofReqRes.status, 201);

    const presRes = await apiCall<{ id: string }>('/api/offerproof/present', {
      method: 'POST',
      token: candidateToken,
      body: {
        requestId: proofReqRes.data.id,
        credentialId: acmeCred.id,
        selectedClaims: ['offerExists', 'issuerName'],
        expiryMinutes: 60,
      },
    });
    assert.equal(presRes.status, 201);

    // Company admin rotates Acme signing key (old key moves from active -> rotated)
    const rotateRes = await apiCall<{ keyId: string; status: string }>('/api/company/keys/rotate', {
      method: 'POST',
      token: companyAdminToken,
    });
    assert.equal(rotateRes.status, 201);
    assert.equal(rotateRes.data.status, 'active');

    const verifyUnderRotated = await apiCall<{
      verificationResult: { valid: boolean };
    }>(`/api/offerproof/verify/${presRes.data.id}`, {
      method: 'POST',
      token: hrVikramToken,
    });
    assert.equal(verifyUnderRotated.status, 200);
    assert.equal(verifyUnderRotated.data.verificationResult.valid, true);

    // When issuer public key is revoked in registry, verification rejects it cleanly
    const { getDb } = await import('./store');
    const db = getDb();
    const usedKey = db.publicSigningKeys.find((k) => k.keyId === acmeCred.issuerKeyId)!;
    const prevStatus = usedKey.status;
    usedKey.status = 'revoked';

    const verifyUnderRevoked = await apiCall<{
      verificationResult: { valid: boolean };
    }>(`/api/offerproof/verify/${presRes.data.id}`, {
      method: 'POST',
      token: hrVikramToken,
    });
    assert.equal(verifyUnderRevoked.status, 200);
    assert.equal(verifyUnderRevoked.data.verificationResult.valid, false);
    usedKey.status = prevStatus;

    // Suspend Priya's issuer authorization and prove /api/offers/:id/amend returns 403
    const priyaAuth = db.issuerAuthorizations.find(
      (a) => a.userId === 'user-priya' && a.status === 'active'
    );
    assert.ok(priyaAuth);
    const suspendRes = await apiCall<{ status: string }>(
      `/api/company/issuers/${priyaAuth.id}/status`,
      {
        method: 'PATCH',
        token: companyAdminToken,
        body: { status: 'suspended' },
      }
    );
    assert.equal(suspendRes.status, 200);

    const targetOffer = db.offers.find((o) => o.organizationId === 'org-acme')!;
    const suspendedAmend = await apiCall(`/api/offers/${targetOffer.id}/amend`, {
      method: 'POST',
      token: hrPriyaToken,
      body: {
        fixedSalaryInr: 2100000,
        reason: 'Suspended HR amendment probe',
      },
    });
    assert.equal(suspendedAmend.status, 403);

    // Reactivate Priya so downstream state remains consistent
    const reactivateRes = await apiCall<{ status: string }>(
      `/api/company/issuers/${priyaAuth.id}/status`,
      {
        method: 'PATCH',
        token: companyAdminToken,
        body: { status: 'active' },
      }
    );
    assert.equal(reactivateRes.status, 200);
  });

  it('sets hardened security headers, omits x-powered-by, returns JSON 404 for unknown API routes, and rate-limits AI routes', async () => {
    const bootRes = await apiCall('/api/bootstrap');
    assert.equal(bootRes.status, 200);
    assert.equal(bootRes.headers.get('x-powered-by'), null);
    assert.equal(bootRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(bootRes.headers.get('x-dns-prefetch-control'), 'off');
    assert.equal(bootRes.headers.get('x-permitted-cross-domain-policies'), 'none');
    assert.equal(bootRes.headers.get('cross-origin-resource-policy'), 'same-origin');

    const notFoundApi = await apiCall<{ error: string }>('/api/nonexistent-endpoint-check');
    assert.equal(notFoundApi.status, 404);
    assert.equal(notFoundApi.data.error, 'API route not found.');

    // Verify dedicated low-limit app triggers 429 on AI resume-assist route
    const { createApiApp } = await import('../../server');
    const strictApp = createApiApp({ authRateLimitMax: 20, apiActionRateLimitMax: 2 });
    const strictServer = await new Promise<http.Server>((resolve) => {
      const s = strictApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const addr = strictServer.address();
      assert.ok(addr && typeof addr === 'object');
      const strictBase = `http://127.0.0.1:${addr.port}`;

      const sessRes = await fetch(`${strictBase}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'user-aarav', role: 'candidate' }),
      });
      const sessJson = (await sessRes.json()) as { token: string };

      const payload = {
        resumeVersionId: 'res-aarav-v1',
        targetJobTitle: 'Frontend Engineer',
        jobDescription: 'Seeking React and TypeScript developer.',
        includeAiNarrative: false,
      };
      const first = await fetch(`${strictBase}/api/ats/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessJson.token}`,
        },
        body: JSON.stringify(payload),
      });
      const second = await fetch(`${strictBase}/api/ats/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessJson.token}`,
        },
        body: JSON.stringify(payload),
      });
      const third = await fetch(`${strictBase}/api/ai/resume-assist`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sessJson.token}`,
        },
        body: JSON.stringify({
          bullet: 'Built React components for user portal',
          role: 'Frontend Engineer',
        }),
      });
      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      assert.equal(third.status, 429);
    } finally {
      await new Promise<void>((resolve) => strictServer.close(() => resolve()));
    }
  });
});


