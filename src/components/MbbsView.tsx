import React, { useEffect, useMemo, useState } from 'react';
import { DEFAULT_CURRICULUM } from '../data/curriculum';
import { MBBS_10K_YEAR_SPECS, matchesMbbsSubjectFilter } from '../data/mbbs10kPlan';
import type { AppState, BankStatsResponse, McqItem, NavTab } from '../types/medical';
import { getFreeQuotaRemaining } from '../utils/subscriptionAccess';
import { FinalYearMbbsHub } from './FinalYearMbbsHub';

interface MbbsViewProps {
  state: AppState;
  bankStats?: BankStatsResponse | null;
  isPremium?: boolean;
  isOwner?: boolean;
  todayAnswers?: number;
  selectedYear: string;
  selectedSubject: string;
  onSelectYear: (year: string) => void;
  onSelectSubject: (subj: string) => void;
  onToggleBookmarkTopic: (topicId: string) => void;
  onPracticeSubjectMcqs: (subj: string) => void;
  onStartTimedExam?: (opts: {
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
  onReportMcq?: (mcqId: string) => void;
  onAskAiForSubject: (prompt: string) => void;
  onNavigate: (tab: NavTab) => void;
  onOpenMcq?: (mcqId: string, ctx?: { collection?: string; academicLevel?: string; subject?: string }) => void;
}

const BrachialPlexusInteractiveDiagram: React.FC = () => {
  const [selectedStage, setSelectedStage] = useState<'roots' | 'trunks' | 'branches'>('roots');

  const stageInfo = {
    roots: 'Roots (C5–T1): Emerge between anterior and middle scalene muscles. C5–C7 supply serratus anterior via long thoracic nerve.',
    trunks: 'Trunks (Upper C5–C6, Middle C7, Lower C8–T1): Erb point (C5–C6) injury produces waiter-tip posture; Klumpke palsy (C8–T1) causes claw hand.',
    branches: 'Terminal Branches: Musculocutaneous (C5–C7), Axillary (C5–C6), Radial (C5–T1), Median (C5–T1), and Ulnar (C8–T1).',
  };

  return (
    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Interactive Brachial Plexus Organization
        </span>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-lg">
          {(['roots', 'trunks', 'branches'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSelectedStage(s)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                selectedStage === s
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <svg viewBox="0 0 440 138" className="w-full max-w-lg mx-auto text-slate-800 dark:text-slate-200">
        <rect
          x="10"
          y="14"
          width="82"
          height="110"
          rx="8"
          fill={selectedStage === 'roots' ? '#0d9488' : '#0f2942'}
          fillOpacity={selectedStage === 'roots' ? '0.18' : '0.07'}
          stroke="#0d9488"
          strokeWidth={selectedStage === 'roots' ? '2' : '1'}
        />
        <text x="51" y="36" textAnchor="middle" fontSize="11" fill="currentColor" fontWeight="bold">Roots</text>
        <text x="51" y="57" textAnchor="middle" fontSize="10" fill="currentColor">C5, C6</text>
        <text x="51" y="77" textAnchor="middle" fontSize="10" fill="currentColor">C7</text>
        <text x="51" y="97" textAnchor="middle" fontSize="10" fill="currentColor">C8, T1</text>

        <path d="M92 54 L148 54 M92 74 L148 74 M92 94 L148 94" stroke="#0d9488" strokeWidth="2" />

        <rect
          x="148"
          y="24"
          width="84"
          height="90"
          rx="8"
          fill={selectedStage === 'trunks' ? '#0d9488' : '#0f2942'}
          fillOpacity={selectedStage === 'trunks' ? '0.18' : '0.07'}
          stroke="#0d9488"
          strokeWidth={selectedStage === 'trunks' ? '2' : '1'}
        />
        <text x="190" y="44" textAnchor="middle" fontSize="11" fill="currentColor" fontWeight="bold">Trunks</text>
        <text x="190" y="64" textAnchor="middle" fontSize="10" fill="currentColor">Upper</text>
        <text x="190" y="81" textAnchor="middle" fontSize="10" fill="currentColor">Middle</text>
        <text x="190" y="98" textAnchor="middle" fontSize="10" fill="currentColor">Lower</text>

        <path d="M232 60 L282 48 M232 76 L282 76 M232 94 L282 104" stroke="#0d9488" strokeWidth="2" />

        <rect
          x="282"
          y="24"
          width="148"
          height="90"
          rx="8"
          fill={selectedStage === 'branches' ? '#0d9488' : '#0f2942'}
          fillOpacity={selectedStage === 'branches' ? '0.18' : '0.07'}
          stroke="#0d9488"
          strokeWidth={selectedStage === 'branches' ? '2' : '1'}
        />
        <text x="356" y="44" textAnchor="middle" fontSize="11" fill="currentColor" fontWeight="bold">Terminal Branches</text>
        <text x="356" y="64" textAnchor="middle" fontSize="10" fill="currentColor">Musculocutaneous, Axillary</text>
        <text x="356" y="82" textAnchor="middle" fontSize="10" fill="currentColor">Radial, Median</text>
        <text x="356" y="100" textAnchor="middle" fontSize="10" fill="currentColor">Ulnar</text>
      </svg>

      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
        {stageInfo[selectedStage]}
      </p>
    </div>
  );
};

export const MbbsView: React.FC<MbbsViewProps> = ({
  state,
  bankStats,
  isPremium = false,
  isOwner = false,
  todayAnswers = 0,
  selectedYear,
  selectedSubject,
  onSelectYear,
  onSelectSubject,
  onToggleBookmarkTopic,
  onStartTimedExam,
  onRecordAnswer,
  onToggleBookmarkMcq,
  onReportMcq,
  onAskAiForSubject,
  onNavigate,
  onOpenMcq,
}) => {
  const quota = getFreeQuotaRemaining(todayAnswers, isPremium);
  const years = Object.keys(DEFAULT_CURRICULUM.mbbs);
  const subjects = DEFAULT_CURRICULUM.mbbs[selectedYear] || [];
  const activeSubject = subjects.includes(selectedSubject) ? selectedSubject : subjects[0];
  const topicList = state.topics[activeSubject] || [];

  // MBBS Sub-navigation: Notes vs MCQs (connects MBBS Years -> Subjects -> MCQs directly)
  const [sectionTab, setSectionTab] = useState<'notes' | 'mcqs'>('notes');
  const [mcqSubject, setMcqSubject] = useState<string>('All');
  const [mcqTopic, setMcqTopic] = useState<string>('All');
  const [mcqDiffLevel, setMcqDiffLevel] = useState<number>(0);
  const [mcqSearch, setMcqSearch] = useState<string>('');
  const [bookmarkedOnly, setBookmarkedOnly] = useState<boolean>(false);
  const [wrongOnly, setWrongOnly] = useState<boolean>(false);
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);
  const [practiceStarted, setPracticeStarted] = useState<boolean>(true);
  const [practiceIndex, setPracticeIndex] = useState<number>(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState<boolean>(false);
  const [sessionStats, setSessionStats] = useState<{ answered: number; correct: number }>({
    answered: 0,
    correct: 0,
  });

  // Reset sub-filters cleanly when year changes
  useEffect(() => {
    setMcqSubject('All');
    setMcqTopic('All');
    setMcqDiffLevel(0);
    setMcqSearch('');
    setBookmarkedOnly(false);
    setWrongOnly(false);
    setShuffleSeed(0);
    setPracticeIndex(0);
    setSelectedOption(null);
    setSubmitted(false);
  }, [selectedYear]);

  const [fetchedByYear, setFetchedByYear] = useState<Record<string, McqItem[]>>({});
  const [loadingYearMcqs, setLoadingYearMcqs] = useState<boolean>(false);

  const stateYearMcqs = useMemo(
    () =>
      state.mcqs.filter(
        (m) =>
          m.academicLevel === selectedYear &&
          (!m.status || m.status === 'published') &&
          m.bankSource !== 'sample'
      ),
    [state.mcqs, selectedYear]
  );

  useEffect(() => {
    if (stateYearMcqs.length >= 1900 || fetchedByYear[selectedYear]) {
      setLoadingYearMcqs(false);
      return;
    }
    let cancelled = false;
    setLoadingYearMcqs(true);
    fetch(`/api/mbbs-mcqs/questions?year=${encodeURIComponent(selectedYear)}&pageSize=2000`, {
      credentials: 'same-origin',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.items)) return;
        setFetchedByYear((prev) => ({ ...prev, [selectedYear]: data.items as McqItem[] }));
      })
      .catch(() => {
        /* fallback gracefully to state.mcqs */
      })
      .finally(() => {
        if (!cancelled) setLoadingYearMcqs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedYear, stateYearMcqs.length, fetchedByYear]);

  const yearSavedMcqs = useMemo(() => {
    if (stateYearMcqs.length >= 1900) return stateYearMcqs;
    const cached = fetchedByYear[selectedYear];
    if (cached && cached.length >= stateYearMcqs.length) return cached;
    return stateYearMcqs;
  }, [stateYearMcqs, fetchedByYear, selectedYear]);

  const wrongMcqIds = useMemo(
    () => new Set(state.userAnswers.filter((a) => !a.correct).map((a) => a.mcqId)),
    [state.userAnswers]
  );

  const liveYearStats = useMemo(
    () => bankStats?.mbbs10k?.byYear.find((y) => y.year === selectedYear),
    [bankStats?.mbbs10k, selectedYear]
  );
  const yearDisplayCount = liveYearStats?.published ?? yearSavedMcqs.length;
  const totalMbbsBankCount =
    bankStats?.mbbs10k?.publishedTotal ??
    state.mcqs.filter(
      (m) =>
        years.includes(m.academicLevel) &&
        (!m.status || m.status === 'published') &&
        m.bankSource !== 'sample'
    ).length;

  const yearSpec = useMemo(
    () => MBBS_10K_YEAR_SPECS.find((y) => y.year === selectedYear),
    [selectedYear]
  );

  const mcqSubjectOptions = useMemo(() => {
    const specSubjects = yearSpec?.subjects.map((s) => s.subject) || subjects;
    return ['All', ...specSubjects];
  }, [yearSpec, subjects]);

  const topicOptions = useMemo(() => {
    const scoped = yearSavedMcqs.filter((m) => matchesMbbsSubjectFilter(m, mcqSubject));
    return ['All', ...Array.from(new Set(scoped.map((m) => m.topic))).sort()];
  }, [yearSavedMcqs, mcqSubject]);

  const filteredYearMcqs = useMemo(() => {
    const q = mcqSearch.trim().toLowerCase();
    const list = yearSavedMcqs.filter((m) => {
      if (!matchesMbbsSubjectFilter(m, mcqSubject)) return false;
      if (mcqTopic !== 'All' && m.topic !== mcqTopic) return false;
      if (mcqDiffLevel > 0 && m.difficultyLevel !== mcqDiffLevel) return false;
      if (bookmarkedOnly && !state.bookmarks.mcqs.includes(m.id)) return false;
      if (wrongOnly && !wrongMcqIds.has(m.id)) return false;
      if (q) {
        const hay = `${m.id} ${m.question} ${m.subject} ${m.topic} ${m.learningObjective || ''} ${m.reference}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (shuffleSeed > 0 && list.length > 1) {
      // Deterministic Fisher-Yates shuffle keyed by shuffleSeed
      const copy = [...list];
      let seed = shuffleSeed;
      for (let i = copy.length - 1; i > 0; i--) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const j = seed % (i + 1);
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    }
    return list;
  }, [
    yearSavedMcqs,
    mcqSubject,
    mcqTopic,
    mcqDiffLevel,
    bookmarkedOnly,
    wrongOnly,
    state.bookmarks.mcqs,
    wrongMcqIds,
    mcqSearch,
    shuffleSeed,
  ]);

  const safePracticeIdx =
    filteredYearMcqs.length === 0 ? 0 : Math.min(practiceIndex, filteredYearMcqs.length - 1);
  const currentMcq = filteredYearMcqs[safePracticeIdx];
  const isCurrentLocked = Boolean(currentMcq?.accessLocked || (currentMcq && currentMcq.correctIndex < 0));

  const handleStartPractice = (randomized = false) => {
    setPracticeStarted(true);
    if (randomized) {
      setShuffleSeed((s) => (s === 0 ? Date.now() % 100000 : s + 1));
    } else {
      setShuffleSeed(0);
    }
    setPracticeIndex(0);
    setSelectedOption(null);
    setSubmitted(false);
    setSessionStats({ answered: 0, correct: 0 });
  };

  const handleSubmitAnswer = () => {
    if (!currentMcq || isCurrentLocked || selectedOption === null || submitted || quota.exhausted) return;
    setSubmitted(true);
    const isCorrect = selectedOption === currentMcq.correctIndex;
    setSessionStats((prev) => ({
      answered: prev.answered + 1,
      correct: prev.correct + (isCorrect ? 1 : 0),
    }));
    onRecordAnswer(currentMcq, selectedOption, 'practice');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            MBBS Curriculum (1st to Final Year)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            KMU modular curriculum notes, clinical scenarios &amp;{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {totalMbbsBankCount.toLocaleString()}
            </strong>{' '}
            verified MBBS MCQs across all 5 professional years.
          </p>
        </div>
        {yearSpec && (
          <div className="text-xs text-slate-500 dark:text-slate-400 max-w-md sm:text-right">
            {yearSpec.curriculumFocus}
          </div>
        )}
      </div>

      {/* Year Selector */}
      <div className="flex flex-wrap gap-2">
        {years.map((y) => {
          const yServer = bankStats?.mbbs10k?.byYear.find((row) => row.year === y);
          const yCount =
            yServer?.published ??
            state.mcqs.filter(
              (m) => m.academicLevel === y && (!m.status || m.status === 'published') && m.bankSource !== 'sample'
            ).length;
          return (
            <button
              key={y}
              type="button"
              onClick={() => {
                onSelectYear(y);
                const firstSubj = DEFAULT_CURRICULUM.mbbs[y]?.[0];
                if (firstSubj) onSelectSubject(firstSubj);
                if (y === 'Final Year MBBS') {
                  setSectionTab('mcqs');
                }
              }}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                selectedYear === y
                  ? 'bg-slate-900 text-white dark:bg-teal-600'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:border-teal-500'
              }`}
            >
              {y} ({yCount.toLocaleString()})
            </button>
          );
        })}
      </div>

      {/* Section Mode Toggle: Subjects & Notes | MCQs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSectionTab('notes')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
              sectionTab === 'notes'
                ? 'bg-slate-900 text-white dark:bg-teal-600'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Subjects &amp; Notes
          </button>
          <button
            type="button"
            onClick={() => {
              setSectionTab('mcqs');
              setPracticeStarted(true);
            }}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors tabular-nums ${
              sectionTab === 'mcqs'
                ? 'bg-teal-600 text-white'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700'
            }`}
          >
            MCQs ({yearDisplayCount.toLocaleString()} Saved)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {yearDisplayCount.toLocaleString()} Verified {selectedYear} MCQs
          </span>
          {onStartTimedExam && !(selectedYear === 'Final Year MBBS' && sectionTab === 'mcqs') && (
            <button
              type="button"
              onClick={() =>
                onStartTimedExam({
                  title: `${selectedYear} Timed Mock Exam (20 Qs)`,
                  year: selectedYear,
                  subject: mcqSubject !== 'All' ? mcqSubject : undefined,
                  topic: mcqTopic !== 'All' ? mcqTopic : undefined,
                  difficultyLevel: mcqDiffLevel > 0 ? mcqDiffLevel : undefined,
                  count: 20,
                  minutes: 20,
                  negativeMarking: false,
                })
              }
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white font-semibold whitespace-nowrap shrink-0"
            >
              Launch Timed Exam
            </button>
          )}
          {selectedYear === '1st Year MBBS' && (
            <button
              type="button"
              onClick={() => onNavigate('firstYearBank')}
              className="px-3 py-1.5 rounded-lg border border-teal-500 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 font-semibold whitespace-nowrap shrink-0"
            >
              Subject Overview
            </button>
          )}
        </div>
      </div>

      {sectionTab === 'mcqs' && selectedYear === 'Final Year MBBS' ? (
        <FinalYearMbbsHub
          state={state}
          isPremium={isPremium}
          isOwner={isOwner}
          onStartExam={(opts) => {
            if (onStartTimedExam) {
              onStartTimedExam(opts);
            } else {
              onNavigate('mcqs');
            }
          }}
          onRecordAnswer={onRecordAnswer}
          onToggleBookmarkMcq={onToggleBookmarkMcq}
          onOpenMcq={onOpenMcq}
          onReportMcq={onReportMcq}
          onNavigate={onNavigate}
        />
      ) : sectionTab === 'mcqs' ? (
        <section className="space-y-5" aria-label={`${selectedYear} Saved MCQs`}>
          {/* Filter & Start Practice Controls */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {selectedYear} — Saved MCQ Practice
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {yearDisplayCount.toLocaleString()} verified saved MCQs ·{' '}
                  <strong>{filteredYearMcqs.length.toLocaleString()}</strong> match current filters
                  {sessionStats.answered > 0 && (
                    <>
                      {' '}
                      · Session score:{' '}
                      <strong className="text-teal-700 dark:text-teal-400">
                        {sessionStats.correct}/{sessionStats.answered} (
                        {Math.round((sessionStats.correct / sessionStats.answered) * 100)}%)
                      </strong>
                    </>
                  )}
                  {!isPremium && (
                    <>
                      {' '}
                      · Free daily quota:{' '}
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {quota.remaining}/{quota.limit}
                      </strong>{' '}
                      remaining
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isPremium && (
                  <button
                    type="button"
                    onClick={() => onNavigate('subscriptions')}
                    className="px-3.5 py-2 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Upgrade for Unlimited
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleStartPractice(true)}
                  disabled={filteredYearMcqs.length === 0}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-teal-500 disabled:opacity-40 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Randomize Practice
                </button>
                {onStartTimedExam && (
                  <button
                    type="button"
                    onClick={() =>
                      onStartTimedExam({
                        title: `${selectedYear}${mcqSubject !== 'All' ? ` — ${mcqSubject}` : ''} Timed Test`,
                        year: selectedYear,
                        subject: mcqSubject !== 'All' ? mcqSubject : undefined,
                        topic: mcqTopic !== 'All' ? mcqTopic : undefined,
                        difficultyLevel: mcqDiffLevel > 0 ? mcqDiffLevel : undefined,
                        count: Math.min(25, Math.max(10, filteredYearMcqs.length)),
                        minutes: 25,
                        negativeMarking: false,
                      })
                    }
                    disabled={filteredYearMcqs.length === 0}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Timed Exam (25 Qs)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleStartPractice(false)}
                  disabled={filteredYearMcqs.length === 0}
                  className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  Start Practice
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label
                  htmlFor="mbbs-mcq-subject"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Subject
                </label>
                <select
                  id="mbbs-mcq-subject"
                  aria-label="Subject selection"
                  value={mcqSubject}
                  onChange={(e) => {
                    setMcqSubject(e.target.value);
                    setMcqTopic('All');
                    setPracticeIndex(0);
                    setSelectedOption(null);
                    setSubmitted(false);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                >
                  {mcqSubjectOptions.map((subj) => {
                    const count =
                      subj === 'All'
                        ? yearDisplayCount
                        : liveYearStats?.bySubject.find((s) => s.subject === subj)?.published ??
                          yearSavedMcqs.filter((m) => matchesMbbsSubjectFilter(m, subj)).length;
                    return (
                      <option key={subj} value={subj}>
                        {subj === 'All' ? `All ${selectedYear} Subjects (${count.toLocaleString()})` : `${subj} (${count.toLocaleString()})`}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label
                  htmlFor="mbbs-mcq-topic"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Topic
                </label>
                <select
                  id="mbbs-mcq-topic"
                  aria-label="Topic selection"
                  value={mcqTopic}
                  onChange={(e) => {
                    setMcqTopic(e.target.value);
                    setPracticeIndex(0);
                    setSelectedOption(null);
                    setSubmitted(false);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                >
                  {topicOptions.map((t) => (
                    <option key={t} value={t}>
                      {t === 'All' ? 'All Topics' : t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="mbbs-mcq-difficulty"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Difficulty
                </label>
                <select
                  id="mbbs-mcq-difficulty"
                  aria-label="Difficulty selection"
                  value={mcqDiffLevel}
                  onChange={(e) => {
                    setMcqDiffLevel(Number(e.target.value));
                    setPracticeIndex(0);
                    setSelectedOption(null);
                    setSubmitted(false);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                >
                  <option value={0}>All Difficulties</option>
                  <option value={1}>Easy (Level 1)</option>
                  <option value={2}>Moderate (Level 2)</option>
                  <option value={3}>Difficult (Level 3)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="mbbs-mcq-search"
                  className="block font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Keyword Search
                </label>
                <input
                  id="mbbs-mcq-search"
                  type="text"
                  aria-label="Search year MCQs"
                  value={mcqSearch}
                  onChange={(e) => {
                    setMcqSearch(e.target.value);
                    setPracticeIndex(0);
                    setSelectedOption(null);
                    setSubmitted(false);
                  }}
                  placeholder="Search question, topic, objective..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs pt-1">
              <button
                type="button"
                onClick={() => {
                  setBookmarkedOnly((v) => !v);
                  setPracticeIndex(0);
                  setSelectedOption(null);
                  setSubmitted(false);
                }}
                className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                  bookmarkedOnly
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-teal-600 dark:border-teal-600'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-500'
                }`}
              >
                Bookmarked Only ({state.bookmarks.mcqs.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setWrongOnly((v) => !v);
                  setPracticeIndex(0);
                  setSelectedOption(null);
                  setSubmitted(false);
                }}
                className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                  wrongOnly
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-rose-500'
                }`}
              >
                Review Incorrect ({wrongMcqIds.size})
              </button>
              {(mcqSubject !== 'All' ||
                mcqTopic !== 'All' ||
                mcqDiffLevel > 0 ||
                bookmarkedOnly ||
                wrongOnly ||
                mcqSearch.trim() !== '') && (
                <button
                  type="button"
                  onClick={() => {
                    setMcqSubject('All');
                    setMcqTopic('All');
                    setMcqDiffLevel(0);
                    setMcqSearch('');
                    setBookmarkedOnly(false);
                    setWrongOnly(false);
                    setPracticeIndex(0);
                    setSelectedOption(null);
                    setSubmitted(false);
                  }}
                  className="px-2.5 py-1.5 text-teal-700 dark:text-teal-400 hover:underline font-semibold"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>

          {/* Clickable Year MCQ Cards Grid */}
          {filteredYearMcqs.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {selectedYear} MCQ Browser — Click any card to open full view
                </span>
                <span className="font-mono tabular-nums">
                  Showing {filteredYearMcqs.slice(0, 12).length} of {filteredYearMcqs.length.toLocaleString()}
                </span>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {filteredYearMcqs.slice(0, 12).map((m, i) => {
                  const isSelected = currentMcq?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-mcq-id={m.id}
                      onClick={() => {
                        setPracticeIndex(i);
                        setSelectedOption(null);
                        setSubmitted(false);
                        setPracticeStarted(true);
                        onOpenMcq?.(m.id, {
                          collection: m.collection,
                          academicLevel: selectedYear,
                          subject: m.subject,
                        });
                      }}
                      className={`text-left p-2.5 rounded-lg border transition-colors ${
                        isSelected
                          ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                          : 'border-slate-200 dark:border-slate-700 hover:border-teal-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-teal-700 dark:text-teal-400 truncate">
                          {m.id}
                        </span>
                        <span className="shrink-0">{m.subject}</span>
                      </div>
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 line-clamp-2 mt-1">
                        {m.question}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Active Saved MCQ Practice Card */}
          {practiceStarted && currentMcq ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">
                    {currentMcq.id}
                  </span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="font-medium text-teal-700 dark:text-teal-400">
                    {currentMcq.subject}
                  </span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span>{currentMcq.topic}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {currentMcq.difficulty} (L{currentMcq.difficultyLevel})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {onOpenMcq && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenMcq(currentMcq.id, {
                          collection: currentMcq.collection,
                          academicLevel: selectedYear,
                          subject: currentMcq.subject,
                        })
                      }
                      className="px-2.5 py-1 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 font-semibold whitespace-nowrap shrink-0"
                    >
                      Open Full View
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleBookmarkMcq(currentMcq.id)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    {state.bookmarks.mcqs.includes(currentMcq.id) ? '★ Bookmarked' : '☆ Bookmark'}
                  </button>
                </div>
              </div>

              <h3 className="text-base sm:text-lg font-semibold leading-snug text-slate-900 dark:text-white">
                <span className="font-mono tabular-nums mr-1.5">{safePracticeIdx + 1}.</span>
                {currentMcq.question}
              </h3>

              {isCurrentLocked ? (
                <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-amber-900 dark:text-amber-200">
                    <strong>Premium MCQ Locked:</strong> Subscribe to MedSurg Pro Premium or sign in as Owner/Admin to unlock the answer key and explanation.
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('subscriptions')}
                    className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Subscribe to Premium
                  </button>
                </div>
              ) : (
                <>
              <div className="space-y-2.5">
                {currentMcq.options.map((opt, i) => {
                  let cls =
                    'border-slate-200 dark:border-slate-700 hover:border-teal-500 text-slate-800 dark:text-slate-200';
                  let statusLabel = '';
                  if (submitted) {
                    if (i === currentMcq.correctIndex) {
                      cls =
                        'border-teal-600 ring-2 ring-teal-500/30 bg-teal-50 dark:bg-teal-950/60 text-teal-950 dark:text-teal-100 font-semibold';
                      statusLabel = i === selectedOption ? 'Correct · Your choice' : 'Correct answer';
                    } else if (i === selectedOption) {
                      cls =
                        'border-rose-500 ring-2 ring-rose-500/30 bg-rose-50 dark:bg-rose-950/60 text-rose-950 dark:text-rose-100 font-semibold';
                      statusLabel = 'Incorrect · Your choice';
                    }
                  } else if (selectedOption === i) {
                    cls =
                      'border-teal-600 ring-2 ring-teal-500/25 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-white font-semibold';
                    statusLabel = 'Selected';
                  }
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        if (submitted) return;
                        setSelectedOption(i);
                      }}
                      className={`w-full text-left p-3.5 rounded-lg border text-sm transition-colors flex items-center justify-between gap-3 ${cls}`}
                    >
                      <span>
                        <span className="font-mono font-bold mr-2">{String.fromCharCode(65 + i)}.</span>
                        {opt}
                      </span>
                      {statusLabel && <span className="text-xs font-semibold shrink-0">{statusLabel}</span>}
                    </button>
                  );
                })}
              </div>

              {!submitted && (
                quota.exhausted ? (
                  <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-amber-900 dark:text-amber-200">
                      <strong>Daily Free Limit Reached ({quota.limit}/{quota.limit} MCQs):</strong> Upgrade to
                      MedSurg Pro Premium via Easypaisa for unlimited daily MCQs and full mock exams.
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('subscriptions')}
                      className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      Subscribe to Premium
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedOption !== null
                        ? `Option ${String.fromCharCode(65 + selectedOption)} selected — click Submit Answer to check.`
                        : 'Select an option (A–D) then click Submit Answer.'}
                    </span>
                    <button
                      type="button"
                      disabled={selectedOption === null}
                      onClick={handleSubmitAnswer}
                      className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
                    >
                      Submit Answer
                    </button>
                  </div>
                )
              )}

              {submitted && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5 text-sm">
                  <div
                    className={`font-bold ${
                      selectedOption === currentMcq.correctIndex
                        ? 'text-teal-700 dark:text-teal-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {selectedOption === currentMcq.correctIndex
                      ? `Correct! (${String.fromCharCode(65 + currentMcq.correctIndex)})`
                      : `Incorrect — Correct Answer is ${String.fromCharCode(65 + currentMcq.correctIndex)}`}
                  </div>
                  <p className="text-slate-700 dark:text-slate-200">{currentMcq.explanation}</p>
                  {currentMcq.learningObjective && (
                    <div className="p-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200">
                      <strong>Learning Objective:</strong> {currentMcq.learningObjective}
                    </div>
                  )}
                  {currentMcq.incorrectExplanations.length > 0 && (
                    <>
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 pt-1">
                        Why Other Options Are Incorrect
                      </div>
                      <ul className="list-disc pl-5 text-xs space-y-1 text-slate-600 dark:text-slate-300">
                        {currentMcq.incorrectExplanations.map((ex, i) =>
                          i !== currentMcq.correctIndex ? (
                            <li key={i}>
                              <strong>{String.fromCharCode(65 + i)}:</strong> {ex}
                            </li>
                          ) : null
                        )}
                      </ul>
                    </>
                  )}
                  {currentMcq.pearl && (
                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                      <strong>Exam Pearl:</strong> {currentMcq.pearl}
                    </div>
                  )}
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Reference: <em>{currentMcq.reference}</em>
                  </div>
                </div>
              )}
                </>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={safePracticeIdx === 0}
                  onClick={() => {
                    setPracticeIndex((i) => Math.max(0, i - 1));
                    setSelectedOption(null);
                    setSubmitted(false);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm disabled:opacity-40"
                >
                  Previous Question
                </button>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {safePracticeIdx + 1} / {filteredYearMcqs.length}
                </span>
                <button
                  type="button"
                  disabled={safePracticeIdx >= filteredYearMcqs.length - 1}
                  onClick={() => {
                    setPracticeIndex((i) => Math.min(filteredYearMcqs.length - 1, i + 1));
                    setSelectedOption(null);
                    setSubmitted(false);
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-sm disabled:opacity-40"
                >
                  Next Question
                </button>
              </div>
            </div>
          ) : loadingYearMcqs ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading verified {selectedYear} MCQs...
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3 text-sm text-slate-500 dark:text-slate-400">
              <p>No saved MCQs match the selected Subject, Topic, and Difficulty filters.</p>
              <button
                type="button"
                onClick={() => {
                  setMcqSubject('All');
                  setMcqTopic('All');
                  setMcqDiffLevel(0);
                  setMcqSearch('');
                  setBookmarkedOnly(false);
                  setWrongOnly(false);
                  setPracticeIndex(0);
                  setSelectedOption(null);
                  setSubmitted(false);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold"
              >
                Reset Filters
              </button>
            </div>
          )}
        </section>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Subject Sidebar */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-2 pb-1">
              {selectedYear} Subjects
            </div>
            {subjects.map((subj) => {
              const count = (state.topics[subj] || []).length;
              const mcqCount =
                liveYearStats?.bySubject.find((s) => s.subject === subj)?.published ??
                yearSavedMcqs.filter((m) => matchesMbbsSubjectFilter(m, subj)).length;
              const active = activeSubject === subj;
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => onSelectSubject(subj)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg text-sm flex items-center justify-between transition-colors ${
                    active
                      ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate">{subj}</span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {count} {count === 1 ? 'topic' : 'topics'} · {mcqCount.toLocaleString()} MCQs
                  </span>
                </button>
              );
            })}
          </div>

          {/* Topic Content Area */}
          <div className="lg:col-span-8 space-y-5">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{activeSubject}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Review curated high-yield notes or launch targeted subject MCQs and AI tutoring.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMcqSubject(activeSubject);
                    setMcqTopic('All');
                    setMcqDiffLevel(0);
                    setPracticeIndex(0);
                    setSelectedOption(null);
                    setSubmitted(false);
                    setPracticeStarted(true);
                    setSectionTab('mcqs');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Practice {activeSubject} MCQs
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAskAiForSubject(`Explain key high-yield concepts in ${activeSubject} for ${selectedYear}`)
                  }
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Ask AI Tutor
                </button>
              </div>
            </div>

            {topicList.length > 0 ? (
              topicList.map((t) => {
                const saved = state.bookmarks.topics.includes(t.id);
                return (
                  <article
                    key={t.id}
                    className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-bold text-slate-900 dark:text-teal-300">{t.title}</h3>
                      <button
                        type="button"
                        onClick={() => onToggleBookmarkTopic(t.id)}
                        className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        {saved ? '★ Saved' : '☆ Bookmark'}
                      </button>
                    </div>

                    <div className="p-4 rounded-lg bg-teal-50/60 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900">
                      <div className="text-xs font-semibold text-teal-800 dark:text-teal-300 mb-1.5">
                        High-Yield Exam Points
                      </div>
                      <ul className="list-disc pl-5 text-sm space-y-1 text-slate-800 dark:text-slate-200">
                        {t.highYield.map((h, i) => (
                          <li key={i}>{h}</li>
                        ))}
                      </ul>
                    </div>

                    {t.diagramType === 'brachial' && <BrachialPlexusInteractiveDiagram />}

                    <div>
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Detailed Notes
                      </div>
                      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">{t.notes}</p>
                    </div>

                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <div className="text-xs font-semibold text-slate-700 dark:text-teal-300 mb-1">
                        Clinical Scenario
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-200">{t.clinicalScenario}</p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
                      <span>
                        Reference: <em>{t.source}</em>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const hasExactTopic = yearSavedMcqs.some(
                            (m) => matchesMbbsSubjectFilter(m, activeSubject) && m.topic === t.title
                          );
                          setMcqSubject(activeSubject);
                          setMcqTopic(hasExactTopic ? t.title : 'All');
                          setMcqDiffLevel(0);
                          setPracticeIndex(0);
                          setSelectedOption(null);
                          setSubmitted(false);
                          setPracticeStarted(true);
                          setSectionTab('mcqs');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold whitespace-nowrap shrink-0"
                      >
                        Practice Topic MCQs
                      </button>
                    </div>
                  </article>
                );
              })
            ) : (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No curated topic notes added for <strong>{activeSubject}</strong> yet. Use the AI Tutor to generate
                  structured study notes or practice subject MCQs.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onAskAiForSubject(`Generate a structured high-yield study guide for ${activeSubject} (${selectedYear})`)
                  }
                  className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                >
                  Generate {activeSubject} Study Guide with AI Tutor
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
