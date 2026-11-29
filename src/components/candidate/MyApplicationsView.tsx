import React, { useMemo, useState } from 'react';
import { Columns3, ExternalLink, List, Search } from 'lucide-react';
import {
  APPLICATION_STATUS_LABELS,
  computeCandidateApplicationMetrics,
  formatUtcInTimeZone,
  getNormalizedStatus,
} from '../../lib/jobManager';
import type { ApplicationStatus, JobApplication } from '../../types/offertrust';
import {
  ApplicationStatusBadge,
  CompanyBadge,
  EmptyState,
} from '../jobs/JobManagerPrimitives';

const KANBAN_COLUMNS: { status: ApplicationStatus; label: string }[] = [
  { status: 'applied', label: 'Applied' },
  { status: 'under_review', label: 'Under Review' },
  { status: 'shortlisted', label: 'Shortlisted' },
  { status: 'assessment_pending', label: 'Assessment' },
  { status: 'interview_scheduled', label: 'Interview' },
  { status: 'selected', label: 'Selected' },
  { status: 'not_selected', label: 'Not Selected' },
];

interface MyApplicationsViewProps {
  applications: JobApplication[];
  timeZone?: string;
  onViewApplication: (applicationId: string) => void;
  onExploreJobs: () => void;
}

export const MyApplicationsView: React.FC<MyApplicationsViewProps> = ({
  applications,
  timeZone = 'Asia/Kolkata',
  onViewApplication,
  onExploreJobs,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ApplicationStatus>('ALL');
  const [dateWindow, setDateWindow] = useState<'ALL' | '7d' | '30d'>('ALL');
  const [sortBy, setSortBy] = useState<'updated' | 'submitted'>('updated');
  const [showWithdrawnInKanban, setShowWithdrawnInKanban] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const metrics = useMemo(
    () => computeCandidateApplicationMetrics(applications),
    [applications]
  );

  const filtered = useMemo(() => {
    const now = Date.now();
    return applications
      .filter((app) => {
        const st = getNormalizedStatus(app);
        if (statusFilter !== 'ALL' && st !== statusFilter) return false;
        if (dateWindow !== 'ALL') {
          const days = dateWindow === '7d' ? 7 : 30;
          const submitted = Date.parse(app.submittedAt || app.createdAt);
          if (!Number.isNaN(submitted) && (now - submitted) / (1000 * 60 * 60 * 24) > days) {
            return false;
          }
        }
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          app.jobTitle.toLowerCase().includes(q) ||
          app.organizationName.toLowerCase().includes(q) ||
          app.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aTime = Date.parse(
          sortBy === 'updated' ? a.updatedAt || a.createdAt : a.submittedAt || a.createdAt
        );
        const bTime = Date.parse(
          sortBy === 'updated' ? b.updatedAt || b.createdAt : b.submittedAt || b.createdAt
        );
        return bTime - aTime;
      });
  }, [applications, statusFilter, dateWindow, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedApps = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const withdrawnApps = filtered.filter((a) => getNormalizedStatus(a) === 'withdrawn');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Applications</h1>
          <p className="text-xs text-slate-600">
            Track submitted applications, frozen resume snapshots, and HR stage updates.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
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
            onClick={() => setViewMode('kanban')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              viewMode === 'kanban'
                ? 'bg-[#1e3a6e] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
            Kanban View
          </button>
        </div>
      </div>

      {/* 7 Summary Metric Cards — each card reflects one distinct canonical status group */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {[
          { label: 'Total', value: metrics.total, note: 'All time' },
          { label: 'Applied', value: metrics.applied, note: 'Awaiting HR review' },
          { label: 'Under Review', value: metrics.underReview, note: 'HR opened file' },
          { label: 'Shortlisted', value: metrics.shortlisted, note: 'Incl. assessment' },
          { label: 'Interviews', value: metrics.interviewsScheduled, note: 'Scheduled' },
          { label: 'Selected', value: metrics.selected, note: 'Offer expected' },
          { label: 'Not Selected', value: metrics.notSelected, note: 'Closed' },
        ].map((card) => (
          <div key={card.label} className="glass-panel rounded-xl p-4">
            <p className="text-[11px] font-medium text-slate-500">{card.label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {card.value}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">{card.note}</p>
          </div>
        ))}
      </div>

      {/* Search, Filters & Sort */}
      <div className="glass-panel rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by job title, company, or application ID..."
            aria-label="Search my applications"
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'ALL' | ApplicationStatus);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="ALL">All Statuses</option>
          {(Object.keys(APPLICATION_STATUS_LABELS) as ApplicationStatus[]).map((st) => (
            <option key={st} value={st}>
              {APPLICATION_STATUS_LABELS[st]}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by date range"
          value={dateWindow}
          onChange={(e) => {
            setDateWindow(e.target.value as 'ALL' | '7d' | '30d');
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="ALL">Any Date</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
        </select>

        <select
          aria-label="Sort applications"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'updated' | 'submitted')}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="updated">Sort: Last Updated</option>
          <option value="submitted">Sort: Applied Date</option>
        </select>
      </div>

      {applications.length === 0 ? (
        <EmptyState
          title="No applications submitted yet"
          description="Discover roles from verified participating companies and apply with an immutable resume snapshot."
          actionLabel="Explore Jobs"
          onAction={onExploreJobs}
        />
      ) : viewMode === 'list' ? (
        <div className="space-y-3">
          {pagedApps.length === 0 ? (
            <EmptyState
              title="No matching applications"
              description="Try clearing your search or status filters."
            />
          ) : (
            <div className="glass-panel rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/80 text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Company &amp; Role</th>
                      <th className="px-4 py-3 font-semibold">Application ID</th>
                      <th className="px-4 py-3 font-semibold">Applied</th>
                      <th className="px-4 py-3 font-semibold">Last Update</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedApps.map((app) => {
                      const st = getNormalizedStatus(app);
                      return (
                        <tr key={app.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3.5">
                            <CompanyBadge
                              name={app.organizationName}
                              verified={true}
                              subtitle={app.jobTitle}
                            />
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[11px] text-slate-600">
                            {app.id}
                          </td>
                          <td className="px-4 py-3.5 text-slate-600 tabular-nums whitespace-nowrap">
                            {
                              formatUtcInTimeZone(app.submittedAt || app.createdAt, timeZone)
                                .dateLabel
                            }
                          </td>
                          <td className="px-4 py-3.5 text-slate-600 tabular-nums whitespace-nowrap">
                            {
                              formatUtcInTimeZone(app.updatedAt || app.createdAt, timeZone)
                                .dateLabel
                            }
                          </td>
                          <td className="px-4 py-3.5">
                            <ApplicationStatusBadge status={st} />
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => onViewApplication(app.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                            >
                              View Details
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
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
      ) : (
        /* KANBAN VIEW (Read-Only Recruiter-Controlled Statuses) */
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>
              Pipeline columns reflect recruiter-controlled statuses (read-only for candidates).
            </span>
            <button
              type="button"
              onClick={() => setShowWithdrawnInKanban((v) => !v)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {showWithdrawnInKanban ? 'Hide' : 'Show'} Withdrawn ({withdrawnApps.length})
            </button>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="grid grid-flow-col auto-cols-[240px] gap-3">
              {KANBAN_COLUMNS.map((col) => {
                const colApps = filtered.filter((a) => getNormalizedStatus(a) === col.status);
                return (
                  <div
                    key={col.status}
                    className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5 min-h-[260px]"
                  >
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                      <span className="text-xs font-bold text-slate-900">{col.label}</span>
                      <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                        {colApps.length}
                      </span>
                    </div>
                    {colApps.length === 0 ? (
                      <p className="text-[11px] text-slate-400 pt-2">No applications</p>
                    ) : (
                      colApps.map((app) => (
                        <button
                          key={app.id}
                          type="button"
                          onClick={() => onViewApplication(app.id)}
                          className="w-full text-left rounded-lg border border-slate-200 bg-white p-3 space-y-1.5 hover:border-[#1e3a6e] transition-colors cursor-pointer"
                        >
                          <p className="text-xs font-bold text-slate-900 line-clamp-2">
                            {app.jobTitle}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {app.organizationName}
                          </p>
                          <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100 tabular-nums">
                            <span>{app.resumeLabel.slice(0, 18)}</span>
                            <span>
                              {
                                formatUtcInTimeZone(app.updatedAt || app.createdAt, timeZone)
                                  .dateLabel
                              }
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {showWithdrawnInKanban && (
            <div className="glass-panel rounded-xl p-4 space-y-2">
              <h2 className="text-xs font-bold text-slate-800">
                Withdrawn Applications ({withdrawnApps.length})
              </h2>
              {withdrawnApps.length === 0 ? (
                <p className="text-xs text-slate-500">No withdrawn applications.</p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {withdrawnApps.map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => onViewApplication(app.id)}
                      className="text-left rounded-lg border border-slate-200 bg-white p-3 text-xs hover:border-slate-400 cursor-pointer"
                    >
                      <p className="font-bold text-slate-900">{app.jobTitle}</p>
                      <p className="text-slate-500">{app.organizationName}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
