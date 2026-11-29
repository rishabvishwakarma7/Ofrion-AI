import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHrFeedbackAnalytics,
  computeOverallFeedbackScore,
  computeProcessExperienceScore,
  sanitizeHrFeedbackForCandidate,
  sanitizeProcessFeedbackForHr,
  validateHrFeedbackInput,
  validateProcessFeedbackInput,
} from './hrFeedback';
import type {
  CandidateProcessFeedback,
  HrEvaluationFeedback,
} from '../types/offertrust';

describe('HR Feedback System Pure Domain Logic', () => {
  it('computes 1-decimal overall scorecard and candidate experience averages', () => {
    const score = computeOverallFeedbackScore({
      technicalDepth: 5,
      problemSolving: 4,
      communicationClarity: 5,
      roleAlignment: 4,
    });
    assert.equal(score, 4.5);

    const exp = computeProcessExperienceScore(5, 4, 5);
    assert.equal(exp, 4.7);
  });

  it('validates HR feedback input ratings bounds and required copy', () => {
    const invalidRating = validateHrFeedbackInput({
      applicationId: 'app-1',
      roundLabel: 'System Design Round',
      recommendation: 'Strong Hire',
      ratings: {
        technicalDepth: 6,
        problemSolving: 4,
        communicationClarity: 4,
        roleAlignment: 5,
      },
      strengths: 'Clear architecture',
      candidateSummary: 'Great work',
    });
    assert.equal(invalidRating.ok, false);

    const invalidRec = validateHrFeedbackInput({
      applicationId: 'app-1',
      roundLabel: 'Panel 1',
      recommendation: 'Maybe',
      ratings: {
        technicalDepth: 4,
        problemSolving: 4,
        communicationClarity: 4,
        roleAlignment: 4,
      },
      strengths: 'Solid',
      candidateSummary: 'Good progress',
    });
    assert.equal(invalidRec.ok, false);

    const valid = validateHrFeedbackInput({
      applicationId: 'app-1',
      roundLabel: 'Final Panel',
      recommendation: 'Hire',
      ratings: {
        technicalDepth: 4,
        problemSolving: 5,
        communicationClarity: 4,
        roleAlignment: 4,
      },
      strengths: 'Strong component patterns',
      growthAreas: 'Deepen SQL indexing notes',
      candidateSummary: 'Well-structured frontend engineering performance.',
    });
    assert.equal(valid.ok, true);
  });

  it('validates candidate hiring-process feedback ratings and comment', () => {
    const bad = validateProcessFeedbackInput({
      clarityRating: 0,
      communicationRating: 4,
      fairnessRating: 5,
      comment: 'Fast turnaround',
    });
    assert.equal(bad.ok, false);

    const good = validateProcessFeedbackInput({
      clarityRating: 5,
      communicationRating: 5,
      fairnessRating: 4,
      comment: 'Transparent rubric and respectful panel.',
    });
    assert.equal(good.ok, true);
  });

  it('strictly hides unshared reviews and strips internalCalibrationNotes for candidates', () => {
    const privateReview: HrEvaluationFeedback = {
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
      growthAreas: 'Distributed locking depth',
      candidateSummary: 'Strong frontend foundations; probing backend concurrency next round.',
      internalCalibrationNotes: 'CONFIDENTIAL: Wait for second panel sign-off before L5 band.',
      sharedWithCandidate: false,
      createdAt: '2026-11-28T10:00:00.000Z',
      updatedAt: '2026-11-28T10:00:00.000Z',
    };

    assert.equal(sanitizeHrFeedbackForCandidate(privateReview), null);

    const sharedReview: HrEvaluationFeedback = {
      ...privateReview,
      sharedWithCandidate: true,
    };
    const candidateView = sanitizeHrFeedbackForCandidate(sharedReview);
    assert.ok(candidateView);
    assert.equal(candidateView.internalCalibrationNotes, undefined);
    assert.equal(
      candidateView.candidateSummary,
      'Strong frontend foundations; probing backend concurrency next round.'
    );
  });

  it('masks candidate identity when hiring-process feedback is anonymous', () => {
    const anon: CandidateProcessFeedback = {
      id: 'cpfb-1',
      applicationId: 'app-1',
      jobId: 'job-1',
      jobTitle: 'Senior Frontend Engineer',
      organizationId: 'org-acme',
      organizationName: 'Acme FinTech',
      candidateId: 'user-aarav',
      candidateName: 'Aarav Mehta',
      clarityRating: 5,
      communicationRating: 5,
      fairnessRating: 5,
      overallExperienceScore: 5,
      comment: 'Clear timeline and zero ghosting.',
      isAnonymous: true,
      createdAt: '2026-11-28T11:00:00.000Z',
    };

    const hrView = sanitizeProcessFeedbackForHr(anon);
    assert.equal(hrView.candidateId, undefined);
    assert.equal(hrView.candidateName, 'Anonymous Candidate');

    const namedHrView = sanitizeProcessFeedbackForHr({ ...anon, isAnonymous: false });
    assert.equal(namedHrView.candidateId, 'user-aarav');
    assert.equal(namedHrView.candidateName, 'Aarav Mehta');
  });

  it('computes HR feedback analytics accurately', () => {
    const feedbacks: HrEvaluationFeedback[] = [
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
        strengths: 'All around strong',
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
        recommendation: 'Hold',
        ratings: { technicalDepth: 3, problemSolving: 3, communicationClarity: 4, roleAlignment: 3 },
        overallScore: 3.3,
        strengths: 'Clear communicator',
        growthAreas: 'State management',
        candidateSummary: 'Good communication',
        sharedWithCandidate: false,
        createdAt: '2026-11-28T11:00:00.000Z',
        updatedAt: '2026-11-28T11:00:00.000Z',
      },
    ];

    const process: CandidateProcessFeedback[] = [
      {
        id: 'p1',
        applicationId: 'a1',
        jobId: 'j1',
        jobTitle: 'FE',
        organizationId: 'o1',
        organizationName: 'Acme',
        candidateName: 'Anonymous Candidate',
        clarityRating: 5,
        communicationRating: 4,
        fairnessRating: 5,
        overallExperienceScore: 4.7,
        comment: 'Smooth process',
        isAnonymous: true,
        createdAt: '2026-11-28T12:00:00.000Z',
      },
    ];

    const analytics = computeHrFeedbackAnalytics(feedbacks, process);
    assert.equal(analytics.totalScorecards, 2);
    assert.equal(analytics.sharedCount, 1);
    assert.equal(analytics.privateOnlyCount, 1);
    assert.equal(analytics.averageOverallScore, 4.2);
    assert.equal(analytics.positiveHireRatePct, 50);
    assert.equal(analytics.recommendationCounts['Strong Hire'], 1);
    assert.equal(analytics.recommendationCounts.Hold, 1);
    assert.equal(analytics.processReviewsCount, 1);
    assert.equal(analytics.averageProcessExperience, 4.7);
  });
});
