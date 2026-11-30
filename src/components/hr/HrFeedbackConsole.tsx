import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  Lock,
  MessageSquareHeart,
  Plus,
  Search,
  Star,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import {
  computeHrFeedbackAnalytics,
  computeOverallFeedbackScore,
  FEEDBACK_RATING_LABELS,
  FEEDBACK_RECOMMENDATIONS,
} from '../../lib/hrFeedback';
import { formatUtcInTimeZone } from '../../lib/jobManager';
import type {
  ApplicationEvent,
  CandidateProcessFeedback,
  FeedbackRecommendation,
  HrEvaluationFeedback,
  HrFeedbackRatings,
  JobApplication,
} from '../../types/offertrust';
import { ErrorState } from '../jobs/JobManagerPrimitives';

interface HrFeedbackConsoleProps {
  applications: JobApplication[];
  hrFeedbacks: HrEvaluationFeedback[];
  candidateProcessFeedbacks: CandidateProcessFeedback[];
  onFeedbackCreated: (
    feedback: HrEvaluationFeedback,
    event?: ApplicationEvent | null
  ) => void;
  onFeedbackUpdated: (
    feedback: HrEvaluationFeedback,
    event?: ApplicationEvent | null
  ) => void;
}

const DEFAULT_RATINGS: HrFeedbackRatings = {
  technicalDepth: 4,
  problemSolving: 4,
  communicationClarity: 4,
  roleAlignment: 4,
};

const RECOMMENDATION_STYLES: Record<FeedbackRecommendation, string> = {
  'Strong Hire': 'border-emerald-200 bg-emerald-50/80 text-emerald-800',
  Hire: 'border-sky-200 bg-sky-50/80 text-sky-800',
  Hold: 'border-amber-200 bg-amber-50/80 text-amber-800',
  'No Hire': 'border-rose-200 bg-rose-50/80 text-rose-800',
};

export const HrFeedbackConsole: React.FC<HrFeedbackConsoleProps> = ({
  applications,
  hrFeedbacks,
  candidateProcessFeedbacks,
  onFeedbackCreated,
  onFeedbackUpdated,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'scorecards' | 'experience'>(
    'scorecards'
  );
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [recFilter, setRecFilter] = useState<string>('ALL');

  // Form state
  const [applicationId, setApplicationId] = useState(applications[0]?.id || '');
  const [roundLabel, setRoundLabel] = useState('Technical Architecture Panel');
  const [recommendation, setRecommendation] =
    useState<FeedbackRecommendation>('Hire');
  const [ratings, setRatings] = useState<HrFeedbackRatings>(DEFAULT_RATINGS);
  const [strengths, setStrengths] = useState('');
  const [growthAreas, setGrowthAreas] = useState('');
  const [candidateSummary, setCandidateSummary] = useState('');
  const [internalCalibrationNotes, setInternalCalibrationNotes] = useState('');
  const [sharedWithCandidate, setSharedWithCandidate] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const analytics = useMemo(
    () => computeHrFeedbackAnalytics(hrFeedbacks, candidateProcessFeedbacks),
    [hrFeedbacks, candidateProcessFeedbacks]
  );

  const liveScore = computeOverallFeedbackScore(ratings);

  const filteredScorecards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return hrFeedbacks.filter((fb) => {
      if (recFilter !== 'ALL' && fb.recommendation !== recFilter) return false;
      if (!q) return true;
      return (
        fb.candidateName.toLowerCase().includes(q) ||
        fb.jobTitle.toLowerCase().includes(q) ||
        fb.roundLabel.toLowerCase().includes(q) ||
        fb.reviewerName.toLowerCase().includes(q)
      );
    });
  }, [hrFeedbacks, recFilter, searchQuery]);

  const filteredExperience = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return candidateProcessFeedbacks;
    return candidateProcessFeedbacks.filter(
      (item) =>
        item.jobTitle.toLowerCase().includes(q) ||
        item.candidateName.toLowerCase().includes(q) ||
        item.comment.toLowerCase().includes(q)
    );
  }, [candidateProcessFeedbacks, searchQuery]);

  const handleSetRating = (key: keyof HrFeedbackRatings, score: number) => {
    setRatings((prev) => ({ ...prev, [key]: score }));
  };

  const handleSubmitScorecard = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAppId = applicationId || applications[0]?.id;
    if (!targetAppId) {
      setError('Select an application before submitting a scorecard.');
      return;
    }
    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await apiRequest<{
        feedback: HrEvaluationFeedback;
        event?: ApplicationEvent | null;
      }>('/api/hr/feedback', {
        method: 'POST',
        body: JSON.stringify({
          applicationId: targetAppId,
          roundLabel,
          recommendation,
          ratings,
          strengths,
          growthAreas,
          candidateSummary,
          internalCalibrationNotes,
          sharedWithCandidate,
        }),
      });
      onFeedbackCreated(res.feedback, res.event);
      setShowCreateForm(false);
      setStrengths('');
      setGrowthAreas('');
      setCandidateSummary('');
      setInternalCalibrationNotes('');
      setRatings(DEFAULT_RATINGS);
      setStatusMessage(
        `Saved ${res.feedback.roundLabel} scorecard (${res.feedback.overallScore}/5) for ${res.feedback.candidateName}.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save HR feedback scorecard.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleShare = async (fb: HrEvaluationFeedback) => {
    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await apiRequest<{
        feedback: HrEvaluationFeedback;
        event?: ApplicationEvent | null;
      }>(`/api/hr/feedback/${fb.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ sharedWithCandidate: !fb.sharedWithCandidate }),
      });
      onFeedbackUpdated(res.feedback, res.event);
      setStatusMessage(
        res.feedback.sharedWithCandidate
          ? `Shared constructive summary for "${fb.roundLabel}" with ${fb.candidateName}.`
          : `Set "${fb.roundLabel}" to HR-Private only.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to update feedback visibility.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            HR Feedback &amp; Evaluation Reviews
          </h1>
          <p className="text-xs text-slate-600">
            Record calibrated rubric scorecards, keep internal calibration notes HR-private,
            share constructive feedback with candidates, and monitor hiring experience reviews.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          disabled={applications.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {showCreateForm ? 'Close Scorecard Form' : 'New HR Scorecard'}
        </button>
      </div>

      {error && <ErrorState message={error} />}
      {statusMessage && (
        <div
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs text-emerald-900"
          role="status"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* 4 Minimal KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Scorecards</span>
            <ClipboardCheck className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {analytics.totalScorecards}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {analytics.positiveHireRatePct}% Hire / Strong Hire ratio
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Avg Rubric Score</span>
            <Star className="h-4 w-4 text-amber-500" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {analytics.totalScorecards > 0
              ? `${analytics.averageOverallScore.toFixed(1)} / 5.0`
              : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            4-dimension weighted evaluation
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Shared with Candidates</span>
            <Eye className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {analytics.sharedCount} / {analytics.totalScorecards}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {analytics.privateOnlyCount} HR-private draft(s)
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Candidate Experience</span>
            <MessageSquareHeart className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {analytics.processReviewsCount > 0
              ? `${analytics.averageProcessExperience.toFixed(1)} / 5.0`
              : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            Across {analytics.processReviewsCount} candidate review(s)
          </p>
        </div>
      </div>

      {/* Create Scorecard Form */}
      {showCreateForm && (
        <form
          onSubmit={handleSubmitScorecard}
          className="glass-panel rounded-2xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Submit Structured Candidate Feedback
              </h2>
              <p className="text-[11px] text-slate-500">
                Internal calibration notes remain strictly invisible to candidates even when
                constructive feedback is shared.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#1e3a6e] tabular-nums">
              Computed Score: {liveScore.toFixed(1)} / 5.0
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="fb-app-select"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Candidate Application *
              </label>
              <select
                id="fb-app-select"
                value={applicationId || applications[0]?.id || ''}
                onChange={(e) => setApplicationId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white/90 px-3 py-2 text-xs"
              >
                {applications.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.candidateName} · {app.jobTitle}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="fb-round-label"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Interview / Review Round *
              </label>
              <input
                id="fb-round-label"
                type="text"
                required
                value={roundLabel}
                onChange={(e) => setRoundLabel(e.target.value)}
                placeholder="e.g., Technical Architecture Panel"
                className="w-full rounded-lg border border-slate-300 bg-white/90 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="fb-recommendation"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Hiring Recommendation *
              </label>
              <select
                id="fb-recommendation"
                value={recommendation}
                onChange={(e) =>
                  setRecommendation(e.target.value as FeedbackRecommendation)
                }
                className="w-full rounded-lg border border-slate-300 bg-white/90 px-3 py-2 text-xs"
              >
                {FEEDBACK_RECOMMENDATIONS.map((rec) => (
                  <option key={rec} value={rec}>
                    {rec}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4-Axis Rubric Selector */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FEEDBACK_RATING_LABELS.map((item) => {
              const current = ratings[item.key];
              return (
                <div
                  key={item.key}
                  className="glass-subtle rounded-xl p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">{item.label}</p>
                    <p className="text-[11px] text-slate-500 truncate">{item.hint}</p>
                  </div>
                  <div
                    className="flex items-center gap-1 shrink-0"
                    role="group"
                    aria-label={`${item.label} rating`}
                  >
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => handleSetRating(item.key, num)}
                        aria-pressed={current === num}
                        className={`h-7 w-7 rounded-md text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                          current === num
                            ? 'bg-[#1e3a6e] text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="fb-strengths"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Observed Strengths *
              </label>
              <textarea
                id="fb-strengths"
                required
                rows={2}
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Specific technical highlights, problem decomposition, or ownership..."
                className="w-full rounded-lg border border-slate-300 bg-white/90 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="fb-growth"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Actionable Growth Areas
              </label>
              <textarea
                id="fb-growth"
                rows={2}
                value={growthAreas}
                onChange={(e) => setGrowthAreas(e.target.value)}
                placeholder="Constructive areas to strengthen or verify in next stage..."
                className="w-full rounded-lg border border-slate-300 bg-white/90 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="fb-candidate-summary"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Candidate-Visible Constructive Summary *
              </label>
              <textarea
                id="fb-candidate-summary"
                required
                rows={2}
                value={candidateSummary}
                onChange={(e) => setCandidateSummary(e.target.value)}
                placeholder="Clear, respectful feedback shown to the candidate when shared..."
                className="w-full rounded-lg border border-slate-300 bg-white/90 px-3 py-2 text-xs"
              />
            </div>

            <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3 space-y-1.5">
              <label
                htmlFor="fb-internal-notes"
                className="flex items-center gap-1.5 text-xs font-semibold text-amber-900"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                HR-Private Internal Calibration Notes
              </label>
              <textarea
                id="fb-internal-notes"
                rows={2}
                value={internalCalibrationNotes}
                onChange={(e) => setInternalCalibrationNotes(e.target.value)}
                placeholder="Compensation band alignment or panel calibration notes (never exposed to candidate)..."
                className="w-full rounded-lg border border-amber-200 bg-white/95 px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sharedWithCandidate}
                onChange={(e) => setSharedWithCandidate(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Share constructive summary &amp; rubric ratings with candidate now</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Saving...' : 'Save Structured Feedback'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Navigation Tabs + Search / Filter */}
      <section className="glass-panel rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 rounded-xl bg-slate-100/80 p-1">
            <button
              type="button"
              onClick={() => setActiveSubTab('scorecards')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                activeSubTab === 'scorecards'
                  ? 'bg-white text-[#1e3a6e] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Scorecards Given ({hrFeedbacks.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('experience')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                activeSubTab === 'experience'
                  ? 'bg-white text-[#1e3a6e] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Candidate Experience ({candidateProcessFeedbacks.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search feedback"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search candidate, role, round..."
                className="rounded-lg border border-slate-200 bg-white/90 pl-8 pr-3 py-1.5 text-xs w-56"
              />
            </div>

            {activeSubTab === 'scorecards' && (
              <select
                aria-label="Filter by recommendation"
                value={recFilter}
                onChange={(e) => setRecFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="ALL">All Recommendations</option>
                {FEEDBACK_RECOMMENDATIONS.map((rec) => (
                  <option key={rec} value={rec}>
                    {rec}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Tab 1: HR Scorecards */}
        {activeSubTab === 'scorecards' && (
          <div className="space-y-3">
            {filteredScorecards.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                No structured HR scorecards match your filter yet.
              </div>
            ) : (
              filteredScorecards.map((fb) => (
                <article
                  key={fb.id}
                  className="glass-subtle rounded-xl p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/60 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          {fb.candidateName}
                        </h3>
                        <span className="text-xs text-slate-500" aria-hidden="true">·</span>
                        <span className="text-xs font-medium text-slate-700">
                          {fb.jobTitle}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Round: <strong className="text-slate-700">{fb.roundLabel}</strong> ·
                        Reviewer: {fb.reviewerName} ·{' '}
                        <span className="tabular-nums">
                          {formatUtcInTimeZone(fb.updatedAt, 'Asia/Kolkata').dateLabel}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          RECOMMENDATION_STYLES[fb.recommendation]
                        }`}
                      >
                        {fb.recommendation}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                        {fb.overallScore.toFixed(1)} / 5.0
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggleShare(fb)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          fb.sharedWithCandidate
                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/70'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {fb.sharedWithCandidate ? (
                          <>
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            Shared with Candidate
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" aria-hidden="true" />
                            HR-Private (Share)
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* 4 Rubric Bars */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    {FEEDBACK_RATING_LABELS.map((dim) => {
                      const val = fb.ratings[dim.key];
                      return (
                        <div
                          key={dim.key}
                          className="rounded-lg border border-slate-200/70 bg-white/75 px-3 py-2"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-600">
                            <span>{dim.label}</span>
                            <strong className="text-slate-900 tabular-nums">{val}/5</strong>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#1e3a6e]"
                              style={{ width: `${(val / 5) * 100}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                    <div className="rounded-lg border border-slate-200/70 bg-white/75 p-3">
                      <p className="text-[11px] font-semibold text-emerald-800">
                        Observed Strengths
                      </p>
                      <p className="mt-1 text-slate-700 leading-relaxed">{fb.strengths}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200/70 bg-white/75 p-3">
                      <p className="text-[11px] font-semibold text-slate-700">
                        Actionable Growth Areas
                      </p>
                      <p className="mt-1 text-slate-700 leading-relaxed">{fb.growthAreas}</p>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200/80 bg-white/80 p-3 text-xs">
                    <p className="text-[11px] font-semibold text-[#1e3a6e]">
                      Candidate-Visible Constructive Summary
                    </p>
                    <p className="mt-1 text-slate-700 leading-relaxed">
                      {fb.candidateSummary}
                    </p>
                  </div>

                  {fb.internalCalibrationNotes && (
                    <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 p-3 text-xs">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        HR-Private Calibration Note (Never visible to candidate)
                      </p>
                      <p className="mt-1 text-amber-950/85 leading-relaxed">
                        {fb.internalCalibrationNotes}
                      </p>
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        )}

        {/* Tab 2: Candidate Experience Feedback */}
        {activeSubTab === 'experience' && (
          <div className="space-y-3">
            {filteredExperience.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                No candidate hiring-process reviews recorded yet.
              </div>
            ) : (
              filteredExperience.map((item) => (
                <article
                  key={item.id}
                  className="glass-subtle rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {item.candidateName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Role: <strong className="text-slate-700">{item.jobTitle}</strong> ·{' '}
                        <span className="tabular-nums">
                          {formatUtcInTimeZone(item.createdAt, 'Asia/Kolkata').dateLabel}
                        </span>
                        {item.isAnonymous && ' · Identity Protected'}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#1e3a6e] tabular-nums">
                      {item.overallExperienceScore.toFixed(1)} / 5.0 Overall
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-lg border border-slate-200/70 bg-white/80 px-3 py-2 flex items-center justify-between">
                      <span className="text-slate-600">Role Clarity</span>
                      <strong className="text-slate-900 tabular-nums">
                        {item.clarityRating}/5
                      </strong>
                    </div>
                    <div className="rounded-lg border border-slate-200/70 bg-white/80 px-3 py-2 flex items-center justify-between">
                      <span className="text-slate-600">Communication</span>
                      <strong className="text-slate-900 tabular-nums">
                        {item.communicationRating}/5
                      </strong>
                    </div>
                    <div className="rounded-lg border border-slate-200/70 bg-white/80 px-3 py-2 flex items-center justify-between">
                      <span className="text-slate-600">Process Fairness</span>
                      <strong className="text-slate-900 tabular-nums">
                        {item.fairnessRating}/5
                      </strong>
                    </div>
                  </div>

                  <p className="rounded-lg border border-slate-200/70 bg-white/80 p-3 text-xs text-slate-700 leading-relaxed">
                    {item.comment}
                  </p>
                </article>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
};
