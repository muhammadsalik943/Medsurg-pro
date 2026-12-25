import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  Layers,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
} from 'lucide-react';
import {
  FIRST_YEAR_DIFFICULTY_PLAN,
  FIRST_YEAR_MBBS_SUBJECTS,
  FIRST_YEAR_REFERENCE_BOOKS,
  normalizeFirstYearSubject,
} from '../data/firstYearMbbs';
import type { AppState, BankStatsResponse, NavTab } from '../types/medical';

interface FirstYearMegaBankViewProps {
  state: AppState;
  bankStats: BankStatsResponse | null;
  onStartPractice: (opts: {
    subject?: string;
    topic?: string;
    difficultyLevel?: number;
    bookmarkedOnly?: boolean;
    wrongOnly?: boolean;
  }) => void;
  onStartTimedExam: (opts: {
    mode: 'university' | 'random' | 'level' | 'daily' | 'subject';
    subject?: string;
    topic?: string;
    difficultyLevel?: number;
    count: number;
    minutes: number;
    title: string;
  }) => void;
  onNavigate: (tab: NavTab) => void;
}

export const FirstYearMegaBankView: React.FC<FirstYearMegaBankViewProps> = ({
  state,
  bankStats,
  onStartPractice,
  onStartTimedExam,
  onNavigate,
}) => {
  const [groupFilter, setGroupFilter] = useState<'All' | 'Anatomy' | 'Physiology' | 'Biochemistry'>('All');
  const [randomCount, setRandomCount] = useState<number>(25);
  const [selectedTopics, setSelectedTopics] = useState<Record<string, string>>({});

  const firstYearPublishedMcqs = useMemo(
    () =>
      state.mcqs.filter(
        (m) =>
          m.academicLevel === '1st Year MBBS' &&
          (!m.status || m.status === 'published') &&
          m.bankSource !== 'sample'
      ),
    [state.mcqs]
  );

  const firstYearMcqIds = useMemo(() => new Set(firstYearPublishedMcqs.map((m) => m.id)), [firstYearPublishedMcqs]);

  const firstYearAnswers = useMemo(
    () =>
      state.userAnswers.filter((a) => {
        if (firstYearMcqIds.has(a.mcqId)) return true;
        return FIRST_YEAR_MBBS_SUBJECTS.some((s) => s.subject === a.subject);
      }),
    [state.userAnswers, firstYearMcqIds]
  );

  const fyCorrect = firstYearAnswers.filter((a) => a.correct).length;
  const fyAccuracy = firstYearAnswers.length > 0 ? Math.round((fyCorrect / firstYearAnswers.length) * 100) : 0;
  const wrongFyCount = new Set(firstYearAnswers.filter((a) => !a.correct).map((a) => a.mcqId)).size;
  const bookmarkedFyCount = firstYearPublishedMcqs.filter((m) => state.bookmarks.mcqs.includes(m.id)).length;

  // Weak topics in First Year MBBS (minimum 1 attempt, sorted ascending accuracy)
  const weakTopics = useMemo(() => {
    const map: Record<string, { subject: string; topic: string; total: number; correct: number }> = {};
    for (const a of firstYearAnswers) {
      const key = `${a.subject}::${a.topic}`;
      if (!map[key]) map[key] = { subject: a.subject, topic: a.topic, total: 0, correct: 0 };
      map[key].total++;
      if (a.correct) map[key].correct++;
    }
    return Object.values(map)
      .map((t) => ({ ...t, accuracy: Math.round((t.correct / t.total) * 100) }))
      .filter((t) => t.accuracy < 75)
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 6);
  }, [firstYearAnswers]);

  const liveCountsBySubject = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of firstYearPublishedMcqs) {
      const subj = normalizeFirstYearSubject(m.subject, m.specialty);
      counts[subj] = (counts[subj] || 0) + 1;
    }
    return counts;
  }, [firstYearPublishedMcqs]);

  const fyStats = bankStats?.firstYearMbbs;
  const totalPublished = fyStats?.published ?? firstYearPublishedMcqs.length;
  const totalSavedNonRejected = fyStats?.generatedTotal ?? firstYearPublishedMcqs.length;

  const visibleSubjects = useMemo(() => {
    if (groupFilter === 'All') return FIRST_YEAR_MBBS_SUBJECTS;
    return FIRST_YEAR_MBBS_SUBJECTS.filter((s) => s.parentGroup === groupFilter);
  }, [groupFilter]);

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Hero Header */}
      <section className="rounded-xl bg-slate-900 dark:bg-slate-900 text-white p-6 sm:p-7 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold tracking-wide text-teal-300 uppercase">
            <span>First Year MBBS</span>
            <span className="mx-2 text-slate-500" aria-hidden="true">→</span>
            <span>Saved MCQ Bank</span>
            <span className="mx-2 text-slate-500" aria-hidden="true">→</span>
            <span className="font-mono tabular-nums">{totalPublished.toLocaleString()} Available Questions</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-300 hover:text-teal-200 underline whitespace-nowrap shrink-0"
          >
            <span>Manage Bank &amp; Batch Generator</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance flex items-center gap-2.5">
              <Layers className="w-6 h-6 text-teal-400 shrink-0" />
              <span>First Year MBBS Saved MCQ Bank</span>
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Original 4-option (A–D) single-best-answer MCQs across Anatomy, Physiology, and Biochemistry with
              detailed rationales for every distractor, high-yield exam pearls, and verified textbook citations.
            </p>
          </div>

          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 min-w-[270px] space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>Verified Database Bank</span>
              <span className="font-mono tabular-nums text-teal-300">12 Subjects</span>
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums flex items-baseline gap-2">
              <span>{totalPublished.toLocaleString()}</span>
              <span className="text-xs font-sans font-normal text-slate-300">published MCQs available</span>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-400">
              {totalSavedNonRejected.toLocaleString()} total verified records saved in DB
            </div>
            <div className="text-xs text-slate-400 tabular-nums pt-1">
              My 1st Year Accuracy: <strong className="text-white font-mono">{fyAccuracy}%</strong> ·{' '}
              {firstYearAnswers.length} answered
            </div>
          </div>
        </div>
      </section>

      {/* Quick Exam & Practice Launchers */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="First Year Exam Modes">
        <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 dark:text-teal-400">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Timed University Simulation</span>
            </div>
            <h2 className="font-bold text-base text-slate-900 dark:text-white mt-1.5">
              University Professional Exam
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Balanced timed paper pulling across Anatomy, Physiology &amp; Biochemistry in the 1st Year bank.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onStartTimedExam({
                mode: 'university',
                count: Math.min(45, Math.max(10, firstYearPublishedMcqs.length)),
                minutes: 45,
                title: '1st Year MBBS University Professional Simulation',
              })
            }
            className="w-full px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Start Prof Simulation
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 dark:text-teal-400">
              <Shuffle className="w-4 h-4 shrink-0" />
              <span>Randomized Practice Test</span>
            </div>
            <h2 className="font-bold text-base text-slate-900 dark:text-white mt-1.5">
              Random 1st Year MCQ Test
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Sample a mixed timed set across all 12 First Year subjects from the live server database.
            </p>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <select
              aria-label="Random MCQ test count"
              value={randomCount}
              onChange={(e) => setRandomCount(Number(e.target.value))}
              className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono tabular-nums shrink-0"
            >
              <option value={10}>10 Qs</option>
              <option value={25}>25 Qs</option>
              <option value={50}>50 Qs</option>
              <option value={100}>100 Qs</option>
            </select>
            <button
              type="button"
              onClick={() =>
                onStartTimedExam({
                  mode: 'random',
                  count: randomCount,
                  minutes: randomCount,
                  title: `1st Year MBBS Random Test (${randomCount} Qs)`,
                })
              }
              className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap truncate"
            >
              Start Test
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
              <Flame className="w-4 h-4 shrink-0" />
              <span>Daily Consistency</span>
            </div>
            <h2 className="font-bold text-base text-slate-900 dark:text-white mt-1.5">
              Daily 1st Year MCQ Challenge
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              10 curated high-yield First Year MCQs weighted toward university clinical mechanisms.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onStartTimedExam({
                mode: 'daily',
                count: 10,
                minutes: 12,
                title: '1st Year MBBS Daily MCQ Challenge',
              })
            }
            className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-teal-500 text-slate-900 dark:text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Take Daily Challenge
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <RefreshCw className="w-4 h-4 shrink-0" />
              <span>Targeted Revision</span>
            </div>
            <h2 className="font-bold text-base text-slate-900 dark:text-white mt-1.5">
              Mistakes &amp; Bookmarks
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
              {wrongFyCount} incorrect MCQs · {bookmarkedFyCount} bookmarked for rapid review.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onStartPractice({ wrongOnly: true })}
              className="flex-1 px-2.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Revise Wrong
            </button>
            <button
              type="button"
              onClick={() => onStartPractice({ bookmarkedOnly: true })}
              className="flex-1 px-2.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Bookmarks
            </button>
          </div>
        </div>
      </section>

      {/* Four Difficulty Tiers */}
      <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-teal-600" />
              <span>Level-Wise Examinations (Target Split: 25% / 35% / 25% / 15%)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Practice or launch a timed exam calibrated to each university difficulty tier.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {FIRST_YEAR_DIFFICULTY_PLAN.map((d) => {
            const liveRow = fyStats?.byDifficulty.find((x) => x.level === d.level);
            const livePublished =
              liveRow?.published ??
              firstYearPublishedMcqs.filter((m) => m.difficultyLevel === d.level).length;
            const liveActual = liveRow?.actual ?? livePublished;
            return (
              <div
                key={d.level}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-teal-700 dark:text-teal-400">
                      Level {d.level} · {d.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {livePublished} available
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{d.description}</p>
                  <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 pt-1">
                    <strong>{livePublished}</strong> published · {liveActual} saved
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onStartPractice({ difficultyLevel: d.level })}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 hover:border-teal-500 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Practice L{d.level}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onStartTimedExam({
                        mode: 'level',
                        difficultyLevel: d.level,
                        count: 15,
                        minutes: 15,
                        title: `1st Year Level ${d.level} (${d.label}) Exam`,
                      })
                    }
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Timed Exam
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 12 Core Subject Allocations + Topic-Wise Practice */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Subject &amp; Topic-Wise Saved MCQ Bank
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              12 core First Year MBBS subjects · {totalPublished.toLocaleString()} verified published MCQs currently saved in database.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(['All', 'Anatomy', 'Physiology', 'Biochemistry'] as const).map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => setGroupFilter(grp)}
                className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap shrink-0 ${
                  groupFilter === grp
                    ? 'bg-slate-900 text-white dark:bg-teal-600'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {grp}
              </button>
            ))}
          </div>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleSubjects.map((spec) => {
            const subStats = fyStats?.bySubject[spec.subject];
            const publishedCount = subStats?.published ?? liveCountsBySubject[spec.subject] ?? 0;
            const generatedCount = subStats?.generated ?? publishedCount;
            const selectedTopic = selectedTopics[spec.subject] || 'All';

            return (
              <article
                key={spec.subject}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                        {spec.parentGroup}
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">{spec.subject}</h3>
                    </div>
                    <div className="text-right font-mono tabular-nums text-xs">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {publishedCount.toLocaleString()} available
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {generatedCount.toLocaleString()} saved
                      </div>
                    </div>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Refs: <em>{spec.references.join(' · ')}</em>
                  </div>

                  <div>
                    <label
                      htmlFor={`topic-select-${spec.subject}`}
                      className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Topic-Wise Filter ({spec.topics.length} syllabus units)
                    </label>
                    <select
                      id={`topic-select-${spec.subject}`}
                      value={selectedTopic}
                      onChange={(e) =>
                        setSelectedTopics((prev) => ({ ...prev, [spec.subject]: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    >
                      <option value="All">All {spec.subject} Topics</option>
                      {spec.topics.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onStartPractice({
                        subject: spec.subject,
                        topic: selectedTopic === 'All' ? undefined : selectedTopic,
                      })
                    }
                    className="flex-1 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Practice MCQs
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onStartTimedExam({
                        mode: 'subject',
                        subject: spec.subject,
                        topic: selectedTopic === 'All' ? undefined : selectedTopic,
                        count: 15,
                        minutes: 15,
                        title: `${spec.subject}${selectedTopic !== 'All' ? ` (${selectedTopic})` : ''} Test`,
                      })
                    }
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-teal-500 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Timed Test
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Weak-Topic Analysis & Approved Textbooks */}
      <section className="grid lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-600" />
            <span>Weak-Topic Analysis (1st Year MBBS)</span>
          </h2>
          {firstYearAnswers.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Answer First Year MBBS MCQs in Practice or Timed Exam mode to populate topic-by-topic accuracy and
              remediation priorities here.
            </p>
          ) : weakTopics.length === 0 ? (
            <p className="text-xs text-teal-700 dark:text-teal-400">
              Strong performance: all attempted 1st Year topics are at 75% accuracy or higher.
            </p>
          ) : (
            <ul className="space-y-2">
              {weakTopics.map((wt) => (
                <li
                  key={`${wt.subject}-${wt.topic}`}
                  className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{wt.topic}</div>
                    <div className="text-slate-600 dark:text-slate-400">
                      {wt.subject} · {wt.total} attempted
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-bold tabular-nums text-amber-800 dark:text-amber-300">
                      {wt.accuracy}%
                    </span>
                    <button
                      type="button"
                      onClick={() => onStartPractice({ subject: wt.subject, topic: wt.topic })}
                      className="px-2.5 py-1 rounded bg-slate-900 dark:bg-teal-600 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      Revise
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-teal-600" />
            <span>Verified First Year MBBS Reference Textbooks</span>
          </h2>
          <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <div>
              <strong className="text-slate-900 dark:text-white">Anatomy, Histology &amp; Embryology:</strong>{' '}
              {FIRST_YEAR_REFERENCE_BOOKS.ANATOMY.join(', ')}
            </div>
            <div>
              <strong className="text-slate-900 dark:text-white">Physiology:</strong>{' '}
              {FIRST_YEAR_REFERENCE_BOOKS.PHYSIOLOGY.join(', ')}
            </div>
            <div>
              <strong className="text-slate-900 dark:text-white">Biochemistry &amp; Genetics:</strong>{' '}
              {FIRST_YEAR_REFERENCE_BOOKS.BIOCHEMISTRY.join(', ')}
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All MCQs strictly follow a 4-option (A–D) single-best-answer structure, cite approved standard textbooks
            without fabricated page numbers, and store only deduplicated verified items.
          </p>
        </div>
      </section>
    </div>
  );
};
