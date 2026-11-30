import {
  appendLedgerBlock,
  generateEcdsaP256KeyPair,
  issueSelectiveDisclosureCredential,
  sha256Hex,
  signCanonicalPayload,
} from '../lib/cryptoTrust.ts';
import { buildCanonicalResumeText } from '../lib/jobManager.ts';
import type {
  ApplicationEvent,
  ApplicationMessage,
  ApplicationPrivateRecord,
  AppNotification,
  AtsAnalysisReport,
  AuditEvent,
  CandidateProcessFeedback,
  CandidateProfile,
  EmploymentOffer,
  FraudReport,
  HrEvaluationFeedback,
  InterviewInvite,
  InterviewSession,
  IssuerAuthorization,
  JobApplication,
  JobOpening,
  LedgerBlock,
  OfferIntegrityCase,
  OfferProofPresentation,
  OfferProofRequest,
  Organization,
  PublicSigningKey,
  RestrictedBlacklistRecord,
  ResumeSnapshotRecord,
  ResumeVersion,
  SavedJobRecord,
  SignedOfferCredential,
  UserAccount,
} from '../types/offertrust';

export interface OfferTrustDatabase {
  users: UserAccount[];
  candidateProfiles: CandidateProfile[];
  organizations: Organization[];
  issuerAuthorizations: IssuerAuthorization[];
  publicSigningKeys: PublicSigningKey[];
  resumes: ResumeVersion[];
  resumeSnapshots: ResumeSnapshotRecord[];
  atsReports: AtsAnalysisReport[];
  interviewSessions: InterviewSession[];
  jobs: JobOpening[];
  applications: JobApplication[];
  applicationEvents: ApplicationEvent[];
  applicationPrivate: ApplicationPrivateRecord[];
  savedJobs: SavedJobRecord[];
  interviewInvites: InterviewInvite[];
  applicationMessages: ApplicationMessage[];
  notifications: AppNotification[];
  hrFeedbacks: HrEvaluationFeedback[];
  candidateProcessFeedbacks: CandidateProcessFeedback[];
  offers: EmploymentOffer[];
  integrityCases: OfferIntegrityCase[];
  credentials: SignedOfferCredential[];
  proofRequests: OfferProofRequest[];
  proofPresentations: OfferProofPresentation[];
  fraudReports: FraudReport[];
  blacklistRecords: RestrictedBlacklistRecord[];
  auditEvents: AuditEvent[];
  ledgerBlocks: LedgerBlock[];
}

export interface KeyVault {
  issuerPrivateKeys: Record<string, string>;
  holderPrivateKeys: Record<string, string>;
  userPasswords: Record<string, string>;
}

export function buildCanonicalOfferText(params: {
  offerCode: string;
  organizationName: string;
  candidateName: string;
  jobTitle: string;
  totalCtcInr: number;
  fixedSalaryInr: number;
  variableSalaryInr: number;
  joiningBonusInr: number;
  issueDate: string;
  joiningDate: string;
  benefitsSummary: string;
}): string {
  return [
    `Offer ID: ${params.offerCode}`,
    `Company: ${params.organizationName}`,
    `Candidate: ${params.candidateName}`,
    `Role: ${params.jobTitle}`,
    `Offer Date: ${params.issueDate}`,
    `Joining Date: ${params.joiningDate}`,
    `Total CTC: INR ${params.totalCtcInr.toLocaleString('en-IN')}`,
    `Fixed Salary: INR ${params.fixedSalaryInr.toLocaleString('en-IN')}`,
    `Variable Salary: INR ${params.variableSalaryInr.toLocaleString('en-IN')}`,
    `Joining Bonus: INR ${params.joiningBonusInr.toLocaleString('en-IN')}`,
    `Benefits: ${params.benefitsSummary}`,
  ].join('\n');
}

export function createInitialSeed(): { db: OfferTrustDatabase; vault: KeyVault } {
  const acmeKeyPair = generateEcdsaP256KeyPair();
  const razorKeyPair = generateEcdsaP256KeyPair();
  const aaravHolderKeys = generateEcdsaP256KeyPair();

  const acmeKeyId = 'key-acme-p256-2026-01';
  const razorKeyId = 'key-razor-p256-2026-01';

  const vault: KeyVault = {
    issuerPrivateKeys: {
      [acmeKeyId]: acmeKeyPair.privateKeyPem,
      [razorKeyId]: razorKeyPair.privateKeyPem,
    },
    holderPrivateKeys: {
      'user-aarav': aaravHolderKeys.privateKeyPem,
    },
    userPasswords: {},
  };

  const users: UserAccount[] = [
    {
      id: 'user-aarav',
      name: 'Aarav Mehta',
      email: 'aarav.mehta@example.in',
      title: 'Senior Frontend Engineer (Candidate)',
      avatarUrl: '/src/assets/images/avatar_candidate_aarav_1795928870988.jpg',
      roles: ['candidate'],
      primaryRole: 'candidate',
      holderPublicKeyPem: aaravHolderKeys.publicKeyPem,
    },
    {
      id: 'user-priya',
      name: 'Priya Nair',
      email: 'priya.nair@acmefintech.in',
      title: 'Head of Talent Acquisition · Acme FinTech',
      avatarUrl: '/src/assets/images/avatar_hr_priya_1795928869800.jpg',
      roles: ['hr'],
      primaryRole: 'hr',
      organizationId: 'org-acme',
      isAuthorizedIssuer: true,
    },
    {
      id: 'user-vikram',
      name: 'Vikram Rao',
      email: 'vikram.rao@razoredgelabs.in',
      title: 'Talent Lead (Verifier HR) · RazorEdge Labs',
      avatarUrl: '/src/assets/images/avatar_exec_vikram_1795928869314.jpg',
      roles: ['hr'],
      primaryRole: 'hr',
      organizationId: 'org-razoredge',
      isAuthorizedIssuer: true,
    },
    {
      id: 'user-rohan',
      name: 'Rohan Deshmukh',
      email: 'rohan.deshmukh@acmefintech.in',
      title: 'VP People & Compliance · Acme FinTech',
      avatarUrl: '/src/assets/images/avatar_exec_vikram_1795928869314.jpg',
      roles: ['company_admin', 'hr'],
      primaryRole: 'company_admin',
      organizationId: 'org-acme',
      isAuthorizedIssuer: true,
    },
    {
      id: 'user-ananya',
      name: 'Ananya Iyer',
      email: 'ananya.iyer@ofrion.in',
      title: 'Trust & Governance Director · OFRION',
      avatarUrl: '/src/assets/images/avatar_hr_priya_1795928869800.jpg',
      roles: ['platform_admin'],
      primaryRole: 'platform_admin',
    },
  ];

  const organizations: Organization[] = [
    {
      id: 'org-acme',
      name: 'Acme FinTech India Pvt. Ltd.',
      domain: 'acmefintech.in',
      website: 'https://acmefintech.in',
      city: 'Bengaluru, Karnataka',
      industry: 'Digital Payments & Financial Infrastructure',
      description:
        'Enterprise UPI payment rails, real-time merchant settlement systems, and RBI-aligned fintech infrastructure.',
      registrationId: 'CIN-U72900KA2021PTC148201',
      authorizedRepName: 'Rohan Deshmukh',
      authorizedRepEmail: 'rohan.deshmukh@acmefintech.in',
      status: 'verified',
      evidenceSummary: 'MCA Certificate of Incorporation, GSTIN verified, domain DNS TXT record validated.',
      reviewReason: 'Approved after corporate registry and signatory verification.',
      createdAt: '2026-09-14T09:00:00.000Z',
    },
    {
      id: 'org-razoredge',
      name: 'RazorEdge Labs Pvt. Ltd.',
      domain: 'razoredgelabs.in',
      website: 'https://razoredgelabs.in',
      city: 'Hyderabad, Telangana',
      industry: 'Applied Cryptography, Identity & Cybersecurity',
      description:
        'Security-first engineering studio building verifiable credential protocols, zero-trust API gateways, and SOC automation.',
      registrationId: 'CIN-U72200TG2022PTC160912',
      authorizedRepName: 'Vikram Rao',
      authorizedRepEmail: 'vikram.rao@razoredgelabs.in',
      status: 'verified',
      evidenceSummary: 'MCA Certificate of Incorporation and authorized signatory board resolution verified.',
      reviewReason: 'Approved for OfferProof verification network.',
      createdAt: '2026-10-02T11:30:00.000Z',
    },
    {
      id: 'org-kaveri',
      name: 'Kaveri Cloud Mobility Pvt. Ltd.',
      domain: 'kavericloud.in',
      website: 'https://kavericloud.in',
      city: 'Pune, Maharashtra',
      industry: 'Connected Fleet & Cloud Telemetry',
      description: 'Fleet telemetry and EV charging cloud platform.',
      registrationId: 'CIN-U72900PN2024PTC229018',
      authorizedRepName: 'Meera Kulkarni',
      authorizedRepEmail: 'meera@kavericloud.in',
      status: 'pending',
      evidenceSummary: 'Submitted MCA Incorporation PDF and GST certificate; awaiting Platform Admin sign-off.',
      createdAt: '2026-11-26T14:20:00.000Z',
    },
  ];

  const publicSigningKeys: PublicSigningKey[] = [
    {
      keyId: acmeKeyId,
      organizationId: 'org-acme',
      algorithm: 'ECDSA-P256-SHA256',
      publicKeyPem: acmeKeyPair.publicKeyPem,
      fingerprint: acmeKeyPair.fingerprint,
      status: 'active',
      createdAt: '2026-09-15T10:00:00.000Z',
    },
    {
      keyId: razorKeyId,
      organizationId: 'org-razoredge',
      algorithm: 'ECDSA-P256-SHA256',
      publicKeyPem: razorKeyPair.publicKeyPem,
      fingerprint: razorKeyPair.fingerprint,
      status: 'active',
      createdAt: '2026-10-03T10:00:00.000Z',
    },
  ];

  const issuerAuthorizations: IssuerAuthorization[] = [
    {
      id: 'auth-priya',
      organizationId: 'org-acme',
      userId: 'user-priya',
      issuerName: 'Priya Nair',
      issuerEmail: 'priya.nair@acmefintech.in',
      roleTitle: 'Head of Talent Acquisition',
      keyId: acmeKeyId,
      status: 'active',
      authorizedAt: '2026-09-16T08:00:00.000Z',
    },
    {
      id: 'auth-rohan',
      organizationId: 'org-acme',
      userId: 'user-rohan',
      issuerName: 'Rohan Deshmukh',
      issuerEmail: 'rohan.deshmukh@acmefintech.in',
      roleTitle: 'VP People & Compliance',
      keyId: acmeKeyId,
      status: 'active',
      authorizedAt: '2026-09-15T10:00:00.000Z',
    },
    {
      id: 'auth-vikram',
      organizationId: 'org-razoredge',
      userId: 'user-vikram',
      issuerName: 'Vikram Rao',
      issuerEmail: 'vikram.rao@razoredgelabs.in',
      roleTitle: 'Talent Lead',
      keyId: razorKeyId,
      status: 'active',
      authorizedAt: '2026-10-04T09:30:00.000Z',
    },
  ];

  const resumes: ResumeVersion[] = [
    {
      id: 'res-aarav-v1',
      candidateId: 'user-aarav',
      label: 'Frontend Systems v2 (Primary)',
      templateId: 'modern-minimal',
      targetRole: 'Senior Frontend Engineer',
      updatedAt: '2026-11-24T16:40:00.000Z',
      data: {
        fullName: 'Aarav Mehta',
        email: 'aarav.mehta@example.in',
        phone: '+91 98765 43210',
        location: 'Bengaluru, India',
        headline: 'Senior Frontend Engineer · React, TypeScript & Design Systems',
        summary:
          'Frontend engineer with 4 years of production experience building low-latency payments interfaces, accessible component libraries, and cryptographic verification workflows in React and TypeScript.',
        skills: [
          'React',
          'TypeScript',
          'Next.js',
          'Tailwind CSS',
          'Node.js',
          'REST APIs',
          'Playwright',
          'Web Crypto API',
          'Git',
          'CI/CD',
        ],
        experience: [
          {
            id: 'exp-1',
            company: 'PayPulse Systems Pvt. Ltd.',
            role: 'Frontend Engineer II',
            duration: 'Jul 2023 – Present',
            location: 'Bengaluru',
            bullets: [
              'Architected checkout and UPI mandate flows in React and TypeScript, reducing bundle latency by 38% across 1.2M monthly active users.',
              'Led accessibility audit (WCAG AA) and automated end-to-end Playwright test suites across 24 core merchant journeys.',
            ],
          },
          {
            id: 'exp-2',
            company: 'ZetaBridge Software',
            role: 'Software Engineer',
            duration: 'Jun 2022 – Jun 2023',
            location: 'Bengaluru',
            bullets: [
              'Built real-time reconciliation tables with tabular numeric alignment handling 50,000+ daily settlement rows.',
              'Partnered with backend Node.js teams to standardize JSON schema validation and error telemetry.',
            ],
          },
        ],
        internships: [
          {
            id: 'int-1',
            company: 'FinStack Labs',
            role: 'Frontend Engineering Intern',
            duration: 'Jan 2022 – May 2022',
            location: 'Remote',
            bullets: [
              'Implemented interactive invoice preview and PDF export templates using clean print CSS.',
            ],
          },
        ],
        education: [
          {
            id: 'edu-1',
            institution: 'National Institute of Technology Karnataka, Surathkal',
            degree: 'B.Tech in Computer Science & Engineering',
            year: '2018 – 2022',
            score: '8.92 CGPA',
          },
        ],
        projects: [
          {
            id: 'proj-1',
            name: 'VeriLedger Client',
            techStack: 'TypeScript, Web Crypto, React',
            summary:
              'Browser-side ECDSA P-256 signature verification playground for inspecting selective disclosure payloads.',
          },
        ],
        certifications: ['AWS Certified Cloud Practitioner', 'Google Web Accessibility Specialist'],
        achievements: ['Finalist, Smart India Hackathon FinTech Track (2021)'],
      },
    },
    {
      id: 'res-aarav-v0',
      candidateId: 'user-aarav',
      label: 'Full-Stack Generalist v1',
      templateId: 'classic-executive',
      targetRole: 'Full-Stack Product Engineer',
      updatedAt: '2026-11-10T10:15:00.000Z',
      data: {
        fullName: 'Aarav Mehta',
        email: 'aarav.mehta@example.in',
        phone: '+91 98765 43210',
        location: 'Bengaluru, India',
        headline: 'Full-Stack Engineer · React, Node.js & PostgreSQL',
        summary:
          'Product-focused software engineer experienced across React UI architecture and Node.js API design.',
        skills: ['React', 'TypeScript', 'Node.js', 'Express', 'PostgreSQL', 'Docker', 'REST'],
        experience: [
          {
            id: 'exp-1b',
            company: 'PayPulse Systems Pvt. Ltd.',
            role: 'Frontend Engineer II',
            duration: 'Jul 2023 – Present',
            location: 'Bengaluru',
            bullets: [
              'Maintained merchant dashboard and onboarding APIs in TypeScript and Node.js.',
            ],
          },
        ],
        internships: [],
        education: [
          {
            id: 'edu-1b',
            institution: 'National Institute of Technology Karnataka, Surathkal',
            degree: 'B.Tech in Computer Science & Engineering',
            year: '2018 – 2022',
            score: '8.92 CGPA',
          },
        ],
        projects: [],
        certifications: [],
        achievements: [],
      },
    },
  ];

  const jobs: JobOpening[] = [
    {
      id: 'job-acme-sfe',
      organizationId: 'org-acme',
      organizationName: 'Acme FinTech India Pvt. Ltd.',
      createdBy: 'user-priya',
      slug: 'senior-frontend-engineer-core-payments-ui',
      title: 'Senior Frontend Engineer',
      department: 'Core Payments UI',
      location: 'Bengaluru, Karnataka',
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
      educationRequirements: 'B.Tech / B.E. in Computer Science or equivalent practical engineering track record',
      requiredSkills: ['React', 'TypeScript', 'Tailwind CSS', 'REST APIs', 'Web Performance'],
      preferredSkills: ['Playwright', 'Node.js', 'Web Crypto API'],
      description:
        'Build mission-critical merchant payment consoles and verifiable onboarding workflows. Strong React, TypeScript, Tailwind CSS, REST APIs, and Web Performance mastery required. Playwright testing and Node.js familiarity preferred.',
      responsibilities: [
        'Architect low-latency merchant settlement tables and UPI mandate UIs in React 19 + TypeScript.',
        'Maintain WCAG AA accessibility compliance and automated Playwright end-to-end verification suites.',
        'Collaborate with payments cryptography engineers on verifiable offer and consent flows.',
      ],
      benefits: ['Medical Cover ₹10L', 'Hybrid Work Stipend', 'ESOP Pool', 'Annual Learning Budget'],
      recruitmentStages: ['Application Review', 'Frontend Architecture Round', 'HR Discussion', 'Final Selection'],
      screeningQuestions: [
        { id: 'sq-acme-1', prompt: 'How many years of production React & TypeScript experience do you have?', required: true, type: 'text' },
        { id: 'sq-acme-2', prompt: 'Are you comfortable working Hybrid (3 days/week) in Bengaluru?', required: true, type: 'yes_no' },
      ],
      requiredDocuments: ['Updated Resume (PDF or Career Studio)'],
      applicationInstructions: 'Select your strongest frontend resume version and review consent terms before submitting.',
      applicationDeadline: '2027-02-28T18:29:59.000Z',
      allowReapplyAfterWithdraw: true,
      status: 'published',
      publishedAt: '2026-11-05T09:00:00.000Z',
      createdAt: '2026-11-05T09:00:00.000Z',
      updatedAt: '2026-11-05T09:00:00.000Z',
    },
    {
      id: 'job-razoredge-fs',
      organizationId: 'org-razoredge',
      organizationName: 'RazorEdge Labs Pvt. Ltd.',
      createdBy: 'user-vikram',
      slug: 'staff-product-engineer-trust-identity',
      title: 'Staff Product Engineer (Trust & Identity)',
      department: 'Platform Trust',
      location: 'Hyderabad, Telangana',
      workplaceType: 'Hybrid',
      country: 'India',
      state: 'Telangana',
      city: 'Hyderabad',
      employmentType: 'Full-time',
      experienceMinYears: 4,
      experienceMaxYears: 8,
      compensationRangeLabel: '₹24L – ₹32L CTC',
      salaryMin: 2400000,
      salaryMax: 3200000,
      salaryCurrency: 'INR',
      salaryDisclosureStatus: 'disclosed',
      educationRequirements: 'B.Tech / M.Tech in Computer Science or Security Engineering',
      requiredSkills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Security'],
      preferredSkills: ['Cryptography', 'Docker', 'CI/CD'],
      description:
        'Design identity verification consoles, cryptographic credential wallets, and resilient API gateways using TypeScript, React, Node.js, PostgreSQL, and application security best practices.',
      responsibilities: [
        'Lead end-to-end architecture for selective-disclosure credential verifiers and enterprise APIs.',
        'Harden authentication boundaries, session validation, and zero-trust audit logs.',
      ],
      benefits: ['Health & Term Insurance', 'Remote Flexibility', 'Conference Allowance'],
      recruitmentStages: ['Application Review', 'Technical System Design', 'Security Deep-Dive', 'Final Selection'],
      screeningQuestions: [
        { id: 'sq-re-1', prompt: 'Describe one production security or identity feature you shipped end-to-end.', required: true, type: 'text' },
      ],
      requiredDocuments: ['Resume Snapshot'],
      applicationDeadline: '2027-01-31T18:29:59.000Z',
      allowReapplyAfterWithdraw: true,
      status: 'published',
      publishedAt: '2026-11-18T11:00:00.000Z',
      createdAt: '2026-11-18T11:00:00.000Z',
      updatedAt: '2026-11-18T11:00:00.000Z',
    },
    {
      id: 'job-acme-intern',
      organizationId: 'org-acme',
      organizationName: 'Acme FinTech India Pvt. Ltd.',
      createdBy: 'user-priya',
      slug: 'product-engineering-intern-2027',
      title: 'Product Engineering Intern (2027 Batch)',
      department: 'Platform Engineering',
      location: 'Bengaluru, Karnataka',
      workplaceType: 'On-site',
      country: 'India',
      state: 'Karnataka',
      city: 'Bengaluru',
      employmentType: 'Internship',
      experienceMinYears: 0,
      experienceMaxYears: 1,
      compensationRangeLabel: '₹60,000 / month Stipend',
      salaryMin: 720000,
      salaryMax: 720000,
      salaryCurrency: 'INR',
      salaryDisclosureStatus: 'disclosed',
      educationRequirements: 'Final-year B.Tech / B.E. / MCA students graduating in 2027',
      requiredSkills: ['JavaScript', 'React', 'Git', 'REST'],
      preferredSkills: ['TypeScript', 'Node.js'],
      description:
        '6-month campus engineering internship working alongside senior payments engineers on developer tools and internal audit portals.',
      responsibilities: [
        'Ship internal diagnostic dashboards and REST API test harnesses.',
        'Pair with mentors on TypeScript code quality and unit testing.',
      ],
      benefits: ['PPO Conversion Track', 'Mentorship Program', 'Meals & Commute Support'],
      recruitmentStages: ['Application Review', 'Coding Assessment', 'Technical Interview', 'Final Selection'],
      screeningQuestions: [
        { id: 'sq-int-1', prompt: 'Confirm your expected graduation month and university.', required: true, type: 'text' },
        { id: 'sq-int-2', prompt: 'Are you available for a 6-month full-time on-site internship?', required: true, type: 'yes_no' },
      ],
      requiredDocuments: ['Resume from Career Studio'],
      applicationDeadline: '2027-03-15T18:29:59.000Z',
      allowReapplyAfterWithdraw: true,
      status: 'published',
      publishedAt: '2026-11-20T08:00:00.000Z',
      createdAt: '2026-11-20T08:00:00.000Z',
      updatedAt: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'job-razoredge-soc',
      organizationId: 'org-razoredge',
      organizationName: 'RazorEdge Labs Pvt. Ltd.',
      createdBy: 'user-vikram',
      slug: 'soc-analyst-cybersecurity-operations',
      title: 'SOC & Application Security Analyst',
      department: 'Security Operations',
      location: 'Remote (India)',
      workplaceType: 'Remote',
      country: 'India',
      state: 'Telangana',
      city: 'Hyderabad',
      employmentType: 'Full-time',
      experienceMinYears: 0,
      experienceMaxYears: 2,
      compensationRangeLabel: '₹12L – ₹16L CTC',
      salaryMin: 1200000,
      salaryMax: 1600000,
      salaryCurrency: 'INR',
      salaryDisclosureStatus: 'disclosed',
      educationRequirements: 'B.Tech / B.Sc in Computer Science, Cybersecurity, or Networking certifications',
      requiredSkills: ['Cybersecurity', 'Networking', 'Python', 'SQL'],
      preferredSkills: ['FastAPI', 'Docker', 'Security'],
      description:
        'Monitor real-time threat telemetry, triage API anomalies, and build Python/FastAPI security automation rules across cloud workloads.',
      responsibilities: [
        'Investigate authentication anomalies, SIEM alerts, and suspicious credential probes.',
        'Write Python + SQL triage playbooks and collaborate with engineering teams on remediation.',
      ],
      benefits: ['100% Remote', 'Certification Reimbursement (CEH / OSCP)', 'Medical Insurance'],
      recruitmentStages: ['Application Review', 'Scenario Assessment', 'SOC Panel Interview', 'Final Selection'],
      screeningQuestions: [
        { id: 'sq-soc-1', prompt: 'Have you worked with SIEM tools, Python scripting, or network packet inspection?', required: true, type: 'text' },
      ],
      requiredDocuments: ['Resume'],
      applicationDeadline: '2027-01-20T18:29:59.000Z',
      allowReapplyAfterWithdraw: true,
      status: 'published',
      publishedAt: '2026-11-25T10:30:00.000Z',
      createdAt: '2026-11-25T10:30:00.000Z',
      updatedAt: '2026-11-25T10:30:00.000Z',
    },
    {
      id: 'job-razoredge-ai',
      organizationId: 'org-razoredge',
      organizationName: 'RazorEdge Labs Pvt. Ltd.',
      createdBy: 'user-vikram',
      slug: 'applied-ai-backend-engineer',
      title: 'Applied AI & Python Backend Engineer',
      department: 'AI Intelligence',
      location: 'Hyderabad, Telangana',
      workplaceType: 'Remote',
      country: 'India',
      state: 'Telangana',
      city: 'Hyderabad',
      employmentType: 'Full-time',
      experienceMinYears: 1,
      experienceMaxYears: 4,
      compensationRangeLabel: 'Compensation Not Disclosed',
      salaryCurrency: 'INR',
      salaryDisclosureStatus: 'undisclosed',
      educationRequirements: 'B.Tech / M.Tech in CS, AI/ML, or related quantitative field',
      requiredSkills: ['Python', 'FastAPI', 'AI/ML', 'SQL', 'REST APIs'],
      preferredSkills: ['Next.js', 'Docker', 'PostgreSQL'],
      description:
        'Develop explainable document parsing pipelines and structured FastAPI + Python inference microservices for enterprise recruitment verification.',
      responsibilities: [
        'Build deterministic + LLM hybrid document verification services in Python & FastAPI.',
        'Design evaluation benchmarks ensuring zero fabricated outputs and transparent provenance.',
      ],
      benefits: ['Remote-first', 'GPU Compute Credits', 'Comprehensive Health Cover'],
      recruitmentStages: ['Application Review', 'Backend Take-Home Assessment', 'AI Architecture Interview', 'Final Selection'],
      screeningQuestions: [
        { id: 'sq-ai-1', prompt: 'Share an example of a FastAPI or Python ML service you deployed in production.', required: false, type: 'text' },
      ],
      requiredDocuments: ['Resume'],
      applicationDeadline: '2027-02-10T18:29:59.000Z',
      allowReapplyAfterWithdraw: false,
      status: 'published',
      publishedAt: '2026-11-27T09:00:00.000Z',
      createdAt: '2026-11-27T09:00:00.000Z',
      updatedAt: '2026-11-27T09:00:00.000Z',
    },
    {
      id: 'job-acme-closed',
      organizationId: 'org-acme',
      organizationName: 'Acme FinTech India Pvt. Ltd.',
      createdBy: 'user-priya',
      slug: 'payments-qa-lead-closed',
      title: 'Payments QA Automation Lead',
      department: 'Quality Engineering',
      location: 'Bengaluru, Karnataka',
      workplaceType: 'On-site',
      country: 'India',
      state: 'Karnataka',
      city: 'Bengaluru',
      employmentType: 'Full-time',
      experienceMinYears: 3,
      experienceMaxYears: 5,
      compensationRangeLabel: '₹16L – ₹20L CTC',
      salaryMin: 1600000,
      salaryMax: 2000000,
      salaryCurrency: 'INR',
      salaryDisclosureStatus: 'disclosed',
      educationRequirements: 'B.Tech / B.E. in CS or IT',
      requiredSkills: ['Playwright', 'TypeScript', 'CI/CD'],
      preferredSkills: ['Node.js'],
      description: 'Position filled — closed vacancy preserved for candidate saved-jobs and historical archive verification.',
      responsibilities: ['Lead automated regression pipelines across payment switches.'],
      benefits: ['Medical Cover'],
      recruitmentStages: ['Application Review', 'Final Selection'],
      screeningQuestions: [],
      applicationDeadline: '2026-10-15T18:29:59.000Z',
      allowReapplyAfterWithdraw: true,
      status: 'closed',
      publishedAt: '2026-09-20T09:00:00.000Z',
      createdAt: '2026-09-20T09:00:00.000Z',
      updatedAt: '2026-10-20T09:00:00.000Z',
    },
  ];

  const primaryResume = resumes[0];
  const primaryResumeCanonical = buildCanonicalResumeText(primaryResume.data);
  const primaryResumeHash = sha256Hex(primaryResumeCanonical);

  const resumeSnapshots: ResumeSnapshotRecord[] = [
    {
      snapshotId: 'snap-app-1',
      applicationId: 'app-1',
      candidateId: 'user-aarav',
      resumeVersionId: primaryResume.id,
      resumeLabel: primaryResume.label,
      fileName: 'Aarav_Mehta_Frontend_Systems_v2.json',
      mimeType: 'application/json',
      sourceType: 'career_studio',
      sha256Hash: primaryResumeHash,
      frozenResumeData: structuredClone(primaryResume.data),
      textPreview: primaryResumeCanonical,
      originalMetadata: {
        targetRole: primaryResume.targetRole,
        templateId: primaryResume.templateId,
        updatedAt: primaryResume.updatedAt,
      },
      submittedAt: '2026-11-06T10:00:00.000Z',
    },
    {
      snapshotId: 'snap-app-2',
      applicationId: 'app-2',
      candidateId: 'user-aarav',
      resumeVersionId: primaryResume.id,
      resumeLabel: primaryResume.label,
      fileName: 'Aarav_Mehta_Frontend_Systems_v2.json',
      mimeType: 'application/json',
      sourceType: 'career_studio',
      sha256Hash: primaryResumeHash,
      frozenResumeData: structuredClone(primaryResume.data),
      textPreview: primaryResumeCanonical,
      originalMetadata: {
        targetRole: primaryResume.targetRole,
        templateId: primaryResume.templateId,
        updatedAt: primaryResume.updatedAt,
      },
      submittedAt: '2026-11-22T09:10:00.000Z',
    },
  ];

  const applications: JobApplication[] = [
    {
      id: 'app-1',
      jobId: 'job-acme-sfe',
      jobTitle: 'Senior Frontend Engineer',
      organizationId: 'org-acme',
      organizationName: 'Acme FinTech India Pvt. Ltd.',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      candidateEmail: 'aarav.mehta@example.in',
      candidatePhone: '+91 98765 43210',
      candidateLocation: 'Bengaluru, India',
      resumeVersionId: 'res-aarav-v1',
      resumeLabel: 'Frontend Systems v2 (Primary)',
      submittedResumeSnapshotId: 'snap-app-1',
      submittedResumeHash: primaryResumeHash,
      coverLetterSnapshot:
        'Excited to bring 4 years of React, TypeScript, and UPI payment console architecture experience from PayPulse Systems to Acme FinTech.',
      screeningAnswers: [
        {
          questionId: 'sq-acme-1',
          prompt: 'How many years of production React & TypeScript experience do you have?',
          answer: '4 years across PayPulse Systems and ZetaBridge Software.',
        },
        {
          questionId: 'sq-acme-2',
          prompt: 'Are you comfortable working Hybrid (3 days/week) in Bengaluru?',
          answer: 'Yes',
        },
      ],
      consentSnapshot: {
        approved: true,
        policyVersion: 'OFRION-CANDIDATE-PRIVACY-2026-v1',
        consentedAt: '2026-11-06T10:00:00.000Z',
        disclosedFields: ['Profile contact', 'Frozen Resume Snapshot', 'Cover Letter', 'Screening Answers'],
      },
      idempotencyReference: 'seed-idem-app-1',
      stage: 'Selected',
      applicationStatus: 'selected',
      atsMatchScore: 88,
      matchedSkills: ['React', 'TypeScript', 'Tailwind CSS', 'REST APIs', 'Playwright', 'Node.js'],
      missingSkills: ['Web Performance'],
      history: [
        { stage: 'Applied', actorName: 'Aarav Mehta', note: 'Submitted Frontend Systems v2.', timestamp: '2026-11-06T10:00:00.000Z' },
        { stage: 'Shortlisted', actorName: 'Priya Nair', note: 'ATS evidence & PayPulse experience verified.', timestamp: '2026-11-07T14:20:00.000Z' },
        { stage: 'Interview scheduled', actorName: 'Priya Nair', note: 'Completed frontend architecture interview.', timestamp: '2026-11-08T11:00:00.000Z' },
        { stage: 'Selected', actorName: 'Priya Nair', note: 'Recommended for Senior Frontend Engineer offer.', timestamp: '2026-11-09T17:15:00.000Z' },
      ],
      submittedAt: '2026-11-06T10:00:00.000Z',
      updatedAt: '2026-11-09T17:15:00.000Z',
      createdAt: '2026-11-06T10:00:00.000Z',
    },
    {
      id: 'app-2',
      jobId: 'job-razoredge-fs',
      jobTitle: 'Staff Product Engineer (Trust & Identity)',
      organizationId: 'org-razoredge',
      organizationName: 'RazorEdge Labs Pvt. Ltd.',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      candidateEmail: 'aarav.mehta@example.in',
      candidatePhone: '+91 98765 43210',
      candidateLocation: 'Bengaluru, India',
      resumeVersionId: 'res-aarav-v1',
      resumeLabel: 'Frontend Systems v2 (Primary)',
      submittedResumeSnapshotId: 'snap-app-2',
      submittedResumeHash: primaryResumeHash,
      coverLetterSnapshot:
        'Having built VeriLedger Client using Web Crypto ECDSA P-256 verification, I would love to contribute to RazorEdge Platform Trust.',
      screeningAnswers: [
        {
          questionId: 'sq-re-1',
          prompt: 'Describe one production security or identity feature you shipped end-to-end.',
          answer: 'Architected browser-side ECDSA signature verification and checkout mandate signing at PayPulse.',
        },
      ],
      consentSnapshot: {
        approved: true,
        policyVersion: 'OFRION-CANDIDATE-PRIVACY-2026-v1',
        consentedAt: '2026-11-22T09:10:00.000Z',
        disclosedFields: ['Profile contact', 'Frozen Resume Snapshot', 'Cover Letter', 'Screening Answers'],
      },
      idempotencyReference: 'seed-idem-app-2',
      stage: 'Interview scheduled',
      applicationStatus: 'interview_scheduled',
      atsMatchScore: 76,
      matchedSkills: ['TypeScript', 'React', 'Node.js', 'CI/CD'],
      missingSkills: ['PostgreSQL', 'Security'],
      history: [
        { stage: 'Applied', actorName: 'Aarav Mehta', note: 'Applied for Staff Product Engineer.', timestamp: '2026-11-22T09:10:00.000Z' },
        { stage: 'Interview scheduled', actorName: 'Vikram Rao', note: 'Final round scheduled; awaiting OfferProof selective disclosure.', timestamp: '2026-11-25T15:00:00.000Z' },
      ],
      submittedAt: '2026-11-22T09:10:00.000Z',
      updatedAt: '2026-11-25T15:00:00.000Z',
      createdAt: '2026-11-22T09:10:00.000Z',
    },
  ];

  const applicationPrivate: ApplicationPrivateRecord[] = [
    {
      applicationId: 'app-1',
      organizationId: 'org-acme',
      internalNotes: 'Strong system architecture round and accessible UI portfolio. Approved for offer issuance.',
      privateAssessmentReferences: ['panel-fe-score-92'],
      reviewerReferences: ['user-priya', 'user-rohan'],
      internalDecisionMetadata: { compensationTier: 'L5-Senior', panelVerdict: 'Strong Hire' },
      updatedAt: '2026-11-09T17:15:00.000Z',
    },
    {
      applicationId: 'app-2',
      organizationId: 'org-razoredge',
      internalNotes: 'Strong frontend/crypto overlap. Requesting OfferProof verification of existing offer band.',
      privateAssessmentReferences: ['security-screen-pass'],
      reviewerReferences: ['user-vikram'],
      internalDecisionMetadata: { compensationCalibration: 'Pending OfferProof' },
      updatedAt: '2026-11-25T15:00:00.000Z',
    },
  ];

  const applicationEvents: ApplicationEvent[] = [
    {
      eventId: 'ev-app1-1',
      applicationId: 'app-1',
      candidateId: 'user-aarav',
      organizationId: 'org-acme',
      actorId: 'user-aarav',
      actorName: 'Aarav Mehta',
      actorRole: 'candidate',
      eventType: 'application_submitted',
      newStatus: 'applied',
      candidateVisibleMessage: 'Application submitted with frozen snapshot of Frontend Systems v2 (Primary).',
      createdAt: '2026-11-06T10:00:00.000Z',
    },
    {
      eventId: 'ev-app1-2',
      applicationId: 'app-1',
      candidateId: 'user-aarav',
      organizationId: 'org-acme',
      actorId: 'user-priya',
      actorName: 'Priya Nair',
      actorRole: 'hr',
      eventType: 'status_changed',
      previousStatus: 'applied',
      newStatus: 'shortlisted',
      candidateVisibleMessage: 'Application shortlisted by Acme FinTech recruitment team.',
      createdAt: '2026-11-07T14:20:00.000Z',
    },
    {
      eventId: 'ev-app1-3',
      applicationId: 'app-1',
      candidateId: 'user-aarav',
      organizationId: 'org-acme',
      actorId: 'user-priya',
      actorName: 'Priya Nair',
      actorRole: 'hr',
      eventType: 'status_changed',
      previousStatus: 'shortlisted',
      newStatus: 'selected',
      candidateVisibleMessage: 'Candidate selected for Senior Frontend Engineer (offer lifecycle tracked separately in Offer Passport).',
      createdAt: '2026-11-09T17:15:00.000Z',
    },
    {
      eventId: 'ev-app2-1',
      applicationId: 'app-2',
      candidateId: 'user-aarav',
      organizationId: 'org-razoredge',
      actorId: 'user-aarav',
      actorName: 'Aarav Mehta',
      actorRole: 'candidate',
      eventType: 'application_submitted',
      newStatus: 'applied',
      candidateVisibleMessage: 'Application submitted for Staff Product Engineer (Trust & Identity).',
      createdAt: '2026-11-22T09:10:00.000Z',
    },
    {
      eventId: 'ev-app2-2',
      applicationId: 'app-2',
      candidateId: 'user-aarav',
      organizationId: 'org-razoredge',
      actorId: 'user-vikram',
      actorName: 'Vikram Rao',
      actorRole: 'hr',
      eventType: 'interview_invited',
      previousStatus: 'applied',
      newStatus: 'interview_scheduled',
      candidateVisibleMessage: 'Technical & Identity Architecture interview invitation sent by RazorEdge Labs.',
      createdAt: '2026-11-25T15:00:00.000Z',
    },
  ];

  const savedJobs: SavedJobRecord[] = [
    {
      id: 'save-aarav-soc',
      candidateId: 'user-aarav',
      jobId: 'job-razoredge-soc',
      organizationId: 'org-razoredge',
      savedAt: '2026-11-26T12:00:00.000Z',
    },
    {
      id: 'save-aarav-closed',
      candidateId: 'user-aarav',
      jobId: 'job-acme-closed',
      organizationId: 'org-acme',
      savedAt: '2026-10-05T09:30:00.000Z',
    },
  ];

  const interviewInvites: InterviewInvite[] = [
    {
      interviewId: 'intv-inv-razor-1',
      applicationId: 'app-2',
      jobId: 'job-razoredge-fs',
      jobTitle: 'Staff Product Engineer (Trust & Identity)',
      organizationId: 'org-razoredge',
      organizationName: 'RazorEdge Labs Pvt. Ltd.',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      createdBy: 'user-vikram',
      createdByName: 'Vikram Rao',
      interviewType: 'Technical',
      interviewFormat: 'Video',
      scheduledAt: '2026-12-08T09:30:00.000Z',
      durationMinutes: 60,
      timeZone: 'Asia/Kolkata',
      locationOrMeetingReference: 'https://meet.ofrion.in/session/razor-trust-8842 (Protected Candidate Room)',
      recruiterContact: 'vikram.rao@razoredgelabs.in',
      interviewStatus: 'awaiting_response',
      instructions:
        'Be prepared to walk through your Web Crypto ECDSA verification project and discuss API security trade-offs.',
      createdAt: '2026-11-25T15:00:00.000Z',
      updatedAt: '2026-11-25T15:00:00.000Z',
    },
  ];

  const applicationMessages: ApplicationMessage[] = [
    {
      messageId: 'msg-1',
      applicationId: 'app-2',
      senderId: 'user-vikram',
      senderName: 'Vikram Rao',
      senderRole: 'hr',
      recipientId: 'user-aarav',
      messageBody:
        'Hi Aarav, our Platform Trust panel enjoyed your VeriLedger project. Please review the interview invite for Dec 8 and let us know if the slot works.',
      messageType: 'recruiter_update',
      createdAt: '2026-11-25T15:05:00.000Z',
    },
    {
      messageId: 'msg-2',
      applicationId: 'app-1',
      senderId: 'user-priya',
      senderName: 'Priya Nair',
      senderRole: 'hr',
      recipientId: 'user-aarav',
      messageBody:
        'Congratulations on being selected for Senior Frontend Engineer. Your revised signed offer (v2) is available in Offer Passport.',
      messageType: 'recruiter_update',
      createdAt: '2026-11-14T15:40:00.000Z',
    },
  ];

  const notifications: AppNotification[] = [
    {
      notificationId: 'notif-1',
      recipientId: 'user-aarav',
      category: 'interview_invitations',
      title: 'Interview invitation from RazorEdge Labs',
      description: 'Technical Video interview scheduled for Staff Product Engineer (Trust & Identity). Response requested.',
      relatedApplicationId: 'app-2',
      relatedJobId: 'job-razoredge-fs',
      actionRoute: 'interviews',
      isRead: false,
      createdAt: '2026-11-25T15:01:00.000Z',
    },
    {
      notificationId: 'notif-2',
      recipientId: 'user-aarav',
      category: 'recruiter_messages',
      title: 'New message from Vikram Rao (RazorEdge Labs)',
      description: 'Platform Trust panel requested confirmation for your Dec 8 interview slot.',
      relatedApplicationId: 'app-2',
      relatedJobId: 'job-razoredge-fs',
      actionRoute: 'applications',
      isRead: false,
      createdAt: '2026-11-25T15:05:00.000Z',
    },
    {
      notificationId: 'notif-3',
      recipientId: 'user-aarav',
      category: 'offer_updates',
      title: 'Signed Offer v2 issued by Acme FinTech',
      description: 'OFF-2026-ACME-4092 was amended to v2 and signed with Acme ECDSA P-256 key.',
      relatedApplicationId: 'app-1',
      relatedJobId: 'job-acme-sfe',
      actionRoute: 'offer-passport',
      isRead: true,
      createdAt: '2026-11-14T15:36:00.000Z',
    },
    {
      notificationId: 'notif-4',
      recipientId: 'user-aarav',
      category: 'application_decisions',
      title: 'Selected · Senior Frontend Engineer (Acme FinTech)',
      description: 'Your application status moved to Selected. Separate offer documents live in Offer Passport.',
      relatedApplicationId: 'app-1',
      relatedJobId: 'job-acme-sfe',
      actionRoute: 'applications',
      isRead: true,
      createdAt: '2026-11-09T17:16:00.000Z',
    },
  ];

  // Authoritative Offer 1: Acme FinTech v1 (20L) -> amended v2 (22L) so OfferChange Radar shows real immutable history!
  const v1Text = buildCanonicalOfferText({
    offerCode: 'OFF-2026-ACME-4092',
    organizationName: 'Acme FinTech India Pvt. Ltd.',
    candidateName: 'Aarav Mehta',
    jobTitle: 'Senior Frontend Engineer',
    totalCtcInr: 2000000,
    fixedSalaryInr: 1750000,
    variableSalaryInr: 150000,
    joiningBonusInr: 100000,
    issueDate: '2026-11-10',
    joiningDate: '2027-01-15',
    benefitsSummary: 'Medical Cover ₹10L, Hybrid Stipend, ESOP Pool',
  });
  const v1Hash = sha256Hex(v1Text);
  const v1Sig = signCanonicalPayload(
    { offerCode: 'OFF-2026-ACME-4092', version: 1, hash: v1Hash },
    acmeKeyPair.privateKeyPem
  );

  const v2Text = buildCanonicalOfferText({
    offerCode: 'OFF-2026-ACME-4092',
    organizationName: 'Acme FinTech India Pvt. Ltd.',
    candidateName: 'Aarav Mehta',
    jobTitle: 'Senior Frontend Engineer',
    totalCtcInr: 2200000,
    fixedSalaryInr: 1900000,
    variableSalaryInr: 200000,
    joiningBonusInr: 100000,
    issueDate: '2026-11-10',
    joiningDate: '2027-01-15',
    benefitsSummary: 'Medical Cover ₹10L, Hybrid Stipend, ESOP Pool (Revised Grant)',
  });
  const v2Hash = sha256Hex(v2Text);
  const v2Sig = signCanonicalPayload(
    { offerCode: 'OFF-2026-ACME-4092', version: 2, hash: v2Hash },
    acmeKeyPair.privateKeyPem
  );

  const offer1: EmploymentOffer = {
    id: 'offer-acme-4092',
    offerCode: 'OFF-2026-ACME-4092',
    organizationId: 'org-acme',
    organizationName: 'Acme FinTech India Pvt. Ltd.',
    candidateId: 'user-aarav',
    candidateName: 'Aarav Mehta',
    candidateEmail: 'aarav.mehta@example.in',
    jobTitle: 'Senior Frontend Engineer',
    department: 'Core Payments UI',
    employmentType: 'Full-time',
    totalCtcInr: 2200000,
    fixedSalaryInr: 1900000,
    variableSalaryInr: 200000,
    joiningBonusInr: 100000,
    compensationBand: '₹20L – ₹25L CTC Band',
    issueDate: '2026-11-10',
    joiningDate: '2027-01-15',
    validUntil: '2026-12-20',
    benefitsSummary: 'Medical Cover ₹10L, Hybrid Stipend, ESOP Pool (Revised Grant)',
    lifecycleStatus: 'Offered',
    integrityStatus: 'Issuer-confirmed',
    issuerId: 'user-priya',
    issuerName: 'Priya Nair',
    keyId: acmeKeyId,
    currentVersion: 2,
    documentHashSha256: v2Hash,
    canonicalSummaryText: v2Text,
    versions: [
      {
        version: 1,
        totalCtcInr: 2000000,
        fixedSalaryInr: 1750000,
        variableSalaryInr: 150000,
        joiningBonusInr: 100000,
        jobTitle: 'Senior Frontend Engineer',
        joiningDate: '2027-01-15',
        benefitsSummary: 'Medical Cover ₹10L, Hybrid Stipend, ESOP Pool',
        reason: 'Initial signed employment offer issued after final panel approval.',
        issuerId: 'user-priya',
        issuerName: 'Priya Nair',
        keyId: acmeKeyId,
        documentHashSha256: v1Hash,
        signatureBase64: v1Sig,
        timestamp: '2026-11-10T11:00:00.000Z',
      },
      {
        version: 2,
        totalCtcInr: 2200000,
        fixedSalaryInr: 1900000,
        variableSalaryInr: 200000,
        joiningBonusInr: 100000,
        jobTitle: 'Senior Frontend Engineer',
        joiningDate: '2027-01-15',
        benefitsSummary: 'Medical Cover ₹10L, Hybrid Stipend, ESOP Pool (Revised Grant)',
        reason: 'Compensation band adjustment approved by VP People.',
        issuerId: 'user-priya',
        issuerName: 'Priya Nair',
        keyId: acmeKeyId,
        documentHashSha256: v2Hash,
        signatureBase64: v2Sig,
        timestamp: '2026-11-14T15:30:00.000Z',
      },
    ],
  };

  const credential1 = issueSelectiveDisclosureCredential({
    id: 'cred-acme-4092',
    offerId: offer1.id,
    offerCode: offer1.offerCode,
    issuerOrgId: offer1.organizationId,
    issuerName: offer1.organizationName,
    issuerKeyId: acmeKeyId,
    issuerPrivateKeyPem: acmeKeyPair.privateKeyPem,
    holderUserId: 'user-aarav',
    holderPublicKeyPem: aaravHolderKeys.publicKeyPem,
    claims: {
      offerExists: true,
      offerStatus: 'Offered (Verified Active)',
      issuerName: offer1.organizationName,
      jobTitle: offer1.jobTitle,
      issueDate: offer1.issueDate,
      compensationBand: offer1.compensationBand,
      exactCompensation: '₹22,00,000 CTC (Fixed ₹19,00,000 + Variable ₹2,00,000 + Joining Bonus ₹1,00,000)',
    },
    issuedAt: '2026-11-14T15:35:00.000Z',
    expiresAt: '2027-05-14T15:35:00.000Z',
  });

  const proofRequests: OfferProofRequest[] = [
    {
      id: 'preq-razor-1',
      verifierOrgId: 'org-razoredge',
      verifierOrgName: 'RazorEdge Labs Pvt. Ltd.',
      verifierUserId: 'user-vikram',
      verifierUserName: 'Vikram Rao',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      purpose: 'Confirm active competing offer and compensation band for Staff Product Engineer compensation calibration.',
      requestedClaims: ['offerExists', 'offerStatus', 'issuerName', 'jobTitle', 'compensationBand'],
      challenge: 'razor-chal-20261128-9a4f',
      expiresAt: '2027-01-15T00:00:00.000Z',
      status: 'pending',
      createdAt: '2026-11-27T10:20:00.000Z',
    },
  ];

  const interviewSessions: InterviewSession[] = [
    {
      id: 'intv-seed-1',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      mode: 'candidate_practice',
      jobId: 'job-acme-sfe',
      jobTitle: 'Senior Frontend Engineer',
      interviewType: 'Technical',
      difficulty: 'Senior',
      recordingConsentGiven: true,
      status: 'completed',
      createdAt: '2026-11-21T14:00:00.000Z',
      turns: [
        {
          questionId: 'q-1',
          question: 'How do you eliminate layout shift and main-thread jank in high-frequency fintech tables?',
          category: 'Technical',
          candidateAnswer:
            'I enforce tabular-nums for numeric columns, virtualize rows above 200 entries, memoize row renderers, and move heavy CSV/diff computations off the main thread or server-side.',
          scores: {
            technicalCorrectness: 9,
            conceptualUnderstanding: 9,
            problemSolving: 8,
            relevance: 9,
            communicationClarity: 9,
            completeness: 8,
          },
          overallTurnScore: 87,
          evidenceFeedback:
            'Directly addressed numeric alignment (tabular-nums), list virtualization, and main-thread offloading.',
          suggestedImprovement:
            'Mention React concurrent transitions (useTransition) for filter input responsiveness and Web Worker batching metrics.',
        },
      ],
    },
  ];

  const fraudReports: FraudReport[] = [
    {
      id: 'fr-2026-01',
      reporterId: 'user-vikram',
      reporterName: 'Vikram Rao (RazorEdge Labs)',
      targetType: 'offer_document',
      targetId: 'ext-offer-horizon-8821',
      targetLabel: 'Unverified Offer Letter · HorizonPay Tech',
      relatedOfferCode: 'OFF-2026-HRZN-8821',
      reasonSummary: 'Submitted PDF contained inconsistent salary table fonts and mismatched corporate CIN.',
      evidenceDetails: 'Candidate withdrew application during manual review; PDF metadata showed consumer editor modification 40 days after claimed issue date.',
      status: 'under_investigation',
      assignedReviewerName: 'Ananya Iyer',
      investigationNotes: [
        '2026-11-25: Requested corporate confirmation from HorizonPay domain contact; awaiting signed attestation.',
        '2026-11-26: Reminder: Anomaly indicators do not establish fraud without issuer confirmation.',
      ],
      createdAt: '2026-11-25T12:10:00.000Z',
    },
  ];

  const blacklistRecords: RestrictedBlacklistRecord[] = [
    {
      id: 'bl-2026-01',
      entityType: 'organization',
      entityId: 'org-fake-apex',
      entityName: 'Apex Credential Services (Unverified Shell)',
      fraudReportId: 'fr-2026-00',
      authorizedByAdminName: 'Ananya Iyer',
      evidenceSummary: 'Confirmed forged MCA registration number and unauthorized issuance of spoofed internship offers.',
      decisionExplanation: 'Restricted following dual-reviewer verification and MCA registry mismatch check.',
      status: 'active_restriction',
      appeals: [
        {
          id: 'app-bl-1',
          appellantName: 'Apex Operations Desk',
          explanation: 'Submitting updated MCA incorporation amendment under parent entity name.',
          supportingEvidence: 'Attached corporate registrar filing reference #MCA-2026-9910.',
          status: 'pending_review',
          submittedAt: '2026-11-27T09:00:00.000Z',
        },
      ],
      createdAt: '2026-11-19T16:00:00.000Z',
      nextReviewDate: '2027-02-19',
    },
  ];

  const auditEvents: AuditEvent[] = [
    {
      id: 'aud-1',
      actorId: 'user-ananya',
      actorName: 'Ananya Iyer',
      actorRole: 'platform_admin',
      action: 'ORGANIZATION_VERIFIED',
      resourceType: 'organization',
      resourceId: 'org-acme',
      detail: 'Verified Acme FinTech India Pvt. Ltd. and registered ECDSA P-256 public key.',
      timestamp: '2026-09-15T10:05:00.000Z',
    },
    {
      id: 'aud-2',
      actorId: 'user-priya',
      actorName: 'Priya Nair',
      actorRole: 'hr',
      action: 'OFFER_AMENDED_AND_SIGNED',
      resourceType: 'offer',
      resourceId: 'OFF-2026-ACME-4092',
      detail: 'Issued signed Offer v2 (₹22,00,000 CTC) and minted OfferProof credential cred-acme-4092.',
      timestamp: '2026-11-14T15:35:00.000Z',
    },
    {
      id: 'aud-3',
      actorId: 'user-vikram',
      actorName: 'Vikram Rao',
      actorRole: 'hr',
      action: 'OFFERPROOF_REQUEST_CREATED',
      resourceType: 'proof_request',
      resourceId: 'preq-razor-1',
      detail: 'Requested selective-disclosure claims (excluding exact salary) with challenge razor-chal-20261128-9a4f.',
      timestamp: '2026-11-27T10:20:00.000Z',
    },
  ];

  const ledgerBlocks: LedgerBlock[] = [];
  ledgerBlocks.push(
    appendLedgerBlock(ledgerBlocks, {
      eventType: 'GENESIS',
      summary: 'OFRION SHA-256 verification ledger anchored with Acme & RazorEdge public keys',
      actorName: 'Ananya Iyer',
      resourceId: 'ofrion-root',
      payload: { verifiedOrgs: ['org-acme', 'org-razoredge'] },
      timestamp: '2026-09-15T10:05:00.000Z',
    })
  );
  ledgerBlocks.push(
    appendLedgerBlock(ledgerBlocks, {
      eventType: 'OFFER_SIGNED',
      summary: 'Signed offer OFF-2026-ACME-4092 v1 for Aarav Mehta (key-acme-p256-2026-01)',
      actorName: 'Priya Nair',
      resourceId: 'OFF-2026-ACME-4092',
      payload: { offerCode: 'OFF-2026-ACME-4092', version: 1, hash: offer1.versions[0].documentHashSha256 },
      timestamp: '2026-11-10T09:15:00.000Z',
    })
  );
  ledgerBlocks.push(
    appendLedgerBlock(ledgerBlocks, {
      eventType: 'OFFER_AMENDED',
      summary: 'Amended OFF-2026-ACME-4092 v1 -> v2 (₹22,00,000 CTC) & minted OfferProof credential',
      actorName: 'Priya Nair',
      resourceId: 'OFF-2026-ACME-4092',
      payload: { offerCode: 'OFF-2026-ACME-4092', version: 2, hash: offer1.documentHashSha256 },
      timestamp: '2026-11-14T15:35:00.000Z',
    })
  );

  const candidateProfiles: CandidateProfile[] = [
    {
      userId: 'user-aarav',
      fullName: 'Aarav Mehta',
      email: 'aarav.mehta@example.in',
      phone: '+91 98765 43210',
      location: 'Bengaluru, Karnataka, India',
      headline: 'Senior Frontend & Design Systems Engineer · React & TypeScript',
      bio: 'Frontend systems engineer with 4+ years building accessible, high-throughput fintech consoles, checkout flows, and WCAG AA component libraries.',
      currentRole: 'Frontend Engineer II',
      currentCompany: 'PayPulse Systems Pvt. Ltd.',
      totalExperienceYears: 4,
      noticePeriod: '30 Days',
      currentCtcLabel: '₹18,00,000 CTC',
      expectedCtcLabel: '₹22,00,000 – ₹26,00,000 CTC',
      workAuthorization: 'India Citizen · Immediate Domestic Relocation',
      preferredLocations: ['Bengaluru', 'Hyderabad', 'Remote (India)'],
      preferredWorkplaceTypes: ['Hybrid', 'Remote'],
      preferredEmploymentTypes: ['Full-time'],
      skills: ['React', 'TypeScript', 'Next.js', 'Tailwind CSS', 'Node.js', 'REST APIs', 'Playwright', 'Web Crypto API'],
      educationSummary: 'B.Tech Computer Science & Engineering · NIT Surathkal (8.9 CGPA)',
      highestDegree: 'B.Tech in Computer Science',
      graduationYear: '2022',
      certifications: ['Web Accessibility Specialist (IAAP)', 'AWS Certified Cloud Practitioner'],
      languages: ['English', 'Hindi', 'Kannada'],
      portfolioUrl: 'https://aaravmehta.dev',
      linkedinUrl: 'https://linkedin.com/in/aarav-mehta-fe',
      githubUrl: 'https://github.com/aarav-mehta',
      openToWork: true,
      visibleToVerifiedHr: true,
      updatedAt: '2026-11-28T08:00:00.000Z',
    },
  ];

  const hrFeedbacks: HrEvaluationFeedback[] = [
    {
      id: 'hrfb-seed-acme-1',
      applicationId: 'app-1',
      jobId: 'job-acme-fe',
      jobTitle: 'Senior Frontend Engineer (Design Systems)',
      organizationId: 'org-acme',
      organizationName: 'Acme FinTech India Pvt. Ltd.',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      reviewerId: 'user-priya',
      reviewerName: 'Priya Nair',
      roundLabel: 'Final Frontend Architecture Panel',
      recommendation: 'Strong Hire',
      ratings: {
        technicalDepth: 5,
        problemSolving: 5,
        communicationClarity: 5,
        roleAlignment: 4,
      },
      overallScore: 4.8,
      strengths:
        'Exceptional component architecture, WCAG AA keyboard rigor, and clear state isolation across micro-frontends.',
      growthAreas:
        'Continue deepening performance profiling on large financial telemetry tables.',
      candidateSummary:
        'Your design system refactoring walkthrough and accessibility standards demonstrated strong senior frontend readiness.',
      internalCalibrationNotes:
        'HR-PRIVATE CALIBRATION: Unanimous panel approval at top of L4 band; cleared for offer OFF-2026-ACME-4092.',
      sharedWithCandidate: true,
      createdAt: '2026-11-12T14:30:00.000Z',
      updatedAt: '2026-11-12T14:30:00.000Z',
    },
    {
      id: 'hrfb-seed-razor-1',
      applicationId: 'app-2',
      jobId: 'job-razoredge-fs',
      jobTitle: 'Staff Product Engineer (Trust & Identity)',
      organizationId: 'org-razoredge',
      organizationName: 'RazorEdge Labs Pvt. Ltd.',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      reviewerId: 'user-vikram',
      reviewerName: 'Vikram Rao',
      roundLabel: 'Portfolio & Identity Architecture Screen',
      recommendation: 'Hire',
      ratings: {
        technicalDepth: 4,
        problemSolving: 5,
        communicationClarity: 4,
        roleAlignment: 4,
      },
      overallScore: 4.3,
      strengths:
        'Strong practical Web Crypto ECDSA verification design and clear threat modeling instincts.',
      growthAreas:
        'Probe multi-region database contention and token revocation edge cases in Dec 8 technical round.',
      candidateSummary:
        'Strong security engineering portfolio; advancing to technical deep-dive interview.',
      internalCalibrationNotes:
        'HR-PRIVATE CALIBRATION: Hold offer discussion until distributed caching follow-up completes on Dec 8.',
      sharedWithCandidate: false,
      createdAt: '2026-11-25T16:15:00.000Z',
      updatedAt: '2026-11-25T16:15:00.000Z',
    },
  ];

  const candidateProcessFeedbacks: CandidateProcessFeedback[] = [
    {
      id: 'cpfb-seed-acme-1',
      applicationId: 'app-1',
      jobId: 'job-acme-fe',
      jobTitle: 'Senior Frontend Engineer (Design Systems)',
      organizationId: 'org-acme',
      organizationName: 'Acme FinTech India Pvt. Ltd.',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      clarityRating: 5,
      communicationRating: 5,
      fairnessRating: 5,
      overallExperienceScore: 5,
      comment:
        'Transparent salary range from day one, zero ghosting, and helpful panel feedback after the architecture round.',
      isAnonymous: false,
      createdAt: '2026-11-15T10:30:00.000Z',
    },
  ];

  return {
    db: {
      users,
      candidateProfiles,
      organizations,
      issuerAuthorizations,
      publicSigningKeys,
      resumes,
      resumeSnapshots,
      atsReports: [],
      interviewSessions,
      jobs,
      applications,
      applicationEvents,
      applicationPrivate,
      savedJobs,
      interviewInvites,
      applicationMessages,
      notifications,
      hrFeedbacks,
      candidateProcessFeedbacks,
      offers: [offer1],
      integrityCases: [],
      credentials: [credential1],
      proofRequests,
      proofPresentations: [],
      fraudReports,
      blacklistRecords,
      auditEvents,
      ledgerBlocks,
    },
    vault,
  };
}
