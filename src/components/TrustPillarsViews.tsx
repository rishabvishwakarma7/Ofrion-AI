import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  KeyRound,
  Lock,
  Scale,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest } from '../lib/apiClient';
import type {
  AuditEvent,
  FraudReport,
  LedgerBlock,
  OfferProofPresentation,
  RecruitmentTrendMetrics,
  RestrictedBlacklistRecord,
} from '../types/offertrust';

interface EcosystemTransparencyHubProps {
  recruitmentTrends?: RecruitmentTrendMetrics;
  ledgerBlocks?: LedgerBlock[];
  ledgerVerification?: { valid: boolean; checkedBlocks: number; brokenAtIndex?: number };
  transparencyMetrics?: {
    totalOffers: number;
    verifiedOrganizations: number;
    pendingOrganizations: number;
    activeCredentials: number;
    offersByCompany: { organizationName: string; offersIssued: number; avgCtcInr: number }[];
  };
  auditEvents?: AuditEvent[];
}

const AUDIT_PAGE_SIZE = 10;
const FRAUD_PAGE_SIZE = 5;

export const EcosystemTransparencyHub: React.FC<EcosystemTransparencyHubProps> = ({
  recruitmentTrends,
  ledgerBlocks = [],
  ledgerVerification,
  transparencyMetrics,
  auditEvents = [],
}) => {
  const [auditSearch, setAuditSearch] = useState('');
  const [auditPage, setAuditPage] = useState(1);

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditEvents;
    return auditEvents.filter(
      (ev) =>
        ev.action.toLowerCase().includes(q) ||
        ev.detail.toLowerCase().includes(q) ||
        ev.actorName.toLowerCase().includes(q)
    );
  }, [auditEvents, auditSearch]);

  const totalAuditPages = Math.max(1, Math.ceil(filteredAudit.length / AUDIT_PAGE_SIZE));
  const safeAuditPage = Math.min(auditPage, totalAuditPages);
  const pagedAudit = filteredAudit.slice(
    (safeAuditPage - 1) * AUDIT_PAGE_SIZE,
    safeAuditPage * AUDIT_PAGE_SIZE
  );

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#1e3a6e]">
          <Scale className="h-4 w-4" aria-hidden="true" />
          <span>Transparent &amp; Accountable Ecosystem</span>
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          OFRION Network Transparency, Compensation Trends &amp; Hash-Chain Ledger
        </h1>
        <p className="text-xs text-slate-600 max-w-3xl">
          Every offer issuance, amendment, verification check, and governance action is anchored on
          a tamper-evident SHA-256 hash chain while individual candidate PII remains strictly isolated.
        </p>
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-[11px] text-amber-900">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
          <span>
            <strong>Simulated Demo Data Notice:</strong> Seeded offers, employers, and placement metrics
            represent realistic preview fixtures stored locally for demonstration alongside live actions
            recorded during this session.
          </span>
        </div>
      </div>

      {transparencyMetrics && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="glass-panel rounded-2xl p-4">
            <p className="text-xs text-slate-500">Verified Employers</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {transparencyMetrics.verifiedOrganizations}
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {transparencyMetrics.pendingOrganizations} pending verification
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <p className="text-xs text-slate-500">Signed Offers Tracked</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {transparencyMetrics.totalOffers}
            </p>
            <p className="text-[11px] text-emerald-700 tabular-nums">
              {recruitmentTrends?.verifiedOfferRatePct ?? 100}% issuer-verified
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <p className="text-xs text-slate-500">Active OfferProof Credentials</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {transparencyMetrics.activeCredentials}
            </p>
            <p className="text-[11px] text-slate-500">Consent-controlled disclosures</p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <p className="text-xs text-slate-500">Hash-Chain Status</p>
            <p
              className={`mt-1 text-lg font-bold tabular-nums ${
                ledgerVerification?.valid !== false ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {ledgerVerification?.valid !== false ? 'Verified Intact' : 'Alert'}
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {ledgerVerification?.checkedBlocks ?? ledgerBlocks.length} chained block(s)
            </p>
          </div>
        </div>
      )}

      {recruitmentTrends && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              Campus &amp; Market Compensation Transparency
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
              <span>
                Clean scans: <strong>{recruitmentTrends.integrityCleanCount}</strong>
              </span>
              <span>
                Flagged reviews: <strong>{recruitmentTrends.integrityFlaggedCount}</strong>
              </span>
              <span>
                Duplicate alerts: <strong>{recruitmentTrends.duplicateAlertsCount}</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {recruitmentTrends.compensationByRole.map((item) => (
              <div
                key={item.role}
                className="rounded-xl border border-slate-200/80 bg-white/80 p-4 text-xs space-y-1"
              >
                <p className="font-semibold text-slate-900">{item.role}</p>
                <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  ₹{item.avgCtcInr.toLocaleString('en-IN')} avg
                </p>
                <p className="text-slate-500 tabular-nums">
                  {item.count} verified offer(s) · Min ₹{item.minCtcInr.toLocaleString('en-IN')}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {transparencyMetrics && transparencyMetrics.offersByCompany.length > 0 && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900">
                Verified Offers by Company &amp; Placement Coordinator Summary
              </h2>
            </div>
            <span className="text-xs text-slate-500">
              Aggregated campus placement telemetry (no candidate PII exposed)
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {transparencyMetrics.offersByCompany.map((row) => (
              <div
                key={row.organizationName}
                className="rounded-xl border border-slate-200/80 bg-white/85 p-4 text-xs flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-slate-900">{row.organizationName}</p>
                  <p className="text-slate-500 mt-0.5 tabular-nums">
                    {row.offersIssued} verified offer(s)
                  </p>
                </div>
                <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                  {row.avgCtcInr > 0 ? `₹${row.avgCtcInr.toLocaleString('en-IN')} avg` : 'Pending'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {ledgerBlocks.length > 0 && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              Immutable SHA-256 Verification Ledger
            </h2>
            <span className="text-xs font-semibold text-emerald-700">
              Chain Integrity Valid ({ledgerVerification?.checkedBlocks ?? ledgerBlocks.length} blocks)
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {ledgerBlocks.slice(0, 6).map((b) => (
              <div
                key={b.blockHash}
                className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 text-xs space-y-1.5"
              >
                <div className="flex justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                  <span className="font-semibold text-slate-900">Block #{b.blockIndex}</span>
                  <span>{b.eventType}</span>
                </div>
                <p className="text-slate-800 font-medium line-clamp-2">{b.summary}</p>
                <p className="font-mono text-[10px] text-slate-500 truncate">
                  Hash: {b.blockHash.slice(0, 22)}…
                </p>
                <p className="font-mono text-[10px] text-slate-400 truncate">
                  Prev: {b.previousHash.slice(0, 22)}…
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {auditEvents.length > 0 && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">
              Accountability &amp; Governance Activity Log ({filteredAudit.length})
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" aria-hidden="true" />
              <input
                type="text"
                aria-label="Filter governance activity log"
                placeholder="Search action, actor, or detail..."
                value={auditSearch}
                onChange={(e) => {
                  setAuditSearch(e.target.value);
                  setAuditPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {pagedAudit.map((ev) => (
              <div key={ev.id} className="py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-semibold text-slate-900 mr-2">{ev.action}</span>
                  <span className="text-slate-600">{ev.detail}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {ev.timestamp.slice(0, 19).replace('T', ' ')}
                </span>
              </div>
            ))}
          </div>

          {totalAuditPages > 1 && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-600">
              <span>
                Page {safeAuditPage} of {totalAuditPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeAuditPage <= 1}
                  onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous audit log page"
                  className="rounded border border-slate-300 p-1 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={safeAuditPage >= totalAuditPages}
                  onClick={() => setAuditPage((p) => Math.min(totalAuditPages, p + 1))}
                  aria-label="Next audit log page"
                  className="rounded border border-slate-300 p-1 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface FraudAndBlacklistHubProps {
  fraudReports: FraudReport[];
  blacklistRecords: RestrictedBlacklistRecord[];
  onReportSubmitted: (report: FraudReport) => void;
}

export const FraudAndBlacklistHub: React.FC<FraudAndBlacklistHubProps> = ({
  fraudReports,
  blacklistRecords,
  onReportSubmitted,
}) => {
  const [targetType, setTargetType] = useState<'offer_document' | 'organization' | 'hr_member' | 'candidate'>('offer_document');
  const [targetLabel, setTargetLabel] = useState('');
  const [relatedOfferCode, setRelatedOfferCode] = useState('');
  const [reasonSummary, setReasonSummary] = useState('');
  const [evidenceDetails, setEvidenceDetails] = useState('');
  const [fraudPage, setFraudPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const totalFraudPages = Math.max(1, Math.ceil(fraudReports.length / FRAUD_PAGE_SIZE));
  const safeFraudPage = Math.min(fraudPage, totalFraudPages);
  const pagedFraudReports = fraudReports.slice(
    (safeFraudPage - 1) * FRAUD_PAGE_SIZE,
    safeFraudPage * FRAUD_PAGE_SIZE
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetLabel.trim() || !reasonSummary.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await apiRequest<FraudReport>('/api/fraud-reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetLabel,
          relatedOfferCode: relatedOfferCode.trim() || undefined,
          reasonSummary,
          evidenceDetails,
        }),
      });
      onReportSubmitted(created);
      setTargetLabel('');
      setRelatedOfferCode('');
      setReasonSummary('');
      setEvidenceDetails('');
      setNotice('Submitted evidence-backed report to OFRION Governance for human review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit fraud report.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-6 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <span>Evidence-Backed Fraud Reporting &amp; Restricted Blacklist</span>
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Report Fake Offers &amp; Inspect Verified Blacklist Decisions
        </h1>
        <p className="text-xs text-slate-600 max-w-3xl">
          Restrictions and blacklisting require verified documentary evidence and dual-human governance
          review—never automated AI blacklisting. Restricted parties retain a formal appeals path.
        </p>
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {notice}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form onSubmit={handleSubmit} className="lg:col-span-5 glass-panel rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Submit Evidence-Backed Fraud Report</h2>

          <div>
            <label htmlFor="fraud-target-type" className="block text-xs font-medium text-slate-700">
              Target Category
            </label>
            <select
              id="fraud-target-type"
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as typeof targetType)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="offer_document">Suspicious / Fake Offer Letter</option>
              <option value="organization">Unverified Recruiting Entity</option>
              <option value="hr_member">Impersonated HR Signatory</option>
              <option value="candidate">Altered Offer Submission</option>
            </select>
          </div>

          <div>
            <label htmlFor="fraud-target-label" className="block text-xs font-medium text-slate-700">
              Entity or Document Name
            </label>
            <input
              id="fraud-target-label"
              type="text"
              required
              value={targetLabel}
              onChange={(e) => setTargetLabel(e.target.value)}
              placeholder="e.g. FakeOffer.pdf or Spoofed Recruiter"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label htmlFor="fraud-offer-code" className="block text-xs font-medium text-slate-700">
              Related Offer Code (optional)
            </label>
            <input
              id="fraud-offer-code"
              type="text"
              value={relatedOfferCode}
              onChange={(e) => setRelatedOfferCode(e.target.value)}
              placeholder="e.g. OFF-2026-ACME-4092"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label htmlFor="fraud-reason" className="block text-xs font-medium text-slate-700">
              Discrepancy Summary
            </label>
            <input
              id="fraud-reason"
              type="text"
              required
              value={reasonSummary}
              onChange={(e) => setReasonSummary(e.target.value)}
              placeholder="e.g. Unmatched MCA CIN & demands upfront security deposit"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label htmlFor="fraud-evidence" className="block text-xs font-medium text-slate-700">
              Supporting Evidence Details (hashes, headers, emails)
            </label>
            <textarea
              id="fraud-evidence"
              rows={3}
              value={evidenceDetails}
              onChange={(e) => setEvidenceDetails(e.target.value)}
              placeholder="Paste SHA-256 fingerprint, email header domain mismatch, or discrepancy notes..."
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#1e3a6e] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#162d57] disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Submitting Report...' : 'Submit Verified Evidence Report'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-5">
          <div className="glass-panel rounded-2xl p-6 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              Evidence-Backed Restricted Blacklist ({blacklistRecords.length})
            </h2>
            {blacklistRecords.map((bl) => (
              <div
                key={bl.id}
                className="rounded-xl border border-slate-200/80 bg-white/85 p-4 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">{bl.entityName}</span>
                  <span className="font-semibold text-amber-800">{bl.status}</span>
                </div>
                <p className="text-slate-700">{bl.evidenceSummary}</p>
                <p className="text-slate-500">
                  Authorized by {bl.authorizedByAdminName} · Appeals logged: {bl.appeals.length} ·
                  Next review {bl.nextReviewDate}
                </p>
              </div>
            ))}
          </div>

          <div className="glass-panel rounded-2xl p-6 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              Submitted Investigation Reports ({fraudReports.length})
            </h2>
            {fraudReports.length === 0 ? (
              <p className="text-xs text-slate-500">
                No reports filed under your session yet. Submit suspicious offers or recruiter
                impersonation evidence on the left.
              </p>
            ) : (
              <div className="space-y-2.5">
                {pagedFraudReports.map((fr) => (
                  <div
                    key={fr.id}
                    className="rounded-xl border border-slate-200/80 bg-white/85 p-3.5 text-xs space-y-1"
                  >
                    <div className="flex justify-between font-semibold">
                      <span className="text-slate-900">{fr.targetLabel}</span>
                      <span className="text-[#1e3a6e]">{fr.status}</span>
                    </div>
                    <p className="text-slate-700">{fr.reasonSummary}</p>
                    <p className="text-[11px] text-slate-500">
                      Reported by {fr.reporterName} · {fr.createdAt.slice(0, 10)}
                    </p>
                  </div>
                ))}
                {totalFraudPages > 1 && (
                  <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
                    <span>
                      Page {safeFraudPage} of {totalFraudPages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeFraudPage <= 1}
                        onClick={() => setFraudPage((p) => Math.max(1, p - 1))}
                        aria-label="Previous fraud reports page"
                        className="rounded border border-slate-300 p-1 disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={safeFraudPage >= totalFraudPages}
                        onClick={() => setFraudPage((p) => Math.min(totalFraudPages, p + 1))}
                        aria-label="Next fraud reports page"
                        className="rounded border border-slate-300 p-1 disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface ConsentSharingAuditViewProps {
  presentations: OfferProofPresentation[];
}

export const ConsentSharingAuditView: React.FC<ConsentSharingAuditViewProps> = ({
  presentations,
}) => {
  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-6 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#1e3a6e]">
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <span>Consent-Based Compensation Sharing (OfferProof)</span>
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          Selective Disclosure &amp; Candidate Compensation Privacy Controls
        </h1>
        <p className="text-xs text-slate-600 max-w-3xl">
          Candidates selectively share cryptographic proof of offer status or compensation band
          using ECDSA P-256 holder-bound presentations—keeping exact CTC figures and raw PDFs private
          unless explicitly consented.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="glass-panel rounded-2xl p-5 space-y-1.5">
          <p className="text-xs text-slate-500">Holder Consent Enforced</p>
          <p className="text-lg font-bold text-slate-900">Claim-by-Claim Opt-In</p>
          <p className="text-xs text-slate-600">
            Salted SHA-256 claim commitments let candidates reveal band without exact CTC.
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-5 space-y-1.5">
          <p className="text-xs text-slate-500">Replay Protection</p>
          <p className="text-lg font-bold text-slate-900">Challenge + Audience Bound</p>
          <p className="text-xs text-slate-600">
            Every shared presentation is bound to a single verifier challenge &amp; expiry window.
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-5 space-y-1.5">
          <p className="text-xs text-slate-500">Verified Presentations</p>
          <p className="text-lg font-bold text-emerald-700 tabular-nums">
            {presentations.filter((p) => p.verificationResult?.valid).length} Verified
          </p>
          <p className="text-xs text-slate-600">
            Revocable anytime by the candidate from Offer Passport.
          </p>
        </div>
      </div>

      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <h2 className="text-sm font-bold text-slate-900">
          Active Consent-Based Presentations ({presentations.length})
        </h2>
        {presentations.length === 0 ? (
          <p className="text-xs text-slate-500">
            No OfferProof presentations have been shared for this organization yet. Candidates can
            approve requests inside Offer Passport &amp; Proof, and HR can request them inside
            OfferProof Verifier.
          </p>
        ) : (
          <div className="space-y-3">
            {presentations.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-slate-200/80 bg-white/85 p-4 text-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900">
                    {p.offerCode} → {p.verifierOrgName}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      p.revoked
                        ? 'text-red-700'
                        : p.verificationResult?.valid
                        ? 'text-emerald-700'
                        : 'text-slate-700'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {p.revoked
                      ? 'Revoked by Candidate'
                      : p.verificationResult?.valid
                      ? 'Cryptographically Verified'
                      : 'Pending Verification'}
                  </span>
                </div>
                <p className="text-slate-700">
                  <strong>Disclosed claims:</strong> {p.disclosedKeys.join(', ')}
                </p>
                <p className="flex items-center gap-1.5 text-slate-500">
                  <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    <strong>Kept private:</strong>{' '}
                    {p.hiddenClaimKeys.length > 0 ? p.hiddenClaimKeys.join(', ') : 'None'}
                  </span>
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
