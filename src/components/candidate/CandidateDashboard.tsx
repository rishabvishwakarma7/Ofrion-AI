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
  computeCandidateProfileCompleteness,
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
  CandidateProfile,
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
  candidateProfile?: CandidateProfile;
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
  candidateProfile,
  resumes,
  atsReports,
  interviewSessions,
  applications,
  jobs,
  savedJobs = [],
  interviewInvites = [],
  applicationEvents = [],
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
  const profileCompleteness = candidateProfile
    ? computeCandidateProfileCompleteness(candidateProfile)
    : null;
  const profileScore = profileCompleteness
    ? profileCompleteness.score
    : activeResume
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
    const candidateSkills = [
      ...(candidateProfile?.skills || []),
      ...resumes.flatMap((r) => r.data.skills),
    ];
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
  }, [jobs, resumes, applications, candidateProfile]);

  const awaitingInvites = interviewInvites.filter(
    (i) => i.interviewStatus === 'invited' || i.interviewStatus === 'awaiting_response'
  ).length;

  const highlightCallout =
    awaitingInvites > 0
      ? {
          title: `${awaitingInvites} interview invite awaiting your confirmation`,
          actionLabel: 'Respond Now',
          tab: 'interviews',
        }
      : pendingProofs.length > 0
      ? {
          title: `OfferProof consent requested by ${pendingProofs[0].verifierOrgName}`,
          actionLabel: 'Review Request',
          tab: 'offer-passport',
        }
      : profileScore < 100
      ? {
          title: `Profile ${profileScore}% complete — add remaining job details for HR visibility`,
          actionLabel: 'Complete Profile',
          tab: 'my-profile',
        }
      : null;

  const attentionItems: AttentionItem[] = [];
  if (awaitingInvites > 0) {
    attentionItems.push({
      id: 'att-intv',
      title: `${awaitingInvites} interview invitation(s) awaiting response`,
      detail: `${upcomingInterviews[0]?.organizationName} · ${upcomingInterviews[0]?.jobTitle}`,
      actionLabel: 'Respond',
      tab: 'interviews',
      urgency: 'high',
    });
  }
  if (pendingProofs.length > 0) {
    attentionItems.push({
      id: 'att-proof',
      title: `OfferProof request from ${pendingProofs[0].verifierOrgName}`,
      detail: `${pendingProofs[0].requestedClaims.join(', ')} · Consent required`,
      actionLabel: 'Review',
      tab: 'offer-passport',
      urgency: 'high',
    });
  }
  if (profileScore < 100) {
    attentionItems.push({
      id: 'att-profile',
      title: `Candidate profile ${profileScore}% ready`,
      detail:
        profileCompleteness?.missingHighlights.slice(0, 3).join(', ') ||
        'Update preferences & links',
      actionLabel: 'Edit Profile',
      tab: 'my-profile',
      urgency: 'medium',
    });
  }
  if (offers.length > 0) {
    attentionItems.push({
      id: 'att-offer',
      title: `Signed offer ${offers[0].offerCode} (v${offers[0].currentVersion})`,
      detail: `${offers[0].organizationName} · ₹${offers[0].totalCtcInr.toLocaleString('en-IN')} CTC`,
      actionLabel: 'Open Wallet',
      tab: 'offer-passport',
      urgency: 'normal',
    });
  }
  attentionItems.push({
    id: 'att-jobs',
    title: `${recommendedJobs.length} matched roles · ${savedJobs.length} saved`,
    detail: 'Run private Job Fit checks before submitting an immutable snapshot',
    actionLabel: 'Find Jobs',
    tab: 'jobs',
    urgency: 'normal',
  });

  const timelineItems: TimelineItem[] = [
    ...applicationEvents.slice(0, 3).map((ev) => ({
      id: ev.eventId,
      badgeTop: formatUtcInTimeZone(ev.createdAt, timeZone).dateLabel.split(' ')[0] || 'UPD',
      badgeBottom: formatUtcInTimeZone(ev.createdAt, timeZone).dateLabel.split(' ')[1] || 'LOG',
      title: ev.candidateVisibleMessage,
      meta: `${ev.actorName} · ${ev.applicationId}`,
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
        subtitle={`${candidateProfile?.headline || user.title} · Candidate Workspace`}
        commandPlaceholder="Jump to 'profile', 'jobs', 'applications', 'interviews', or 'passport'..."
        quickChips={[
          { label: 'My Profile', tab: 'my-profile' },
          { label: 'Find Jobs', tab: 'jobs' },
          { label: 'Applications', tab: 'applications' },
          { label: 'Career Studio', tab: 'career-studio' },
        ]}
        tiles={[
          { label: 'Find Jobs', tab: 'jobs', icon: Compass },
          { label: 'Applications', tab: 'applications', icon: Briefcase },
          { label: 'Interviews', tab: 'interviews', icon: Calendar },
          { label: 'Passport', tab: 'offer-passport', icon: KeyRound },
        ]}
        highlightCallout={highlightCallout}
        onNavigate={onNavigate}
      />

      {/* Primary Career & Verification KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiSparkCard
          label="Profile Readiness"
          value={`${profileScore}%`}
          sublabel={`${resumes.length} resume version${resumes.length === 1 ? '' : 's'}`}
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
          sublabel={`${atsReports.length} rubric report(s)`}
          icon={Target}
          chartType="sparkline"
          accent="blue"
        />
        <KpiSparkCard
          label="Verified Offers"
          value={`${verifiedOffers.length} / ${offers.length}`}
          sublabel={`${credentials.filter((c) => c.status === 'Active').length} active credential`}
          icon={CheckCircle2}
          chartType="progress"
          accent="emerald"
          progressPct={offers.length > 0 ? Math.round((verifiedOffers.length / offers.length) * 100) : 100}
        />
      </div>

      {/* Recent Applications (with integrated 6-stage pipeline strip) + Upcoming Interviews */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Application Pipeline</h2>
            <button
              type="button"
              onClick={() => onNavigate('applications')}
              className="text-xs font-semibold text-[#1e3a6e] hover:underline cursor-pointer"
            >
              View All ({applications.length}) →
            </button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 rounded-xl border border-slate-200/70 bg-white/60 px-3 py-2.5 text-center">
            {[
              { label: 'Total', value: appMetrics.total },
              { label: 'Review', value: appMetrics.underReview },
              { label: 'Shortlisted', value: appMetrics.shortlisted },
              { label: 'Interviews', value: appMetrics.interviewsScheduled },
              { label: 'Selected', value: appMetrics.selected },
              { label: 'Closed', value: appMetrics.notSelected },
            ].map((m) => (
              <div key={m.label}>
                <p className="text-[11px] text-slate-500">{m.label}</p>
                <p className="text-base font-bold text-slate-900 tabular-nums">{m.value}</p>
              </div>
            ))}
          </div>

          {applications.length === 0 ? (
            <p className="text-xs text-slate-500">
              No submitted applications yet. Explore verified openings to apply.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70">
              {applications.slice(0, 4).map((app) => (
                <div
                  key={app.id}
                  className="py-3 first:pt-1 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <CompanyBadge
                      name={app.organizationName}
                      verified={true}
                      subtitle={`${app.jobTitle}`}
                    />
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Applied {formatUtcInTimeZone(app.submittedAt || app.createdAt, timeZone).dateLabel}{' '}
                      · {app.resumeLabel}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <ApplicationStatusBadge status={getNormalizedStatus(app)} />
                    <button
                      type="button"
                      onClick={() => onViewApplication(app.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-white/85 px-2.5 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-white cursor-pointer"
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

        <section className="lg:col-span-5 glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Upcoming Interviews</h2>
            <button
              type="button"
              onClick={() => onNavigate('interviews')}
              className="text-xs font-semibold text-[#1e3a6e] hover:underline cursor-pointer"
            >
              Manage ({interviewInvites.length}) →
            </button>
          </div>

          {upcomingInterviews.length === 0 ? (
            <p className="text-xs text-slate-500">
              No upcoming interviews scheduled. Use Interview Coach anytime to practice.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70">
              {upcomingInterviews.slice(0, 3).map((inv) => {
                const when = formatUtcInTimeZone(inv.scheduledAt, timeZone);
                return (
                  <div key={inv.interviewId} className="py-3 first:pt-1 last:pb-0 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 truncate">{inv.jobTitle}</span>
                      <InterviewStatusBadge status={inv.interviewStatus} />
                    </div>
                    <p className="text-slate-500 tabular-nums">
                      {inv.organizationName} · {when.fullLabel}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => onNavigate('interviews')}
                        className="rounded-lg bg-[#1e3a6e] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#162d57] cursor-pointer"
                      >
                        Respond
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCoach(inv.jobTitle)}
                        className="rounded-lg border border-slate-200/80 bg-white/85 px-3 py-1 text-[11px] font-medium text-[#1e3a6e] hover:bg-white cursor-pointer"
                      >
                        Practice
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Skill-Matched Recommended Jobs */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Recommended Roles</h2>
            <p className="text-[11px] text-slate-500">
              Matched strictly by verified skills and target preferences.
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
              Explore All →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {recommendedJobs.map((job) => (
            <div
              key={job.id}
              className="glass-subtle rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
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
                  {job.requiredSkills.slice(0, 4).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onViewJob(job.id)}
                className="w-full rounded-lg border border-slate-200/80 bg-white/85 px-3 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-white cursor-pointer"
              >
                View Role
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
            sublabel: `${interviewSessions.length} session(s) · Voice & text`,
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
