import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FINAL_YEAR_100K_SUBJECTS,
  FINAL_YEAR_100K_TARGET,
  FINAL_YEAR_QUESTION_CATEGORIES,
} from '../data/finalYear100kPlan';
import type {
  AppState,
  FinalYear100kStats,
  FinalYearExamResultRecord,
  McqItem,
  NavTab,
} from '../types/medical';

interface FinalYearMbbsHubProps {
  state: AppState;
  isPremium?: boolean;
  isOwner?: boolean;
  onStartExam: (opts: {
    title: string;
    year: string;
    subject?: string;
    topic?: string;
    difficultyLevel?: number;
    count: number;
    minutes: number;
    negativeMarking?: boolean;
  }) => void;
  onRecordAnswer: (mcq: McqItem, selectedIndex: number, mode?: 'practice' | 'exam') => void;
  onToggleBookmarkMcq: (mcqId: string) => void;
  onOpenMcq?: (mcqId: string, ctx?: { collection?: string; academicLevel?: string; subject?: string }) => void;
  onReportMcq?: (mcqId: string) => void;
  onNavigate: (tab: NavTab) => void;
}

const EXAM_MODES = [
  { id: 'subject', label: 'Subject-wise Practice', count: 25, minutes: 0, timed: false },
  { id: 'topic', label: 'Topic-wise Practice', count: 20, minutes: 0, timed: false },
  { id: 'random', label: 'Random MCQ Practice', count: 25, minutes: 0, timed: false },
  { id: 'full_length', label: 'Full-Length Exam (100 Qs)', count: 100, minutes: 120, timed: true },
  { id: 'timed', label: 'Timed Exam (50 Qs)', count: 50, minutes: 60, timed: true },
  { id: 'vignette', label: 'Clinical Vignette Exam', count: 25, minutes: 35, timed: true },
  { id: 'difficult', label: 'Difficult MCQs', count: 25, minutes: 35, timed: true },
  { id: 'previous_style', label: 'Previous Exam-Style', count: 30, minutes: 40, timed: true },
  { id: 'revision', label: 'Revision Mode', count: 25, minutes: 0, timed: false },
  { id: 'incorrect', label: 'Incorrect Questions', count: 25, minutes: 0, timed: false },
  { id: 'bookmarked', label: 'Bookmarked Questions', count: 25, minutes: 0, timed: false },
  { id: 'mock', label: 'Mock Examination (50 Qs)', count: 50, minutes: 50, timed: true },
] as const;

export const FinalYearMbbsHub: React.FC<FinalYearMbbsHubProps> = ({
  state,
  isPremium = false,
  isOwner = false,
  onStartExam,
  onRecordAnswer,
  onToggleBookmarkMcq,
  onOpenMcq,
  onReportMcq,
  onNavigate,
}) => {
  const [fyStats, setFyStats] = useState<FinalYear100kStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [selectedSubject, setSelectedSubject] = useState<string>('General Surgery');
  const [selectedTopic, setSelectedTopic] = useState<string>('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('All');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeSubView, setActiveSubView] = useState<'subjects' | 'practice' | 'history'>('subjects');

  // Paginated server-side practice state
  const [page, setPage] = useState(1);
  const [questions, setQuestions] = useState<McqItem[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [serverTopics, setServerTopics] = useState<Array<{ topic: string; count: number }>>([]);
  const [loadingQs, setLoadingQs] = useState(false);
  const [qsError, setQsError] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set());

  // Persistent exam history
  const [examHistory, setExamHistory] = useState<FinalYearExamResultRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const wrongMcqIds = useMemo(
    () => Array.from(new Set(state.userAnswers.filter((a) => !a.correct).map((a) => a.mcqId))),
    [state.userAnswers]
  );

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    setStatsError(null);
    try {
      const res = await fetch('/api/final-year/stats', { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`Failed to load stats (${res.status})`);
      const data = (await res.json()) as FinalYear100kStats;
      setFyStats(data);
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : 'Unable to load Final Year statistics.');
    } finally {
      setLoadingStats(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const qs = new URLSearchParams();
      if (state.user.email) qs.set('email', state.user.email);
      const res = await fetch(`/api/final-year/exam-results?${qs.toString()}`, {
        credentials: 'same-origin',
      });
      if (res.ok) {
        const data = await res.json();
        setExamHistory(Array.isArray(data.results) ? data.results : []);
      }
    } catch {
      /* ignore transient fetch failure */
    } finally {
      setLoadingHistory(false);
    }
  }, [state.user.email]);

  const loadQuestions = useCallback(
    async (opts?: { page?: number; ids?: string[]; random?: boolean }) => {
      const targetPage = opts?.page ?? page;
      setLoadingQs(true);
      setQsError(null);
      try {
        const qs = new URLSearchParams();
        if (selectedSubject && selectedSubject !== 'All') qs.set('subject', selectedSubject);
        if (selectedTopic && selectedTopic !== 'All') qs.set('topic', selectedTopic);
        if (selectedDifficulty && selectedDifficulty !== 'All') qs.set('difficulty', selectedDifficulty);
        if (selectedCategory && selectedCategory !== 'All') qs.set('category', selectedCategory);
        if (searchQuery.trim()) qs.set('q', searchQuery.trim());
        if (opts?.ids && opts.ids.length > 0) qs.set('ids', opts.ids.slice(0, 200).join(','));
        if (opts?.random) qs.set('random', '1');
        qs.set('page', String(targetPage));
        qs.set('pageSize', '20');

        const res = await fetch(`/api/final-year/questions?${qs.toString()}`, {
          credentials: 'same-origin',
        });
        if (!res.ok) throw new Error(`Failed to fetch MCQs (${res.status})`);
        const data = await res.json();
        setQuestions(Array.isArray(data.items) ? data.items : []);
        setTotalMatching(Number(data.total || 0));
        setTotalPages(Math.max(1, Number(data.totalPages || 1)));
        setServerTopics(Array.isArray(data.topicCounts) ? data.topicCounts : []);
        setActiveIdx(0);
        setSelectedOption(null);
        setSubmitted(false);
      } catch (err) {
        setQsError(err instanceof Error ? err.message : 'Unable to load MCQs.');
      } finally {
        setLoadingQs(false);
      }
    },
    [selectedSubject, selectedTopic, selectedDifficulty, selectedCategory, searchQuery, page]
  );

  useEffect(() => {
    void loadStats();
    void loadHistory();
  }, [loadStats, loadHistory]);

  useEffect(() => {
    if (activeSubView === 'practice') {
      void loadQuestions({ page });
    }
  }, [activeSubView, page, selectedSubject, selectedTopic, selectedDifficulty, selectedCategory, loadQuestions]);

  const activeSubjectSpec = useMemo(
    () => FINAL_YEAR_100K_SUBJECTS.find((s) => s.subject === selectedSubject) || FINAL_YEAR_100K_SUBJECTS[0],
    [selectedSubject]
  );

  const activeMcq = questions[activeIdx];
  const isLocked = Boolean(
    activeMcq && !isOwner && !isPremium && (activeMcq.accessLocked || activeMcq.correctIndex < 0)
  );

  const handleLaunchMode = (modeId: string) => {
    const modeCfg = EXAM_MODES.find((m) => m.id === modeId);
    if (!modeCfg) return;

    if (modeId === 'incorrect') {
      if (wrongMcqIds.length === 0) {
        setActiveSubView('practice');
        void loadQuestions({ page: 1 });
        return;
      }
      setActiveSubView('practice');
      void loadQuestions({ page: 1, ids: wrongMcqIds });
      return;
    }
    if (modeId === 'bookmarked') {
      if (state.bookmarks.mcqs.length === 0) {
        setActiveSubView('practice');
        return;
      }
      setActiveSubView('practice');
      void loadQuestions({ page: 1, ids: state.bookmarks.mcqs });
      return;
    }
    if (!modeCfg.timed) {
      if (modeId === 'difficult') setSelectedDifficulty('Difficult');
      setActiveSubView('practice');
      void loadQuestions({ page: 1, random: modeId === 'random' || modeId === 'revision' });
      return;
    }

    onStartExam({
      title: `Final Year MBBS — ${modeCfg.label}${selectedSubject !== 'All' ? ` (${selectedSubject})` : ''}`,
      year: 'Final Year MBBS',
      subject: modeId === 'full_length' || modeId === 'mock' ? undefined : selectedSubject !== 'All' ? selectedSubject : undefined,
      topic: selectedTopic !== 'All' ? selectedTopic : undefined,
      difficultyLevel: modeId === 'difficult' ? 3 : undefined,
      count: modeCfg.count,
      minutes: modeCfg.minutes,
      negativeMarking: modeId === 'full_length' || modeId === 'mock',
    });
  };

  const handleSubmit = () => {
    if (!activeMcq || isLocked || selectedOption === null || submitted) return;
    setSubmitted(true);
    onRecordAnswer(activeMcq, selectedOption, 'practice');
  };

  return (
    <div className="space-y-5">
      {/* Header & Exact Verified Counts */}
      <div className="bg-slate-900 dark:bg-slate-950 text-white rounded-xl p-5 sm:p-6 border border-slate-800 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold text-teal-400 tracking-wide uppercase">
              Home → MBBS → Final Year MBBS → 12 Clinical Subjects
            </div>
            <h2 className="text-xl sm:text-2xl font-bold mt-1">
              Final Year MBBS Examination Question Bank
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              Verified database counts across all 12 clinical &amp; allied subjects. Manual resumable batch imports only (no auto-generation).
            </p>
          </div>
          <div className="text-left md:text-right shrink-0">
            <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-teal-400">
              {loadingStats ? '...' : (fyStats?.totalPublished ?? 0).toLocaleString()}
              <span className="text-sm font-normal text-slate-400">
                {' '}/ {FINAL_YEAR_100K_TARGET.toLocaleString()}
              </span>
            </div>
            <div className="text-xs text-slate-400 tabular-nums">
              {fyStats
                ? `${fyStats.pct}% published · ${fyStats.remaining.toLocaleString()} remaining to target`
                : 'Loading live SQLite counts...'}
            </div>
          </div>
        </div>

        <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-teal-500 transition-all"
            style={{ width: `${Math.max((fyStats?.totalPublished ?? 0) > 0 ? 2 : 0, fyStats?.pct ?? 0)}%` }}
          />
        </div>

        {statsError && (
          <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-800 rounded-lg p-2.5 flex items-center justify-between gap-2">
            <span>{statsError}</span>
            <button type="button" onClick={() => void loadStats()} className="underline font-semibold">
              Retry
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {([
            ['subjects', '12 Subjects & Topics'],
            ['practice', 'Practice MCQs'],
            ['history', `Exam History (${examHistory.length})`],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveSubView(id);
                if (id === 'history') void loadHistory();
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeSubView === id
                  ? 'bg-teal-500 text-slate-950'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
          {isOwner && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="px-3.5 py-2 rounded-lg border border-teal-500/60 text-teal-300 hover:bg-teal-950/50 text-xs font-semibold ml-auto"
            >
              Admin Batch Import &amp; Analytics
            </button>
          )}
        </div>
      </div>

      {/* Resume Incomplete Exam Banner */}
      {state.unfinishedExam && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <strong>Incomplete Examination Saved:</strong>{' '}
            {Object.keys(state.unfinishedExam.answers).length} / {state.unfinishedExam.questions.length} answered.
          </div>
          <button
            type="button"
            onClick={() => onNavigate('mcqs')}
            className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
          >
            Resume Examination
          </button>
        </div>
      )}

      {/* 12 Examination Modes */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wide">
            Examination &amp; Practice Modes (12)
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Active filter: <strong>{selectedSubject}</strong>
            {selectedTopic !== 'All' ? ` → ${selectedTopic}` : ''}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {EXAM_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleLaunchMode(m.id)}
              className="text-left px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-teal-500 hover:bg-teal-50/60 dark:hover:bg-teal-950/30 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors"
            >
              <div>{m.label}</div>
              <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {m.timed ? `Timed · ${m.minutes} min` : 'Untimed · Instant review'}
              </div>
            </button>
          ))}
        </div>
      </div>

      {activeSubView === 'subjects' && (
        <div className="space-y-5">
          {/* 12 Subject Cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {FINAL_YEAR_100K_SUBJECTS.map((spec) => {
              const stat = fyStats?.bySubject.find((s) => s.subject === spec.subject);
              const published = stat?.published ?? 0;
              const pct = stat?.pct ?? 0;
              const isSelected = selectedSubject === spec.subject;
              return (
                <button
                  key={spec.subject}
                  type="button"
                  onClick={() => {
                    setSelectedSubject(spec.subject);
                    setSelectedTopic('All');
                    setPage(1);
                  }}
                  className={`text-left p-4 rounded-xl border transition-colors space-y-2 ${
                    isSelected
                      ? 'bg-teal-50/70 dark:bg-teal-950/40 border-teal-600 ring-1 ring-teal-500/30'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-teal-500'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-sm text-slate-900 dark:text-white leading-snug">
                      {spec.subject}
                    </div>
                    <span className="text-[11px] font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                    <strong>{published.toLocaleString()}</strong> / {spec.target.toLocaleString()} MCQs
                  </div>
                  <div className="h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-600"
                      style={{ width: `${Math.max(published > 0 ? 2 : 0, pct)}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                    {spec.topics.length} topics · {spec.references[0]}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Unassigned Legacy Notice */}
          {(fyStats?.unassignedAlliedClinical ?? 0) > 0 && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>{fyStats?.unassignedAlliedClinical.toLocaleString()}</strong> legacy MCQs remain labeled{' '}
                <em>Allied Clinical</em> pending explicit subject assignment to Orthopaedics, Dermatology, Psychiatry, Radiology, or Anaesthesia.
              </span>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="text-teal-700 dark:text-teal-400 font-semibold hover:underline"
                >
                  Review in Admin
                </button>
              )}
            </div>
          )}

          {/* Selected Subject Topic Drill-Down */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {activeSubjectSpec.subject} — Syllabus Topics &amp; References
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  References: {activeSubjectSpec.references.join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedTopic('All');
                  setPage(1);
                  setActiveSubView('practice');
                }}
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold"
              >
                Start {activeSubjectSpec.subject} MCQs
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeSubjectSpec.topics.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => {
                    setSelectedTopic(topic);
                    setPage(1);
                    setActiveSubView('practice');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-teal-500 hover:bg-teal-50/70 dark:hover:bg-teal-950/40 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors"
                >
                  {topic}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeSubView === 'practice' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <select
              aria-label="Final Year Subject"
              value={selectedSubject}
              onChange={(e) => {
                setSelectedSubject(e.target.value);
                setSelectedTopic('All');
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="All">All 12 Subjects</option>
              {FINAL_YEAR_100K_SUBJECTS.map((s) => (
                <option key={s.subject} value={s.subject}>
                  {s.subject}
                </option>
              ))}
            </select>

            <select
              aria-label="Final Year Topic"
              value={selectedTopic}
              onChange={(e) => {
                setSelectedTopic(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="All">All Topics</option>
              {Array.from(
                new Set([
                  ...serverTopics.map((t) => t.topic),
                  ...(activeSubjectSpec?.topics || []),
                ])
              ).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              aria-label="Final Year Difficulty"
              value={selectedDifficulty}
              onChange={(e) => {
                setSelectedDifficulty(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="All">All Difficulties</option>
              <option value="Easy">Easy</option>
              <option value="Moderate">Moderate</option>
              <option value="Difficult">Difficult</option>
            </select>

            <select
              aria-label="Final Year Category"
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="All">All 16 Categories</option>
              {FINAL_YEAR_QUESTION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setPage(1);
                void loadQuestions({ page: 1 });
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search stem or tag..."
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white font-semibold shrink-0"
              >
                Go
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            <span>
              Matching: <strong>{totalMatching.toLocaleString()}</strong> verified MCQs · Page{' '}
              <strong>{page}</strong> / {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                Prev Page
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
              >
                Next Page
              </button>
            </div>
          </div>

          {loadingQs ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              Loading verified Final Year MBBS MCQs...
            </div>
          ) : qsError ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-rose-300 p-6 text-center space-y-2 text-sm text-rose-700">
              <p>{qsError}</p>
              <button
                type="button"
                onClick={() => void loadQuestions({ page })}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                Retry
              </button>
            </div>
          ) : !activeMcq ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2 text-sm text-slate-500">
              <p>No published MCQs match these filters yet.</p>
              <button
                type="button"
                onClick={() => {
                  setSelectedTopic('All');
                  setSelectedDifficulty('All');
                  setSelectedCategory('All');
                  setSearchQuery('');
                  setPage(1);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold"
              >
                Clear Topic &amp; Category Filters
              </button>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <div>
                  <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">{activeMcq.id}</span>
                  <span className="mx-1.5">·</span>
                  <strong className="text-slate-700 dark:text-slate-200">{activeMcq.subject}</strong>
                  <span className="mx-1.5">·</span>
                  <span>{activeMcq.topic}</span>
                  <span className="mx-1.5">·</span>
                  <span>{activeMcq.difficulty}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onOpenMcq && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenMcq(activeMcq.id, {
                          collection: 'MBBS_MCQs',
                          academicLevel: 'Final Year MBBS',
                          subject: activeMcq.subject,
                        })
                      }
                      className="px-2.5 py-1 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 font-semibold"
                    >
                      Full View
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleBookmarkMcq(activeMcq.id)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700"
                  >
                    {state.bookmarks.mcqs.includes(activeMcq.id) ? '★ Bookmarked' : '☆ Bookmark'}
                  </button>
                  {onReportMcq && (
                    <button
                      type="button"
                      disabled={reportedIds.has(activeMcq.id)}
                      onClick={() => {
                        onReportMcq(activeMcq.id);
                        setReportedIds((prev) => new Set(prev).add(activeMcq.id));
                      }}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-50"
                    >
                      {reportedIds.has(activeMcq.id) ? 'Reported' : 'Report'}
                    </button>
                  )}
                </div>
              </div>

              <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white leading-snug">
                {activeIdx + 1}. {activeMcq.question}
              </h3>

              {isLocked ? (
                <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span>Premium MCQ locked. Subscribe or sign in as Owner/Admin to unlock answers and explanations.</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('subscriptions')}
                    className="px-3.5 py-1.5 rounded-lg bg-teal-600 text-white font-semibold"
                  >
                    Upgrade to Premium
                  </button>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    {activeMcq.options.map((opt, idx) => {
                      let cls = 'border-slate-200 dark:border-slate-700 hover:border-teal-500';
                      if (submitted) {
                        if (idx === activeMcq.correctIndex) {
                          cls = 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-950 dark:text-teal-100 font-semibold';
                        } else if (idx === selectedOption) {
                          cls = 'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-950 dark:text-rose-100 font-semibold';
                        }
                      } else if (selectedOption === idx) {
                        cls = 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30 font-semibold';
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => !submitted && setSelectedOption(idx)}
                          className={`w-full text-left p-3.5 rounded-lg border text-sm transition-colors ${cls}`}
                        >
                          <span className="font-mono font-bold mr-2">{String.fromCharCode(65 + idx)}.</span>
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  {!submitted ? (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={selectedOption === null}
                        onClick={handleSubmit}
                        className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold"
                      >
                        Submit Answer
                      </button>
                    </div>
                  ) : (
                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5 text-sm">
                      <div
                        className={`font-bold ${
                          selectedOption === activeMcq.correctIndex
                            ? 'text-teal-700 dark:text-teal-300'
                            : 'text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {selectedOption === activeMcq.correctIndex
                          ? `Correct (${String.fromCharCode(65 + activeMcq.correctIndex)})`
                          : `Incorrect — Best Answer: ${String.fromCharCode(65 + activeMcq.correctIndex)}`}
                      </div>
                      <p className="text-slate-700 dark:text-slate-200">{activeMcq.explanation}</p>
                      {activeMcq.incorrectExplanations?.length > 0 && (
                        <ul className="list-disc pl-5 text-xs space-y-1 text-slate-600 dark:text-slate-300">
                          {activeMcq.incorrectExplanations.map((txt, i) =>
                            i !== activeMcq.correctIndex ? (
                              <li key={i}>
                                <strong>{String.fromCharCode(65 + i)}:</strong> {txt}
                              </li>
                            ) : null
                          )}
                        </ul>
                      )}
                      {activeMcq.learningObjective && (
                        <div className="text-xs text-teal-800 dark:text-teal-300">
                          <strong>Learning Objective:</strong> {activeMcq.learningObjective}
                        </div>
                      )}
                      {activeMcq.pearl && (
                        <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                          <strong>Clinical Pearl:</strong> {activeMcq.pearl}
                        </div>
                      )}
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Reference: <em>{activeMcq.reference}</em>
                        {activeMcq.tags && activeMcq.tags.length > 0 && (
                          <span> · Tags: {activeMcq.tags.join(', ')}</span>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={activeIdx === 0}
                  onClick={() => {
                    setActiveIdx((i) => Math.max(0, i - 1));
                    setSelectedOption(null);
                    setSubmitted(false);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs sm:text-sm disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {activeIdx + 1} / {questions.length}
                </span>
                <button
                  type="button"
                  disabled={activeIdx >= questions.length - 1}
                  onClick={() => {
                    setActiveIdx((i) => Math.min(questions.length - 1, i + 1));
                    setSelectedOption(null);
                    setSubmitted(false);
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs sm:text-sm disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeSubView === 'history' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Saved Examination History
            </h3>
            <button
              type="button"
              onClick={() => void loadHistory()}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
            >
              Refresh
            </button>
          </div>
          {loadingHistory ? (
            <div className="text-xs text-slate-500 py-6 text-center">Loading saved results...</div>
          ) : examHistory.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">
              No saved examinations yet. Launch any timed or mock exam above to track subject-wise performance and weak areas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="py-2 pr-3">Examination</th>
                    <th className="py-2 px-2">Score</th>
                    <th className="py-2 px-2">Marks</th>
                    <th className="py-2 px-2">Correct / Wrong / Skip</th>
                    <th className="py-2 px-2">Time</th>
                    <th className="py-2 pl-2">Weak Areas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {examHistory.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-white">{h.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {new Date(h.createdAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-mono font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                        {h.percentage}%
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums">
                        {h.totalMarks} / {h.total}
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums">
                        {h.correct} / {h.incorrect} / {h.unanswered}
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums">{h.durationSec}s</td>
                      <td className="py-2.5 pl-2 text-rose-700 dark:text-rose-400">
                        {h.weakAreas.length > 0 ? h.weakAreas.join(', ') : 'None'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
