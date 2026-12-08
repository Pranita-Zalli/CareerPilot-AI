import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Send,
  Plus,
  Trash2,
  Sparkles,
  CheckCircle2,
  BookOpen,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { InterviewSession, UserProfile } from '../types/career';

interface InterviewPrepViewProps {
  profile: UserProfile;
  onDataChanged: () => void;
}

const INTERVIEW_TYPES = [
  'Technical',
  'HR',
  'Behavioral',
  'Company-Specific',
  'Coding / Problem-Solving',
];

const EXPERIENCE_LEVELS = ['Intern / Student', 'Entry-Level', 'Mid-Level', 'Senior', 'Lead / Staff'];
const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

export default function InterviewPrepView({ profile, onDataChanged }: InterviewPrepViewProps) {
  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [activeSession, setActiveSession] = useState<InterviewSession | null>(null);
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(0);

  const [targetRole, setTargetRole] = useState(profile.target_role || 'Software Engineer');
  const [company, setCompany] = useState('');
  const [experienceLevel, setExperienceLevel] = useState('Entry-Level');
  const [interviewType, setInterviewType] = useState('Technical');
  const [difficulty, setDifficulty] = useState('Medium');

  const [answerDraft, setAnswerDraft] = useState('');
  const [showSample, setShowSample] = useState(false);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingNext, setLoadingNext] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] = useState<'start' | 'evaluate' | 'next' | null>(null);
  const inFlightRef = useRef(false);
  const isBusy = starting || submitting || loadingNext;

  async function loadSessions() {
    try {
      const res = await apiRequest<{ sessions: InterviewSession[] }>('/interviews');
      setSessions(res.sessions);
      if (res.sessions.length > 0 && !activeSession) {
        setActiveSession(res.sessions[0]);
        setActiveQuestionIdx(Math.max(0, res.sessions[0].questions.length - 1));
      }
    } catch {
      // handled cleanly
    }
  }

  useEffect(() => {
    loadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentQuestion = activeSession?.questions[activeQuestionIdx] ?? null;

  useEffect(() => {
    setAnswerDraft(currentQuestion?.user_answer ?? '');
    setShowSample(false);
  }, [currentQuestion?.id, currentQuestion?.user_answer]);

  async function startSessionRequest() {
    if (inFlightRef.current) return;
    if (!targetRole.trim()) {
      setError('Please enter a target role before starting a session.');
      setLastFailedAction(null);
      return;
    }
    inFlightRef.current = true;
    setStarting(true);
    setError(null);
    setLastFailedAction(null);
    try {
      const res = await apiRequest<{ session: InterviewSession }>('/interviews/sessions', {
        method: 'POST',
        body: {
          target_role: targetRole.trim(),
          company: company.trim(),
          experience_level: experienceLevel,
          interview_type: interviewType,
          difficulty,
        },
      });
      setSessions((prev) => [res.session, ...prev]);
      setActiveSession(res.session);
      setActiveQuestionIdx(0);
      setAnswerDraft('');
      onDataChanged();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to start interview session right now. Please try again.'
      );
      setLastFailedAction('start');
    } finally {
      inFlightRef.current = false;
      setStarting(false);
    }
  }

  async function handleStartSession(e: React.FormEvent) {
    e.preventDefault();
    await startSessionRequest();
  }

  async function evaluateAnswerRequest() {
    if (inFlightRef.current || !currentQuestion || !activeSession) return;
    if (answerDraft.trim().length < 10) {
      setError('Please write at least 10 characters before submitting your answer.');
      setLastFailedAction(null);
      return;
    }
    inFlightRef.current = true;
    setSubmitting(true);
    setError(null);
    setLastFailedAction(null);
    try {
      const res = await apiRequest<{ session: InterviewSession }>(
        `/interviews/questions/${currentQuestion.id}/answer`,
        {
          method: 'POST',
          body: { answer: answerDraft },
        }
      );
      setActiveSession(res.session);
      setSessions((prev) => prev.map((s) => (s.id === res.session.id ? res.session : s)));
      onDataChanged();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to evaluate your answer right now. Please try again.'
      );
      setLastFailedAction('evaluate');
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleEvaluateAnswer(e: React.FormEvent) {
    e.preventDefault();
    await evaluateAnswerRequest();
  }

  async function handleNextQuestion() {
    if (inFlightRef.current || !activeSession) return;
    inFlightRef.current = true;
    setLoadingNext(true);
    setError(null);
    setLastFailedAction(null);
    try {
      const res = await apiRequest<{ session: InterviewSession }>(
        `/interviews/sessions/${activeSession.id}/next`,
        { method: 'POST' }
      );
      setActiveSession(res.session);
      setSessions((prev) => prev.map((s) => (s.id === res.session.id ? res.session : s)));
      setActiveQuestionIdx(res.session.questions.length - 1);
      setAnswerDraft('');
      setShowSample(false);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not generate the next question right now. Please try again.'
      );
      setLastFailedAction('next');
    } finally {
      inFlightRef.current = false;
      setLoadingNext(false);
    }
  }

  function handleRetryLastAction() {
    if (isBusy) return;
    if (lastFailedAction === 'start') {
      void startSessionRequest();
    } else if (lastFailedAction === 'evaluate') {
      void evaluateAnswerRequest();
    } else if (lastFailedAction === 'next') {
      void handleNextQuestion();
    }
  }

  async function handleDeleteSession(id: number) {
    try {
      await apiRequest(`/interviews/sessions/${id}`, { method: 'DELETE' });
      const next = sessions.filter((s) => s.id !== id);
      setSessions(next);
      if (activeSession?.id === id) {
        setActiveSession(next[0] ?? null);
        setActiveQuestionIdx(0);
      }
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete session.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight">Interview Preparation</h2>
        <p className="text-xs sm:text-sm text-[#66758D] dark:text-[#9AA8C0]">
          Configure tailored technical, HR, behavioral, company-specific, or coding mock interviews with structured rubric feedback.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <span>{error}</span>
          {lastFailedAction && (
            <button
              type="button"
              disabled={isBusy}
              onClick={handleRetryLastAction}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] border border-[#E5E9F2] dark:border-white/10 hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Session Configuration + History */}
        <div className="lg:col-span-4 space-y-6">
          <form
            onSubmit={handleStartSession}
            className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3.5"
          >
            <h3 className="text-sm font-bold">New Practice Session</h3>
            <div>
              <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Target Role *
              </label>
              <input
                required
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g., Backend Engineer"
                className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Company (Optional)
              </label>
              <input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g., Google, Stripe, Startup"
                className="w-full px-3 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Experience Level
                </label>
                <select
                  value={experienceLevel}
                  onChange={(e) => setExperienceLevel(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                >
                  {EXPERIENCE_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                >
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Interview Type
              </label>
              <select
                value={interviewType}
                onChange={(e) => setInterviewType(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              >
                {INTERVIEW_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white cp-btn-primary hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              <span>{starting ? 'Generating Question...' : 'Start Practice Session'}</span>
            </button>
          </form>

          {/* Past Sessions */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3">
            <h3 className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">
              Saved Practice Sessions ({sessions.length})
            </h3>
            {sessions.length === 0 ? (
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                Completed and in-progress mock sessions are saved here automatically.
              </p>
            ) : (
              <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className={`py-2.5 flex items-center justify-between gap-2 ${
                      activeSession?.id === s.id ? 'text-[#6653E8] dark:text-[#A78BFA]' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSession(s);
                        setActiveQuestionIdx(Math.max(0, s.questions.length - 1));
                      }}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-xs font-semibold truncate">
                        {s.target_role}
                        {s.company ? ` @ ${s.company}` : ''}
                      </p>
                      <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] font-mono tabular-nums">
                        {s.interview_type} · {s.difficulty} · {s.questions.length} Qs
                        {s.average_score !== null ? ` · Avg ${s.average_score}/100` : ''}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSession(s.id)}
                      className="p-1 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#FF7185] cursor-pointer"
                      aria-label="Delete session"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Active Practice Arena */}
        <div className="lg:col-span-8">
          {!activeSession || !currentQuestion ? (
            <div className="p-12 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-2">
              <Sparkles className="w-7 h-7 mx-auto text-[#6653E8] dark:text-[#38D9F5]" />
              <p className="text-sm font-semibold">Configure and start a mock interview</p>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] max-w-md mx-auto">
                Questions are presented one at a time. Type your response to receive scores for relevance, technical accuracy, communication, and completeness alongside a strong sample answer.
              </p>
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-5">
              {/* Session Header & Question Stepper */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E9F2] dark:border-white/10">
                <div>
                  <h3 className="text-base font-bold">
                    {activeSession.target_role}
                    {activeSession.company ? ` — ${activeSession.company}` : ''}
                  </h3>
                  <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                    {activeSession.interview_type} · {activeSession.experience_level} · {activeSession.difficulty}
                    {activeSession.average_score !== null && (
                      <>
                        {' · '}
                        <span className="font-mono tabular-nums font-semibold text-[#15803D] dark:text-[#46D6A0]">
                          Session Avg: {activeSession.average_score}/100
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {activeSession.questions.map((q, idx) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setActiveQuestionIdx(idx)}
                      className={`w-8 h-8 rounded-lg text-xs font-mono tabular-nums font-semibold cursor-pointer ${
                        idx === activeQuestionIdx
                          ? 'bg-[#6653E8] dark:bg-[#7865F5] text-white'
                          : q.overall_score !== null
                            ? 'bg-[#46D6A0]/15 text-[#15803D] dark:text-[#46D6A0]'
                            : 'bg-[#EEF1F8] dark:bg-[#1B2640] text-[#66758D] dark:text-[#9AA8C0]'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleNextQuestion}
                    className="inline-flex items-center gap-1 px-3 h-8 rounded-lg text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] hover:border-[#7865F5]/40 disabled:opacity-50 cursor-pointer"
                  >
                    {loadingNext ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>{loadingNext ? 'Generating...' : 'Next Question'}</span>
                  </button>
                </div>
              </div>

              {/* Question Prompt */}
              <div className="p-5 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640] space-y-2">
                <p className="text-xs font-semibold text-[#6653E8] dark:text-[#A78BFA]">
                  Question {currentQuestion.question_index} · {currentQuestion.category} (AI-Generated)
                </p>
                <p className="text-base font-semibold leading-relaxed">
                  {currentQuestion.question_text}
                </p>
              </div>

              {/* Answer Input */}
              <form onSubmit={handleEvaluateAnswer} className="space-y-3">
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0]">
                  Your Answer
                </label>
                <textarea
                  rows={6}
                  value={answerDraft}
                  onChange={(e) => setAnswerDraft(e.target.value)}
                  placeholder="Type your response clearly. For behavioral questions use STAR (Situation, Task, Action, Result); for technical questions explain tradeoffs and edge cases..."
                  className="w-full px-4 py-3 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-[#66758D] dark:text-[#9AA8C0] font-mono tabular-nums">
                    {answerDraft.trim().length} characters
                  </span>
                  <button
                    type="submit"
                    disabled={isBusy || answerDraft.trim().length < 10}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cp-btn-primary hover:opacity-95 disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>
                      {submitting
                        ? 'Evaluating Answer...'
                        : currentQuestion.overall_score !== null
                          ? 'Re-Evaluate Answer'
                          : 'Submit for AI Feedback'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Evaluation Feedback */}
              {currentQuestion.overall_score !== null && (
                <div className="pt-5 border-t border-[#E5E9F2] dark:border-white/10 space-y-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-bold">
                      <CheckCircle2 className="w-4 h-4 text-[#46D6A0]" />
                      <span>AI Evaluation Feedback</span>
                    </div>
                    <span className="font-mono tabular-nums text-lg font-bold text-[#15803D] dark:text-[#46D6A0]">
                      {currentQuestion.overall_score}/100
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      ['Relevance', currentQuestion.relevance_score],
                      ['Technical Accuracy', currentQuestion.technical_accuracy_score],
                      ['Communication', currentQuestion.communication_score],
                      ['Completeness', currentQuestion.completeness_score],
                    ].map(([label, score]) => (
                      <div key={String(label)} className="p-3 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640]">
                        <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0]">{label}</p>
                        <p className="text-lg font-bold font-mono tabular-nums mt-0.5">{score ?? 0}</p>
                      </div>
                    ))}
                  </div>

                  <p className="text-sm leading-relaxed">{currentQuestion.feedback_summary}</p>

                  {currentQuestion.improvement_areas.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-[#B45309] dark:text-[#F5B84B]">
                        Improvement Areas
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed">
                        {currentQuestion.improvement_areas.map((area, i) => (
                          <li key={i}>{area}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {currentQuestion.sample_answer && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowSample((s) => !s)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] hover:underline cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>{showSample ? 'Hide Sample Answer' : 'View Strong Sample Answer'}</span>
                      </button>
                      {showSample && (
                        <div className="p-4 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640] text-xs leading-relaxed whitespace-pre-line">
                          {currentQuestion.sample_answer}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
