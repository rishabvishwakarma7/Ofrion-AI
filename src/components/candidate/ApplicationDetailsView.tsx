import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileText,
  MessageSquare,
  MessageSquareCode,
  Send,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { FEEDBACK_RATING_LABELS } from '../../lib/hrFeedback';
import {
  canTransitionApplicationStatus,
  formatUtcInTimeZone,
  getNormalizedStatus,
} from '../../lib/jobManager';
import type {
  ApplicationEvent,
  ApplicationMessage,
  CandidateProcessFeedback,
  HrEvaluationFeedback,
  InterviewInvite,
  JobApplication,
  ResumeSnapshotRecord,
} from '../../types/offertrust';
import {
  ApplicationStatusBadge,
  ApplicationTimeline,
  CompanyBadge,
  ConfirmationDialog,
  ErrorState,
  InterviewStatusBadge,
} from '../jobs/JobManagerPrimitives';

interface ApplicationDetailsViewProps {
  application: JobApplication;
  events: ApplicationEvent[];
  messages: ApplicationMessage[];
  interviews: InterviewInvite[];
  hrFeedbacks?: HrEvaluationFeedback[];
  processFeedback?: CandidateProcessFeedback | null;
  timeZone?: string;
  onBack: () => void;
  onWithdrawn: (updated: JobApplication, event: ApplicationEvent) => void;
  onMessageSent: (msg: ApplicationMessage) => void;
  onProcessFeedbackSaved?: (saved: CandidateProcessFeedback) => void;
  onOpenInterviews: () => void;
  onOpenCoach: (jobTitle: string) => void;
}

export const ApplicationDetailsView: React.FC<ApplicationDetailsViewProps> = ({
  application,
  events,
  messages,
  interviews,
  hrFeedbacks = [],
  processFeedback = null,
  timeZone = 'Asia/Kolkata',
  onBack,
  onWithdrawn,
  onMessageSent,
  onProcessFeedbackSaved,
  onOpenInterviews,
  onOpenCoach,
}) => {
  const [snapshot, setSnapshot] = useState<ResumeSnapshotRecord | null>(null);
  const [showSnapshot, setShowSnapshot] = useState(false);
  const [loadingSnap, setLoadingSnap] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Hiring Process Feedback Form
  const [clarityRating, setClarityRating] = useState(processFeedback?.clarityRating ?? 5);
  const [communicationRating, setCommunicationRating] = useState(
    processFeedback?.communicationRating ?? 5
  );
  const [fairnessRating, setFairnessRating] = useState(processFeedback?.fairnessRating ?? 5);
  const [processComment, setProcessComment] = useState(processFeedback?.comment ?? '');
  const [processAnonymous, setProcessAnonymous] = useState(
    processFeedback?.isAnonymous ?? false
  );
  const [savingProcessFb, setSavingProcessFb] = useState(false);
  const [processFbNotice, setProcessFbNotice] = useState<string | null>(null);

  const status = getNormalizedStatus(application);
  const canWithdraw = canTransitionApplicationStatus(status, 'withdrawn', 'candidate').allowed;
  const appEvents = events.filter((e) => e.applicationId === application.id);
  const appMessages = messages.filter((m) => m.applicationId === application.id);
  const appInterviews = interviews.filter((i) => i.applicationId === application.id);
  const sharedFeedbacks = hrFeedbacks.filter((f) => f.applicationId === application.id);

  const loadSnapshot = async (): Promise<ResumeSnapshotRecord | null> => {
    if (snapshot) return snapshot;
    setLoadingSnap(true);
    setError(null);
    try {
      const res = await apiRequest<ResumeSnapshotRecord>(
        `/api/applications/${application.id}/snapshot`
      );
      setSnapshot(res);
      return res;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load submitted snapshot.');
      return null;
    } finally {
      setLoadingSnap(false);
    }
  };

  const handleTogglePreview = async () => {
    if (showSnapshot) {
      setShowSnapshot(false);
      return;
    }
    const loaded = await loadSnapshot();
    if (loaded) setShowSnapshot(true);
  };

  const handleDownloadSnapshot = async () => {
    const loaded = await loadSnapshot();
    if (!loaded) return;
    if (loaded.uploadedContentBase64) {
      const byteCharacters = atob(loaded.uploadedContentBase64);
      const byteArray = new Uint8Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i += 1) {
        byteArray[i] = byteCharacters.charCodeAt(i);
      }
      const blob = new Blob([byteArray], { type: loaded.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = loaded.fileName;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const blob = new Blob([loaded.textPreview], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${application.id}_frozen_resume.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyBody.trim()) return;
    setSendingMsg(true);
    setError(null);
    try {
      const created = await apiRequest<ApplicationMessage>(
        `/api/applications/${application.id}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ messageBody: replyBody.trim() }),
        }
      );
      onMessageSent(created);
      setReplyBody('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleSaveProcessFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!processComment.trim()) return;
    setSavingProcessFb(true);
    setError(null);
    setProcessFbNotice(null);
    try {
      const saved = await apiRequest<CandidateProcessFeedback>(
        `/api/applications/${application.id}/process-feedback`,
        {
          method: 'POST',
          body: JSON.stringify({
            clarityRating,
            communicationRating,
            fairnessRating,
            comment: processComment,
            isAnonymous: processAnonymous,
          }),
        }
      );
      onProcessFeedbackSaved?.(saved);
      setProcessFbNotice(
        saved.isAnonymous
          ? 'Your anonymous hiring process review was submitted to HR.'
          : 'Your hiring process review was submitted to HR.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit hiring process feedback.'
      );
    } finally {
      setSavingProcessFb(false);
    }
  };

  const handleConfirmWithdraw = async () => {
    setWithdrawing(true);
    setError(null);
    try {
      const res = await apiRequest<{ application: JobApplication; event: ApplicationEvent }>(
        `/api/applications/${application.id}/withdraw`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: withdrawReason.trim() }),
        }
      );
      onWithdrawn(res.application, res.event);
      setWithdrawOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to withdraw application.');
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to My Applications
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenCoach(application.jobTitle)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 cursor-pointer"
          >
            <MessageSquareCode className="h-3.5 w-3.5" aria-hidden="true" />
            Open AI Interview Coach
          </button>
          {canWithdraw && (
            <button
              type="button"
              onClick={() => setWithdrawOpen(true)}
              className="rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              Withdraw Application
            </button>
          )}
        </div>
      </div>

      {error && <ErrorState message={error} />}

      {/* Overview Header */}
      <section className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <CompanyBadge
              name={application.organizationName}
              verified={true}
              subtitle={`Application ID: ${application.id}`}
            />
            <h1 className="text-2xl font-bold text-slate-900">{application.jobTitle}</h1>
          </div>
          <ApplicationStatusBadge status={status} />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-slate-100 pt-4 text-xs">
          <div>
            <p className="text-slate-500">Applied Date</p>
            <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
              {formatUtcInTimeZone(application.submittedAt || application.createdAt, timeZone).fullLabel}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Last Updated</p>
            <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
              {formatUtcInTimeZone(application.updatedAt || application.createdAt, timeZone).fullLabel}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Candidate Contact Disclosed</p>
            <p className="mt-0.5 font-medium text-slate-800">
              {application.candidateEmail}
              {application.candidatePhone ? ` · ${application.candidatePhone}` : ''}
            </p>
          </div>
        </div>

        {status === 'selected' && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
            <strong>Selection vs Offer Notice:</strong> Being marked <em>Selected</em> completes
            the hiring pipeline stage. Any official digitally signed Employment Offer letter is
            issued and managed separately inside <strong>Consent CTC Sharing / Offer Passport</strong>.
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Submitted Documents + Timeline */}
        <div className="lg:col-span-7 space-y-6">
          {/* Immutable Resume Snapshot */}
          <section className="glass-panel rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
                  Submitted Resume Snapshot (Immutable)
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Version: <strong>{application.resumeLabel}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePreview}
                  disabled={loadingSnap}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  {showSnapshot ? 'Hide Snapshot' : loadingSnap ? 'Loading...' : 'Preview Snapshot'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSnapshot}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1e3a6e] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download
                </button>
              </div>
            </div>

            {application.submittedResumeHash && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px]">
                <p className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  SHA-256 Frozen Snapshot Fingerprint
                </p>
                <p className="mt-0.5 font-mono text-slate-600 break-all">
                  {application.submittedResumeHash}
                </p>
                <p className="mt-1 text-slate-500">
                  Edits or deletions made to your Career Studio resume after submission do not alter
                  this record.
                </p>
              </div>
            )}

            {showSnapshot && snapshot && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
                <p className="font-bold text-slate-900">
                  Frozen Content ({snapshot.fileName})
                </p>
                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 leading-relaxed max-h-72 overflow-y-auto">
                  {snapshot.textPreview}
                </pre>
              </div>
            )}

            {application.coverLetterSnapshot && (
              <div className="border-t border-slate-100 pt-3 text-xs">
                <p className="font-bold text-slate-900">Cover Letter</p>
                <p className="mt-1 text-slate-600 leading-relaxed">
                  {application.coverLetterSnapshot}
                </p>
              </div>
            )}

            {application.screeningAnswers && application.screeningAnswers.length > 0 && (
              <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
                <p className="font-bold text-slate-900">Submitted Screening Answers</p>
                {application.screeningAnswers.map((sa) => (
                  <div key={sa.questionId} className="rounded-lg bg-slate-50 p-2.5">
                    <p className="text-slate-500">{sa.prompt}</p>
                    <p className="mt-0.5 font-medium text-slate-900">
                      {sa.answer || 'No response'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Append-only Application Timeline */}
          <section className="glass-panel rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">
              Application Event Timeline ({appEvents.length})
            </h2>
            <ApplicationTimeline events={appEvents} timeZone={timeZone} />
          </section>
        </div>

        {/* Right: Interviews + Recruiter Communication */}
        <div className="lg:col-span-5 space-y-6">
          <section className="glass-panel rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
                Linked Interviews ({appInterviews.length})
              </h2>
              <button
                type="button"
                onClick={onOpenInterviews}
                className="text-xs font-semibold text-[#1e3a6e] hover:underline cursor-pointer"
              >
                Manage All
              </button>
            </div>

            {appInterviews.length === 0 ? (
              <p className="text-xs text-slate-500">
                No interview invitations scheduled yet for this application.
              </p>
            ) : (
              appInterviews.map((inv) => {
                const when = formatUtcInTimeZone(inv.scheduledAt, timeZone);
                return (
                  <div
                    key={inv.interviewId}
                    className="rounded-lg border border-slate-200 bg-white/80 p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {inv.interviewType} · {inv.interviewFormat}
                      </span>
                      <InterviewStatusBadge status={inv.interviewStatus} />
                    </div>
                    <p className="text-slate-600 tabular-nums">
                      {when.fullLabel} ({inv.durationMinutes} min)
                    </p>
                    <p className="text-slate-500">{inv.instructions}</p>
                    <button
                      type="button"
                      onClick={onOpenInterviews}
                      className="text-xs font-semibold text-[#1e3a6e] hover:underline cursor-pointer"
                    >
                      Respond / View Meeting Details →
                    </button>
                  </div>
                );
              })
            )}
          </section>

          <section className="glass-panel rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
              Recruiter Communication ({appMessages.length})
            </h2>

            <div className="space-y-2.5 max-h-64 overflow-y-auto">
              {appMessages.length === 0 ? (
                <p className="text-xs text-slate-500">No recruiter messages yet.</p>
              ) : (
                appMessages.map((msg) => (
                  <div
                    key={msg.messageId}
                    className={`rounded-lg border p-3 text-xs ${
                      msg.senderRole === 'candidate'
                        ? 'border-[#1e3a6e]/20 bg-blue-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <strong className="text-slate-800">
                        {msg.senderName} ({msg.senderRole === 'candidate' ? 'You' : 'HR'})
                      </strong>
                      <span className="tabular-nums">
                        {formatUtcInTimeZone(msg.createdAt, timeZone).fullLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-700 leading-relaxed">{msg.messageBody}</p>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendMessage} className="space-y-2 pt-2 border-t border-slate-100">
              <label htmlFor="candidate-msg-reply" className="sr-only">
                Reply to recruiter
              </label>
              <textarea
                id="candidate-msg-reply"
                rows={2}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder="Write a concise reply or availability note to HR..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={sendingMsg || !replyBody.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {sendingMsg ? 'Sending...' : 'Send Reply'}
              </button>
            </form>
          </section>

          {/* Shared HR Constructive Evaluation Feedback */}
          <section className="glass-panel rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
              HR Evaluation Feedback ({sharedFeedbacks.length})
            </h2>

            {sharedFeedbacks.length === 0 ? (
              <p className="text-xs text-slate-500">
                No HR panel feedback has been shared for this application yet.
              </p>
            ) : (
              <div className="space-y-3">
                {sharedFeedbacks.map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-lg border border-slate-200 bg-white/85 p-4 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">{fb.roundLabel}</p>
                        <p className="text-[11px] text-slate-500">
                          Reviewed by {fb.reviewerName} ·{' '}
                          <span className="tabular-nums">
                            {formatUtcInTimeZone(fb.updatedAt, timeZone).dateLabel}
                          </span>
                        </p>
                      </div>
                      <span className="font-mono font-bold text-[#1e3a6e] tabular-nums">
                        {fb.overallScore.toFixed(1)} / 5.0
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {FEEDBACK_RATING_LABELS.map((dim) => (
                        <div
                          key={dim.key}
                          className="flex items-center justify-between rounded border border-slate-100 bg-slate-50/70 px-2.5 py-1 text-[11px]"
                        >
                          <span className="text-slate-600">{dim.label}</span>
                          <strong className="text-slate-900 tabular-nums">
                            {fb.ratings[dim.key]}/5
                          </strong>
                        </div>
                      ))}
                    </div>

                    <p className="text-slate-700 leading-relaxed">{fb.candidateSummary}</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1 border-t border-slate-100 text-[11px]">
                      <div>
                        <strong className="text-emerald-800">Strengths:</strong>{' '}
                        <span className="text-slate-600">{fb.strengths}</span>
                      </div>
                      <div>
                        <strong className="text-slate-800">Growth Focus:</strong>{' '}
                        <span className="text-slate-600">{fb.growthAreas}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 2-Way Candidate Hiring Process Experience Review */}
          <section className="glass-panel rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Star className="h-4 w-4 text-amber-500" aria-hidden="true" />
              Rate Hiring Process Experience
            </h2>
            <p className="text-[11px] text-slate-500">
              Share feedback on role clarity, communication speed, and fairness with{' '}
              {application.organizationName}.
            </p>

            {processFbNotice && (
              <div
                className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
                role="status"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>{processFbNotice}</span>
              </div>
            )}

            <form onSubmit={handleSaveProcessFeedback} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="block rounded-lg border border-slate-200 bg-white/80 p-2.5">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Role Clarity
                  </span>
                  <select
                    aria-label="Role Clarity Rating"
                    value={clarityRating}
                    onChange={(e) => setClarityRating(Number(e.target.value))}
                    className="w-full rounded border border-slate-200 px-2 py-1 text-xs tabular-nums"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} / 5
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block rounded-lg border border-slate-200 bg-white/80 p-2.5">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Communication
                  </span>
                  <select
                    aria-label="Communication Rating"
                    value={communicationRating}
                    onChange={(e) => setCommunicationRating(Number(e.target.value))}
                    className="w-full rounded border border-slate-200 px-2 py-1 text-xs tabular-nums"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} / 5
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block rounded-lg border border-slate-200 bg-white/80 p-2.5">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Process Fairness
                  </span>
                  <select
                    aria-label="Fairness Rating"
                    value={fairnessRating}
                    onChange={(e) => setFairnessRating(Number(e.target.value))}
                    className="w-full rounded border border-slate-200 px-2 py-1 text-xs tabular-nums"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} / 5
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <textarea
                rows={2}
                required
                aria-label="Hiring process feedback comment"
                value={processComment}
                onChange={(e) => setProcessComment(e.target.value)}
                placeholder="Share constructive comments on responsiveness, rubric clarity, or interview experience..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={processAnonymous}
                    onChange={(e) => setProcessAnonymous(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Submit anonymously (hide my name from HR)</span>
                </label>

                <button
                  type="submit"
                  disabled={savingProcessFb || !processComment.trim()}
                  className="rounded-lg bg-[#1e3a6e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
                >
                  {savingProcessFb
                    ? 'Submitting...'
                    : processFeedback
                    ? 'Update Experience Review'
                    : 'Submit Experience Review'}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>

      <ConfirmationDialog
        open={withdrawOpen}
        title="Withdraw Application?"
        description={`Withdrawing your application for ${application.jobTitle} at ${application.organizationName} will also cancel any pending interview invitations.`}
        confirmLabel="Confirm Withdrawal"
        confirmTone="danger"
        reasonLabel="Withdrawal Reason"
        reasonRequired={false}
        reasonValue={withdrawReason}
        onReasonChange={setWithdrawReason}
        busy={withdrawing}
        onCancel={() => setWithdrawOpen(false)}
        onConfirm={handleConfirmWithdraw}
      />
    </div>
  );
};
