import type { Express } from 'express';
import {
  computeProcessExperienceScore,
  validateProcessFeedbackInput,
} from '../../lib/hrFeedback.ts';
import {
  canTransitionApplicationStatus,
  canTransitionInterviewStatus,
  getNormalizedStatus,
  sanitizeApplicationForCandidate,
} from '../../lib/jobManager.ts';
import {
  appendApplicationEvent,
  type AuthedRequest,
  createNotificationSafe,
  hydrateHrApplication,
  parsePositiveInt,
  requireAuth,
  requireRole,
  summarizeSnapshot,
} from '../context.ts';
import { getDb, persistAll } from '../store.ts';
import type { ApplicationMessage, CandidateProcessFeedback } from '../../types/offertrust';

export function registerCandidateApplicationRoutes(app: Express): void {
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
