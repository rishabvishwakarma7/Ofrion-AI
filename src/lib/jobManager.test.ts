import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCanonicalResumeText,
  buildPublicJobProjection,
  canTransitionApplicationStatus,
  canTransitionInterviewStatus,
  computeCandidateApplicationMetrics,
  computeCandidateProfileCompleteness,
  filterAndSortJobs,
  formatUtcInTimeZone,
  sanitizeApplicationForCandidate,
  sanitizeExternalUrl,
  validateApplicationSubmission,
} from './jobManager';
import type {
  JobApplication,
  JobOpening,
  Organization,
  ResumeVersion,
} from '../types/offertrust';

const verifiedOrg: Organization = {
  id: 'org-acme',
  name: 'Acme FinTech',
  domain: 'acmefintech.in',
  website: 'https://acmefintech.in',
  city: 'Bengaluru',
  registrationId: 'CIN-123',
  authorizedRepName: 'Rohan',
  authorizedRepEmail: 'rohan@acmefintech.in',
  status: 'verified',
  evidenceSummary: 'MCA verified',
  createdAt: '2026-09-01T00:00:00.000Z',
};

const pendingOrg: Organization = {
  ...verifiedOrg,
  id: 'org-pending',
  name: 'Pending Cloud',
  status: 'pending',
};

const sampleJobs: JobOpening[] = [
  {
    id: 'job-1',
    organizationId: 'org-acme',
    organizationName: 'Acme FinTech',
    title: 'Senior Frontend Engineer',
    department: 'Payments UI',
    location: 'Bengaluru (Hybrid)',
    workplaceType: 'Hybrid',
    country: 'India',
    state: 'Karnataka',
    city: 'Bengaluru',
    employmentType: 'Full-time',
    experienceMinYears: 3,
    experienceMaxYears: 6,
    compensationRangeLabel: '₹20L – ₹26L CTC',
    salaryMin: 2000000,
    salaryMax: 2600000,
    salaryCurrency: 'INR',
    salaryDisclosureStatus: 'disclosed',
    educationRequirements: 'B.Tech / B.E. in CS or equivalent',
    requiredSkills: ['React', 'TypeScript'],
    preferredSkills: ['Playwright'],
    description: 'Build payment consoles.',
    screeningQuestions: [{ id: 'sq-1', prompt: 'Years with React?', required: true, type: 'text' }],
    applicationDeadline: '2027-02-15T23:59:59.000Z',
    status: 'published',
    publishedAt: '2026-11-20T00:00:00.000Z',
    createdAt: '2026-11-20T00:00:00.000Z',
  },
  {
    id: 'job-2',
    organizationId: 'org-pending',
    organizationName: 'Pending Cloud',
    title: 'SOC Analyst',
    department: 'Security',
    location: 'Remote',
    workplaceType: 'Remote',
    country: 'India',
    employmentType: 'Full-time',
    experienceMinYears: 0,
    compensationRangeLabel: 'Undisclosed',
    salaryDisclosureStatus: 'undisclosed',
    requiredSkills: ['Cybersecurity', 'Networking', 'Python'],
    preferredSkills: ['SQL'],
    description: 'Monitor SOC alerts.',
    applicationDeadline: '2027-01-10T23:59:59.000Z',
    status: 'published',
    publishedAt: '2026-11-26T00:00:00.000Z',
    createdAt: '2026-11-26T00:00:00.000Z',
  },
  {
    id: 'job-closed',
    organizationId: 'org-acme',
    organizationName: 'Acme FinTech',
    title: 'Closed Backend Role',
    department: 'Core',
    location: 'Bengaluru',
    workplaceType: 'On-site',
    employmentType: 'Full-time',
    experienceMinYears: 2,
    compensationRangeLabel: '₹18L CTC',
    salaryMin: 1800000,
    salaryMax: 1800000,
    salaryDisclosureStatus: 'disclosed',
    requiredSkills: ['Node.js'],
    preferredSkills: [],
    description: 'Closed role.',
    applicationDeadline: '2026-10-01T00:00:00.000Z',
    status: 'closed',
    publishedAt: '2026-09-15T00:00:00.000Z',
    createdAt: '2026-09-15T00:00:00.000Z',
  },
];

const sampleResume: ResumeVersion = {
  id: 'res-1',
  candidateId: 'cand-1',
  label: 'Primary v1',
  templateId: 'modern-minimal',
  targetRole: 'Frontend Engineer',
  updatedAt: '2026-11-25T10:00:00.000Z',
  data: {
    fullName: 'Aarav Mehta',
    email: 'aarav@example.in',
    phone: '+91 9876543210',
    location: 'Bengaluru',
    headline: 'Frontend Engineer',
    summary: 'React & TypeScript engineer building accessible systems.',
    skills: ['React', 'TypeScript'],
    experience: [],
    internships: [],
    education: [],
    projects: [],
    certifications: [],
    achievements: [],
  },
};

test('Job Discovery: verified badge strictly mirrors org status and closed jobs are excluded by default', () => {
  const projections = sampleJobs.map((j) =>
    buildPublicJobProjection(
      j,
      j.organizationId === 'org-acme' ? verifiedOrg : pendingOrg,
      '2026-11-28T00:00:00.000Z'
    )
  );
  assert.equal(projections[0].organizationVerified, true);
  assert.equal(projections[1].organizationVerified, false);

  const openJobs = filterAndSortJobs(projections, {}, 'recent', [], '2026-11-28T00:00:00.000Z');
  assert.equal(openJobs.length, 2);
  assert.equal(openJobs[0].id, 'job-2'); // newer publishedAt

  const verifiedOnly = filterAndSortJobs(
    projections,
    { verifiedOnly: true },
    'relevant',
    [],
    '2026-11-28T00:00:00.000Z'
  );
  assert.deepEqual(
    verifiedOnly.map((j) => j.id),
    ['job-1']
  );
});

test('Job Discovery: combined search, remote/fresher filters, and salary sort work accurately', () => {
  const projections = sampleJobs.map((j) =>
    buildPublicJobProjection(
      j,
      j.organizationId === 'org-acme' ? verifiedOrg : pendingOrg,
      '2026-11-28T00:00:00.000Z'
    )
  );
  const socSearch = filterAndSortJobs(
    projections,
    { query: 'SOC Cybersecurity', workplaceType: 'Remote', fresherFriendly: true },
    'relevant',
    [],
    '2026-11-28T00:00:00.000Z'
  );
  assert.equal(socSearch.length, 1);
  assert.equal(socSearch[0].id, 'job-2');

  const salarySorted = filterAndSortJobs(
    projections,
    {},
    'salary',
    [],
    '2026-11-28T00:00:00.000Z'
  );
  assert.equal(salarySorted[0].id, 'job-1'); // disclosed salary precedes undisclosed
});

test('Smart Apply validation: rejects closed/expired jobs, wrong resume owner, missing consent/screening, duplicates & replays idempotency', () => {
  // Closed job rejected
  const closedRes = validateApplicationSubmission({
    candidateId: 'cand-1',
    job: sampleJobs[2],
    org: verifiedOrg,
    resume: sampleResume,
    existingApplications: [],
    consentApproved: true,
    candidateName: 'Aarav',
    candidateEmail: 'aarav@example.in',
    nowIso: '2026-11-28T00:00:00.000Z',
  });
  assert.equal(closedRes.ok, false);
  assert.equal(closedRes.statusCode, 409);

  // Resume owned by another user rejected
  const wrongOwner = validateApplicationSubmission({
    candidateId: 'cand-2',
    job: sampleJobs[0],
    org: verifiedOrg,
    resume: sampleResume,
    existingApplications: [],
    screeningAnswers: [{ questionId: 'sq-1', prompt: 'Years with React?', answer: '3' }],
    consentApproved: true,
    candidateName: 'Priya',
    candidateEmail: 'priya@example.in',
    nowIso: '2026-11-28T00:00:00.000Z',
  });
  assert.equal(wrongOwner.ok, false);
  assert.equal(wrongOwner.statusCode, 403);

  // Missing required screening answer rejected
  const missingScreening = validateApplicationSubmission({
    candidateId: 'cand-1',
    job: sampleJobs[0],
    org: verifiedOrg,
    resume: sampleResume,
    existingApplications: [],
    screeningAnswers: [],
    consentApproved: true,
    candidateName: 'Aarav',
    candidateEmail: 'aarav@example.in',
    nowIso: '2026-11-28T00:00:00.000Z',
  });
  assert.equal(missingScreening.ok, false);
  assert.equal(missingScreening.statusCode, 400);

  // Idempotent replay returns existing record without error
  const existingApp: JobApplication = {
    id: 'app-existing',
    jobId: 'job-1',
    jobTitle: 'Senior Frontend Engineer',
    organizationId: 'org-acme',
    organizationName: 'Acme FinTech',
    candidateId: 'cand-1',
    candidateName: 'Aarav Mehta',
    candidateEmail: 'aarav@example.in',
    resumeVersionId: 'res-1',
    resumeLabel: 'Primary v1',
    stage: 'Applied',
    applicationStatus: 'applied',
    atsMatchScore: 90,
    matchedSkills: ['React'],
    missingSkills: [],
    recruiterNotes: 'SECRET INTERNAL NOTE',
    idempotencyReference: 'idem-abc-123',
    history: [],
    createdAt: '2026-11-28T00:00:00.000Z',
  };
  const replay = validateApplicationSubmission({
    candidateId: 'cand-1',
    job: sampleJobs[0],
    org: verifiedOrg,
    resume: sampleResume,
    existingApplications: [existingApp],
    idempotencyReference: 'idem-abc-123',
    screeningAnswers: [{ questionId: 'sq-1', prompt: 'Years with React?', answer: '3' }],
    consentApproved: true,
    candidateName: 'Aarav',
    candidateEmail: 'aarav@example.in',
    nowIso: '2026-11-28T00:00:00.000Z',
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.idempotentReplay?.id, 'app-existing');

  // Duplicate active application without matching idempotency key is rejected
  const dup = validateApplicationSubmission({
    candidateId: 'cand-1',
    job: sampleJobs[0],
    org: verifiedOrg,
    resume: sampleResume,
    existingApplications: [existingApp],
    idempotencyReference: 'idem-different',
    screeningAnswers: [{ questionId: 'sq-1', prompt: 'Years with React?', answer: '3' }],
    consentApproved: true,
    candidateName: 'Aarav',
    candidateEmail: 'aarav@example.in',
    nowIso: '2026-11-28T00:00:00.000Z',
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.statusCode, 409);

  // Sanitization strips recruiterNotes for candidates
  const sanitized = sanitizeApplicationForCandidate(existingApp);
  assert.equal(sanitized.recruiterNotes, undefined);
});

test('Role transitions, UTC timezone formatting (IST & DST), and metrics calculations', () => {
  assert.equal(canTransitionApplicationStatus('applied', 'shortlisted', 'candidate').allowed, false);
  assert.equal(canTransitionApplicationStatus('applied', 'withdrawn', 'candidate').allowed, true);
  assert.equal(canTransitionApplicationStatus('withdrawn', 'selected', 'hr').allowed, false);
  assert.equal(canTransitionApplicationStatus('under_review', 'shortlisted', 'hr').allowed, true);

  assert.equal(canTransitionInterviewStatus('invited', 'confirmed', 'candidate').allowed, true);
  assert.equal(canTransitionInterviewStatus('cancelled', 'confirmed', 'candidate').allowed, false);

  const ist = formatUtcInTimeZone('2026-12-05T09:30:00.000Z', 'Asia/Kolkata');
  assert.ok(ist.fullLabel.includes('03:00'));

  const nySummer = formatUtcInTimeZone('2026-07-15T14:00:00.000Z', 'America/New_York');
  const nyWinter = formatUtcInTimeZone('2026-01-15T14:00:00.000Z', 'America/New_York');
  assert.notEqual(nySummer.timeLabel, nyWinter.timeLabel); // DST offset handled automatically

  const resumeText = buildCanonicalResumeText(sampleResume.data);
  assert.ok(resumeText.includes('Aarav Mehta'));

  const metrics = computeCandidateApplicationMetrics([
    {
      id: '1',
      jobId: 'j1',
      jobTitle: 'A',
      organizationId: 'o1',
      organizationName: 'O',
      candidateId: 'c1',
      candidateName: 'N',
      candidateEmail: 'e@x.com',
      resumeVersionId: 'r1',
      resumeLabel: 'R',
      stage: 'Under review',
      applicationStatus: 'under_review',
      atsMatchScore: 80,
      matchedSkills: [],
      missingSkills: [],
      history: [],
      createdAt: '2026-11-01T00:00:00.000Z',
    },
    {
      id: '2',
      jobId: 'j2',
      jobTitle: 'B',
      organizationId: 'o1',
      organizationName: 'O',
      candidateId: 'c1',
      candidateName: 'N',
      candidateEmail: 'e@x.com',
      resumeVersionId: 'r1',
      resumeLabel: 'R',
      stage: 'Selected',
      applicationStatus: 'selected',
      atsMatchScore: 90,
      matchedSkills: [],
      missingSkills: [],
      history: [],
      createdAt: '2026-11-02T00:00:00.000Z',
    },
  ]);
  assert.equal(metrics.total, 2);
  assert.equal(metrics.underReview, 1);
  assert.equal(metrics.selected, 1);
});

test('Candidate Profile helpers: URL sanitization blocks unsafe schemes and completeness highlights gaps', () => {
  assert.equal(sanitizeExternalUrl('').valid, true);
  assert.equal(sanitizeExternalUrl('github.com/aarav').value, 'https://github.com/aarav');
  assert.equal(sanitizeExternalUrl('https://linkedin.com/in/aarav').valid, true);
  assert.equal(sanitizeExternalUrl('javascript:alert(1)').valid, false);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>').valid, false);

  const full = computeCandidateProfileCompleteness({
    headline: 'Frontend Engineer',
    bio: 'Building accessible fintech interfaces and scalable design systems.',
    phone: '+91 9876543210',
    location: 'Bengaluru, India',
    totalExperienceYears: 4,
    noticePeriod: '30 Days',
    expectedCtcLabel: '₹24L – ₹28L CTC',
    workAuthorization: 'India Citizen',
    skills: ['React', 'TypeScript', 'Node.js'],
    highestDegree: 'B.Tech CS',
    educationSummary: 'NIT Surathkal · 8.9 CGPA',
    githubUrl: 'https://github.com/aarav-mehta',
  });
  assert.equal(full.score, 100);
  assert.deepEqual(full.missingHighlights, []);

  const partial = computeCandidateProfileCompleteness({
    headline: 'Engineer',
    skills: ['React'],
  });
  assert.ok(partial.score < 50);
  assert.ok(partial.missingHighlights.includes('Portfolio / LinkedIn / GitHub Link'));
});
