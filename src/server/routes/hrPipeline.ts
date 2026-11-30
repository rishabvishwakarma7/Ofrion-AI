import type { Express, Response } from 'express';
import {
  computeOverallFeedbackScore,
  sanitizeProcessFeedbackForHr,
  validateHrFeedbackInput,
} from '../../lib/hrFeedback.ts';
import {
  APPLICATION_STATUS_LABELS,
  canTransitionApplicationStatus,
  canTransitionInterviewStatus,
  getNormalizedStatus,
  toApplicationStage,
  toApplicationStatus,
} from '../../lib/jobManager.ts';
import {
  appendApplicationEvent,
  type AuthedRequest,
  createNotificationSafe,
  hydrateHrApplication,
  recordAudit,
  requireAuth,
  requireRole,
  verifyHrOrgAccess,
} from '../context.ts';
import { getDb, persistAll } from '../store.ts';
import type {
  ApplicationEvent,
  ApplicationMessage,
  ApplicationStage,
  ApplicationStatus,
  FeedbackRecommendation,
  HrEvaluationFeedback,
  HrFeedbackRatings,
  InterviewFormat,
  InterviewInvite,
  JobStatus,
  NotificationCategory,
  ScreeningQuestion,
  WorkplaceType,
} from '../../types/offertrust';

export function registerHrPipelineRoutes(app: Express): void {
  app.post('/api/jobs', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const org = access.org;
    const {
      title,
      department,
      location,
      workplaceType,
      country,
      state,
      city,
      employmentType,
      experienceMinYears,
      experienceMaxYears,
      compensationRangeLabel,
      salaryMin,
      salaryMax,
      salaryDisclosureStatus,
      educationRequirements,
      requiredSkills,
      preferredSkills,
      responsibilities,
      benefits,
      recruitmentStages,
      screeningQuestions,
      applicationDeadline,
      description,
      status,
    } = req.body as {
      title?: string;
      department?: string;
      location?: string;
      workplaceType?: WorkplaceType;
      country?: string;
      state?: string;
      city?: string;
      employmentType?: 'Full-time' | 'Part-time' | 'Internship' | 'Contract';
      experienceMinYears?: number;
      experienceMaxYears?: number;
      compensationRangeLabel?: string;
      salaryMin?: number;
      salaryMax?: number;
      salaryDisclosureStatus?: 'disclosed' | 'undisclosed';
      educationRequirements?: string;
      requiredSkills?: string[];
      preferredSkills?: string[];
      responsibilities?: string[];
      benefits?: string[];
      recruitmentStages?: string[];
      screeningQuestions?: ScreeningQuestion[];
      applicationDeadline?: string;
      description?: string;
      status?: JobStatus;
    };
    if (!title?.trim() || !description?.trim()) {
      res.status(400).json({ error: 'Job title and description are required.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const resolvedStatus: JobStatus = status || 'published';
    const created = {
      id: `job-${Date.now()}`,
      organizationId: org.id,
      organizationName: org.name,
      createdBy: user.id,
      slug: title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title: title.trim(),
      department: department?.trim() || 'Engineering',
      location: location?.trim() || city?.trim() || 'Bengaluru, Karnataka',
      workplaceType: workplaceType || 'Hybrid',
      country: country?.trim() || 'India',
      state: state?.trim() || '',
      city: city?.trim() || '',
      employmentType: employmentType || 'Full-time',
      experienceMinYears: Number(experienceMinYears) || 0,
      experienceMaxYears: experienceMaxYears ? Number(experienceMaxYears) : undefined,
      compensationRangeLabel:
        salaryDisclosureStatus === 'undisclosed'
          ? 'Compensation Not Disclosed'
          : compensationRangeLabel?.trim() || 'Competitive CTC',
      salaryMin: salaryMin ? Number(salaryMin) : undefined,
      salaryMax: salaryMax ? Number(salaryMax) : undefined,
      salaryCurrency: 'INR' as const,
      salaryDisclosureStatus: salaryDisclosureStatus || 'disclosed',
      educationRequirements: educationRequirements?.trim() || '',
      requiredSkills: (requiredSkills || []).filter(Boolean),
      preferredSkills: (preferredSkills || []).filter(Boolean),
      responsibilities: (responsibilities || []).filter(Boolean),
      benefits: (benefits || []).filter(Boolean),
      recruitmentStages:
        recruitmentStages && recruitmentStages.length > 0
          ? recruitmentStages
          : ['Application Review', 'Technical Interview', 'HR Discussion', 'Final Selection'],
      screeningQuestions: screeningQuestions || [],
      applicationDeadline:
        applicationDeadline || new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString(),
      allowReapplyAfterWithdraw: true,
      description: description.trim(),
      status: resolvedStatus,
      publishedAt: resolvedStatus === 'published' ? nowIso : undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.jobs.unshift(created);
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'JOB_PUBLISHED',
      resourceType: 'job',
      resourceId: created.id,
      detail: `Created role "${created.title}" (${created.status}) for ${org.name}.`,
    });
    persistAll();
    res.status(201).json(created);
  });

  app.patch('/api/hr/jobs/:jobId', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const job = db.jobs.find(
      (j) => j.id === req.params.jobId && j.organizationId === user.organizationId
    );
    if (!job) {
      res.status(404).json({ error: 'Job opening not found in your organization.' });
      return;
    }
    const { status, applicationDeadline, compensationRangeLabel, title, description } = req.body as {
      status?: JobStatus;
      applicationDeadline?: string;
      compensationRangeLabel?: string;
      title?: string;
      description?: string;
    };
    if (status) {
      job.status = status;
      if (status === 'published' && !job.publishedAt) {
        job.publishedAt = new Date().toISOString();
      }
    }
    if (applicationDeadline) job.applicationDeadline = applicationDeadline;
    if (compensationRangeLabel) job.compensationRangeLabel = compensationRangeLabel;
    if (title?.trim()) job.title = title.trim();
    if (description?.trim()) job.description = description.trim();
    job.updatedAt = new Date().toISOString();

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'JOB_UPDATED',
      resourceType: 'job',
      resourceId: job.id,
      detail: `Updated role "${job.title}" status to ${job.status}.`,
    });
    persistAll();
    res.json(job);
  });

  app.get('/api/hr/jobs/:jobId/applications', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const job = db.jobs.find(
      (j) => j.id === req.params.jobId && j.organizationId === user.organizationId
    );
    if (!job) {
      res.status(404).json({ error: 'Job opening not found in your organization.' });
      return;
    }
    const items = db.applications
      .filter((a) => a.jobId === job.id && a.organizationId === user.organizationId)
      .map((a) => hydrateHrApplication(db, a));
    res.json({ items });
  });

  const handleHrStatusUpdate = (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const db = getDb();
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const appId = req.params.applicationId || req.params.id;
    const appRecord = db.applications.find(
      (a) => a.id === appId && a.organizationId === user.organizationId
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found in your organization.' });
      return;
    }
    const { stage, status, recruiterNotes, candidateMessage } = req.body as {
      stage?: ApplicationStage;
      status?: ApplicationStatus;
      recruiterNotes?: string;
      candidateMessage?: string;
    };

    const prevStatus = getNormalizedStatus(appRecord);
    const targetStatus = status || (stage ? toApplicationStatus(stage) : prevStatus);
    const targetStage = toApplicationStage(targetStatus);

    if (targetStatus !== prevStatus) {
      const check = canTransitionApplicationStatus(prevStatus, targetStatus, req.activeRole!);
      if (!check.allowed) {
        res.status(409).json({ error: check.reason });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    appRecord.stage = targetStage;
    appRecord.applicationStatus = targetStatus;
    appRecord.updatedAt = nowIso;

    if (!Array.isArray(db.applicationPrivate)) db.applicationPrivate = [];
    let priv = db.applicationPrivate.find((p) => p.applicationId === appRecord.id);
    if (!priv) {
      priv = {
        applicationId: appRecord.id,
        organizationId: appRecord.organizationId,
        internalNotes: '',
        privateAssessmentReferences: [],
        reviewerReferences: [user.id],
        internalDecisionMetadata: {},
        updatedAt: nowIso,
      };
      db.applicationPrivate.unshift(priv);
    }
    if (typeof recruiterNotes === 'string') {
      priv.internalNotes = recruiterNotes;
      priv.updatedAt = nowIso;
    }

    const publicTimelineMsg =
      candidateMessage?.trim() ||
      (targetStatus !== prevStatus
        ? `Application status updated to ${APPLICATION_STATUS_LABELS[targetStatus]} by ${appRecord.organizationName}.${
            targetStatus === 'selected'
              ? ' Official offer issuance is managed separately in Offer Passport.'
              : ''
          }`
        : undefined);

    if (publicTimelineMsg) {
      appRecord.history.push({
        stage: targetStage,
        actorName: user.name,
        note: publicTimelineMsg,
        timestamp: nowIso,
      });
    }

    let createdEvent: ApplicationEvent | null = null;
    if (targetStatus !== prevStatus) {
      createdEvent = appendApplicationEvent(db, {
        applicationId: appRecord.id,
        candidateId: appRecord.candidateId,
        organizationId: appRecord.organizationId,
        actorId: user.id,
        actorName: user.name,
        actorRole: req.activeRole!,
        eventType: 'status_changed',
        previousStatus: prevStatus,
        newStatus: targetStatus,
        candidateVisibleMessage: publicTimelineMsg!,
        createdAt: nowIso,
      });

      const notifCat: NotificationCategory =
        targetStatus === 'selected' || targetStatus === 'not_selected'
          ? 'application_decisions'
          : 'application_updates';
      createNotificationSafe(db, {
        recipientId: appRecord.candidateId,
        category: notifCat,
        title: `${APPLICATION_STATUS_LABELS[targetStatus]} · ${appRecord.jobTitle}`,
        description: publicTimelineMsg!,
        relatedApplicationId: appRecord.id,
        relatedJobId: appRecord.jobId,
        actionRoute: 'applications',
      });
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'APPLICATION_STATUS_UPDATED',
      resourceType: 'application',
      resourceId: appRecord.id,
      detail: `Updated ${appRecord.candidateName} (${appRecord.jobTitle}) from ${prevStatus} to ${targetStatus}.`,
    });

    persistAll();
    res.json({
      application: hydrateHrApplication(db, appRecord),
      event: createdEvent,
      privateRecord: priv,
    });
  };

  app.patch('/api/hr/applications/:applicationId/status', requireAuth, requireRole(['hr', 'company_admin']), handleHrStatusUpdate);
  app.patch('/api/applications/:id/stage', requireAuth, requireRole(['hr', 'company_admin']), handleHrStatusUpdate);

  app.post('/api/hr/applications/:applicationId/interviews', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const appRecord = db.applications.find(
      (a) => a.id === req.params.applicationId && a.organizationId === user.organizationId
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found in your organization.' });
      return;
    }
    if (getNormalizedStatus(appRecord) === 'withdrawn') {
      res.status(409).json({ error: 'Cannot schedule interview for a withdrawn application.' });
      return;
    }

    const {
      interviewType,
      interviewFormat,
      scheduledAt,
      durationMinutes,
      timeZone,
      locationOrMeetingReference,
      instructions,
    } = req.body as {
      interviewType?: InterviewInvite['interviewType'];
      interviewFormat?: InterviewFormat;
      scheduledAt?: string;
      durationMinutes?: number;
      timeZone?: string;
      locationOrMeetingReference?: string;
      instructions?: string;
    };

    if (!scheduledAt || Number.isNaN(Date.parse(scheduledAt))) {
      res.status(400).json({ error: 'Valid UTC scheduledAt timestamp is required.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const invite: InterviewInvite = {
      interviewId: `intv-inv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      applicationId: appRecord.id,
      jobId: appRecord.jobId,
      jobTitle: appRecord.jobTitle,
      organizationId: appRecord.organizationId,
      organizationName: appRecord.organizationName,
      candidateId: appRecord.candidateId,
      candidateName: appRecord.candidateName,
      createdBy: user.id,
      createdByName: user.name,
      interviewType: interviewType || 'Technical',
      interviewFormat: interviewFormat || 'Video',
      scheduledAt: new Date(scheduledAt).toISOString(),
      durationMinutes: Math.max(15, Math.min(240, Number(durationMinutes) || 45)),
      timeZone: timeZone || 'Asia/Kolkata',
      locationOrMeetingReference:
        locationOrMeetingReference?.trim() ||
        `https://meet.ofrion.in/session/${appRecord.id}-${Date.now().toString(36)}`,
      recruiterContact: user.email,
      interviewStatus: 'awaiting_response',
      instructions:
        instructions?.trim() ||
        'Please test your microphone and review your frozen resume snapshot prior to the session.',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (!Array.isArray(db.interviewInvites)) db.interviewInvites = [];
    db.interviewInvites.unshift(invite);

    const prevStatus = getNormalizedStatus(appRecord);
    appRecord.stage = 'Interview scheduled';
    appRecord.applicationStatus = 'interview_scheduled';
    appRecord.updatedAt = nowIso;
    appRecord.history.push({
      stage: 'Interview scheduled',
      actorName: user.name,
      note: `${invite.interviewType} (${invite.interviewFormat}) interview invitation sent.`,
      timestamp: nowIso,
    });

    const ev = appendApplicationEvent(db, {
      applicationId: appRecord.id,
      candidateId: appRecord.candidateId,
      organizationId: appRecord.organizationId,
      actorId: user.id,
      actorName: user.name,
      actorRole: req.activeRole!,
      eventType: 'interview_invited',
      previousStatus: prevStatus,
      newStatus: 'interview_scheduled',
      candidateVisibleMessage: `${invite.interviewType} (${invite.interviewFormat}) interview invitation sent by ${appRecord.organizationName}.`,
      createdAt: nowIso,
    });

    createNotificationSafe(db, {
      recipientId: appRecord.candidateId,
      category: 'interview_invitations',
      title: `Interview invitation · ${appRecord.organizationName}`,
      description: `${invite.interviewType} (${invite.interviewFormat}) scheduled for ${appRecord.jobTitle}. Please confirm or request reschedule.`,
      relatedApplicationId: appRecord.id,
      relatedJobId: appRecord.jobId,
      actionRoute: 'interviews',
    });

    persistAll();
    res.status(201).json({
      interview: invite,
      application: hydrateHrApplication(db, appRecord),
      event: ev,
    });
  });

  app.patch('/api/hr/interviews/:interviewId', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const invite = (db.interviewInvites || []).find(
      (i) => i.interviewId === req.params.interviewId && i.organizationId === user.organizationId
    );
    if (!invite) {
      res.status(404).json({ error: 'Interview invitation not found in your organization.' });
      return;
    }

    const { scheduledAt, interviewStatus, instructions, reason } = req.body as {
      scheduledAt?: string;
      interviewStatus?: InterviewInvite['interviewStatus'];
      instructions?: string;
      reason?: string;
    };
    const nowIso = new Date().toISOString();
    let eventType: ApplicationEvent['eventType'] = 'interview_rescheduled';
    let message = `Interview details updated by ${user.name}.`;

    if (scheduledAt && !Number.isNaN(Date.parse(scheduledAt))) {
      invite.scheduledAt = new Date(scheduledAt).toISOString();
      invite.interviewStatus = 'awaiting_response';
      eventType = 'interview_rescheduled';
      message = `Interview rescheduled by ${invite.organizationName}${reason ? ` (${reason})` : ''}. Please confirm updated slot.`;
    }
    if (interviewStatus) {
      const check = canTransitionInterviewStatus(invite.interviewStatus, interviewStatus, req.activeRole!);
      if (!check.allowed) {
        res.status(409).json({ error: check.reason });
        return;
      }
      invite.interviewStatus = interviewStatus;
      if (interviewStatus === 'cancelled') {
        eventType = 'interview_cancelled';
        message = `Interview cancelled by ${invite.organizationName}${reason ? `: ${reason}` : '.'}`;
      }
    }
    if (instructions?.trim()) {
      invite.instructions = instructions.trim();
    }
    invite.updatedAt = nowIso;

    const ev = appendApplicationEvent(db, {
      applicationId: invite.applicationId,
      candidateId: invite.candidateId,
      organizationId: invite.organizationId,
      actorId: user.id,
      actorName: user.name,
      actorRole: req.activeRole!,
      eventType,
      candidateVisibleMessage: message,
      createdAt: nowIso,
    });

    createNotificationSafe(db, {
      recipientId: invite.candidateId,
      category: 'interview_changes',
      title: `Interview update · ${invite.organizationName}`,
      description: message,
      relatedApplicationId: invite.applicationId,
      relatedJobId: invite.jobId,
      actionRoute: 'interviews',
    });

    persistAll();
    res.json({ interview: invite, event: ev });
  });

  app.post('/api/hr/applications/:applicationId/messages', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const appRecord = db.applications.find(
      (a) => a.id === req.params.applicationId && a.organizationId === user.organizationId
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found in your organization.' });
      return;
    }
    const { messageBody } = req.body as { messageBody?: string };
    if (!messageBody?.trim()) {
      res.status(400).json({ error: 'Message body is required.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const msg: ApplicationMessage = {
      messageId: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      applicationId: appRecord.id,
      senderId: user.id,
      senderName: user.name,
      senderRole: req.activeRole!,
      recipientId: appRecord.candidateId,
      messageBody: messageBody.trim(),
      messageType: 'recruiter_update',
      createdAt: nowIso,
    };
    if (!Array.isArray(db.applicationMessages)) db.applicationMessages = [];
    db.applicationMessages.push(msg);

    const ev = appendApplicationEvent(db, {
      applicationId: appRecord.id,
      candidateId: appRecord.candidateId,
      organizationId: appRecord.organizationId,
      actorId: user.id,
      actorName: user.name,
      actorRole: req.activeRole!,
      eventType: 'message_sent',
      candidateVisibleMessage: `Message received from ${user.name} (${appRecord.organizationName}).`,
      createdAt: nowIso,
    });

    createNotificationSafe(db, {
      recipientId: appRecord.candidateId,
      category: 'recruiter_messages',
      title: `Message from ${user.name} · ${appRecord.organizationName}`,
      description: messageBody.trim().slice(0, 140),
      relatedApplicationId: appRecord.id,
      relatedJobId: appRecord.jobId,
      actionRoute: 'applications',
    });

    persistAll();
    res.status(201).json({ message: msg, event: ev });
  });

  app.get('/api/hr/feedback', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const orgId = user.organizationId!;
    const hrFeedbacks = (db.hrFeedbacks || []).filter((fb) => fb.organizationId === orgId);
    const candidateProcessFeedbacks = (db.candidateProcessFeedbacks || [])
      .filter((fb) => fb.organizationId === orgId)
      .map(sanitizeProcessFeedbackForHr);

    res.json({ hrFeedbacks, candidateProcessFeedbacks });
  });

  app.post('/api/hr/feedback', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = req.body as {
      applicationId?: string;
      roundLabel?: string;
      recommendation?: FeedbackRecommendation;
      ratings?: HrFeedbackRatings;
      strengths?: string;
      growthAreas?: string;
      candidateSummary?: string;
      internalCalibrationNotes?: string;
      sharedWithCandidate?: boolean;
    };

    const validation = validateHrFeedbackInput(body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const appRecord = db.applications.find((a) => a.id === body.applicationId);
    if (!appRecord) {
      res.status(404).json({ error: 'Candidate application not found.' });
      return;
    }
    if (appRecord.organizationId !== user.organizationId) {
      res.status(403).json({
        error:
          'Access denied: you can only submit structured feedback for applications in your organization.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const ratings: HrFeedbackRatings = {
      technicalDepth: body.ratings!.technicalDepth,
      problemSolving: body.ratings!.problemSolving,
      communicationClarity: body.ratings!.communicationClarity,
      roleAlignment: body.ratings!.roleAlignment,
    };
    const sharedWithCandidate = Boolean(body.sharedWithCandidate);
    const created: HrEvaluationFeedback = {
      id: `hrfb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      applicationId: appRecord.id,
      jobId: appRecord.jobId,
      jobTitle: appRecord.jobTitle,
      organizationId: appRecord.organizationId,
      organizationName: appRecord.organizationName,
      candidateId: appRecord.candidateId,
      candidateName: appRecord.candidateName,
      reviewerId: user.id,
      reviewerName: user.name,
      roundLabel: body.roundLabel!.trim(),
      recommendation: body.recommendation!,
      ratings,
      overallScore: computeOverallFeedbackScore(ratings),
      strengths: body.strengths!.trim(),
      growthAreas: (body.growthAreas || '').trim() || 'None noted for this round.',
      candidateSummary: body.candidateSummary!.trim(),
      internalCalibrationNotes: body.internalCalibrationNotes?.trim() || undefined,
      sharedWithCandidate,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (!Array.isArray(db.hrFeedbacks)) db.hrFeedbacks = [];
    db.hrFeedbacks.unshift(created);

    let event: ApplicationEvent | null = null;
    if (sharedWithCandidate) {
      event = appendApplicationEvent(db, {
        applicationId: appRecord.id,
        candidateId: appRecord.candidateId,
        organizationId: appRecord.organizationId,
        actorId: user.id,
        actorName: user.name,
        actorRole: req.activeRole!,
        eventType: 'message_sent',
        candidateVisibleMessage: `Constructive evaluation feedback shared for "${created.roundLabel}" by ${user.name}.`,
        createdAt: nowIso,
      });

      createNotificationSafe(db, {
        recipientId: appRecord.candidateId,
        category: 'application_updates',
        title: `Interview feedback shared · ${appRecord.organizationName}`,
        description: `${user.name} shared constructive feedback for ${created.roundLabel} (${appRecord.jobTitle}).`,
        relatedApplicationId: appRecord.id,
        relatedJobId: appRecord.jobId,
        actionRoute: 'applications',
      });
    }

    db.auditEvents.unshift({
      id: `aud-${Date.now()}`,
      actorId: user.id,
      actorName: user.name,
      actorRole: req.activeRole!,
      action: 'HR_FEEDBACK_RECORDED',
      resourceType: 'application',
      resourceId: appRecord.id,
      detail: `Submitted ${created.roundLabel} scorecard (${created.recommendation}, ${created.overallScore}/5) · shared=${sharedWithCandidate}.`,
      timestamp: nowIso,
    });

    persistAll();
    res.status(201).json({ feedback: created, event });
  });

  app.patch('/api/hr/feedback/:feedbackId', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const existing = (db.hrFeedbacks || []).find((f) => f.id === req.params.feedbackId);
    if (!existing) {
      res.status(404).json({ error: 'Feedback scorecard not found.' });
      return;
    }
    if (existing.organizationId !== user.organizationId) {
      res.status(403).json({
        error: 'Access denied: scorecard belongs to another organization.',
      });
      return;
    }

    const body = req.body as {
      roundLabel?: string;
      recommendation?: FeedbackRecommendation;
      ratings?: HrFeedbackRatings;
      strengths?: string;
      growthAreas?: string;
      candidateSummary?: string;
      internalCalibrationNotes?: string;
      sharedWithCandidate?: boolean;
    };

    const nextCandidate = {
      applicationId: existing.applicationId,
      roundLabel: body.roundLabel ?? existing.roundLabel,
      recommendation: body.recommendation ?? existing.recommendation,
      ratings: body.ratings ?? existing.ratings,
      strengths: body.strengths ?? existing.strengths,
      growthAreas: body.growthAreas ?? existing.growthAreas,
      candidateSummary: body.candidateSummary ?? existing.candidateSummary,
    };
    const validation = validateHrFeedbackInput(nextCandidate);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const wasShared = existing.sharedWithCandidate;
    const nowIso = new Date().toISOString();
    existing.roundLabel = nextCandidate.roundLabel.trim();
    existing.recommendation = nextCandidate.recommendation;
    existing.ratings = { ...nextCandidate.ratings };
    existing.overallScore = computeOverallFeedbackScore(nextCandidate.ratings);
    existing.strengths = nextCandidate.strengths.trim();
    existing.growthAreas = (nextCandidate.growthAreas || '').trim() || 'None noted.';
    existing.candidateSummary = nextCandidate.candidateSummary.trim();
    if (body.internalCalibrationNotes !== undefined) {
      existing.internalCalibrationNotes = body.internalCalibrationNotes.trim() || undefined;
    }
    if (body.sharedWithCandidate !== undefined) {
      existing.sharedWithCandidate = Boolean(body.sharedWithCandidate);
    }
    existing.updatedAt = nowIso;

    let event: ApplicationEvent | null = null;
    if (!wasShared && existing.sharedWithCandidate) {
      event = appendApplicationEvent(db, {
        applicationId: existing.applicationId,
        candidateId: existing.candidateId,
        organizationId: existing.organizationId,
        actorId: user.id,
        actorName: user.name,
        actorRole: req.activeRole!,
        eventType: 'message_sent',
        candidateVisibleMessage: `Constructive evaluation feedback shared for "${existing.roundLabel}" by ${user.name}.`,
        createdAt: nowIso,
      });

      createNotificationSafe(db, {
        recipientId: existing.candidateId,
        category: 'application_updates',
        title: `Interview feedback shared · ${existing.organizationName}`,
        description: `${user.name} shared constructive feedback for ${existing.roundLabel} (${existing.jobTitle}).`,
        relatedApplicationId: existing.applicationId,
        relatedJobId: existing.jobId,
        actionRoute: 'applications',
      });
    }

    persistAll();
    res.json({ feedback: existing, event });
  });
}
