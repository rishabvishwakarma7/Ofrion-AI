import type {
  CandidateProcessFeedback,
  FeedbackRecommendation,
  HrEvaluationFeedback,
  HrFeedbackRatings,
} from '../types/offertrust';

export const FEEDBACK_RECOMMENDATIONS: FeedbackRecommendation[] = [
  'Strong Hire',
  'Hire',
  'Hold',
  'No Hire',
];

export const FEEDBACK_RATING_LABELS: {
  key: keyof HrFeedbackRatings;
  label: string;
  hint: string;
}[] = [
  {
    key: 'technicalDepth',
    label: 'Technical Depth',
    hint: 'Core architecture, domain craft, and implementation accuracy',
  },
  {
    key: 'problemSolving',
    label: 'Problem Solving',
    hint: 'Trade-off analysis, debugging rigor, and edge-case reasoning',
  },
  {
    key: 'communicationClarity',
    label: 'Communication',
    hint: 'Clarity of thought, collaboration, and concise articulation',
  },
  {
    key: 'roleAlignment',
    label: 'Role Alignment',
    hint: 'Ownership readiness and fit against role expectations',
  },
];

export function isValidRatingValue(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 1 && val <= 5;
}

export function computeOverallFeedbackScore(ratings: HrFeedbackRatings): number {
  const sum =
    ratings.technicalDepth +
    ratings.problemSolving +
    ratings.communicationClarity +
    ratings.roleAlignment;
  return Math.round((sum / 4) * 10) / 10;
}

export function computeProcessExperienceScore(
  clarityRating: number,
  communicationRating: number,
  fairnessRating: number
): number {
  return Math.round(((clarityRating + communicationRating + fairnessRating) / 3) * 10) / 10;
}

export function validateHrFeedbackInput(input: {
  applicationId?: unknown;
  roundLabel?: unknown;
  recommendation?: unknown;
  ratings?: Partial<HrFeedbackRatings>;
  strengths?: unknown;
  growthAreas?: unknown;
  candidateSummary?: unknown;
}): { ok: true } | { ok: false; error: string } {
  if (typeof input.applicationId !== 'string' || !input.applicationId.trim()) {
    return { ok: false, error: 'Target candidate application is required.' };
  }
  if (typeof input.roundLabel !== 'string' || !input.roundLabel.trim()) {
    return { ok: false, error: 'Evaluation round label is required.' };
  }
  if (
    typeof input.recommendation !== 'string' ||
    !FEEDBACK_RECOMMENDATIONS.includes(input.recommendation as FeedbackRecommendation)
  ) {
    return {
      ok: false,
      error: 'Recommendation must be Strong Hire, Hire, Hold, or No Hire.',
    };
  }
  const r = input.ratings;
  if (
    !r ||
    !isValidRatingValue(r.technicalDepth) ||
    !isValidRatingValue(r.problemSolving) ||
    !isValidRatingValue(r.communicationClarity) ||
    !isValidRatingValue(r.roleAlignment)
  ) {
    return {
      ok: false,
      error: 'All four rubric ratings must be whole numbers between 1 and 5.',
    };
  }
  if (typeof input.strengths !== 'string' || !input.strengths.trim()) {
    return { ok: false, error: 'Observed strengths summary is required.' };
  }
  if (typeof input.candidateSummary !== 'string' || !input.candidateSummary.trim()) {
    return {
      ok: false,
      error: 'Constructive candidate summary is required for structured feedback.',
    };
  }
  return { ok: true };
}

export function validateProcessFeedbackInput(input: {
  clarityRating?: unknown;
  communicationRating?: unknown;
  fairnessRating?: unknown;
  comment?: unknown;
}): { ok: true } | { ok: false; error: string } {
  if (
    !isValidRatingValue(input.clarityRating) ||
    !isValidRatingValue(input.communicationRating) ||
    !isValidRatingValue(input.fairnessRating)
  ) {
    return {
      ok: false,
      error: 'Clarity, communication, and fairness ratings must be whole numbers from 1 to 5.',
    };
  }
  if (typeof input.comment !== 'string' || !input.comment.trim()) {
    return {
      ok: false,
      error: 'Please share a brief comment about your hiring process experience.',
    };
  }
  return { ok: true };
}

/**
 * Strictly strips HR-private calibration notes and prevents exposing unshared reviews
 * to candidates.
 */
export function sanitizeHrFeedbackForCandidate(
  feedback: HrEvaluationFeedback
): HrEvaluationFeedback | null {
  if (!feedback.sharedWithCandidate) {
    return null;
  }
  const { internalCalibrationNotes: _omitted, ...safeFields } = feedback;
  return safeFields;
}

/**
 * Masks candidate identity when a hiring-process review is marked anonymous.
 */
export function sanitizeProcessFeedbackForHr(
  feedback: CandidateProcessFeedback
): CandidateProcessFeedback {
  if (!feedback.isAnonymous) {
    return { ...feedback };
  }
  return {
    ...feedback,
    candidateId: undefined,
    candidateName: 'Anonymous Candidate',
  };
}

export interface HrFeedbackAnalytics {
  totalScorecards: number;
  sharedCount: number;
  privateOnlyCount: number;
  averageOverallScore: number;
  recommendationCounts: Record<FeedbackRecommendation, number>;
  processReviewsCount: number;
  averageProcessExperience: number;
  positiveHireRatePct: number;
}

export function computeHrFeedbackAnalytics(
  hrFeedbacks: HrEvaluationFeedback[],
  processFeedbacks: CandidateProcessFeedback[]
): HrFeedbackAnalytics {
  const recommendationCounts: Record<FeedbackRecommendation, number> = {
    'Strong Hire': 0,
    Hire: 0,
    Hold: 0,
    'No Hire': 0,
  };

  let scoreSum = 0;
  let sharedCount = 0;

  for (const fb of hrFeedbacks) {
    recommendationCounts[fb.recommendation] =
      (recommendationCounts[fb.recommendation] || 0) + 1;
    scoreSum += fb.overallScore;
    if (fb.sharedWithCandidate) sharedCount += 1;
  }

  const totalScorecards = hrFeedbacks.length;
  const averageOverallScore =
    totalScorecards > 0 ? Math.round((scoreSum / totalScorecards) * 10) / 10 : 0;

  const positiveHires =
    recommendationCounts['Strong Hire'] + recommendationCounts['Hire'];
  const positiveHireRatePct =
    totalScorecards > 0 ? Math.round((positiveHires / totalScorecards) * 100) : 0;

  const processReviewsCount = processFeedbacks.length;
  const processSum = processFeedbacks.reduce(
    (sum, item) => sum + item.overallExperienceScore,
    0
  );
  const averageProcessExperience =
    processReviewsCount > 0
      ? Math.round((processSum / processReviewsCount) * 10) / 10
      : 0;

  return {
    totalScorecards,
    sharedCount,
    privateOnlyCount: totalScorecards - sharedCount,
    averageOverallScore,
    recommendationCounts,
    processReviewsCount,
    averageProcessExperience,
    positiveHireRatePct,
  };
}
