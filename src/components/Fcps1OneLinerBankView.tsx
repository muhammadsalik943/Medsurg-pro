import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  RefreshCw,
  RotateCcw,
  Shuffle,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  FCPS1_ONELINER_SUBJECTS,
  FCPS1_ONELINER_TARGET_TOTAL,
  normalizeFcps1OneLinerSubject,
} from '../data/fcps1OneLinerPlan';
import type {
  AppState,
  BankStatsResponse,
  Fcps1OneLinerBankStats,
  Fcps1OneLinerChallengeAttempt,
  Fcps1OneLinerProgressState,
  NavTab,
  OneLinerItem,
} from '../types/medical';

import {
  loadOfflineOneLinersFromCache,
  saveOfflineOneLinersToCache,
} from '../utils/offlineOneLinerCache';

type StudySubTab = 'browse' | 'subjects' | 'challenges' | 'exam' | 'revision' | 'analytics';

interface Fcps1OneLinerBankViewProps {
  state: AppState;
  bankStats: BankStatsResponse | null;
  isPremium: boolean;
  initialSubject?: string;
  embedded?: boolean;
  progress: Fcps1OneLinerProgressState;
  onToggleBookmark: (id: string) => void;
  onToggleLearned: (id: string) => void;
  onMarkWrong: (id: string, isWrong: boolean) => void;
  onRecordRecall: (item: OneLinerItem, correct: boolean) => void;
  onCompleteChallenge: (attempt: Fcps1OneLinerChallengeAttempt) => void;
  onUpdateOfflineMeta: (count: number, syncedAt: string) => void;
  onNavigate: (tab: NavTab) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const Fcps1OneLinerBankView: React.FC<Fcps1OneLinerBankViewProps> = ({
  state,
  bankStats,
  isPremium,
  initialSubject = 'All',
  embedded = false,
  progress,
  onToggleBookmark,
  onToggleLearned,
  onMarkWrong,
  onRecordRecall,
  onCompleteChallenge,
  onUpdateOfflineMeta,
  onNavigate,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<StudySubTab>('browse');
  const [liveStats, setLiveStats] = useState<Fcps1OneLinerBankStats | null>(
    bankStats?.fcps1OneLiners || null
  );
  const [cachedOfflineItems, setCachedOfflineItems] = useState<OneLinerItem[]>([]);

  // Browse filters + server pagination
  const [subjectFilter, setSubjectFilter] = useState<string>(
    initialSubject && initialSubject !== 'All'
      ? normalizeFcps1OneLinerSubject(initialSubject)
      : 'All'
  );
  const [topicFilter, setTopicFilter] = useState<string>('All');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [browseScope, setBrowseScope] = useState<'all' | 'unlearned' | 'bookmarked' | 'wrong'>('all');
  const [revealAll, setRevealAll] = useState<boolean>(true);
  const [revealedCardIds, setRevealedCardIds] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState<number>(1);
  const [rows, setRows] = useState<OneLinerItem[]>([]);
  const [totalRows, setTotalRows] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [availableTopics, setAvailableTopics] = useState<string[]>([]);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [usingOfflineFallback, setUsingOfflineFallback] = useState<boolean>(false);

  // Active Recall / Challenge / Timed Exam Runner
  const [activeDeck, setActiveDeck] = useState<OneLinerItem[]>([]);
  const [deckMode, setDeckMode] = useState<
    'random' | 'challenge_50' | 'challenge_100' | 'challenge_200' | 'timed_exam' | 'wrong_revision'
  >('random');
  const [deckTitle, setDeckTitle] = useState<string>('');
  const [deckIdx, setDeckIdx] = useState<number>(0);
  const [deckRevealed, setDeckRevealed] = useState<boolean>(false);
  const [deckGrades, setDeckGrades] = useState<Record<string, boolean>>({});
  const [deckFinished, setDeckFinished] = useState<boolean>(false);
  const [examRemainingSec, setExamRemainingSec] = useState<number>(0);
  const [examStartedAt, setExamStartedAt] = useState<number>(0);
  const [timedCountOption, setTimedCountOption] = useState<number>(25);
  const [timedSecPerQ, setTimedSecPerQ] = useState<number>(30);
  const [challengeSubject, setChallengeSubject] = useState<string>('All');
  const [syncingOffline, setSyncingOffline] = useState<boolean>(false);

  useEffect(() => {
    if (initialSubject && initialSubject !== 'All') {
      setSubjectFilter(normalizeFcps1OneLinerSubject(initialSubject));
      setTopicFilter('All');
      setPage(1);
    }
  }, [initialSubject]);

  useEffect(() => {
    if (bankStats?.fcps1OneLiners) {
      setLiveStats(bankStats.fcps1OneLiners);
    }
  }, [bankStats?.fcps1OneLiners]);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/fcps1-oneliners/stats');
      if (res.ok) {
        const data = (await res.json()) as Fcps1OneLinerBankStats;
        setLiveStats(data);
      }
    } catch {
      /* fallback cleanly */
    }
  }, []);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    let active = true;
    void loadOfflineOneLinersFromCache().then((snap) => {
      if (active && snap?.items?.length) {
        setCachedOfflineItems(snap.items);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const localFallbackPool = useMemo(() => {
    const source = cachedOfflineItems.length > 0 ? cachedOfflineItems : state.oneLiners;
    return source.filter(
      (o) =>
        (o.collection === 'FCPS1_OneLiners' || o.academicLevel === 'FCPS Part 1') &&
        o.bankSource !== 'sample' &&
        o.status !== 'rejected'
    );
  }, [cachedOfflineItems, state.oneLiners]);

  const fetchQuestions = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = new URLSearchParams({
        subject: subjectFilter,
        topic: topicFilter,
        difficulty: difficultyFilter,
        q: searchQuery.trim(),
        page: String(page),
        pageSize: '20',
      });
      if (browseScope === 'bookmarked') {
        params.set('ids', state.bookmarks.oneLiners.join(',') || '__none__');
      } else if (browseScope === 'wrong') {
        params.set('ids', progress.wrongIds.join(',') || '__none__');
      } else if (browseScope === 'unlearned' && progress.learnedIds.length > 0) {
        params.set('excludeIds', progress.learnedIds.slice(0, 200).join(','));
      }

      const res = await fetch(`/api/fcps1-oneliners/questions?${params.toString()}`);
      if (!res.ok) throw new Error('Network unavailable');
      const data = await res.json();
      setRows(Array.isArray(data.items) ? data.items : []);
      setTotalRows(Number(data.total) || 0);
      setTotalPages(Number(data.totalPages) || 1);
      setAvailableTopics(Array.isArray(data.availableTopics) ? data.availableTopics : []);
      setUsingOfflineFallback(false);
    } catch {
      // Offline / network fallback using cached snapshot
      const q = searchQuery.trim().toLowerCase();
      const filtered = localFallbackPool.filter((o) => {
        const subj = normalizeFcps1OneLinerSubject(o.subject, o.specialty);
        if (subjectFilter !== 'All' && subj !== subjectFilter) return false;
        if (topicFilter !== 'All' && o.topic !== topicFilter) return false;
        if (difficultyFilter !== 'All' && (o.difficulty || 'Moderate') !== difficultyFilter) {
          return false;
        }
        if (browseScope === 'bookmarked' && !state.bookmarks.oneLiners.includes(o.id)) return false;
        if (browseScope === 'wrong' && !progress.wrongIds.includes(o.id)) return false;
        if (browseScope === 'unlearned' && progress.learnedIds.includes(o.id)) return false;
        if (q) {
          const hay = `${o.id} ${o.question || ''} ${o.answer || ''} ${o.explanation || ''} ${o.fact} ${o.pearl || ''} ${o.subject} ${o.topic}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      const pSize = 20;
      const tot = filtered.length;
      const tPages = Math.max(1, Math.ceil(tot / pSize));
      const safeP = Math.min(tPages, Math.max(1, page));
      setRows(filtered.slice((safeP - 1) * pSize, safeP * pSize));
      setTotalRows(tot);
      setTotalPages(tPages);
      setAvailableTopics(Array.from(new Set(localFallbackPool.map((o) => o.topic))).sort());
      setUsingOfflineFallback(true);
    } finally {
      setLoadingList(false);
    }
  }, [
    subjectFilter,
    topicFilter,
    difficultyFilter,
    searchQuery,
    page,
    browseScope,
    state.bookmarks.oneLiners,
    progress.wrongIds,
    progress.learnedIds,
    localFallbackPool,
  ]);

  useEffect(() => {
    void fetchQuestions();
  }, [fetchQuestions]);

  // Countdown ticker for Timed Exam Mode
  useEffect(() => {
    if (subTab !== 'exam' || deckMode !== 'timed_exam' || deckFinished || activeDeck.length === 0) {
      return;
    }
    const timerId = window.setInterval(() => {
      setExamRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timerId);
          setDeckFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [subTab, deckMode, deckFinished, activeDeck.length]);

  const startDeckSession = async (opts: {
    mode: 'random' | 'challenge_50' | 'challenge_100' | 'challenge_200' | 'timed_exam' | 'wrong_revision';
    count: number;
    subject: string;
    title: string;
    targetTab: StudySubTab;
    idsOnly?: string[];
    secondsPerQuestion?: number;
  }) => {
    if (!isPremium && opts.mode !== 'random') {
      onNavigate('subscriptions');
      return;
    }

    try {
      let items: OneLinerItem[] = [];
      try {
        const res = await fetch('/api/fcps1-oneliners/challenge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            count: opts.count,
            subject: opts.subject,
            wrongIds: opts.mode === 'wrong_revision' ? progress.wrongIds : undefined,
            idsOnly: opts.idsOnly,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          items = Array.isArray(data.items) ? data.items : [];
        }
      } catch {
        const pool = localFallbackPool.filter((o) => {
          if (opts.idsOnly && !opts.idsOnly.includes(o.id)) return false;
          if (opts.subject !== 'All') {
            return normalizeFcps1OneLinerSubject(o.subject, o.specialty) === opts.subject;
          }
          return true;
        });
        items = [...pool].sort(() => Math.random() - 0.5).slice(0, opts.count);
      }

      if (items.length === 0) {
        onNotify('No FCPS Part 1 one-liners match this selection yet.', 'warn');
        return;
      }

      const gatedItems = isPremium ? items : items.slice(0, 5);
      setActiveDeck(gatedItems);
      setDeckMode(opts.mode);
      setDeckTitle(opts.title);
      setDeckIdx(0);
      setDeckRevealed(false);
      setDeckGrades({});
      setDeckFinished(false);
      setExamStartedAt(Date.now());
      if (opts.mode === 'timed_exam') {
        setExamRemainingSec(gatedItems.length * (opts.secondsPerQuestion || timedSecPerQ));
      } else {
        setExamRemainingSec(0);
      }
      setSubTab(opts.targetTab);
    } catch {
      onNotify('Unable to start session.', 'error');
    }
  };

  const handleGradeDeckItem = (item: OneLinerItem, correct: boolean) => {
    const nextGrades = { ...deckGrades, [item.id]: correct };
    setDeckGrades(nextGrades);
    onRecordRecall(item, correct);
    onMarkWrong(item.id, !correct);
    if (correct && !progress.learnedIds.includes(item.id)) {
      onToggleLearned(item.id);
    }

    if (deckIdx < activeDeck.length - 1) {
      setDeckIdx((i) => i + 1);
      setDeckRevealed(false);
    } else {
      setDeckFinished(true);
      const total = activeDeck.length;
      const correctCount = Object.values(nextGrades).filter(Boolean).length;
      const wrongCount = total - correctCount;
      const durationSec = Math.max(1, Math.round((Date.now() - examStartedAt) / 1000));
      if (deckMode !== 'wrong_revision') {
        onCompleteChallenge({
          id: `FCPS1-CH-${Date.now()}`,
          mode: deckMode,
          subject: challengeSubject,
          total,
          correct: correctCount,
          wrong: wrongCount,
          accuracyPct: Math.round((correctCount / Math.max(1, total)) * 100),
          durationSec,
          timestamp: new Date().toISOString(),
        });
      }
      onNotify(
        `Session complete: ${correctCount}/${total} recalled accurately (${Math.round((correctCount / total) * 100)}%).`,
        'success'
      );
    }
  };

  const handleSyncOffline = async () => {
    setSyncingOffline(true);
    try {
      const pageSize = 2500;
      const firstRes = await fetch(`/api/fcps1-oneliners/questions?page=1&pageSize=${pageSize}`);
      if (!firstRes.ok) throw new Error('Sync failed');
      const firstData = await firstRes.json();
      const collected: OneLinerItem[] = Array.isArray(firstData.items)
        ? (firstData.items as OneLinerItem[])
        : [];
      const totalPagesToFetch = Math.max(1, Number(firstData.totalPages) || 1);

      for (let p = 2; p <= totalPagesToFetch; p++) {
        const res = await fetch(`/api/fcps1-oneliners/questions?page=${p}&pageSize=${pageSize}`);
        if (!res.ok) throw new Error(`Sync failed on page ${p}`);
        const data = await res.json();
        if (Array.isArray(data.items)) {
          collected.push(...(data.items as OneLinerItem[]));
        }
      }

      const syncedAt = new Date().toISOString();
      await saveOfflineOneLinersToCache(collected, syncedAt);
      setCachedOfflineItems(collected);
      onUpdateOfflineMeta(collected.length, syncedAt);
      onNotify(
        `Cached ${collected.length.toLocaleString()} FCPS Part 1 one-liners for offline revision.`,
        'success'
      );
    } catch {
      onNotify('Could not reach server to refresh offline cache.', 'error');
    } finally {
      setSyncingOffline(false);
    }
  };

  const targetTotal = liveStats?.target ?? FCPS1_ONELINER_TARGET_TOTAL;
  const publishedTotal = liveStats?.published ?? localFallbackPool.length;
  const duplicatesBlockedTotal = liveStats?.duplicatesBlocked ?? 0;
  const completionPct = Math.min(100, (publishedTotal / Math.max(1, targetTotal)) * 100);

  const totalRecallCorrect = Object.values(progress.subjectAttempts).reduce((s, r) => s + r.correct, 0);
  const totalRecallWrong = Object.values(progress.subjectAttempts).reduce((s, r) => s + r.wrong, 0);
  const totalRecallAttempts = totalRecallCorrect + totalRecallWrong;
  const overallRecallAccuracy =
    totalRecallAttempts > 0 ? Math.round((totalRecallCorrect / totalRecallAttempts) * 100) : 0;

  const visibleRows = isPremium ? rows : rows.slice(0, 5);

  const renderDeckPlayer = () => {
    if (activeDeck.length === 0) return null;
    const current = activeDeck[Math.min(deckIdx, activeDeck.length - 1)];

    if (deckFinished) {
      const gradedTotal = activeDeck.length;
      const correctCount = activeDeck.filter((it) => deckGrades[it.id] === true).length;
      const missedItems = activeDeck.filter((it) => deckGrades[it.id] === false);
      const pct = Math.round((correctCount / Math.max(1, gradedTotal)) * 100);

      return (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {deckTitle} — Completed
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Score: <strong>{correctCount}</strong> / {gradedTotal} ({pct}%) · Missed items saved to
                Wrong-Answer Revision
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveDeck([])}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Close Session
              </button>
              {missedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    void startDeckSession({
                      mode: 'wrong_revision',
                      count: missedItems.length,
                      subject: 'All',
                      title: 'Missed Items Revision',
                      targetTab: subTab,
                      idsOnly: missedItems.map((m) => m.id),
                    })
                  }
                  className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Revise {missedItems.length} Missed Items
                </button>
              )}
            </div>
          </div>

          {missedItems.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Missed / Needs Revision ({missedItems.length})
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                {missedItems.map((m) => (
                  <div
                    key={m.id}
                    className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1"
                  >
                    <div className="font-semibold text-teal-700 dark:text-teal-400">
                      {m.subject} · {m.topic}
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Q: {m.question || m.fact}
                    </div>
                    {m.answer && (
                      <div className="text-slate-700 dark:text-slate-200">A: {m.answer}</div>
                    )}
                    {m.pearl && (
                      <div className="text-slate-500 dark:text-slate-400">Pearl: {m.pearl}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    const isBookmarked = state.bookmarks.oneLiners.includes(current.id);
    const isLearned = progress.learnedIds.includes(current.id);
    const pct = Math.round(((deckIdx + 1) / activeDeck.length) * 100);

    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
              {deckTitle}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              Item {deckIdx + 1} of {activeDeck.length} · {current.subject} · {current.topic} ·{' '}
              {current.difficulty || `Level ${current.difficultyLevel}`}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {deckMode === 'timed_exam' && (
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-xs font-bold tabular-nums ${
                  examRemainingSec <= 30
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-900 text-white dark:bg-slate-800'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {formatTimer(examRemainingSec)}
              </span>
            )}
            <button
              type="button"
              onClick={() => onToggleBookmark(current.id)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {isBookmarked ? '★ Bookmarked' : '☆ Bookmark'}
            </button>
            <button
              type="button"
              onClick={() => setActiveDeck([])}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Exit
            </button>
          </div>
        </div>

        <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div className="h-full bg-teal-600 transition-all" style={{ width: `${pct}%` }} />
        </div>

        <div className="py-4 space-y-4">
          <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-snug">
            Q: {current.question || current.fact}
          </h3>

          {!deckRevealed ? (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setDeckRevealed(true)}
                className="px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
              >
                Reveal Answer &amp; Pearl
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5 text-sm">
              <div>
                <span className="font-bold text-teal-700 dark:text-teal-300">Answer: </span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {current.answer || current.fact}
                </span>
              </div>
              {current.explanation && (
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  <strong>Explanation:</strong> {current.explanation}
                </p>
              )}
              {current.numericalValue && (
                <div className="text-xs font-mono text-teal-700 dark:text-teal-400">
                  Key Cutoff / Value: {current.numericalValue}
                </div>
              )}
              {current.pearl && (
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  <strong>High-Yield Fact / Pearl:</strong> {current.pearl}
                </p>
              )}
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Reference: <em>{current.reference}</em> · {isLearned ? 'Marked Learned' : 'Not yet learned'}
              </div>
            </div>
          )}
        </div>

        {deckRevealed && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Grade your recall to update progress &amp; wrong-answer revision:
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleGradeDeckItem(current, false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Missed · Needs Revision</span>
              </button>
              <button
                type="button"
                onClick={() => handleGradeDeckItem(current, true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Recalled · Mark Learned</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Verification Summary */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          {embedded ? (
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              FCPS Part 1 One-Liner Bank (10,000 High-Yield Entries)
            </h2>
          ) : (
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              FCPS Part 1 One-Liner Bank
            </h1>
          )}
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            High-yield CPSP examination questions, concise answers, explanations, and clinical pearls
            across all 15 subjects.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              void startDeckSession({
                mode: 'random',
                count: 50,
                subject: subjectFilter,
                title:
                  subjectFilter === 'All'
                    ? 'Random FCPS Part 1 One-Liner Practice'
                    : `Random ${subjectFilter} Practice`,
                targetTab: 'subjects',
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>Random Practice</span>
          </button>
          <button
            type="button"
            disabled={syncingOffline}
            onClick={() => void handleSyncOffline()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingOffline ? 'animate-spin' : ''}`} />
            <span>{syncingOffline ? 'Caching All 10k...' : 'Cache Offline'}</span>
          </button>
          <a
            href="/api/bank/export?type=oneliner&academicLevel=FCPS%20Part%201"
            download="medsurge_fcps1_oneliners.json"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </a>
        </div>
      </div>

      {/* Verification Counts Panel (Honest Live DB Totals) */}
      <section
        aria-label="FCPS Part 1 One-Liner Bank Verification Summary"
        className="bg-slate-900 text-white rounded-xl border border-slate-800 p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold uppercase tracking-wider text-teal-300">
            FCPS PART 1 ONE-LINER BANK · LIVE DATABASE VERIFICATION
          </div>
          <div className="text-xs text-slate-300 tabular-nums">
            Status:{' '}
            <strong className="text-white">
              {liveStats?.autoGenState.running
                ? `PUBLISHING (${liveStats.autoGenState.activeSection})`
                : publishedTotal >= targetTotal
                  ? `COMPLETE (${publishedTotal.toLocaleString()} Published)`
                  : liveStats?.autoGenState.enabled
                    ? 'AUTO-PUBLISHING'
                    : 'PAUSED'}
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700 min-w-0">
            <div className="text-xs text-slate-400">Total target</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
              <span>{targetTotal.toLocaleString()}</span>
              <span className="text-xs font-normal text-slate-300 whitespace-nowrap">one-liners</span>
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700">
            <div className="text-xs text-slate-400">Successfully saved</div>
            <div className="text-xl font-bold font-mono tabular-nums text-teal-300 mt-0.5">
              {publishedTotal.toLocaleString()}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700">
            <div className="text-xs text-slate-400">Available for revision</div>
            <div className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">
              {publishedTotal.toLocaleString()}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700">
            <div className="text-xs text-slate-400">Duplicates</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-300 mt-0.5">
              {duplicatesBlockedTotal.toLocaleString()}
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-500 transition-all"
              style={{ width: `${Math.max(publishedTotal > 0 ? 1.5 : 0, completionPct)}%` }}
            />
          </div>
          {liveStats?.autoGenState.lastError && publishedTotal < targetTotal && (
            <p className="text-xs text-amber-300">
              Background batch notice: {liveStats.autoGenState.lastError}
            </p>
          )}
        </div>
      </section>

      {usingOfflineFallback && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            Offline Mode active — displaying locally cached FCPS Part 1 one-liners ({localFallbackPool.length}{' '}
            items).
          </span>
        </div>
      )}

      {!isPremium && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-400/70 dark:border-amber-700 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide">
              <Lock className="w-3.5 h-3.5" />
              <span>Premium Bank Access</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
              Free accounts can preview 5 FCPS Part 1 One-Liners per filter. Subscribe via Easypaisa
              to unlock all {publishedTotal.toLocaleString()} saved one-liners, Daily 50/100/200
              challenges, Timed Exam mode, and Wrong-Answer revision.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('subscriptions')}
            className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Subscribe via Easypaisa
          </button>
        </div>
      )}

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'browse', label: 'Browse & Search' },
            { id: 'subjects', label: '15 Subjects & Random Practice' },
            { id: 'challenges', label: 'Daily 50 / 100 / 200 Revision' },
            { id: 'exam', label: 'Timed Exam Mode' },
            {
              id: 'revision',
              label: `Wrong & Bookmarks (${progress.wrongIds.length + state.bookmarks.oneLiners.length})`,
            },
            { id: 'analytics', label: 'Progress & Offline' },
          ] as Array<{ id: StudySubTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums ${
              subTab === tab.id
                ? 'bg-slate-900 text-white dark:bg-teal-600'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* BROWSE & SEARCH TAB */}
      {subTab === 'browse' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs min-w-0">
              <input
                aria-label="Search FCPS Part 1 one-liners"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search questions, answers, pearls..."
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
              <select
                aria-label="Filter by FCPS Part 1 subject"
                value={subjectFilter}
                onChange={(e) => {
                  setSubjectFilter(e.target.value);
                  setTopicFilter('All');
                  setPage(1);
                }}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="All">All 15 Subjects</option>
                {FCPS1_ONELINER_SUBJECTS.map((s) => (
                  <option key={s.subject} value={s.subject}>
                    {s.subject}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by topic"
                value={topicFilter}
                onChange={(e) => {
                  setTopicFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="All">All Topics</option>
                {availableTopics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by difficulty"
                value={difficultyFilter}
                onChange={(e) => {
                  setDifficultyFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {['All', 'Easy', 'Moderate', 'Difficult', 'Very Difficult'].map((d) => (
                  <option key={d} value={d}>
                    {d === 'All' ? 'All Difficulties' : d}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All Saved' },
                    { id: 'unlearned', label: 'Unlearned Only' },
                    { id: 'bookmarked', label: `Bookmarked (${state.bookmarks.oneLiners.length})` },
                    { id: 'wrong', label: `Wrong Queue (${progress.wrongIds.length})` },
                  ] as const
                ).map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => {
                      setBrowseScope(sc.id);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                      browseScope === sc.id
                        ? 'bg-slate-900 text-white dark:bg-teal-600'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setRevealAll((r) => !r)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold whitespace-nowrap shrink-0"
                >
                  {revealAll ? 'Hide Answers (Self-Test)' : 'Show All Answers'}
                </button>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {totalRows.toLocaleString()} matched
                </span>
              </div>
            </div>
          </div>

          {loadingList && rows.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
              Loading FCPS Part 1 one-liners...
            </div>
          ) : visibleRows.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
              No FCPS Part 1 one-liners match the selected filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 min-w-0">
              {visibleRows.map((o) => {
                const isBookmarked = state.bookmarks.oneLiners.includes(o.id);
                const isLearned = progress.learnedIds.includes(o.id);
                const isWrong = progress.wrongIds.includes(o.id);
                const showAnswer = revealAll || Boolean(revealedCardIds[o.id]);

                return (
                  <article
                    key={o.id}
                    className="min-w-0 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="text-xs font-semibold text-teal-700 dark:text-teal-400 min-w-0 break-words leading-relaxed">
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {o.id}
                          </span>{' '}
                          <span aria-hidden="true">·</span>{' '}
                          <span>{o.subject}</span>{' '}
                          <span aria-hidden="true">·</span>{' '}
                          <span className="text-slate-600 dark:text-slate-300 font-normal">
                            {o.topic}
                          </span>{' '}
                          <span aria-hidden="true">·</span>{' '}
                          <span className="text-slate-500 dark:text-slate-400 font-normal">
                            {o.difficulty || `Level ${o.difficultyLevel}`}
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={isBookmarked ? `Remove bookmark ${o.id}` : `Bookmark ${o.id}`}
                          onClick={() => onToggleBookmark(o.id)}
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0"
                        >
                          <Bookmark
                            className={`w-4 h-4 ${isBookmarked ? 'fill-amber-500 text-amber-500' : ''}`}
                          />
                        </button>
                      </div>

                      <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        Q: {o.question || o.fact}
                      </p>

                      {showAnswer ? (
                        <div className="space-y-1.5 text-xs sm:text-sm pt-1">
                          <p className="font-semibold text-teal-700 dark:text-teal-300">
                            Answer: {o.answer || o.fact}
                          </p>
                          {o.explanation && (
                            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                              <strong>Explanation:</strong> {o.explanation}
                            </p>
                          )}
                          {o.numericalValue && (
                            <div className="text-xs font-mono text-slate-700 dark:text-slate-300">
                              Key Cutoff: {o.numericalValue}
                            </div>
                          )}
                          {o.pearl && (
                            <p className="text-xs text-amber-800 dark:text-amber-300">
                              <strong>High-yield fact:</strong> {o.pearl}
                            </p>
                          )}
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            Ref: <em>{o.reference}</em>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedCardIds((prev) => ({ ...prev, [o.id]: true }))
                          }
                          className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
                        >
                          Reveal Answer
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={isLearned ? `Mark ${o.id} as not learned` : `Mark ${o.id} as learned`}
                          title={isLearned ? 'Click to mark as not learned' : 'Click to mark as learned'}
                          onClick={() => onToggleLearned(o.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap shrink-0 ${
                            isLearned
                              ? 'bg-teal-600 text-white'
                              : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isLearned ? 'Learned · Mark Not Learned' : 'Mark Learned'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onMarkWrong(o.id, !isWrong)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap shrink-0 ${
                            isWrong
                              ? 'bg-rose-600 text-white'
                              : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{isWrong ? 'In Wrong Queue' : 'Needs Revision'}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Page {page} / {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 15 SUBJECTS & RANDOM PRACTICE TAB */}
      {subTab === 'subjects' && (
        <div className="space-y-5">
          {activeDeck.length > 0 && deckMode === 'random' && renderDeckPlayer()}

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  15 FCPS Part 1 Subjects (Total Verified Bank: 10,000 One-Liners)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Launch subject-wise active recall or filter the main bank directly by any specialty.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void startDeckSession({
                    mode: 'random',
                    count: 50,
                    subject: 'All',
                    title: 'Random Mixed FCPS Part 1 Practice',
                    targetTab: 'subjects',
                  })
                }
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Start Mixed Random Practice
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {FCPS1_ONELINER_SUBJECTS.map((spec) => {
                const statRow = liveStats?.bySubject.find((s) => s.subject === spec.subject);
                const generated = statRow?.generated ?? 0;
                const published = statRow?.published ?? 0;
                const remaining = statRow?.remaining ?? Math.max(0, spec.target - published);
                const pct = Math.min(100, (published / spec.target) * 100);

                return (
                  <div
                    key={spec.subject}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                          {spec.subject}
                        </h3>
                        <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                          {published.toLocaleString()} / {spec.target.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-600"
                          style={{ width: `${Math.max(published > 0 ? 2 : 0, pct)}%` }}
                        />
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        Generated: <strong>{generated.toLocaleString()}</strong> · Remaining:{' '}
                        <strong>{remaining.toLocaleString()}</strong>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void startDeckSession({
                            mode: 'random',
                            count: 50,
                            subject: spec.subject,
                            title: `${spec.subject} Active Recall`,
                            targetTab: 'subjects',
                          })
                        }
                        className="flex-1 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        Practice
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSubjectFilter(spec.subject);
                          setTopicFilter('All');
                          setPage(1);
                          setSubTab('browse');
                        }}
                        className="flex-1 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        Browse All
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* DAILY CHALLENGES (50 / 100 / 200) TAB */}
      {subTab === 'challenges' && (
        <div className="space-y-5">
          {activeDeck.length > 0 &&
            (deckMode === 'challenge_50' ||
              deckMode === 'challenge_100' ||
              deckMode === 'challenge_200') &&
            renderDeckPlayer()}

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Daily High-Yield One-Liner Challenges
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Build daily CPSP recall stamina with 50, 100, or 200 question sprints.
                </p>
              </div>
              <select
                aria-label="Challenge subject scope"
                value={challengeSubject}
                onChange={(e) => setChallengeSubject(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs"
              >
                <option value="All">All 15 Subjects (Mixed)</option>
                {FCPS1_ONELINER_SUBJECTS.map((s) => (
                  <option key={s.subject} value={s.subject}>
                    {s.subject}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid md:grid-cols-3 gap-4">
              {[
                {
                  mode: 'challenge_50' as const,
                  count: 50,
                  title: 'Daily 50 Sprint',
                  desc: 'Rapid high-yield warm-up across core FCPS Part 1 concepts.',
                },
                {
                  mode: 'challenge_100' as const,
                  count: 100,
                  title: 'Daily 100 Standard',
                  desc: 'Full daily revision block matching CPSP basic science breadth.',
                },
                {
                  mode: 'challenge_200' as const,
                  count: 200,
                  title: 'Daily 200 Marathon',
                  desc: 'High-volume pre-exam consolidation sprint with weak-point capture.',
                },
              ].map((ch) => (
                <div
                  key={ch.mode}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="font-mono text-xs font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                      {ch.count} QUESTIONS
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{ch.title}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{ch.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void startDeckSession({
                        mode: ch.mode,
                        count: ch.count,
                        subject: challengeSubject,
                        title: `${ch.title} (${challengeSubject})`,
                        targetTab: 'challenges',
                      })
                    }
                    className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    {isPremium ? `Start ${ch.count}-Item Challenge` : 'Unlock with Premium'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TIMED EXAM MODE TAB */}
      {subTab === 'exam' && (
        <div className="space-y-5">
          {activeDeck.length > 0 && deckMode === 'timed_exam' && renderDeckPlayer()}

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Timed One-Liner Examination Mode
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Strict countdown assessment — automatically submits when time expires and records all
                missed items for revision.
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1" htmlFor="ol-exam-subj">
                  Subject Focus
                </label>
                <select
                  id="ol-exam-subj"
                  value={challengeSubject}
                  onChange={(e) => setChallengeSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="All">All 15 Subjects</option>
                  {FCPS1_ONELINER_SUBJECTS.map((s) => (
                    <option key={s.subject} value={s.subject}>
                      {s.subject}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1" htmlFor="ol-exam-cnt">
                  Question Count
                </label>
                <select
                  id="ol-exam-cnt"
                  value={timedCountOption}
                  onChange={(e) => setTimedCountOption(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {[10, 25, 50, 100].map((c) => (
                    <option key={c} value={c}>
                      {c} Questions
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1" htmlFor="ol-exam-pace">
                  Time per Question
                </label>
                <select
                  id="ol-exam-pace"
                  value={timedSecPerQ}
                  onChange={(e) => setTimedSecPerQ(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {[15, 30, 45, 60].map((s) => (
                    <option key={s} value={s}>
                      {s} seconds / question
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                void startDeckSession({
                  mode: 'timed_exam',
                  count: timedCountOption,
                  subject: challengeSubject,
                  title: `Timed Exam (${challengeSubject} · ${timedCountOption} Items)`,
                  targetTab: 'exam',
                  secondsPerQuestion: timedSecPerQ,
                })
              }
              className="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
            >
              {isPremium
                ? `Launch Timed Exam (${formatTimer(timedCountOption * timedSecPerQ)})`
                : 'Unlock Timed Exam with Premium'}
            </button>
          </div>
        </div>
      )}

      {/* WRONG-ANSWER REVISION & BOOKMARKS TAB */}
      {subTab === 'revision' && (
        <div className="space-y-5">
          {activeDeck.length > 0 && deckMode === 'wrong_revision' && renderDeckPlayer()}

          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Wrong-Answer Revision Queue
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {progress.wrongIds.length} items flagged for active revision
                  </p>
                </div>
                <button
                  type="button"
                  disabled={progress.wrongIds.length === 0}
                  onClick={() =>
                    void startDeckSession({
                      mode: 'wrong_revision',
                      count: progress.wrongIds.length,
                      subject: 'All',
                      title: 'Wrong-Answer Active Revision',
                      targetTab: 'revision',
                      idsOnly: progress.wrongIds,
                    })
                  }
                  className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Start Revision Drill
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBrowseScope('wrong');
                  setPage(1);
                  setSubTab('browse');
                }}
                className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
              >
                Inspect wrong items in browser →
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Bookmarked &amp; Favourites
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {state.bookmarks.oneLiners.length} saved high-yield bookmarks
                  </p>
                </div>
                <button
                  type="button"
                  disabled={state.bookmarks.oneLiners.length === 0}
                  onClick={() =>
                    void startDeckSession({
                      mode: 'wrong_revision',
                      count: state.bookmarks.oneLiners.length,
                      subject: 'All',
                      title: 'Bookmarked One-Liners Drill',
                      targetTab: 'revision',
                      idsOnly: state.bookmarks.oneLiners,
                    })
                  }
                  className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Drill Bookmarks
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBrowseScope('bookmarked');
                  setPage(1);
                  setSubTab('browse');
                }}
                className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
              >
                Inspect bookmarked items in browser →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PROGRESS & OFFLINE ANALYTICS TAB */}
      {subTab === 'analytics' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Marked Learned</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400 mt-1">
                {progress.learnedIds.length.toLocaleString()}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Recall Accuracy</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {overallRecallAccuracy}%
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {totalRecallCorrect}/{totalRecallAttempts} graded
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Wrong Revision Queue</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
                {progress.wrongIds.length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Offline Cached Set</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {progress.offlineCachedCount.toLocaleString()}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {progress.lastOfflineSyncAt
                  ? `Synced ${new Date(progress.lastOfflineSyncAt).toLocaleDateString()}`
                  : 'Click Cache Offline above'}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              15-Subject Verification &amp; Performance Matrix
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Subject</th>
                    <th className="py-2 pr-3 text-right">Target</th>
                    <th className="py-2 pr-3 text-right">Generated</th>
                    <th className="py-2 pr-3 text-right">Published</th>
                    <th className="py-2 pr-3 text-right">Remaining</th>
                    <th className="py-2 text-right">Your Recall</th>
                  </tr>
                </thead>
                <tbody>
                  {FCPS1_ONELINER_SUBJECTS.map((spec) => {
                    const row = liveStats?.bySubject.find((s) => s.subject === spec.subject);
                    const rec = progress.subjectAttempts[spec.subject];
                    const recTotal = rec ? rec.correct + rec.wrong : 0;
                    const recAcc = recTotal > 0 ? `${Math.round((rec.correct / recTotal) * 100)}%` : '—';
                    return (
                      <tr
                        key={spec.subject}
                        className="border-b border-slate-100 dark:border-slate-800"
                      >
                        <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">
                          {spec.subject}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {spec.target.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-teal-700 dark:text-teal-400">
                          {(row?.generated ?? 0).toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                          {(row?.published ?? 0).toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-500">
                          {(row?.remaining ?? spec.target).toLocaleString()}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums">{recAcc}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {progress.challengeHistory.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Recent Challenge &amp; Timed Exam Attempts
              </h3>
              <div className="space-y-2 text-xs">
                {progress.challengeHistory.slice(0, 10).map((att) => (
                  <div
                    key={att.id}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold text-slate-900 dark:text-white uppercase">
                        {att.mode.replace('_', ' ')}
                      </span>{' '}
                      <span className="text-slate-500 dark:text-slate-400">
                        · {att.subject} · {new Date(att.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-teal-700 dark:text-teal-400">
                      {att.correct}/{att.total} ({att.accuracyPct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
