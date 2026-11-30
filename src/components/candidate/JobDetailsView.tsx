import React, { useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Briefcase,
  Building2,
  Calendar,
  Clock,
  ExternalLink,
  MapPin,
  ShieldAlert,
} from 'lucide-react';
import {
  formatUtcInTimeZone,
  getNormalizedStatus,
  sanitizeExternalUrl,
} from '../../lib/jobManager';
import type {
  JobApplication,
  PublicJobProjection,
  ResumeVersion,
} from '../../types/offertrust';
import { ApplicationStatusBadge, CompanyBadge } from '../jobs/JobManagerPrimitives';
import { JobFitPanel } from './JobFitPanel';

interface JobDetailsViewProps {
  job: PublicJobProjection;
  resumes: ResumeVersion[];
  isSaved: boolean;
  existingApplication?: JobApplication;
  onBack: () => void;
  onToggleSave: (jobId: string, currentlySaved: boolean) => void;
  onStartApply: (jobId: string) => void;
  onViewApplication: (applicationId: string) => void;
}

export const JobDetailsView: React.FC<JobDetailsViewProps> = ({
  job,
  resumes,
  isSaved,
  existingApplication,
  onBack,
  onToggleSave,
  onStartApply,
  onViewApplication,
}) => {
  const [selectedResumeId, setSelectedResumeId] = useState(resumes[0]?.id || '');
  const posted = formatUtcInTimeZone(job.publishedAt || job.createdAt, 'Asia/Kolkata').dateLabel;
  const deadline = job.applicationDeadline
    ? formatUtcInTimeZone(job.applicationDeadline, 'Asia/Kolkata').fullLabel
    : 'Rolling until filled';

  const activeAppStatus = existingApplication ? getNormalizedStatus(existingApplication) : null;
  const alreadyActive = activeAppStatus && activeAppStatus !== 'withdrawn';
  const reapplyBlocked =
    activeAppStatus === 'withdrawn' && job.allowReapplyAfterWithdraw === false;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Find Jobs
        </button>
      </div>

      {/* Header Section */}
      <section className="glass-panel rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2.5 min-w-0 flex-1">
            <CompanyBadge
              name={job.organizationName}
              verified={job.organizationVerified}
              subtitle={
                job.organizationVerified
                  ? 'Verified OFRION Participating Employer'
                  : 'Employer Verification Pending'
              }
            />
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{job.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {job.location} · {job.workplaceType || 'Hybrid'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Briefcase className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {job.employmentType} · {job.experienceMinYears}
                {job.experienceMaxYears ? `–${job.experienceMaxYears}` : '+'} yrs
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Calendar className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Posted {posted}
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Deadline {deadline}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-end gap-2.5 shrink-0">
            <span className="text-sm font-bold text-slate-900 tabular-nums">
              {job.salaryDisclosureStatus === 'undisclosed'
                ? 'Compensation Not Disclosed'
                : job.compensationRangeLabel}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleSave(job.id, isSaved)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  isSaved
                    ? 'border-[#1e3a6e]/30 bg-[#1e3a6e]/10 text-[#1e3a6e]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Bookmark
                  className={`h-3.5 w-3.5 ${isSaved ? 'fill-[#1e3a6e]' : ''}`}
                  aria-hidden="true"
                />
                {isSaved ? 'Saved' : 'Save Job'}
              </button>

              {alreadyActive && existingApplication ? (
                <div className="flex items-center gap-2">
                  <ApplicationStatusBadge status={activeAppStatus} />
                  <button
                    type="button"
                    onClick={() => onViewApplication(existingApplication.id)}
                    className="rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] whitespace-nowrap cursor-pointer"
                  >
                    View Application
                  </button>
                </div>
              ) : !job.isOpenForApplications ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  {job.isExpired ? 'Deadline Expired' : 'Vacancy Closed'}
                </span>
              ) : reapplyBlocked ? (
                <span className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800">
                  Reapplication Disabled After Withdrawal
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onStartApply(job.id)}
                  className="rounded-lg bg-[#1e3a6e] px-5 py-2 text-xs font-semibold text-white hover:bg-[#162d57] whitespace-nowrap cursor-pointer"
                >
                  Apply Now (Smart Apply)
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Main Job Content */}
        <div className="lg:col-span-8 space-y-6">
          <section className="glass-panel rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">Role Overview &amp; Scope</h2>
            <p className="text-sm text-slate-700 leading-relaxed">{job.description}</p>

            {job.responsibilities && job.responsibilities.length > 0 && (
              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Key Responsibilities
                </h3>
                <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-700">
                  {job.responsibilities.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2">
              <div className="rounded-lg border border-slate-200 bg-white/75 p-4 space-y-1.5">
                <p className="text-xs font-bold text-slate-900">Required Skills</p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {job.requiredSkills.join(' · ') || 'See role description'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white/75 p-4 space-y-1.5">
                <p className="text-xs font-bold text-slate-900">Preferred Skills</p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {job.preferredSkills.join(' · ') || 'None specified'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-1 text-xs">
              <div>
                <p className="font-bold text-slate-900">Eligibility &amp; Education</p>
                <p className="mt-1 text-slate-600">
                  {job.educationRequirements || 'Relevant technical degree or equivalent experience'}
                </p>
              </div>
              <div>
                <p className="font-bold text-slate-900">Benefits &amp; Perks</p>
                <p className="mt-1 text-slate-600">
                  {job.benefits?.join(' · ') || 'Standard statutory & medical benefits'}
                </p>
              </div>
            </div>
          </section>

          {/* Stage 6: Candidate-Private Job Fit Intelligence */}
          <JobFitPanel
            job={job}
            resumes={resumes}
            selectedResumeId={selectedResumeId}
            onSelectResumeId={setSelectedResumeId}
          />
        </div>

        {/* Right Sidebar: Company Info, Recruitment Stages, Important Rules */}
        <div className="lg:col-span-4 space-y-5">
          <section className="glass-panel rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900">About the Organization</h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {job.organizationDescription}
            </p>
            <div className="space-y-1.5 text-xs pt-1 border-t border-slate-100">
              <p className="text-slate-600">
                <strong className="text-slate-900">Industry:</strong>{' '}
                {job.organizationIndustry}
              </p>
              <p className="text-slate-600">
                <strong className="text-slate-900">Headquarters:</strong>{' '}
                {job.organizationCity || job.location}
              </p>
              <p className="text-slate-600 flex items-center gap-1.5">
                <strong className="text-slate-900">Verification:</strong>
                {job.organizationVerified ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    OFRION Verified
                  </span>
                ) : (
                  <span className="text-amber-700 font-medium">Pending Approval</span>
                )}
              </p>
              {(() => {
                const safeSite = sanitizeExternalUrl(job.organizationWebsite || '');
                return safeSite.valid && safeSite.value ? (
                  <a
                    href={safeSite.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#1e3a6e] font-medium hover:underline pt-1"
                  >
                    Company Website
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : null;
              })()}
            </div>
          </section>

          {job.recruitmentStages && job.recruitmentStages.length > 0 && (
            <section className="glass-panel rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">
                Employer Recruitment Process
              </h2>
              <ol className="space-y-2">
                {job.recruitmentStages.map((stageName, idx) => (
                  <li key={stageName} className="flex items-center gap-2.5 text-xs">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-bold text-[#1e3a6e] tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="font-medium text-slate-800">{stageName}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="glass-panel rounded-xl p-5 space-y-2.5 text-xs">
            <h2 className="text-sm font-bold text-slate-900">Application Information</h2>
            <p className="text-slate-600">
              <strong className="text-slate-900">Status:</strong>{' '}
              {job.isOpenForApplications ? 'Open for Applications' : 'Closed / Expired'}
            </p>
            <p className="text-slate-600">
              <strong className="text-slate-900">Required Documents:</strong>{' '}
              {job.requiredDocuments?.join(', ') || 'Frozen Resume Snapshot'}
            </p>
            {job.screeningQuestions && job.screeningQuestions.length > 0 && (
              <p className="text-slate-600">
                <strong className="text-slate-900">Screening Questions:</strong>{' '}
                {job.screeningQuestions.length} question(s) in Step 2 of Smart Apply
              </p>
            )}
            {job.applicationInstructions && (
              <p className="text-slate-500 pt-1 border-t border-slate-100 leading-relaxed">
                {job.applicationInstructions}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
