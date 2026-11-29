import React from 'react';
import {
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileText,
  KeyRound,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  KpiSparkCard,
  RoleActionAndTimeline,
  RoleHeroBanner,
  type AttentionItem,
  type TimelineItem,
} from '../DashboardWidgets';
import type {
  EmploymentOffer,
  JobApplication,
  JobOpening,
  OfferIntegrityCase,
  OfferProofRequest,
  Organization,
  RecruitmentTrendMetrics,
  UserAccount,
} from '../../types/offertrust';

interface HrDashboardProps {
  user?: UserAccount;
  organization?: Organization;
  jobs: JobOpening[];
  applications: JobApplication[];
  offers: EmploymentOffer[];
  integrityCases: OfferIntegrityCase[];
  proofRequests: OfferProofRequest[];
  recruitmentTrends?: RecruitmentTrendMetrics;
  onNavigate: (tab: string) => void;
}

export const HrDashboard: React.FC<HrDashboardProps> = ({
  user,
  organization,
  jobs,
  applications,
  offers,
  integrityCases,
  proofRequests,
  recruitmentTrends,
  onNavigate,
}) => {
  const shortlisted = applications.filter((a) =>
    ['Shortlisted', 'Interview scheduled', 'Selected'].includes(a.stage)
  );
  const manualReviews = integrityCases.filter(
    (c) => c.recommendedOutcome === 'Manual review' && !c.humanDecision
  );
  const avgAts =
    applications.length > 0
      ? Math.round(
          applications.reduce((sum, a) => sum + a.atsMatchScore, 0) / applications.length
        )
      : 84;
  const verifiedProofsCount = proofRequests.filter((r) => r.status === 'verified').length;

  const repFirstName =
    user?.name?.split(' ')[0] || organization?.authorizedRepName?.split(' ')[0] || 'HR Lead';

  const readyProofPresentations = proofRequests.some((p) => p.status === 'presented');
  const highlightCallout =
    manualReviews.length > 0
      ? {
          title: `${manualReviews.length} OfferIntegrity scan flagged for human review`,
          actionLabel: 'Inspect Scan',
          tab: 'offer-integrity',
        }
      : readyProofPresentations
      ? {
          title: 'Incoming OfferProof presentation ready for verification',
          actionLabel: 'Verify Proof',
          tab: 'offer-proof',
        }
      : null;

  const attentionItems: AttentionItem[] = [];
  if (manualReviews.length > 0) {
    attentionItems.push({
      id: 'hr-oi-review',
      title: `${manualReviews.length} OfferIntegrity scan(s) awaiting human review`,
      detail: `${manualReviews[0].fileName} · ${manualReviews[0].anomalyIndicators[0] || 'Discrepancy flagged'}`,
      actionLabel: 'Inspect scan',
      tab: 'offer-integrity',
      urgency: 'high',
    });
  }
  if (readyProofPresentations) {
    attentionItems.push({
      id: 'hr-proof-ready',
      title: 'Candidate OfferProof presentation ready to verify',
      detail: 'Verify cryptographic signature and disclosed claims without raw PDFs',
      actionLabel: 'Verify proof',
      tab: 'offer-proof',
      urgency: 'high',
    });
  }
  attentionItems.push({
    id: 'hr-pipeline',
    title: `${applications.length} candidate application(s) in pipeline`,
    detail: `${shortlisted.length} shortlisted / scheduled · ATS evidence ready`,
    actionLabel: 'Review pipeline',
    tab: 'pipeline',
    urgency: 'medium',
  });
  attentionItems.push({
    id: 'hr-offers',
    title: `${offers.length} signed offer(s) active`,
    detail: 'Track OfferChange Radar revisions and issue ECDSA-signed letters',
    actionLabel: 'Manage offers',
    tab: 'offers',
    urgency: 'normal',
  });

  const timelineItems: TimelineItem[] = [
    ...applications.slice(0, 3).map((app) => ({
      id: app.id,
      badgeTop: 'ATS',
      badgeBottom: `${app.atsMatchScore}%`,
      title: `${app.candidateName} · ${app.jobTitle}`,
      meta: `${app.stage} · ${app.matchedSkills.slice(0, 3).join(', ')}`,
    })),
    ...offers.slice(0, 2).map((o) => ({
      id: o.id,
      badgeTop: `v${o.currentVersion}`,
      badgeBottom: 'OFF',
      title: `${o.offerCode} · ${o.candidateName}`,
      meta: `₹${o.totalCtcInr.toLocaleString('en-IN')} · ${o.integrityStatus}`,
    })),
  ].slice(0, 4);

  return (
    <div className="space-y-6">
      <RoleHeroBanner
        firstName={repFirstName}
        subtitle={`${organization?.name || 'HR Recruitment Workspace'} · Authorized Offer Signatory`}
        commandPlaceholder="Jump to 'pipeline', 'candidates', 'offers', 'integrity', or 'offerproof'..."
        quickChips={[
          { label: 'Jobs & Pipeline', tab: 'pipeline' },
          { label: 'Candidate Profiles', tab: 'talent-directory' },
          { label: 'Feedback & Reviews', tab: 'feedback' },
          { label: 'Issue Offer', tab: 'offers' },
          { label: 'OfferIntegrity', tab: 'offer-integrity' },
        ]}
        tiles={[
          { label: 'Pipeline', tab: 'pipeline', icon: Users },
          { label: 'Issue Offer', tab: 'offers', icon: FileText },
          { label: 'Integrity', tab: 'offer-integrity', icon: FileCheck2 },
          { label: 'OfferProof', tab: 'offer-proof', icon: ShieldCheck },
        ]}
        highlightCallout={highlightCallout}
        onNavigate={onNavigate}
      />

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiSparkCard
          label="Published Openings"
          value={String(jobs.filter((j) => j.status === 'published').length)}
          sublabel={`${jobs.length} organization roles`}
          icon={Briefcase}
          chartType="bars"
          accent="blue"
        />
        <KpiSparkCard
          label="Candidate Pipeline"
          value={`${shortlisted.length} / ${applications.length}`}
          sublabel="Shortlisted or interview stage"
          icon={Users}
          chartType="dots"
          accent="slate"
        />
        <KpiSparkCard
          label="Avg Candidate ATS"
          value={`${avgAts}%`}
          sublabel={`${integrityCases.length} OfferIntegrity case(s)`}
          icon={CheckCircle2}
          chartType="sparkline"
          accent="blue"
        />
        <KpiSparkCard
          label="OfferProof Checks"
          value={String(proofRequests.length)}
          sublabel={`${verifiedProofsCount} verified`}
          icon={KeyRound}
          chartType="progress"
          accent="emerald"
          progressPct={
            proofRequests.length > 0
              ? Math.round((verifiedProofsCount / proofRequests.length) * 100)
              : 100
          }
        />
      </div>

      <RoleActionAndTimeline
        attentionCountLabel={`${attentionItems.length} open`}
        attentionItems={attentionItems}
        timelineTitle="Candidate & Offer Queue"
        timelineLinkLabel="Open pipeline"
        timelineLinkTab="pipeline"
        timelineItems={timelineItems}
        quickActions={[
          {
            label: 'Candidate Profiles',
            sublabel: 'Browse opted-in talent',
            tab: 'talent-directory',
            icon: Users,
          },
          {
            label: 'Feedback & Reviews',
            sublabel: 'Scorecards & candidate reviews',
            tab: 'feedback',
            icon: ClipboardCheck,
          },
          {
            label: 'Issue Signed Offer',
            sublabel: 'ECDSA P-256 offer letter',
            tab: 'offers',
            icon: FileText,
          },
          {
            label: 'OfferIntegrity',
            sublabel: 'SHA-256 & CTC forensics',
            tab: 'offer-integrity',
            icon: FileCheck2,
          },
          {
            label: 'OfferProof Verifier',
            sublabel: 'Request competing proof',
            tab: 'offer-proof',
            icon: ShieldCheck,
          },
        ]}
        onNavigate={onNavigate}
      />

      {recruitmentTrends && (
        <section className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recruitment Trends &amp; Compensation Benchmarks
              </h2>
              <p className="text-xs text-slate-500">
                Verified offer ratio, duplicate alerts, and role-level CTC distribution
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
              <span>
                Verified offer rate:{' '}
                <strong className="text-emerald-700">{recruitmentTrends.verifiedOfferRatePct}%</strong>
              </span>
              <span>
                Duplicate alerts:{' '}
                <strong className="text-slate-900">{recruitmentTrends.duplicateAlertsCount}</strong>
              </span>
              <span>
                Avg ATS readiness:{' '}
                <strong className="text-slate-900">{recruitmentTrends.campusPlacementReadinessPct}%</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {recruitmentTrends.compensationByRole.map((row) => (
              <div
                key={row.role}
                className="glass-subtle rounded-xl p-4 flex items-center justify-between gap-4 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{row.role}</p>
                  <p className="mt-0.5 text-slate-500 tabular-nums">
                    {row.count} signed offer(s) · Range ₹{row.minCtcInr.toLocaleString('en-IN')} – ₹
                    {row.maxCtcInr.toLocaleString('en-IN')}
                  </p>
                </div>
                <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                  ₹{row.avgCtcInr.toLocaleString('en-IN')} avg
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
