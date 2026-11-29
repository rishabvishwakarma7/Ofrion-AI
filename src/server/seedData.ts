import {
  appendLedgerBlock,
  generateEcdsaP256KeyPair,
  issueSelectiveDisclosureCredential,
  sha256Hex,
  signCanonicalPayload,
} from '../lib/cryptoTrust';
import type {
  AtsAnalysisReport,
  AuditEvent,
  EmploymentOffer,
  FraudReport,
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
  ResumeVersion,
  SignedOfferCredential,
  UserAccount,
} from '../types/offertrust';

export interface OfferTrustDatabase {
  users: UserAccount[];
  organizations: Organization[];
  issuerAuthorizations: IssuerAuthorization[];
  publicSigningKeys: PublicSigningKey[];
  resumes: ResumeVersion[];
  atsReports: AtsAnalysisReport[];
  interviewSessions: InterviewSession[];
  jobs: JobOpening[];
  applications: JobApplication[];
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
      title: 'Senior Frontend Engineer',
      department: 'Core Payments UI',
      location: 'Bengaluru (Hybrid)',
      employmentType: 'Full-time',
      experienceMinYears: 3,
      compensationRangeLabel: '₹20L – ₹26L CTC',
      requiredSkills: ['React', 'TypeScript', 'Tailwind CSS', 'REST APIs', 'Web Performance'],
      preferredSkills: ['Playwright', 'Node.js', 'Web Crypto API'],
      description:
        'Build mission-critical merchant payment consoles and verifiable onboarding workflows. Strong React, TypeScript, Tailwind CSS, REST APIs, and Web Performance mastery required. Playwright testing and Node.js familiarity preferred.',
      status: 'published',
      createdAt: '2026-11-05T09:00:00.000Z',
    },
    {
      id: 'job-razoredge-fs',
      organizationId: 'org-razoredge',
      organizationName: 'RazorEdge Labs Pvt. Ltd.',
      title: 'Staff Product Engineer (Trust & Identity)',
      department: 'Platform Trust',
      location: 'Hyderabad / Remote',
      employmentType: 'Full-time',
      experienceMinYears: 4,
      compensationRangeLabel: '₹24L – ₹32L CTC',
      requiredSkills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Security'],
      preferredSkills: ['Cryptography', 'Docker', 'CI/CD'],
      description:
        'Design identity verification consoles, cryptographic credential wallets, and resilient API gateways using TypeScript, React, Node.js, PostgreSQL, and application security best practices.',
      status: 'published',
      createdAt: '2026-11-18T11:00:00.000Z',
    },
    {
      id: 'job-acme-intern',
      organizationId: 'org-acme',
      organizationName: 'Acme FinTech India Pvt. Ltd.',
      title: 'Product Engineering Intern (2027 Batch)',
      department: 'Platform Engineering',
      location: 'Bengaluru (On-site)',
      employmentType: 'Internship',
      experienceMinYears: 0,
      compensationRangeLabel: '₹60,000 / month Stipend',
      requiredSkills: ['JavaScript', 'React', 'Git', 'REST'],
      preferredSkills: ['TypeScript', 'Node.js'],
      description:
        '6-month campus engineering internship working alongside senior payments engineers on developer tools and internal audit portals.',
      status: 'published',
      createdAt: '2026-11-20T08:00:00.000Z',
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
      resumeVersionId: 'res-aarav-v1',
      resumeLabel: 'Frontend Systems v2 (Primary)',
      stage: 'Selected',
      atsMatchScore: 88,
      matchedSkills: ['React', 'TypeScript', 'Tailwind CSS', 'REST APIs', 'Playwright', 'Node.js'],
      missingSkills: ['Web Performance'],
      recruiterNotes: 'Strong system architecture round and accessible UI portfolio. Approved for offer issuance.',
      history: [
        { stage: 'Applied', actorName: 'Aarav Mehta', note: 'Submitted Frontend Systems v2.', timestamp: '2026-11-06T10:00:00.000Z' },
        { stage: 'Shortlisted', actorName: 'Priya Nair', note: 'ATS evidence & PayPulse experience verified.', timestamp: '2026-11-07T14:20:00.000Z' },
        { stage: 'Interview scheduled', actorName: 'Priya Nair', note: 'Completed frontend architecture interview.', timestamp: '2026-11-08T11:00:00.000Z' },
        { stage: 'Selected', actorName: 'Priya Nair', note: 'Recommended for Senior Frontend Engineer offer.', timestamp: '2026-11-09T17:15:00.000Z' },
      ],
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
      resumeVersionId: 'res-aarav-v1',
      resumeLabel: 'Frontend Systems v2 (Primary)',
      stage: 'Interview scheduled',
      atsMatchScore: 76,
      matchedSkills: ['TypeScript', 'React', 'Node.js', 'CI/CD'],
      missingSkills: ['PostgreSQL', 'Security'],
      recruiterNotes: 'Strong frontend/crypto overlap. Requesting OfferProof verification of existing offer band.',
      history: [
        { stage: 'Applied', actorName: 'Aarav Mehta', note: 'Applied for Staff Product Engineer.', timestamp: '2026-11-22T09:10:00.000Z' },
        { stage: 'Interview scheduled', actorName: 'Vikram Rao', note: 'Final round scheduled; awaiting OfferProof selective disclosure.', timestamp: '2026-11-25T15:00:00.000Z' },
      ],
      createdAt: '2026-11-22T09:10:00.000Z',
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

  return {
    db: {
      users,
      organizations,
      issuerAuthorizations,
      publicSigningKeys,
      resumes,
      atsReports: [],
      interviewSessions,
      jobs,
      applications,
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
