import React, { useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { DEFAULT_CURRICULUM } from '../data/curriculum';
import { FCPS1_ONELINER_SUBJECTS, FCPS1_ONELINER_TARGET_TOTAL } from '../data/fcps1OneLinerPlan';
import { matchesSubjectFilter } from '../data/firstYearMbbs';
import type {
  AppState,
  BankStatsResponse,
  Fcps1OneLinerBankStats,
  Fcps1OneLinerChallengeAttempt,
  Fcps1OneLinerProgressState,
  LogbookEntry,
  McqItem,
  NavTab,
  OneLinerItem,
} from '../types/medical';
import type { ComputedStats } from '../utils/medicalEngine';
import { Fcps1OneLinerBankView } from './Fcps1OneLinerBankView';

interface InlinePracticeProps {
  title: string;
  academicLevel: string;
  subjectOptionsSeed: string[];
  fallbackMcqs: McqItem[];
  bookmarkedIds: string[];
  onRecordAnswer: (mcq: McqItem, selectedIndex: number) => void;
  onToggleBookmarkMcq: (mcqId: string) => void;
  onOpenMcq?: (mcqId: string, ctx?: { collection?: string; academicLevel?: string; subject?: string }) => void;
}

const InlineSectionMcqPractice: React.FC<InlinePracticeProps> = ({
  title,
  academicLevel,
  subjectOptionsSeed,
  fallbackMcqs,
  bookmarkedIds,
  onRecordAnswer,
  onToggleBookmarkMcq,
  onOpenMcq,
}) => {
  const [selectedSubject, setSelectedSubject] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDiff, setSelectedDiff] = useState(0);
  const [page, setPage] = useState(1);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const [serverItems, setServerItems] = useState<McqItem[]>([]);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [serverTotalPages, setServerTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPage(1);
    setIdx(0);
    setPicked(null);
    setSubmitted(false);
  }, [academicLevel, selectedSubject, selectedDiff, searchTerm]);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({
      type: 'mcq',
      status: 'published',
      academicLevel,
      page: String(page),
      pageSize: '25',
    });
    if (selectedSubject !== 'All') qs.set('subject', selectedSubject);
    if (selectedDiff > 0) qs.set('difficultyLevel', String(selectedDiff));
    if (searchTerm.trim()) qs.set('q', searchTerm.trim());

    setLoading(true);
    void fetch(`/api/bank/questions?${qs.toString()}`, { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const rows = Array.isArray(data.items)
          ? data.items.map((r: { item: McqItem }) => r.item).filter(Boolean)
          : [];
        setServerItems(rows);
        setServerTotal(Number(data.total ?? rows.length));
        setServerTotalPages(Math.max(1, Number(data.totalPages ?? 1)));
      })
      .catch(() => {
        /* retain fallback seamlessly */
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [academicLevel, selectedSubject, selectedDiff, searchTerm, page]);

  const subjectOptions = useMemo(
    () =>
      [
        'All',
        ...Array.from(new Set([...subjectOptionsSeed, ...fallbackMcqs.map((m) => m.subject)])).sort(),
      ],
    [subjectOptionsSeed, fallbackMcqs]
  );

  const activeItems = useMemo(() => {
    if (serverTotal !== null) return serverItems;
    return fallbackMcqs.filter((m) => {
      if (!matchesSubjectFilter(m, selectedSubject)) return false;
      if (selectedDiff > 0 && m.difficultyLevel !== selectedDiff) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        if (!`${m.id} ${m.question} ${m.topic} ${m.subject}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [serverTotal, serverItems, fallbackMcqs, selectedSubject, selectedDiff, searchTerm]);

  const totalMatched = serverTotal ?? activeItems.length;
  const safeIdx = activeItems.length === 0 ? 0 : Math.min(idx, activeItems.length - 1);
  const current = activeItems[safeIdx];
  const isCurrentLocked = Boolean(current?.accessLocked || (current && current.correctIndex < 0));
  const globalNumber = (page - 1) * 25 + safeIdx + 1;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {loading ? 'Loading from DB...' : `${totalMatched.toLocaleString()} Saved MCQs in DB`}
          </span>
        </div>
        <div className="grid sm:grid-cols-3 gap-2.5 text-xs">
          <select
            aria-label="Filter section MCQs by subject"
            value={selectedSubject}
            onChange={(e) => {
              setSelectedSubject(e.target.value);
              setIdx(0);
              setPicked(null);
              setSubmitted(false);
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            {subjectOptions.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All Subjects' : s}
              </option>
            ))}
          </select>
          <input
            type="text"
            aria-label="Search section MCQs"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search stem, topic, ID..."
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-slate-900 dark:text-slate-100"
          />
          <select
            aria-label="Filter section MCQs by difficulty"
            value={selectedDiff}
            onChange={(e) => {
              setSelectedDiff(Number(e.target.value));
              setIdx(0);
              setPicked(null);
              setSubmitted(false);
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            <option value={0}>All Difficulties (L1–L4)</option>
            <option value={1}>Level 1 — Easy / Basic</option>
            <option value={2}>Level 2 — Moderate / Intermediate</option>
            <option value={3}>Level 3 — Difficult / Advanced</option>
            <option value={4}>Level 4 — Very Difficult / Expert</option>
          </select>
        </div>
      </div>

      {activeItems.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {academicLevel} MCQ Browser — Click any card to open full view
            </span>
            <span className="font-mono tabular-nums">
              Showing {activeItems.slice(0, 12).length} of {totalMatched.toLocaleString()}
            </span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {activeItems.slice(0, 12).map((m, i) => {
              const isSelected = current?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-mcq-id={m.id}
                  onClick={() => {
                    setIdx(i);
                    setPicked(null);
                    setSubmitted(false);
                    onOpenMcq?.(m.id, {
                      collection: m.collection,
                      academicLevel: m.academicLevel,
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

      {current ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <div>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">{current.id}</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span className="text-teal-700 dark:text-teal-400 font-semibold">{current.subject}</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span>{current.topic}</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span>Level {current.difficultyLevel}</span>
            </div>
            <div className="flex items-center gap-2">
              {onOpenMcq && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenMcq(current.id, {
                      collection: current.collection,
                      academicLevel: current.academicLevel,
                      subject: current.subject,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 font-semibold whitespace-nowrap shrink-0"
                >
                  Open Full View
                </button>
              )}
              <button
                type="button"
                onClick={() => onToggleBookmarkMcq(current.id)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {bookmarkedIds.includes(current.id) ? '★ Bookmarked' : '☆ Bookmark'}
              </button>
            </div>
          </div>

          <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            <span className="font-mono tabular-nums mr-1.5">{globalNumber.toLocaleString()}.</span>
            {current.question}
          </h3>

          {isCurrentLocked ? (
            <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              This question is part of the Premium bank. Subscribe to MedSurg Pro Premium or sign in as Owner/Admin to unlock the answer key and explanation.
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                {current.options.map((opt, i) => {
                  let cls =
                    'border-slate-200 dark:border-slate-700 hover:border-teal-500 text-slate-800 dark:text-slate-200';
                  if (submitted) {
                    if (i === current.correctIndex) {
                      cls =
                        'border-teal-600 ring-2 ring-teal-500/30 bg-teal-50 dark:bg-teal-950/60 text-teal-950 dark:text-teal-100 font-semibold';
                    } else if (i === picked) {
                      cls =
                        'border-rose-500 ring-2 ring-rose-500/30 bg-rose-50 dark:bg-rose-950/60 text-rose-950 dark:text-rose-100 font-semibold';
                    }
                  } else if (picked === i) {
                    cls =
                      'border-teal-600 ring-2 ring-teal-500/25 bg-teal-50/70 dark:bg-teal-950/40 font-semibold';
                  }
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        if (!submitted) setPicked(i);
                      }}
                      className={`w-full text-left p-3.5 rounded-lg border text-sm transition-colors ${cls}`}
                    >
                      <span className="font-mono font-bold mr-2">{String.fromCharCode(65 + i)}.</span>
                      {opt}
                    </button>
                  );
                })}
              </div>

              {!submitted && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={picked === null}
                    onClick={() => {
                      if (picked === null || isCurrentLocked) return;
                      setSubmitted(true);
                      onRecordAnswer(current, picked);
                    }}
                    className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold"
                  >
                    Submit Answer
                  </button>
                </div>
              )}

              {submitted && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-sm">
                  <div
                    className={`font-bold ${
                      picked === current.correctIndex
                        ? 'text-teal-700 dark:text-teal-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {picked === current.correctIndex
                      ? `Correct! (${String.fromCharCode(65 + current.correctIndex)})`
                      : `Incorrect — Correct Answer is ${String.fromCharCode(65 + current.correctIndex)}`}
                  </div>
                  <p className="text-slate-700 dark:text-slate-200">{current.explanation}</p>
                  {current.incorrectExplanations.length > 0 && (
                    <ul className="list-disc pl-5 text-xs space-y-1 text-slate-600 dark:text-slate-300">
                      {current.incorrectExplanations.map((ex, i) =>
                        i !== current.correctIndex ? (
                          <li key={i}>
                            <strong>{String.fromCharCode(65 + i)}:</strong> {ex}
                          </li>
                        ) : null
                      )}
                    </ul>
                  )}
                  {current.pearl && (
                    <div className="text-xs text-amber-800 dark:text-amber-300">
                      <strong>Exam Pearl:</strong> {current.pearl}
                    </div>
                  )}
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Reference: <em>{current.reference}</em>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              disabled={safeIdx === 0 && page <= 1}
              onClick={() => {
                if (safeIdx > 0) {
                  setIdx((i) => Math.max(0, i - 1));
                } else if (page > 1) {
                  setPage((p) => Math.max(1, p - 1));
                  setIdx(24);
                }
                setPicked(null);
                setSubmitted(false);
              }}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm disabled:opacity-40"
            >
              Previous
            </button>
            <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500">
              <span>
                {globalNumber.toLocaleString()} / {totalMatched.toLocaleString()}
              </span>
              {serverTotalPages > 1 && (
                <span>
                  (Page {page} / {serverTotalPages.toLocaleString()})
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={safeIdx >= activeItems.length - 1 && page >= serverTotalPages}
              onClick={() => {
                if (safeIdx < activeItems.length - 1) {
                  setIdx((i) => i + 1);
                } else if (page < serverTotalPages) {
                  setPage((p) => Math.min(serverTotalPages, p + 1));
                  setIdx(0);
                }
                setPicked(null);
                setSubmitted(false);
              }}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs sm:text-sm disabled:opacity-40"
            >
              Next Question
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
          {loading ? 'Loading saved MCQs from database...' : 'No saved MCQs match the current filters.'}
        </div>
      )}
    </div>
  );
};

interface PremiumGateCardProps {
  sectionTitle: string;
  countAvailable: number;
  onUpgrade: () => void;
}

const PremiumGateCard: React.FC<PremiumGateCardProps> = ({
  sectionTitle,
  countAvailable,
  onUpgrade,
}) => (
  <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-400/70 dark:border-amber-700 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
    <div className="space-y-1.5">
      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide">
        <Lock className="w-3.5 h-3.5" />
        <span>Premium Required</span>
      </div>
      <h2 className="text-lg font-bold text-slate-900 dark:text-white">
        Unlock Full {sectionTitle} Question Bank ({countAvailable.toLocaleString()} Saved MCQs)
      </h2>
      <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
        Complete FCPS Part 1, FCPS Part 2, Postgraduate Surgery, Postgraduate Medicine, and Allied
        Specialties banks require an active Premium subscription. Verify payment via Easypaisa to unlock
        all levels immediately upon approval.
      </p>
    </div>
    <button
      type="button"
      onClick={onUpgrade}
      className="px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
    >
      Subscribe to Premium
    </button>
  </div>
);

interface Fcps1ViewProps {
  state: AppState;
  stats: ComputedStats;
  bankStats?: BankStatsResponse | null;
  isPremium: boolean;
  fcps1OneLinerProgress: Fcps1OneLinerProgressState;
  onLaunchMock: () => void;
  onSubjectTest: (subj: string) => void;
  onSubjectOneLiners?: (subj: string) => void;
  onRecordAnswer: (mcq: McqItem, selectedIndex: number) => void;
  onToggleBookmarkMcq: (mcqId: string) => void;
  onToggleBookmarkOneLiner: (id: string) => void;
  onToggleLearnedOneLiner: (id: string) => void;
  onMarkWrongOneLiner: (id: string, isWrong: boolean) => void;
  onRecordRecallOneLiner: (item: OneLinerItem, correct: boolean) => void;
  onCompleteOneLinerChallenge: (attempt: Fcps1OneLinerChallengeAttempt) => void;
  onUpdateOneLinerOfflineMeta: (count: number, syncedAt: string) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
  onNavigate: (tab: NavTab) => void;
  onOpenMcq?: (mcqId: string, ctx?: { collection?: string; academicLevel?: string; subject?: string }) => void;
}

export const Fcps1View: React.FC<Fcps1ViewProps> = ({
  state,
  stats,
  bankStats,
  isPremium,
  fcps1OneLinerProgress,
  onLaunchMock,
  onSubjectTest,
  onRecordAnswer,
  onToggleBookmarkMcq,
  onToggleBookmarkOneLiner,
  onToggleLearnedOneLiner,
  onMarkWrongOneLiner,
  onRecordRecallOneLiner,
  onCompleteOneLinerChallenge,
  onUpdateOneLinerOfflineMeta,
  onNotify,
  onNavigate,
  onOpenMcq,
}) => {
  const [subTab, setSubTab] = useState<'modules' | 'mcqs' | 'oneliners'>('modules');
  const [selectedOneLinerSubject, setSelectedOneLinerSubject] = useState<string>('All');
  const [liveOneLinerStats, setLiveOneLinerStats] = useState<Fcps1OneLinerBankStats | null>(
    bankStats?.fcps1OneLiners || null
  );

  useEffect(() => {
    if (bankStats?.fcps1OneLiners) {
      setLiveOneLinerStats(bankStats.fcps1OneLiners);
    }
  }, [bankStats?.fcps1OneLiners]);

  useEffect(() => {
    let active = true;
    void fetch('/api/fcps1-oneliners/stats')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Fcps1OneLinerBankStats | null) => {
        if (active && data) setLiveOneLinerStats(data);
      })
      .catch(() => {
        /* fallback cleanly */
      });
    return () => {
      active = false;
    };
  }, []);

  const fcps1Mcqs = useMemo(
    () =>
      state.mcqs.filter(
        (m) =>
          (m.academicLevel === 'FCPS Part 1' || m.collection === 'FCPS1_MCQs') &&
          (!m.status || m.status === 'published') &&
          m.bankSource !== 'sample'
      ),
    [state.mcqs]
  );

  const dbFcps1McqTotal = bankStats?.byAcademicLevel?.['FCPS Part 1']?.mcqs ?? fcps1Mcqs.length;
  const olTarget = liveOneLinerStats?.target ?? FCPS1_ONELINER_TARGET_TOTAL;
  const olSaved = liveOneLinerStats?.published ?? 0;
  const olDuplicates = liveOneLinerStats?.duplicatesBlocked ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            FCPS Part 1 Examination System
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
            All 15 Basic &amp; Clinical Foundation subjects ·{' '}
            <strong>{olSaved.toLocaleString()} High-Yield One-Liners</strong> &amp;{' '}
            <strong>{dbFcps1McqTotal.toLocaleString()} Saved MCQs</strong>
          </p>
        </div>
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('modules')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
              subTab === 'modules'
                ? 'bg-slate-900 text-white dark:bg-teal-600'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            15 Subjects &amp; Modules
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedOneLinerSubject('All');
              setSubTab('oneliners');
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
              subTab === 'oneliners'
                ? 'bg-teal-600 text-white'
                : 'border border-teal-600 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40'
            }`}
          >
            One-Liners ({olSaved.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('mcqs')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
              subTab === 'mcqs'
                ? 'bg-slate-900 text-white dark:bg-teal-600'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            MCQs ({dbFcps1McqTotal.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => (isPremium ? onLaunchMock() : onNavigate('subscriptions'))}
            className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
          >
            {isPremium ? 'Launch Timed FCPS Mock' : 'Unlock FCPS Mock'}
          </button>
        </div>
      </div>

      {/* Live One-Liner Verification Summary visible directly on FCPS Part 1 landing */}
      {subTab !== 'oneliners' && (
        <section
          aria-label="FCPS Part 1 One-Liners Live Status"
          className="bg-slate-900 text-white rounded-xl border border-slate-800 p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-teal-300">
              FCPS PART 1 HIGH-YIELD ONE-LINERS · 10,000 VERIFIED DATABASE
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedOneLinerSubject('All');
                setSubTab('oneliners');
              }}
              className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Open Interactive 10,000 One-Liner Bank
            </button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700 min-w-0">
              <div className="text-slate-400">Total target</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
                <span>{olTarget.toLocaleString()}</span>
                <span className="text-xs font-normal text-slate-300 whitespace-nowrap">one-liners</span>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700">
              <div className="text-slate-400">Successfully saved</div>
              <div className="text-lg font-bold font-mono tabular-nums text-teal-300 mt-0.5">
                {olSaved.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700">
              <div className="text-slate-400">Available for revision</div>
              <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                {olSaved.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700">
              <div className="text-slate-400">Duplicates</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-300 mt-0.5">
                {olDuplicates.toLocaleString()}
              </div>
            </div>
          </div>
        </section>
      )}

      {!isPremium && subTab !== 'oneliners' && (
        <PremiumGateCard
          sectionTitle="FCPS Part 1"
          countAvailable={dbFcps1McqTotal}
          onUpgrade={() => onNavigate('subscriptions')}
        />
      )}

      {subTab === 'oneliners' ? (
        <Fcps1OneLinerBankView
          state={state}
          bankStats={bankStats || null}
          isPremium={isPremium}
          initialSubject={selectedOneLinerSubject}
          embedded
          progress={fcps1OneLinerProgress}
          onToggleBookmark={onToggleBookmarkOneLiner}
          onToggleLearned={onToggleLearnedOneLiner}
          onMarkWrong={onMarkWrongOneLiner}
          onRecordRecall={onRecordRecallOneLiner}
          onCompleteChallenge={onCompleteOneLinerChallenge}
          onUpdateOfflineMeta={onUpdateOneLinerOfflineMeta}
          onNavigate={onNavigate}
          onNotify={onNotify}
        />
      ) : subTab === 'mcqs' ? (
        isPremium ? (
          <InlineSectionMcqPractice
            title="FCPS Part 1 — Subject & Topic MCQ Practice"
            academicLevel="FCPS Part 1"
            subjectOptionsSeed={FCPS1_ONELINER_SUBJECTS.map((s) => s.subject)}
            fallbackMcqs={fcps1Mcqs}
            bookmarkedIds={state.bookmarks.mcqs}
            onRecordAnswer={onRecordAnswer}
            onToggleBookmarkMcq={onToggleBookmarkMcq}
            onOpenMcq={onOpenMcq}
          />
        ) : null
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {FCPS1_ONELINER_SUBJECTS.map((spec) => {
            const subj = spec.subject;
            const stat = stats.bySubject[subj];
            const acc = stat ? Math.round((stat.correct / stat.total) * 100) : null;
            const qCount = bankStats?.bySubject?.[subj]?.mcqs ?? fcps1Mcqs.filter((m) => matchesSubjectFilter(m, subj)).length;
            const olStat = liveOneLinerStats?.bySubject.find((s) => s.subject === subj);
            const olCount = olStat?.published ?? 0;
            const olPct = Math.min(100, (olCount / spec.target) * 100);

            return (
              <div
                key={subj}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-bold text-base text-slate-900 dark:text-white">{subj}</h3>
                    <span className="text-xs font-mono tabular-nums text-teal-700 dark:text-teal-400 shrink-0">
                      {olCount.toLocaleString()} / {spec.target.toLocaleString()} OL
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-600"
                      style={{ width: `${Math.max(olCount > 0 ? 2 : 0, olPct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{qCount.toLocaleString()} bank MCQs</span>
                    <span>{stat ? `MCQ Acc: ${acc}%` : `${spec.topics.length} high-yield topics`}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOneLinerSubject(subj);
                      setSubTab('oneliners');
                    }}
                    className="flex-1 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    One-Liners
                  </button>
                  <button
                    type="button"
                    onClick={() => (isPremium ? onSubjectTest(subj) : onNavigate('subscriptions'))}
                    className="flex-1 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    {isPremium ? 'Subject Test' : 'Premium'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface PostgradViewProps {
  state: AppState;
  bankStats?: BankStatsResponse | null;
  isPremium: boolean;
  selectedCategory: string;
  selectedSpecialty: string;
  onSelectCategory: (cat: string) => void;
  onSelectSpecialty: (spec: string) => void;
  onRunVivaAi: (specialty: string) => void;
  onAddLogEntry: (entry: LogbookEntry) => void;
  onRecordAnswer: (mcq: McqItem, selectedIndex: number) => void;
  onToggleBookmarkMcq: (mcqId: string) => void;
  onNavigate: (tab: NavTab) => void;
  onOpenMcq?: (mcqId: string, ctx?: { collection?: string; academicLevel?: string; subject?: string }) => void;
}

const PG_ACADEMIC_LEVELS = [
  'FCPS Part 2',
  'Postgraduate Surgery',
  'Postgraduate Medicine',
  'Allied Specialties',
] as const;

export const PostgradView: React.FC<PostgradViewProps> = ({
  state,
  bankStats,
  isPremium,
  selectedCategory,
  selectedSpecialty,
  onSelectCategory,
  onSelectSpecialty,
  onRunVivaAi,
  onAddLogEntry,
  onRecordAnswer,
  onToggleBookmarkMcq,
  onNavigate,
  onOpenMcq,
}) => {
  const [pgTab, setPgTab] = useState<'cases' | 'mcqs'>('cases');
  const [pgLevelFilter, setPgLevelFilter] = useState<(typeof PG_ACADEMIC_LEVELS)[number]>('FCPS Part 2');
  const [showLogModal, setShowLogModal] = useState(false);
  const [procedure, setProcedure] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [role, setRole] = useState('Observed');
  const [outcome, setOutcome] = useState('');

  const categories = Object.keys(DEFAULT_CURRICULUM.postgrad);
  const specs = DEFAULT_CURRICULUM.postgrad[selectedCategory] || [];
  const activeSpec = specs.includes(selectedSpecialty) ? selectedSpecialty : specs[0];
  const matchingCases = state.postgradCases.filter((c) => c.specialty === activeSpec);

  const pgMcqs = useMemo(() => {
    const pgLevels = new Set<string>(PG_ACADEMIC_LEVELS);
    return state.mcqs.filter((m) => {
      if (!pgLevels.has(m.academicLevel)) return false;
      if (m.status && m.status !== 'published') return false;
      if (m.bankSource === 'sample') return false;
      return m.academicLevel === pgLevelFilter;
    });
  }, [state.mcqs, pgLevelFilter]);

  const dbPgTotal = useMemo(() => {
    if (!bankStats?.byAcademicLevel) return pgMcqs.length;
    return PG_ACADEMIC_LEVELS.reduce(
      (sum, lvl) => sum + (bankStats.byAcademicLevel[lvl]?.mcqs ?? 0),
      0
    );
  }, [bankStats, pgMcqs.length]);

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!procedure.trim() || !outcome.trim()) return;
    onAddLogEntry({
      id: `LOG-${Date.now()}`,
      date,
      procedure: procedure.trim(),
      role,
      specialty: activeSpec,
      outcome: outcome.trim(),
    });
    setProcedure('');
    setOutcome('');
    setShowLogModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Postgraduate Training, FCPS Part 2 &amp; Allied Specialties
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Specialty-wise clinical cases, OSCE/Viva stations, operative logbook, and{' '}
            <strong>{dbPgTotal.toLocaleString()} Saved Postgraduate/FCPS Part 2 MCQs</strong>.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPgTab('cases')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold ${
              pgTab === 'cases'
                ? 'bg-slate-900 text-white dark:bg-teal-600'
                : 'border border-slate-200 dark:border-slate-700'
            }`}
          >
            Cases, Viva &amp; Logbook
          </button>
          <button
            type="button"
            onClick={() => setPgTab('mcqs')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold tabular-nums ${
              pgTab === 'mcqs'
                ? 'bg-teal-600 text-white'
                : 'border border-slate-200 dark:border-slate-700'
            }`}
          >
            MCQs ({dbPgTotal.toLocaleString()})
          </button>
        </div>
      </div>

      {!isPremium && (
        <PremiumGateCard
          sectionTitle="FCPS Part 2 & Postgraduate Specialty"
          countAvailable={dbPgTotal}
          onUpgrade={() => onNavigate('subscriptions')}
        />
      )}

      {pgTab === 'mcqs' ? (
        isPremium ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-xs">
              {PG_ACADEMIC_LEVELS.map((lvl) => {
                const lvlCount = bankStats?.byAcademicLevel?.[lvl]?.mcqs;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setPgLevelFilter(lvl)}
                    className={`px-3.5 py-2 rounded-lg font-semibold tabular-nums ${
                      pgLevelFilter === lvl
                        ? 'bg-slate-900 text-white dark:bg-teal-600'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {lvl}
                    {typeof lvlCount === 'number' ? ` (${lvlCount.toLocaleString()})` : ''}
                  </button>
                );
              })}
            </div>
            <InlineSectionMcqPractice
              title={`${pgLevelFilter} — Saved DB MCQs`}
              academicLevel={pgLevelFilter}
              subjectOptionsSeed={specs}
              fallbackMcqs={pgMcqs}
              bookmarkedIds={state.bookmarks.mcqs}
              onRecordAnswer={onRecordAnswer}
              onToggleBookmarkMcq={onToggleBookmarkMcq}
              onOpenMcq={onOpenMcq}
            />
          </div>
        ) : null
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  onSelectCategory(c);
                  const firstSpec = DEFAULT_CURRICULUM.postgrad[c]?.[0];
                  if (firstSpec) onSelectSpecialty(firstSpec);
                }}
                className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 ${
                  selectedCategory === c
                    ? 'bg-slate-900 text-white dark:bg-teal-600'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-2 pb-1">
                {selectedCategory}
              </div>
              {specs.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => onSelectSpecialty(sp)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    activeSpec === sp
                      ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {sp}
                </button>
              ))}
            </div>

            <div className="lg:col-span-8 space-y-5">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {activeSpec} — Cases, OSCE &amp; Viva
                  </h2>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => (isPremium ? setPgTab('mcqs') : onNavigate('subscriptions'))}
                      className="px-3.5 py-2 rounded-lg border border-teal-600 text-teal-700 dark:text-teal-300 text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      Practice PG MCQs
                    </button>
                    <button
                      type="button"
                      onClick={() => onRunVivaAi(activeSpec)}
                      className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      Run AI Viva Examiner
                    </button>
                  </div>
                </div>

                {matchingCases.length > 0 ? (
                  matchingCases.map((c) => (
                    <div
                      key={c.id}
                      className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5 text-sm"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-teal-300">{c.title}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">{c.type}</span>
                      </div>
                      <p>
                        <strong>History Template:</strong> {c.history}
                      </p>
                      <p>
                        <strong>Clinical Examination:</strong> {c.examination}
                      </p>
                      <p>
                        <strong>Investigations:</strong> {c.investigations}
                      </p>
                      <p>
                        <strong>Management Protocol:</strong> {c.management}
                      </p>
                      <div>
                        <strong>Viva Questions:</strong>
                        <ul className="list-disc pl-5 mt-1 space-y-0.5">
                          {c.vivaQuestions.map((v, i) => (
                            <li key={i}>{v}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Use the AI Viva Examiner or switch to the MCQs tab to practice {activeSpec} clinical
                    vignettes and perioperative management.
                  </p>
                )}
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-base text-slate-900 dark:text-white">
                      FCPS Part 2 / Residency Clinical &amp; Operative Logbook
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Record supervised procedures, grand rounds, and audit presentations.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLogModal(true)}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Add Log Entry
                  </button>
                </div>

                {state.logbook.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No logbook entries recorded yet. Add your first supervised procedure or clinical case.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 pr-3">Procedure / Case</th>
                          <th className="py-2 pr-3">Role</th>
                          <th className="py-2 pr-3">Specialty</th>
                          <th className="py-2">Outcome</th>
                        </tr>
                      </thead>
                      <tbody>
                        {state.logbook.map((l) => (
                          <tr key={l.id} className="border-b border-slate-100 dark:border-slate-800">
                            <td className="py-2.5 pr-3 font-mono tabular-nums">{l.date}</td>
                            <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">
                              {l.procedure}
                            </td>
                            <td className="py-2.5 pr-3">{l.role}</td>
                            <td className="py-2.5 pr-3">{l.specialty}</td>
                            <td className="py-2.5">{l.outcome}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {showLogModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Add Residency Logbook Entry"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl w-full max-w-lg p-6">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-4">
              Add Residency Logbook Entry
            </h3>
            <form onSubmit={handleLogSubmit} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1" htmlFor="log-proc">
                  Procedure or Clinical Case
                </label>
                <input
                  id="log-proc"
                  required
                  value={procedure}
                  onChange={(e) => setProcedure(e.target.value)}
                  placeholder="e.g., Laparoscopic Appendicectomy"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1" htmlFor="log-date">
                    Date
                  </label>
                  <input
                    id="log-date"
                    required
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1" htmlFor="log-role">
                    Role
                  </label>
                  <select
                    id="log-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option>Observed</option>
                    <option>Assisted</option>
                    <option>Performed (Supervised)</option>
                    <option>Performed (Independent)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1" htmlFor="log-outcome">
                  Outcome / Learning Point
                </label>
                <input
                  id="log-outcome"
                  required
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  placeholder="Uncomplicated recovery · key anatomical step"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLogModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
