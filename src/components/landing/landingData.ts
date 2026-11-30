import type { PortalRole } from '../../types/offertrust';

export type ShowcaseRoleKey =
  | 'candidate'
  | 'hr'
  | 'verifier'
  | 'company_admin'
  | 'platform_admin';

export interface RoleShowcaseItem {
  key: ShowcaseRoleKey;
  tabLabel: string;
  userId: string;
  role: PortalRole;
  buttonLabel: string;
  personaName: string;
  personaSubtitle: string;
  avatarUrl?: string;
  headline: string;
  description: string;
  highlights: string[];
  ledgerTitle: string;
  ledgerRows: { label: string; value: string; tone?: 'emerald' | 'blue' | 'slate' }[];
}

export interface WorkflowStepItem {
  id: string;
  num: string;
  title: string;
  summary: string;
  detailLabel: string;
  bullets: string[];
}

export const WORKFLOW_STEPS: WorkflowStepItem[] = [
  {
    id: 'step-1',
    num: '1. Build ATS Resume',
    title: 'Prepare ATS-Ready Resumes & Practice Unbiased Interviews',
    summary:
      'Candidates build multi-version resumes in Career Studio with live PDF export, transparent 100-point ATS keyword scoring, approval-gated Gemini bullet polishing, and voice-enabled AI interview coaching.',
    detailLabel: 'Native Career Studio + Transparent Rubric',
    bullets: [
      'Three ATS-safe templates with live print-to-PDF and JSON/TXT import',
      'Deterministic 100-point ATS score breakdown without opaque black-box scoring',
      'Optional Gemini bullet refinement requiring explicit candidate approval before editing',
    ],
  },
  {
    id: 'step-2',
    num: '2. Issue Signed Offer',
    title: 'Issue Tamper-Proof Offers Signed with ECDSA P-256 Keys',
    summary:
      'Authorized HR signatories issue canonical offers backed by organization-owned ECDSA P-256 keys stored strictly in the server vault, binding SHA-256 hashes and OfferProof credentials in one step.',
    detailLabel: 'One-Click Cryptographic Issuance',
    bullets: [
      'Private keys remain server-isolated; only public keys publish to verifiers',
      'Generates unique offer identifier (e.g. OFF-2026-ACME-4092) and verification fingerprint',
      'Issues a selective-disclosure OfferProof credential straight to the candidate passport',
    ],
  },
  {
    id: 'step-3',
    num: '3. OfferChange Radar',
    title: 'Track Every Official Amendment with Immutable Version Diffs',
    summary:
      'Legitimate salary revisions or joining-date updates create signed v1 → v2 revisions with structured field diffs and HR amendment notes—preventing false positives from genuine updates.',
    detailLabel: 'Versioned Employer Amendments',
    bullets: [
      'Preserves full v1 → v2 timeline with cryptographic re-signing on each update',
      'Separates authorized employer revisions from unverified PDF edits',
      'Candidates always see authoritative offer history in their Offer Passport',
    ],
  },
  {
    id: 'step-4',
    num: '4. OfferIntegrity Forensics',
    title: 'Detect Modified Offer Letters with Human Review Governance',
    summary:
      'Uploaded offer documents undergo SHA-256 fingerprinting, sandboxed Gemini or structured field extraction, duplicate submission checks, and field-level comparison against authoritative issuer records.',
    detailLabel: 'Forensics Without Automated Accusations',
    bullets: [
      'Distinguishes byte-level re-exports from substantive CTC or role discrepancies',
      'Treats uploaded PDF text strictly as untrusted data to resist prompt injection',
      'AI flags anomalies for human HR review—never auto-declaring fraud or blacklisting',
    ],
  },
  {
    id: 'step-5',
    num: '5. OfferProof Share',
    title: 'Prove Competing Offers Selectively Without Exposing Raw PDFs',
    summary:
      'When a recruiter requests proof of an existing offer, candidates disclose only selected claims (such as Compensation Band and Issuing Organization) bound to a one-time verifier challenge.',
    detailLabel: 'Zero Raw PDF or Exact Salary Exposure',
    bullets: [
      'Salted SHA-256 claim commitments verify selected facts without revealing hidden fields',
      'Holder ECDSA binding prevents credential forwarding or replay by third parties',
      'Verifiers confirm authenticity cryptographically without seeing exact CTC figures',
    ],
  },
];

export function buildRoleShowcases(stats?: {
  verifiedOffersCount: number;
  verifiedOrgsCount: number;
  proofsVerifiedCount: number;
}): RoleShowcaseItem[] {
  return [
    {
      key: 'candidate',
      tabLabel: 'Candidate Portal',
      userId: 'user-aarav',
      role: 'candidate',
      buttonLabel: 'Enter as Candidate',
      personaName: 'Aarav Mehta',
      personaSubtitle: 'Senior Frontend Engineer · Candidate',
      avatarUrl: '/src/assets/images/avatar_candidate_aarav_1795928870988.jpg',
      headline: 'Prepare smarter, track applications, and hold cryptographic OfferProofs.',
      description:
        'Craft ATS-compliant resumes with multi-version control, inspect transparent keyword gaps, rehearse interviews with voice feedback, and share selective offer proofs without handing over private salary PDFs.',
      highlights: [
        'Native 3-template ATS Resume Builder & live PDF export',
        'Voice-enabled AI Interview Coach with 6-axis unbiased feedback',
        'Offer Passport with selective claim disclosure controls',
      ],
      ledgerTitle: 'Aarav Mehta · Readiness & Offer Passport',
      ledgerRows: [
        { label: 'Active Resume Version', value: 'Frontend Systems v2', tone: 'slate' },
        { label: 'Signed Authoritative Offer', value: 'OFF-2026-ACME-4092 (v2)', tone: 'emerald' },
        { label: 'Holder Key Binding', value: 'ECDSA P-256 Active', tone: 'blue' },
      ],
    },
    {
      key: 'hr',
      tabLabel: 'HR & Recruiters',
      userId: 'user-priya',
      role: 'hr',
      buttonLabel: 'Enter as Issuer HR',
      personaName: 'Priya Nair',
      personaSubtitle: 'Head of Talent · Acme FinTech India',
      avatarUrl: '/src/assets/images/avatar_hr_priya_1795928869800.jpg',
      headline: 'Issue tamper-proof offers and verify candidate documents in one workflow.',
      description:
        'Publish openings, review explainable candidate screening, issue ECDSA-signed offers with OfferChange Radar versioning, and run SHA-256 OfferIntegrity inspections with mandatory human sign-off.',
      highlights: [
        'One-click offer issuance signed with organization P-256 keys',
        'OfferChange Radar tracks v1 → v2 amendments cleanly',
        'OfferIntegrity forensics flags CTC discrepancies for human review',
      ],
      ledgerTitle: 'Acme FinTech · HR Issuance Summary',
      ledgerRows: [
        {
          label: 'Signed Offers Active',
          value: `${stats?.verifiedOffersCount ?? 1} Authoritative`,
          tone: 'emerald',
        },
        { label: 'Issuer Signatory Status', value: 'Authorized · P-256', tone: 'blue' },
        { label: 'Integrity Review Gate', value: 'Human-Reviewed Only', tone: 'slate' },
      ],
    },
    {
      key: 'verifier',
      tabLabel: 'OfferProof Verifier',
      userId: 'user-vikram',
      role: 'hr',
      buttonLabel: 'Open Verifier HR',
      personaName: 'Vikram Rao',
      personaSubtitle: 'Talent Lead · RazorEdge Labs',
      avatarUrl: '/src/assets/images/avatar_exec_vikram_1795928869314.jpg',
      headline: 'Verify competing offers cryptographically without requesting raw PDFs.',
      description:
        'Send a challenge-bound proof request to incoming candidates. Verify employer signatures, compensation bands, and active offer validity without storing sensitive PDF documents.',
      highlights: [
        'Fresh cryptographic challenge nonce prevents replay attacks',
        'Verifies ECDSA issuer signature & salted claim hashes instantly',
        'Respects candidate redaction—exact CTC stays hidden when unselected',
      ],
      ledgerTitle: 'RazorEdge Labs · Verifier Ledger',
      ledgerRows: [
        { label: 'Challenge Binding', value: 'Nonce + Audience Verified', tone: 'blue' },
        {
          label: 'Verified Presentations',
          value: `${stats?.proofsVerifiedCount ?? 0} Verified`,
          tone: 'emerald',
        },
        { label: 'Raw PDF Exposure', value: 'Zero Files Shared', tone: 'slate' },
      ],
    },
    {
      key: 'company_admin',
      tabLabel: 'Company Admin',
      userId: 'user-rohan',
      role: 'company_admin',
      buttonLabel: 'Enter as Company Admin',
      personaName: 'Rohan Deshmukh',
      personaSubtitle: 'VP People & Compliance · Acme FinTech',
      avatarUrl: '/src/assets/images/avatar_exec_vikram_1795928869314.jpg',
      headline: 'Govern corporate identity, authorized HR issuers, and key rotation.',
      description:
        'Maintain corporate verification credentials, authorize or revoke individual HR signatories, rotate ECDSA P-256 signing keys in one click, and audit every issued offer in your registry.',
      highlights: [
        'Zero-downtime ECDSA P-256 key rotation keeping prior signatures verifiable',
        'Granular HR issuer authorization and revocation controls',
        'Complete corporate offer registry with amendment visibility',
      ],
      ledgerTitle: 'Acme FinTech · Key & Signatory Registry',
      ledgerRows: [
        { label: 'Corporate Identity', value: 'CIN-U72900KA2021PTC148201', tone: 'emerald' },
        { label: 'Active Signing Algorithm', value: 'ECDSA-P256-SHA256', tone: 'blue' },
        { label: 'Authorized Signatories', value: '2 Verified HR Leads', tone: 'slate' },
      ],
    },
    {
      key: 'platform_admin',
      tabLabel: 'Platform Governance',
      userId: 'user-ananya',
      role: 'platform_admin',
      buttonLabel: 'Enter as Platform Admin',
      personaName: 'Ananya Iyer',
      personaSubtitle: 'Trust & Governance Director · OFRION',
      headline: 'Enforce fair human-reviewed trust governance across the network.',
      description:
        'Approve onboarding companies from corporate evidence, investigate escalated offer discrepancies, manage restricted blacklist records with due-process appeals, and inspect immutable hash-chain audit logs.',
      highlights: [
        'Manual verification of corporate CIN & domain evidence before issuance',
        'Due-process fraud investigations and appeals—never AI auto-blacklisting',
        'Immutable SHA-256 hash-chain audit trail across all portals',
      ],
      ledgerTitle: 'OFRION Network · Governance Posture',
      ledgerRows: [
        {
          label: 'Verified Organizations',
          value: `${stats?.verifiedOrgsCount ?? 2} Active Orgs`,
          tone: 'emerald',
        },
        { label: 'Pending Org Review', value: 'Kaveri Cloud Mobility', tone: 'blue' },
        { label: 'Automated Blacklisting', value: 'Disabled by Policy', tone: 'slate' },
      ],
    },
  ];
}
