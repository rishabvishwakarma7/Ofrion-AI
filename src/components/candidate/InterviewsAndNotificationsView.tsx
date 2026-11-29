import React, { useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Globe,
  List,
  MessageSquareCode,
  Video,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import {
  canTransitionInterviewStatus,
  formatUtcInTimeZone,
  SUPPORTED_TIMEZONES,
} from '../../lib/jobManager';
import type {
  ApplicationEvent,
  AppNotification,
  InterviewInvite,
  NotificationCategory,
} from '../../types/offertrust';
import {
  CompanyBadge,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  InterviewStatusBadge,
} from '../jobs/JobManagerPrimitives';

interface CandidateInterviewsViewProps {
  interviews: InterviewInvite[];
  timeZone: string;
  onTimeZoneChanged: (newTz: string) => void;
  onInterviewUpdated: (invite: InterviewInvite, event: ApplicationEvent) => void;
  onOpenApplication: (applicationId: string) => void;
  onOpenCoach: (jobTitle: string) => void;
}

export const CandidateInterviewsView: React.FC<CandidateInterviewsViewProps> = ({
  interviews,
  timeZone,
  onTimeZoneChanged,
  onInterviewUpdated,
  onOpenApplication,
  onOpenCoach,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [savingTz, setSavingTz] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Dialog states for decline / reschedule
  const [dialogTarget, setDialogTarget] = useState<{
    invite: InterviewInvite;
    action: 'declined' | 'reschedule_requested';
  } | null>(null);
  const [dialogReason, setDialogReason] = useState('');
  const [proposedSlot, setProposedSlot] = useState('');

  const sortedInterviews = useMemo(
    () =>
      [...interviews].sort(
        (a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt)
      ),
    [interviews]
  );

  // Group interviews by local date in the active timezone for Calendar View
  const groupedByDate = useMemo(() => {
    const groups = new Map<string, InterviewInvite[]>();
    for (const inv of sortedInterviews) {
      const dateKey = formatUtcInTimeZone(inv.scheduledAt, timeZone).dateLabel;
      const arr = groups.get(dateKey) || [];
      arr.push(inv);
      groups.set(dateKey, arr);
    }
    return Array.from(groups.entries());
  }, [sortedInterviews, timeZone]);

  const handleTimeZoneSelect = async (nextTz: string) => {
    setSavingTz(true);
    setError(null);
    try {
      const res = await apiRequest<{ preferredTimeZone: string }>(
        '/api/me/preferences/timezone',
        {
          method: 'PATCH',
          body: JSON.stringify({ timeZone: nextTz }),
        }
      );
      onTimeZoneChanged(res.preferredTimeZone);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save timezone preference.');
    } finally {
      setSavingTz(false);
    }
  };

  const handleRespond = async (
    invite: InterviewInvite,
    action: 'accepted' | 'declined' | 'reschedule_requested',
    reason?: string,
    proposedAt?: string
  ) => {
    setBusyId(invite.interviewId);
    setError(null);
    try {
      const res = await apiRequest<{ interview: InterviewInvite; event: ApplicationEvent }>(
        `/api/interviews/${invite.interviewId}/respond`,
        {
          method: 'POST',
          body: JSON.stringify({ action, reason, proposedAt }),
        }
      );
      onInterviewUpdated(res.interview, res.event);
      setDialogTarget(null);
      setDialogReason('');
      setProposedSlot('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit interview response.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyMeetingRef = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
  };

  const awaitingCount = interviews.filter(
    (i) => i.interviewStatus === 'invited' || i.interviewStatus === 'awaiting_response'
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Interview Schedule &amp; Invitations</h1>
          <p className="text-xs text-slate-600">
            Respond to recruiter interview invites, check meeting references, and convert UTC slots
            cleanly to your local time zone.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <Globe className="h-3.5 w-3.5 text-[#1e3a6e] shrink-0" aria-hidden="true" />
            <label htmlFor="interview-tz-select" className="sr-only">
              Preferred time zone
            </label>
            <select
              id="interview-tz-select"
              value={timeZone}
              disabled={savingTz}
              onChange={(e) => handleTimeZoneSelect(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-800 focus:outline-none"
            >
              {SUPPORTED_TIMEZONES.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#1e3a6e] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              List View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                viewMode === 'calendar'
                  ? 'bg-[#1e3a6e] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Calendar View
            </button>
          </div>
        </div>
      </div>

      {awaitingCount > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/75 px-4 py-3 text-xs text-amber-900 flex items-center justify-between gap-3">
          <span>
            You have <strong className="tabular-nums">{awaitingCount}</strong> interview
            invitation(s) awaiting your confirmation.
          </span>
          <span className="text-[11px] font-medium text-amber-800">
            Displaying all times in {timeZone}
          </span>
        </div>
      )}

      {error && <ErrorState message={error} />}

      {sortedInterviews.length === 0 ? (
        <EmptyState
          title="No interview invitations scheduled"
          description="When HR schedules a technical, behavioral, or final round for one of your applications, it will appear here for confirmation."
        />
      ) : viewMode === 'list' ? (
        <div className="space-y-4">
          {sortedInterviews.map((inv) => {
            const formatted = formatUtcInTimeZone(inv.scheduledAt, timeZone);
            const canAccept = canTransitionInterviewStatus(
              inv.interviewStatus,
              'confirmed',
              'candidate'
            ).allowed;
            const showMeetingDetails =
              inv.interviewStatus === 'confirmed' ||
              inv.interviewStatus === 'invited' ||
              inv.interviewStatus === 'awaiting_response' ||
              inv.interviewStatus === 'reschedule_requested';

            return (
              <article
                key={inv.interviewId}
                className="glass-panel rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <CompanyBadge
                      name={inv.organizationName}
                      verified={true}
                      subtitle={`Application ${inv.applicationId} · ${inv.interviewType} (${inv.interviewFormat})`}
                    />
                    <h2 className="text-base font-bold text-slate-900">{inv.jobTitle}</h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <InterviewStatusBadge status={inv.interviewStatus} />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-lg border border-slate-200 bg-white/80 p-3.5 text-xs">
                  <div>
                    <p className="text-slate-500">Scheduled Date &amp; Time</p>
                    <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {formatted.fullLabel}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Duration &amp; Format</p>
                    <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {inv.durationMinutes} min · {inv.interviewFormat}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Recruiter Contact</p>
                    <p className="mt-0.5 font-medium text-slate-800">
                      {inv.createdByName}
                      {inv.recruiterContact ? ` (${inv.recruiterContact})` : ''}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  <strong className="text-slate-900">Instructions:</strong> {inv.instructions}
                </p>

                {showMeetingDetails && inv.locationOrMeetingReference && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Video className="h-3.5 w-3.5 text-[#1e3a6e] shrink-0" aria-hidden="true" />
                      <span className="font-semibold text-slate-800 shrink-0">
                        Meeting Link / Venue:
                      </span>
                      <span className="font-mono text-[11px] text-slate-700 truncate">
                        {inv.locationOrMeetingReference}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyMeetingRef(inv.interviewId, inv.locationOrMeetingReference)
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      {copiedId === inv.interviewId ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}

                {inv.candidateResponse && (
                  <p className="text-[11px] text-slate-500">
                    Your response:{' '}
                    <strong className="text-slate-800">{inv.candidateResponse.action}</strong>
                    {inv.candidateResponse.reason ? ` — "${inv.candidateResponse.reason}"` : ''}
                    {inv.candidateResponse.proposedAt
                      ? ` · Proposed slot: ${inv.candidateResponse.proposedAt}`
                      : ''}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {canAccept && inv.interviewStatus !== 'confirmed' && (
                      <button
                        type="button"
                        disabled={busyId === inv.interviewId}
                        onClick={() => handleRespond(inv, 'accepted')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Accept Invite
                      </button>
                    )}

                    {canAccept && (
                      <button
                        type="button"
                        disabled={busyId === inv.interviewId}
                        onClick={() => {
                          setDialogTarget({ invite: inv, action: 'reschedule_requested' });
                          setDialogReason('');
                          setProposedSlot('');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                      >
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Request Reschedule
                      </button>
                    )}

                    {canAccept && (
                      <button
                        type="button"
                        disabled={busyId === inv.interviewId}
                        onClick={() => {
                          setDialogTarget({ invite: inv, action: 'declined' });
                          setDialogReason('');
                          setProposedSlot('');
                        }}
                        className="rounded-lg border border-rose-200 bg-white px-3.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 whitespace-nowrap cursor-pointer"
                      >
                        Decline
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenApplication(inv.applicationId)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      View Application
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCoach(inv.jobTitle)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#1e3a6e]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <MessageSquareCode className="h-3.5 w-3.5" aria-hidden="true" />
                      Prepare in Coach
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* Calendar Agenda View grouped cleanly by localized day */
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {groupedByDate.map(([dateLabel, dayInvites]) => (
            <section
              key={dateLabel}
              className="glass-panel rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-bold text-slate-900 tabular-nums">{dateLabel}</h2>
                <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                  {dayInvites.length} session{dayInvites.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="space-y-2.5">
                {dayInvites.map((inv) => {
                  const when = formatUtcInTimeZone(inv.scheduledAt, timeZone);
                  return (
                    <div
                      key={inv.interviewId}
                      className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#1e3a6e] tabular-nums">
                          {when.timeLabel}
                        </span>
                        <InterviewStatusBadge status={inv.interviewStatus} />
                      </div>
                      <p className="font-bold text-slate-900">{inv.jobTitle}</p>
                      <p className="text-slate-600">
                        {inv.organizationName} · {inv.interviewType} ({inv.durationMinutes} min)
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onOpenCoach(inv.jobTitle)}
                          className="text-[11px] font-semibold text-[#1e3a6e] hover:underline cursor-pointer"
                        >
                          Practice Role →
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenApplication(inv.applicationId)}
                          className="text-[11px] font-medium text-slate-600 hover:underline cursor-pointer"
                        >
                          Application
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Decline / Reschedule Reason Dialog */}
      {dialogTarget && dialogTarget.action === 'declined' && (
        <ConfirmationDialog
          open={true}
          title="Decline Interview Invitation?"
          description={`Declining will cancel your ${dialogTarget.invite.interviewType} interview with ${dialogTarget.invite.organizationName} and notify HR.`}
          confirmLabel="Decline Interview"
          confirmTone="danger"
          reasonLabel="Reason for Declining"
          reasonRequired={true}
          reasonValue={dialogReason}
          onReasonChange={setDialogReason}
          busy={busyId === dialogTarget.invite.interviewId}
          onCancel={() => setDialogTarget(null)}
          onConfirm={() =>
            handleRespond(dialogTarget.invite, 'declined', dialogReason.trim())
          }
        />
      )}

      {dialogTarget && dialogTarget.action === 'reschedule_requested' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reschedule-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div>
              <h2 id="reschedule-dialog-title" className="text-base font-bold text-slate-900">
                Request Interview Reschedule
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Share a brief reason and preferred availability for{' '}
                <strong>{dialogTarget.invite.organizationName}</strong> HR review.
              </p>
            </div>
            <div>
              <label htmlFor="resched-reason" className="block text-xs font-medium text-slate-700">
                Reason for Reschedule *
              </label>
              <textarea
                id="resched-reason"
                rows={3}
                value={dialogReason}
                onChange={(e) => setDialogReason(e.target.value)}
                placeholder="e.g., University lab exam conflict at the proposed slot..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="resched-slot" className="block text-xs font-medium text-slate-700">
                Preferred Alternate Slot ({timeZone}, Optional)
              </label>
              <input
                id="resched-slot"
                type="text"
                value={proposedSlot}
                onChange={(e) => setProposedSlot(e.target.value)}
                placeholder="e.g., Next Tuesday 3:00 PM – 5:00 PM IST"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDialogTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!dialogReason.trim() || busyId === dialogTarget.invite.interviewId}
                onClick={() =>
                  handleRespond(
                    dialogTarget.invite,
                    'reschedule_requested',
                    dialogReason.trim(),
                    proposedSlot.trim() || undefined
                  )
                }
                className="rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
              >
                {busyId === dialogTarget.invite.interviewId
                  ? 'Sending...'
                  : 'Submit Reschedule Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const CATEGORY_LABELS: Record<'all' | NotificationCategory, string> = {
  all: 'All Categories',
  application_updates: 'Application Updates',
  interview_invitations: 'Interview Invitations',
  interview_changes: 'Interview Changes',
  recruiter_messages: 'Recruiter Messages',
  job_deadline_reminders: 'Job Deadline Reminders',
  application_decisions: 'Application Decisions',
  offer_updates: 'Offer Updates',
};

interface NotificationCenterViewProps {
  notifications: AppNotification[];
  timeZone?: string;
  onNotificationRead: (notificationId: string) => void;
  onAllMarkedRead: () => void;
  onOpenRoute: (route: string, relatedApplicationId?: string, relatedJobId?: string) => void;
}

export const NotificationCenterView: React.FC<NotificationCenterViewProps> = ({
  notifications,
  timeZone = 'Asia/Kolkata',
  onNotificationRead,
  onAllMarkedRead,
  onOpenRoute,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationCategory>('all');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pageSize = 10;

  const filtered = useMemo(() => {
    const base =
      categoryFilter === 'all'
        ? notifications
        : notifications.filter((n) => n.category === categoryFilter);
    return [...base].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [notifications, categoryFilter]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleMarkRead = async (notificationId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/me/notifications/${notificationId}/read`, {
        method: 'PATCH',
      });
      onNotificationRead(notificationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark notification read.');
    }
  };

  const handleMarkAllRead = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiRequest('/api/me/notifications/read-all', { method: 'POST' });
      onAllMarkedRead();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark all notifications read.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Notification Center</h1>
          <p className="text-xs text-slate-600">
            Stay updated on application status updates, interview invitations, messages, and offer
            events.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter notifications by category"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value as 'all' | NotificationCategory);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            {(Object.keys(CATEGORY_LABELS) as ('all' | NotificationCategory)[]).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={busy || unreadCount === 0}
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Mark All Read ({unreadCount})
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} />}

      {paged.length === 0 ? (
        <EmptyState
          title="No notifications in this category"
          description="Updates from employers, interview invitations, and offer ledger confirmations will show here."
        />
      ) : (
        <div className="space-y-2.5">
          {paged.map((n) => (
            <div
              key={n.notificationId}
              className={`glass-panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                !n.isRead ? 'border-[#1e3a6e]/35 bg-blue-50/35' : ''
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <span
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                    !n.isRead
                      ? 'border-[#1e3a6e]/25 bg-[#1e3a6e]/10 text-[#1e3a6e]'
                      : 'border-slate-200 bg-slate-50 text-slate-500'
                  }`}
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {CATEGORY_LABELS[n.category] || n.category}
                    </span>
                    {!n.isRead && (
                      <span className="rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#1e3a6e]">
                        Unread
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {formatUtcInTimeZone(n.createdAt, timeZone).fullLabel}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900">{n.title}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{n.description}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!n.isRead) void handleMarkRead(n.notificationId);
                    onOpenRoute(n.actionRoute, n.relatedApplicationId, n.relatedJobId);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  Open
                </button>
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(n.notificationId)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
          <span className="tabular-nums">
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium disabled:opacity-50 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium disabled:opacity-50 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
