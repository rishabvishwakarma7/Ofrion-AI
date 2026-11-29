import React, { useState } from 'react';
import { Lock, Sparkles, Target } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import type { AtsAnalysisReport, PublicJobProjection, ResumeVersion } from '../../types/offertrust';

interface JobFitResponse {
  privateToCandidate: boolean;
  disclaimer: string;
  jobId: string;
  jobTitle: string;
  resumeVersionId: string;
  resumeLabel: string;
  atsReport: AtsAnalysisReport;
  relevantProjects: string[];
  educationMatch: string;
  aiExplanation: {
    summary: string;
    relevantExperienceHighlights: string[];
    relevantProjects: string[];
    educationMatch: string;
    actionableRecommendations: string[];
  } | null;
  aiUnavailableNote: string | null;
}

interface JobFitPanelProps {
  job: PublicJobProjection;
  resumes: ResumeVersion[];
  selectedResumeId: string;
  onSelectResumeId?: (id: string) => void;
}

export const JobFitPanel: React.FC<JobFitPanelProps> = ({
  job,
  resumes,
  selectedResumeId,
  onSelectResumeId,
}) => {
  const [includeAi, setIncludeAi] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<JobFitResponse | null>(null);

  const handleAnalyze = async () => {
    if (!selectedResumeId) {
      setError('Create or select a resume version in Career Studio first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<JobFitResponse>(`/api/jobs/${job.id}/fit-analysis`, {
        method: 'POST',
        body: JSON.stringify({
          resumeVersionId: selectedResumeId,
          includeAiExplanation: includeAi,
        }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze job fit.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass-panel rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900">
              Private Job Fit Intelligence
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-600 flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            Strictly private to you. Never disclosed to HR and never auto-rejects applications.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {resumes.length > 0 && (
            <select
              aria-label="Select resume for Job Fit Check"
              value={selectedResumeId}
              onChange={(e) => onSelectResumeId?.(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
            >
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={busy || resumes.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {busy ? 'Analyzing Fit...' : 'Run Fit Check'}
          </button>
        </div>
      </div>

      <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
        <input
          type="checkbox"
          checked={includeAi}
          onChange={(e) => setIncludeAi(e.target.checked)}
          className="rounded border-slate-300"
        />
        Include Gemini-assisted narrative &amp; project evidence summary (when API key active)
      </label>

      {error && (
        <p className="text-xs text-rose-700" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="space-y-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Resume Alignment Indicator ({result.resumeLabel})
              </p>
              <p className="text-[11px] text-slate-500">
                Transparent rubric diagnostic — not a commercial vendor ATS score.
              </p>
            </div>
            <span className="font-mono text-lg font-bold text-[#1e3a6e] tabular-nums">
              {result.atsReport.compatibilityScore}/100
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-lg border border-slate-200 bg-white/80 p-3">
              <p className="font-semibold text-emerald-700">
                Skills Matched ({result.atsReport.matchedKeywords.length})
              </p>
              <p className="mt-1 text-slate-700">
                {result.atsReport.matchedKeywords.join(' · ') || 'None matched directly'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white/80 p-3">
              <p className="font-semibold text-amber-700">
                Missing Required Skills ({result.atsReport.missingRequiredSkills.length})
              </p>
              <p className="mt-1 text-slate-700">
                {result.atsReport.missingRequiredSkills.join(' · ') || 'All mandatory skills covered'}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1.5 text-xs">
            <p className="font-semibold text-slate-900">Education &amp; Project Evidence</p>
            <p className="text-slate-600">{result.educationMatch}</p>
            {result.relevantProjects.length > 0 && (
              <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                {result.relevantProjects.map((proj, idx) => (
                  <li key={idx}>{proj}</li>
                ))}
              </ul>
            )}
          </div>

          {result.aiExplanation ? (
            <div className="rounded-lg border border-[#1e3a6e]/20 bg-slate-50 p-3.5 space-y-2 text-xs">
              <p className="font-semibold text-[#1e3a6e]">Gemini Explainable Summary</p>
              <p className="text-slate-700 leading-relaxed">{result.aiExplanation.summary}</p>
              {result.aiExplanation.actionableRecommendations.length > 0 && (
                <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                  {result.aiExplanation.actionableRecommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            result.aiUnavailableNote && (
              <p className="text-[11px] text-slate-500">
                Deterministic rubric completed ({result.aiUnavailableNote}).
              </p>
            )
          )}

          {result.atsReport.recommendations.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-900">Actionable Improvements</p>
              {result.atsReport.recommendations.map((rec, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-slate-900">
                    [{rec.priority}] {rec.title}:
                  </span>{' '}
                  <span className="text-slate-600">{rec.reason}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
