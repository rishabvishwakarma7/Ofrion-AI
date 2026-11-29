import React, { useMemo } from 'react';
import {
  Bookmark,
  Briefcase,
  Calendar,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileCheck2,
  FileText,
  KeyRound,
  MessageSquareCode,
  Target,
} from 'lucide-react';
import {
  KpiSparkCard,
  RoleActionAndTimeline,
  RoleHeroBanner,
  type AttentionItem,
  type TimelineItem,
} from '../DashboardWidgets';
import {
  computeCandidateApplicationMetrics,
  filterAndSortJobs,
  formatUtcInTimeZone,
  getNormalizedStatus,
} from '../../lib/jobManager';
import {
  ApplicationStatusBadge,
  CompanyBadge,
  InterviewStatusBadge,
} from '../jobs/JobManagerPrimitives';
import type {
  ApplicationEvent,
  AppNotification,
  AtsAnalysisReport,
  EmploymentOffer,
  InterviewInvite,
  InterviewSession,
  JobApplication,
  OfferProofRequest,
  PublicJobProjection,
  ResumeVersion,
  SavedJobRecord,
  SignedOfferCredential,
  UserAccount,
} from '../../types/offertrust';

interface CandidateDashboardProps {
  user: UserAccount;
  resumes: ResumeVersion[];
  atsReports: AtsAnalysisReport[];
  interviewSessions: InterviewSession[];
  applications: JobApplication[];
  jobs: PublicJobProjection[];
  savedJobs?: SavedJobRecord[];
  interviewInvites?: InterviewInvite[];
  applicationEvents?: ApplicationEvent[];
  notifications?: AppNotification[];
  offers: EmploymentOffer[];
  credentials: SignedOfferCredential[];
  proofRequests: OfferProofRequest[];
  onNavigate: (tab: string) => void;
  onViewJob: (jobId: string) => void;
  onViewApplication: (applicationId: string) => void;
  onOpenCoach: (jobTitle: string) => void;
}

export const CandidateDashboard: React.FC<CandidateDashboardProps> = ({
  user,
  resumes,
  atsReports,
  interviewSessions,
  applications,
  jobs,
  savedJobs = [],
  interviewInvites = [],
  applicationEvents = [],
  notifications = [],
  offers,
  credentials,
  proofRequests,
  onNavigate,
  onViewJob,
  onViewApplication,
  onOpenCoach,
}) => {
  const timeZone = user.preferredTimeZone || 'Asia/Kolkata';
  const pendingProofs = proofRequests.filter((r) => r.status === 'pending');
  const verifiedOffers = offers.filter(
    (o) => o.integrityStatus === 'Issuer-confirmed' || o.integrityStatus === 'Record-matched'
  );
  const activeResume = resumes[0];
  const profileScore = activeResume
    ? Math.min(
        100,
        (activeResume.data.summary.length > 30 ? 25 : 10) +
          (activeResume.data.skills.length >= 4 ? 25 : 10) +
          (activeResume.data.experience.length > 0 ? 25 : 10) +
          (activeResume.data.education.length > 0 ? 25 : 10)
      )
    : 40;

  const avgAts =
    applications.length > 0
      ? Math.round(
          applications.reduce((sum, a) => sum + a.atsMatchScore, 0) / applications.length
        )
      : atsReports[0]?.compatibilityScore ?? 82;

  const appMetrics = useMemo(
    () => computeCandidateApplicationMetrics(applications),
    [applications]
  );

  const upcomingInterviews = useMemo(
    () =>
      [...interviewInvites]
        .filter((i) => !['cancelled', 'completed'].includes(i.interviewStatus))
        .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt)),
    [interviewInvites]
  );

  const recommendedJobs = useMemo(() => {
    const candidateSkills = resumes.flatMap((r) => r.data.skills);
    const appliedJobIds = new Set(
      applications
        .filter((a) => getNormalizedStatus(a) !== 'withdrawn')
        .map((a) => a.jobId)
    );
    const ranked = filterAndSortJobs(
      jobs,
      { includeClosed: false },
      'relevant',
      candidateSkills
    );
    const notApplied = ranked.filter((j) => !appliedJobIds.has(j.id));
    return (notApplied.length > 0 ? notApplied : ranked).slice(0, 3);
  }, [jobs, resumes, applications]);

  const unreadNotifs = notifications.filter((n) => !n.isRead).length;
  const awaitingInvites = interviewInvites.filter(
    (i) => i.interviewStatus === 'invited' || i.interviewStatus === 'awaiting_response'
  ).length;

  const attentionItems: AttentionItem[] = [];
  if (awaitingInvites > 0) {
    attentionItems.push({
      id: 'att-intv',
      title: `${awaitingInvites} interview invitation(s) awaiting response`,
      detail: `${upcomingInterviews[0]?.organizationName} · ${upcomingInterviews[0]?.jobTitle}`,
      actionLabel: 'Respond now',
      tab: 'interviews',
      urgency: 'high',
    });
  }
  if (pendingProofs.length > 0) {
    attentionItems.push({
      id: 'att-proof',
      title: `OfferProof request from ${pendingProofs[0].verifierOrgName}`,
      detail: `${pendingProofs[0].verifierUserName} requested ${pendingProofs[0].requestedClaims.join(', ')} · Candidate consent required`,
      actionLabel: 'Review consent',
      tab: 'offer-passport',
      urgency: 'high',
    });
  }
  if (offers.length > 0) {
    attentionItems.push({
      id: 'att-offer',
      title: `Authoritative offer ${offers[0].offerCode} (v${offers[0].currentVersion})`,
      detail: `${offers[0].organizationName} · ₹${offers[0].totalCtcInr.toLocaleString('en-IN')} CTC · ${offers[0].integrityStatus}`,
      actionLabel: 'Open wallet',
      tab: 'offer-passport',
      urgency: 'normal',
    });
  }
  attentionItems.push({
    id: 'att-jobs',
    title: `${recommendedJobs.length} skill-matched role(s) open · ${savedJobs.length} saved`,
    detail: `Browse verified employers and run private Job Fit checks before applying`,
    actionLabel: 'Find jobs',
    tab: 'jobs',
    urgency: 'medium',
  });

  const timelineItems: TimelineItem[] = [
    ...applicationEvents.slice(0, 3).map((ev) => ({
      id: ev.eventId,
      badgeTop: formatUtcInTimeZone(ev.createdAt, timeZone).dateLabel.split(' ')[0] || 'UPD',
      badgeBottom: formatUtcInTimeZone(ev.createdAt, timeZone).dateLabel.split(' ')[1] || 'LOG',
      title: ev.candidateVisibleMessage,
      meta: `${ev.actorName} · App ${ev.applicationId}`,
    })),
    ...offers.slice(0, 1).map((o) => ({
      id: o.id,
      badgeTop: 'v' + o.currentVersion,
      badgeBottom: 'OFF',
      title: `${o.jobTitle} · ${o.organizationName}`,
      meta: `${o.offerCode} · ${o.integrityStatus}`,
    })),
  ].slice(0, 4);

  return (
    <div className="space-y-6">
      <RoleHeroBanner
        firstName={user.name.split(' ')[0]}
        subtitle={`Candidate Portal · ${user.title} · Job Manager & Verified Offer Passport`}
        commandPlaceholder="Jump to 'jobs', 'applications', 'saved', 'interviews', or 'passport'..."
        quickChips={[
          { label: 'Find Jobs', tab: 'jobs' },
          { label: 'My Applications', tab: 'applications' },
          { label: 'Interviews', tab: 'interviews' },
          { label: 'Career Studio', tab: 'career-studio' },
        ]}
        tiles={[
          { label: 'Find Jobs', tab: 'jobs', icon: Compass },
          { label: 'Applications', tab: 'applications', icon: Briefcase },
          { label: 'Interviews', tab: 'interviews', icon: Calendar },
          { label: 'Passport', tab: 'offer-passport', icon: KeyRound },
        ]}
        onNavigate={onNavigate}
      />

      {/* Primary Career & Verification KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiSparkCard
          label="Profile & Resume Readiness"
          value={`${profileScore}%`}
          sublabel={`${resumes.length} resume version${resumes.length === 1 ? '' : 's'} saved`}
          icon={FileText}
          chartType="bars"
          accent="blue"
        />
        <KpiSparkCard
          label="Active Applications"
          value={String(applications.filter((a) => getNormalizedStatus(a) !== 'withdrawn').length)}
          sublabel={`${upcomingInterviews.length} upcoming interview(s)`}
          icon={Briefcase}
          chartType="dots"
          accent="slate"
        />
        <KpiSparkCard
          label="ATS Match Average"
          value={`${avgAts}%`}
          sublabel={`${atsReports.length} transparent rubric report(s)`}
          icon={Target}
          chartType="sparkline"
          accent="blue"
        />
        <KpiSparkCard
          label="Verified Offers"
          value={`${verifiedOffers.length} / ${offers.length}`}
          sublabel={`${credentials.filter((c) => c.status === 'Active').length} active OfferProof · ${unreadNotifs} unread`}
          icon={CheckCircle2}
          chartType="progress"
          accent="emerald"
          progressPct={offers.length > 0 ? Math.round((verifiedOffers.length / offers.length) * 100) : 100}
        />
      </div>

      {/* Section 5: 6 Application Pipeline Summary Metrics */}
      <section aria-label="Application pipeline summary" className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Application Pipeline Snapshot</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('applications')}
              className="text-xs font-semibold text-[#1e3a6e] hover:underline cursor-pointer"
            >
              Open My Applications →
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { label: 'Total', value: appMetrics.total },
            { label: 'Applied', value: appMetrics.applied },
            { label: 'Under Review', value: appMetrics.underReview },
            { label: 'Shortlisted', value: appMetrics.shortlisted },
            { label: 'Interviews', value: appMetrics.interviewsScheduled },
            { label: 'Selected', value: appMetrics.selected },
            { label: 'Not Selected', value: appMetrics.notSelected },
          ].map((m) => (
            <div
              key={m.label}
              className="rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-3"
            >
              <p className="text-[11px] font-medium text-slate-500">{m.label}</p>
              <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{m.value}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Section 5: Recent Applications + Upcoming Interviews */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Recent Applications</h2>
            <button
              type="button"
              onClick={() => onNavigate('applications')}
              className="text-xs font-semibold text-[#1e3a6e] hover:underline cursor-pointer"
            >
              View All ({applications.length})
            </button>
          </div>

          {applications.length === 0 ? (
            <p className="text-xs text-slate-500">
              No submitted applications yet. Explore verified openings to apply with a frozen
              resume snapshot.
            </p>
          ) : (
            <div className="space-y-2.5">
              {applications.slice(0, 4).map((app) => (
                <div
                  key={app.id}
                  className="rounded-xl border border-slate-200/80 bg-white/85 p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <CompanyBadge
                      name={app.organizationName}
                      verified={true}
                      subtitle={`${app.jobTitle} · ID ${app.id}`}
                    />
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Applied {formatUtcInTimeZone(app.submittedAt || app.createdAt, timeZone).dateLabel}{' '}
                      · Snapshot: {app.resumeLabel}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <ApplicationStatusBadge status={getNormalizedStatus(app)} />
                    <button
                      type="button"
                      onClick={() => onViewApplication(app.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 cursor-pointer"
                    >
                      Details
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Upcoming Interviews</h2>
            <button
              type="button"
              onClick={() => onNavigate('interviews')}
              className="text-xs font-semibold text-[#1e3a6e] hover:underline cursor-pointer"
            >
              Manage ({interviewInvites.length})
            </button>
          </div>

          {upcomingInterviews.length === 0 ? (
            <p className="text-xs text-slate-500">
              No upcoming interviews scheduled. Use AI Interview Coach anytime to practice target
              roles.
            </p>
          ) : (
            <div className="space-y-3">
              {upcomingInterviews.slice(0, 3).map((inv) => {
                const when = formatUtcInTimeZone(inv.scheduledAt, timeZone);
                return (
                  <div
                    key={inv.interviewId}
                    className="rounded-xl border border-slate-200/80 bg-white/85 p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 truncate">{inv.jobTitle}</span>
                      <InterviewStatusBadge status={inv.interviewStatus} />
                    </div>
                    <p className="text-slate-600 tabular-nums">
                      {inv.organizationName} · {when.fullLabel}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onNavigate('interviews')}
                        className="rounded-lg bg-[#1e3a6e] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#162d57] cursor-pointer"
                      >
                        Respond / Details
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCoach(inv.jobTitle)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-[#1e3a6e] hover:bg-slate-50 cursor-pointer"
                      >
                        Prepare with Coach
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Section 5: Skill-Matched Recommended Jobs */}
      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Recommended Opportunities</h2>
            <p className="text-[11px] text-slate-500">
              Matched purely on your Career Studio skills and role preferences (never personal
              attributes).
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('saved-jobs')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              Saved ({savedJobs.length})
            </button>
            <button
              type="button"
              onClick={() => onNavigate('jobs')}
              className="text-xs font-semibold text-[#1e3a6e] hover:underline cursor-pointer"
            >
              Explore All Jobs →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {recommendedJobs.map((job) => (
            <div
              key={job.id}
              className="rounded-xl border border-slate-200/80 bg-white/85 p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <CompanyBadge
                  name={job.organizationName}
                  verified={job.organizationVerified}
                  subtitle={`${job.location} · ${job.workplaceType || 'Hybrid'}`}
                />
                <p className="text-sm font-bold text-slate-900 leading-snug">{job.title}</p>
                <p className="text-xs text-slate-600 tabular-nums">
                  {job.salaryDisclosureStatus === 'undisclosed'
                    ? 'Compensation Not Disclosed'
                    : job.compensationRangeLabel}
                </p>
                <p className="text-[11px] text-slate-500">
                  Skills: {job.requiredSkills.slice(0, 4).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onViewJob(job.id)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 cursor-pointer"
              >
                View Opportunity
              </button>
            </div>
          ))}
        </div>
      </section>

      <RoleActionAndTimeline
        attentionCountLabel={`${attentionItems.length} items`}
        attentionItems={attentionItems}
        timelineTitle="Recent Application & Verification Activity"
        timelineLinkLabel="Notifications"
        timelineLinkTab="notifications"
        timelineItems={timelineItems}
        quickActions={[
          {
            label: 'Find Jobs',
            sublabel: 'Search verified roles',
            tab: 'jobs',
            icon: Compass,
          },
          {
            label: 'Career Studio',
            sublabel: 'Edit ATS resume & PDF',
            tab: 'career-studio',
            icon: FileText,
          },
          {
            label: 'Interview Coach',
            sublabel: 'Voice & text practice',
            tab: 'interview-coach',
            icon: MessageSquareCode,
          },
          {
            label: 'OfferProof Wallet',
            sublabel: 'Share private claims',
            tab: 'offer-passport',
            icon: FileCheck2,
          },
        ]}
        onNavigate={onNavigate}
      />
    </div>
  );
};
