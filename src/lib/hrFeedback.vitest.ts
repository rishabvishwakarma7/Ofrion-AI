import { describe, it, expect } from 'vitest';
import {
  computeHrFeedbackAnalytics,
  computeOverallFeedbackScore,
  computeProcessExperienceScore,
  isValidRatingValue,
  sanitizeHrFeedbackForCandidate,
  sanitizeProcessFeedbackForHr,
  validateHrFeedbackInput,
  validateProcessFeedbackInput,
} from './hrFeedback';
import type { CandidateProcessFeedback, HrEvaluationFeedback } from '../types/offertrust';

describe('hrFeedback domain logic', () => {
  it('validates whole-number ratings 1..5 and computes averages', () => {
    expect(isValidRatingValue(1)).toBe(true);
    expect(isValidRatingValue(5)).toBe(true);
    expect(isValidRatingValue(0)).toBe(false);
    expect(isValidRatingValue(6)).toBe(false);
    expect(isValidRatingValue(3.5)).toBe(false);
    expect(isValidRatingValue('5')).toBe(false);

    expect(
      computeOverallFeedbackScore({
        technicalDepth: 5,
        problemSolving: 4,
        communicationClarity: 5,
        roleAlignment: 4,
      })
    ).toBe(4.5);

    expect(computeProcessExperienceScore(5, 4, 5)).toBe(4.7);
  });

  it('validates HR feedback payloads thoroughly', () => {
    const base = {
      applicationId: 'app-1',
      roundLabel: 'System Design',
      recommendation: 'Hire',
      ratings: {
        technicalDepth: 4,
        problemSolving: 5,
        communicationClarity: 4,
        roleAlignment: 4,
      },
      strengths: 'Clear architectural decomposition',
      candidateSummary: 'Solid backend & API judgment.',
    };

    expect(validateHrFeedbackInput(base)).toEqual({ ok: true });
    expect(validateHrFeedbackInput({ ...base, applicationId: '' }).ok).toBe(false);
    expect(validateHrFeedbackInput({ ...base, roundLabel: ' ' }).ok).toBe(false);
    expect(validateHrFeedbackInput({ ...base, recommendation: 'Maybe' }).ok).toBe(false);
    expect(
      validateHrFeedbackInput({
        ...base,
        ratings: { ...base.ratings, technicalDepth: 7 },
      }).ok
    ).toBe(false);
    expect(validateHrFeedbackInput({ ...base, strengths: '' }).ok).toBe(false);
    expect(validateHrFeedbackInput({ ...base, candidateSummary: '' }).ok).toBe(false);
  });

  it('validates candidate hiring-process feedback payloads', () => {
    expect(
      validateProcessFeedbackInput({
        clarityRating: 5,
        communicationRating: 4,
        fairnessRating: 5,
        comment: 'Clear communication throughout.',
      })
    ).toEqual({ ok: true });

    expect(
      validateProcessFeedbackInput({
        clarityRating: 0,
        communicationRating: 4,
        fairnessRating: 5,
        comment: 'Ok',
      }).ok
    ).toBe(false);

    expect(
      validateProcessFeedbackInput({
        clarityRating: 5,
        communicationRating: 4,
        fairnessRating: 5,
        comment: '   ',
      }).ok
    ).toBe(false);
  });

  it('hides unshared HR scorecards and strips internalCalibrationNotes when shared', () => {
    const review: HrEvaluationFeedback = {
      id: 'hrfb-1',
      applicationId: 'app-2',
      jobId: 'job-2',
      jobTitle: 'Staff Engineer',
      organizationId: 'org-razoredge',
      organizationName: 'RazorEdge Labs',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      reviewerId: 'user-vikram',
      reviewerName: 'Vikram Rao',
      roundLabel: 'Architecture Screen',
      recommendation: 'Hold',
      ratings: {
        technicalDepth: 4,
        problemSolving: 3,
        communicationClarity: 4,
        roleAlignment: 4,
      },
      overallScore: 3.8,
      strengths: 'Clean API thinking',
      growthAreas: 'Concurrency',
      candidateSummary: 'Strong frontend foundations.',
      internalCalibrationNotes: 'CONFIDENTIAL internal note',
      sharedWithCandidate: false,
      createdAt: '2026-11-28T10:00:00.000Z',
      updatedAt: '2026-11-28T10:00:00.000Z',
    };

    expect(sanitizeHrFeedbackForCandidate(review)).toBeNull();

    const shared = sanitizeHrFeedbackForCandidate({ ...review, sharedWithCandidate: true });
    expect(shared).not.toBeNull();
    expect(shared?.internalCalibrationNotes).toBeUndefined();
    expect(shared?.candidateSummary).toBe('Strong frontend foundations.');
  });

  it('masks anonymous candidate identity and computes empty & populated analytics', () => {
    const anon: CandidateProcessFeedback = {
      id: 'cpfb-1',
      applicationId: 'app-1',
      jobId: 'job-1',
      jobTitle: 'Frontend Engineer',
      organizationId: 'org-acme',
      organizationName: 'Acme FinTech',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      clarityRating: 5,
      communicationRating: 5,
      fairnessRating: 5,
      overallExperienceScore: 5,
      comment: 'Transparent rubric.',
      isAnonymous: true,
      createdAt: '2026-11-28T11:00:00.000Z',
    };

    const sanitizedAnon = sanitizeProcessFeedbackForHr(anon);
    expect(sanitizedAnon.candidateId).toBeUndefined();
    expect(sanitizedAnon.candidateName).toBe('Anonymous Candidate');

    const named = sanitizeProcessFeedbackForHr({ ...anon, isAnonymous: false });
    expect(named.candidateId).toBe('user-aarav');
    expect(named.candidateName).toBe('Aarav Mehta');

    const emptyAnalytics = computeHrFeedbackAnalytics([], []);
    expect(emptyAnalytics.averageOverallScore).toBe(0);
    expect(emptyAnalytics.positiveHireRatePct).toBe(0);
    expect(emptyAnalytics.averageProcessExperience).toBe(0);

    const populated = computeHrFeedbackAnalytics(
      [
        {
          id: 'f1',
          applicationId: 'a1',
          jobId: 'j1',
          jobTitle: 'FE',
          organizationId: 'o1',
          organizationName: 'Acme',
          candidateId: 'c1',
          candidateName: 'Aarav',
          reviewerId: 'h1',
          reviewerName: 'Priya',
          roundLabel: 'Final',
          recommendation: 'Strong Hire',
          ratings: { technicalDepth: 5, problemSolving: 5, communicationClarity: 5, roleAlignment: 5 },
          overallScore: 5,
          strengths: 'Strong',
          growthAreas: 'None',
          candidateSummary: 'Top tier',
          sharedWithCandidate: true,
          createdAt: '2026-11-28T10:00:00.000Z',
          updatedAt: '2026-11-28T10:00:00.000Z',
        },
        {
          id: 'f2',
          applicationId: 'a2',
          jobId: 'j1',
          jobTitle: 'FE',
          organizationId: 'o1',
          organizationName: 'Acme',
          candidateId: 'c2',
          candidateName: 'Riya',
          reviewerId: 'h1',
          reviewerName: 'Priya',
          roundLabel: 'Screen',
          recommendation: 'No Hire',
          ratings: { technicalDepth: 2, problemSolving: 2, communicationClarity: 3, roleAlignment: 2 },
          overallScore: 2.3,
          strengths: 'Communicative',
          growthAreas: 'Fundamentals',
          candidateSummary: 'Needs more depth',
          sharedWithCandidate: false,
          createdAt: '2026-11-28T11:00:00.000Z',
          updatedAt: '2026-11-28T11:00:00.000Z',
        },
      ],
      [sanitizedAnon]
    );
    expect(populated.totalScorecards).toBe(2);
    expect(populated.sharedCount).toBe(1);
    expect(populated.privateOnlyCount).toBe(1);
    expect(populated.positiveHireRatePct).toBe(50);
    expect(populated.averageProcessExperience).toBe(5);
  });
});
