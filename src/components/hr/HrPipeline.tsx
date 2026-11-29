import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ClipboardCheck,
  Eye,
  FileText,
  Info,
  Lock,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { CandidateProfileDrawer } from './CandidateProfileDrawer';
import { apiRequest } from '../../lib/apiClient';
import {
  FEEDBACK_RATING_LABELS,
  FEEDBACK_RECOMMENDATIONS,
} from '../../lib/hrFeedback';
import {
  APPLICATION_STATUS_LABELS,
  formatUtcInTimeZone,
  getNormalizedStatus,
} from '../../lib/jobManager';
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
  WorkplaceType,
} from '../../types/offertrust';
import {
  ApplicationStatusBadge,
  ErrorState,
  InterviewStatusBadge,
} from '../jobs/JobManagerPrimitives';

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

const HR_STATUS_OPTIONS: { value: ApplicationStatus; label: string }[] = [
  { value: 'under_review', label: 'Under Review' },
  { value: 'shortlisted', label: 'Shortlisted' },
  { value: 'assessment_pending', label: 'Assessment Pending' },
  { value: 'interview_scheduled', label: 'Interview Scheduled' },
  { value: 'selected', label: 'Selected (Offer managed separately)' },
  { value: 'not_selected', label: 'Not Selected' },
];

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
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Engineering');
  const [location, setLocation] = useState('Bengaluru (Hybrid)');
  const [workplaceType, setWorkplaceType] = useState<WorkplaceType>('Hybrid');
  const [employmentType, setEmploymentType] = useState<
    'Full-time' | 'Part-time' | 'Internship' | 'Contract'
  >('Full-time');
  const [salaryDisclosed, setSalaryDisclosed] = useState(true);
  const [compRange, setCompRange] = useState('₹18L – ₹24L CTC');
  const [educationReq, setEducationReq] = useState('B.Tech / M.Tech / MCA or equivalent');
  const [reqSkills, setReqSkills] = useState('React, TypeScript, Node.js');
  const [screeningPrompt, setScreeningPrompt] = useState(
    'What is your earliest available joining date or notice period?'
  );
  const [description, setDescription] = useState('');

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

  const [nextStatus, setNextStatus] = useState<ApplicationStatus>(
    activeApp ? getNormalizedStatus(activeApp) : 'under_review'
  );
  const [candidateStatusMsg, setCandidateStatusMsg] = useState('');
  const [privateNotes, setPrivateNotes] = useState(activeApp?.recruiterNotes || '');

  // Snapshot viewer & Profile Drawer
  const [snapshotMap, setSnapshotMap] = useState<Record<string, ResumeSnapshotRecord>>({});
  const [showSnapshot, setShowSnapshot] = useState(false);
  const [loadingSnap, setLoadingSnap] = useState(false);
  const [profileDrawerCandidateId, setProfileDrawerCandidateId] = useState<string | null>(null);

  // Interview Invite form
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [intvType, setIntvType] = useState<InterviewInvite['interviewType']>('Technical');
  const [intvFormat, setIntvFormat] = useState<InterviewFormat>('Video');
  const [intvDateTime, setIntvDateTime] = useState(() => {
    const dt = new Date(Date.now() + 48 * 60 * 60 * 1000);
    dt.setMinutes(0, 0, 0);
    return dt.toISOString().slice(0, 16);
  });
  const [intvDuration, setIntvDuration] = useState(45);
  const [intvMeetingRef, setIntvMeetingRef] = useState('');
  const [intvInstructions, setIntvInstructions] = useState(
    'Technical panel review covering core system design and submitted resume snapshot projects.'
  );

  // Candidate Messaging
  const [hrMessageBody, setHrMessageBody] = useState('');

  // Inline Structured HR Feedback
  const [showInlineFeedbackForm, setShowInlineFeedbackForm] = useState(false);
  const [fbRound, setFbRound] = useState('Technical Evaluation');
  const [fbRecommendation, setFbRecommendation] = useState<FeedbackRecommendation>('Hire');
  const [fbRatings, setFbRatings] = useState<HrFeedbackRatings>({
    technicalDepth: 4,
    problemSolving: 4,
    communicationClarity: 4,
    roleAlignment: 4,
  });
  const [fbStrengths, setFbStrengths] = useState('');
  const [fbGrowthAreas, setFbGrowthAreas] = useState('');
  const [fbCandidateSummary, setFbCandidateSummary] = useState('');
  const [fbInternalNotes, setFbInternalNotes] = useState('');
  const [fbShareWithCandidate, setFbShareWithCandidate] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectApplication = (app: JobApplication) => {
    setSelectedAppId(app.id);
    setNextStatus(getNormalizedStatus(app));
    setPrivateNotes(app.recruiterNotes || '');
    setCandidateStatusMsg('');
    setShowSnapshot(false);
    setError(null);
    setFeedback(null);
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const created = await apiRequest<JobOpening>('/api/jobs', {
        method: 'POST',
        body: JSON.stringify({
          title,
          department,
          location,
          workplaceType,
          employmentType,
          salaryDisclosureStatus: salaryDisclosed ? 'disclosed' : 'undisclosed',
          compensationRangeLabel: salaryDisclosed ? compRange : 'Compensation Not Disclosed',
          educationRequirements: educationReq,
          requiredSkills: reqSkills
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          screeningQuestions: screeningPrompt.trim()
            ? [
                {
                  id: `sq-${Date.now()}`,
                  prompt: screeningPrompt.trim(),
                  required: true,
                  type: 'text',
                },
              ]
            : [],
          description,
        }),
      });
      onJobCreated(created);
      setShowNewJob(false);
      setTitle('');
      setDescription('');
      setFeedback(`Published opening "${created.title}" (${created.id}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish job.');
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

  const handleUpdateStatusAndPrivateNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp) return;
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
        body: JSON.stringify({
          status: nextStatus,
          recruiterNotes: privateNotes,
          candidateMessage: candidateStatusMsg.trim() || undefined,
        }),
      });
      onApplicationUpdated(res.application, res.event, res.privateRecord);
      setCandidateStatusMsg('');
      setFeedback(
        `Saved HR status (${APPLICATION_STATUS_LABELS[getNormalizedStatus(res.application)]}) and private recruiter notes.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update application status.');
    } finally {
      setBusy(false);
    }
  };

  const handleScheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const isoUtc = new Date(intvDateTime).toISOString();
      const res = await apiRequest<{
        interview: InterviewInvite;
        application: JobApplication;
        event: ApplicationEvent;
      }>(`/api/hr/applications/${activeApp.id}/interviews`, {
        method: 'POST',
        body: JSON.stringify({
          interviewType: intvType,
          interviewFormat: intvFormat,
          scheduledAt: isoUtc,
          durationMinutes: intvDuration,
          timeZone: 'Asia/Kolkata',
          locationOrMeetingReference: intvMeetingRef.trim() || undefined,
          instructions: intvInstructions.trim(),
        }),
      });
      onInterviewCreated?.(res.interview, res.application, res.event);
      setNextStatus('interview_scheduled');
      setShowScheduleForm(false);
      setIntvMeetingRef('');
      setFeedback(`Sent ${res.interview.interviewType} interview invitation to ${activeApp.candidateName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule interview.');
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

  const handleSendCandidateMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp || !hrMessageBody.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: ApplicationMessage; event: ApplicationEvent }>(
        `/api/hr/applications/${activeApp.id}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ messageBody: hrMessageBody.trim() }),
        }
      );
      onMessageSent?.(res.message, res.event);
      setHrMessageBody('');
      setFeedback(`Message sent to ${activeApp.candidateName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message to candidate.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateStructuredFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp) return;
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
          roundLabel: fbRound,
          recommendation: fbRecommendation,
          ratings: fbRatings,
          strengths: fbStrengths,
          growthAreas: fbGrowthAreas,
          candidateSummary: fbCandidateSummary,
          internalCalibrationNotes: fbInternalNotes,
          sharedWithCandidate: fbShareWithCandidate,
        }),
      });
      onFeedbackSaved?.(res.feedback, res.event);
      setShowInlineFeedbackForm(false);
      setFbStrengths('');
      setFbGrowthAreas('');
      setFbCandidateSummary('');
      setFbInternalNotes('');
      setFeedback(
        `Saved "${res.feedback.roundLabel}" scorecard (${res.feedback.overallScore}/5) for ${activeApp.candidateName}.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save structured HR feedback.'
      );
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
  const isWithdrawn = activeApp ? getNormalizedStatus(activeApp) === 'withdrawn' : false;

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

      {showNewJob && (
        <form
          onSubmit={handleCreateJob}
          className="glass-panel rounded-xl p-6 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-900">Create Organization Job Opening</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Job Title *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Platform Security Engineer"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Department
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Work Mode
              </label>
              <select
                value={workplaceType}
                onChange={(e) => setWorkplaceType(e.target.value as WorkplaceType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="Remote">Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="On-site">On-site</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Employment Type
              </label>
              <select
                value={employmentType}
                onChange={(e) =>
                  setEmploymentType(
                    e.target.value as 'Full-time' | 'Part-time' | 'Internship' | 'Contract'
                  )
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="Full-time">Full-time</option>
                <option value="Part-time">Part-time</option>
                <option value="Internship">Internship</option>
                <option value="Contract">Contract</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Required Skills (comma separated)
              </label>
              <input
                type="text"
                value={reqSkills}
                onChange={(e) => setReqSkills(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 items-end">
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 mb-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={salaryDisclosed}
                  onChange={(e) => setSalaryDisclosed(e.target.checked)}
                />
                Disclose Compensation Range
              </label>
              <input
                type="text"
                disabled={!salaryDisclosed}
                value={salaryDisclosed ? compRange : 'Compensation Not Disclosed'}
                onChange={(e) => setCompRange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Education Requirements
              </label>
              <input
                type="text"
                value={educationReq}
                onChange={(e) => setEducationReq(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Screening Question (Optional)
              </label>
              <input
                type="text"
                value={screeningPrompt}
                onChange={(e) => setScreeningPrompt(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>

          <textarea
            rows={3}
            required
            placeholder="Role overview, responsibilities, and qualifications..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Publishing...' : 'Publish Job Opening'}
          </button>
        </form>
      )}

      {/* Organization Job Status Management Strip */}
      <section className="glass-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Organization Vacancies ({jobs.length})
          </h2>
          <span className="text-[11px] text-slate-500">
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
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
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
            <div className="glass-panel rounded-xl p-6 text-xs text-slate-500">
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
                  <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                    Snapshot: {app.resumeLabel} · Rubric {app.atsMatchScore}%
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Applicant Review Workbench */}
        <div className="lg:col-span-8 space-y-5">
          {activeApp ? (
            <div className="glass-panel rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{activeApp.candidateName}</h2>
                  <p className="text-xs text-slate-500">
                    {activeApp.candidateEmail}
                    {activeApp.candidatePhone ? ` · ${activeApp.candidatePhone}` : ''} · Applying
                    for {activeApp.jobTitle}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    App ID: {activeApp.id} · Submitted{' '}
                    {formatUtcInTimeZone(activeApp.submittedAt || activeApp.createdAt, 'Asia/Kolkata').dateLabel}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setProfileDrawerCandidateId(activeApp.candidateId)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 cursor-pointer"
                  >
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    View Candidate Profile
                  </button>
                  <ApplicationStatusBadge status={getNormalizedStatus(activeApp)} />
                  <span className="font-mono text-xs font-bold text-slate-800 tabular-nums">
                    {activeApp.atsMatchScore}% Skill Match
                  </span>
                </div>
              </div>

              {/* Immutable Frozen Resume Snapshot Viewer */}
              <div className="rounded-xl border border-slate-200 bg-white/80 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-[#1e3a6e]" aria-hidden="true" />
                      Immutable Submitted Resume Snapshot: {activeApp.resumeLabel}
                    </p>
                    {activeApp.submittedResumeHash && (
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500 break-all">
                        SHA-256: {activeApp.submittedResumeHash}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleLoadSnapshot}
                    disabled={loadingSnap}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {showSnapshot
                      ? 'Hide Snapshot'
                      : loadingSnap
                      ? 'Loading...'
                      : 'Inspect Frozen Snapshot'}
                  </button>
                </div>

                {showSnapshot && activeAppSnapshot && (
                  <pre className="rounded-lg border border-slate-200 bg-slate-50 p-3 whitespace-pre-wrap font-sans text-xs text-slate-700 leading-relaxed max-h-64 overflow-y-auto">
                    {activeAppSnapshot.textPreview}
                  </pre>
                )}

                {activeApp.coverLetterSnapshot && (
                  <p className="text-xs text-slate-600 border-t border-slate-100 pt-2">
                    <strong className="text-slate-900">Cover Letter:</strong>{' '}
                    {activeApp.coverLetterSnapshot}
                  </p>
                )}

                {activeApp.screeningAnswers && activeApp.screeningAnswers.length > 0 && (
                  <div className="border-t border-slate-100 pt-2 space-y-1.5 text-xs">
                    <p className="font-semibold text-slate-900">Screening Responses</p>
                    {activeApp.screeningAnswers.map((sa) => (
                      <p key={sa.questionId} className="text-slate-600">
                        <span className="text-slate-500">{sa.prompt}</span>{' '}
                        <strong className="text-slate-900">{sa.answer || 'No response'}</strong>
                      </p>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                  <p className="font-semibold text-emerald-700">Matched Evidence</p>
                  <p className="mt-1 text-slate-700">
                    {activeApp.matchedSkills.join(' · ') || 'None'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3.5">
                  <p className="font-semibold text-amber-700">Missing Mandatory Terms</p>
                  <p className="mt-1 text-slate-700">
                    {activeApp.missingSkills.join(' · ') || 'None detected'}
                  </p>
                </div>
              </div>

              {/* Status Update + Separate HR-Private Notes */}
              <form
                onSubmit={handleUpdateStatusAndPrivateNotes}
                className="space-y-4 border-t border-slate-100 pt-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="hr-status-select" className="block text-xs font-medium text-slate-700">
                      Pipeline Decision / Status
                    </label>
                    <select
                      id="hr-status-select"
                      disabled={isWithdrawn}
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as ApplicationStatus)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-100"
                    >
                      {HR_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="hr-candidate-visible-msg"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Candidate-Visible Status Note (Optional)
                    </label>
                    <input
                      id="hr-candidate-visible-msg"
                      type="text"
                      disabled={isWithdrawn}
                      value={candidateStatusMsg}
                      onChange={(e) => setCandidateStatusMsg(e.target.value)}
                      placeholder="Appears on candidate timeline..."
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-1.5">
                  <label
                    htmlFor="hr-private-notes"
                    className="flex items-center gap-1.5 text-xs font-bold text-amber-900"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Internal Recruiter Notes (HR-Private — Never exposed to candidate)
                  </label>
                  <textarea
                    id="hr-private-notes"
                    rows={2}
                    value={privateNotes}
                    onChange={(e) => setPrivateNotes(e.target.value)}
                    placeholder="Record calibration rubric observations or panel notes..."
                    className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="submit"
                    disabled={busy || isWithdrawn}
                    className="rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? 'Saving...' : 'Save Status & Private Notes'}
                  </button>
                  <span className="text-[11px] text-slate-500">
                    Selecting an applicant does not auto-issue an Offer; issue signed offers in Offer
                    Issuance.
                  </span>
                </div>
              </form>

              {/* HR Interview Scheduling & Invitations */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-[#1e3a6e]" aria-hidden="true" />
                    Interview Invitations ({activeAppInvites.length})
                  </h3>
                  {!isWithdrawn && (
                    <button
                      type="button"
                      onClick={() => setShowScheduleForm((v) => !v)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 cursor-pointer"
                    >
                      {showScheduleForm ? 'Cancel Schedule' : 'Schedule Interview Invite'}
                    </button>
                  )}
                </div>

                {showScheduleForm && (
                  <form
                    onSubmit={handleScheduleInterview}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Interview Round
                        </label>
                        <select
                          value={intvType}
                          onChange={(e) =>
                            setIntvType(e.target.value as InterviewInvite['interviewType'])
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                        >
                          <option value="Technical">Technical</option>
                          <option value="Behavioral">Behavioral</option>
                          <option value="HR">HR</option>
                          <option value="Assessment">Assessment</option>
                          <option value="Final">Final</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Format
                        </label>
                        <select
                          value={intvFormat}
                          onChange={(e) => setIntvFormat(e.target.value as InterviewFormat)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                        >
                          <option value="Video">Video</option>
                          <option value="Technical Panel">Technical Panel</option>
                          <option value="Phone">Phone</option>
                          <option value="In-person">In-person</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Local Date &amp; Time
                        </label>
                        <input
                          type="datetime-local"
                          required
                          value={intvDateTime}
                          onChange={(e) => setIntvDateTime(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Duration (minutes)
                        </label>
                        <input
                          type="number"
                          min={15}
                          max={240}
                          value={intvDuration}
                          onChange={(e) => setIntvDuration(Number(e.target.value))}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Meeting Link / Venue Reference (Optional auto-generated if empty)
                      </label>
                      <input
                        type="text"
                        value={intvMeetingRef}
                        onChange={(e) => setIntvMeetingRef(e.target.value)}
                        placeholder="https://meet.ofrion.in/room/..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Candidate Instructions
                      </label>
                      <textarea
                        rows={2}
                        value={intvInstructions}
                        onChange={(e) => setIntvInstructions(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#1e3a6e] px-4 py-2 font-medium text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
                    >
                      Send Interview Invitation
                    </button>
                  </form>
                )}

                {activeAppInvites.map((inv) => (
                  <div
                    key={inv.interviewId}
                    className="rounded-lg border border-slate-200 bg-white p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">
                          {inv.interviewType} ({inv.interviewFormat})
                        </span>
                        <InterviewStatusBadge status={inv.interviewStatus} />
                      </div>
                      <p className="text-slate-600 mt-0.5 tabular-nums">
                        {formatUtcInTimeZone(inv.scheduledAt, 'Asia/Kolkata').fullLabel} ·{' '}
                        {inv.durationMinutes} min
                      </p>
                      {inv.candidateResponse && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Candidate action: <strong>{inv.candidateResponse.action}</strong>
                          {inv.candidateResponse.reason ? ` — ${inv.candidateResponse.reason}` : ''}
                        </p>
                      )}
                    </div>
                    {!['cancelled', 'completed'].includes(inv.interviewStatus) && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUpdateInterviewStatus(inv, 'completed')}
                          className="rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                        >
                          Mark Completed
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUpdateInterviewStatus(inv, 'cancelled')}
                          className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* HR <-> Candidate Messaging Thread */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-[#1e3a6e]" aria-hidden="true" />
                  Candidate Messages ({activeAppMessages.length})
                </h3>
                {activeAppMessages.length > 0 && (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {activeAppMessages.map((msg) => (
                      <div
                        key={msg.messageId}
                        className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
                      >
                        <p className="text-[11px] text-slate-500">
                          <strong className="text-slate-800">{msg.senderName}</strong> (
                          {msg.senderRole}) ·{' '}
                          {formatUtcInTimeZone(msg.createdAt, 'Asia/Kolkata').fullLabel}
                        </p>
                        <p className="mt-0.5 text-slate-700">{msg.messageBody}</p>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleSendCandidateMessage} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={hrMessageBody}
                    onChange={(e) => setHrMessageBody(e.target.value)}
                    placeholder={`Send a candidate-visible update to ${activeApp.candidateName}...`}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busy || !hrMessageBody.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Send Message
                  </button>
                </form>
              </div>

              {/* Inline Structured HR Feedback */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <ClipboardCheck className="h-3.5 w-3.5 text-[#1e3a6e]" aria-hidden="true" />
                    Structured Evaluation Feedback ({activeAppFeedbacks.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowInlineFeedbackForm((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#1e3a6e] hover:bg-slate-50 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    {showInlineFeedbackForm ? 'Close Form' : 'Record Scorecard'}
                  </button>
                </div>

                {showInlineFeedbackForm && (
                  <form
                    onSubmit={handleCreateStructuredFeedback}
                    className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3 text-xs"
                  >
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Round Label *
                        </label>
                        <input
                          type="text"
                          required
                          value={fbRound}
                          onChange={(e) => setFbRound(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Recommendation *
                        </label>
                        <select
                          value={fbRecommendation}
                          onChange={(e) =>
                            setFbRecommendation(e.target.value as FeedbackRecommendation)
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                        >
                          {FEEDBACK_RECOMMENDATIONS.map((rec) => (
                            <option key={rec} value={rec}>
                              {rec}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {FEEDBACK_RATING_LABELS.map((dim) => (
                        <div
                          key={dim.key}
                          className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                        >
                          <span className="font-medium text-slate-700">{dim.label}</span>
                          <select
                            aria-label={dim.label}
                            value={fbRatings[dim.key]}
                            onChange={(e) =>
                              setFbRatings((prev) => ({
                                ...prev,
                                [dim.key]: Number(e.target.value),
                              }))
                            }
                            className="rounded border border-slate-200 px-1.5 py-0.5 text-xs tabular-nums"
                          >
                            {[1, 2, 3, 4, 5].map((n) => (
                              <option key={n} value={n}>
                                {n}/5
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <textarea
                        rows={2}
                        required
                        value={fbStrengths}
                        onChange={(e) => setFbStrengths(e.target.value)}
                        placeholder="Observed strengths *"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                      />
                      <textarea
                        rows={2}
                        value={fbGrowthAreas}
                        onChange={(e) => setFbGrowthAreas(e.target.value)}
                        placeholder="Actionable growth areas (optional)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                      />
                    </div>

                    <textarea
                      rows={2}
                      required
                      value={fbCandidateSummary}
                      onChange={(e) => setFbCandidateSummary(e.target.value)}
                      placeholder="Candidate-visible constructive summary *"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                    />
                    <textarea
                      rows={2}
                      value={fbInternalNotes}
                      onChange={(e) => setFbInternalNotes(e.target.value)}
                      placeholder="HR-private calibration notes (strictly hidden from candidate)"
                      className="w-full rounded-lg border border-amber-200 bg-amber-50/50 px-2.5 py-1.5"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={fbShareWithCandidate}
                          onChange={(e) => setFbShareWithCandidate(e.target.checked)}
                        />
                        <span>Share constructive summary with candidate</span>
                      </label>
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-lg bg-[#1e3a6e] px-3.5 py-1.5 font-medium text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
                      >
                        Save Scorecard
                      </button>
                    </div>
                  </form>
                )}

                {activeAppFeedbacks.length > 0 && (
                  <div className="space-y-2">
                    {activeAppFeedbacks.map((fb) => (
                      <div
                        key={fb.id}
                        className="rounded-lg border border-slate-200 bg-white p-3 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {fb.roundLabel} · {fb.recommendation}
                          </span>
                          <span className="font-mono font-bold text-[#1e3a6e] tabular-nums">
                            {fb.overallScore.toFixed(1)}/5.0 ·{' '}
                            {fb.sharedWithCandidate ? 'Shared' : 'HR-Private'}
                          </span>
                        </div>
                        <p className="text-slate-600">{fb.candidateSummary}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-start gap-2 rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600">
                <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Human review policy: AI screening indicators assist prioritization and never
                  automatically reject candidates.
                </span>
              </div>

              {interviewSessions.length > 0 && (
                <div className="border-t border-slate-100 pt-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    HR-Evaluated Structured Interview Scorecards ({interviewSessions.length})
                  </p>
                  {interviewSessions.slice(0, 2).map((s) => (
                    <div key={s.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
                      <p className="font-semibold text-slate-900">
                        {s.candidateName} · {s.jobTitle} ({s.interviewType})
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        {s.turns.length} evaluated response(s) · Latest score:{' '}
                        <strong className="tabular-nums">
                          {s.turns[s.turns.length - 1]?.overallTurnScore ?? 'N/A'}/100
                        </strong>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="glass-panel rounded-xl p-10 text-center text-xs text-slate-500">
              Select an applicant from the queue to inspect frozen snapshot evidence and update
              hiring status.
            </div>
          )}
        </div>
      </div>

      <CandidateProfileDrawer
        candidateId={profileDrawerCandidateId}
        onClose={() => setProfileDrawerCandidateId(null)}
      />
    </div>
  );
};
