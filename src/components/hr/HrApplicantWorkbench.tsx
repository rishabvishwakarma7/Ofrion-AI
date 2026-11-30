import React, { useEffect, useState } from 'react';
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
import {
  FEEDBACK_RATING_LABELS,
  FEEDBACK_RECOMMENDATIONS,
} from '../../lib/hrFeedback';
import {
  formatUtcInTimeZone,
  getNormalizedStatus,
} from '../../lib/jobManager';
import type {
  ApplicationMessage,
  ApplicationStatus,
  FeedbackRecommendation,
  HrEvaluationFeedback,
  HrFeedbackRatings,
  InterviewFormat,
  InterviewInvite,
  InterviewSession,
  JobApplication,
  ResumeSnapshotRecord,
} from '../../types/offertrust';
import {
  ApplicationStatusBadge,
  InterviewStatusBadge,
} from '../jobs/JobManagerPrimitives';

const HR_STATUS_OPTIONS: { value: ApplicationStatus; label: string }[] = [
  { value: 'under_review', label: 'Under Review' },
  { value: 'shortlisted', label: 'Shortlisted' },
  { value: 'assessment_pending', label: 'Assessment Pending' },
  { value: 'interview_scheduled', label: 'Interview Scheduled' },
  { value: 'selected', label: 'Selected (Offer managed separately)' },
  { value: 'not_selected', label: 'Not Selected' },
];

interface HrApplicantWorkbenchProps {
  activeApp: JobApplication | null;
  busy: boolean;
  interviewSessions: InterviewSession[];
  activeAppInvites: InterviewInvite[];
  activeAppMessages: ApplicationMessage[];
  activeAppFeedbacks: HrEvaluationFeedback[];
  snapshot?: ResumeSnapshotRecord;
  showSnapshot: boolean;
  loadingSnap: boolean;
  onToggleSnapshot: () => void;
  onOpenProfileDrawer: (candidateId: string) => void;
  onSaveStatusAndNotes: (params: {
    status: ApplicationStatus;
    recruiterNotes: string;
    candidateMessage?: string;
  }) => Promise<boolean>;
  onScheduleInterview: (params: {
    interviewType: InterviewInvite['interviewType'];
    interviewFormat: InterviewFormat;
    scheduledAtIso: string;
    durationMinutes: number;
    locationOrMeetingReference?: string;
    instructions: string;
  }) => Promise<boolean>;
  onUpdateInterviewStatus: (
    invite: InterviewInvite,
    status: 'completed' | 'cancelled'
  ) => Promise<void>;
  onSendMessage: (messageBody: string) => Promise<boolean>;
  onSaveScorecard: (params: {
    roundLabel: string;
    recommendation: FeedbackRecommendation;
    ratings: HrFeedbackRatings;
    strengths: string;
    growthAreas: string;
    candidateSummary: string;
    internalCalibrationNotes: string;
    sharedWithCandidate: boolean;
  }) => Promise<boolean>;
}

export const HrApplicantWorkbench: React.FC<HrApplicantWorkbenchProps> = ({
  activeApp,
  busy,
  interviewSessions,
  activeAppInvites,
  activeAppMessages,
  activeAppFeedbacks,
  snapshot,
  showSnapshot,
  loadingSnap,
  onToggleSnapshot,
  onOpenProfileDrawer,
  onSaveStatusAndNotes,
  onScheduleInterview,
  onUpdateInterviewStatus,
  onSendMessage,
  onSaveScorecard,
}) => {
  const [nextStatus, setNextStatus] = useState<ApplicationStatus>(
    activeApp ? getNormalizedStatus(activeApp) : 'under_review'
  );
  const [candidateStatusMsg, setCandidateStatusMsg] = useState('');
  const [privateNotes, setPrivateNotes] = useState(activeApp?.recruiterNotes || '');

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

  useEffect(() => {
    if (!activeApp) return;
    setNextStatus(getNormalizedStatus(activeApp));
    setPrivateNotes(activeApp.recruiterNotes || '');
    setCandidateStatusMsg('');
  }, [activeApp?.id, activeApp?.recruiterNotes, activeApp?.applicationStatus, activeApp?.stage]);

  if (!activeApp) {
    return (
      <div className="glass-panel rounded-xl p-10 text-center text-xs text-slate-600">
        Select an applicant from the queue to inspect frozen snapshot evidence and update hiring
        status.
      </div>
    );
  }

  const isWithdrawn = getNormalizedStatus(activeApp) === 'withdrawn';

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onSaveStatusAndNotes({
      status: nextStatus,
      recruiterNotes: privateNotes,
      candidateMessage: candidateStatusMsg.trim() || undefined,
    });
    if (ok) {
      setCandidateStatusMsg('');
    }
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onScheduleInterview({
      interviewType: intvType,
      interviewFormat: intvFormat,
      scheduledAtIso: new Date(intvDateTime).toISOString(),
      durationMinutes: intvDuration,
      locationOrMeetingReference: intvMeetingRef.trim() || undefined,
      instructions: intvInstructions.trim(),
    });
    if (ok) {
      setNextStatus('interview_scheduled');
      setShowScheduleForm(false);
      setIntvMeetingRef('');
    }
  };

  const handleMessageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hrMessageBody.trim()) return;
    const ok = await onSendMessage(hrMessageBody.trim());
    if (ok) {
      setHrMessageBody('');
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onSaveScorecard({
      roundLabel: fbRound,
      recommendation: fbRecommendation,
      ratings: fbRatings,
      strengths: fbStrengths,
      growthAreas: fbGrowthAreas,
      candidateSummary: fbCandidateSummary,
      internalCalibrationNotes: fbInternalNotes,
      sharedWithCandidate: fbShareWithCandidate,
    });
    if (ok) {
      setShowInlineFeedbackForm(false);
      setFbStrengths('');
      setFbGrowthAreas('');
      setFbCandidateSummary('');
      setFbInternalNotes('');
    }
  };

  return (
    <div className="glass-panel rounded-xl p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{activeApp.candidateName}</h2>
          <p className="text-xs text-slate-600">
            {activeApp.candidateEmail}
            {activeApp.candidatePhone ? ` · ${activeApp.candidatePhone}` : ''} · Applying for{' '}
            {activeApp.jobTitle}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-600">
            App ID: {activeApp.id} · Submitted{' '}
            {formatUtcInTimeZone(activeApp.submittedAt || activeApp.createdAt, 'Asia/Kolkata').dateLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenProfileDrawer(activeApp.candidateId)}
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
            onClick={onToggleSnapshot}
            disabled={loadingSnap}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            {showSnapshot ? 'Hide Snapshot' : loadingSnap ? 'Loading...' : 'Inspect Frozen Snapshot'}
          </button>
        </div>

        {showSnapshot && snapshot && (
          <pre className="rounded-lg border border-slate-200 bg-slate-50 p-3 whitespace-pre-wrap font-sans text-xs text-slate-700 leading-relaxed max-h-64 overflow-y-auto">
            {snapshot.textPreview}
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
                <span className="text-slate-600">{sa.prompt}</span>{' '}
                <strong className="text-slate-900">{sa.answer || 'No response'}</strong>
              </p>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <p className="font-semibold text-emerald-700">Matched Evidence</p>
          <p className="mt-1 text-slate-700">{activeApp.matchedSkills.join(' · ') || 'None'}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3.5">
          <p className="font-semibold text-amber-700">Missing Mandatory Terms</p>
          <p className="mt-1 text-slate-700">
            {activeApp.missingSkills.join(' · ') || 'None detected'}
          </p>
        </div>
      </div>

      {/* Status Update + Separate HR-Private Notes */}
      <form onSubmit={handleStatusSubmit} className="space-y-4 border-t border-slate-100 pt-4">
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
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs placeholder:text-slate-500"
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
            className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs placeholder:text-slate-500"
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
          <span className="text-[11px] text-slate-600">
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
            onSubmit={handleScheduleSubmit}
            className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="hr-intv-round" className="block font-medium text-slate-700 mb-1">
                  Interview Round
                </label>
                <select
                  id="hr-intv-round"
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
                <label htmlFor="hr-intv-format" className="block font-medium text-slate-700 mb-1">
                  Format
                </label>
                <select
                  id="hr-intv-format"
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
                <label htmlFor="hr-intv-datetime" className="block font-medium text-slate-700 mb-1">
                  Local Date &amp; Time
                </label>
                <input
                  id="hr-intv-datetime"
                  type="datetime-local"
                  required
                  value={intvDateTime}
                  onChange={(e) => setIntvDateTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                />
              </div>
              <div>
                <label htmlFor="hr-intv-duration" className="block font-medium text-slate-700 mb-1">
                  Duration (minutes)
                </label>
                <input
                  id="hr-intv-duration"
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
              <label htmlFor="hr-intv-ref" className="block font-medium text-slate-700 mb-1">
                Meeting Link / Venue Reference (Optional auto-generated if empty)
              </label>
              <input
                id="hr-intv-ref"
                type="text"
                value={intvMeetingRef}
                onChange={(e) => setIntvMeetingRef(e.target.value)}
                placeholder="https://meet.ofrion.in/room/..."
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 placeholder:text-slate-500"
              />
            </div>
            <div>
              <label htmlFor="hr-intv-instructions" className="block font-medium text-slate-700 mb-1">
                Candidate Instructions
              </label>
              <textarea
                id="hr-intv-instructions"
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
                <p className="text-[11px] text-slate-600 mt-0.5">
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
                  onClick={() => onUpdateInterviewStatus(inv, 'completed')}
                  className="rounded-md border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                >
                  Mark Completed
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onUpdateInterviewStatus(inv, 'cancelled')}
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
                <p className="text-[11px] text-slate-600">
                  <strong className="text-slate-800">{msg.senderName}</strong> ({msg.senderRole}) ·{' '}
                  {formatUtcInTimeZone(msg.createdAt, 'Asia/Kolkata').fullLabel}
                </p>
                <p className="mt-0.5 text-slate-700">{msg.messageBody}</p>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleMessageSubmit} className="flex items-center gap-2">
          <label htmlFor="hr-direct-message-input" className="sr-only">
            Message to candidate
          </label>
          <input
            id="hr-direct-message-input"
            type="text"
            value={hrMessageBody}
            onChange={(e) => setHrMessageBody(e.target.value)}
            placeholder={`Send a candidate-visible update to ${activeApp.candidateName}...`}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs placeholder:text-slate-500"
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
            onSubmit={handleFeedbackSubmit}
            className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3 text-xs"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label htmlFor="hr-fb-round" className="block font-medium text-slate-700 mb-1">
                  Round Label *
                </label>
                <input
                  id="hr-fb-round"
                  type="text"
                  required
                  value={fbRound}
                  onChange={(e) => setFbRound(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                />
              </div>
              <div>
                <label
                  htmlFor="hr-fb-recommendation"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Recommendation *
                </label>
                <select
                  id="hr-fb-recommendation"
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
                  <label htmlFor={`hr-fb-rating-${dim.key}`} className="font-medium text-slate-700">
                    {dim.label}
                  </label>
                  <select
                    id={`hr-fb-rating-${dim.key}`}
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
              <div>
                <label htmlFor="hr-fb-strengths" className="sr-only">
                  Observed strengths
                </label>
                <textarea
                  id="hr-fb-strengths"
                  rows={2}
                  required
                  value={fbStrengths}
                  onChange={(e) => setFbStrengths(e.target.value)}
                  placeholder="Observed strengths *"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 placeholder:text-slate-500"
                />
              </div>
              <div>
                <label htmlFor="hr-fb-growth" className="sr-only">
                  Actionable growth areas
                </label>
                <textarea
                  id="hr-fb-growth"
                  rows={2}
                  value={fbGrowthAreas}
                  onChange={(e) => setFbGrowthAreas(e.target.value)}
                  placeholder="Actionable growth areas (optional)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 placeholder:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="hr-fb-summary" className="sr-only">
                Candidate-visible constructive summary
              </label>
              <textarea
                id="hr-fb-summary"
                rows={2}
                required
                value={fbCandidateSummary}
                onChange={(e) => setFbCandidateSummary(e.target.value)}
                placeholder="Candidate-visible constructive summary *"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 placeholder:text-slate-500"
              />
            </div>
            <div>
              <label htmlFor="hr-fb-internal" className="sr-only">
                HR-private calibration notes
              </label>
              <textarea
                id="hr-fb-internal"
                rows={2}
                value={fbInternalNotes}
                onChange={(e) => setFbInternalNotes(e.target.value)}
                placeholder="HR-private calibration notes (strictly hidden from candidate)"
                className="w-full rounded-lg border border-amber-200 bg-amber-50/50 px-2.5 py-1.5 placeholder:text-slate-500"
              />
            </div>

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
          Human review policy: AI screening indicators assist prioritization and never automatically
          reject candidates.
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
  );
};
