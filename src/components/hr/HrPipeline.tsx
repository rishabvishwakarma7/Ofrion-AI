import React, { useState } from 'react';
import { Info, Plus } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import type {
  ApplicationStage,
  InterviewSession,
  JobApplication,
  JobOpening,
} from '../../types/offertrust';

interface HrPipelineProps {
  jobs: JobOpening[];
  applications: JobApplication[];
  interviewSessions: InterviewSession[];
  onJobCreated: (job: JobOpening) => void;
  onApplicationUpdated: (app: JobApplication) => void;
}

const STAGES: ApplicationStage[] = [
  'Applied',
  'Under review',
  'Shortlisted',
  'Interview scheduled',
  'Assessment pending',
  'Selected',
  'Rejected',
];

export const HrPipeline: React.FC<HrPipelineProps> = ({
  jobs,
  applications,
  interviewSessions,
  onJobCreated,
  onApplicationUpdated,
}) => {
  const [showNewJob, setShowNewJob] = useState(false);
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Engineering');
  const [location, setLocation] = useState('Bengaluru (Hybrid)');
  const [employmentType, setEmploymentType] = useState<'Full-time' | 'Internship' | 'Contract'>(
    'Full-time'
  );
  const [compRange, setCompRange] = useState('₹18L – ₹24L CTC');
  const [reqSkills, setReqSkills] = useState('React, TypeScript, Node.js');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedAppId, setSelectedAppId] = useState(applications[0]?.id || '');
  const activeApp = applications.find((a) => a.id === selectedAppId) || applications[0];
  const [nextStage, setNextStage] = useState<ApplicationStage>(
    activeApp?.stage || 'Under review'
  );
  const [notes, setNotes] = useState(activeApp?.recruiterNotes || '');

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await apiRequest<JobOpening>('/api/jobs', {
        method: 'POST',
        body: JSON.stringify({
          title,
          department,
          location,
          employmentType,
          compensationRangeLabel: compRange,
          requiredSkills: reqSkills.split(',').map((s) => s.trim()),
          description,
        }),
      });
      onJobCreated(created);
      setShowNewJob(false);
      setTitle('');
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish job.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiRequest<JobApplication>(
        `/api/applications/${activeApp.id}/stage`,
        {
          method: 'PATCH',
          body: JSON.stringify({ stage: nextStage, recruiterNotes: notes }),
        }
      );
      onApplicationUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stage.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Jobs & Human-Reviewed Pipeline</h1>
          <p className="text-xs text-slate-600">
            Publish openings and review explainable candidate match evidence. AI never auto-rejects applicants.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewJob(!showNewJob)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {showNewJob ? 'Close Form' : 'Publish New Opening'}
        </button>
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800" role="alert">
          {error}
        </p>
      )}

      {showNewJob && (
        <form
          onSubmit={handleCreateJob}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-900">Create Job Opening</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              placeholder="Job Title (e.g. Backend Engineer)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={employmentType}
              onChange={(e) =>
                setEmploymentType(e.target.value as 'Full-time' | 'Internship' | 'Contract')
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="Full-time">Full-time</option>
              <option value="Internship">Internship</option>
              <option value="Contract">Contract</option>
            </select>
            <input
              type="text"
              placeholder="Compensation Range"
              value={compRange}
              onChange={(e) => setCompRange(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Required Skills (comma separated)"
              value={reqSkills}
              onChange={(e) => setReqSkills(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <textarea
            rows={3}
            required
            placeholder="Job description, responsibilities, and qualifications..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 cursor-pointer"
          >
            {busy ? 'Publishing...' : 'Publish Job Opening'}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Applicant Queue */}
        <div className="lg:col-span-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Applicants ({applications.length}) · {jobs.length} Active Role(s)
          </h2>
          {applications.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
              No candidate applications yet for this organization.
            </div>
          ) : (
            applications.map((app) => (
              <button
                key={app.id}
                type="button"
                onClick={() => {
                  setSelectedAppId(app.id);
                  setNextStage(app.stage);
                  setNotes(app.recruiterNotes);
                }}
                className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                  activeApp?.id === app.id
                    ? 'border-blue-700 bg-blue-50/40'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">{app.candidateName}</span>
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                    ATS {app.atsMatchScore}%
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">{app.jobTitle}</p>
                <p className="mt-1 text-[11px] font-medium text-slate-500">
                  Stage: {app.stage} · {app.resumeLabel}
                </p>
              </button>
            ))
          )}
        </div>

        {/* Explainable Screening + Stage Controls */}
        <div className="lg:col-span-7 space-y-5">
          {activeApp ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{activeApp.candidateName}</h2>
                  <p className="text-xs text-slate-500">
                    {activeApp.candidateEmail} · Applying for {activeApp.jobTitle}
                  </p>
                </div>
                <span className="text-sm font-bold text-slate-900 tabular-nums">
                  {activeApp.atsMatchScore}% Skill Match
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                <div className="rounded-lg border border-slate-200 p-3.5">
                  <p className="font-semibold text-emerald-700">Matched Evidence</p>
                  <p className="mt-1 text-slate-700">
                    {activeApp.matchedSkills.join(' · ') || 'None'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3.5">
                  <p className="font-semibold text-amber-700">Missing Mandatory Terms</p>
                  <p className="mt-1 text-slate-700">
                    {activeApp.missingSkills.join(' · ') || 'None detected'}
                  </p>
                </div>
              </div>

              <form onSubmit={handleUpdateStage} className="space-y-3 border-t border-slate-100 pt-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="stage-select" className="block text-xs font-medium text-slate-700">
                      Human Decision / Stage
                    </label>
                    <select
                      id="stage-select"
                      value={nextStage}
                      onChange={(e) => setNextStage(e.target.value as ApplicationStage)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
                    >
                      {STAGES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="recruiter-notes" className="block text-xs font-medium text-slate-700">
                    Recruiter Notes & Rubric Evidence
                  </label>
                  <textarea
                    id="recruiter-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                >
                  Save Stage Decision
                </button>
              </form>

              <div className="flex items-start gap-2 rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600">
                <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Human review policy: AI screening indicators assist prioritization and never
                  automatically reject candidates.
                </span>
              </div>

              {/* Linked Interview Scorecards */}
              {interviewSessions.length > 0 && (
                <div className="border-t border-slate-100 pt-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Structured Interview Scorecards ({interviewSessions.length})
                  </p>
                  {interviewSessions.slice(0, 2).map((s) => (
                    <div key={s.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                      <p className="font-semibold text-slate-900">
                        {s.candidateName} · {s.jobTitle} ({s.interviewType})
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        {s.turns.length} evaluated response(s) · Latest score:{' '}
                        <strong className="tabular-nums">
                          {s.turns[s.turns.length - 1]?.overallTurnScore ?? 'N/A'}/100
                        </strong>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              Select an applicant from the queue to inspect match evidence and update hiring stage.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
