import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  ExternalLink,
  Plus,
  Save,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import {
  computeCandidateProfileCompleteness,
  sanitizeExternalUrl,
} from '../../lib/jobManager';
import type {
  CandidateProfile,
  UserAccount,
  WorkplaceType,
} from '../../types/offertrust';

interface CandidateProfileViewProps {
  profile: CandidateProfile;
  onProfileSaved: (profile: CandidateProfile, user?: UserAccount) => void;
}

const NOTICE_PERIOD_OPTIONS = [
  'Immediate',
  '15 Days',
  '30 Days',
  '45 Days',
  '60 Days',
  '90 Days',
];

const WORKPLACE_OPTIONS: WorkplaceType[] = ['Remote', 'Hybrid', 'On-site'];
const EMPLOYMENT_OPTIONS: CandidateProfile['preferredEmploymentTypes'] = [
  'Full-time',
  'Internship',
  'Contract',
  'Part-time',
];

export const CandidateProfileView: React.FC<CandidateProfileViewProps> = ({
  profile,
  onProfileSaved,
}) => {
  const [form, setForm] = useState<CandidateProfile>(profile);
  const [skillInput, setSkillInput] = useState('');
  const [locationInput, setLocationInput] = useState('');
  const [certInput, setCertInput] = useState('');
  const [languageInput, setLanguageInput] = useState('');
  const [previewHrView, setPreviewHrView] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setForm(profile);
  }, [profile]);

  const completeness = computeCandidateProfileCompleteness(form);

  const addListToken = (
    field: 'skills' | 'preferredLocations' | 'certifications' | 'languages',
    rawVal: string,
    clearInput: () => void
  ) => {
    const val = rawVal.trim();
    if (!val) return;
    setForm((prev) => {
      const current = prev[field];
      if (current.some((item) => item.toLowerCase() === val.toLowerCase())) {
        return prev;
      }
      return { ...prev, [field]: [...current, val] };
    });
    clearInput();
  };

  const removeListToken = (
    field: 'skills' | 'preferredLocations' | 'certifications' | 'languages',
    itemToRemove: string
  ) => {
    setForm((prev) => ({
      ...prev,
      [field]: prev[field].filter((x) => x !== itemToRemove),
    }));
  };

  const toggleWorkplace = (wp: WorkplaceType) => {
    setForm((prev) => {
      const exists = prev.preferredWorkplaceTypes.includes(wp);
      return {
        ...prev,
        preferredWorkplaceTypes: exists
          ? prev.preferredWorkplaceTypes.filter((x) => x !== wp)
          : [...prev.preferredWorkplaceTypes, wp],
      };
    });
  };

  const toggleEmployment = (
    emp: CandidateProfile['preferredEmploymentTypes'][number]
  ) => {
    setForm((prev) => {
      const exists = prev.preferredEmploymentTypes.includes(emp);
      return {
        ...prev,
        preferredEmploymentTypes: exists
          ? prev.preferredEmploymentTypes.filter((x) => x !== emp)
          : [...prev.preferredEmploymentTypes, emp],
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim()) {
      setError('Full name is required.');
      return;
    }

    for (const [label, url] of [
      ['Portfolio URL', form.portfolioUrl],
      ['LinkedIn URL', form.linkedinUrl],
      ['GitHub URL', form.githubUrl],
    ] as const) {
      const check = sanitizeExternalUrl(url);
      if (!check.valid) {
        setError(`${label}: ${check.error}`);
        return;
      }
    }

    setBusy(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await apiRequest<{ profile: CandidateProfile; user: UserAccount }>(
        '/api/candidate/profile',
        {
          method: 'PUT',
          body: JSON.stringify(form),
        }
      );
      setForm(res.profile);
      onProfileSaved(res.profile, res.user);
      setSavedMsg('Job profile updated and synced with verified HR view.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setBusy(false);
    }
  };

  const safePortfolio = sanitizeExternalUrl(form.portfolioUrl);
  const safeLinkedIn = sanitizeExternalUrl(form.linkedinUrl);
  const safeGitHub = sanitizeExternalUrl(form.githubUrl);

  return (
    <div className="space-y-6">
      {/* Header & Action Bar */}
      <div className="glass-hero rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Candidate Job Profile
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Keep your work details, compensation expectations, and links ready for verified HR teams.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setPreviewHrView((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              previewHrView
                ? 'border-[#1e3a6e] bg-[#1e3a6e] text-white'
                : 'border-slate-200 bg-white/85 text-slate-700 hover:bg-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            {previewHrView ? 'Back to Editor' : 'Preview HR View'}
          </button>
        </div>
      </div>

      {/* Highlight Strip (Completeness + Visibility) */}
      <div
        className={`rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 ${
          completeness.score < 100 ? 'glass-highlight' : 'glass-panel'
        }`}
      >
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-900 tabular-nums">
              Profile Completeness: {completeness.score}%
            </span>
            <span className="text-xs text-slate-500">·</span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {form.visibleToVerifiedHr ? 'Visible to Verified HR' : 'Visible Only on Applications'}
            </span>
          </div>
          {completeness.missingHighlights.length > 0 ? (
            <p className="text-xs text-[#1e3a6e]">
              Missing to reach 100%: {completeness.missingHighlights.join(' · ')}
            </p>
          ) : (
            <p className="text-xs text-slate-600">
              All essential details are filled for recruiter screening and fast applications.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
            <input
              type="checkbox"
              checked={form.openToWork}
              onChange={(e) => setForm((p) => ({ ...p, openToWork: e.target.checked }))}
              className="rounded border-slate-300 text-[#1e3a6e] focus:ring-[#1e3a6e]"
            />
            Open to Work
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
            <input
              type="checkbox"
              checked={form.visibleToVerifiedHr}
              onChange={(e) => setForm((p) => ({ ...p, visibleToVerifiedHr: e.target.checked }))}
              className="rounded border-slate-300 text-[#1e3a6e] focus:ring-[#1e3a6e]"
            />
            Discoverable by Verified HR
          </label>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {savedMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{savedMsg}</span>
        </div>
      )}

      {previewHrView ? (
        /* Clean Read-Only Preview of What HR Teams See */
        <section className="glass-panel rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/70 pb-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-slate-900">{form.fullName}</h2>
                {form.openToWork && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <UserCheck className="h-3 w-3" aria-hidden="true" />
                    Open to Work
                  </span>
                )}
              </div>
              <p className="text-sm font-medium text-[#1e3a6e]">{form.headline || 'Candidate'}</p>
              <p className="text-xs text-slate-500">
                {form.email}
                {form.phone ? ` · ${form.phone}` : ''}
                {form.location ? ` · ${form.location}` : ''}
              </p>
            </div>

            <div className="text-right text-xs text-slate-600 space-y-1 tabular-nums">
              <p>
                <span className="text-slate-500">Experience:</span>{' '}
                <strong className="text-slate-900">{form.totalExperienceYears} yrs</strong>
              </p>
              <p>
                <span className="text-slate-500">Notice Period:</span>{' '}
                <strong className="text-slate-900">{form.noticePeriod || 'Not specified'}</strong>
              </p>
            </div>
          </div>

          {form.bio && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-slate-900">Professional Summary</h3>
              <p className="text-sm text-slate-700 leading-relaxed">{form.bio}</p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 border-t border-slate-200/70 pt-5 text-xs">
            <div className="space-y-2">
              <h3 className="font-semibold text-slate-900">Work &amp; Compensation</h3>
              <p className="text-slate-600">
                Current Role:{' '}
                <strong className="text-slate-900">
                  {form.currentRole || '—'} {form.currentCompany ? `@ ${form.currentCompany}` : ''}
                </strong>
              </p>
              <p className="text-slate-600">
                Expected CTC:{' '}
                <strong className="text-slate-900">{form.expectedCtcLabel || 'Negotiable'}</strong>
              </p>
              <p className="text-slate-600">
                Work Authorization:{' '}
                <strong className="text-slate-900">{form.workAuthorization || '—'}</strong>
              </p>
              <p className="text-slate-600">
                Preferences:{' '}
                <strong className="text-slate-900">
                  {[...form.preferredWorkplaceTypes, ...form.preferredLocations].join(' · ') || 'Flexible'}
                </strong>
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="font-semibold text-slate-900">Education &amp; Credentials</h3>
              <p className="text-slate-600">
                Degree:{' '}
                <strong className="text-slate-900">
                  {form.highestDegree || '—'}
                  {form.graduationYear ? ` (${form.graduationYear})` : ''}
                </strong>
              </p>
              <p className="text-slate-600">{form.educationSummary || 'No education summary added.'}</p>
              {form.certifications.length > 0 && (
                <p className="text-slate-600">
                  Certifications:{' '}
                  <strong className="text-slate-900">{form.certifications.join(' · ')}</strong>
                </p>
              )}
              <p className="text-slate-600">
                Languages:{' '}
                <strong className="text-slate-900">{form.languages.join(' · ') || 'English'}</strong>
              </p>
            </div>
          </div>

          <div className="border-t border-slate-200/70 pt-5 space-y-2 text-xs">
            <h3 className="font-semibold text-slate-900">Core Skills</h3>
            <p className="text-slate-700 leading-relaxed">
              {form.skills.join(' · ') || 'No skills listed yet.'}
            </p>
          </div>

          {(safePortfolio.value || safeLinkedIn.value || safeGitHub.value) && (
            <div className="border-t border-slate-200/70 pt-5 flex flex-wrap items-center gap-3 text-xs">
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
        </section>
      ) : (
        <form onSubmit={handleSave} className="glass-panel rounded-2xl p-6 sm:p-8 space-y-8">
          {/* 01. Identity & Contact */}
          <section className="space-y-4">
            <h2 className="text-sm font-bold text-slate-900">01. Identity &amp; Contact</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="prof-fullname" className="block text-xs font-medium text-slate-700">
                  Full Name *
                </label>
                <input
                  id="prof-fullname"
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-email" className="block text-xs font-medium text-slate-700">
                  Account Email
                </label>
                <input
                  id="prof-email"
                  type="email"
                  disabled
                  value={form.email}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2 text-sm text-slate-500"
                />
              </div>
              <div>
                <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-700">
                  Phone Number
                </label>
                <input
                  id="prof-phone"
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="prof-headline" className="block text-xs font-medium text-slate-700">
                  Professional Headline
                </label>
                <input
                  id="prof-headline"
                  type="text"
                  value={form.headline}
                  onChange={(e) => setForm((p) => ({ ...p, headline: e.target.value }))}
                  placeholder="Senior Frontend Engineer · React & TypeScript"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-location" className="block text-xs font-medium text-slate-700">
                  Current City / Location
                </label>
                <input
                  id="prof-location"
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                  placeholder="Bengaluru, India"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* 02. Experience, Notice & Compensation */}
          <section className="space-y-4 border-t border-slate-200/70 pt-6">
            <h2 className="text-sm font-bold text-slate-900">
              02. Experience, Availability &amp; Compensation
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="prof-curr-role" className="block text-xs font-medium text-slate-700">
                  Current / Most Recent Role
                </label>
                <input
                  id="prof-curr-role"
                  type="text"
                  value={form.currentRole}
                  onChange={(e) => setForm((p) => ({ ...p, currentRole: e.target.value }))}
                  placeholder="Frontend Engineer II"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-curr-co" className="block text-xs font-medium text-slate-700">
                  Current / Recent Company
                </label>
                <input
                  id="prof-curr-co"
                  type="text"
                  value={form.currentCompany}
                  onChange={(e) => setForm((p) => ({ ...p, currentCompany: e.target.value }))}
                  placeholder="PayPulse Systems"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-exp-years" className="block text-xs font-medium text-slate-700">
                  Total Experience (Years)
                </label>
                <input
                  id="prof-exp-years"
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={form.totalExperienceYears}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      totalExperienceYears: Number(e.target.value) || 0,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 tabular-nums focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-notice" className="block text-xs font-medium text-slate-700">
                  Notice Period
                </label>
                <select
                  id="prof-notice"
                  value={form.noticePeriod}
                  onChange={(e) => setForm((p) => ({ ...p, noticePeriod: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                >
                  {NOTICE_PERIOD_OPTIONS.map((np) => (
                    <option key={np} value={np}>
                      {np}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="prof-curr-ctc" className="block text-xs font-medium text-slate-700">
                  Current CTC (Optional)
                </label>
                <input
                  id="prof-curr-ctc"
                  type="text"
                  value={form.currentCtcLabel}
                  onChange={(e) => setForm((p) => ({ ...p, currentCtcLabel: e.target.value }))}
                  placeholder="₹18,00,000 CTC"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-exp-ctc" className="block text-xs font-medium text-slate-700">
                  Expected CTC
                </label>
                <input
                  id="prof-exp-ctc"
                  type="text"
                  value={form.expectedCtcLabel}
                  onChange={(e) => setForm((p) => ({ ...p, expectedCtcLabel: e.target.value }))}
                  placeholder="₹22,00,000 – ₹26,00,000 CTC"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="prof-work-auth" className="block text-xs font-medium text-slate-700">
                  Work Authorization &amp; Relocation Readiness
                </label>
                <input
                  id="prof-work-auth"
                  type="text"
                  value={form.workAuthorization}
                  onChange={(e) => setForm((p) => ({ ...p, workAuthorization: e.target.value }))}
                  placeholder="India Citizen · Open to Relocation"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* 03. Skills, Education & Preferences */}
          <section className="space-y-5 border-t border-slate-200/70 pt-6">
            <h2 className="text-sm font-bold text-slate-900">
              03. Skills, Education &amp; Role Preferences
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="prof-degree" className="block text-xs font-medium text-slate-700">
                  Highest Degree
                </label>
                <input
                  id="prof-degree"
                  type="text"
                  value={form.highestDegree}
                  onChange={(e) => setForm((p) => ({ ...p, highestDegree: e.target.value }))}
                  placeholder="B.Tech in Computer Science"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-grad-yr" className="block text-xs font-medium text-slate-700">
                  Graduation Year
                </label>
                <input
                  id="prof-grad-yr"
                  type="text"
                  value={form.graduationYear}
                  onChange={(e) => setForm((p) => ({ ...p, graduationYear: e.target.value }))}
                  placeholder="2022"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 tabular-nums focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-edu-summary" className="block text-xs font-medium text-slate-700">
                  Institution &amp; Score
                </label>
                <input
                  id="prof-edu-summary"
                  type="text"
                  value={form.educationSummary}
                  onChange={(e) => setForm((p) => ({ ...p, educationSummary: e.target.value }))}
                  placeholder="NIT Surathkal · 8.9 CGPA"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
            </div>

            {/* Interactive Skills Editor */}
            <div className="space-y-2">
              <label htmlFor="prof-skill-input" className="block text-xs font-medium text-slate-700">
                Core Skills ({form.skills.length})
              </label>
              <div className="flex flex-wrap gap-1.5">
                {form.skills.map((skill) => (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => removeListToken('skills', skill)}
                    aria-label={`Remove skill ${skill}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1 text-xs font-medium text-slate-800 hover:border-rose-300 hover:text-rose-700 cursor-pointer"
                  >
                    <span>{skill}</span>
                    <X className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 max-w-md">
                <input
                  id="prof-skill-input"
                  type="text"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addListToken('skills', skillInput, () => setSkillInput(''));
                    }
                  }}
                  placeholder="Add skill (e.g. GraphQL) and press Add"
                  className="flex-1 rounded-xl border border-slate-200 bg-white/85 px-3 py-1.5 text-xs text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => addListToken('skills', skillInput, () => setSkillInput(''))}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add
                </button>
              </div>
            </div>

            {/* Workplace & Employment Mode Toggles */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-700">Preferred Workplace</p>
                <div className="flex flex-wrap gap-1.5">
                  {WORKPLACE_OPTIONS.map((wp) => {
                    const active = form.preferredWorkplaceTypes.includes(wp);
                    return (
                      <button
                        key={wp}
                        type="button"
                        onClick={() => toggleWorkplace(wp)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1e3a6e] bg-[#1e3a6e] text-white'
                            : 'border-slate-200 bg-white/80 text-slate-700 hover:bg-white'
                        }`}
                      >
                        {wp}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-700">Employment Types</p>
                <div className="flex flex-wrap gap-1.5">
                  {EMPLOYMENT_OPTIONS.map((emp) => {
                    const active = form.preferredEmploymentTypes.includes(emp);
                    return (
                      <button
                        key={emp}
                        type="button"
                        onClick={() => toggleEmployment(emp)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#1e3a6e] bg-[#1e3a6e] text-white'
                            : 'border-slate-200 bg-white/80 text-slate-700 hover:bg-white'
                        }`}
                      >
                        {emp}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Preferred Locations, Certifications, Languages */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="prof-pref-loc" className="block text-xs font-medium text-slate-700">
                  Preferred Locations
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {form.preferredLocations.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => removeListToken('preferredLocations', loc)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white/85 px-2 py-0.5 text-[11px] text-slate-700 hover:border-rose-300 cursor-pointer"
                    >
                      <span>{loc}</span>
                      <X className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    id="prof-pref-loc"
                    type="text"
                    value={locationInput}
                    onChange={(e) => setLocationInput(e.target.value)}
                    placeholder="Add city..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 text-xs focus:border-[#1e3a6e] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      addListToken('preferredLocations', locationInput, () => setLocationInput(''))
                    }
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prof-cert-input" className="block text-xs font-medium text-slate-700">
                  Certifications
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {form.certifications.map((cert) => (
                    <button
                      key={cert}
                      type="button"
                      onClick={() => removeListToken('certifications', cert)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white/85 px-2 py-0.5 text-[11px] text-slate-700 hover:border-rose-300 cursor-pointer"
                    >
                      <span>{cert}</span>
                      <X className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    id="prof-cert-input"
                    type="text"
                    value={certInput}
                    onChange={(e) => setCertInput(e.target.value)}
                    placeholder="Add certification..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 text-xs focus:border-[#1e3a6e] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => addListToken('certifications', certInput, () => setCertInput(''))}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prof-lang-input" className="block text-xs font-medium text-slate-700">
                  Languages
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {form.languages.map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => removeListToken('languages', lang)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white/85 px-2 py-0.5 text-[11px] text-slate-700 hover:border-rose-300 cursor-pointer"
                    >
                      <span>{lang}</span>
                      <X className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    id="prof-lang-input"
                    type="text"
                    value={languageInput}
                    onChange={(e) => setLanguageInput(e.target.value)}
                    placeholder="Add language..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white/85 px-2.5 py-1.5 text-xs focus:border-[#1e3a6e] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => addListToken('languages', languageInput, () => setLanguageInput(''))}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 04. Bio & Verified Links */}
          <section className="space-y-4 border-t border-slate-200/70 pt-6">
            <h2 className="text-sm font-bold text-slate-900">04. Bio &amp; Professional Links</h2>
            <div>
              <label htmlFor="prof-bio" className="block text-xs font-medium text-slate-700">
                Short Career Bio (Shown to Verified HR Teams)
              </label>
              <textarea
                id="prof-bio"
                rows={3}
                value={form.bio}
                onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                placeholder="Summarize your core engineering focus, impact metrics, and the kind of teams you thrive in..."
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="prof-portfolio" className="block text-xs font-medium text-slate-700">
                  Portfolio Website
                </label>
                <input
                  id="prof-portfolio"
                  type="text"
                  value={form.portfolioUrl}
                  onChange={(e) => setForm((p) => ({ ...p, portfolioUrl: e.target.value }))}
                  placeholder="https://yourportfolio.dev"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-linkedin" className="block text-xs font-medium text-slate-700">
                  LinkedIn Profile
                </label>
                <input
                  id="prof-linkedin"
                  type="text"
                  value={form.linkedinUrl}
                  onChange={(e) => setForm((p) => ({ ...p, linkedinUrl: e.target.value }))}
                  placeholder="https://linkedin.com/in/username"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="prof-github" className="block text-xs font-medium text-slate-700">
                  GitHub Profile
                </label>
                <input
                  id="prof-github"
                  type="text"
                  value={form.githubUrl}
                  onChange={(e) => setForm((p) => ({ ...p, githubUrl: e.target.value }))}
                  placeholder="https://github.com/username"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white/85 px-3.5 py-2 text-sm text-slate-900 focus:border-[#1e3a6e] focus:outline-none"
                />
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-5">
            <p className="text-xs text-slate-500">
              Updates immediately reflect in HR candidate profile views and future applications.
            </p>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1e3a6e] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#162d57] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? 'Saving Profile...' : 'Save Job Profile'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
