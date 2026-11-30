import { describe, it, expect } from 'vitest';
import {
  buildCanonicalResumeText,
  buildPublicJobProjection,
  canTransitionApplicationStatus,
  canTransitionInterviewStatus,
  computeCandidateApplicationMetrics,
  computeCandidateProfileCompleteness,
  filterAndSortJobs,
  formatUtcInTimeZone,
  getNormalizedStatus,
  isJobExpired,
  isJobOpenForApplications,
  sanitizeApplicationForCandidate,
  sanitizeExternalUrl,
  toApplicationStage,
  toApplicationStatus,
  validateApplicationSubmission,
} from './jobManager';
import type { JobApplication, JobOpening, Organization, ResumeVersion } from '../types/offertrust';

const orgVerified: Organization = {
  id: 'org-acme',
  name: 'Acme FinTech',
  domain: 'acme.in',
  website: 'https://acme.in',
  city: 'Bengaluru',
  registrationId: 'CIN-1',
  authorizedRepName: 'Rohan',
  authorizedRepEmail: 'rohan@acme.in',
  status: 'verified',
  evidenceSummary: 'Verified',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const baseJob: JobOpening = {
  id: 'job-1',
  organizationId: 'org-acme',
  organizationName: 'Acme FinTech',
  title: 'Frontend Engineer',
  department: 'Engineering',
  location: 'Bengaluru · Hybrid',
  workplaceType: 'Hybrid',
  city: 'Bengaluru',
  state: 'Karnataka',
  country: 'India',
  employmentType: 'Full-time',
  experienceMinYears: 1,
  experienceMaxYears: 3,
  compensationRangeLabel: '₹18L – ₹26L',
  salaryMin: 1800000,
  salaryMax: 2600000,
  salaryDisclosureStatus: 'disclosed',
  educationRequirements: 'B.Tech CS',
  requiredSkills: ['React', 'TypeScript'],
  preferredSkills: ['Playwright'],
  description: 'Build trust dashboards.',
  status: 'published',
  publishedAt: '2026-11-20T00:00:00.000Z',
  applicationDeadline: '2099-12-31T23:59:59.000Z',
  screeningQuestions: [{ id: 'q1', prompt: 'Notice period?', required: true, type: 'text' }],
  createdAt: '2026-11-20T00:00:00.000Z',
};

const sampleResume: ResumeVersion = {
  id: 'rv-1',
  candidateId: 'user-aarav',
  label: 'Primary v1',
  templateId: 'classic-executive',
  targetRole: 'Frontend Engineer',
  updatedAt: '2026-11-20T00:00:00.000Z',
  data: {
    fullName: 'Aarav Mehta',
    email: 'aarav@example.in',
    phone: '+91 9876543210',
    location: 'Bengaluru',
    headline: 'Frontend Engineer',
    summary: 'Frontend developer building React applications.',
    skills: ['React', 'TypeScript', 'Playwright'],
    experience: [
      {
        id: 'e1',
        company: 'PayPulse',
        role: 'Engineer',
        duration: '2024',
        location: 'Bengaluru',
        bullets: ['Built design systems'],
      },
    ],
    internships: [],
    education: [{ id: 'ed1', institution: 'NIT', degree: 'B.Tech', year: '2022', score: '8.9' }],
    projects: [{ id: 'p1', name: 'Ledger', techStack: 'React', summary: 'Fast UI' }],
    certifications: ['AWS'],
    achievements: ['Finalist'],
  },
};

describe('jobManager', () => {
  it('maps statuses and stages bidirectionally', () => {
    expect(toApplicationStatus('Under Review')).toBe('under_review');
    expect(toApplicationStatus('Rejected')).toBe('not_selected');
    expect(toApplicationStatus('unknown-stage')).toBe('applied');
    expect(toApplicationStage('not_selected')).toBe('Rejected');
    expect(toApplicationStage('interview_scheduled')).toBe('Interview scheduled');
    expect(getNormalizedStatus({ stage: 'Shortlisted' })).toBe('shortlisted');
  });

  it('evaluates job expiry, open state, and public projections', () => {
    expect(isJobExpired({ applicationDeadline: '2020-01-01T00:00:00.000Z' })).toBe(true);
    expect(isJobExpired({ applicationDeadline: undefined })).toBe(false);
    expect(isJobOpenForApplications(baseJob, orgVerified)).toBe(true);
    expect(isJobOpenForApplications({ ...baseJob, status: 'closed' }, orgVerified)).toBe(false);
    expect(isJobOpenForApplications(baseJob, { status: 'suspended' })).toBe(false);

    const proj = buildPublicJobProjection(baseJob, orgVerified);
    expect(proj.organizationVerified).toBe(true);
    expect(proj.isOpenForApplications).toBe(true);
  });

  it('filters and sorts jobs across workplace, salary, skills, query, and sort modes', () => {
    const j1 = buildPublicJobProjection(baseJob, orgVerified);
    const j2 = buildPublicJobProjection(
      {
        ...baseJob,
        id: 'job-2',
        title: 'Backend Go Intern',
        workplaceType: 'Remote',
        location: 'Remote',
        employmentType: 'Internship',
        experienceMinYears: 0,
        salaryDisclosureStatus: 'undisclosed',
        salaryMin: undefined,
        salaryMax: undefined,
        requiredSkills: ['Go'],
        preferredSkills: [],
        publishedAt: '2026-11-28T00:00:00.000Z',
        applicationDeadline: '2027-01-01T00:00:00.000Z',
      },
      orgVerified
    );

    const all = filterAndSortJobs([j1, j2], { query: 'frontend react' }, 'relevant', ['React']);
    expect(all.map((j) => j.id)).toEqual(['job-1']);

    const remoteIntern = filterAndSortJobs(
      [j1, j2],
      {
        workplaceType: 'Remote',
        employmentType: 'Internship',
        experienceBand: 'internship',
        includeUndisclosedSalary: true,
        salaryMinLpa: 5,
      },
      'recent'
    );
    expect(remoteIntern.map((j) => j.id)).toEqual(['job-2']);

    expect(filterAndSortJobs([j1, j2], {}, 'deadline', [], '2026-11-29T00:00:00.000Z')[0].id).toBe(
      'job-2'
    );
    expect(filterAndSortJobs([j1, j2], {}, 'salary')[0].id).toBe('job-1');
  });

  it('validates application submissions across idempotency, closed jobs, consent, uploads, and duplicates', () => {
    const existingApp: JobApplication = {
      id: 'app-existing',
      jobId: baseJob.id,
      jobTitle: baseJob.title,
      organizationId: baseJob.organizationId,
      organizationName: baseJob.organizationName,
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      candidateEmail: 'aarav@example.in',
      resumeVersionId: 'rv-1',
      resumeLabel: 'Primary v1',
      stage: 'Applied',
      applicationStatus: 'applied',
      atsMatchScore: 88,
      matchedSkills: ['React'],
      missingSkills: [],
      history: [],
      submittedAt: '2026-11-21T00:00:00.000Z',
      createdAt: '2026-11-21T00:00:00.000Z',
      idempotencyReference: 'idem-1',
      recruiterNotes: 'Private HR calibration note',
    };

    const replay = validateApplicationSubmission({
      candidateId: 'user-aarav',
      existingApplications: [existingApp],
      idempotencyReference: 'idem-1',
    });
    expect(replay.ok).toBe(true);
    expect(replay.idempotentReplay?.id).toBe('app-existing');

    expect(
      validateApplicationSubmission({
        candidateId: 'user-aarav',
        job: null,
        existingApplications: [],
      }).statusCode
    ).toBe(404);

    expect(
      validateApplicationSubmission({
        candidateId: 'user-aarav',
        job: baseJob,
        org: orgVerified,
        resume: sampleResume,
        existingApplications: [],
        consentApproved: false,
        candidateName: 'Aarav',
        candidateEmail: 'aarav@example.in',
      }).statusCode
    ).toBe(400);

    expect(
      validateApplicationSubmission({
        candidateId: 'user-aarav',
        job: baseJob,
        org: orgVerified,
        uploadedDocument: {
          fileName: 'bad.pdf',
          mimeType: 'application/pdf',
          contentBase64: Buffer.from('not-pdf').toString('base64'),
        },
        existingApplications: [],
        consentApproved: true,
        candidateName: 'Aarav',
        candidateEmail: 'aarav@example.in',
      }).statusCode
    ).toBe(400);

    expect(
      validateApplicationSubmission({
        candidateId: 'user-aarav',
        job: baseJob,
        org: orgVerified,
        resume: sampleResume,
        existingApplications: [existingApp],
        consentApproved: true,
        candidateName: 'Aarav',
        candidateEmail: 'aarav@example.in',
      }).statusCode
    ).toBe(409);

    expect(
      validateApplicationSubmission({
        candidateId: 'user-aarav',
        job: baseJob,
        org: orgVerified,
        resume: sampleResume,
        existingApplications: [],
        consentApproved: true,
        candidateName: 'Aarav',
        candidateEmail: 'aarav@example.in',
        screeningAnswers: [{ questionId: 'q1', prompt: 'Notice period?', answer: '30 days' }],
      }).ok
    ).toBe(true);

    const safe = sanitizeApplicationForCandidate(existingApp);
    expect(safe.recruiterNotes).toBeUndefined();
    expect(buildCanonicalResumeText(sampleResume.data)).toContain('Aarav Mehta');
  });

  it('enforces state transitions, timezone formatting, URL sanitization, metrics, and completeness', () => {
    expect(canTransitionApplicationStatus('applied', 'withdrawn', 'candidate').allowed).toBe(true);
    expect(canTransitionApplicationStatus('selected', 'withdrawn', 'candidate').allowed).toBe(false);
    expect(canTransitionApplicationStatus('withdrawn', 'shortlisted', 'hr').allowed).toBe(false);
    expect(canTransitionApplicationStatus('applied', 'shortlisted', 'hr').allowed).toBe(true);
    expect(canTransitionApplicationStatus('applied', 'shortlisted', 'platform_admin').allowed).toBe(
      false
    );

    expect(canTransitionInterviewStatus('invited', 'confirmed', 'candidate').allowed).toBe(true);
    expect(canTransitionInterviewStatus('completed', 'cancelled', 'hr').allowed).toBe(false);
    expect(canTransitionInterviewStatus('confirmed', 'completed', 'hr').allowed).toBe(true);

    const tz = formatUtcInTimeZone('2026-12-01T10:00:00.000Z', 'UTC');
    expect(tz.tzLabel).toBe('UTC');
    expect(formatUtcInTimeZone('2026-12-01T10:00:00.000Z', 'Invalid/Zone').tzLabel).toBe(
      'Asia/Kolkata'
    );
    expect(formatUtcInTimeZone('not-a-date').dateLabel).toBe('not-a-date');

    expect(sanitizeExternalUrl('').valid).toBe(true);
    expect(sanitizeExternalUrl('github.com/ofrion')).toEqual({
      valid: true,
      value: 'https://github.com/ofrion',
    });
    expect(sanitizeExternalUrl('javascript:alert(1)').valid).toBe(false);

    const metrics = computeCandidateApplicationMetrics([
      { stage: 'Applied', applicationStatus: 'applied' } as JobApplication,
      { stage: 'Selected', applicationStatus: 'selected' } as JobApplication,
    ]);
    expect(metrics.total).toBe(2);
    expect(metrics.underReview).toBe(1);
    expect(metrics.selected).toBe(1);

    const complete = computeCandidateProfileCompleteness({
      headline: 'Staff Engineer',
      bio: 'Building secure distributed web applications for 6 years.',
      phone: '+91 9999999999',
      location: 'Bengaluru',
      totalExperienceYears: 6,
      noticePeriod: '30 days',
      expectedCtcLabel: '30 LPA',
      workAuthorization: 'India Citizen',
      skills: ['React', 'TypeScript', 'Node.js'],
      highestDegree: 'B.Tech',
      educationSummary: 'NIT Surathkal',
      githubUrl: 'https://github.com/aarav',
    });
    expect(complete.score).toBe(100);
    expect(complete.missingHighlights).toEqual([]);
  });
});
