import React, { useMemo, useState } from 'react';
import { Filter, RotateCcw, Search } from 'lucide-react';
import {
  filterAndSortJobs,
  getNormalizedStatus,
  type JobDiscoveryFilters,
  type JobSortMode,
} from '../../lib/jobManager';
import type {
  JobApplication,
  PublicJobProjection,
  ResumeVersion,
  SavedJobRecord,
} from '../../types/offertrust';
import { EmptyState, JobCard } from '../jobs/JobManagerPrimitives';

const COMMON_SKILL_FILTERS = [
  'React',
  'TypeScript',
  'Python',
  'FastAPI',
  'Node.js',
  'SQL',
  'Cybersecurity',
  'Networking',
  'AI/ML',
  'Next.js',
];

interface FindJobsViewProps {
  jobs: PublicJobProjection[];
  resumes: ResumeVersion[];
  applications: JobApplication[];
  savedJobs: SavedJobRecord[];
  onToggleSave: (jobId: string, currentlySaved: boolean) => void;
  onViewDetails: (jobId: string) => void;
  onStartApply: (jobId: string) => void;
}

export const FindJobsView: React.FC<FindJobsViewProps> = ({
  jobs,
  resumes,
  applications,
  savedJobs,
  onToggleSave,
  onViewDetails,
  onStartApply,
}) => {
  const [query, setQuery] = useState('');
  const [workplaceType, setWorkplaceType] =
    useState<JobDiscoveryFilters['workplaceType']>('ALL');
  const [employmentType, setEmploymentType] =
    useState<JobDiscoveryFilters['employmentType']>('ALL');
  const [experienceBand, setExperienceBand] =
    useState<JobDiscoveryFilters['experienceBand']>('ALL');
  const [cityFilter, setCityFilter] = useState('');
  const [salaryMinLpa, setSalaryMinLpa] = useState<string>('');
  const [includeUndisclosedSalary, setIncludeUndisclosedSalary] = useState(true);
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [fresherFriendly, setFresherFriendly] = useState(false);
  const [recentlyPostedOnly, setRecentlyPostedOnly] = useState(false);
  const [includeClosed, setIncludeClosed] = useState(false);
  const [sort, setSort] = useState<JobSortMode>('relevant');
  const [showFilters, setShowFilters] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 6;

  const candidateSkills = useMemo(
    () => resumes.flatMap((r) => r.data.skills),
    [resumes]
  );

  const savedSet = useMemo(() => new Set(savedJobs.map((s) => s.jobId)), [savedJobs]);

  const filtered = useMemo(() => {
    return filterAndSortJobs(
      jobs,
      {
        query,
        workplaceType,
        employmentType,
        experienceBand,
        city: cityFilter,
        salaryMinLpa: salaryMinLpa ? Number(salaryMinLpa) : undefined,
        includeUndisclosedSalary,
        skills: selectedSkills,
        verifiedOnly,
        fresherFriendly,
        recentlyPostedDays: recentlyPostedOnly ? 14 : undefined,
        includeClosed,
      },
      sort,
      candidateSkills
    );
  }, [
    jobs,
    query,
    workplaceType,
    employmentType,
    experienceBand,
    cityFilter,
    salaryMinLpa,
    includeUndisclosedSalary,
    selectedSkills,
    verifiedOnly,
    fresherFriendly,
    recentlyPostedOnly,
    includeClosed,
    sort,
    candidateSkills,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedJobs = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSkill = (skill: string) => {
    setPage(1);
    setSelectedSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const resetFilters = () => {
    setQuery('');
    setWorkplaceType('ALL');
    setEmploymentType('ALL');
    setExperienceBand('ALL');
    setCityFilter('');
    setSalaryMinLpa('');
    setIncludeUndisclosedSalary(true);
    setSelectedSkills([]);
    setVerifiedOnly(false);
    setFresherFriendly(false);
    setRecentlyPostedOnly(false);
    setIncludeClosed(false);
    setSort('relevant');
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Find Participating Jobs</h1>
          <p className="text-xs text-slate-600">
            Find Opportunities. Apply Confidently. Track Every Step.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            {showFilters ? 'Hide Filters' : 'Show Filters'}
          </button>
          <select
            aria-label="Sort job results"
            value={sort}
            onChange={(e) => setSort(e.target.value as JobSortMode)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
          >
            <option value="relevant">Sort: Most Relevant</option>
            <option value="recent">Sort: Recently Posted</option>
            <option value="deadline">Sort: Application Deadline</option>
            <option value="salary">Sort: Disclosed Salary</option>
          </select>
        </div>
      </div>

      {/* Prominent Search Bar */}
      <div className="glass-panel rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            aria-label="Search jobs by title, company, skills, department, or location"
            placeholder="Search by title (e.g. Software Engineer, SOC Analyst, AI Engineer), company, skill, or city..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-sm focus:border-[#1e3a6e] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset All
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Filter Sidebar */}
        {showFilters && (
          <aside className="lg:col-span-4 glass-panel rounded-xl p-5 space-y-4 h-fit">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Combined Discovery Filters
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <div>
                <label htmlFor="filter-workmode" className="block text-xs font-medium text-slate-700">
                  Work Mode
                </label>
                <select
                  id="filter-workmode"
                  value={workplaceType}
                  onChange={(e) => {
                    setWorkplaceType(e.target.value as JobDiscoveryFilters['workplaceType']);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="ALL">All Work Modes</option>
                  <option value="Remote">Remote</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="On-site">On-site</option>
                </select>
              </div>

              <div>
                <label htmlFor="filter-emptype" className="block text-xs font-medium text-slate-700">
                  Employment Type
                </label>
                <select
                  id="filter-emptype"
                  value={employmentType}
                  onChange={(e) => {
                    setEmploymentType(e.target.value as JobDiscoveryFilters['employmentType']);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="ALL">All Employment Types</option>
                  <option value="Full-time">Full-time</option>
                  <option value="Part-time">Part-time</option>
                  <option value="Internship">Internship</option>
                  <option value="Contract">Contract</option>
                </select>
              </div>

              <div>
                <label htmlFor="filter-exp" className="block text-xs font-medium text-slate-700">
                  Experience Level
                </label>
                <select
                  id="filter-exp"
                  value={experienceBand}
                  onChange={(e) => {
                    setExperienceBand(e.target.value as JobDiscoveryFilters['experienceBand']);
                    setPage(1);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="ALL">Any Experience</option>
                  <option value="fresher">Fresher (0 yrs)</option>
                  <option value="internship">Internship</option>
                  <option value="0-1">0–1 years</option>
                  <option value="1-3">1–3 years</option>
                  <option value="3-5">3–5 years</option>
                  <option value="5+">5+ years</option>
                </select>
              </div>

              <div>
                <label htmlFor="filter-city" className="block text-xs font-medium text-slate-700">
                  City / State
                </label>
                <input
                  id="filter-city"
                  type="text"
                  value={cityFilter}
                  onChange={(e) => {
                    setCityFilter(e.target.value);
                    setPage(1);
                  }}
                  placeholder="e.g. Bengaluru, Hyderabad"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>

              <div>
                <label htmlFor="filter-salary-min" className="block text-xs font-medium text-slate-700">
                  Minimum Compensation (INR LPA)
                </label>
                <input
                  id="filter-salary-min"
                  type="number"
                  min={0}
                  value={salaryMinLpa}
                  onChange={(e) => {
                    setSalaryMinLpa(e.target.value);
                    setPage(1);
                  }}
                  placeholder="e.g. 12"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3 text-xs">
              <p className="font-semibold text-slate-800">Skills</p>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_SKILL_FILTERS.map((skill) => {
                  const active = selectedSkills.includes(skill);
                  return (
                    <button
                      key={skill}
                      type="button"
                      onClick={() => toggleSkill(skill)}
                      aria-pressed={active}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#1e3a6e] bg-[#1e3a6e] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {skill}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => {
                    setVerifiedOnly(e.target.checked);
                    setPage(1);
                  }}
                />
                Verified OFRION companies only
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fresherFriendly}
                  onChange={(e) => {
                    setFresherFriendly(e.target.checked);
                    setPage(1);
                  }}
                />
                Fresher friendly (≤ 1 yr exp)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recentlyPostedOnly}
                  onChange={(e) => {
                    setRecentlyPostedOnly(e.target.checked);
                    setPage(1);
                  }}
                />
                Recently posted (last 14 days)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeUndisclosedSalary}
                  onChange={(e) => {
                    setIncludeUndisclosedSalary(e.target.checked);
                    setPage(1);
                  }}
                />
                Include undisclosed compensation
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeClosed}
                  onChange={(e) => {
                    setIncludeClosed(e.target.checked);
                    setPage(1);
                  }}
                />
                Include closed / archived vacancies
              </label>
            </div>
          </aside>
        )}

        {/* Job Results */}
        <div className={`${showFilters ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>
              Showing <strong className="text-slate-900 tabular-nums">{filtered.length}</strong>{' '}
              participating opportunity{filtered.length === 1 ? '' : 'ies'}
            </span>
            {totalPages > 1 && (
              <span className="tabular-nums">
                Page {safePage} of {totalPages}
              </span>
            )}
          </div>

          {pagedJobs.length === 0 ? (
            <EmptyState
              title="No matching jobs found"
              description="Try clearing one or more filters or broadening your search query."
              actionLabel="Reset Filters"
              onAction={resetFilters}
            />
          ) : (
            <div className="space-y-4">
              {pagedJobs.map((job) => {
                const existingApp = applications.find((a) => a.jobId === job.id);
                return (
                  <JobCard
                    key={job.id}
                    job={job}
                    isSaved={savedSet.has(job.id)}
                    existingStatus={existingApp ? getNormalizedStatus(existingApp) : null}
                    onToggleSave={onToggleSave}
                    onViewDetails={onViewDetails}
                    onQuickApply={onStartApply}
                  />
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
