import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import type { InterviewEvaluationTurn, InterviewSession } from '../../types/offertrust';

interface InterviewCoachProps {
  sessions: InterviewSession[];
  initialJobTitle?: string;
  onSessionUpdated: (session: InterviewSession) => void;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: () => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

type SpeechWindow = Window & {
  SpeechRecognition?: BrowserSpeechRecognitionConstructor;
  webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
};

export const InterviewCoach: React.FC<InterviewCoachProps> = ({
  sessions,
  initialJobTitle,
  onSessionUpdated,
}) => {
  const [jobTitle, setJobTitle] = useState(initialJobTitle || 'Senior Frontend Engineer');
  const [interviewType, setInterviewType] = useState<
    'Technical' | 'HR' | 'Behavioral' | 'Resume-Based'
  >('Technical');
  const [difficulty, setDifficulty] = useState<'Entry' | 'Mid' | 'Senior'>('Mid');
  const [consentChecked, setConsentChecked] = useState(true);

  useEffect(() => {
    if (initialJobTitle?.trim()) {
      setJobTitle(initialJobTitle.trim());
    }
  }, [initialJobTitle]);

  const [activeSession, setActiveSession] = useState<InterviewSession | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<{
    question: string;
    rubricFocus: string;
  } | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    };
  }, []);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{
        session: InterviewSession;
        nextQuestion: { question: string; rubricFocus: string };
      }>('/api/interviews/start', {
        method: 'POST',
        body: JSON.stringify({
          jobTitle,
          interviewType,
          difficulty,
          mode: 'candidate_practice',
          recordingConsentGiven: consentChecked,
        }),
      });
      setActiveSession(res.session);
      setCurrentQuestion(res.nextQuestion);
      onSessionUpdated(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start interview.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAnswer = async (finishSession: boolean) => {
    if (!activeSession || !currentQuestion || !answerText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{
        session: InterviewSession;
        evaluation: InterviewEvaluationTurn;
        nextQuestion: { question: string; rubricFocus: string } | null;
      }>(`/api/interviews/${activeSession.id}/answer`, {
        method: 'POST',
        body: JSON.stringify({
          question: currentQuestion.question,
          answer: answerText.trim(),
          finishSession,
        }),
      });
      setActiveSession(res.session);
      onSessionUpdated(res.session);
      setAnswerText('');
      setCurrentQuestion(res.nextQuestion);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to evaluate answer.');
    } finally {
      setBusy(false);
    }
  };

  const toggleVoiceDictation = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const speechWin = window as SpeechWindow;
    const SpeechRec = speechWin.SpeechRecognition || speechWin.webkitSpeechRecognition;

    if (!SpeechRec) {
      setError('Voice dictation is not supported in this browser; please type your answer.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.continuous = true;
    rec.onresult = (ev) => {
      const chunks: string[] = [];
      for (let i = 0; i < ev.results.length; i += 1) {
        chunks.push(ev.results[i][0].transcript);
      }
      setAnswerText((prev) => `${prev} ${chunks.join(' ')}`.trim());
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Configuration / History */}
        <div className="lg:col-span-4 space-y-5">
          <form
            onSubmit={handleStart}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <h1 className="text-base font-bold text-slate-900">AI Interview Coach</h1>
            <p className="text-xs text-slate-600">
              Practice job-relevant questions with rubric feedback on technical correctness,
              structure, and clarity.
            </p>

            <div>
              <label htmlFor="int-role" className="block text-xs font-medium text-slate-700">
                Target Role
              </label>
              <input
                id="int-role"
                type="text"
                required
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="int-type" className="block text-xs font-medium text-slate-700">
                  Type
                </label>
                <select
                  id="int-type"
                  value={interviewType}
                  onChange={(e) =>
                    setInterviewType(
                      e.target.value as 'Technical' | 'HR' | 'Behavioral' | 'Resume-Based'
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs"
                >
                  <option value="Technical">Technical</option>
                  <option value="Behavioral">Behavioral</option>
                  <option value="HR">HR Round</option>
                  <option value="Resume-Based">Resume Deep-Dive</option>
                </select>
              </div>
              <div>
                <label htmlFor="int-diff" className="block text-xs font-medium text-slate-700">
                  Difficulty
                </label>
                <select
                  id="int-diff"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as 'Entry' | 'Mid' | 'Senior')}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs"
                >
                  <option value="Entry">Entry</option>
                  <option value="Mid">Mid</option>
                  <option value="Senior">Senior</option>
                </select>
              </div>
            </div>

            <label className="flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                I acknowledge AI assistance is used for practice evaluation. Scoring uses content
                rubrics only—never facial emotion, appearance, or accent.
              </span>
            </label>

            {error && (
              <p className="text-xs text-red-700" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy || !consentChecked}
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Preparing Question...' : 'Start Practice Session'}
            </button>
          </form>

          {/* Past Sessions */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Completed & Active Sessions
            </h2>
            <div className="space-y-2">
              {sessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setActiveSession(s);
                    setCurrentQuestion(null);
                  }}
                  className={`w-full text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                    activeSession?.id === s.id
                      ? 'border-blue-700 bg-blue-50/40'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-900 truncate">{s.jobTitle}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {s.interviewType} · {s.difficulty} · {s.turns.length} answered
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Active Practice & Rubric Breakdown */}
        <div className="lg:col-span-8 space-y-5">
          {activeSession && currentQuestion && activeSession.status === 'active' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  {activeSession.jobTitle} · {activeSession.interviewType} ({activeSession.difficulty})
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Content-Only Rubric
                </span>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-4">
                <p className="text-sm font-semibold text-slate-900">{currentQuestion.question}</p>
                <p className="mt-1.5 text-xs text-slate-600">
                  <strong>Rubric focus:</strong> {currentQuestion.rubricFocus}
                </p>
              </div>

              <div>
                <label htmlFor="interview-answer" className="block text-xs font-medium text-slate-700">
                  Your Response (Text or Voice Dictation)
                </label>
                <textarea
                  id="interview-answer"
                  rows={4}
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  placeholder="Structure your answer clearly with context, architecture decisions, and concrete trade-offs..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={toggleVoiceDictation}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium cursor-pointer ${
                    listening
                      ? 'border-red-300 bg-red-50 text-red-700'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {listening ? (
                    <>
                      <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Stop Dictation
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      Voice Input
                    </>
                  )}
                </button>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSubmitAnswer(false)}
                    disabled={busy || !answerText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {busy ? 'Evaluating...' : 'Submit & Next Question'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSubmitAnswer(true)}
                    disabled={busy || !answerText.trim()}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                  >
                    Submit & Finish
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Transcript & Rubric Evaluations */}
          {activeSession ? (
            <div className="space-y-4">
              {activeSession.turns.map((turn, idx) => (
                <div key={turn.questionId} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        Question {idx + 1} · {turn.category}
                      </p>
                      <h3 className="mt-0.5 text-sm font-bold text-slate-900">{turn.question}</h3>
                    </div>
                    <span className="font-mono text-sm font-bold text-blue-700 tabular-nums shrink-0">
                      {turn.overallTurnScore}/100
                    </span>
                  </div>

                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                    <strong>Your Answer:</strong> {turn.candidateAnswer}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    {[
                      ['Technical Correctness', turn.scores.technicalCorrectness],
                      ['Conceptual Depth', turn.scores.conceptualUnderstanding],
                      ['Problem Solving', turn.scores.problemSolving],
                      ['Relevance', turn.scores.relevance],
                      ['Communication', turn.scores.communicationClarity],
                      ['Completeness', turn.scores.completeness],
                    ].map(([label, score]) => (
                      <div key={String(label)} className="rounded-lg border border-slate-200 px-3 py-2 flex items-center justify-between">
                        <span className="text-slate-600">{label}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {score}/10
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs border-t border-slate-100 pt-3">
                    <div>
                      <p className="font-semibold text-slate-900">Evidence-Based Feedback</p>
                      <p className="mt-1 text-slate-600 leading-relaxed">{turn.evidenceFeedback}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-blue-800">Suggested Improvement</p>
                      <p className="mt-1 text-slate-600 leading-relaxed">{turn.suggestedImprovement}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-medium text-slate-900">
                Start a mock interview or select a past session on the left
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Every evaluation breaks down scores across 6 job-related dimensions with concrete improvement guidance.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
