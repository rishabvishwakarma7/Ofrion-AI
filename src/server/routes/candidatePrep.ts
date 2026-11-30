import type { Express } from 'express';
import { runDeterministicAtsAnalysis } from '../../lib/atsEngine.ts';
import { getNormalizedStatus, sanitizeExternalUrl } from '../../lib/jobManager.ts';
import type { SlidingWindowRateLimiter } from '../../lib/rateLimiter.ts';
import {
  applyRateLimit,
  type AuthedRequest,
  ensureCandidateProfileForUser,
  requireAuth,
  requireRole,
  verifyHrOrgAccess,
} from '../context.ts';
import {
  enhanceResumeBulletWithGemini,
  evaluateInterviewAnswerWithGemini,
  generateInterviewQuestionWithGemini,
  generateResumeAtsNarrativeWithGemini,
} from '../geminiService.ts';
import { getDb, persistAll } from '../store.ts';
import type {
  CandidateProfile,
  InterviewEvaluationTurn,
  ResumeData,
  ResumeTemplateId,
  WorkplaceType,
} from '../../types/offertrust';

export function registerCandidatePrepRoutes(
  app: Express,
  deps?: { sensitiveActionLimiter?: SlidingWindowRateLimiter }
): void {
  const aiRateGuard = deps?.sensitiveActionLimiter
    ? [applyRateLimit(deps.sensitiveActionLimiter, 'ai_prep')]
    : [];
  app.get('/api/candidate/profile', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const profile = ensureCandidateProfileForUser(db, req.authUser!);
    res.json(profile);
  });

  app.put('/api/candidate/profile', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const profile = ensureCandidateProfileForUser(db, user);
    const body = req.body as Partial<CandidateProfile>;

    const fullName = String(body.fullName ?? profile.fullName).trim();
    if (!fullName) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }

    const urlChecks: { field: string; val: string }[] = [
      { field: 'Portfolio URL', val: String(body.portfolioUrl ?? profile.portfolioUrl) },
      { field: 'LinkedIn URL', val: String(body.linkedinUrl ?? profile.linkedinUrl) },
      { field: 'GitHub URL', val: String(body.githubUrl ?? profile.githubUrl) },
    ];
    const cleanUrls: string[] = [];
    for (const chk of urlChecks) {
      const check = sanitizeExternalUrl(chk.val);
      if (!check.valid) {
        res.status(400).json({ error: `${chk.field}: ${check.error}` });
        return;
      }
      cleanUrls.push(check.value);
    }

    const toStringArray = (val: unknown, fallback: string[]) =>
      Array.isArray(val)
        ? val.map((x) => String(x || '').trim()).filter(Boolean)
        : fallback;

    const expYears = Number(body.totalExperienceYears ?? profile.totalExperienceYears);

    Object.assign(profile, {
      fullName,
      phone: String(body.phone ?? profile.phone).trim(),
      location: String(body.location ?? profile.location).trim(),
      headline: String(body.headline ?? profile.headline).trim(),
      bio: String(body.bio ?? profile.bio).trim(),
      currentRole: String(body.currentRole ?? profile.currentRole).trim(),
      currentCompany: String(body.currentCompany ?? profile.currentCompany).trim(),
      totalExperienceYears:
        Number.isFinite(expYears) && expYears >= 0
          ? Math.min(50, expYears)
          : profile.totalExperienceYears,
      noticePeriod: String(body.noticePeriod ?? profile.noticePeriod).trim(),
      currentCtcLabel: String(body.currentCtcLabel ?? profile.currentCtcLabel).trim(),
      expectedCtcLabel: String(body.expectedCtcLabel ?? profile.expectedCtcLabel).trim(),
      workAuthorization: String(body.workAuthorization ?? profile.workAuthorization).trim(),
      preferredLocations: toStringArray(body.preferredLocations, profile.preferredLocations),
      preferredWorkplaceTypes: Array.isArray(body.preferredWorkplaceTypes)
        ? body.preferredWorkplaceTypes.filter((w): w is WorkplaceType =>
            ['Remote', 'Hybrid', 'On-site'].includes(w)
          )
        : profile.preferredWorkplaceTypes,
      preferredEmploymentTypes: Array.isArray(body.preferredEmploymentTypes)
        ? body.preferredEmploymentTypes.filter(
            (e): e is CandidateProfile['preferredEmploymentTypes'][number] =>
              ['Full-time', 'Part-time', 'Internship', 'Contract'].includes(e)
          )
        : profile.preferredEmploymentTypes,
      skills: toStringArray(body.skills, profile.skills),
      educationSummary: String(body.educationSummary ?? profile.educationSummary).trim(),
      highestDegree: String(body.highestDegree ?? profile.highestDegree).trim(),
      graduationYear: String(body.graduationYear ?? profile.graduationYear).trim(),
      certifications: toStringArray(body.certifications, profile.certifications),
      languages: toStringArray(body.languages, profile.languages),
      portfolioUrl: cleanUrls[0],
      linkedinUrl: cleanUrls[1],
      githubUrl: cleanUrls[2],
      openToWork: typeof body.openToWork === 'boolean' ? body.openToWork : profile.openToWork,
      visibleToVerifiedHr:
        typeof body.visibleToVerifiedHr === 'boolean'
          ? body.visibleToVerifiedHr
          : profile.visibleToVerifiedHr,
      updatedAt: new Date().toISOString(),
    });

    user.name = profile.fullName;
    if (profile.headline) {
      user.title = profile.headline;
    }

    persistAll();
    res.json({ profile, user });
  });

  app.get(
    '/api/hr/candidates/:candidateId/profile',
    requireAuth,
    requireRole(['hr', 'company_admin']),
    (req: AuthedRequest, res) => {
      const db = getDb();
      const hrUser = req.authUser!;
      const org = db.organizations.find((o) => o.id === hrUser.organizationId);
      const targetUser = db.users.find(
        (u) => u.id === req.params.candidateId && u.roles.includes('candidate')
      );
      if (!targetUser) {
        res.status(404).json({ error: 'Candidate profile not found.' });
        return;
      }

      const profile = ensureCandidateProfileForUser(db, targetUser);
      const applicationsAtOrg = db.applications
        .filter(
          (a) => a.candidateId === targetUser.id && a.organizationId === hrUser.organizationId
        )
        .map((a) => ({
          id: a.id,
          jobId: a.jobId,
          jobTitle: a.jobTitle,
          stage: a.stage,
          applicationStatus: getNormalizedStatus(a),
          atsMatchScore: a.atsMatchScore,
          submittedAt: a.submittedAt || a.createdAt,
        }));

      const hasAppliedAtOrg = applicationsAtOrg.length > 0;
      const isDiscoverableToVerifiedHr =
        org?.status === 'verified' && profile.visibleToVerifiedHr;

      if (!hasAppliedAtOrg && !isDiscoverableToVerifiedHr) {
        res.status(403).json({
          error:
            'Candidate profile is private and only accessible after an application or verified directory opt-in.',
        });
        return;
      }

      const resumesSummary = db.resumes
        .filter((r) => r.candidateId === targetUser.id)
        .map((r) => ({
          id: r.id,
          label: r.label,
          targetRole: r.targetRole,
          updatedAt: r.updatedAt,
          skillsCount: r.data.skills.length,
        }));

      res.json({
        profile,
        avatarUrl: targetUser.avatarUrl,
        applicationsAtOrg,
        resumesSummary,
      });
    }
  );

  app.post('/api/resumes', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const { id, label, templateId, targetRole, data } = req.body as {
      id?: string;
      label: string;
      templateId: ResumeTemplateId;
      targetRole: string;
      data: ResumeData;
    };
    if (!label?.trim() || !data?.fullName?.trim()) {
      res.status(400).json({ error: 'Resume label and full name are required.' });
      return;
    }
    const db = getDb();
    const user = req.authUser!;
    const existing = id ? db.resumes.find((r) => r.id === id && r.candidateId === user.id) : null;
    if (existing) {
      existing.label = label.trim();
      existing.templateId = templateId;
      existing.targetRole = targetRole.trim();
      existing.data = data;
      existing.updatedAt = new Date().toISOString();
      persistAll();
      res.json(existing);
      return;
    }

    const created = {
      id: `res-${Date.now()}`,
      candidateId: user.id,
      label: label.trim(),
      templateId: templateId || 'modern-minimal',
      targetRole: targetRole?.trim() || 'Software Engineer',
      data,
      updatedAt: new Date().toISOString(),
    };
    db.resumes.unshift(created);
    persistAll();
    res.status(201).json(created);
  });

  app.post(
    '/api/ai/resume-assist',
    requireAuth,
    requireRole(['candidate']),
    ...aiRateGuard,
    async (req, res) => {
      const { bullet, role, targetJd } = req.body as {
        bullet?: string;
        role?: string;
        targetJd?: string;
      };
      if (!bullet?.trim()) {
        res.status(400).json({ error: 'Please provide a bullet point to enhance.' });
        return;
      }
      try {
        const result = await enhanceResumeBulletWithGemini({
          bullet: bullet.trim(),
          role: role?.trim() || 'Software Engineer',
          targetJd,
        });
        res.json(result);
      } catch {
        res.status(502).json({
          error: 'Gemini AI resume assistant is temporarily unavailable. Please retry shortly.',
        });
      }
    }
  );

  app.post(
    '/api/ats/analyze',
    requireAuth,
    requireRole(['candidate']),
    ...aiRateGuard,
    async (req: AuthedRequest, res) => {
    const { resumeVersionId, targetJobTitle, jobDescription, jobId, includeAiNarrative } =
      req.body as {
        resumeVersionId?: string;
        targetJobTitle?: string;
        jobDescription?: string;
        jobId?: string;
        includeAiNarrative?: boolean;
      };
    const db = getDb();
    const user = req.authUser!;
    const resume = db.resumes.find(
      (r) => r.id === resumeVersionId && r.candidateId === user.id
    );
    if (!resume) {
      res.status(404).json({ error: 'Selected resume version not found.' });
      return;
    }
    const job = jobId ? db.jobs.find((j) => j.id === jobId) : undefined;
    const jdText = jobDescription?.trim() || job?.description || '';
    const title = targetJobTitle?.trim() || job?.title || resume.targetRole;
    if (!jdText) {
      res.status(400).json({ error: 'Job description or target opening is required.' });
      return;
    }

    const report = runDeterministicAtsAnalysis({
      resume: resume.data,
      resumeVersionId: resume.id,
      resumeLabel: resume.label,
      candidateId: user.id,
      targetJobTitle: title,
      jobDescription: jdText,
      requiredSkillsOverride: job?.requiredSkills,
      preferredSkillsOverride: job?.preferredSkills,
    });

    if (includeAiNarrative) {
      try {
        report.aiInsights = await generateResumeAtsNarrativeWithGemini({
          resume: resume.data,
          targetJobTitle: title,
          jobDescription: jdText,
          matchedKeywords: report.matchedKeywords,
          missingRequiredSkills: report.missingRequiredSkills,
        });
      } catch {
        report.aiInsights =
          'Gemini narrative is temporarily unavailable; showing transparent deterministic breakdown above.';
      }
    }

    db.atsReports.unshift(report);
    persistAll();
    res.json(report);
  });

  app.post('/api/interviews/start', requireAuth, ...aiRateGuard, async (req: AuthedRequest, res) => {
    const { jobTitle, interviewType, difficulty, mode, jobId, recordingConsentGiven, candidateId } =
      req.body as {
        jobTitle?: string;
        interviewType?: 'Technical' | 'HR' | 'Behavioral' | 'Resume-Based';
        difficulty?: 'Entry' | 'Mid' | 'Senior';
        mode?: 'candidate_practice' | 'hr_evaluated';
        jobId?: string;
        recordingConsentGiven?: boolean;
        candidateId?: string;
      };
    if (!recordingConsentGiven) {
      res.status(400).json({
        error: 'Explicit candidate AI interview notice and consent acknowledgment is required.',
      });
      return;
    }
    const db = getDb();
    const user = req.authUser!;

    if (req.activeRole === 'hr' && candidateId) {
      const access = verifyHrOrgAccess(db, user);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }
    }

    const targetCandidate =
      req.activeRole === 'hr' && candidateId
        ? db.users.find((u) => u.id === candidateId)
        : user;
    if (!targetCandidate) {
      res.status(404).json({ error: 'Candidate not found.' });
      return;
    }

    const resume = db.resumes.find((r) => r.candidateId === targetCandidate.id);
    const resolvedTitle = jobTitle?.trim() || 'Senior Frontend Engineer';
    const resolvedType = interviewType || 'Technical';
    const resolvedDifficulty = difficulty || 'Mid';

    let questionPayload: { question: string; rubricFocus: string };
    try {
      questionPayload = await generateInterviewQuestionWithGemini({
        jobTitle: resolvedTitle,
        interviewType: resolvedType,
        difficulty: resolvedDifficulty,
        previousQuestions: [],
        resumeSummary: resume?.data.summary,
      });
    } catch {
      res.status(502).json({
        error: 'Gemini interview question generator is temporarily unavailable. Please retry shortly.',
      });
      return;
    }

    const session = {
      id: `intv-${Date.now()}`,
      candidateId: targetCandidate.id,
      candidateName: targetCandidate.name,
      mode: mode || (req.activeRole === 'hr' ? 'hr_evaluated' : 'candidate_practice'),
      jobId,
      jobTitle: resolvedTitle,
      interviewType: resolvedType,
      difficulty: resolvedDifficulty,
      recordingConsentGiven: true,
      turns: [],
      status: 'active' as const,
      createdAt: new Date().toISOString(),
    };
    db.interviewSessions.unshift(session);
    persistAll();
    res.status(201).json({ session, nextQuestion: questionPayload });
  });

  app.post(
    '/api/interviews/:id/answer',
    requireAuth,
    ...aiRateGuard,
    async (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const session = db.interviewSessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Interview session not found.' });
      return;
    }

    const isCandidateOwner = session.candidateId === user.id;
    const isAuthorizedHrForEvaluated =
      req.activeRole === 'hr' &&
      session.mode === 'hr_evaluated' &&
      (!session.jobId ||
        db.jobs.some(
          (j) => j.id === session.jobId && j.organizationId === user.organizationId
        )) &&
      verifyHrOrgAccess(db, user).ok;

    if (!isCandidateOwner && !isAuthorizedHrForEvaluated) {
      res.status(403).json({
        error: 'Access denied: you are not authorized to submit answers to this interview session.',
      });
      return;
    }

    const { question, answer, finishSession } = req.body as {
      question?: string;
      answer?: string;
      finishSession?: boolean;
    };
    if (!question?.trim() || !answer?.trim()) {
      res.status(400).json({ error: 'Both question and candidate answer are required.' });
      return;
    }

    try {
      const category: InterviewEvaluationTurn['category'] =
        session.interviewType === 'HR'
          ? 'HR'
          : session.interviewType === 'Behavioral'
          ? 'Behavioral'
          : session.interviewType === 'Resume-Based'
          ? 'Resume-Deep-Dive'
          : 'Technical';

      const evaluation = await evaluateInterviewAnswerWithGemini({
        jobTitle: session.jobTitle,
        question: question.trim(),
        category,
        candidateAnswer: answer.trim(),
      });
      session.turns.push(evaluation);

      let nextQuestion: { question: string; rubricFocus: string } | null = null;
      if (finishSession) {
        session.status = 'completed';
      } else {
        nextQuestion = await generateInterviewQuestionWithGemini({
          jobTitle: session.jobTitle,
          interviewType: session.interviewType,
          difficulty: session.difficulty,
          previousQuestions: session.turns.map((t) => t.question),
        });
      }
      persistAll();
      res.json({ session, evaluation, nextQuestion });
    } catch {
      res.status(502).json({
        error: 'Gemini interview evaluation is temporarily unavailable. Please retry shortly.',
      });
    }
  });
}
