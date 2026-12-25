import React from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  ClipboardList,
  GraduationCap,
  Hospital,
  Layers,
  Plus,
} from 'lucide-react';
import type { AppState, BankStatsResponse, NavTab } from '../types/medical';
import type { ComputedStats } from '../utils/medicalEngine';

interface HomeViewProps {
  state: AppState;
  stats: ComputedStats;
  bankStats?: BankStatsResponse | null;
  onNavigate: (tab: NavTab) => void;
  onOpenAddQuestion?: (mode: 'mcq' | 'oneliner') => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  state,
  stats,
  bankStats,
  onNavigate,
  onOpenAddQuestion,
}) => {
  const dailyTarget = state.user.dailyTarget || 20;
  const targetPct = Math.min(100, Math.round((stats.todayAnswers / dailyTarget) * 100));

  const publishedMcqsCount =
    bankStats?.mcqs.published ??
    state.mcqs.filter((m) => (!m.status || m.status === 'published') && m.bankSource !== 'sample').length;
  const publishedOneLinersCount =
    bankStats?.oneLiners.published ??
    state.oneLiners.filter((o) => (!o.status || o.status === 'published') && o.bankSource !== 'sample').length;
  const totalMcqsInDb = bankStats?.mcqs.total ?? publishedMcqsCount;
  const totalOneLinersInDb = bankStats?.oneLiners.total ?? publishedOneLinersCount;
  const combinedTotal = totalMcqsInDb + totalOneLinersInDb;
  const firstYearSavedCount =
    bankStats?.firstYearMbbs.published ??
    state.mcqs.filter(
      (m) => m.academicLevel === '1st Year MBBS' && (!m.status || m.status === 'published') && m.bankSource !== 'sample'
    ).length;

  const mbbs10kSavedCount =
    bankStats?.mbbs10k?.publishedTotal ??
    state.mcqs.filter(
      (m) =>
        ['1st Year MBBS', '2nd Year MBBS', '3rd Year MBBS', '4th Year MBBS', 'Final Year MBBS'].includes(
          m.academicLevel
        ) &&
        (!m.status || m.status === 'published') &&
        m.bankSource !== 'sample'
    ).length;

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="rounded-xl bg-slate-900 dark:bg-slate-900 text-white p-6 sm:p-8 border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="text-xs font-medium text-[#f2b830] tracking-wide">
              <span>{state.user.level}</span>
              <span className="mx-2 text-[#6cbac0]" aria-hidden="true">·</span>
              <span>{state.user.plan} Plan</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              Welcome{state.user.loggedIn ? `, ${state.user.name}` : ' to MedSurg Pro'}
            </h1>
            <p className="text-slate-200 text-sm sm:text-base leading-relaxed">
              Structured medical education and exam preparation from 1st-Year MBBS to FCPS Part 1,
              Postgraduate Residency, and specialist Viva assessments.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('mcqs')}
                className="px-4 py-2 rounded-lg bg-[#f2b830] hover:bg-[#e0a51e] text-[#08363b] font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
              >
                Start MCQ Practice
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ai')}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm border border-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                Open AI Tutor
              </button>
              <button
                type="button"
                onClick={() => onNavigate('fcps1OneLiners')}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm border border-slate-700 transition-colors whitespace-nowrap shrink-0"
              >
                FCPS-1 One-Liners
              </button>
              <button
                type="button"
                onClick={() => onNavigate('focus')}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-teal-300 font-semibold text-sm border border-teal-700/60 transition-colors whitespace-nowrap shrink-0"
              >
                Focus &amp; Study Rooms
              </button>
            </div>
          </div>

          <div className="bg-slate-800/80 rounded-xl p-5 min-w-[240px] border border-slate-700">
            <div className="text-xs font-medium text-slate-400">Daily Study Target</div>
            <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
              <span className="text-3xl font-bold font-mono text-white">{stats.todayAnswers}</span>
              <span className="text-sm text-slate-300">/ {dailyTarget} MCQs today</span>
            </div>
            <div className="w-full h-2 bg-slate-700 rounded-full mt-3 overflow-hidden">
              <div
                className="h-full bg-[#f2b830] rounded-full transition-all"
                style={{ width: `${targetPct}%` }}
              />
            </div>
            <div className="mt-2.5 text-xs text-slate-300 tabular-nums">
              Active Study Days: <strong className="text-white font-mono">{stats.streakDays}</strong>
            </div>
          </div>
        </div>
      </section>

      {/* Live Question Bank Totals + Direct Add Actions */}
      <section className="grid sm:grid-cols-3 gap-4" aria-label="Question Bank Totals">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Verified Saved Questions (MCQs + One-Liners)
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums mt-1.5 text-slate-900 dark:text-white">
              {combinedTotal.toLocaleString()}{' '}
              <span className="text-xs font-normal text-slate-400">available</span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
              {totalMcqsInDb.toLocaleString()} MCQs + {totalOneLinersInDb.toLocaleString()} One-Liners in DB
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline text-left whitespace-nowrap shrink-0"
          >
            <span>Manage Question Bank</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Saved MCQs (200k Bank)</div>
            <div className="text-2xl font-bold font-mono tabular-nums mt-1.5 text-slate-900 dark:text-white">
              {totalMcqsInDb.toLocaleString()}{' '}
              <span className="text-xs font-normal text-slate-400">saved</span>
            </div>
            <div className="text-xs text-teal-700 dark:text-teal-400 mt-1 tabular-nums">
              {bankStats?.expansion200k
                ? `Base ${bankStats.expansion200k.existingActual.toLocaleString()} + ${bankStats.expansion200k.fiveOptionCount.toLocaleString()} 5-Opt (A–E)`
                : `Published: ${publishedMcqsCount.toLocaleString()} MCQs`}
            </div>
          </div>
          {onOpenAddQuestion && (
            <button
              type="button"
              onClick={() => onOpenAddQuestion('mcq')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add MCQ</span>
            </button>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Saved One-Liners</div>
            <div className="text-2xl font-bold font-mono tabular-nums mt-1.5 text-slate-900 dark:text-white">
              {totalOneLinersInDb.toLocaleString()}{' '}
              <span className="text-xs font-normal text-slate-400">saved</span>
            </div>
            <div className="text-xs text-teal-700 dark:text-teal-400 mt-1 tabular-nums">
              Published: {publishedOneLinersCount.toLocaleString()} One-Liners
            </div>
          </div>
          {onOpenAddQuestion ? (
            <button
              type="button"
              onClick={() => onOpenAddQuestion('oneliner')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add One-Liner</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('fcps1OneLiners')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <span>FCPS-1 10k</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* Dedicated KMU MBBS + 200,000 All-Level Verified MCQ Bank Callout */}
      <section className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-teal-500/40 dark:border-teal-700/60 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-teal-700 dark:text-teal-400 uppercase tracking-wide flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>KMU · UHS · CPSP · 11 Academic Levels (4-Opt &amp; 5-Opt A–E)</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Combined {totalMcqsInDb.toLocaleString()}-MCQ Question Bank · Includes {mbbs10kSavedCount.toLocaleString()} MBBS MCQs
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            Live database:{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {totalMcqsInDb.toLocaleString()}
            </strong>{' '}
            published MCQs across 1st–Final Year MBBS ({firstYearSavedCount.toLocaleString()} in 1st Year), House Officer,
            FCPS Part 1 &amp; 2, PG Surgery, PG Medicine &amp; Allied Specialties with A–E rationales &amp; exam simulations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('mcqs')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <span>Open 200k MCQ Engine</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('mbbs')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-teal-500 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <span>MBBS Years</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('firstYearBank')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-teal-500 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <span>1st Year Overview</span>
          </button>
        </div>
      </section>

      {/* Learner Progress KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">MCQs Attempted</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1.5 text-slate-900 dark:text-white">
            {stats.totalAttempted}
          </div>
          <div className="text-xs text-teal-700 dark:text-teal-400 mt-1 tabular-nums">
            Live DB: {publishedMcqsCount} MCQs · {publishedOneLinersCount} One-Liners
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall Accuracy</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1.5 text-slate-900 dark:text-white">
            {stats.accuracy}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {stats.correctCount} correct · {stats.incorrectCount} wrong
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Bookmarked Items</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1.5 text-slate-900 dark:text-white">
            {state.bookmarks.mcqs.length + state.bookmarks.oneLiners.length}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {state.bookmarks.mcqs.length} MCQs · {state.bookmarks.oneLiners.length} One-Liners
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Exam Attempts</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1.5 text-slate-900 dark:text-white">
            {state.examAttempts.length}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {state.notes.length} personal notes saved
          </div>
        </div>
      </section>

      {/* Four Core Educational Programs */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Educational Programs</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
            <div>
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-teal-400 flex items-center justify-center mb-3">
                <GraduationCap className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">MBBS Program</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                1st Year to Final Year MBBS — Anatomy, Physiology, Pathology, Pharmacology, Medicine, Surgery &amp; allied.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('mbbs')}
              className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline text-left"
            >
              <span>Explore MBBS Years</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
            <div>
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-teal-700 dark:text-teal-400 flex items-center justify-center mb-3">
                <BookOpenCheck className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">FCPS Part 1</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                15 FCPS Part 1 subjects, 10,000 high-yield one-liners, timed mock exams &amp; analytics.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('fcps1')}
              className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline text-left"
            >
              <span>Open FCPS Part 1</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
            <div>
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-teal-400 flex items-center justify-center mb-3">
                <Hospital className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">Postgraduate Training</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                32 Surgery &amp; Medicine specialties with long/short cases, OSCE stations, viva &amp; operative steps.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('postgrad')}
              className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline text-left"
            >
              <span>View Specialties</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
            <div>
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-teal-700 dark:text-teal-400 flex items-center justify-center mb-3">
                <ClipboardList className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">FCPS Part 2 &amp; Residency</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                CPSP/IMM preparation, clinical &amp; operative logbook tracker, viva examiner &amp; audit guidance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('postgrad')}
              className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline text-left"
            >
              <span>Open Residency Hub</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Personalized Revision Recommendations */}
      <section className="grid lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800">
          <h3 className="font-bold text-base text-slate-900 dark:text-white mb-2">
            Personalized Revision Recommendations
          </h3>
          {stats.totalAttempted === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No questions attempted yet. Complete a few MCQs in Practice or Exam mode to unlock weak-topic detection.
            </p>
          ) : stats.weakSubjects.length > 0 ? (
            <ul className="space-y-2">
              {stats.weakSubjects.map((w) => (
                <li
                  key={w.subject}
                  className="flex items-center justify-between text-sm p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800"
                >
                  <span>
                    <strong>{w.subject}</strong> · {w.total} attempted
                  </span>
                  <span className="font-bold font-mono tabular-nums text-amber-800 dark:text-amber-300">
                    {w.acc}% accuracy
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-teal-700 dark:text-teal-400">
              All attempted subjects are currently at 70% or higher accuracy.
            </p>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl p-5 border border-slate-200 dark:border-slate-800">
          <h3 className="font-bold text-base text-slate-900 dark:text-white mb-2">
            Platform Architecture &amp; Scope
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Your study progress, personal notes, bookmarks, and residency logbook persist locally, while the verified
            question bank, resumable batch generation engine, and AI Medical Tutor run against the persistent server
            database and Gemini API. Educational use only — not a substitute for clinical judgment.
          </p>
        </div>
      </section>
    </div>
  );
};
