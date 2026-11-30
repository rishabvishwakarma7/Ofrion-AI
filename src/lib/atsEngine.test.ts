import test from 'node:test';
import assert from 'node:assert/strict';
import { runDeterministicAtsAnalysis } from './atsEngine';
import type { ResumeData } from '../types/offertrust';

const sampleResume: ResumeData = {
  fullName: 'Aarav Mehta',
  email: 'aarav.mehta@example.in',
  phone: '+91 98765 43210',
  location: 'Bengaluru, India',
  headline: 'Senior Frontend Engineer · React & TypeScript',
  summary:
    'Frontend engineer with 4 years building high-throughput fintech dashboards and accessible design systems.',
  skills: ['React', 'TypeScript', 'Node.js', 'Tailwind', 'Playwright', 'REST'],
  experience: [
    {
      id: 'exp-1',
      company: 'PayPulse Systems',
      role: 'Frontend Engineer',
      duration: '2023 – Present',
      location: 'Bengaluru',
      bullets: [
        'Reduced checkout bundle latency by 38% across 1.2M monthly active users using React and TypeScript.',
        'Built reusable accessible form validation flows with Playwright test coverage.',
      ],
    },
  ],
  internships: [],
  education: [
    {
      id: 'edu-1',
      institution: 'NIT Surathkal',
      degree: 'B.Tech Computer Science',
      year: '2022',
      score: '8.9 CGPA',
    },
  ],
  projects: [
    {
      id: 'proj-1',
      name: 'FinLedger UI',
      techStack: 'React, TypeScript, Node.js',
      summary: 'Real-time reconciliation dashboard for Indian SMBs.',
    },
  ],
  certifications: ['AWS Cloud Practitioner'],
  achievements: ['Smart India Hackathon Finalist'],
};

test('ATS analyzer produces high score and matched keywords when skills align', () => {
  const report = runDeterministicAtsAnalysis({
    resume: sampleResume,
    resumeVersionId: 'rv-1',
    resumeLabel: 'Frontend Core v1',
    candidateId: 'cand-1',
    targetJobTitle: 'Senior Frontend Engineer',
    jobDescription:
      'Seeking a Senior Frontend Engineer proficient in React, TypeScript, Tailwind, and REST APIs. Experience with Playwright and Node.js is preferred.',
    requiredSkillsOverride: ['React', 'TypeScript', 'Tailwind', 'REST'],
    preferredSkillsOverride: ['Playwright', 'Node.js'],
  });

  assert.ok(report.compatibilityScore >= 85, `Expected >= 85, got ${report.compatibilityScore}`);
  assert.equal(report.missingRequiredSkills.length, 0);
  assert.ok(report.matchedKeywords.includes('React'));
  assert.ok(report.evidenceSnippets.length >= 1);
});

test('ATS analyzer flags missing required skills transparently', () => {
  const report = runDeterministicAtsAnalysis({
    resume: sampleResume,
    resumeVersionId: 'rv-1',
    resumeLabel: 'Frontend Core v1',
    candidateId: 'cand-1',
    targetJobTitle: 'Rust Systems Engineer',
    jobDescription: 'Required: Rust, Kubernetes, PostgreSQL.',
    requiredSkillsOverride: ['Rust', 'Kubernetes', 'PostgreSQL'],
    preferredSkillsOverride: ['Docker'],
  });

  assert.equal(report.missingRequiredSkills.length, 3);
  assert.ok(report.compatibilityScore < 55);
  assert.ok(report.recommendations.some((r) => r.priority === 'High'));
});

test('ATS analyzer handles empty resume sections safely without NaN and clamps scores to 0..100', () => {
  const emptyResume: ResumeData = {
    fullName: 'New Graduate',
    email: 'grad@example.in',
    phone: '',
    location: '',
    headline: '',
    summary: '',
    skills: [],
    experience: [],
    internships: [],
    education: [],
    projects: [],
    certifications: [],
    achievements: [],
  };

  const report = runDeterministicAtsAnalysis({
    resume: emptyResume,
    resumeVersionId: 'rv-empty',
    resumeLabel: 'Blank Draft',
    candidateId: 'cand-empty',
    targetJobTitle: 'Software Engineer',
    jobDescription: 'Looking for someone with TypeScript, React, SQL, and Docker experience.',
  });

  assert.ok(Number.isFinite(report.compatibilityScore));
  assert.ok(report.compatibilityScore >= 0 && report.compatibilityScore <= 100);
  assert.ok(report.recommendations.length >= 1);
});

