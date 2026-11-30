import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { CandidateProfileDrawer } from './CandidateProfileDrawer';
import { HrApplicantWorkbench } from './HrApplicantWorkbench';
import { type CreateJobFormPayload, HrJobComposerForm } from './HrJobComposerForm';
import { apiRequest } from '../../lib/apiClient';
import { APPLICATION_STATUS_LABELS, getNormalizedStatus } from '../../lib/jobManager';
import type {
  ApplicationEvent,
  ApplicationMessage,
  ApplicationPrivateRecord,
  ApplicationStatus,
  FeedbackRecommendation,
  HrEvaluationFeedback,
  HrFeedbackRatings,
  InterviewFormat,
  InterviewInvite,
  InterviewSession,
  JobApplication,
  JobOpening,
  JobStatus,
  ResumeSnapshotRecord,
} from '../../types/offertrust';
import { ApplicationStatusBadge, ErrorState } from '../jobs/JobManagerPrimitives';

interface HrPipelineProps {
  jobs: JobOpening[];
  applications: JobApplication[];
  interviewSessions: InterviewSession[];
  interviewInvites?: InterviewInvite[];
  applicationMessages?: ApplicationMessage[];
  hrFeedbacks?: HrEvaluationFeedback[];
  onJobCreated: (job: JobOpening) => void;
  onJobUpdated?: (job: JobOpening) => void;
  onApplicationUpdated: (
    app: JobApplication,
    event?: ApplicationEvent | null,
    privateRecord?: ApplicationPrivateRecord
  ) => void;
  onInterviewCreated?: (
    invite: InterviewInvite,
    updatedApp: JobApplication,
    event: ApplicationEvent
  ) => void;
  onInterviewUpdated?: (invite: InterviewInvite, event: ApplicationEvent) => void;
  onMessageSent?: (msg: ApplicationMessage, event: ApplicationEvent) => void;
  onFeedbackSaved?: (
    feedback: HrEvaluationFeedback,
    event?: ApplicationEvent | null
  ) => void;
}

export const HrPipeline: React.FC<HrPipelineProps> = ({
  jobs,
  applications,
  interviewSessions,
  interviewInvites = [],
  applicationMessages = [],
  hrFeedbacks = [],
  onJobCreated,
  onJobUpdated,
  onApplicationUpdated,
  onInterviewCreated,
  onInterviewUpdated,
  onMessageSent,
  onFeedbackSaved,
}) => {
  const [showNewJob, setShowNewJob] = useState(false);
  const [jobFilterId, setJobFilterId] = useState<string>('ALL');
  const [selectedAppId, setSelectedAppId] = useState(applications[0]?.id || '');

  const visibleApps = useMemo(
    () =>
      jobFilterId === 'ALL'
        ? applications
        : applications.filter((a) => a.jobId === jobFilterId),
    [applications, jobFilterId]
  );

  const activeApp =
    visibleApps.find((a) => a.id === selectedAppId) || visibleApps[0] || null;

  const [snapshotMap, setSnapshotMap] = useState<Record<string, ResumeSnapshotRecord>>({});
  const [showSnapshot, setShowSnapshot] = useState(false);
  const [loadingSnap, setLoadingSnap] = useState(false);
  const [profileDrawerCandidateId, setProfileDrawerCandidateId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectApplication = (app: JobApplication) => {
    setSelectedAppId(app.id);
    setShowSnapshot(false);
    setError(null);
    setFeedback(null);
  };

  const handleCreateJob = async (payload: CreateJobFormPayload): Promise<boolean> => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const created = await apiRequest<JobOpening>('/api/jobs', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onJobCreated(created);
      setShowNewJob(false);
      setFeedback(`Published opening "${created.title}" (${created.id}).`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish job.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleToggleJobStatus = async (job: JobOpening, status: JobStatus) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await apiRequest<JobOpening>(`/api/hr/jobs/${job.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onJobUpdated?.(updated);
      setFeedback(`Updated "${updated.title}" status to ${updated.status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update vacancy status.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSnapshot = async () => {
    if (!activeApp) return;
    if (showSnapshot) {
      setShowSnapshot(false);
      return;
    }
    if (snapshotMap[activeApp.id]) {
      setShowSnapshot(true);
      return;
    }
    setLoadingSnap(true);
    setError(null);
    try {
      const snap = await apiRequest<ResumeSnapshotRecord>(
        `/api/applications/${activeApp.id}/snapshot`
      );
      setSnapshotMap((prev) => ({ ...prev, [activeApp.id]: snap }));
      setShowSnapshot(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load frozen snapshot.');
    } finally {
      setLoadingSnap(false);
    }
  };

  const handleUpdateStatusAndPrivateNotes = async (params: {
    status: ApplicationStatus;
    recruiterNotes: string;
    candidateMessage?: string;
  }): Promise<boolean> => {
    if (!activeApp) return false;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        application: JobApplication;
        event?: ApplicationEvent | null;
        privateRecord?: ApplicationPrivateRecord;
      }>(`/api/hr/applications/${activeApp.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(params),
      });
      onApplicationUpdated(res.application, res.event, res.privateRecord);
      setFeedback(
        `Saved HR status (${APPLICATION_STATUS_LABELS[getNormalizedStatus(res.application)]}) and private recruiter notes.`
      );
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update application status.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleScheduleInterview = async (params: {
    interviewType: InterviewInvite['interviewType'];
    interviewFormat: InterviewFormat;
    scheduledAtIso: string;
    durationMinutes: number;
    locationOrMeetingReference?: string;
    instructions: string;
  }): Promise<boolean> => {
    if (!activeApp) return false;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        interview: InterviewInvite;
        application: JobApplication;
        event: ApplicationEvent;
      }>(`/api/hr/applications/${activeApp.id}/interviews`, {
        method: 'POST',
        body: JSON.stringify({
          interviewType: params.interviewType,
          interviewFormat: params.interviewFormat,
          scheduledAt: params.scheduledAtIso,
          durationMinutes: params.durationMinutes,
          timeZone: 'Asia/Kolkata',
          locationOrMeetingReference: params.locationOrMeetingReference,
          instructions: params.instructions,
        }),
      });
      onInterviewCreated?.(res.interview, res.application, res.event);
      setFeedback(
        `Sent ${res.interview.interviewType} interview invitation to ${activeApp.candidateName}.`
      );
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule interview.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateInterviewStatus = async (
    inv: InterviewInvite,
    status: 'completed' | 'cancelled'
  ) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ interview: InterviewInvite; event: ApplicationEvent }>(
        `/api/hr/interviews/${inv.interviewId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ interviewStatus: status }),
        }
      );
      onInterviewUpdated?.(res.interview, res.event);
      setFeedback(`Interview ${inv.interviewId} marked ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update interview invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendCandidateMessage = async (messageBody: string): Promise<boolean> => {
    if (!activeApp || !messageBody) return false;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: ApplicationMessage; event: ApplicationEvent }>(
        `/api/hr/applications/${activeApp.id}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ messageBody }),
        }
      );
      onMessageSent?.(res.message, res.event);
      setFeedback(`Message sent to ${activeApp.candidateName}.`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message to candidate.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreateStructuredFeedback = async (params: {
    roundLabel: string;
    recommendation: FeedbackRecommendation;
    ratings: HrFeedbackRatings;
    strengths: string;
    growthAreas: string;
    candidateSummary: string;
    internalCalibrationNotes: string;
    sharedWithCandidate: boolean;
  }): Promise<boolean> => {
    if (!activeApp) return false;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        feedback: HrEvaluationFeedback;
        event?: ApplicationEvent | null;
      }>('/api/hr/feedback', {
        method: 'POST',
        body: JSON.stringify({
          applicationId: activeApp.id,
          ...params,
        }),
      });
      onFeedbackSaved?.(res.feedback, res.event);
      setFeedback(
        `Saved "${res.feedback.roundLabel}" scorecard (${res.feedback.overallScore}/5) for ${activeApp.candidateName}.`
      );
      return true;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save structured HR feedback.'
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const activeAppSnapshot = activeApp ? snapshotMap[activeApp.id] : undefined;
  const activeAppInvites = activeApp
    ? interviewInvites.filter((i) => i.applicationId === activeApp.id)
    : [];
  const activeAppMessages = activeApp
    ? applicationMessages.filter((m) => m.applicationId === activeApp.id)
    : [];
  const activeAppFeedbacks = activeApp
    ? hrFeedbacks.filter((f) => f.applicationId === activeApp.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Jobs &amp; Human-Reviewed Pipeline</h1>
          <p className="text-xs text-slate-600">
            Manage organization vacancies, inspect immutable candidate snapshots, update pipeline
            stages, and schedule interviews. AI never auto-rejects applicants.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewJob(!showNewJob)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] whitespace-nowrap cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {showNewJob ? 'Close Form' : 'Publish New Opening'}
        </button>
      </div>

      {error && <ErrorState message={error} />}
      {feedback && (
        <div
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900"
          role="status"
        >
          {feedback}
        </div>
      )}

      {showNewJob && <HrJobComposerForm busy={busy} onCreateJob={handleCreateJob} />}

      {/* Organization Job Status Management Strip */}
      <section className="glass-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Organization Vacancies ({jobs.length})
          </h2>
          <span className="text-[11px] text-slate-600">
            Pause or close vacancies immediately to prevent new candidate submissions.
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {jobs.map((job) => {
            const appCount = applications.filter((a) => a.jobId === job.id).length;
            return (
              <div
                key={job.id}
                className="rounded-lg border border-slate-200 bg-white/85 p-3 flex flex-col justify-between gap-2 text-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-slate-900">{job.title}</p>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        job.status === 'published'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : job.status === 'paused'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                    {job.location} · {appCount} applicant(s)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setJobFilterId(jobFilterId === job.id ? 'ALL' : job.id)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                      jobFilterId === job.id
                        ? 'border-[#1e3a6e] bg-[#1e3a6e] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {jobFilterId === job.id ? 'Showing Applicants' : 'Filter Applicants'}
                  </button>
                  {job.status !== 'published' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleJobStatus(job, 'published')}
                      className="rounded-md border border-emerald-200 bg-white px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                    >
                      Publish
                    </button>
                  )}
                  {job.status === 'published' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleJobStatus(job, 'paused')}
                      className="rounded-md border border-amber-200 bg-white px-2 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-50 cursor-pointer"
                    >
                      Pause
                    </button>
                  )}
                  {job.status !== 'closed' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleJobStatus(job, 'closed')}
                      className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      Close
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Applicant Queue */}
        <div className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Applicants ({visibleApps.length})
            </h2>
            {jobFilterId !== 'ALL' && (
              <button
                type="button"
                onClick={() => setJobFilterId('ALL')}
                className="text-xs font-medium text-[#1e3a6e] hover:underline cursor-pointer"
              >
                Show All
              </button>
            )}
          </div>

          {visibleApps.length === 0 ? (
            <div className="glass-panel rounded-xl p-6 text-xs text-slate-600">
              No candidate applications match the selected vacancy filter.
            </div>
          ) : (
            visibleApps.map((app) => {
              const st = getNormalizedStatus(app);
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => selectApplication(app)}
                  className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                    activeApp?.id === app.id
                      ? 'border-[#1e3a6e] bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">{app.candidateName}</span>
                    <ApplicationStatusBadge status={st} />
                  </div>
                  <p className="mt-1 text-xs font-medium text-slate-700">{app.jobTitle}</p>
                  <p className="mt-1 text-[11px] text-slate-600 tabular-nums">
                    Snapshot: {app.resumeLabel} · Rubric {app.atsMatchScore}%
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Applicant Review Workbench */}
        <div className="lg:col-span-8 space-y-5">
          <HrApplicantWorkbench
            activeApp={activeApp}
            busy={busy}
            interviewSessions={interviewSessions}
            activeAppInvites={activeAppInvites}
            activeAppMessages={activeAppMessages}
            activeAppFeedbacks={activeAppFeedbacks}
            snapshot={activeAppSnapshot}
            showSnapshot={showSnapshot}
            loadingSnap={loadingSnap}
            onToggleSnapshot={handleLoadSnapshot}
            onOpenProfileDrawer={setProfileDrawerCandidateId}
            onSaveStatusAndNotes={handleUpdateStatusAndPrivateNotes}
            onScheduleInterview={handleScheduleInterview}
            onUpdateInterviewStatus={handleUpdateInterviewStatus}
            onSendMessage={handleSendCandidateMessage}
            onSaveScorecard={handleCreateStructuredFeedback}
          />
        </div>
      </div>

      <CandidateProfileDrawer
        candidateId={profileDrawerCandidateId}
        onClose={() => setProfileDrawerCandidateId(null)}
      />
    </div>
  );
};
