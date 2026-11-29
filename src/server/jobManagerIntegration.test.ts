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

async function jsonReq<T = unknown>(
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

async function loginAs(userId: string, role?: string): Promise<string> {
  const res = await jsonReq<{ token: string }>('/api/auth/session', {
    method: 'POST',
    body: { userId, role },
  });
  assert.equal(res.status, 200);
  return res.data.token;
}

describe('OFRION Job Application Manager API Security & Lifecycle Integration', () => {
  before(async () => {
    if (fs.existsSync(DB_FILE)) dbBackup = fs.readFileSync(DB_FILE, 'utf8');
    if (fs.existsSync(VAULT_FILE)) vaultBackup = fs.readFileSync(VAULT_FILE, 'utf8');

    const { resetSeedData } = await import('./store');
    resetSeedData();

    const { createApiApp } = await import('../../server');
    const app = createApiApp();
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

  it('prevents cross-user candidate access, cross-org HR access, and recruiter note leakage', async () => {
    const aaravToken = await loginAs('user-aarav', 'candidate');
    const diyaToken = await loginAs('user-diya', 'candidate');
    const priyaToken = await loginAs('user-priya', 'hr');
    const vikramToken = await loginAs('user-vikram', 'hr');

    // Candidate workspace never exposes recruiterNotes
    const aaravWs = await jsonReq<{ applications: Array<{ id: string; recruiterNotes?: string }> }>(
      '/api/workspace',
      { token: aaravToken }
    );
    assert.equal(aaravWs.status, 200);
    const app1 = aaravWs.data.applications.find((a) => a.id === 'app-1');
    assert.ok(app1);
    assert.equal(app1.recruiterNotes, undefined);

    // Candidate Diya cannot read Aarav's application or snapshot (403)
    const crossCandidateApp = await jsonReq('/api/applications/app-1', { token: diyaToken });
    assert.equal(crossCandidateApp.status, 403);

    const crossCandidateSnap = await jsonReq('/api/applications/app-1/snapshot', {
      token: diyaToken,
    });
    assert.equal(crossCandidateSnap.status, 403);

    // Candidate Aarav cannot set HR status (403)
    const candidateStatusAttempt = await jsonReq('/api/hr/applications/app-1/status', {
      method: 'PATCH',
      token: aaravToken,
      body: { status: 'selected' },
    });
    assert.equal(candidateStatusAttempt.status, 403);

    // HR from RazorEdge (Vikram) cannot read or modify Acme's app-1
    const crossOrgApp = await jsonReq('/api/applications/app-1', { token: vikramToken });
    assert.equal(crossOrgApp.status, 403);

    const crossOrgUpdate = await jsonReq('/api/hr/applications/app-1/status', {
      method: 'PATCH',
      token: vikramToken,
      body: { status: 'shortlisted' },
    });
    assert.equal(crossOrgUpdate.status, 404);

    // Acme HR Priya updates private internal notes; candidate remains isolated from them
    const hrUpdate = await jsonReq<{ application: { recruiterNotes?: string } }>(
      '/api/hr/applications/app-1/status',
      {
        method: 'PATCH',
        token: priyaToken,
        body: {
          status: 'shortlisted',
          recruiterNotes: 'CONFIDENTIAL HR CALIBRATION NOTE',
          candidateMessage: 'Shortlisted for next round.',
        },
      }
    );
    assert.equal(hrUpdate.status, 200);
    assert.equal(hrUpdate.data.application.recruiterNotes, 'CONFIDENTIAL HR CALIBRATION NOTE');

    const aaravAfterHr = await jsonReq<{ application: { recruiterNotes?: string; applicationStatus: string } }>(
      '/api/applications/app-1',
      { token: aaravToken }
    );
    assert.equal(aaravAfterHr.status, 200);
    assert.equal(aaravAfterHr.data.application.applicationStatus, 'shortlisted');
    assert.equal(aaravAfterHr.data.application.recruiterNotes, undefined);
  });

  it('enforces closed job rejection, idempotency, duplicate guard, and immutable resume snapshots', async () => {
    const aaravToken = await loginAs('user-aarav', 'candidate');
    const priyaToken = await loginAs('user-priya', 'hr');

    // Closed job submission must fail cleanly with 409
    const closedSubmit = await jsonReq('/api/jobs/job-acme-closed/applications', {
      method: 'POST',
      token: aaravToken,
      body: {
        resumeVersionId: 'res-aarav-1',
        consentApproved: true,
      },
    });
    assert.equal(closedSubmit.status, 409);

    // Valid Smart Apply to open job-acme-intern (has required sq-intern-1)
    const idemKey = `idem-test-${Date.now()}`;
    const submitRes = await jsonReq<{
      application: { id: string; submittedResumeHash: string };
      snapshot: { snapshotId: string; sha256Hash: string };
    }>('/api/jobs/job-acme-intern/applications', {
      method: 'POST',
      token: aaravToken,
      body: {
        resumeVersionId: 'res-aarav-1',
        coverLetter: 'Excited to contribute to OFRION platform security.',
        screeningAnswers: [
          {
            questionId: 'sq-intern-1',
            prompt: 'Can you commit to 6 months on-site in Bengaluru?',
            answer: 'Yes',
          },
        ],
        consentApproved: true,
        idempotencyReference: idemKey,
      },
    });
    assert.equal(submitRes.status, 201);
    const createdAppId = submitRes.data.application.id;
    const originalHash = submitRes.data.application.submittedResumeHash;

    // Idempotent retry returns 200 with same application
    const replayRes = await jsonReq<{ id: string }>('/api/jobs/job-acme-intern/applications', {
      method: 'POST',
      token: aaravToken,
      body: {
        resumeVersionId: 'res-aarav-1',
        consentApproved: true,
        idempotencyReference: idemKey,
      },
    });
    assert.equal(replayRes.status, 200);
    assert.equal(replayRes.data.id, createdAppId);

    // Duplicate active submission without matching idempotency key returns 409
    const dupRes = await jsonReq('/api/jobs/job-acme-intern/applications', {
      method: 'POST',
      token: aaravToken,
      body: {
        resumeVersionId: 'res-aarav-1',
        screeningAnswers: [{ questionId: 'sq-intern-1', prompt: 'q', answer: 'Yes' }],
        consentApproved: true,
        idempotencyReference: `${idemKey}-new`,
      },
    });
    assert.equal(dupRes.status, 409);

    // Modify candidate resume after submission and prove frozen snapshot hash & text are immutable
    const wsBefore = await jsonReq<{ resumes: Array<{ id: string; data: { summary: string } }> }>(
      '/api/workspace',
      { token: aaravToken }
    );
    const res1 = wsBefore.data.resumes.find((r) => r.id === 'res-aarav-1')!;
    await jsonReq('/api/resumes', {
      method: 'POST',
      token: aaravToken,
      body: {
        id: 'res-aarav-1',
        label: 'Edited After Submit',
        templateId: 'modern-minimal',
        targetRole: 'Updated Target',
        data: {
          ...res1.data,
          summary: 'COMPLETELY REWRITTEN SUMMARY AFTER SUBMISSION',
        },
      },
    });

    const hrSnapRes = await jsonReq<{ sha256Hash: string; textPreview: string }>(
      `/api/applications/${createdAppId}/snapshot`,
      { token: priyaToken }
    );
    assert.equal(hrSnapRes.status, 200);
    assert.equal(hrSnapRes.data.sha256Hash, originalHash);
    assert.equal(hrSnapRes.data.textPreview.includes('COMPLETELY REWRITTEN SUMMARY'), false);
  });

  it('supports interview scheduling, candidate timezone & response, notifications, and withdrawal cascade', async () => {
    const aaravToken = await loginAs('user-aarav', 'candidate');
    const priyaToken = await loginAs('user-priya', 'hr');

    // Update timezone preference
    const tzRes = await jsonReq<{ preferredTimeZone: string }>('/api/me/preferences/timezone', {
      method: 'PATCH',
      token: aaravToken,
      body: { timeZone: 'America/New_York' },
    });
    assert.equal(tzRes.status, 200);
    assert.equal(tzRes.data.preferredTimeZone, 'America/New_York');

    // Candidate accepts existing intv-101 or HR schedules new invite for app-1
    const schedRes = await jsonReq<{ interview: { interviewId: string } }>(
      '/api/hr/applications/app-1/interviews',
      {
        method: 'POST',
        token: priyaToken,
        body: {
          interviewType: 'Final',
          interviewFormat: 'Technical Panel',
          scheduledAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
          durationMinutes: 60,
          instructions: 'Architecture round',
        },
      }
    );
    assert.equal(schedRes.status, 201);
    const invId = schedRes.data.interview.interviewId;

    // Candidate accepts invite
    const acceptRes = await jsonReq<{ interview: { interviewStatus: string } }>(
      `/api/interviews/${invId}/respond`,
      {
        method: 'POST',
        token: aaravToken,
        body: { action: 'accepted' },
      }
    );
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.data.interview.interviewStatus, 'confirmed');

    // Notification mark read & mark all read
    const notifsRes = await jsonReq<{ items: Array<{ notificationId: string }>; unreadCount: number }>(
      '/api/me/notifications',
      { token: aaravToken }
    );
    assert.equal(notifsRes.status, 200);
    assert.ok(notifsRes.data.unreadCount >= 1);

    const markAllRes = await jsonReq<{ updatedCount: number }>('/api/me/notifications/read-all', {
      method: 'POST',
      token: aaravToken,
    });
    assert.equal(markAllRes.status, 200);

    // Withdraw app-1 and confirm linked interview cancels automatically
    const withdrawRes = await jsonReq<{ application: { applicationStatus: string } }>(
      '/api/applications/app-1/withdraw',
      {
        method: 'POST',
        token: aaravToken,
        body: { reason: 'Accepted another verified offer' },
      }
    );
    assert.equal(withdrawRes.status, 200);
    assert.equal(withdrawRes.data.application.applicationStatus, 'withdrawn');

    const myIntvs = await jsonReq<{ items: Array<{ interviewId: string; interviewStatus: string }> }>(
      '/api/me/interviews',
      { token: aaravToken }
    );
    const cancelledInv = myIntvs.data.items.find((i) => i.interviewId === invId);
    assert.equal(cancelledInv?.interviewStatus, 'cancelled');
  });
});
