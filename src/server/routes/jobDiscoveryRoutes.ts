import type { Express, Response } from 'express';
import { runDeterministicAtsAnalysis } from '../../lib/atsEngine.ts';
import { sha256Hex } from '../../lib/cryptoTrust.ts';
import {
  buildCanonicalResumeText,
  buildPublicJobProjection,
  filterAndSortJobs,
  sanitizeApplicationForCandidate,
  validateApplicationSubmission,
  type JobDiscoveryFilters,
  type JobSortMode,
} from '../../lib/jobManager.ts';
import {
  appendApplicationEvent,
  type AuthedRequest,
  buildAllPublicJobs,
  createNotificationSafe,
  parsePositiveInt,
  recordAudit,
  requireAuth,
  requireRole,
  summarizeSnapshot,
} from '../context.ts';
import { generateJobFitExplanationWithGemini } from '../geminiService.ts';
import { getDb, persistAll } from '../store.ts';
import type {
  JobApplication,
  ResumeSnapshotRecord,
  ScreeningAnswer,
} from '../../types/offertrust';

export function registerJobDiscoveryRoutes(app: Express): void {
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
      } catch {
        aiUnavailableNote = 'Gemini job-fit narrative is temporarily unavailable.';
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
}
