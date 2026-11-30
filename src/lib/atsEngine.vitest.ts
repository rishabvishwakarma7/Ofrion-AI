import { describe, it, expect } from 'vitest';
import {
  buildResumeCorpus,
  extractKeywordsFromJd,
  runDeterministicAtsAnalysis,
} from './atsEngine';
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
  internships: [
    {
      id: 'int-1',
      company: 'FinStack',
      role: 'UI Intern',
      duration: '2022',
      location: 'Remote',
      bullets: ['Shipped REST dashboard widgets in 2x faster sprints.'],
    },
  ],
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

describe('atsEngine', () => {
  it('extracts known technical skills and falls back cleanly on non-tech JDs', () => {
    const tech = extractKeywordsFromJd(
      'Seeking React, TypeScript, Tailwind, PostgreSQL, and Docker skills.'
    );
    expect(tech.requiredSkills).toContain('react');
    expect(tech.requiredSkills.length + tech.preferredSkills.length).toBeGreaterThanOrEqual(4);

    const fallback = extractKeywordsFromJd(
      'Seeking experienced SupplyChain Logistics Coordinator managing Procurement Operations.'
    );
    expect(fallback.requiredSkills.length).toBeGreaterThan(0);
    expect(fallback.requiredSkills).toContain('SupplyChain');
  });

  it('builds lowercase resume corpus across sections', () => {
    const corpus = buildResumeCorpus(sampleResume);
    expect(corpus).toContain('paypulse systems');
    expect(corpus).toContain('finledger ui');
    expect(corpus).toContain('aws cloud practitioner');
  });

  it('produces high score and evidence snippets when candidate aligns strongly', () => {
    const report = runDeterministicAtsAnalysis({
      resume: sampleResume,
      resumeVersionId: 'rv-1',
      resumeLabel: 'Frontend Core v1',
      candidateId: 'cand-1',
      targetJobTitle: 'Senior Frontend Engineer',
      jobDescription:
        'Seeking a Senior Frontend Engineer proficient in React, TypeScript, Tailwind, and REST APIs. Playwright and Node.js preferred.',
      requiredSkillsOverride: ['React', 'TypeScript', 'Tailwind', 'REST'],
      preferredSkillsOverride: ['Playwright', 'Node.js'],
    });

    expect(report.compatibilityScore).toBeGreaterThanOrEqual(85);
    expect(report.missingRequiredSkills).toHaveLength(0);
    expect(report.matchedKeywords).toContain('React');
    expect(report.evidenceSnippets.length).toBeGreaterThanOrEqual(1);
    expect(report.formattingIssues).toHaveLength(0);
  });

  it('flags missing skills, unquantified bullets, and incomplete resume sections safely', () => {
    const sparseResume: ResumeData = {
      fullName: 'New Grad',
      email: 'invalid-email',
      phone: '',
      location: '',
      headline: '',
      summary: 'Short',
      skills: ['HTML'],
      experience: [
        {
          id: 'exp-x',
          company: 'Studio',
          role: 'Dev',
          duration: '2025',
          location: 'Remote',
          bullets: ['Worked on landing pages without metrics.'],
        },
      ],
      internships: [],
      education: [],
      projects: [],
      certifications: [],
      achievements: [],
    };

    const report = runDeterministicAtsAnalysis({
      resume: sparseResume,
      resumeVersionId: 'rv-sparse',
      resumeLabel: 'Draft',
      candidateId: 'cand-sparse',
      targetJobTitle: 'Rust Systems Architect',
      jobDescription: 'Required: Rust, Kubernetes, PostgreSQL.',
      requiredSkillsOverride: ['Rust', 'Kubernetes', 'PostgreSQL'],
      preferredSkillsOverride: ['Docker'],
    });

    expect(report.compatibilityScore).toBeGreaterThanOrEqual(0);
    expect(report.compatibilityScore).toBeLessThanOrEqual(45);
    expect(report.missingRequiredSkills).toEqual(['Rust', 'Kubernetes', 'PostgreSQL']);
    expect(report.missingPreferredSkills).toEqual(['Docker']);
    expect(report.formattingIssues.length).toBeGreaterThanOrEqual(3);
    expect(report.recommendations.some((r) => r.priority === 'High')).toBe(true);
    expect(report.recommendations.some((r) => r.priority === 'Low')).toBe(true);
  });
});
