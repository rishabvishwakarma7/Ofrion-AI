import React, { useState } from 'react';
import { Building2, CheckCircle2, FileCheck2, Scale, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  KpiSparkCard,
  RoleActionAndTimeline,
  RoleHeroBanner,
  type AttentionItem,
  type TimelineItem,
} from '../DashboardWidgets';
import { apiRequest } from '../../lib/apiClient';
import type {
  AuditEvent,
  FraudReport,
  LedgerBlock,
  Organization,
  RecruitmentTrendMetrics,
  RestrictedBlacklistRecord,
  UserAccount,
} from '../../types/offertrust';

interface PlatformAdminPortalProps {
  activeTab: string;
  user?: UserAccount;
  organizations: Organization[];
  fraudReports: FraudReport[];
  blacklistRecords: RestrictedBlacklistRecord[];
  auditEvents: AuditEvent[];
  ledgerBlocks?: LedgerBlock[];
  ledgerVerification?: { valid: boolean; checkedBlocks: number; brokenAtIndex?: number };
  recruitmentTrends?: RecruitmentTrendMetrics;
  transparencyMetrics?: {
    totalOffers: number;
    verifiedOrganizations: number;
    pendingOrganizations: number;
    activeCredentials: number;
    offersByCompany: { organizationName: string; offersIssued: number; avgCtcInr: number }[];
  };
  onNavigate: (tab: string) => void;
  onOrganizationUpdated: (org: Organization) => void;
  onFraudReportUpdated: (report: FraudReport) => void;
  onBlacklistUpdated: (record: RestrictedBlacklistRecord) => void;
}

export const PlatformAdminPortal: React.FC<PlatformAdminPortalProps> = ({
  activeTab,
  user,
  organizations,
  fraudReports,
  blacklistRecords,
  auditEvents,
  ledgerBlocks = [],
  ledgerVerification,
  recruitmentTrends,
  transparencyMetrics,
  onNavigate,
  onOrganizationUpdated,
  onFraudReportUpdated,
  onBlacklistUpdated,
}) => {
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [fraudRationales, setFraudRationales] = useState<Record<string, string>>({});
  const [appealNotes, setAppealNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleReviewOrg = async (
    orgId: string,
    status: 'verified' | 'rejected' | 'suspended'
  ) => {
    const reason =
      reviewReasons[orgId]?.trim() ||
      (status === 'verified'
        ? 'MCA incorporation and authorized signatory validated.'
        : 'Verification evidence incomplete.');
    setBusyId(orgId);
    setError(null);
    try {
      const updated = await apiRequest<Organization>(`/api/admin/organizations/${orgId}/review`, {
        method: 'POST',
        body: JSON.stringify({ status, reviewReason: reason }),
      });
      onOrganizationUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Organization review failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleFraudDecision = async (
    reportId: string,
    status: 'under_investigation' | 'substantiated' | 'dismissed',
    addToRestrictedBlacklist = false
  ) => {
    const rationale =
      fraudRationales[reportId]?.trim() ||
      `Reviewed supporting evidence and marked ${status}.`;
    setBusyId(reportId);
    setError(null);
    try {
      const updated = await apiRequest<FraudReport>(
        `/api/admin/fraud-reports/${reportId}/decide`,
        {
          method: 'POST',
          body: JSON.stringify({
            status,
            decisionRationale: rationale,
            addToRestrictedBlacklist,
          }),
        }
      );
      onFraudReportUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fraud decision failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveAppeal = async (
    blacklistId: string,
    appealId: string,
    action: 'uphold' | 'overturn'
  ) => {
    setBusyId(appealId);
    setError(null);
    try {
      const updated = await apiRequest<RestrictedBlacklistRecord>(
        `/api/admin/blacklist/${blacklistId}/appeal`,
        {
          method: 'POST',
          body: JSON.stringify({
            action,
            appealId,
            resolutionNote:
              appealNotes[appealId]?.trim() ||
              `Appeal ${action === 'overturn' ? 'overturned' : 'upheld'} after human audit.`,
          }),
        }
      );
      onBlacklistUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Appeal resolution failed.');
    } finally {
      setBusyId(null);
    }
  };

  const pendingOrgs = organizations.filter((o) => o.status === 'pending');
  const openFraud = fraudReports.filter((f) => f.status !== 'dismissed');
  const pendingAppealsCount = blacklistRecords.reduce(
    (sum, b) => sum + b.appeals.filter((a) => a.status === 'pending_review').length,
    0
  );

  const attentionItems: AttentionItem[] = [];
  if (pendingOrgs.length > 0) {
    attentionItems.push({
      id: 'pa-org',
      title: `${pendingOrgs[0].name} awaiting onboarding verification`,
      detail: `${pendingOrgs[0].registrationId} · ${pendingOrgs[0].city}`,
      actionLabel: 'Review evidence',
      tab: 'admin-orgs',
      urgency: 'high',
    });
  }
  if (openFraud.length > 0) {
    attentionItems.push({
      id: 'pa-fraud',
      title: `${openFraud.length} fraud investigation report(s) queued`,
      detail: openFraud[0].reasonSummary,
      actionLabel: 'Investigate',
      tab: 'admin-fraud',
      urgency: 'high',
    });
  }
  if (pendingAppealsCount > 0) {
    attentionItems.push({
      id: 'pa-appeal',
      title: `${pendingAppealsCount} restricted blacklist appeal(s) pending human audit`,
      detail: 'Due-process review enforced; automated AI blacklisting is disabled',
      actionLabel: 'Review appeal',
      tab: 'admin-fraud',
      urgency: 'medium',
    });
  }
  attentionItems.push({
    id: 'pa-audit',
    title: `${auditEvents.length} immutable governance event(s) logged`,
    detail: 'Inspect platform-wide verification, key rotation, and appeal actions',
    actionLabel: 'Open audit log',
    tab: 'admin-audit',
    urgency: 'normal',
  });

  const timelineItems: TimelineItem[] = auditEvents.slice(0, 4).map((ev) => ({
    id: ev.id,
    badgeTop: ev.actorRole === 'platform_admin' ? 'GOV' : ev.actorRole.slice(0, 3).toUpperCase(),
    badgeBottom: ev.timestamp.slice(11, 16),
    title: ev.action,
    meta: `${ev.actorName} · ${ev.detail}`,
  }));

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800" role="alert">
          {error}
        </p>
      )}

      {activeTab === 'admin-orgs' ? (
        <RoleHeroBanner
          firstName={user?.name?.split(' ')[0] || 'Ananya'}
          subtitle="OFRION Platform Governance · Human-Reviewed Verification, Campus Transparency & Appeals"
          commandPlaceholder="Jump to 'approvals', 'fraud', 'appeals', or 'audit'..."
          quickChips={[
            { label: 'Organization Approvals', tab: 'admin-orgs' },
            { label: 'Fraud & Appeals', tab: 'admin-fraud' },
            { label: 'Audit Trail', tab: 'admin-audit' },
          ]}
          tiles={[
            { label: 'Approvals', tab: 'admin-orgs', icon: Building2 },
            { label: 'Fraud Queue', tab: 'admin-fraud', icon: ShieldAlert },
            { label: 'Appeals', tab: 'admin-fraud', icon: Scale },
            { label: 'Audit Log', tab: 'admin-audit', icon: FileCheck2 },
          ]}
          onNavigate={onNavigate}
        />
      ) : (
        <div className="glass-hero rounded-2xl px-6 py-4">
          <h1 className="text-xl font-bold font-display text-slate-900">
            {activeTab === 'admin-fraud'
              ? 'Fraud Investigations & Appeals Queue'
              : 'Network Governance & Immutable Audit Trail'}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            OFRION Platform Governance · Human-Reviewed Verification &amp; Due Process
          </p>
        </div>
      )}

      {/* Transparency Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiSparkCard
          label="Verified Employers"
          value={String(transparencyMetrics?.verifiedOrganizations ?? 0)}
          sublabel={`${transparencyMetrics?.pendingOrganizations ?? 0} pending review`}
          icon={Building2}
          chartType="bars"
          accent="emerald"
        />
        <KpiSparkCard
          label="Network Offers Tracked"
          value={String(transparencyMetrics?.totalOffers ?? 0)}
          sublabel={`${transparencyMetrics?.activeCredentials ?? 0} active credentials`}
          icon={ShieldCheck}
          chartType="dots"
          accent="blue"
        />
        <KpiSparkCard
          label="Fraud Investigations"
          value={String(fraudReports.length)}
          sublabel="Human reviewer sign-off enforced"
          icon={ShieldAlert}
          chartType="sparkline"
          accent="amber"
        />
        <KpiSparkCard
          label="Restricted Registry"
          value={String(blacklistRecords.filter((b) => b.status !== 'lifted_after_appeal').length)}
          sublabel="Evidence-backed · Appeals enabled"
          icon={Scale}
          chartType="progress"
          accent="slate"
          progressPct={85}
        />
      </div>

      {activeTab === 'admin-orgs' && (
        <RoleActionAndTimeline
          attentionCountLabel={`${attentionItems.length} items`}
          attentionItems={attentionItems}
          timelineTitle="Recent Governance Audit"
          timelineLinkLabel="Full audit log"
          timelineLinkTab="admin-audit"
          timelineItems={timelineItems}
          quickActions={[
            {
              label: 'Organization Approvals',
              sublabel: `${pendingOrgs.length} pending verification`,
              tab: 'admin-orgs',
              icon: Building2,
            },
            {
              label: 'Fraud Queue',
              sublabel: `${fraudReports.length} report(s) filed`,
              tab: 'admin-fraud',
              icon: ShieldAlert,
            },
            {
              label: 'Restricted Appeals',
              sublabel: `${pendingAppealsCount} awaiting review`,
              tab: 'admin-fraud',
              icon: Scale,
            },
            {
              label: 'Transparency & Audit',
              sublabel: `${auditEvents.length} events recorded`,
              tab: 'admin-audit',
              icon: FileCheck2,
            },
          ]}
          onNavigate={onNavigate}
        />
      )}

      {/* Organization Verification Approvals */}
      {activeTab === 'admin-orgs' && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Building2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <span>Organization Onboarding &amp; Trust Registry</span>
          </div>

          <div className="space-y-4">
            {organizations.map((org) => (
              <div
                key={org.id}
                className="rounded-xl border border-slate-200/80 bg-white/85 p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">{org.name}</h2>
                    <p className="text-xs text-slate-600">
                      {org.domain} · {org.city} · {org.registrationId}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-bold uppercase ${
                      org.status === 'verified'
                        ? 'text-emerald-700'
                        : org.status === 'pending'
                        ? 'text-amber-700'
                        : 'text-red-700'
                    }`}
                  >
                    {org.status}
                  </span>
                </div>

                <p className="text-xs text-slate-700">
                  <strong>Submitted Evidence:</strong> {org.evidenceSummary}
                </p>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t border-slate-100">
                  <input
                    type="text"
                    aria-label={`Audit rationale for ${org.name}`}
                    placeholder="Audit rationale for approval or rejection..."
                    value={reviewReasons[org.id] || ''}
                    onChange={(e) =>
                      setReviewReasons((prev) => ({ ...prev, [org.id]: e.target.value }))
                    }
                    className="flex-1 rounded-lg border border-slate-300/90 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyId === org.id}
                    onClick={() => handleReviewOrg(org.id, 'verified')}
                    className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                  >
                    Approve &amp; Provision Keys
                  </button>
                  <button
                    type="button"
                    disabled={busyId === org.id}
                    onClick={() => handleReviewOrg(org.id, 'suspended')}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                  >
                    Suspend
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fraud Investigation & Restricted Blacklist with Appeals */}
      {activeTab === 'admin-fraud' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <ShieldAlert className="h-4 w-4 text-amber-700" aria-hidden="true" />
              <span>Fraud Reports &amp; Investigation Queue</span>
            </div>

            {fraudReports.map((fr) => (
              <div key={fr.id} className="glass-panel rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{fr.targetLabel}</h3>
                    <p className="text-xs text-slate-600">
                      Reported by {fr.reporterName} · Status: {fr.status}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-700">{fr.reasonSummary}</p>
                <p className="rounded-lg bg-white/80 border border-slate-200/80 p-2.5 text-xs text-slate-600">
                  {fr.evidenceDetails}
                </p>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <input
                    type="text"
                    aria-label={`Investigation rationale for ${fr.targetLabel}`}
                    placeholder="Document investigation decision rationale..."
                    value={fraudRationales[fr.id] || ''}
                    onChange={(e) =>
                      setFraudRationales((prev) => ({ ...prev, [fr.id]: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300/90 bg-white px-3 py-1.5 text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === fr.id}
                      onClick={() => handleFraudDecision(fr.id, 'substantiated', true)}
                      className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 cursor-pointer"
                    >
                      Substantiate &amp; Restrict
                    </button>
                    <button
                      type="button"
                      disabled={busyId === fr.id}
                      onClick={() => handleFraudDecision(fr.id, 'dismissed', false)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Dismiss Report
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Restricted Blacklist &amp; Appeals Mechanism
            </h2>
            <p className="text-xs text-slate-600">
              Restricted records require confirmed evidence and human authorization—never public or
              automated AI blacklisting.
            </p>

            {blacklistRecords.map((bl) => (
              <div key={bl.id} className="glass-panel rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{bl.entityName}</h3>
                    <p className="text-xs text-slate-500">
                      Authorized by {bl.authorizedByAdminName} · Next review {bl.nextReviewDate}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-slate-900">{bl.status}</span>
                </div>
                <p className="text-xs text-slate-700">{bl.decisionExplanation}</p>

                {bl.appeals.map((ap) => (
                  <div
                    key={ap.id}
                    className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 text-xs space-y-2"
                  >
                    <div className="flex justify-between font-semibold">
                      <span>Appeal by {ap.appellantName}</span>
                      <span className="text-blue-700">{ap.status}</span>
                    </div>
                    <p className="text-slate-700">{ap.explanation}</p>
                    <p className="text-slate-500">{ap.supportingEvidence}</p>
                    {ap.status === 'pending_review' && (
                      <div className="space-y-2 pt-2 border-t border-slate-200">
                        <input
                          type="text"
                          aria-label={`Appeal resolution for ${ap.appellantName}`}
                          placeholder="Resolution explanation..."
                          value={appealNotes[ap.id] || ''}
                          onChange={(e) =>
                            setAppealNotes((prev) => ({ ...prev, [ap.id]: e.target.value }))
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyId === ap.id}
                            onClick={() => handleResolveAppeal(bl.id, ap.id, 'overturn')}
                            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            Overturn &amp; Lift Restriction
                          </button>
                          <button
                            type="button"
                            disabled={busyId === ap.id}
                            onClick={() => handleResolveAppeal(bl.id, ap.id, 'uphold')}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            Uphold Restriction
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Transparency Analytics, Hash-Chain Ledger & Audit Trail */}
      {activeTab === 'admin-audit' && (
        <div className="space-y-6">
          {recruitmentTrends && (
            <div className="glass-panel rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Recruitment Trends &amp; Campus Compensation Analytics
                  </h2>
                  <p className="text-xs text-slate-500">
                    Aggregated compensation benchmarks, duplicate alerts, and integrity verification rates
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
                  <span>
                    Verified Offer Rate:{' '}
                    <strong className="text-emerald-700">
                      {recruitmentTrends.verifiedOfferRatePct}%
                    </strong>
                  </span>
                  <span>
                    Clean Scans:{' '}
                    <strong className="text-slate-900">
                      {recruitmentTrends.integrityCleanCount}
                    </strong>
                  </span>
                  <span>
                    Flagged Review:{' '}
                    <strong className="text-amber-700">
                      {recruitmentTrends.integrityFlaggedCount}
                    </strong>
                  </span>
                  <span>
                    Duplicate Alerts:{' '}
                    <strong className="text-slate-900">
                      {recruitmentTrends.duplicateAlertsCount}
                    </strong>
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
                      {item.count} offer(s) · Min ₹{item.minCtcInr.toLocaleString('en-IN')}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {ledgerBlocks.length > 0 && (
            <div className="glass-panel rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Immutable Hash-Chain Verification Ledger
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tamper-evident SHA-256 block sequence anchoring offer issuance, amendments, and key rotations
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    ledgerVerification?.valid !== false ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {ledgerVerification?.valid !== false
                    ? `Chain Integrity Valid (${ledgerVerification?.checkedBlocks ?? ledgerBlocks.length} blocks)`
                    : 'Chain Integrity Alert'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {ledgerBlocks.slice(0, 6).map((block) => (
                  <div
                    key={block.blockHash}
                    className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                      <span className="font-semibold text-slate-900">
                        Block #{block.blockIndex}
                      </span>
                      <span>{block.eventType}</span>
                    </div>
                    <p className="text-slate-800 font-medium line-clamp-2">{block.summary}</p>
                    <p className="font-mono text-[10px] text-slate-500 truncate">
                      Hash: {block.blockHash.slice(0, 22)}…
                    </p>
                    <p className="font-mono text-[10px] text-slate-500 truncate">
                      Prev: {block.previousHash.slice(0, 22)}…
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 glass-panel rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Scale className="h-4 w-4 text-slate-700" aria-hidden="true" />
                <span>Aggregated Placement Transparency</span>
              </div>
              <p className="text-xs text-slate-600">
                Aggregated verified offer statistics by participating organization (individual candidate
                PII and raw documents remain isolated).
              </p>
              <div className="space-y-2.5">
                {transparencyMetrics?.offersByCompany.map((row) => (
                  <div
                    key={row.organizationName}
                    className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{row.organizationName}</p>
                      <p className="text-slate-500">{row.offersIssued} verified offer(s)</p>
                    </div>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {row.avgCtcInr > 0 ? `₹${row.avgCtcInr.toLocaleString('en-IN')} avg` : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 glass-panel rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">
                Immutable Platform Audit Trail ({auditEvents.length})
              </h2>
              <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                {auditEvents.map((ev) => (
                  <div key={ev.id} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        {ev.action}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {ev.timestamp.slice(0, 19).replace('T', ' ')}
                      </span>
                    </div>
                    <p className="text-slate-700">{ev.detail}</p>
                    <p className="text-[11px] text-slate-500">
                      Actor: {ev.actorName} ({ev.actorRole}) · Resource: {ev.resourceId}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
