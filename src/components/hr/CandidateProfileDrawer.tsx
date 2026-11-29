import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  ExternalLink,
  GraduationCap,
  MapPin,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { formatUtcInTimeZone, sanitizeExternalUrl } from '../../lib/jobManager';
import type { ApplicationStatus, CandidateProfile } from '../../types/offertrust';
import { ApplicationStatusBadge, EmptyState, ErrorState, LoadingState } from '../jobs/JobManagerPrimitives';

interface HrCandidateProfilePayload {
  profile: CandidateProfile;
  avatarUrl?: string;
  applicationsAtOrg: {
    id: string;
    jobId: string;
    jobTitle: string;
    stage: string;
    applicationStatus: ApplicationStatus;
    atsMatchScore: number;
    submittedAt: string;
  }[];
  resumesSummary: {
    id: string;
    label: string;
    targetRole: string;
    updatedAt: string;
    skillsCount: number;
  }[];
}

export const CandidateProfileDrawer: React.FC<{
  candidateId: string | null;
  onClose: () => void;
}> = ({ candidateId, onClose }) => {
  const [data, setData] = useState<HrCandidateProfilePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!candidateId) {
      setData(null);
      setError(null);
      return;
    }
    let mounted = true;
    setLoading(true);
    setError(null);
    apiRequest<HrCandidateProfilePayload>(`/api/hr/candidates/${candidateId}/profile`)
      .then((res) => {
        if (mounted) setData(res);
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Unable to load candidate profile.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [candidateId]);

  if (!candidateId) return null;

  const p = data?.profile;
  const safePortfolio = p ? sanitizeExternalUrl(p.portfolioUrl) : { valid: true, value: '' };
  const safeLinkedIn = p ? sanitizeExternalUrl(p.linkedinUrl) : { valid: true, value: '' };
  const safeGitHub = p ? sanitizeExternalUrl(p.githubUrl) : { valid: true, value: '' };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hr-candidate-profile-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4"
    >
      <div className="glass-panel w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl bg-white/95 p-6 sm:p-7 space-y-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/70 pb-4">
          <div>
            <p className="text-[11px] font-semibold text-[#1e3a6e]">
              Candidate Job Profile (Read-Only HR Inspection)
            </p>
            <h2
              id="hr-candidate-profile-title"
              className="mt-0.5 text-xl font-bold text-slate-900"
            >
              {p?.fullName || 'Candidate Profile'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close candidate profile"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {loading && <LoadingState message="Fetching candidate profile..." />}
        {error && <ErrorState message={error} />}

        {!loading && !error && p && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {data?.avatarUrl && (
                  <img
                    src={data.avatarUrl}
                    alt={p.fullName}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 rounded-full object-cover border border-slate-200 shrink-0"
                  />
                )}
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-slate-900">{p.headline || 'Candidate'}</p>
                    {p.openToWork && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <UserCheck className="h-3 w-3" aria-hidden="true" />
                        Open to Work
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {p.email}
                    {p.phone ? ` · ${p.phone}` : ''}
                    {p.location ? ` · ${p.location}` : ''}
                  </p>
                </div>
              </div>

              <div className="text-xs text-slate-600 space-y-0.5 tabular-nums">
                <p>
                  Experience: <strong className="text-slate-900">{p.totalExperienceYears} yrs</strong>
                </p>
                <p>
                  Notice Period:{' '}
                  <strong className="text-slate-900">{p.noticePeriod || 'Not specified'}</strong>
                </p>
              </div>
            </div>

            {p.bio && (
              <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-4 space-y-1">
                <p className="text-xs font-semibold text-slate-900">Summary</p>
                <p className="text-xs text-slate-700 leading-relaxed">{p.bio}</p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 text-xs border-t border-slate-200/70 pt-4">
              <div className="space-y-2">
                <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Briefcase className="h-3.5 w-3.5 text-[#1e3a6e]" aria-hidden="true" />
                  Current Role &amp; Expectations
                </p>
                <p className="text-slate-600">
                  Current Role:{' '}
                  <strong className="text-slate-900">
                    {p.currentRole || '—'} {p.currentCompany ? `@ ${p.currentCompany}` : ''}
                  </strong>
                </p>
                <p className="text-slate-600">
                  Current CTC:{' '}
                  <strong className="text-slate-900">{p.currentCtcLabel || 'Not shared'}</strong>
                </p>
                <p className="text-slate-600">
                  Expected CTC:{' '}
                  <strong className="text-slate-900">{p.expectedCtcLabel || 'Negotiable'}</strong>
                </p>
                <p className="text-slate-600">
                  Work Authorization:{' '}
                  <strong className="text-slate-900">{p.workAuthorization || '—'}</strong>
                </p>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <GraduationCap className="h-3.5 w-3.5 text-[#1e3a6e]" aria-hidden="true" />
                  Education &amp; Preferences
                </p>
                <p className="text-slate-600">
                  Degree:{' '}
                  <strong className="text-slate-900">
                    {p.highestDegree || '—'}
                    {p.graduationYear ? ` (${p.graduationYear})` : ''}
                  </strong>
                </p>
                <p className="text-slate-600">{p.educationSummary || '—'}</p>
                <p className="text-slate-600">
                  Workplace:{' '}
                  <strong className="text-slate-900">
                    {p.preferredWorkplaceTypes.join(' · ') || 'Flexible'}
                  </strong>
                </p>
                <p className="text-slate-600">
                  Target Locations:{' '}
                  <strong className="text-slate-900">
                    {p.preferredLocations.join(' · ') || 'Open'}
                  </strong>
                </p>
              </div>
            </div>

            <div className="border-t border-slate-200/70 pt-4 space-y-2 text-xs">
              <p className="font-semibold text-slate-900">Core Skills &amp; Certifications</p>
              <p className="text-slate-700">{p.skills.join(' · ') || 'No skills listed'}</p>
              {p.certifications.length > 0 && (
                <p className="text-slate-500">
                  Certifications: {p.certifications.join(' · ')}
                </p>
              )}
              {p.languages.length > 0 && (
                <p className="text-slate-500">Languages: {p.languages.join(' · ')}</p>
              )}
            </div>

            {(safePortfolio.value || safeLinkedIn.value || safeGitHub.value) && (
              <div className="border-t border-slate-200/70 pt-4 flex flex-wrap items-center gap-2.5 text-xs">
                {safePortfolio.value && (
                  <a
                    href={safePortfolio.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-[#1e3a6e] hover:bg-slate-50"
                  >
                    Portfolio <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
                {safeLinkedIn.value && (
                  <a
                    href={safeLinkedIn.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-[#1e3a6e] hover:bg-slate-50"
                  >
                    LinkedIn <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
                {safeGitHub.value && (
                  <a
                    href={safeGitHub.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-[#1e3a6e] hover:bg-slate-50"
                  >
                    GitHub <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}

            {data?.applicationsAtOrg && data.applicationsAtOrg.length > 0 && (
              <div className="border-t border-slate-200/70 pt-4 space-y-2.5">
                <p className="text-xs font-semibold text-slate-900">
                  Applications at Your Organization ({data.applicationsAtOrg.length})
                </p>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white/80">
                  {data.applicationsAtOrg.map((app) => (
                    <div
                      key={app.id}
                      className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{app.jobTitle}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Submitted {formatUtcInTimeZone(app.submittedAt, 'Asia/Kolkata').dateLabel} ·
                          Rubric {app.atsMatchScore}%
                        </p>
                      </div>
                      <ApplicationStatusBadge status={app.applicationStatus} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export interface HrDirectoryCandidate {
  id: string;
  name: string;
  email: string;
  title: string;
  location?: string;
  totalExperienceYears?: number;
  noticePeriod?: string;
  skills?: string[];
  openToWork?: boolean;
  appliedToOrg?: boolean;
}

export const HrCandidateDirectoryView: React.FC<{
  candidates: HrDirectoryCandidate[];
}> = ({ candidates }) => {
  const [query, setQuery] = useState('');
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);

  const filtered = candidates.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const hay = [
      c.name,
      c.title,
      c.location || '',
      c.noticePeriod || '',
      ...(c.skills || []),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="glass-hero rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Candidate Profiles Directory
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Inspect full job profiles for applicants to your roles and candidates discoverable to verified HR teams.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/85 px-3 py-2 w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
          <label htmlFor="hr-directory-search" className="sr-only">
            Search candidate profiles
          </label>
          <input
            id="hr-directory-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, skill, or city..."
            className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching candidate profiles"
          description="Try clearing your search filter or wait for candidates to apply to your published openings."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((cand) => (
            <article
              key={cand.id}
              className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 truncate">{cand.name}</h2>
                    <p className="text-xs font-medium text-[#1e3a6e] truncate">{cand.title}</p>
                  </div>
                  {cand.openToWork && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 shrink-0">
                      Open to Work
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
                  {cand.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {cand.location}
                    </span>
                  )}
                  {typeof cand.totalExperienceYears === 'number' && (
                    <span>{cand.totalExperienceYears} yrs exp</span>
                  )}
                  {cand.noticePeriod && <span>Notice: {cand.noticePeriod}</span>}
                </div>

                {cand.skills && cand.skills.length > 0 && (
                  <p className="text-xs text-slate-700 pt-1">
                    <span className="font-semibold text-slate-900">Skills:</span>{' '}
                    {cand.skills.slice(0, 6).join(' · ')}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200/60 flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#1e3a6e]" aria-hidden="true" />
                  {cand.appliedToOrg ? 'Applied to your org' : 'Opted-in Directory'}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCandidateId(cand.id)}
                  className="rounded-xl bg-[#1e3a6e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] transition-colors whitespace-nowrap cursor-pointer"
                >
                  View Full Profile
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <CandidateProfileDrawer
        candidateId={selectedCandidateId}
        onClose={() => setSelectedCandidateId(null)}
      />
    </div>
  );
};
