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
    const regDiya = await jsonReq<{ token: string }>('/api/auth/register-candidate', {
      method: 'POST',
      body: {
        name: 'Diya Sharma',
        email: 'diya.sharma@example.in',
        headline: 'Backend Developer',
      },
    });
    assert.equal(regDiya.status, 201);
    const diyaToken = regDiya.data.token;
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
        resumeVersionId: 'res-aarav-v1',
        consentApproved: true,
      },
    });
    assert.equal(closedSubmit.status, 409);

    // Valid Smart Apply to open job-acme-intern (has required sq-int-1 & sq-int-2)
    const idemKey = `idem-test-${Date.now()}`;
    const submitRes = await jsonReq<{
      application: { id: string; submittedResumeHash: string };
      snapshot: { snapshotId: string; sha256Hash: string };
    }>('/api/jobs/job-acme-intern/applications', {
      method: 'POST',
      token: aaravToken,
      body: {
        resumeVersionId: 'res-aarav-v1',
        coverLetter: 'Excited to contribute to OFRION platform security.',
        screeningAnswers: [
          {
            questionId: 'sq-int-1',
            prompt: 'Confirm your expected graduation month and university.',
            answer: 'May 2027, NITK Surathkal',
          },
          {
            questionId: 'sq-int-2',
            prompt: 'Are you available for a 6-month full-time on-site internship?',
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
        resumeVersionId: 'res-aarav-v1',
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
        resumeVersionId: 'res-aarav-v1',
        screeningAnswers: [
          { questionId: 'sq-int-1', prompt: 'q1', answer: 'May 2027' },
          { questionId: 'sq-int-2', prompt: 'q2', answer: 'Yes' },
        ],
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
    const res1 = wsBefore.data.resumes.find((r) => r.id === 'res-aarav-v1')!;
    await jsonReq('/api/resumes', {
      method: 'POST',
      token: aaravToken,
      body: {
        id: 'res-aarav-v1',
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

  it('supports password registration/login, candidate profile persistence, and HR profile visibility enforcement', async () => {
    const email = `meera.rao.${Date.now()}@example.in`;
    const regRes = await jsonReq<{ token: string; user: { id: string } }>('/api/auth/register-candidate', {
      method: 'POST',
      body: {
        name: 'Meera Rao',
        email,
        headline: 'Fullstack Engineer',
        password: 'secure-pass-2026',
        location: 'Hyderabad, India',
      },
    });
    assert.equal(regRes.status, 201);
    const meeraId = regRes.data.user.id;

    // Wrong password rejected
    const badLogin = await jsonReq('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'wrong-password' },
    });
    assert.equal(badLogin.status, 401);

    // Valid password logs in cleanly
    const goodLogin = await jsonReq<{ token: string; user: { id: string } }>('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'secure-pass-2026' },
    });
    assert.equal(goodLogin.status, 200);
    assert.equal(goodLogin.data.user.id, meeraId);
    const meeraToken = goodLogin.data.token;

    // Reject javascript: scheme in portfolio URL
    const unsafeRes = await jsonReq('/api/candidate/profile', {
      method: 'PUT',
      token: meeraToken,
      body: { portfolioUrl: 'javascript:alert(1)' },
    });
    assert.equal(unsafeRes.status, 400);

    // Save complete candidate profile with visibleToVerifiedHr = false first
    const saveRes = await jsonReq<{ profile: { fullName: string; noticePeriod: string; githubUrl: string } }>(
      '/api/candidate/profile',
      {
        method: 'PUT',
        token: meeraToken,
        body: {
          fullName: 'Meera Rao',
          phone: '+91 98111 22334',
          location: 'Hyderabad, India',
          headline: 'Backend & Distributed Systems Engineer',
          bio: 'Designing low-latency Node.js and PostgreSQL services.',
          totalExperienceYears: 3,
          noticePeriod: '15 Days',
          expectedCtcLabel: '₹20L – ₹25L CTC',
          workAuthorization: 'India Citizen',
          skills: ['Node.js', 'TypeScript', 'PostgreSQL'],
          githubUrl: 'https://github.com/meera-rao',
          visibleToVerifiedHr: false,
        },
      }
    );
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.data.profile.noticePeriod, '15 Days');
    assert.equal(saveRes.data.profile.githubUrl, 'https://github.com/meera-rao');

    // Candidate cannot access HR profile inspection endpoint
    const candToHrRes = await jsonReq(`/api/hr/candidates/${meeraId}/profile`, {
      token: meeraToken,
    });
    assert.equal(candToHrRes.status, 403);

    // HR blocked when candidate set visibleToVerifiedHr=false and did not apply to org
    const priyaToken = await loginAs('user-priya', 'hr');
    const hiddenRes = await jsonReq(`/api/hr/candidates/${meeraId}/profile`, {
      token: priyaToken,
    });
    assert.equal(hiddenRes.status, 403);

    // Turn visibility on -> verified HR can view complete profile
    await jsonReq('/api/candidate/profile', {
      method: 'PUT',
      token: meeraToken,
      body: { visibleToVerifiedHr: true },
    });

    const hrViewRes = await jsonReq<{ profile: { noticePeriod: string; githubUrl: string } }>(
      `/api/hr/candidates/${meeraId}/profile`,
      { token: priyaToken }
    );
    assert.equal(hrViewRes.status, 200);
    assert.equal(hrViewRes.data.profile.noticePeriod, '15 Days');
    assert.equal(hrViewRes.data.profile.githubUrl, 'https://github.com/meera-rao');
  });

  it('enforces HR feedback org isolation, strips internal calibration notes, and masks anonymous candidate experience reviews', async () => {
    const aaravToken = await loginAs('user-aarav', 'candidate');
    const priyaToken = await loginAs('user-priya', 'hr');
    const vikramToken = await loginAs('user-vikram', 'hr');

    // Vikram (RazorEdge) cannot submit HR feedback for Acme application app-1 (403)
    const crossOrgFeedback = await jsonReq('/api/hr/feedback', {
      method: 'POST',
      token: vikramToken,
      body: {
        applicationId: 'app-1',
        roundLabel: 'Cross-Org Probe',
        recommendation: 'Hold',
        ratings: { technicalDepth: 3, problemSolving: 3, communicationClarity: 3, roleAlignment: 3 },
        strengths: 'N/A',
        candidateSummary: 'Should fail',
      },
    });
    assert.equal(crossOrgFeedback.status, 403);

    // Priya (Acme) submits a private-first HR feedback scorecard for app-1
    const secretNote = 'INTERNAL-SECRET-BAND-NOTE: Do not expose to candidate.';
    const createRes = await jsonReq<{ feedback: { id: string; overallScore: number; sharedWithCandidate: boolean } }>(
      '/api/hr/feedback',
      {
        method: 'POST',
        token: priyaToken,
        body: {
          applicationId: 'app-1',
          roundLabel: 'Design Systems Deep Dive',
          recommendation: 'Strong Hire',
          ratings: { technicalDepth: 5, problemSolving: 4, communicationClarity: 5, roleAlignment: 5 },
          strengths: 'Strong accessibility architecture and token ergonomics.',
          growthAreas: 'Document migration metrics clearly.',
          candidateSummary: 'Excellent frontend engineering mastery across the design systems panel.',
          internalCalibrationNotes: secretNote,
          sharedWithCandidate: false,
        },
      }
    );
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.feedback.overallScore, 4.8);
    assert.equal(createRes.data.feedback.sharedWithCandidate, false);
    const createdId = createRes.data.feedback.id;

    // Candidate does NOT see unshared feedback in workspace
    const wsBeforeShare = await jsonReq<{
      hrFeedbacks: Array<{ id: string; internalCalibrationNotes?: string }>;
    }>('/api/workspace', { token: aaravToken });
    assert.equal(wsBeforeShare.status, 200);
    assert.equal(wsBeforeShare.data.hrFeedbacks.some((f) => f.id === createdId), false);
    for (const item of wsBeforeShare.data.hrFeedbacks) {
      assert.equal(item.internalCalibrationNotes, undefined);
    }

    // Priya toggles sharedWithCandidate = true
    const shareRes = await jsonReq<{ feedback: { id: string; sharedWithCandidate: boolean } }>(
      `/api/hr/feedback/${createdId}`,
      {
        method: 'PATCH',
        token: priyaToken,
        body: { sharedWithCandidate: true },
      }
    );
    assert.equal(shareRes.status, 200);
    assert.equal(shareRes.data.feedback.sharedWithCandidate, true);

    // Candidate now sees constructive summary, STILL without internalCalibrationNotes
    const wsAfterShare = await jsonReq<{
      hrFeedbacks: Array<{ id: string; candidateSummary: string; internalCalibrationNotes?: string }>;
    }>('/api/workspace', { token: aaravToken });
    assert.equal(wsAfterShare.status, 200);
    const visibleToCandidate = wsAfterShare.data.hrFeedbacks.find((f) => f.id === createdId);
    assert.ok(visibleToCandidate);
    assert.equal(visibleToCandidate.internalCalibrationNotes, undefined);
    assert.match(visibleToCandidate.candidateSummary, /Excellent frontend engineering mastery/);

    // Aarav submits anonymous hiring process feedback for app-2 (RazorEdge)
    const procRes = await jsonReq<{ id: string; isAnonymous: boolean; overallExperienceScore: number }>(
      '/api/applications/app-2/process-feedback',
      {
        method: 'POST',
        token: aaravToken,
        body: {
          clarityRating: 5,
          communicationRating: 4,
          fairnessRating: 5,
          comment: 'Well-organized technical prompt and respectful scheduling.',
          isAnonymous: true,
        },
      }
    );
    assert.equal(procRes.status, 201);
    assert.equal(procRes.data.isAnonymous, true);
    assert.equal(procRes.data.overallExperienceScore, 4.7);

    // Vikram (RazorEdge HR) sees the review with candidate identity strictly anonymized
    const hrFbRes = await jsonReq<{
      candidateProcessFeedbacks: Array<{ id: string; candidateId?: string; candidateName: string }>;
    }>('/api/hr/feedback', { token: vikramToken });
    assert.equal(hrFbRes.status, 200);
    const razorProc = hrFbRes.data.candidateProcessFeedbacks.find((p) => p.id === procRes.data.id);
    assert.ok(razorProc);
    assert.equal(razorProc.candidateId, undefined);
    assert.equal(razorProc.candidateName, 'Anonymous Candidate');
  });

  it('blocks cross-user IDOR on /api/interviews/:id/answer and handles invalid notification pagination cleanly', async () => {
    const aaravToken = await loginAs('user-aarav', 'candidate');
    const regOther = await jsonReq<{ token: string }>('/api/auth/register-candidate', {
      method: 'POST',
      body: {
        name: 'Siddharth Nair',
        email: `sid.${Date.now()}@example.in`,
        headline: 'QA Engineer',
      },
    });
    assert.equal(regOther.status, 201);
    const otherToken = regOther.data.token;

    // Seeded or newly inserted interview session belonging to Aarav cannot be answered by another user (403)
    const { getDb } = await import('./store');
    const db = getDb();
    let aaravIntv = db.interviewSessions.find((s) => s.candidateId === 'user-aarav');
    if (!aaravIntv) {
      aaravIntv = {
        id: `intv-idor-${Date.now()}`,
        candidateId: 'user-aarav',
        candidateName: 'Aarav Mehta',
        mode: 'candidate_practice',
        jobTitle: 'Senior Frontend Engineer',
        interviewType: 'Technical',
        difficulty: 'Mid',
        recordingConsentGiven: true,
        turns: [],
        status: 'active',
        createdAt: new Date().toISOString(),
      };
      db.interviewSessions.unshift(aaravIntv);
    }

    const crossAnswer = await jsonReq(`/api/interviews/${aaravIntv.id}/answer`, {
      method: 'POST',
      token: otherToken,
      body: { question: 'Describe state management.', answer: 'Unauthorized attempt.' },
    });
    assert.equal(crossAnswer.status, 403);

    // Candidate cannot spoof another candidateId on /api/interviews/start without consent -> 400
    const missingConsent = await jsonReq('/api/interviews/start', {
      method: 'POST',
      token: otherToken,
      body: { jobTitle: 'QA Engineer', recordingConsentGiven: false, candidateId: 'user-aarav' },
    });
    assert.equal(missingConsent.status, 400);

    // Invalid pagination on /api/me/notifications safely clamps without error
    const badNotifs = await jsonReq<{ page: number; pageSize: number; items: unknown[] }>(
      '/api/me/notifications?page=NaN&pageSize=-2',
      { token: aaravToken }
    );
    assert.equal(badNotifs.status, 200);
    assert.equal(badNotifs.data.page, 1);
    assert.ok(badNotifs.data.pageSize >= 1);
  });
});


