import type { AtsAnalysisReport, ResumeData } from '../types/offertrust';

export interface AtsAnalysisInput {
  resume: ResumeData;
  resumeVersionId: string;
  resumeLabel: string;
  candidateId: string;
  targetJobTitle: string;
  jobDescription: string;
  requiredSkillsOverride?: string[];
  preferredSkillsOverride?: string[];
}

const KNOWN_TECH_KEYWORDS = [
  'react',
  'typescript',
  'javascript',
  'node.js',
  'nodejs',
  'next.js',
  'python',
  'java',
  'go',
  'rust',
  'postgresql',
  'sql',
  'mongodb',
  'redis',
  'docker',
  'kubernetes',
  'aws',
  'gcp',
  'firebase',
  'firestore',
  'tailwind',
  'graphql',
  'rest',
  'ci/cd',
  'git',
  'system design',
  'microservices',
  'testing',
  'jest',
  'playwright',
  'security',
  'oauth',
  'cryptography',
  'machine learning',
  'gemini',
  'express',
  'html',
  'css',
  'figma',
];

function normalizeToken(value: string): string {
  return value.trim().toLowerCase();
}

export function extractKeywordsFromJd(jobDescription: string): {
  requiredSkills: string[];
  preferredSkills: string[];
} {
  const lower = jobDescription.toLowerCase();
  const found = KNOWN_TECH_KEYWORDS.filter((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    return regex.test(lower);
  });

  if (found.length === 0) {
    // Extract meaningful capitalized or technical words >= 3 chars as fallback
    const tokens = Array.from(
      new Set(
        jobDescription
          .split(/[^a-zA-Z0-9.+#/-]+/)
          .map((t) => t.trim())
          .filter((t) => t.length >= 4 && !/^(with|that|this|from|have|will|your|team|work|role|experience|years|required|preferred|skills|using|build|good)$/i.test(t))
      )
    ).slice(0, 8);
    return {
      requiredSkills: tokens.slice(0, 5),
      preferredSkills: tokens.slice(5, 8),
    };
  }

  const splitIndex = Math.max(1, Math.ceil(found.length * 0.65));
  return {
    requiredSkills: found.slice(0, splitIndex),
    preferredSkills: found.slice(splitIndex),
  };
}

export function buildResumeCorpus(resume: ResumeData): string {
  const parts: string[] = [
    resume.headline,
    resume.summary,
    resume.skills.join(' '),
    ...resume.experience.flatMap((exp) => [exp.company, exp.role, ...exp.bullets]),
    ...resume.internships.flatMap((intern) => [intern.company, intern.role, ...intern.bullets]),
    ...resume.education.flatMap((edu) => [edu.institution, edu.degree]),
    ...resume.projects.flatMap((proj) => [proj.name, proj.techStack, proj.summary]),
    ...resume.certifications,
    ...resume.achievements,
  ];
  return parts.join(' ').toLowerCase();
}

export function runDeterministicAtsAnalysis(input: AtsAnalysisInput): AtsAnalysisReport {
  const extracted = extractKeywordsFromJd(input.jobDescription);
  const requiredSkills = (
    input.requiredSkillsOverride && input.requiredSkillsOverride.length > 0
      ? input.requiredSkillsOverride
      : extracted.requiredSkills
  ).map((s) => s.trim());

  const preferredSkills = (
    input.preferredSkillsOverride && input.preferredSkillsOverride.length > 0
      ? input.preferredSkillsOverride
      : extracted.preferredSkills
  ).map((s) => s.trim());

  const corpus = buildResumeCorpus(input.resume);
  const normalizedResumeSkills = new Set(input.resume.skills.map(normalizeToken));

  const matchedRequired: string[] = [];
  const missingRequired: string[] = [];
  for (const skill of requiredSkills) {
    const norm = normalizeToken(skill);
    if (normalizedResumeSkills.has(norm) || corpus.includes(norm)) {
      matchedRequired.push(skill);
    } else {
      missingRequired.push(skill);
    }
  }

  const matchedPreferred: string[] = [];
  const missingPreferred: string[] = [];
  for (const skill of preferredSkills) {
    const norm = normalizeToken(skill);
    if (normalizedResumeSkills.has(norm) || corpus.includes(norm)) {
      matchedPreferred.push(skill);
    } else {
      missingPreferred.push(skill);
    }
  }

  // Weighted rubric (max 100):
  // Required skills: 40 pts
  // Preferred skills: 15 pts
  // Experience & measurable evidence: 20 pts
  // Section completeness: 15 pts
  // ATS formatting & hygiene: 10 pts
  const requiredSkillsScore =
    requiredSkills.length > 0
      ? Math.round((matchedRequired.length / requiredSkills.length) * 40)
      : 32;

  const preferredSkillsScore =
    preferredSkills.length > 0
      ? Math.round((matchedPreferred.length / preferredSkills.length) * 15)
      : 12;

  const allBullets = [
    ...input.resume.experience.flatMap((e) => e.bullets),
    ...input.resume.internships.flatMap((e) => e.bullets),
  ];
  const quantifiedBullets = allBullets.filter((b) => /\d+%|\d+x|\₹|\$|\d+\s*(users|requests|ms|days|hrs|hours|clients|lakhs)/i.test(b));
  const titleWords = input.targetJobTitle
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const titleRelevanceHits = titleWords.filter((w) => corpus.includes(w)).length;
  const expBase = Math.min(10, (input.resume.experience.length + input.resume.internships.length) * 4);
  const impactBonus = Math.min(6, quantifiedBullets.length * 2);
  const titleBonus = titleWords.length > 0 ? Math.min(4, Math.round((titleRelevanceHits / titleWords.length) * 4)) : 2;
  const experienceRelevanceScore = Math.min(20, expBase + impactBonus + titleBonus);

  let completenessScore = 0;
  if (input.resume.fullName.trim() && input.resume.email.trim()) completenessScore += 3;
  if (input.resume.summary.trim().length >= 40) completenessScore += 3;
  if (input.resume.skills.length >= 4) completenessScore += 3;
  if (input.resume.education.length >= 1) completenessScore += 3;
  if (input.resume.projects.length >= 1 || input.resume.experience.length >= 1) completenessScore += 3;

  const formattingIssues: string[] = [];
  let formattingScore = 10;
  if (input.resume.summary.trim().length < 30) {
    formattingIssues.push('Professional summary is too brief or missing; target 2–3 concise sentences.');
    formattingScore -= 2;
  }
  if (allBullets.length > 0 && quantifiedBullets.length === 0) {
    formattingIssues.push('No measurable outcomes detected in experience bullets (e.g., latency reduced, conversion gained).');
    formattingScore -= 3;
  }
  if (input.resume.skills.length < 5) {
    formattingIssues.push('Fewer than 5 explicit skills listed; ATS parsers rely on clear keyword tags.');
    formattingScore -= 2;
  }
  if (!input.resume.email.includes('@') || !input.resume.phone.trim()) {
    formattingIssues.push('Contact header is incomplete (verify email and phone number).');
    formattingScore -= 3;
  }
  formattingScore = Math.max(0, formattingScore);

  const compatibilityScore = Math.min(
    100,
    requiredSkillsScore +
      preferredSkillsScore +
      experienceRelevanceScore +
      completenessScore +
      formattingScore
  );

  const evidenceSnippets: string[] = [];
  for (const exp of [...input.resume.experience, ...input.resume.internships]) {
    for (const bullet of exp.bullets) {
      if (matchedRequired.some((kw) => bullet.toLowerCase().includes(kw.toLowerCase()))) {
        evidenceSnippets.push(`${exp.role} @ ${exp.company}: "${bullet}"`);
      }
    }
  }
  for (const proj of input.resume.projects) {
    if (matchedRequired.some((kw) => `${proj.name} ${proj.techStack} ${proj.summary}`.toLowerCase().includes(kw.toLowerCase()))) {
      evidenceSnippets.push(`Project ${proj.name} (${proj.techStack}): "${proj.summary}"`);
    }
  }

  const recommendations: AtsAnalysisReport['recommendations'] = [];
  if (missingRequired.length > 0) {
    recommendations.push({
      title: `Address ${missingRequired.length} missing required keyword(s)`,
      reason: `Job description expects ${missingRequired.join(', ')}. Add these only if you have authentic experience or projects demonstrating them.`,
      priority: 'High',
    });
  }
  if (quantifiedBullets.length < 2) {
    recommendations.push({
      title: 'Quantify impact in experience bullets',
      reason: `Only ${quantifiedBullets.length} bullet(s) contain measurable metrics. Supply real numbers (latency, throughput, users served) to improve recruiter clarity.`,
      priority: 'High',
    });
  }
  if (missingPreferred.length > 0) {
    recommendations.push({
      title: 'Highlight relevant preferred competencies',
      reason: `Preferred terms such as ${missingPreferred.join(', ')} appear in the job specification.`,
      priority: 'Medium',
    });
  }
  if (input.resume.projects.length === 0) {
    recommendations.push({
      title: 'Add 1–2 technical projects with architecture summary',
      reason: 'Projects strengthen keyword evidence when work history is compact.',
      priority: 'Low',
    });
  }

  return {
    id: `ats-${Date.now()}`,
    candidateId: input.candidateId,
    resumeVersionId: input.resumeVersionId,
    resumeLabel: input.resumeLabel,
    targetJobTitle: input.targetJobTitle,
    compatibilityScore,
    methodologyNote:
      'Transparent weighted rubric: Required Skills (40 pts) + Preferred Skills (15 pts) + Experience & Quantified Evidence (20 pts) + Section Completeness (15 pts) + ATS Hygiene (10 pts). This diagnostic guide does not represent a proprietary third-party ATS score or guarantee shortlisting.',
    breakdown: {
      requiredSkillsScore,
      preferredSkillsScore,
      experienceRelevanceScore,
      completenessScore,
      formattingScore,
    },
    matchedKeywords: Array.from(new Set([...matchedRequired, ...matchedPreferred])),
    missingRequiredSkills: missingRequired,
    missingPreferredSkills: missingPreferred,
    evidenceSnippets: evidenceSnippets.slice(0, 6),
    formattingIssues,
    recommendations,
    createdAt: new Date().toISOString(),
  };
}
