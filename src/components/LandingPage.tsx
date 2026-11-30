import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  FileCheck2,
  FileText,
  KeyRound,
  Lock,
  Scale,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import type { PortalRole } from '../types/offertrust';
import { apiRequest } from '../lib/apiClient';
import { getNextTabIndex } from '../lib/uiHelpers';

interface BootstrapSummary {
  personas: {
    id: string;
    name: string;
    email: string;
    title: string;
    avatarUrl: string;
    roles: PortalRole[];
    primaryRole: PortalRole;
  }[];
  stats: {
    verifiedOffersCount: number;
    verifiedOrgsCount: number;
    proofsVerifiedCount: number;
  };
}

interface PublicVerifyResult {
  found: boolean;
  offerCode: string;
  issuerOrganization?: string;
  jobTitle?: string;
  issueDate?: string;
  validUntil?: string;
  integrityStatus?: string;
  lifecycleStatus?: string;
  currentVersion?: number;
  keyId?: string;
  keyStatus?: string;
  documentSha256Prefix?: string;
  privacyNotice?: string;
  message?: string;
}

interface LandingPageProps {
  bootstrap: BootstrapSummary | null;
  onEnterWorkspace: (userId: string, role?: PortalRole) => void;
  onOpenAuth: (tab?: 'signin' | 'register') => void;
  onRegisterCandidate: (name: string, email: string, headline: string) => Promise<void>;
}

type ShowcaseRoleKey = 'candidate' | 'hr' | 'verifier' | 'company_admin' | 'platform_admin';

interface RoleShowcaseItem {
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

const WORKFLOW_STEPS = [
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

export const LandingPage: React.FC<LandingPageProps> = ({
  bootstrap,
  onEnterWorkspace,
  onOpenAuth,
  onRegisterCandidate,
}) => {
  const [activeRoleTab, setActiveRoleTab] = useState<ShowcaseRoleKey>('candidate');
  const [activeStepIdx, setActiveStepIdx] = useState<number>(3);
  const [verifyCode, setVerifyCode] = useState('OFF-2026-ACME-4092');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<PublicVerifyResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regHeadline, setRegHeadline] = useState('');
  const [regBusy, setRegBusy] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const roleTabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const roleShowcases: RoleShowcaseItem[] = [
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
          value: `${bootstrap?.stats.verifiedOffersCount ?? 1} Authoritative`,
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
          value: `${bootstrap?.stats.proofsVerifiedCount ?? 0} Verified`,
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
          value: `${bootstrap?.stats.verifiedOrgsCount ?? 2} Active Orgs`,
          tone: 'emerald',
        },
        { label: 'Pending Org Review', value: 'Kaveri Cloud Mobility', tone: 'blue' },
        { label: 'Automated Blacklisting', value: 'Disabled by Policy', tone: 'slate' },
      ],
    },
  ];

  const activeShowcase =
    roleShowcases.find((item) => item.key === activeRoleTab) || roleShowcases[0];
  const activeStep = WORKFLOW_STEPS[activeStepIdx] || WORKFLOW_STEPS[0];

  const handleRoleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = roleShowcases.findIndex((item) => item.key === activeRoleTab);
    const nextIndex = getNextTabIndex(e.key, currentIndex < 0 ? 0 : currentIndex, roleShowcases.length);
    if (nextIndex === null) return;
    e.preventDefault();
    const target = roleShowcases[nextIndex];
    if (target) {
      setActiveRoleTab(target.key);
      roleTabRefs.current[nextIndex]?.focus();
    }
  };

  const handlePublicVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode.trim()) return;
    setVerifyLoading(true);
    setVerifyError(null);
    try {
      const result = await apiRequest<PublicVerifyResult>(
        `/api/public/verify/${encodeURIComponent(verifyCode.trim())}`
      );
      setVerifyResult(result);
    } catch (err) {
      setVerifyResult(null);
      setVerifyError(err instanceof Error ? err.message : 'Verification lookup failed.');
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regEmail.includes('@')) {
      setRegError('Please enter your full name and a valid email address.');
      return;
    }
    setRegBusy(true);
    setRegError(null);
    try {
      await onRegisterCandidate(regName, regEmail, regHeadline);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setRegBusy(false);
    }
  };

  return (
    <div className="min-h-screen trust-ambient-bg text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 with frosted glass */}
      <header className="sticky top-0 z-30 glass-nav border-b border-slate-200/75">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-3.5">
          <a
            href="#top"
            className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <path
                d="M12 2.5L4.5 5.8V11.6C4.5 16.5 7.7 20.9 12 22C16.3 20.9 19.5 16.5 19.5 11.6V5.8L12 2.5Z"
                fill="#2563EB"
                fillOpacity="0.12"
                stroke="#2563EB"
                strokeWidth="1.75"
              />
              <path
                d="M9 12.2L11 14.2L15.2 9.8"
                stroke="#1E3A6E"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>OFRION</span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#solutions"
              className="hover:text-[#1e3a6e] transition-colors whitespace-nowrap shrink-0"
            >
              Solutions
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#1e3a6e] transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#ecosystem-impact"
              className="hover:text-[#1e3a6e] transition-colors whitespace-nowrap shrink-0"
            >
              Impact
            </a>
            <a
              href="#public-verifier"
              className="hover:text-[#1e3a6e] transition-colors whitespace-nowrap shrink-0"
            >
              Verify Offer
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onEnterWorkspace('user-aarav', 'candidate')}
              className="hidden sm:inline-flex items-center rounded-lg border border-slate-200/80 bg-white/80 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-white hover:text-[#1e3a6e] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Demo
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('signin')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-4 py-2 text-sm font-medium text-white hover:bg-[#162d57] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Split — minimal luminous glassmorphism */}
        <section className="mx-auto max-w-7xl px-6 pt-12 pb-12 lg:pt-16 lg:pb-16">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#1e3a6e]">
                <ShieldCheck className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
                <span>OFRION · Cryptographic Offer Trust &amp; Career Studio</span>
              </div>

              <h1 className="text-4xl lg:text-[50px] font-bold tracking-tight text-slate-900 leading-[1.08] [text-wrap:balance]">
                Hire &amp; Accept Offers{' '}
                <span className="text-[#1e3a6e]">Impossible to Fake.</span>
              </h1>

              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Tamper-proof ECDSA P-256 signed offers, selective-disclosure OfferProofs, ATS
                Resume Studio, and live AI interview practice in one quiet workspace.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a6e] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#162d57] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Create Account / Sign In
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a
                  href="#public-verifier"
                  className="inline-flex items-center gap-2 rounded-lg glass-subtle px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-white transition-colors whitespace-nowrap shrink-0"
                >
                  Verify an Offer Code
                </a>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-200/80 text-xs text-slate-700">
                <div className="flex items-center gap-2">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  </span>
                  <span className="font-medium leading-tight">Prevent Fake Offers</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  </span>
                  <span className="font-medium leading-tight">Instant Verification</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  </span>
                  <span className="font-medium leading-tight">Private CTC Proof</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  </span>
                  <span className="font-medium leading-tight">Human-Reviewed</span>
                </div>
              </div>
            </div>

            {/* Right: TrustSense Before vs Verified Glass Comparison Visual */}
            <div className="lg:col-span-6">
              <div className="glass-panel rounded-2xl p-5 sm:p-6">
                <div className="grid grid-cols-1 sm:grid-cols-11 gap-3 items-stretch">
                  {/* Left: Standard Editable PDF */}
                  <div className="sm:col-span-5 flex flex-col">
                    <div className="text-center mb-2.5">
                      <p className="text-[11px] font-semibold tracking-wide text-red-700">
                        STANDARD PDF
                      </p>
                      <p className="text-[11px] text-slate-500">Easy to edit in PDF / Word</p>
                    </div>
                    <div className="relative flex-1 rounded-xl border border-red-200/70 bg-white/85 p-4 text-[11px] text-slate-700 flex flex-col justify-between">
                      <div>
                        <p className="font-bold text-slate-900 tracking-tight">OFFER LETTER</p>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Acme FinTech · Bengaluru
                        </p>
                        <div className="mt-3 space-y-1.5 text-[10.5px] leading-relaxed text-slate-600">
                          <p>Dear Aarav Mehta,</p>
                          <p>Role: Senior Frontend Engineer</p>
                          <p className="font-mono text-red-700 font-semibold">
                            Total CTC: ₹28,50,000 ?
                          </p>
                        </div>
                      </div>
                      <div className="mt-4 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[10px] text-red-700">
                        <span className="font-semibold">UNVERIFIED FILE</span>
                        <span className="font-mono">No Signature</span>
                      </div>
                    </div>
                  </div>

                  {/* Center Flow Indicator */}
                  <div className="sm:col-span-1 flex items-center justify-center py-1">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-blue-600">
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </div>
                  </div>

                  {/* Right: OFRION Verified */}
                  <div className="sm:col-span-5 flex flex-col">
                    <div className="text-center mb-2.5">
                      <p className="text-[11px] font-semibold tracking-wide text-emerald-700">
                        OFRION VERIFIED
                      </p>
                      <p className="text-[11px] text-slate-500">Tamper-proof &amp; P-256 signed</p>
                    </div>
                    <div className="flex-1 rounded-xl border border-emerald-200/80 bg-white/95 p-4 text-[11px] text-slate-700 flex flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="inline-flex items-center gap-1 text-emerald-700 font-bold text-[11px]">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>VERIFIED</span>
                          </div>
                          <p className="mt-1 font-semibold text-slate-900">
                            Acme FinTech India
                          </p>
                          <p className="text-[10px] text-slate-500">Senior Frontend Engineer</p>
                        </div>
                        {/* Crisp inline SVG Verification QR pattern */}
                        <svg
                          width="36"
                          height="36"
                          viewBox="0 0 36 36"
                          fill="none"
                          aria-label="Offer verification matrix"
                          className="shrink-0 rounded border border-slate-200 p-0.5 bg-white"
                        >
                          <rect x="2" y="2" width="10" height="10" stroke="#0F172A" strokeWidth="2" />
                          <rect x="5" y="5" width="4" height="4" fill="#2563EB" />
                          <rect x="24" y="2" width="10" height="10" stroke="#0F172A" strokeWidth="2" />
                          <rect x="27" y="5" width="4" height="4" fill="#0F172A" />
                          <rect x="2" y="24" width="10" height="10" stroke="#0F172A" strokeWidth="2" />
                          <rect x="5" y="27" width="4" height="4" fill="#0F172A" />
                          <rect x="16" y="4" width="4" height="4" fill="#0F172A" />
                          <rect x="16" y="14" width="6" height="6" fill="#2563EB" />
                          <rect x="25" y="17" width="4" height="4" fill="#0F172A" />
                          <rect x="16" y="25" width="5" height="5" fill="#0F172A" />
                          <rect x="25" y="26" width="8" height="7" fill="#0F172A" />
                        </svg>
                      </div>

                      <dl className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 text-[10.5px]">
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Offer ID</dt>
                          <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                            OFF-2026-ACME-4092
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Band Shared</dt>
                          <dd className="font-medium text-blue-700">₹20L – ₹25L CTC Band</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Exact CTC</dt>
                          <dd className="inline-flex items-center gap-1 text-slate-500">
                            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>Private to Holder</span>
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                </div>

                {/* Quiet bottom metric strip */}
                <div className="mt-4 pt-3 border-t border-slate-200/70 grid grid-cols-3 gap-3 text-center sm:text-left">
                  <div>
                    <p className="text-[11px] text-slate-500">Verified Employers</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {bootstrap?.stats.verifiedOrgsCount ?? 2} Active Orgs
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Signed Offers</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {bootstrap?.stats.verifiedOffersCount ?? 1} Authoritative
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">OfferProof Verifications</p>
                    <p className="text-sm font-bold text-blue-700 tabular-nums">
                      {bootstrap?.stats.proofsVerifiedCount ?? 0} Verified
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Role Showcase */}
        <section id="solutions" className="border-t border-slate-200/70 py-14">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold tracking-wider text-[#1e3a6e] uppercase">
                Unified Trust Network
              </p>
              <h2 className="mt-2 text-2xl lg:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                Whatever your role, <span className="text-[#1e3a6e]">OFRION</span> has you
                covered
              </h2>
              <p className="mt-2.5 text-sm text-slate-600">
                Switch between all live stakeholder portals in one click—from student resume prep to
                cross-company cryptographic offer verification.
              </p>
            </div>

            {/* Frosted Glass Segmented Role Bar */}
            <div className="mt-7 flex justify-center">
              <div
                role="tablist"
                aria-label="Stakeholder portals"
                onKeyDown={handleRoleTabKeyDown}
                className="glass-panel inline-flex flex-wrap justify-center gap-1 rounded-xl p-1.5"
              >
                {roleShowcases.map((item, idx) => {
                  const isActive = item.key === activeRoleTab;
                  return (
                    <button
                      ref={(el) => {
                        roleTabRefs.current[idx] = el;
                      }}
                      id={`role-tab-${item.key}`}
                      key={item.key}
                      type="button"
                      role="tab"
                      tabIndex={isActive ? 0 : -1}
                      aria-selected={isActive}
                      aria-controls={`role-panel-${item.key}`}
                      onClick={() => setActiveRoleTab(item.key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                      }`}
                    >
                      {item.key === 'candidate' && (
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {item.key === 'hr' && <Users className="h-3.5 w-3.5" aria-hidden="true" />}
                      {item.key === 'verifier' && (
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {item.key === 'company_admin' && (
                        <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {item.key === 'platform_admin' && (
                        <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{item.tabLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Single Airy Frosted Glass Showcase Card */}
            <div
              id={`role-panel-${activeShowcase.key}`}
              role="tabpanel"
              aria-labelledby={`role-tab-${activeShowcase.key}`}
              className="mt-6 glass-panel rounded-2xl p-6 lg:p-8 grid grid-cols-1 gap-8 lg:grid-cols-12 items-center"
            >
              <div className="lg:col-span-6 space-y-4">
                <div className="flex items-center gap-3">
                  {activeShowcase.avatarUrl ? (
                    <img
                      src={activeShowcase.avatarUrl}
                      alt={activeShowcase.personaName}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-full object-cover border border-slate-200"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-blue-700">
                      <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {activeShowcase.personaName}
                    </p>
                    <p className="text-xs text-slate-500">{activeShowcase.personaSubtitle}</p>
                  </div>
                </div>

                <h3 className="text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                  {activeShowcase.headline}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {activeShowcase.description}
                </p>

                <ul className="space-y-2 pt-1 text-xs text-slate-700">
                  {activeShowcase.highlights.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <CheckCircle2
                        className="h-4 w-4 text-blue-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace(activeShowcase.userId, activeShowcase.role)}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{activeShowcase.buttonLabel}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="rounded-xl border border-slate-200/80 bg-white/85 p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <p className="text-xs font-semibold text-slate-900">
                      {activeShowcase.ledgerTitle}
                    </p>
                    <span className="text-[11px] font-mono text-slate-500">Live Seed Data</span>
                  </div>

                  <div className="space-y-2.5">
                    {activeShowcase.ledgerRows.map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between gap-4 rounded-lg border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-xs"
                      >
                        <span className="text-slate-600">{row.label}</span>
                        <span
                          className={`font-semibold tabular-nums ${
                            row.tone === 'emerald'
                              ? 'text-emerald-700'
                              : row.tone === 'blue'
                              ? 'text-blue-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Direct 1-Click Portal Shortcuts */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 text-xs">
              <span className="text-slate-500 mr-1">Quick portal launch:</span>
              <button
                type="button"
                onClick={() => onEnterWorkspace('user-aarav', 'candidate')}
                className="glass-subtle rounded-lg px-3 py-1.5 font-medium text-slate-800 hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
              >
                Aarav Mehta · Candidate
              </button>
              <button
                type="button"
                onClick={() => onEnterWorkspace('user-priya', 'hr')}
                className="glass-subtle rounded-lg px-3 py-1.5 font-medium text-slate-800 hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
              >
                Priya Nair · Issuer HR
              </button>
              <button
                type="button"
                onClick={() => onEnterWorkspace('user-vikram', 'hr')}
                className="glass-subtle rounded-lg px-3 py-1.5 font-medium text-slate-800 hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
              >
                Vikram Rao · Verifier HR
              </button>
              <button
                type="button"
                onClick={() => onEnterWorkspace('user-rohan', 'company_admin')}
                className="glass-subtle rounded-lg px-3 py-1.5 font-medium text-slate-800 hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
              >
                Rohan Deshmukh · Company Admin
              </button>
              <button
                type="button"
                onClick={() => onEnterWorkspace('user-ananya', 'platform_admin')}
                className="glass-subtle rounded-lg px-3 py-1.5 font-medium text-slate-800 hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
              >
                Ananya Iyer · Platform Admin
              </button>
            </div>
          </div>
        </section>

        {/* Interactive 5-Step Engine Walkthrough (TrustSense style) */}
        <section id="how-it-works" className="border-t border-slate-200/70 py-14">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-wider text-blue-600 uppercase">
                OfferIntegrity &amp; OfferProof Architecture
              </p>
              <h2 className="mt-1.5 text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
                Transform hiring trust from resume prep to verified offers
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              <div className="lg:col-span-4 space-y-1.5">
                {WORKFLOW_STEPS.map((step, idx) => {
                  const isActive = idx === activeStepIdx;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => setActiveStepIdx(idx)}
                      className={`w-full text-left rounded-xl px-4 py-3 text-xs font-semibold transition-colors cursor-pointer flex items-center justify-between ${
                        isActive
                          ? 'glass-panel text-blue-700 border-blue-200'
                          : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
                      }`}
                    >
                      <span>{step.num}</span>
                      <ArrowRight
                        className={`h-3.5 w-3.5 ${isActive ? 'text-blue-600' : 'text-slate-500'}`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>

              <div
                id="offer-proof"
                className="lg:col-span-8 glass-panel rounded-2xl p-6 lg:p-7 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                    <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                    <span>{activeStep.detailLabel}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onEnterWorkspace(
                        activeStepIdx === 4 ? 'user-vikram' : 'user-priya',
                        'hr'
                      )
                    }
                    className="text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    {activeStepIdx === 4 ? 'Open OfferProof Verifier →' : 'Open HR Console →'}
                  </button>
                </div>

                <div>
                  <h3 className="text-xl lg:text-2xl font-bold text-slate-900 [text-wrap:balance]">
                    {activeStep.title}
                  </h3>
                  <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                    {activeStep.summary}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
                  {activeStep.bullets.map((bullet, bIdx) => (
                    <div
                      key={bIdx}
                      className="rounded-xl border border-slate-200/70 bg-white/70 p-3.5 text-xs text-slate-700 leading-relaxed"
                    >
                      {bullet}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Highlighted Core Solution, Innovations & Ecosystem Impact */}
        <section id="ecosystem-impact" className="border-t border-slate-200/70 py-14">
          <div className="mx-auto max-w-7xl px-6 space-y-8">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold tracking-wider text-[#1e3a6e] uppercase">
                Why OFRION Matters
              </p>
              <h2 className="mt-1.5 text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                Complete Offer Verification, AI Readiness &amp; Accountable Ecosystem Impact
              </h2>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Designed to protect candidates, campus placement cells, and HR teams from forged
                letters while streamlining career preparation in one unified workspace.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Highlight 1: Complete Workflow */}
              <div className="glass-panel rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
                  <span>01. Complete Verification Workflow</span>
                </div>
                <ul className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
                  <li>Role-based dashboards for Candidates, HR, Companies &amp; Administrators</li>
                  <li>Offer-letter upload verification, verified offer tracking &amp; transparency</li>
                  <li>Evidence-backed fraud reporting, restricted blacklist &amp; fair appeal review</li>
                  <li>Server-isolated KMS vault keeping sensitive offer &amp; key assets secure</li>
                </ul>
              </div>

              {/* Highlight 2: Built-In Innovations & Career Tools */}
              <div className="glass-panel rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
                  <KeyRound className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
                  <span>02. Built-In AI &amp; Ledger Innovations</span>
                </div>
                <ul className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
                  <li>AI offer-letter fraud detection with OCR salary &amp; field extraction</li>
                  <li>ECDSA P-256 signatures paired with a SHA-256 hash-chain verification ledger</li>
                  <li>Automated duplicate offer detection &amp; recruitment compensation analytics</li>
                  <li>Extra candidate suite: ATS Resume Builder &amp; AI Live Interview Practicer</li>
                </ul>
              </div>

              {/* Highlight 3: Ecosystem & Campus Impact */}
              <div className="glass-highlight rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-sm font-bold text-[#1e3a6e]">
                  <Scale className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
                  <span>03. Ecosystem &amp; Campus Impact</span>
                </div>
                <ul className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
                  <li>Builds verifiable trust between candidates, recruiters &amp; hiring teams</li>
                  <li>Reduces fake offer letters and compensation-tampering recruitment fraud</li>
                  <li>Improves transparency in campus placements and empowers better career choices</li>
                  <li>Establishes a reliable, human-governed and accountable hiring ecosystem</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Public Verifier + Candidate Registration */}
        <section id="public-verifier" className="border-t border-slate-200/70 py-14">
          <div className="mx-auto max-w-7xl px-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 glass-panel rounded-2xl p-6 sm:p-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1e3a6e]">
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>Public Minimal Status Lookup</span>
              </div>
              <h3 className="mt-2 text-xl font-bold text-slate-900">
                Verify an Offer Code Authenticity Status
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Confirm whether an OFRION identifier was issued by a verified employer without
                exposing candidate identity or compensation figures.
              </p>

              <form onSubmit={handlePublicVerify} className="mt-5 flex flex-col sm:flex-row gap-3">
                <label htmlFor="public-offer-code" className="sr-only">
                  Offer identifier code
                </label>
                <input
                  id="public-offer-code"
                  type="text"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="e.g. OFF-2026-ACME-4092"
                  className="flex-1 rounded-lg border border-slate-300/90 bg-white/90 px-4 py-2.5 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={verifyLoading}
                  className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {verifyLoading ? 'Checking...' : 'Check Status'}
                </button>
              </form>

              {verifyError && (
                <p className="mt-4 text-sm text-red-700" role="alert">
                  {verifyError}
                </p>
              )}

              {verifyResult && (
                <div role="status" className="mt-5 rounded-xl border border-slate-200/80 bg-white/90 p-5">
                  {verifyResult.found ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm">
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          <span>Authoritative Issuer Record Found</span>
                        </div>
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          {verifyResult.offerCode} · v{verifyResult.currentVersion}
                        </span>
                      </div>
                      <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 pt-2 border-t border-slate-100">
                        <div>
                          <dt className="text-slate-500">Issuing Company</dt>
                          <dd className="mt-0.5 font-medium text-slate-900">
                            {verifyResult.issuerOrganization}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Role</dt>
                          <dd className="mt-0.5 font-medium text-slate-900">
                            {verifyResult.jobTitle}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Integrity Status</dt>
                          <dd className="mt-0.5 font-medium text-emerald-700">
                            {verifyResult.integrityStatus}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Issue Date</dt>
                          <dd className="mt-0.5 font-mono text-slate-900 tabular-nums">
                            {verifyResult.issueDate}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Signing Key Status</dt>
                          <dd className="mt-0.5 font-mono text-slate-900">
                            {verifyResult.keyStatus}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Document SHA-256</dt>
                          <dd className="mt-0.5 font-mono text-slate-900">
                            {verifyResult.documentSha256Prefix}
                          </dd>
                        </div>
                      </dl>
                      <p className="flex items-start gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100">
                        <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{verifyResult.privacyNotice}</span>
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm text-amber-800">{verifyResult.message}</p>
                  )}
                </div>
              )}
            </div>

            {/* New Candidate Quick Registration */}
            <div className="lg:col-span-5 glass-panel rounded-2xl p-6 sm:p-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
                <span>Candidate Onboarding</span>
              </div>
              <h3 className="mt-2 text-xl font-bold text-slate-900">
                Create a Fresh Candidate Account
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Generates a dedicated ECDSA P-256 holder key and opens Career Studio immediately.
              </p>

              <form onSubmit={handleRegisterSubmit} className="mt-5 space-y-3.5">
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700">
                    Full Name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="e.g. Diya Sharma"
                    className="mt-1 w-full rounded-lg border border-slate-300/90 bg-white/90 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700">
                    Email Address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="diya.sharma@example.in"
                    className="mt-1 w-full rounded-lg border border-slate-300/90 bg-white/90 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="reg-role" className="block text-xs font-medium text-slate-700">
                    Target Job Title
                  </label>
                  <input
                    id="reg-role"
                    type="text"
                    value={regHeadline}
                    onChange={(e) => setRegHeadline(e.target.value)}
                    placeholder="Backend Engineer · Node.js & Go"
                    className="mt-1 w-full rounded-lg border border-slate-300/90 bg-white/90 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                {regError && (
                  <p className="text-xs text-red-700" role="alert">
                    {regError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={regBusy}
                  className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {regBusy ? 'Provisioning Holder Keys...' : 'Create Candidate Profile'}
                </button>
              </form>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/70 bg-white/60 backdrop-blur-md py-7">
        <div className="mx-auto max-w-7xl px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
            <span className="font-semibold text-slate-800">OFRION</span>
            <span aria-hidden="true">·</span>
            <span>Prepare Smarter. Hire Better. Trust Every Offer.</span>
          </div>
          <p>
            Labelled test organizations with server-side ECDSA P-256 verification and DPDP
            privacy-by-design.
          </p>
        </div>
      </footer>
    </div>
  );
};
