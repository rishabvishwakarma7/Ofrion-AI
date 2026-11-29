import React from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Bookmark,
  Briefcase,
  Calendar,
  Clock,
  Inbox,
  MapPin,
} from 'lucide-react';
import {
  APPLICATION_STATUS_LABELS,
  formatUtcInTimeZone,
  INTERVIEW_STATUS_LABELS,
} from '../../lib/jobManager';
import type {
  ApplicationEvent,
  ApplicationStatus,
  InterviewStatus,
  PublicJobProjection,
} from '../../types/offertrust';

export const CompanyBadge: React.FC<{
  name: string;
  verified?: boolean;
  subtitle?: string;
}> = ({ name, verified = false, subtitle }) => {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-xs font-bold text-[#1e3a6e]"
      >
        {initials || 'CO'}
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs font-semibold text-slate-900 truncate">{name}</span>
          {verified && (
            <span
              title="Verified OFRION Participating Organization"
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700 shrink-0"
            >
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sr-only">Verified Organization</span>
            </span>
          )}
        </div>
        {subtitle && <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>}
      </div>
    </div>
  );
};

const APP_STATUS_CLASSES: Record<ApplicationStatus, string> = {
  applied: 'text-slate-700 bg-slate-100 border-slate-200',
  under_review: 'text-blue-800 bg-blue-50 border-blue-200',
  shortlisted: 'text-indigo-800 bg-indigo-50 border-indigo-200',
  assessment_pending: 'text-amber-800 bg-amber-50 border-amber-200',
  interview_scheduled: 'text-sky-800 bg-sky-50 border-sky-200',
  selected: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  not_selected: 'text-rose-800 bg-rose-50 border-rose-200',
  withdrawn: 'text-slate-600 bg-slate-100 border-slate-200',
};

export const ApplicationStatusBadge: React.FC<{ status: ApplicationStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
      APP_STATUS_CLASSES[status] || APP_STATUS_CLASSES.applied
    }`}
  >
    {APPLICATION_STATUS_LABELS[status] || status}
  </span>
);

const INTV_STATUS_CLASSES: Record<InterviewStatus, string> = {
  invited: 'text-blue-800 bg-blue-50 border-blue-200',
  awaiting_response: 'text-amber-800 bg-amber-50 border-amber-200',
  confirmed: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  reschedule_requested: 'text-indigo-800 bg-indigo-50 border-indigo-200',
  cancelled: 'text-rose-800 bg-rose-50 border-rose-200',
  completed: 'text-slate-700 bg-slate-100 border-slate-200',
  no_show: 'text-rose-800 bg-rose-50 border-rose-200',
};

export const InterviewStatusBadge: React.FC<{ status: InterviewStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
      INTV_STATUS_CLASSES[status] || INTV_STATUS_CLASSES.invited
    }`}
  >
    {INTERVIEW_STATUS_LABELS[status] || status}
  </span>
);

export const ApplicationTimeline: React.FC<{
  events: ApplicationEvent[];
  timeZone?: string;
}> = ({ events, timeZone = 'Asia/Kolkata' }) => {
  if (events.length === 0) {
    return (
      <p className="text-xs text-slate-500">No timeline events recorded yet.</p>
    );
  }
  const ordered = [...events].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  return (
    <ol className="space-y-3">
      {ordered.map((ev) => {
        const ts = formatUtcInTimeZone(ev.createdAt, timeZone);
        return (
          <li
            key={ev.eventId}
            className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold text-slate-900">
                {ev.candidateVisibleMessage}
              </p>
              <p className="text-[11px] text-slate-500">
                Actor: {ev.actorName} · Role: {ev.actorRole.toUpperCase()}
                {ev.newStatus
                  ? ` · Status: ${APPLICATION_STATUS_LABELS[ev.newStatus] || ev.newStatus}`
                  : ''}
              </p>
            </div>
            <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap shrink-0">
              {ts.dateLabel}
            </span>
          </li>
        );
      })}
    </ol>
  );
};

export const JobCard: React.FC<{
  job: PublicJobProjection;
  isSaved: boolean;
  existingStatus?: ApplicationStatus | null;
  onToggleSave: (jobId: string, currentlySaved: boolean) => void;
  onViewDetails: (jobId: string) => void;
  onQuickApply?: (jobId: string) => void;
}> = ({
  job,
  isSaved,
  existingStatus,
  onToggleSave,
  onViewDetails,
  onQuickApply,
}) => {
  const posted = formatUtcInTimeZone(job.publishedAt || job.createdAt, 'Asia/Kolkata').dateLabel;
  const deadline = job.applicationDeadline
    ? formatUtcInTimeZone(job.applicationDeadline, 'Asia/Kolkata').dateLabel
    : 'Rolling';

  return (
    <article className="glass-panel rounded-xl p-5 space-y-3 transition-colors hover:border-slate-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <CompanyBadge
            name={job.organizationName}
            verified={job.organizationVerified}
            subtitle={
              job.organizationVerified
                ? `Verified Employer · ${job.department}`
                : `${job.department} · Verification Pending`
            }
          />
          <h3 className="text-base font-bold text-slate-900 leading-snug">
            <button
              type="button"
              onClick={() => onViewDetails(job.id)}
              className="text-left hover:text-[#1e3a6e] transition-colors cursor-pointer"
            >
              {job.title}
            </button>
          </h3>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-bold text-slate-900 tabular-nums">
            {job.salaryDisclosureStatus === 'undisclosed'
              ? 'Compensation Not Disclosed'
              : job.compensationRangeLabel}
          </span>
          <button
            type="button"
            onClick={() => onToggleSave(job.id, isSaved)}
            aria-label={isSaved ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`}
            aria-pressed={isSaved}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              isSaved
                ? 'border-[#1e3a6e]/30 bg-[#1e3a6e]/10 text-[#1e3a6e]'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Bookmark
              className={`h-3.5 w-3.5 ${isSaved ? 'fill-[#1e3a6e]' : ''}`}
              aria-hidden="true"
            />
            {isSaved ? 'Saved' : 'Save'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          {job.location} · {job.workplaceType || 'Hybrid'}
        </span>
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Briefcase className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          {job.employmentType} · {job.experienceMinYears}
          {job.experienceMaxYears ? `–${job.experienceMaxYears}` : '+'} yrs
        </span>
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          Posted {posted}
        </span>
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          Deadline {deadline}
        </span>
      </div>

      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
        {job.description}
      </p>

      <p className="text-xs text-slate-700">
        <span className="font-semibold text-slate-900">Skills:</span>{' '}
        {job.requiredSkills.join(' · ')}
      </p>

      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {!job.isOpenForApplications ? (
            <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
              {job.isExpired ? 'Deadline Expired' : `Vacancy ${job.status}`}
            </span>
          ) : existingStatus && existingStatus !== 'withdrawn' ? (
            <ApplicationStatusBadge status={existingStatus} />
          ) : (
            <span className="text-[11px] font-medium text-emerald-700">
              Accepting applications
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onViewDetails(job.id)}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            View Details
          </button>
          {onQuickApply &&
            job.isOpenForApplications &&
            (!existingStatus || existingStatus === 'withdrawn') && (
              <button
                type="button"
                onClick={() => onQuickApply(job.id)}
                className="rounded-lg bg-[#1e3a6e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Smart Apply
              </button>
            )}
        </div>
      </div>
    </article>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="glass-panel rounded-xl p-8 text-center space-y-3">
    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
      <Inbox className="h-5 w-5" aria-hidden="true" />
    </div>
    <div>
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">{description}</p>
    </div>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="inline-flex items-center rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] cursor-pointer"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const LoadingState: React.FC<{ message?: string }> = ({
  message = 'Loading records...',
}) => (
  <div className="glass-panel rounded-xl p-8 text-center space-y-2" role="status">
    <div className="mx-auto h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-[#1e3a6e]" />
    <p className="text-xs text-slate-500">{message}</p>
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div
    className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-center justify-between gap-3 text-xs text-rose-800"
    role="alert"
  >
    <div className="flex items-center gap-2 min-w-0">
      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
      >
        Retry
      </button>
    )}
  </div>
);

export const ConfirmationDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  confirmTone?: 'danger' | 'primary';
  reasonLabel?: string;
  reasonRequired?: boolean;
  reasonValue?: string;
  onReasonChange?: (val: string) => void;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel,
  confirmTone = 'primary',
  reasonLabel,
  reasonRequired,
  reasonValue = '',
  onReasonChange,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;
  const disabled = busy || (reasonRequired && !reasonValue.trim());

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
        <div className="space-y-1.5">
          <h2 id="confirm-dialog-title" className="text-base font-bold text-slate-900">
            {title}
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">{description}</p>
        </div>

        {reasonLabel && onReasonChange && (
          <div>
            <label
              htmlFor="confirm-dialog-reason"
              className="block text-xs font-medium text-slate-700"
            >
              {reasonLabel} {reasonRequired ? '*' : '(Optional)'}
            </label>
            <textarea
              id="confirm-dialog-reason"
              rows={3}
              value={reasonValue}
              onChange={(e) => onReasonChange(e.target.value)}
              placeholder="Provide a brief explanation..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#1e3a6e] focus:outline-none"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={disabled}
            className={`rounded-lg px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer ${
              confirmTone === 'danger'
                ? 'bg-rose-700 hover:bg-rose-800'
                : 'bg-[#1e3a6e] hover:bg-[#162d57]'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
