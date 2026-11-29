import type {
  ApplicationStage,
  ApplicationStatus,
  CandidateProfile,
  InterviewStatus,
  JobApplication,
  JobOpening,
  Organization,
  PortalRole,
  PublicJobProjection,
  ResumeData,
  ResumeVersion,
  ScreeningAnswer,
} from '../types/offertrust';

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  applied: 'Applied',
  under_review: 'Under Review',
  shortlisted: 'Shortlisted',
  assessment_pending: 'Assessment Pending',
  interview_scheduled: 'Interview Scheduled',
  selected: 'Selected',
  not_selected: 'Not Selected',
  withdrawn: 'Withdrawn',
};

export const INTERVIEW_STATUS_LABELS: Record<InterviewStatus, string> = {
  invited: 'Invited',
  awaiting_response: 'Awaiting Response',
  confirmed: 'Confirmed',
  reschedule_requested: 'Reschedule Requested',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'No Show',
};

export const SUPPORTED_TIMEZONES = [
  { id: 'Asia/Kolkata', label: 'India Standard Time (Asia/Kolkata, IST)' },
  { id: 'UTC', label: 'Coordinated Universal Time (UTC)' },
  { id: 'America/New_York', label: 'US Eastern (America/New_York)' },
  { id: 'America/Los_Angeles', label: 'US Pacific (America/Los_Angeles)' },
  { id: 'Europe/London', label: 'UK / London (Europe/London)' },
  { id: 'Asia/Singapore', label: 'Singapore (Asia/Singapore)' },
] as const;

export function toApplicationStatus(value: ApplicationStage | ApplicationStatus | string): ApplicationStatus {
  switch (value) {
    case 'applied':
    case 'Applied':
      return 'applied';
    case 'under_review':
    case 'Under review':
    case 'Under Review':
      return 'under_review';
    case 'shortlisted':
    case 'Shortlisted':
      return 'shortlisted';
    case 'assessment_pending':
    case 'Assessment pending':
    case 'Assessment Pending':
      return 'assessment_pending';
    case 'interview_scheduled':
    case 'Interview scheduled':
    case 'Interview Scheduled':
      return 'interview_scheduled';
    case 'selected':
    case 'Selected':
      return 'selected';
    case 'not_selected':
    case 'Rejected':
    case 'Not Selected':
      return 'not_selected';
    case 'withdrawn':
    case 'Withdrawn':
      return 'withdrawn';
    default:
      return 'applied';
  }
}

export function toApplicationStage(status: ApplicationStatus): ApplicationStage {
  switch (status) {
    case 'applied':
      return 'Applied';
    case 'under_review':
      return 'Under review';
    case 'shortlisted':
      return 'Shortlisted';
    case 'assessment_pending':
      return 'Assessment pending';
    case 'interview_scheduled':
      return 'Interview scheduled';
    case 'selected':
      return 'Selected';
    case 'not_selected':
      return 'Rejected';
    case 'withdrawn':
      return 'Withdrawn';
  }
}

export function getNormalizedStatus(app: Pick<JobApplication, 'applicationStatus' | 'stage'>): ApplicationStatus {
  return app.applicationStatus || toApplicationStatus(app.stage);
}

export function isJobExpired(job: Pick<JobOpening, 'applicationDeadline'>, nowIso?: string): boolean {
  if (!job.applicationDeadline) return false;
  const now = nowIso ? Date.parse(nowIso) : Date.now();
  const deadline = Date.parse(job.applicationDeadline);
  if (Number.isNaN(deadline)) return false;
  return now > deadline;
}

export function isJobOpenForApplications(
  job: Pick<JobOpening, 'status' | 'applicationDeadline'>,
  org?: Pick<Organization, 'status'> | null,
  nowIso?: string
): boolean {
  if (job.status !== 'published') return false;
  if (org && org.status !== 'verified') return false;
  if (isJobExpired(job, nowIso)) return false;
  return true;
}

export function buildPublicJobProjection(
  job: JobOpening,
  org?: Organization | null,
  nowIso?: string
): PublicJobProjection {
  const expired = isJobExpired(job, nowIso);
  const organizationVerified = org?.status === 'verified';
  const isOpen = job.status === 'published' && organizationVerified && !expired;

  return {
    ...job,
    organizationVerified,
    organizationCity: org?.city,
    organizationWebsite: org?.website,
    organizationIndustry: org?.industry || 'Technology & Enterprise Systems',
    organizationDescription:
      org?.description ||
      `${job.organizationName} is a participating employer on the OFRION recruitment network.`,
    isExpired: expired,
    isOpenForApplications: isOpen,
  };
}

export interface JobDiscoveryFilters {
  query?: string;
  workplaceType?: 'ALL' | 'Remote' | 'Hybrid' | 'On-site';
  country?: string;
  state?: string;
  city?: string;
  experienceBand?: 'ALL' | 'fresher' | 'internship' | '0-1' | '1-3' | '3-5' | '5+';
  employmentType?: 'ALL' | 'Full-time' | 'Part-time' | 'Internship' | 'Contract';
  salaryMinLpa?: number;
  salaryMaxLpa?: number;
  includeUndisclosedSalary?: boolean;
  skills?: string[];
  education?: string;
  verifiedOnly?: boolean;
  fresherFriendly?: boolean;
  recentlyPostedDays?: number;
  deadlineWithinDays?: number;
  includeClosed?: boolean;
}

export type JobSortMode = 'relevant' | 'recent' | 'deadline' | 'salary';

export function filterAndSortJobs(
  jobs: PublicJobProjection[],
  filters: JobDiscoveryFilters,
  sort: JobSortMode = 'relevant',
  candidateSkills: string[] = [],
  nowIso?: string
): PublicJobProjection[] {
  const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
  const q = (filters.query || '').trim().toLowerCase();
  const normalizedCandidateSkills = new Set(candidateSkills.map((s) => s.trim().toLowerCase()));

  const filtered = jobs.filter((job) => {
    if (!filters.includeClosed && (job.status !== 'published' || job.isExpired)) {
      return false;
    }
    if (filters.verifiedOnly && !job.organizationVerified) return false;
    if (filters.fresherFriendly && job.experienceMinYears > 1) return false;

    if (filters.workplaceType && filters.workplaceType !== 'ALL') {
      const mode =
        job.workplaceType ||
        (job.location.toLowerCase().includes('remote')
          ? 'Remote'
          : job.location.toLowerCase().includes('hybrid')
          ? 'Hybrid'
          : 'On-site');
      if (mode !== filters.workplaceType) return false;
    }

    if (filters.country?.trim()) {
      const c = filters.country.trim().toLowerCase();
      if (!(job.country || 'India').toLowerCase().includes(c)) return false;
    }
    if (filters.state?.trim()) {
      const st = filters.state.trim().toLowerCase();
      if (!(job.state || job.location).toLowerCase().includes(st)) return false;
    }
    if (filters.city?.trim()) {
      const ct = filters.city.trim().toLowerCase();
      if (!(job.city || job.location).toLowerCase().includes(ct)) return false;
    }

    if (filters.employmentType && filters.employmentType !== 'ALL') {
      if (job.employmentType !== filters.employmentType) return false;
    }

    if (filters.experienceBand && filters.experienceBand !== 'ALL') {
      const min = job.experienceMinYears;
      switch (filters.experienceBand) {
        case 'fresher':
          if (min > 0) return false;
          break;
        case 'internship':
          if (job.employmentType !== 'Internship') return false;
          break;
        case '0-1':
          if (min > 1) return false;
          break;
        case '1-3':
          if (min < 1 || min > 3) return false;
          break;
        case '3-5':
          if (min < 3 || min > 5) return false;
          break;
        case '5+':
          if (min < 5) return false;
          break;
      }
    }

    if (filters.salaryMinLpa !== undefined && filters.salaryMinLpa > 0) {
      if (job.salaryDisclosureStatus === 'undisclosed' || !job.salaryMax) {
        if (!filters.includeUndisclosedSalary) return false;
      } else if (job.salaryMax < filters.salaryMinLpa * 100000) {
        return false;
      }
    }

    if (filters.salaryMaxLpa !== undefined && filters.salaryMaxLpa > 0) {
      if (job.salaryDisclosureStatus === 'undisclosed' || !job.salaryMin) {
        if (!filters.includeUndisclosedSalary) return false;
      } else if (job.salaryMin > filters.salaryMaxLpa * 100000) {
        return false;
      }
    }

    if (filters.skills && filters.skills.length > 0) {
      const jobSkillsLower = [...job.requiredSkills, ...job.preferredSkills].map((s) =>
        s.toLowerCase()
      );
      const hasAny = filters.skills.some((req) =>
        jobSkillsLower.some((js) => js.includes(req.toLowerCase()))
      );
      if (!hasAny) return false;
    }

    if (filters.education?.trim()) {
      const ed = filters.education.trim().toLowerCase();
      if (!(job.educationRequirements || '').toLowerCase().includes(ed)) return false;
    }

    if (filters.recentlyPostedDays && filters.recentlyPostedDays > 0) {
      const postedMs = Date.parse(job.publishedAt || job.createdAt);
      if (!Number.isNaN(postedMs)) {
        const diffDays = (nowMs - postedMs) / (1000 * 60 * 60 * 24);
        if (diffDays > filters.recentlyPostedDays) return false;
      }
    }

    if (filters.deadlineWithinDays && filters.deadlineWithinDays > 0 && job.applicationDeadline) {
      const dlMs = Date.parse(job.applicationDeadline);
      if (!Number.isNaN(dlMs)) {
        const diffDays = (dlMs - nowMs) / (1000 * 60 * 60 * 24);
        if (diffDays < 0 || diffDays > filters.deadlineWithinDays) return false;
      }
    }

    if (q) {
      const haystack = [
        job.title,
        job.organizationName,
        job.department,
        job.location,
        job.city || '',
        job.state || '',
        job.workplaceType || '',
        ...job.requiredSkills,
        ...job.preferredSkills,
      ]
        .join(' ')
        .toLowerCase();
      const tokens = q.split(/\s+/).filter(Boolean);
      const allMatched = tokens.every((t) => haystack.includes(t));
      if (!allMatched) return false;
    }

    return true;
  });

  const scoreRelevance = (job: PublicJobProjection): number => {
    let score = job.organizationVerified ? 20 : 0;
    if (job.isOpenForApplications) score += 15;
    for (const skill of job.requiredSkills) {
      if (normalizedCandidateSkills.has(skill.toLowerCase())) score += 10;
    }
    for (const skill of job.preferredSkills) {
      if (normalizedCandidateSkills.has(skill.toLowerCase())) score += 4;
    }
    if (q) {
      if (job.title.toLowerCase().includes(q)) score += 25;
      if (job.organizationName.toLowerCase().includes(q)) score += 15;
    }
    return score;
  };

  return [...filtered].sort((a, b) => {
    switch (sort) {
      case 'recent':
        return Date.parse(b.publishedAt || b.createdAt) - Date.parse(a.publishedAt || a.createdAt);
      case 'deadline': {
        const aDl = a.applicationDeadline ? Date.parse(a.applicationDeadline) : Number.MAX_SAFE_INTEGER;
        const bDl = b.applicationDeadline ? Date.parse(b.applicationDeadline) : Number.MAX_SAFE_INTEGER;
        return aDl - bDl;
      }
      case 'salary': {
        const aSal = a.salaryDisclosureStatus === 'undisclosed' ? -1 : a.salaryMax || a.salaryMin || 0;
        const bSal = b.salaryDisclosureStatus === 'undisclosed' ? -1 : b.salaryMax || b.salaryMin || 0;
        return bSal - aSal;
      }
      case 'relevant':
      default:
        return scoreRelevance(b) - scoreRelevance(a);
    }
  });
}

export function buildCanonicalResumeText(data: ResumeData): string {
  return [
    `Name: ${data.fullName}`,
    `Email: ${data.email}`,
    `Phone: ${data.phone}`,
    `Location: ${data.location}`,
    `Headline: ${data.headline}`,
    `Summary: ${data.summary}`,
    `Skills: ${data.skills.join(', ')}`,
    ...data.experience.map(
      (e) => `Experience: ${e.role} @ ${e.company} (${e.duration}) — ${e.bullets.join(' | ')}`
    ),
    ...data.internships.map(
      (e) => `Internship: ${e.role} @ ${e.company} (${e.duration}) — ${e.bullets.join(' | ')}`
    ),
    ...data.education.map((ed) => `Education: ${ed.degree} — ${ed.institution} (${ed.year})`),
    ...data.projects.map((p) => `Project: ${p.name} [${p.techStack}] — ${p.summary}`),
    data.certifications.length ? `Certifications: ${data.certifications.join(', ')}` : '',
    data.achievements.length ? `Achievements: ${data.achievements.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export interface ApplicationValidationResult {
  ok: boolean;
  statusCode?: number;
  error?: string;
  idempotentReplay?: JobApplication;
}

export function validateApplicationSubmission(params: {
  candidateId: string;
  job?: JobOpening | null;
  org?: Organization | null;
  resume?: ResumeVersion | null;
  uploadedDocument?: { fileName: string; mimeType: string; contentBase64: string } | null;
  existingApplications: JobApplication[];
  idempotencyReference?: string;
  screeningAnswers?: ScreeningAnswer[];
  consentApproved?: boolean;
  candidateName?: string;
  candidateEmail?: string;
  nowIso?: string;
}): ApplicationValidationResult {
  const {
    candidateId,
    job,
    org,
    resume,
    uploadedDocument,
    existingApplications,
    idempotencyReference,
    screeningAnswers = [],
    consentApproved,
    candidateName,
    candidateEmail,
    nowIso,
  } = params;

  if (idempotencyReference?.trim()) {
    const existingIdempotent = existingApplications.find(
      (a) =>
        a.candidateId === candidateId &&
        a.idempotencyReference === idempotencyReference.trim()
    );
    if (existingIdempotent) {
      return { ok: true, idempotentReplay: existingIdempotent };
    }
  }

  if (!job) {
    return { ok: false, statusCode: 404, error: 'Job opening not found.' };
  }
  if (job.status !== 'published') {
    return {
      ok: false,
      statusCode: 409,
      error: `This vacancy is currently "${job.status}" and is not accepting applications.`,
    };
  }
  if (org && org.status !== 'verified') {
    return {
      ok: false,
      statusCode: 403,
      error: 'Employer organization is suspended or not active for hiring.',
    };
  }
  if (isJobExpired(job, nowIso)) {
    return {
      ok: false,
      statusCode: 409,
      error: 'Application deadline for this vacancy has expired.',
    };
  }

  if (!candidateName?.trim() || !candidateEmail?.includes('@')) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Candidate profile name and valid email are required before submitting.',
    };
  }

  if (!consentApproved) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Explicit candidate consent for sharing application materials is required.',
    };
  }

  if (!resume && !uploadedDocument) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please select a Career Studio resume or upload a supported PDF/TXT document.',
    };
  }

  if (resume && resume.candidateId !== candidateId) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Selected resume belongs to another candidate account.',
    };
  }

  if (uploadedDocument) {
    const allowedMime = new Set(['application/pdf', 'text/plain']);
    if (!allowedMime.has(uploadedDocument.mimeType)) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Unsupported resume attachment format. Only PDF or TXT files are accepted.',
      };
    }
    const rawBytes = Buffer.from(uploadedDocument.contentBase64, 'base64');
    if (rawBytes.length === 0 || rawBytes.length > 5 * 1024 * 1024) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Uploaded document must be non-empty and under 5 MB.',
      };
    }
    if (
      uploadedDocument.mimeType === 'application/pdf' &&
      !rawBytes.subarray(0, 5).toString('ascii').startsWith('%PDF-')
    ) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Uploaded file failed PDF header validation.',
      };
    }
  }

  const sameJobApps = existingApplications.filter(
    (a) => a.candidateId === candidateId && a.jobId === job.id
  );
  const activeExisting = sameJobApps.find((a) => getNormalizedStatus(a) !== 'withdrawn');
  if (activeExisting) {
    return {
      ok: false,
      statusCode: 409,
      error: 'You already have an active application for this role.',
    };
  }

  const withdrawnExisting = sameJobApps.find((a) => getNormalizedStatus(a) === 'withdrawn');
  if (withdrawnExisting && job.allowReapplyAfterWithdraw === false) {
    return {
      ok: false,
      statusCode: 409,
      error: 'Employer policy does not allow reapplying after withdrawing from this vacancy.',
    };
  }

  const requiredQuestions = (job.screeningQuestions || []).filter((q) => q.required);
  for (const q of requiredQuestions) {
    const ans = screeningAnswers.find((a) => a.questionId === q.id);
    if (!ans || !ans.answer.trim()) {
      return {
        ok: false,
        statusCode: 400,
        error: `Please answer the required screening question: "${q.prompt}"`,
      };
    }
  }

  return { ok: true };
}

export function sanitizeApplicationForCandidate(app: JobApplication): JobApplication {
  const { recruiterNotes: _omitted, ...safe } = app;
  return {
    ...safe,
    applicationStatus: getNormalizedStatus(app),
  };
}

const HR_ALLOWED_TARGET_STATUSES: ApplicationStatus[] = [
  'under_review',
  'shortlisted',
  'assessment_pending',
  'interview_scheduled',
  'selected',
  'not_selected',
];

export function canTransitionApplicationStatus(
  from: ApplicationStatus,
  to: ApplicationStatus,
  actorRole: PortalRole
): { allowed: boolean; reason?: string } {
  if (actorRole === 'candidate') {
    if (to !== 'withdrawn') {
      return { allowed: false, reason: 'Candidates cannot set recruiter-controlled statuses.' };
    }
    if (from === 'withdrawn' || from === 'selected' || from === 'not_selected') {
      return {
        allowed: false,
        reason: `Application in "${APPLICATION_STATUS_LABELS[from]}" state cannot be withdrawn.`,
      };
    }
    return { allowed: true };
  }

  if (actorRole === 'hr' || actorRole === 'company_admin') {
    if (from === 'withdrawn') {
      return {
        allowed: false,
        reason: 'Withdrawn applications cannot be moved forward by HR.',
      };
    }
    if (!HR_ALLOWED_TARGET_STATUSES.includes(to)) {
      return {
        allowed: false,
        reason: `Target status "${to}" is not permitted for HR pipeline updates.`,
      };
    }
    return { allowed: true };
  }

  return { allowed: false, reason: 'Insufficient role permissions for status transitions.' };
}

export function canTransitionInterviewStatus(
  from: InterviewStatus,
  to: InterviewStatus,
  actorRole: PortalRole
): { allowed: boolean; reason?: string } {
  if (from === 'cancelled' || from === 'completed') {
    return { allowed: false, reason: `Interview is already ${from} and cannot be modified.` };
  }
  if (actorRole === 'candidate') {
    if (!['confirmed', 'cancelled', 'reschedule_requested'].includes(to)) {
      return {
        allowed: false,
        reason: 'Candidates can only accept, decline, or request rescheduling.',
      };
    }
    return { allowed: true };
  }
  if (actorRole === 'hr' || actorRole === 'company_admin') {
    if (!['invited', 'awaiting_response', 'cancelled', 'completed', 'no_show'].includes(to)) {
      return { allowed: false, reason: 'Invalid HR interview status transition.' };
    }
    return { allowed: true };
  }
  return { allowed: false, reason: 'Insufficient role permissions.' };
}

export function formatUtcInTimeZone(
  utcIso: string,
  timeZone = 'Asia/Kolkata'
): { dateLabel: string; timeLabel: string; fullLabel: string; tzLabel: string } {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) {
    return {
      dateLabel: utcIso,
      timeLabel: '',
      fullLabel: utcIso,
      tzLabel: timeZone,
    };
  }

  const safeTz = (() => {
    try {
      Intl.DateTimeFormat('en-US', { timeZone }).format(date);
      return timeZone;
    } catch {
      return 'Asia/Kolkata';
    }
  })();

  const dateLabel = new Intl.DateTimeFormat('en-IN', {
    timeZone: safeTz,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(date);

  const timeLabel = new Intl.DateTimeFormat('en-IN', {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(date);

  return {
    dateLabel,
    timeLabel,
    fullLabel: `${dateLabel} · ${timeLabel}`,
    tzLabel: safeTz,
  };
}

export function computeCandidateApplicationMetrics(applications: JobApplication[]) {
  const normalized = applications.map(getNormalizedStatus);
  return {
    total: applications.length,
    underReview: normalized.filter((s) => s === 'applied' || s === 'under_review').length,
    shortlisted: normalized.filter((s) => s === 'shortlisted' || s === 'assessment_pending').length,
    interviewsScheduled: normalized.filter((s) => s === 'interview_scheduled').length,
    selected: normalized.filter((s) => s === 'selected').length,
    notSelected: normalized.filter((s) => s === 'not_selected').length,
    withdrawn: normalized.filter((s) => s === 'withdrawn').length,
  };
}

export function sanitizeExternalUrl(rawUrl: string): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: true, value: '' };
  }
  const withScheme =
    /^https?:\/\//i.test(trimmed) || trimmed.includes(':')
      ? trimmed
      : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        value: '',
        error: 'Only http:// or https:// web links are permitted.',
      };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return {
      valid: false,
      value: '',
      error: 'Please enter a valid web URL (for example https://github.com/username).',
    };
  }
}

export function computeCandidateProfileCompleteness(profile: Partial<CandidateProfile>): {
  score: number;
  missingHighlights: string[];
} {
  const checks: { label: string; ok: boolean; weight: number }[] = [
    { label: 'Headline & Bio', ok: Boolean(profile.headline?.trim() && (profile.bio?.trim().length || 0) >= 20), weight: 15 },
    { label: 'Phone & Location', ok: Boolean(profile.phone?.trim() && profile.location?.trim()), weight: 15 },
    { label: 'Experience & Notice Period', ok: Boolean(typeof profile.totalExperienceYears === 'number' && profile.noticePeriod?.trim()), weight: 15 },
    { label: 'Expected Compensation & Work Auth', ok: Boolean(profile.expectedCtcLabel?.trim() && profile.workAuthorization?.trim()), weight: 15 },
    { label: 'Core Skills (3+)', ok: (profile.skills?.length || 0) >= 3, weight: 15 },
    { label: 'Education Details', ok: Boolean(profile.highestDegree?.trim() && profile.educationSummary?.trim()), weight: 15 },
    { label: 'Portfolio / LinkedIn / GitHub Link', ok: Boolean(profile.portfolioUrl?.trim() || profile.linkedinUrl?.trim() || profile.githubUrl?.trim()), weight: 10 },
  ];

  const score = Math.min(
    100,
    checks.reduce((acc, c) => acc + (c.ok ? c.weight : 0), 0)
  );
  const missingHighlights = checks.filter((c) => !c.ok).map((c) => c.label);
  return { score, missingHighlights };
}
