import React, { useState } from 'react';
import { Briefcase, CheckCircle2, Search } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import type {
  JobApplication,
  JobOpening,
  ResumeVersion,
} from '../../types/offertrust';

interface CandidateJobsProps {
  jobs: JobOpening[];
  resumes: ResumeVersion[];
  applications: JobApplication[];
  onApplicationAdded: (app: JobApplication) => void;
  onApplicationUpdated: (app: JobApplication) => void;
}

export const CandidateJobs: React.FC<CandidateJobsProps> = ({
  jobs,
  resumes,
  applications,
  onApplicationAdded,
  onApplicationUpdated,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'Full-time' | 'Internship'>('ALL');
  const [selectedResumeId, setSelectedResumeId] = useState(resumes[0]?.id || '');
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filteredJobs = jobs.filter((job) => {
    if (typeFilter !== 'ALL' && job.employmentType !== typeFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      job.title.toLowerCase().includes(q) ||
      job.organizationName.toLowerCase().includes(q) ||
      job.requiredSkills.some((s) => s.toLowerCase().includes(q))
    );
  });

  const handleApply = async (jobId: string) => {
    if (!selectedResumeId) {
      setError('Create a resume in Career Studio before applying.');
      return;
    }
    setBusyJobId(jobId);
    setError(null);
    try {
      const created = await apiRequest<JobApplication>('/api/applications', {
        method: 'POST',
        body: JSON.stringify({ jobId, resumeVersionId: selectedResumeId }),
      });
      onApplicationAdded(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit application.');
    } finally {
      setBusyJobId(null);
    }
  };

  const handleWithdraw = async (appId: string) => {
    setError(null);
    try {
      const updated = await apiRequest<JobApplication>(`/api/applications/${appId}/withdraw`, {
        method: 'POST',
      });
      onApplicationUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to withdraw application.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-1 items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search openings, companies, or skills..."
              aria-label="Search job openings"
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'Full-time', 'Internship'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  typeFilter === t
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'ALL' ? 'All Roles' : t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="apply-resume-version" className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Apply with:
          </label>
          <select
            id="apply-resume-version"
            value={selectedResumeId}
            onChange={(e) => setSelectedResumeId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-900"
          >
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800" role="alert">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Participating Company Openings */}
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Verified Participating Company Openings ({filteredJobs.length})
          </h2>
          {filteredJobs.map((job) => {
            const existingApp = applications.find(
              (a) => a.jobId === job.id && a.stage !== 'Withdrawn'
            );
            return (
              <div
                key={job.id}
                className="rounded-xl border border-slate-200 bg-white p-6 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      {job.organizationName} · {job.location} · {job.employmentType}
                    </p>
                    <h3 className="mt-1 text-lg font-bold text-slate-900">{job.title}</h3>
                  </div>
                  <span className="text-sm font-semibold text-slate-900 tabular-nums">
                    {job.compensationRangeLabel}
                  </span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{job.description}</p>

                <p className="text-xs text-slate-700">
                  <strong>Required:</strong> {job.requiredSkills.join(' · ')}
                </p>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-4">
                  <span className="text-xs text-slate-500">
                    Min {job.experienceMinYears} yrs experience
                  </span>
                  {existingApp ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {existingApp.stage}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleApply(job.id)}
                      disabled={busyJobId === job.id}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                    >
                      <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                      {busyJobId === job.id ? 'Submitting...' : 'Apply Now'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* My Applications Tracker */}
        <div className="lg:col-span-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            My Applications ({applications.length})
          </h2>
          {applications.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
              No applications submitted yet.
            </div>
          ) : (
            applications.map((app) => (
              <div key={app.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{app.jobTitle}</h3>
                    <p className="text-xs text-slate-500">{app.organizationName}</p>
                  </div>
                  <span className="text-xs font-semibold text-blue-700">{app.stage}</span>
                </div>
                <p className="text-xs text-slate-600">
                  Resume: {app.resumeLabel} · Match Score:{' '}
                  <strong className="tabular-nums">{app.atsMatchScore}%</strong>
                </p>

                <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                  {app.history.slice(-3).map((ev, i) => (
                    <p key={i} className="text-[11px] text-slate-500">
                      <span className="font-medium text-slate-700">{ev.stage}</span> — {ev.note}
                    </p>
                  ))}
                </div>

                {app.stage !== 'Withdrawn' && app.stage !== 'Selected' && (
                  <button
                    type="button"
                    onClick={() => handleWithdraw(app.id)}
                    className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                  >
                    Withdraw Application
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
