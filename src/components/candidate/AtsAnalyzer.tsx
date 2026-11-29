import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Target } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import type {
  AtsAnalysisReport,
  JobOpening,
  ResumeVersion,
} from '../../types/offertrust';

interface AtsAnalyzerProps {
  resumes: ResumeVersion[];
  jobs: JobOpening[];
  reports: AtsAnalysisReport[];
  onReportCreated: (report: AtsAnalysisReport) => void;
}

export const AtsAnalyzer: React.FC<AtsAnalyzerProps> = ({
  resumes,
  jobs,
  reports,
  onReportCreated,
}) => {
  const [resumeVersionId, setResumeVersionId] = useState(resumes[0]?.id || '');
  const [selectedJobId, setSelectedJobId] = useState(jobs[0]?.id || 'custom');
  const [targetJobTitle, setTargetJobTitle] = useState(
    jobs[0]?.title || 'Senior Frontend Engineer'
  );
  const [jobDescription, setJobDescription] = useState(jobs[0]?.description || '');
  const [includeAiNarrative, setIncludeAiNarrative] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<AtsAnalysisReport | null>(
    reports[0] || null
  );

  const handleJobPick = (jobId: string) => {
    setSelectedJobId(jobId);
    const job = jobs.find((j) => j.id === jobId);
    if (job) {
      setTargetJobTitle(job.title);
      setJobDescription(job.description);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnalyzing(true);
    setError(null);
    try {
      const report = await apiRequest<AtsAnalysisReport>('/api/ats/analyze', {
        method: 'POST',
        body: JSON.stringify({
          resumeVersionId,
          jobId: selectedJobId === 'custom' ? undefined : selectedJobId,
          targetJobTitle,
          jobDescription,
          includeAiNarrative,
        }),
      });
      setActiveReport(report);
      onReportCreated(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ATS analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleAnalyze}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div>
            <h1 className="text-lg font-bold text-slate-900">ATS Compatibility Analyzer</h1>
            <p className="mt-1 text-xs text-slate-600">
              Compare your selected resume version against an open role or custom job description
              using a documented scoring rubric.
            </p>
          </div>

          <div>
            <label htmlFor="ats-resume" className="block text-xs font-medium text-slate-700">
              Resume Version
            </label>
            <select
              id="ats-resume"
              value={resumeVersionId}
              onChange={(e) => setResumeVersionId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
            >
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ats-job-preset" className="block text-xs font-medium text-slate-700">
              Target Opening (or Custom JD)
            </label>
            <select
              id="ats-job-preset"
              value={selectedJobId}
              onChange={(e) => handleJobPick(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} · {j.organizationName}
                </option>
              ))}
              <option value="custom">Custom Job Description</option>
            </select>
          </div>

          <div>
            <label htmlFor="ats-title" className="block text-xs font-medium text-slate-700">
              Target Job Title
            </label>
            <input
              id="ats-title"
              type="text"
              required
              value={targetJobTitle}
              onChange={(e) => setTargetJobTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="ats-jd" className="block text-xs font-medium text-slate-700">
              Job Description
            </label>
            <textarea
              id="ats-jd"
              rows={5}
              required
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste required skills, responsibilities, and preferred qualifications..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-relaxed"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={includeAiNarrative}
              onChange={(e) => setIncludeAiNarrative(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Include Gemini explainable gap review alongside deterministic rubric</span>
          </label>

          {error && (
            <p className="text-xs text-red-700" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={analyzing}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
          >
            <Target className="h-4 w-4" aria-hidden="true" />
            {analyzing ? 'Analyzing Compatibility...' : 'Run ATS Analysis'}
          </button>
        </form>

        {/* Right: Results */}
        <div className="lg:col-span-7 space-y-5">
          {!activeReport ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-medium text-slate-900">
                Select a resume version and run an ATS check
              </p>
              <p className="mt-1 text-xs text-slate-500">
                You will see keyword matches, missing requirements, experience evidence, and our
                transparent scoring methodology.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {activeReport.resumeLabel} vs. {activeReport.targetJobTitle}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">
                    Diagnostic Compatibility Score
                  </h2>
                </div>
                <div className="text-right">
                  <p className="text-3xl font-bold text-blue-700 tabular-nums">
                    {activeReport.compatibilityScore}
                    <span className="text-sm font-normal text-slate-500"> / 100</span>
                  </p>
                </div>
              </div>

              {/* Rubric Bars */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { label: 'Required Skills', score: activeReport.breakdown.requiredSkillsScore, max: 40 },
                  { label: 'Preferred Skills', score: activeReport.breakdown.preferredSkillsScore, max: 15 },
                  { label: 'Experience Evidence', score: activeReport.breakdown.experienceRelevanceScore, max: 20 },
                  { label: 'Section Completeness', score: activeReport.breakdown.completenessScore, max: 15 },
                  { label: 'ATS Hygiene & Metrics', score: activeReport.breakdown.formattingScore, max: 10 },
                ].map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">{item.label}</span>
                      <span className="font-mono text-slate-900 tabular-nums">
                        {item.score}/{item.max}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-700"
                        style={{ width: `${Math.round((item.score / item.max) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Matched & Missing */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-slate-100 pt-4">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Matched Keywords ({activeReport.matchedKeywords.length})
                  </p>
                  <p className="mt-2 text-xs text-slate-700 leading-relaxed">
                    {activeReport.matchedKeywords.length > 0
                      ? activeReport.matchedKeywords.join(' · ')
                      : 'None detected yet.'}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Missing Required Skills ({activeReport.missingRequiredSkills.length})
                  </p>
                  <p className="mt-2 text-xs text-slate-700 leading-relaxed">
                    {activeReport.missingRequiredSkills.length > 0
                      ? activeReport.missingRequiredSkills.join(' · ')
                      : 'All listed required skills are present.'}
                  </p>
                </div>
              </div>

              {activeReport.aiInsights && !activeReport.aiNarrativeUnavailable && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-semibold text-slate-900">AI Gap & Strength Review</p>
                  <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                    {activeReport.aiInsights}
                  </p>
                </div>
              )}

              {activeReport.aiNarrativeUnavailable && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="text-xs">
                    <p className="font-semibold text-amber-800">AI insights are temporarily unavailable.</p>
                    <p className="text-amber-700 mt-0.5">Your resume compatibility analysis and transparent rubric score above are still complete and accurate. Please re-run with "Include Gemini review" to retry when available.</p>
                  </div>
                </div>
              )}

              {/* Evidence & Recommendations */}
              {activeReport.recommendations.length > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <p className="text-xs font-semibold text-slate-900">
                    Inspectable Recommendations
                  </p>
                  {activeReport.recommendations.map((rec, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">{rec.title}</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {rec.priority} Priority
                        </span>
                      </div>
                      <p className="text-slate-600">{rec.reason}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Methodology Notice */}
              <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600 border border-slate-200">
                <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{activeReport.methodologyNote}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
