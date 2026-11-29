import React, { useMemo, useState } from 'react';
import { Bookmark, Clock, ExternalLink, Search, Trash2 } from 'lucide-react';
import { formatUtcInTimeZone, getNormalizedStatus } from '../../lib/jobManager';
import type {
  JobApplication,
  PublicJobProjection,
  SavedJobRecord,
} from '../../types/offertrust';
import {
  ApplicationStatusBadge,
  CompanyBadge,
  EmptyState,
} from '../jobs/JobManagerPrimitives';

interface SavedJobsViewProps {
  savedJobs: SavedJobRecord[];
  jobs: PublicJobProjection[];
  applications: JobApplication[];
  onRemoveSaved: (jobId: string) => void;
  onViewDetails: (jobId: string) => void;
  onStartApply: (jobId: string) => void;
  onExploreJobs: () => void;
}

export const SavedJobsView: React.FC<SavedJobsViewProps> = ({
  savedJobs,
  jobs,
  applications,
  onRemoveSaved,
  onViewDetails,
  onStartApply,
  onExploreJobs,
}) => {
  const [search, setSearch] = useState('');
  const [orgFilter, setOrgFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'deadline' | 'savedAt'>('deadline');

  const combined = useMemo(() => {
    const rows = savedJobs
      .map((s) => {
        const job = jobs.find((j) => j.id === s.jobId);
        return job ? { saved: s, job } : null;
      })
      .filter((x): x is { saved: SavedJobRecord; job: PublicJobProjection } => Boolean(x));

    const filtered = rows.filter(({ job }) => {
      if (orgFilter !== 'ALL' && job.organizationId !== orgFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        job.title.toLowerCase().includes(q) ||
        job.organizationName.toLowerCase().includes(q) ||
        job.requiredSkills.some((sk) => sk.toLowerCase().includes(q))
      );
    });

    return filtered.sort((a, b) => {
      if (sortBy === 'deadline') {
        const aDl = a.job.applicationDeadline
          ? Date.parse(a.job.applicationDeadline)
          : Number.MAX_SAFE_INTEGER;
        const bDl = b.job.applicationDeadline
          ? Date.parse(b.job.applicationDeadline)
          : Number.MAX_SAFE_INTEGER;
        return aDl - bDl;
      }
      return Date.parse(b.saved.savedAt) - Date.parse(a.saved.savedAt);
    });
  }, [savedJobs, jobs, orgFilter, search, sortBy]);

  const organizations = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of savedJobs) {
      const j = jobs.find((item) => item.id === s.jobId);
      if (j) map.set(j.organizationId, j.organizationName);
    }
    return Array.from(map.entries());
  }, [savedJobs, jobs]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Saved Opportunities</h1>
          <p className="text-xs text-slate-600">
            Track bookmarked roles, monitor application deadlines, and apply when ready.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 tabular-nums">
          <Bookmark className="h-3.5 w-3.5 text-[#1e3a6e]" aria-hidden="true" />
          {savedJobs.length} Saved
        </span>
      </div>

      <div className="glass-panel rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved jobs by title, company, or skill..."
            aria-label="Search saved jobs"
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <select
          aria-label="Filter saved jobs by organization"
          value={orgFilter}
          onChange={(e) => setOrgFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="ALL">All Organizations</option>
          {organizations.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort saved jobs"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'deadline' | 'savedAt')}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="deadline">Sort by Deadline</option>
          <option value="savedAt">Sort by Recently Saved</option>
        </select>
      </div>

      {combined.length === 0 ? (
        <EmptyState
          title="No saved opportunities match your filters"
          description="Save openings from Find Jobs to keep deadlines and requirements handy."
          actionLabel="Explore Jobs"
          onAction={onExploreJobs}
        />
      ) : (
        <div className="space-y-3">
          {combined.map(({ saved, job }) => {
            const app = applications.find((a) => a.jobId === job.id);
            const appStatus = app ? getNormalizedStatus(app) : null;
            const deadlineLabel = job.applicationDeadline
              ? formatUtcInTimeZone(job.applicationDeadline, 'Asia/Kolkata').dateLabel
              : 'Rolling';

            return (
              <div
                key={saved.id}
                className="glass-panel rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <CompanyBadge
                    name={job.organizationName}
                    verified={job.organizationVerified}
                    subtitle={`${job.location} · ${job.workplaceType || 'Hybrid'}`}
                  />
                  <h2 className="text-base font-bold text-slate-900">{job.title}</h2>
                  <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      Deadline: {deadlineLabel}
                    </span>
                    <span>
                      Saved {formatUtcInTimeZone(saved.savedAt, 'Asia/Kolkata').dateLabel}
                    </span>
                    <span>
                      {job.salaryDisclosureStatus === 'undisclosed'
                        ? 'Compensation Not Disclosed'
                        : job.compensationRangeLabel}
                    </span>
                  </p>
                  {!job.isOpenForApplications && (
                    <p className="text-xs font-semibold text-rose-700">
                      This vacancy is closed or expired and is no longer accepting applications.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onViewDetails(job.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Details
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </button>

                  {appStatus && appStatus !== 'withdrawn' ? (
                    <ApplicationStatusBadge status={appStatus} />
                  ) : (
                    job.isOpenForApplications && (
                      <button
                        type="button"
                        onClick={() => onStartApply(job.id)}
                        className="rounded-lg bg-[#1e3a6e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] cursor-pointer"
                      >
                        Apply Now
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    onClick={() => onRemoveSaved(job.id)}
                    aria-label={`Remove ${job.title} from saved jobs`}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
