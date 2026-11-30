import type { Express, Response } from 'express';
import { runDeterministicAtsAnalysis } from '../../lib/atsEngine';
import { sha256Hex } from '../../lib/cryptoTrust';
import {
  computeProcessExperienceScore,
  validateProcessFeedbackInput,
} from '../../lib/hrFeedback';
import {
  buildCanonicalResumeText,
  buildPublicJobProjection,
  canTransitionApplicationStatus,
  canTransitionInterviewStatus,
  filterAndSortJobs,
  getNormalizedStatus,
  sanitizeApplicationForCandidate,
  validateApplicationSubmission,
  type JobDiscoveryFilters,
  type JobSortMode,
} from '../../lib/jobManager';
import {
  appendApplicationEvent,
  type AuthedRequest,
  buildAllPublicJobs,
  createNotificationSafe,
  hydrateHrApplication,
  parsePositiveInt,
  recordAudit,
  requireAuth,
  requireRole,
  summarizeSnapshot,
} from '../context';
import { generateJobFitExplanationWithGemini } from '../geminiService';
import { getDb, persistAll } from '../store';
import type {
  ApplicationMessage,
  CandidateProcessFeedback,
  JobApplication,
  ResumeSnapshotRecord,
  ScreeningAnswer,
} from '../../types/offertrust';

export function registerJobManagerCandidateRoutes(app: Express): void {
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
    const page = parsePositiveInt(req.query.page, 1, 1, 1000);
    const pageSize = parsePositiveInt(req.query.pageSize, 20, 1, 50);

    const parsedSalaryMin = Number(req.query.salaryMinLpa);
    const parsedSalaryMax = Number(req.query.salaryMaxLpa);
    const parsedRecentDays = Number(req.query.recentlyPostedDays);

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
        salaryMinLpa:
          req.query.salaryMinLpa && Number.isFinite(parsedSalaryMin) ? parsedSalaryMin : undefined,
        salaryMaxLpa:
          req.query.salaryMaxLpa && Number.isFinite(parsedSalaryMax) ? parsedSalaryMax : undefined,
        includeUndisclosedSalary: req.query.includeUndisclosedSalary === 'true',
        skills,
        education: typeof req.query.education === 'string' ? req.query.education : undefined,
        verifiedOnly: req.query.verifiedOnly === 'true',
        fresherFriendly: req.query.fresherFriendly === 'true',
        recentlyPostedDays:
          req.query.recentlyPostedDays && Number.isFinite(parsedRecentDays)
            ? parsedRecentDays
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
      res.status(403).json({
        error: 'Forbidden: snapshot access restricted to owner or hiring organization.',
      });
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
      res.status(400).json({
        error: 'Response action must be accepted, declined, or reschedule_requested.',
      });
      return;
    }
    if ((action === 'declined' || action === 'reschedule_requested') && !reason?.trim()) {
      res.status(400).json({
        error: 'Please provide a brief reason when declining or requesting a reschedule.',
      });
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

    const hrRecipient =
      db.users.find((u) => u.id === invite.createdBy) ||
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
    const page = parsePositiveInt(req.query.page, 1, 1, 1000);
    const pageSize = parsePositiveInt(req.query.pageSize, 20, 1, 50);

    let list = (db.notifications || []).filter((n) => n.recipientId === user.id);
    if (category && category !== 'all') {
      list = list.filter((n) => n.category === category);
    }
    const start = (page - 1) * pageSize;
    res.json({
      items: list.slice(start, start + pageSize),
      total: list.length,
      unreadCount: (db.notifications || []).filter(
        (n) => n.recipientId === user.id && !n.isRead
      ).length,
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
}
