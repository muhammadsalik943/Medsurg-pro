import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ACADEMIC_LEVELS, ALL_SPECIALTIES, Q_COLLECTIONS } from '../data/curriculum';
import { matchesSubjectFilter } from '../data/firstYearMbbs';
import { matchesMbbsSubjectFilter } from '../data/mbbs10kPlan';
import type {
  AppState,
  BankStatsResponse,
  ExamReport,
  McqBankBatch,
  McqItem,
  UnfinishedExamState,
} from '../types/medical';
import { gradeExamAttempt } from '../utils/medicalEngine';
import {
  FREE_DAILY_EXAM_LIMIT,
  FREE_MAX_EXAM_QUESTIONS,
  getFreeQuotaRemaining,
  isPremiumAcademicLevel,
  isPremiumCollection,
} from '../utils/subscriptionAccess';

export interface ExamLaunchRequest {
  key: number;
  title: string;
  academicLevel?: string;
  collection?: string;
  subject?: string;
  topic?: string;
  difficultyLevel?: number;
  count: number;
  minutes: number;
  negativeMarking?: boolean;
}

interface McqEngineViewProps {
  state: AppState;
  bankStats?: BankStatsResponse | null;
  isPremium?: boolean;
  isOwner?: boolean;
  selectedMcqId?: string | null;
  onSelectMcqId?: (mcqId: string | null) => void;
  todayAnswers?: number;
  todayExamCount?: number;
  filterCollection: string;
  filterSubject: string;
  filterDifficulty: string;
  filterAcademicLevel?: string;
  filterTopic?: string;
  filterDifficultyLevel?: number;
  filterBookmarkedOnly?: boolean;
  filterWrongOnly?: boolean;
  pendingExamLaunch?: ExamLaunchRequest | null;
  onFilterCollectionChange: (val: string) => void;
  onFilterSubjectChange: (val: string) => void;
  onFilterDifficultyChange: (val: string) => void;
  onFilterAcademicLevelChange?: (val: string) => void;
  onFilterTopicChange?: (val: string) => void;
  onFilterDifficultyLevelChange?: (val: number) => void;
  onFilterBookmarkedOnlyChange?: (val: boolean) => void;
  onFilterWrongOnlyChange?: (val: boolean) => void;
  onRecordAnswer: (mcq: McqItem, selectedIndex: number) => void;
  onToggleBookmarkMcq: (mcqId: string) => void;
  onConvertToFlashcard?: (mcq: McqItem) => void;
  onReportMcq: (mcqId: string) => void;
  onSaveUnfinishedExam: (exam: UnfinishedExamState | null) => void;
  onCompleteExam: (report: ExamReport, title: string, answers: Record<string, number>) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
  onAddMcq?: () => void;
  onNavigateSubscriptions?: () => void;
}

const PAGE_SIZE = 25;

export const McqEngineView: React.FC<McqEngineViewProps> = ({
  state,
  bankStats = null,
  isPremium = false,
  isOwner = false,
  selectedMcqId = null,
  onSelectMcqId,
  todayAnswers = 0,
  todayExamCount = 0,
  filterCollection,
  filterSubject,
  filterDifficulty,
  filterAcademicLevel: controlledAcademicLevel,
  filterTopic: controlledTopic,
  filterDifficultyLevel: controlledDiffLevel,
  filterBookmarkedOnly: controlledBookmarkedOnly,
  filterWrongOnly: controlledWrongOnly,
  pendingExamLaunch,
  onFilterCollectionChange,
  onFilterSubjectChange,
  onFilterDifficultyChange,
  onFilterAcademicLevelChange,
  onFilterTopicChange,
  onFilterDifficultyLevelChange,
  onFilterBookmarkedOnlyChange,
  onFilterWrongOnlyChange,
  onRecordAnswer,
  onToggleBookmarkMcq,
  onConvertToFlashcard,
  onReportMcq,
  onSaveUnfinishedExam,
  onCompleteExam,
  onNotify,
  onAddMcq,
  onNavigateSubscriptions,
}) => {
  const effectivePremium = Boolean(isPremium || isOwner);
  const quota = getFreeQuotaRemaining(todayAnswers, effectivePremium);
  const freeExamsRemaining = effectivePremium ? Infinity : Math.max(0, FREE_DAILY_EXAM_LIMIT - todayExamCount);
  const [mode, setMode] = useState<'practice' | 'flashcard' | 'exam' | 'review'>('practice');
  const [mcqIndex, setMcqIndex] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);

  const [filterCourse, setFilterCourse] = useState('All');
  const [localAcademicLevel, setLocalAcademicLevel] = useState('All');
  const [filterSpecialty, setFilterSpecialty] = useState('All');
  const [filterChapter, setFilterChapter] = useState('All');
  const [localTopic, setLocalTopic] = useState('All');
  const [localDiffLevel, setLocalDiffLevel] = useState(0);
  const [localBookmarkedOnly, setLocalBookmarkedOnly] = useState(false);
  const [localWrongOnly, setLocalWrongOnly] = useState(false);
  const [bankBatchFilter, setBankBatchFilter] = useState<'All' | McqBankBatch>('All');
  const [optionsCountFilter, setOptionsCountFilter] = useState<0 | 4 | 5>(0);
  const [randomOrder, setRandomOrder] = useState(false);
  const [randomNonce, setRandomNonce] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Server-paginated question state (prevents loading 200k rows into client memory)
  const [serverPage, setServerPage] = useState(1);
  const [serverItems, setServerItems] = useState<McqItem[]>([]);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [serverTotalPages, setServerTotalPages] = useState(1);
  const [loadingBank, setLoadingBank] = useState(false);
  const [bankError, setBankError] = useState<string | null>(null);
  const [showAnalyticsPanel, setShowAnalyticsPanel] = useState(false);

  // Dedicated Deep-Linked Question Detail state (/mcqs?mcq=<id>)
  const [detailMcq, setDetailMcq] = useState<McqItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLocked, setDetailLocked] = useState(false);
  const [detailLockReason, setDetailLockReason] = useState<string | null>(null);
  const [detailSelectedOpt, setDetailSelectedOpt] = useState<number | null>(null);
  const [detailSubmitted, setDetailSubmitted] = useState(false);

  const filterAcademicLevel = controlledAcademicLevel ?? localAcademicLevel;
  const setFilterAcademicLevel = (v: string) => {
    setLocalAcademicLevel(v);
    onFilterAcademicLevelChange?.(v);
  };
  const filterTopic = controlledTopic ?? localTopic;
  const setFilterTopic = (v: string) => {
    setLocalTopic(v);
    onFilterTopicChange?.(v);
  };
  const filterDifficultyLevel = controlledDiffLevel ?? localDiffLevel;
  const setFilterDifficultyLevel = (v: number) => {
    setLocalDiffLevel(v);
    onFilterDifficultyLevelChange?.(v);
  };
  const filterBookmarkedOnly = controlledBookmarkedOnly ?? localBookmarkedOnly;
  const setFilterBookmarkedOnly = (v: boolean) => {
    setLocalBookmarkedOnly(v);
    onFilterBookmarkedOnlyChange?.(v);
  };
  const filterWrongOnly = controlledWrongOnly ?? localWrongOnly;
  const setFilterWrongOnly = (v: boolean) => {
    setLocalWrongOnly(v);
    onFilterWrongOnlyChange?.(v);
  };

  // Custom Question-Paper Generator state
  const [showExamBuilder, setShowExamBuilder] = useState(false);
  const [paperAcademicLevel, setPaperAcademicLevel] = useState('All');
  const [paperCollection, setPaperCollection] = useState('All');
  const [paperSpecialty, setPaperSpecialty] = useState('All');
  const [paperTopic, setPaperTopic] = useState('All');
  const [paperDifficulty, setPaperDifficulty] = useState('All');
  const [paperOptionsCount, setPaperOptionsCount] = useState<0 | 4 | 5>(0);
  const [paperMatchingTotal, setPaperMatchingTotal] = useState<number | null>(null);
  const [examCount, setExamCount] = useState(15);
  const [examMins, setExamMins] = useState(20);
  const [negativeMarking, setNegativeMarking] = useState(false);

  const [activeExam, setActiveExam] = useState<UnfinishedExamState | null>(null);
  const [activeExamTitle, setActiveExamTitle] = useState<string>('Custom Examination');
  const [lastReport, setLastReport] = useState<ExamReport | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 240);
    return () => window.clearTimeout(id);
  }, [searchTerm]);

  const publishedMcqs = useMemo(
    () => state.mcqs.filter((m) => (!m.status || m.status === 'published') && m.bankSource !== 'sample'),
    [state.mcqs]
  );

  const wrongMcqIds = useMemo(
    () => new Set(state.userAnswers.filter((a) => !a.correct).map((a) => a.mcqId)),
    [state.userAnswers]
  );

  const collections = ['All', ...Q_COLLECTIONS.filter((c) => c.type === 'mcq').map((c) => c.id)];
  const academicLevels = ['All', ...ACADEMIC_LEVELS];
  const specialties = useMemo(() => {
    const set = new Set<string>(ALL_SPECIALTIES);
    publishedMcqs.forEach((m) => {
      if (m.specialty) set.add(m.specialty);
      if (m.subject) set.add(m.subject);
    });
    Object.keys(bankStats?.bySpecialty || {}).forEach((sp) => set.add(sp));
    return ['All', ...Array.from(set).sort()];
  }, [publishedMcqs, bankStats?.bySpecialty]);

  const subjects = useMemo(() => {
    const raw = new Set<string>(ALL_SPECIALTIES);
    publishedMcqs.forEach((m) => {
      if (m.subject) raw.add(m.subject);
    });
    if (filterAcademicLevel === '1st Year MBBS') {
      raw.add('Anatomy');
      raw.add('Physiology');
      raw.add('Biochemistry');
    }
    return ['All', ...Array.from(raw).sort()];
  }, [publishedMcqs, filterAcademicLevel]);

  const chapters = useMemo(() => {
    const sourcePool = serverItems.length > 0 ? serverItems : publishedMcqs;
    const scoped = sourcePool.filter(
      (m) =>
        (filterCourse === 'All' || m.course === filterCourse) &&
        (filterAcademicLevel === 'All' || m.academicLevel === filterAcademicLevel) &&
        (filterSubject === 'All' || matchesSubjectFilter(m, filterSubject) || matchesMbbsSubjectFilter(m, filterSubject))
    );
    return ['All', ...Array.from(new Set(scoped.map((m) => m.chapter).filter(Boolean) as string[])).sort()];
  }, [serverItems, publishedMcqs, filterCourse, filterAcademicLevel, filterSubject]);

  const topics = useMemo(() => {
    const sourcePool = serverItems.length > 0 ? serverItems : publishedMcqs;
    const scoped = sourcePool.filter(
      (m) =>
        (filterCourse === 'All' || m.course === filterCourse) &&
        (filterAcademicLevel === 'All' || m.academicLevel === filterAcademicLevel) &&
        (filterSpecialty === 'All' || matchesSubjectFilter(m, filterSpecialty) || matchesMbbsSubjectFilter(m, filterSpecialty)) &&
        (filterChapter === 'All' || m.chapter === filterChapter) &&
        (matchesSubjectFilter(m, filterSubject) || matchesMbbsSubjectFilter(m, filterSubject))
    );
    return ['All', ...Array.from(new Set(scoped.map((m) => m.topic).filter(Boolean))).sort()];
  }, [serverItems, publishedMcqs, filterCourse, filterAcademicLevel, filterSpecialty, filterChapter, filterSubject]);

  const difficulties = [
    'All',
    'Basic',
    'Intermediate',
    'Advanced',
    'Expert',
    'Easy',
    'Moderate',
    'Difficult',
    'Very Difficult',
  ];

  // Fetch deep-linked individual MCQ (/mcqs?mcq=<id>)
  const fetchSelectedMcqDetail = useCallback(async (mcqId: string) => {
    setDetailLoading(true);
    setDetailError(null);
    setDetailLocked(false);
    setDetailLockReason(null);
    setDetailSelectedOpt(null);
    setDetailSubmitted(false);
    try {
      const res = await fetch(`/api/bank/questions/${encodeURIComponent(mcqId)}`, {
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 || data?.accessLocked || data?.item?.accessLocked) {
        setDetailMcq((data?.item as McqItem) || null);
        setDetailLocked(true);
        setDetailLockReason(
          data?.error ||
            data?.lockReason ||
            'This is a Premium MCQ. Upgrade to MedSurg Pro Premium to view answers and explanations.'
        );
        return;
      }
      if (!res.ok || !data?.item) {
        setDetailMcq(null);
        setDetailError(data?.error || 'Could not find that MCQ in the database.');
        return;
      }
      setDetailMcq(data.item as McqItem);
    } catch {
      setDetailMcq(null);
      setDetailError('Network error while loading the selected MCQ.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedMcqId) {
      setDetailMcq(null);
      setDetailError(null);
      setDetailLocked(false);
      setDetailLockReason(null);
      return;
    }
    void fetchSelectedMcqDetail(selectedMcqId);
  }, [selectedMcqId, effectivePremium, isOwner, fetchSelectedMcqDetail]);

  // Fetch paginated slice directly from SQLite-backed backend
  const fetchPaginatedBank = useCallback(async () => {
    if (filterBookmarkedOnly || filterWrongOnly) {
      let targetIds: string[] = [];
      if (filterBookmarkedOnly && filterWrongOnly) {
        targetIds = state.bookmarks.mcqs.filter((id) => wrongMcqIds.has(id));
      } else if (filterBookmarkedOnly) {
        targetIds = state.bookmarks.mcqs;
      } else {
        targetIds = Array.from(wrongMcqIds);
      }
      if (targetIds.length === 0) {
        setServerItems([]);
        setServerTotal(0);
        setServerTotalPages(1);
        return;
      }
    }

    setLoadingBank(true);
    setBankError(null);
    try {
      const qs = new URLSearchParams({
        type: 'mcq',
        status: 'published',
        page: String(serverPage),
        pageSize: String(PAGE_SIZE),
      });

      const effectiveCollection =
        !effectivePremium &&
        filterCourse === 'All' &&
        filterCollection === 'All' &&
        filterAcademicLevel === 'All' &&
        filterSubject === 'All' &&
        !filterBookmarkedOnly &&
        !filterWrongOnly
          ? 'MBBS_MCQs'
          : filterCollection;

      if (filterCourse !== 'All') qs.set('course', filterCourse);
      if (effectiveCollection !== 'All') qs.set('collection', effectiveCollection);
      if (filterAcademicLevel !== 'All') qs.set('academicLevel', filterAcademicLevel);
      if (filterSpecialty !== 'All') qs.set('specialty', filterSpecialty);
      if (filterSubject !== 'All') qs.set('subject', filterSubject);
      if (filterChapter !== 'All') qs.set('chapter', filterChapter);
      if (filterTopic !== 'All') qs.set('topic', filterTopic);
      if (filterDifficulty !== 'All') qs.set('difficulty', filterDifficulty);
      if (filterDifficultyLevel > 0) qs.set('difficultyLevel', String(filterDifficultyLevel));
      if (bankBatchFilter !== 'All') qs.set('bankBatch', bankBatchFilter);
      if (optionsCountFilter > 0) qs.set('optionsCount', String(optionsCountFilter));
      if (randomOrder) qs.set('random', '1');
      if (debouncedSearch) qs.set('q', debouncedSearch);

      if (filterBookmarkedOnly || filterWrongOnly) {
        const ids =
          filterBookmarkedOnly && filterWrongOnly
            ? state.bookmarks.mcqs.filter((id) => wrongMcqIds.has(id))
            : filterBookmarkedOnly
              ? state.bookmarks.mcqs
              : Array.from(wrongMcqIds);
        qs.set('ids', ids.slice(0, 500).join(','));
      }

      const res = await fetch(`/api/bank/questions?${qs.toString()}`, {
        credentials: 'same-origin',
      });
      if (res.ok) {
        const data = await res.json();
        const items: McqItem[] = Array.isArray(data.items)
          ? data.items.map((r: { item: McqItem }) => r.item)
          : [];
        setServerItems(items);
        setServerTotal(Number(data.total) || 0);
        setServerTotalPages(Math.max(1, Number(data.totalPages) || 1));
      } else {
        setBankError('Unable to fetch filtered MCQs from the database.');
      }
    } catch {
      setBankError('Network error while contacting MCQ bank.');
    } finally {
      setLoadingBank(false);
    }
  }, [
    effectivePremium,
    filterCourse,
    filterCollection,
    filterAcademicLevel,
    filterSpecialty,
    filterSubject,
    filterChapter,
    filterTopic,
    filterDifficulty,
    filterDifficultyLevel,
    bankBatchFilter,
    optionsCountFilter,
    filterBookmarkedOnly,
    filterWrongOnly,
    state.bookmarks.mcqs,
    wrongMcqIds,
    debouncedSearch,
    serverPage,
    randomOrder,
    randomNonce,
  ]);

  useEffect(() => {
    void fetchPaginatedBank();
  }, [fetchPaginatedBank]);

  // Fallback local filtering ONLY when server response has not arrived
  const localFilteredFallback = useMemo(() => {
    const q = debouncedSearch.toLowerCase();
    return publishedMcqs.filter((m) => {
      if (filterCollection !== 'All' && m.collection !== filterCollection) return false;
      if (filterAcademicLevel !== 'All' && m.academicLevel !== filterAcademicLevel) return false;
      if (
        filterSpecialty !== 'All' &&
        !matchesSubjectFilter(m, filterSpecialty) &&
        !matchesMbbsSubjectFilter(m, filterSpecialty)
      ) {
        return false;
      }
      if (!matchesSubjectFilter(m, filterSubject) && !matchesMbbsSubjectFilter(m, filterSubject)) return false;
      if (filterTopic !== 'All' && m.topic !== filterTopic) return false;
      if (filterDifficulty !== 'All' && m.difficulty !== filterDifficulty) return false;
      if (filterDifficultyLevel > 0 && m.difficultyLevel !== filterDifficultyLevel) return false;
      if (bankBatchFilter !== 'All' && m.bankBatch !== bankBatchFilter) return false;
      if (optionsCountFilter > 0 && m.options.length !== optionsCountFilter) return false;
      if (filterBookmarkedOnly && !state.bookmarks.mcqs.includes(m.id)) return false;
      if (filterWrongOnly && !wrongMcqIds.has(m.id)) return false;
      if (q) {
        const text = `${m.id} ${m.question} ${m.subject} ${m.specialty} ${m.topic} ${m.subtopic || ''} ${m.learningObjective || ''} ${m.pearl || ''} ${m.reference}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [
    publishedMcqs,
    filterCollection,
    filterAcademicLevel,
    filterSpecialty,
    filterSubject,
    filterTopic,
    filterDifficulty,
    filterDifficultyLevel,
    bankBatchFilter,
    optionsCountFilter,
    filterBookmarkedOnly,
    filterWrongOnly,
    state.bookmarks.mcqs,
    wrongMcqIds,
    debouncedSearch,
  ]);

  const activeList = serverTotal !== null ? serverItems : localFilteredFallback;
  const totalMatchingCount = serverTotal !== null ? serverTotal : localFilteredFallback.length;
  const safeIndex = mcqIndex >= activeList.length ? 0 : mcqIndex;
  const currentMcq = activeList[safeIndex];
  const globalPosition = (serverPage - 1) * PAGE_SIZE + safeIndex + 1;

  // Live Custom Paper Builder pool count from SQLite
  useEffect(() => {
    if (!showExamBuilder) return;
    let cancelled = false;
    const checkPool = async () => {
      try {
        const qs = new URLSearchParams({
          type: 'mcq',
          status: 'published',
          page: '1',
          pageSize: '1',
        });
        if (paperAcademicLevel !== 'All') qs.set('academicLevel', paperAcademicLevel);
        if (paperCollection !== 'All') qs.set('collection', paperCollection);
        if (paperSpecialty !== 'All') qs.set('specialty', paperSpecialty);
        if (paperTopic !== 'All') qs.set('topic', paperTopic);
        if (paperDifficulty !== 'All') qs.set('difficulty', paperDifficulty);
        if (paperOptionsCount > 0) qs.set('optionsCount', String(paperOptionsCount));
        const res = await fetch(`/api/bank/questions?${qs.toString()}`, {
          credentials: 'same-origin',
        });
        if (!cancelled && res.ok) {
          const data = await res.json();
          setPaperMatchingTotal(Number(data.total) || 0);
        }
      } catch {
        /* ignore transient fetch failure */
      }
    };
    void checkPool();
    return () => {
      cancelled = true;
    };
  }, [
    showExamBuilder,
    paperAcademicLevel,
    paperCollection,
    paperSpecialty,
    paperTopic,
    paperDifficulty,
    paperOptionsCount,
  ]);

  const paperMatchingFallback = useMemo(() => {
    return publishedMcqs.filter((m) => {
      if (paperAcademicLevel !== 'All' && m.academicLevel !== paperAcademicLevel) return false;
      if (paperCollection !== 'All' && m.collection !== paperCollection) return false;
      if (
        paperSpecialty !== 'All' &&
        !matchesSubjectFilter(m, paperSpecialty) &&
        !matchesMbbsSubjectFilter(m, paperSpecialty)
      ) {
        return false;
      }
      if (paperTopic !== 'All' && m.topic !== paperTopic) return false;
      if (paperDifficulty !== 'All' && m.difficulty !== paperDifficulty) return false;
      if (paperOptionsCount > 0 && m.options.length !== paperOptionsCount) return false;
      return true;
    });
  }, [
    publishedMcqs,
    paperAcademicLevel,
    paperCollection,
    paperSpecialty,
    paperTopic,
    paperDifficulty,
    paperOptionsCount,
  ]);

  const effectivePaperPoolCount =
    paperMatchingTotal !== null ? paperMatchingTotal : paperMatchingFallback.length;

  const finishExam = (examToGrade: UnfinishedExamState) => {
    const durationSec = Math.max(1, Math.round((Date.now() - examToGrade.startTime) / 1000));
    const report = gradeExamAttempt(
      examToGrade.questions,
      examToGrade.answers,
      examToGrade.negativeMarking,
      durationSec
    );
    onCompleteExam(
      report,
      activeExamTitle || `Custom Paper (${examToGrade.questions.length} Qs)`,
      examToGrade.answers
    );
    setActiveExam(null);
    setLastReport(report);
    setMode('review');
    onNotify(`Exam graded: ${report.correct}/${report.total} correct (${report.pct}%).`, 'success');
  };

  useEffect(() => {
    if (mode !== 'exam' || !activeExam) return;
    if (activeExam.remainingSec <= 0) {
      finishExam(activeExam);
      return;
    }
    const id = window.setTimeout(() => {
      setActiveExam((prev) =>
        prev ? { ...prev, remainingSec: Math.max(0, prev.remainingSec - 1) } : null
      );
    }, 1000);
    return () => window.clearTimeout(id);
  }, [mode, activeExam?.remainingSec]);

  useEffect(() => {
    if (mode === 'exam' && activeExam && activeExam.remainingSec > 0) {
      onSaveUnfinishedExam(activeExam);
    }
  }, [mode, activeExam]);

  const startExamSession = (qs: McqItem[], mins: number, neg: boolean, title?: string) => {
    const session: UnfinishedExamState = {
      questions: qs,
      answers: {},
      negativeMarking: neg,
      startTime: Date.now(),
      remainingSec: mins * 60,
    };
    setActiveExamTitle(title || `Custom Paper (${qs.length} Qs)`);
    setActiveExam(session);
    onSaveUnfinishedExam(session);
    setMcqIndex(0);
    setMode('exam');
  };

  const launchServerSampledExam = async (opts: {
    title: string;
    academicLevel?: string;
    collection?: string;
    specialty?: string;
    subject?: string;
    topic?: string;
    difficulty?: string;
    difficultyLevel?: number;
    optionsCount?: number;
    count: number;
    minutes: number;
    negativeMarking: boolean;
  }) => {
    if (!effectivePremium) {
      if (isPremiumAcademicLevel(opts.academicLevel) || isPremiumCollection(opts.collection)) {
        onNotify('FCPS & Postgraduate mock exams require a Premium subscription.', 'warn');
        onNavigateSubscriptions?.();
        return;
      }
      if (freeExamsRemaining <= 0) {
        onNotify(
          `Free plan allows ${FREE_DAILY_EXAM_LIMIT} practice quiz per day. Upgrade to Premium for unlimited timed mock exams.`,
          'warn'
        );
        onNavigateSubscriptions?.();
        return;
      }
      if (opts.count > FREE_MAX_EXAM_QUESTIONS) {
        opts = {
          ...opts,
          count: FREE_MAX_EXAM_QUESTIONS,
          minutes: Math.min(opts.minutes, FREE_MAX_EXAM_QUESTIONS),
        };
        onNotify(`Free plan timed quiz is capped at ${FREE_MAX_EXAM_QUESTIONS} questions.`, 'info');
      }
      if (!opts.academicLevel || opts.academicLevel === 'All') {
        opts = { ...opts, collection: 'MBBS_MCQs' };
      }
    }
    try {
      const endpoint =
        opts.academicLevel === 'Final Year MBBS'
          ? '/api/final-year/exam-paper'
          : '/api/bank/exam-paper';
      const payload =
        opts.academicLevel === 'Final Year MBBS'
          ? {
              mode:
                opts.title.toLowerCase().includes('full-length')
                  ? 'full_length'
                  : opts.title.toLowerCase().includes('vignette')
                    ? 'vignette'
                    : opts.title.toLowerCase().includes('previous exam')
                      ? 'previous_style'
                      : opts.title.toLowerCase().includes('difficult')
                        ? 'difficult'
                        : opts.title.toLowerCase().includes('timed')
                          ? 'timed'
                          : 'mock',
              subject: opts.subject,
              topic: opts.topic,
              difficultyLevel: opts.difficultyLevel,
              count: opts.count,
            }
          : opts;
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.questions) && data.questions.length > 0) {
          startExamSession(data.questions, opts.minutes, opts.negativeMarking, opts.title);
          return;
        }
      }
    } catch {
      /* fallback to client pool below */
    }

    const fallbackPool = publishedMcqs.filter((m) => {
      if (opts.academicLevel && opts.academicLevel !== 'All' && m.academicLevel !== opts.academicLevel) return false;
      if (opts.collection && opts.collection !== 'All' && m.collection !== opts.collection) return false;
      if (opts.subject && !matchesSubjectFilter(m, opts.subject) && !matchesMbbsSubjectFilter(m, opts.subject)) {
        return false;
      }
      if (opts.topic && opts.topic !== 'All' && m.topic !== opts.topic) return false;
      if (opts.difficulty && opts.difficulty !== 'All' && m.difficulty !== opts.difficulty) return false;
      if (opts.difficultyLevel && opts.difficultyLevel > 0 && m.difficultyLevel !== opts.difficultyLevel) return false;
      if (opts.optionsCount && opts.optionsCount > 0 && m.options.length !== opts.optionsCount) return false;
      return true;
    });
    const pool = fallbackPool.length > 0 ? fallbackPool : publishedMcqs;
    if (pool.length === 0) {
      onNotify('No published MCQs match the selected exam criteria.', 'warn');
      return;
    }
    const qs = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.min(pool.length, opts.count));
    startExamSession(qs, opts.minutes, opts.negativeMarking, opts.title);
  };

  useEffect(() => {
    if (!pendingExamLaunch) return;
    void launchServerSampledExam({
      title: pendingExamLaunch.title,
      academicLevel: pendingExamLaunch.academicLevel,
      collection: pendingExamLaunch.collection,
      subject: pendingExamLaunch.subject,
      topic: pendingExamLaunch.topic,
      difficultyLevel: pendingExamLaunch.difficultyLevel,
      count: pendingExamLaunch.count,
      minutes: pendingExamLaunch.minutes,
      negativeMarking: Boolean(pendingExamLaunch.negativeMarking),
    });
  }, [pendingExamLaunch?.key]);

  const handleStartCustomExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (effectivePaperPoolCount === 0) {
      onNotify('No published MCQs match the selected paper criteria.', 'warn');
      return;
    }
    const count = Math.min(effectivePaperPoolCount, Math.max(1, examCount));
    const mins = Math.max(1, examMins);
    setShowExamBuilder(false);
    void launchServerSampledExam({
      title: `${paperAcademicLevel !== 'All' ? paperAcademicLevel : 'Custom'} Paper (${count} Qs)`,
      academicLevel: paperAcademicLevel,
      collection: paperCollection,
      specialty: paperSpecialty,
      topic: paperTopic,
      difficulty: paperDifficulty,
      optionsCount: paperOptionsCount || undefined,
      count,
      minutes: mins,
      negativeMarking,
    });
  };

  const handleStartPreset = (colId: string, academicLevel?: string, label?: string) => {
    void launchServerSampledExam({
      title: label || `${colId} Mock Exam`,
      collection: colId === 'All' ? undefined : colId,
      academicLevel,
      count: 20,
      minutes: 20,
      negativeMarking: colId.includes('FCPS') || colId.includes('Postgraduate'),
    });
  };

  const handlePrevItem = () => {
    if (safeIndex > 0) {
      setMcqIndex((i) => i - 1);
      setShowAnswer(false);
      setSelectedOpt(null);
    } else if (serverPage > 1) {
      setServerPage((p) => p - 1);
      setMcqIndex(PAGE_SIZE - 1);
      setShowAnswer(false);
      setSelectedOpt(null);
    }
  };

  const handleNextItem = () => {
    if (safeIndex < activeList.length - 1) {
      setMcqIndex((i) => i + 1);
      setShowAnswer(false);
      setSelectedOpt(null);
    } else if (serverPage < serverTotalPages) {
      setServerPage((p) => p + 1);
      setMcqIndex(0);
      setShowAnswer(false);
      setSelectedOpt(null);
    }
  };

  const publishedTotalDisplay =
    bankStats?.mcqs.published ?? (serverTotal !== null ? serverTotal : null);
  const fiveOptionTotalDisplay =
    bankStats?.expansion200k?.fiveOptionCount ?? 0;

  if (mode === 'exam' && activeExam) {
    const q = activeExam.questions[Math.min(mcqIndex, activeExam.questions.length - 1)];
    const mins = Math.floor(activeExam.remainingSec / 60);
    const secs = String(activeExam.remainingSec % 60).padStart(2, '0');
    const answeredCount = Object.keys(activeExam.answers).length;

    return (
      <div className="space-y-5 max-w-4xl mx-auto">
        <div className="bg-slate-900 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-teal-300 font-semibold">
              {activeExamTitle}
              {activeExam.negativeMarking ? ' · Negative Marking (-0.25)' : ''}
            </div>
            <div className="font-bold tabular-nums">
              Question {mcqIndex + 1} of {activeExam.questions.length} · Answered {answeredCount}/
              {activeExam.questions.length}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="px-3 py-1 rounded-lg bg-slate-800 font-mono tabular-nums font-semibold">
              {mins}:{secs}
            </span>
            <button
              type="button"
              onClick={() => finishExam(activeExam)}
              className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold text-xs whitespace-nowrap shrink-0"
            >
              Finish &amp; Grade
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-teal-700 dark:text-teal-400">{q.specialty || q.subject}</span>
            <span aria-hidden="true">·</span>
            <span>{q.topic}</span>
            <span aria-hidden="true">·</span>
            <span>{q.academicLevel}</span>
            <span aria-hidden="true">·</span>
            <span>{q.difficulty}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{q.options.length}-Option (A–{String.fromCharCode(64 + q.options.length)})</span>
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{q.question}</h2>
          {q.imageFindings && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
              <strong className="text-slate-900 dark:text-white">Diagnostic / Imaging Findings:</strong>{' '}
              {q.imageFindings}
            </div>
          )}
          <div className="space-y-2.5">
            {q.options.map((opt, i) => {
              const picked = activeExam.answers[q.id] === i;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    const updated = {
                      ...activeExam,
                      answers: { ...activeExam.answers, [q.id]: i },
                    };
                    setActiveExam(updated);
                    onSaveUnfinishedExam(updated);
                  }}
                  className={`w-full text-left p-3.5 rounded-lg border text-sm transition-colors ${
                    picked
                      ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-slate-900 dark:text-white font-semibold'
                      : 'border-slate-200 dark:border-slate-700 hover:border-teal-500'
                  }`}
                >
                  <span className="font-mono font-bold mr-2">{String.fromCharCode(65 + i)}.</span>
                  {opt}
                </button>
              );
            })}
          </div>
          <div className="flex justify-between pt-2">
            <button
              type="button"
              disabled={mcqIndex === 0}
              onClick={() => setMcqIndex((i) => Math.max(0, i - 1))}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={mcqIndex >= activeExam.questions.length - 1}
              onClick={() => setMcqIndex((i) => Math.min(activeExam.questions.length - 1, i + 1))}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-sm disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Advanced MCQ Engine (4-Option &amp; 5-Option Bank)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
            Total MCQs:{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {publishedTotalDisplay !== null ? publishedTotalDisplay.toLocaleString() : '—'}
            </strong>{' '}
            published
            {fiveOptionTotalDisplay > 0 && (
              <>
                {' '}
                (<strong className="font-mono">{fiveOptionTotalDisplay.toLocaleString()}</strong> 5-option A–E)
              </>
            )}{' '}
            · Practice, Flashcards, Custom Papers &amp; Negative Marking Simulations.
            {isOwner ? (
              <>
                {' '}
                · <strong className="text-teal-700 dark:text-teal-300">Owner Full Access (Unrestricted)</strong>
              </>
            ) : !effectivePremium ? (
              <>
                {' '}
                · Free Daily Quota:{' '}
                <strong className="font-mono text-amber-700 dark:text-amber-300">
                  {quota.remaining}/{quota.limit} MCQs · {freeExamsRemaining}/{FREE_DAILY_EXAM_LIMIT} quiz
                </strong>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onAddMcq && (
            <button
              type="button"
              onClick={onAddMcq}
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              + Add MCQ
            </button>
          )}
          {state.unfinishedExam && (
            <button
              type="button"
              onClick={() => {
                setActiveExam(state.unfinishedExam);
                setMcqIndex(0);
                setMode('exam');
              }}
              className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Resume Exam ({Object.keys(state.unfinishedExam.answers).length}/
              {state.unfinishedExam.questions.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === 'flashcard' ? 'practice' : 'flashcard'));
              setShowAnswer(false);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
              mode === 'flashcard'
                ? 'bg-slate-900 text-white dark:bg-teal-600'
                : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {mode === 'flashcard' ? 'Exit Flashcard Mode' : 'Flashcard Mode'}
          </button>
          <button
            type="button"
            onClick={() =>
              void launchServerSampledExam({
                title:
                  filterAcademicLevel !== 'All'
                    ? `${filterAcademicLevel} Random MCQ Test`
                    : 'Random MCQ Test (20 Qs)',
                academicLevel: filterAcademicLevel,
                subject: filterSubject,
                difficultyLevel: filterDifficultyLevel > 0 ? filterDifficultyLevel : undefined,
                optionsCount: optionsCountFilter || undefined,
                count: 20,
                minutes: 20,
                negativeMarking: false,
              })
            }
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-teal-500 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Random MCQ Test
          </button>
          <button
            type="button"
            onClick={() =>
              void launchServerSampledExam({
                title: 'Daily MCQ Challenge (10 Qs)',
                academicLevel: filterAcademicLevel,
                count: 10,
                minutes: 12,
                negativeMarking: false,
              })
            }
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-amber-500 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Daily Challenge
          </button>
          <button
            type="button"
            onClick={() => setShowExamBuilder(true)}
            className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Custom Paper Builder
          </button>
          <button
            type="button"
            onClick={() => {
              if (wrongMcqIds.size === 0) {
                onNotify('No wrong answers recorded yet.', 'info');
                return;
              }
              setFilterWrongOnly(!filterWrongOnly);
              setServerPage(1);
              setMcqIndex(0);
              setShowAnswer(false);
              setSelectedOpt(null);
              setMode('practice');
            }}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums ${
              filterWrongOnly
                ? 'border-amber-600 bg-amber-600 text-white'
                : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Repeat Wrong ({state.userAnswers.filter((a) => !a.correct).length})
          </button>
          <button
            type="button"
            onClick={() => setShowAnalyticsPanel((v) => !v)}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums ${
              showAnalyticsPanel
                ? 'border-slate-900 bg-slate-900 text-white dark:border-teal-600 dark:bg-teal-600'
                : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Performance ({state.examAttempts.length})
          </button>
        </div>
      </div>

      {/* Previous Performance & Exam Analytics Strip */}
      {showAnalyticsPanel && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">
              Previous Examination &amp; Practice Performance
            </h2>
            {bankStats?.responseAnalytics && (
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                Global Attempts: {bankStats.responseAnalytics.totalAttempts.toLocaleString()} · Accuracy:{' '}
                <strong>{bankStats.responseAnalytics.overallAccuracyPct}%</strong>
              </span>
            )}
          </div>
          {state.examAttempts.length === 0 && state.userAnswers.length === 0 ? (
            <div className="text-slate-500 dark:text-slate-400">
              Complete a Practice MCQ or Timed Exam Simulation to track your accuracy and score history here.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {state.examAttempts.slice(0, 4).map((att) => (
                <div
                  key={att.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1 tabular-nums"
                >
                  <div className="font-semibold text-slate-900 dark:text-white truncate">{att.title}</div>
                  <div className="font-mono text-teal-700 dark:text-teal-400 font-bold">
                    {att.correct}/{att.total} ({att.scorePct}%)
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {att.durationSec}s · {new Date(att.timestamp).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Comprehensive Search & Multi-Axis Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <input
            aria-label="Search MCQs"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setServerPage(1);
              setMcqIndex(0);
              setShowAnswer(false);
              setSelectedOpt(null);
            }}
            placeholder="Search stems, topics, pearls..."
            className="sm:col-span-2 lg:col-span-2 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs sm:text-sm"
          />

          <select
            aria-label="Filter by course"
            value={filterCourse}
            onChange={(e) => {
              setFilterCourse(e.target.value);
              setFilterChapter('All');
              setFilterTopic('All');
              setServerPage(1);
              setMcqIndex(0);
              setShowAnswer(false);
              setSelectedOpt(null);
            }}
            className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            {[
              'All',
              'MBBS',
              'House Officer',
              'FCPS Part 1',
              'FCPS Part 2',
              'Postgraduate',
              'Allied',
            ].map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All Courses' : c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by collection"
            value={filterCollection}
            onChange={(e) => {
              onFilterCollectionChange(e.target.value);
              setServerPage(1);
              setMcqIndex(0);
              setShowAnswer(false);
              setSelectedOpt(null);
            }}
            className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            {collections.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All Collections' : c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by academic level"
            value={filterAcademicLevel}
            onChange={(e) => {
              setFilterAcademicLevel(e.target.value);
              setServerPage(1);
              setMcqIndex(0);
              setShowAnswer(false);
              setSelectedOpt(null);
            }}
            className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            {academicLevels.map((l) => (
              <option key={l} value={l}>
                {l === 'All' ? 'All 11 Levels / Years' : l}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by specialty"
            value={filterSpecialty}
            onChange={(e) => {
              setFilterSpecialty(e.target.value);
              setFilterTopic('All');
              setServerPage(1);
              setMcqIndex(0);
              setShowAnswer(false);
              setSelectedOpt(null);
            }}
            className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            {specialties.map((sp) => (
              <option key={sp} value={sp}>
                {sp === 'All' ? 'All Specialties' : sp}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by difficulty"
            value={filterDifficulty}
            onChange={(e) => {
              onFilterDifficultyChange(e.target.value);
              setServerPage(1);
              setMcqIndex(0);
              setShowAnswer(false);
              setSelectedOpt(null);
            }}
            className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
          >
            {difficulties.map((d) => (
              <option key={d} value={d}>
                {d === 'All' ? 'All Difficulties' : d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto">
            <select
              aria-label="Filter by subject"
              value={filterSubject}
              onChange={(e) => {
                onFilterSubjectChange(e.target.value);
                setFilterChapter('All');
                setFilterTopic('All');
                setServerPage(1);
                setMcqIndex(0);
                setShowAnswer(false);
                setSelectedOpt(null);
              }}
              className="w-full sm:w-auto max-w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {s === 'All' ? 'All Subjects' : s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by chapter"
              value={filterChapter}
              onChange={(e) => {
                setFilterChapter(e.target.value);
                setFilterTopic('All');
                setServerPage(1);
                setMcqIndex(0);
                setShowAnswer(false);
                setSelectedOpt(null);
              }}
              className="w-full sm:w-auto max-w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {chapters.map((ch) => (
                <option key={ch} value={ch}>
                  {ch === 'All' ? 'All Chapters' : ch}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by topic"
              value={filterTopic}
              onChange={(e) => {
                setFilterTopic(e.target.value);
                setServerPage(1);
                setMcqIndex(0);
                setShowAnswer(false);
                setSelectedOpt(null);
              }}
              className="w-full sm:w-auto max-w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {topics.map((t) => (
                <option key={t} value={t}>
                  {t === 'All' ? 'All Topics' : t}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by difficulty level"
              value={filterDifficultyLevel}
              onChange={(e) => {
                setFilterDifficultyLevel(Number(e.target.value));
                setServerPage(1);
                setMcqIndex(0);
                setShowAnswer(false);
                setSelectedOpt(null);
              }}
              className="w-full sm:w-auto max-w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value={0}>All Tiers (1–4)</option>
              <option value={1}>Level 1 (Basic / Easy)</option>
              <option value={2}>Level 2 (Intermediate / Moderate)</option>
              <option value={3}>Level 3 (Advanced / Difficult)</option>
              <option value={4}>Level 4 (Expert / Very Difficult)</option>
            </select>

            <select
              aria-label="Filter by option format"
              value={
                optionsCountFilter > 0
                  ? `opts:${optionsCountFilter}`
                  : bankBatchFilter !== 'All'
                    ? `batch:${bankBatchFilter}`
                    : 'All'
              }
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'opts:5') {
                  setOptionsCountFilter(5);
                  setBankBatchFilter('expansion_100k');
                } else if (v === 'opts:4') {
                  setOptionsCountFilter(4);
                  setBankBatchFilter('base_100k');
                } else {
                  setOptionsCountFilter(0);
                  setBankBatchFilter('All');
                }
                setServerPage(1);
                setMcqIndex(0);
                setShowAnswer(false);
                setSelectedOpt(null);
              }}
              className="w-full sm:w-auto max-w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="All">All Formats (4 &amp; 5 Options)</option>
              <option value="opts:5">5-Option Expansion (A–E)</option>
              <option value="opts:4">4-Option Base Bank (A–D)</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setFilterBookmarkedOnly(!filterBookmarkedOnly);
                setServerPage(1);
                setMcqIndex(0);
              }}
              className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                filterBookmarkedOnly
                  ? 'bg-slate-900 text-white dark:bg-teal-600'
                  : 'border border-slate-300 dark:border-slate-700'
              }`}
            >
              Bookmarked ({state.bookmarks.mcqs.length})
            </button>

            <button
              type="button"
              onClick={() => {
                setRandomOrder((r) => !r);
                setRandomNonce((n) => n + 1);
                setServerPage(1);
                setMcqIndex(0);
                setShowAnswer(false);
                setSelectedOpt(null);
              }}
              className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                randomOrder
                  ? 'bg-teal-600 text-white'
                  : 'border border-slate-300 dark:border-slate-700'
              }`}
            >
              {randomOrder ? 'Random: ON' : 'Shuffle Pool'}
            </button>

            {(filterCourse !== 'All' ||
              filterCollection !== 'All' ||
              filterAcademicLevel !== 'All' ||
              filterSpecialty !== 'All' ||
              filterSubject !== 'All' ||
              filterChapter !== 'All' ||
              filterTopic !== 'All' ||
              filterDifficulty !== 'All' ||
              filterDifficultyLevel > 0 ||
              bankBatchFilter !== 'All' ||
              optionsCountFilter > 0 ||
              filterBookmarkedOnly ||
              filterWrongOnly ||
              randomOrder ||
              searchTerm.trim() !== '') && (
              <button
                type="button"
                onClick={() => {
                  setFilterCourse('All');
                  onFilterCollectionChange('All');
                  onFilterSubjectChange('All');
                  onFilterDifficultyChange('All');
                  setFilterAcademicLevel('All');
                  setFilterSpecialty('All');
                  setFilterChapter('All');
                  setFilterTopic('All');
                  setFilterDifficultyLevel(0);
                  setBankBatchFilter('All');
                  setOptionsCountFilter(0);
                  setFilterBookmarkedOnly(false);
                  setFilterWrongOnly(false);
                  setRandomOrder(false);
                  setSearchTerm('');
                  setServerPage(1);
                  setMcqIndex(0);
                }}
                className="px-2.5 py-1.5 rounded-lg text-teal-700 dark:text-teal-400 hover:underline font-semibold"
              >
                Reset Filters
              </button>
            )}
          </div>

          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
            {loadingBank ? (
              'Loading from database...'
            ) : (
              <>
                Matching Pool: <strong>{totalMatchingCount.toLocaleString()}</strong> MCQs · Page{' '}
                <strong className="font-mono">{serverPage}</strong>/{serverTotalPages.toLocaleString()}
              </>
            )}
          </span>
        </div>
      </div>

      {/* Quick Simulation Presets Covering MBBS, House Officer & CPSP Exams */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-slate-500 dark:text-slate-400">Exam Simulations:</span>
        <button
          type="button"
          onClick={() => handleStartPreset('MBBS_MCQs', '1st Year MBBS', '1st Year MBBS University Prof Simulation')}
          className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-500/60 hover:border-teal-500 font-semibold text-teal-700 dark:text-teal-300"
        >
          1st Year MBBS University Prof
        </button>
        {[
          { id: 'MBBS_MCQs', level: undefined, label: 'MBBS Professional' },
          { id: 'House_Officer_MCQs', level: 'House Officer / Internship', label: 'House Officer Simulation' },
          { id: 'FCPS1_MCQs', level: 'FCPS Part 1', label: 'FCPS Part 1' },
          { id: 'FCPS2_MCQs', level: 'FCPS Part 2', label: 'FCPS Part 2 Clinical' },
          { id: 'Postgraduate_Surgery_MCQs', level: 'Postgraduate Surgery', label: 'PG Surgery Mock' },
          { id: 'Postgraduate_Medicine_MCQs', level: 'Postgraduate Medicine', label: 'PG Medicine Mock' },
          { id: 'Allied_Specialties', level: 'Allied Specialties', label: 'Allied Specialties' },
        ].map((p) => (
          <button
            key={p.id + (p.level || '')}
            type="button"
            onClick={() => handleStartPreset(p.id, p.level, `${p.label} Simulation`)}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-teal-500 font-medium"
          >
            {p.label}
          </button>
        ))}
      </div>

      {selectedMcqId ? (
        <section
          aria-label="Individual MCQ Detail View"
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onSelectMcqId?.(null)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
            >
              ← Back to Question List
            </button>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              MCQ ID: {selectedMcqId}
            </span>
          </div>

          {detailLoading ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading full question, options, and textbook explanation...
            </div>
          ) : detailLocked ? (
            <div className="rounded-xl border border-amber-400/70 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                  403 · Premium MCQ Locked
                </span>
                {detailMcq && (
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {[detailMcq.course, detailMcq.academicLevel, detailMcq.subject, detailMcq.chapter, detailMcq.topic]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
              </div>
              {detailMcq?.question && (
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                  {detailMcq.question}
                </h2>
              )}
              <p className="text-xs text-slate-700 dark:text-slate-300">
                {detailLockReason ||
                  'This is a Premium MCQ. Upgrade to MedSurg Pro Premium to unlock answers and explanations.'}
              </p>
              {!isOwner && onNavigateSubscriptions && (
                <button
                  type="button"
                  onClick={onNavigateSubscriptions}
                  className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                >
                  Upgrade to Premium
                </button>
              )}
            </div>
          ) : detailError || !detailMcq ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-rose-600 dark:text-rose-400">
                {detailError || 'Selected MCQ could not be loaded.'}
              </p>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void fetchSelectedMcqDetail(selectedMcqId)}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => onSelectMcqId?.(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  Return to Collection
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">
                    {detailMcq.id}
                  </span>
                  {detailMcq.course && <span>· {detailMcq.course}</span>}
                  <span>· {detailMcq.academicLevel}</span>
                  <span className="font-semibold text-teal-700 dark:text-teal-400">
                    · {detailMcq.specialty || detailMcq.subject}
                  </span>
                  {detailMcq.chapter && <span>· {detailMcq.chapter}</span>}
                  <span>· {detailMcq.topic}</span>
                  <span>
                    · Level {detailMcq.difficultyLevel} ({detailMcq.difficulty})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleBookmarkMcq(detailMcq.id)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    {state.bookmarks.mcqs.includes(detailMcq.id) ? '★ Bookmarked' : '☆ Bookmark'}
                  </button>
                  {onConvertToFlashcard && (
                    <button
                      type="button"
                      onClick={() => onConvertToFlashcard(detailMcq)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-teal-500 text-teal-700 dark:text-teal-300 whitespace-nowrap shrink-0"
                    >
                      + Flashcard
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onReportMcq(detailMcq.id);
                      onNotify(`Reported ${detailMcq.id} to Admin review queue.`, 'warn');
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap shrink-0"
                  >
                    Report
                  </button>
                </div>
              </div>

              <h2 className="text-base sm:text-lg font-semibold leading-snug text-slate-900 dark:text-white">
                {detailMcq.question}
              </h2>

              {detailMcq.imageFindings && (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
                  <strong className="text-slate-900 dark:text-white">Diagnostic / Imaging Findings:</strong>{' '}
                  {detailMcq.imageFindings}
                </div>
              )}

              <div className="space-y-2.5">
                {detailMcq.options.map((opt, i) => {
                  let cls =
                    'border-slate-200 dark:border-slate-700 hover:border-teal-500 text-slate-800 dark:text-slate-200';
                  let statusLabel = '';
                  if (detailSubmitted) {
                    if (i === detailMcq.correctIndex) {
                      cls =
                        'border-teal-600 ring-2 ring-teal-500/30 bg-teal-50 dark:bg-teal-950/60 text-teal-950 dark:text-teal-100 font-semibold';
                      statusLabel = i === detailSelectedOpt ? 'Correct · Your choice' : 'Correct answer';
                    } else if (i === detailSelectedOpt) {
                      cls =
                        'border-rose-500 ring-2 ring-rose-500/30 bg-rose-50 dark:bg-rose-950/60 text-rose-950 dark:text-rose-100 font-semibold';
                      statusLabel = 'Incorrect · Your choice';
                    }
                  } else if (detailSelectedOpt === i) {
                    cls =
                      'border-teal-600 ring-2 ring-teal-500/25 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-white font-semibold';
                    statusLabel = 'Selected';
                  }
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        if (detailSubmitted) return;
                        setDetailSelectedOpt(i);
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

              {!detailSubmitted ? (
                quota.exhausted ? (
                  <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-amber-900 dark:text-amber-200">
                      <strong>Daily Free Limit Reached ({quota.limit}/{quota.limit} MCQs):</strong> Upgrade to MedSurg
                      Pro Premium for unlimited daily MCQs.
                    </div>
                    {!isOwner && onNavigateSubscriptions && (
                      <button
                        type="button"
                        onClick={onNavigateSubscriptions}
                        className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        Subscribe to Premium
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {detailSelectedOpt !== null
                        ? `Option ${String.fromCharCode(65 + detailSelectedOpt)} selected — click Submit Answer to check.`
                        : `Select an option (A–${String.fromCharCode(64 + detailMcq.options.length)}) then submit.`}
                    </span>
                    <button
                      type="button"
                      disabled={detailSelectedOpt === null}
                      onClick={() => {
                        if (detailSelectedOpt === null || quota.exhausted) return;
                        setDetailSubmitted(true);
                        onRecordAnswer(detailMcq, detailSelectedOpt);
                      }}
                      className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold"
                    >
                      Submit Answer
                    </button>
                  </div>
                )
              ) : (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5 text-sm">
                  <div
                    className={`font-bold ${
                      detailSelectedOpt === detailMcq.correctIndex
                        ? 'text-teal-700 dark:text-teal-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {detailSelectedOpt === detailMcq.correctIndex
                      ? `Correct! (${String.fromCharCode(65 + detailMcq.correctIndex)})`
                      : `Incorrect — Correct Answer is ${String.fromCharCode(65 + detailMcq.correctIndex)}`}
                  </div>
                  <p className="text-slate-700 dark:text-slate-200">{detailMcq.explanation}</p>
                  {detailMcq.learningObjective && (
                    <div className="p-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 text-xs text-teal-900 dark:text-teal-200">
                      <strong>Learning Objective:</strong> {detailMcq.learningObjective}
                    </div>
                  )}
                  {detailMcq.incorrectExplanations.length > 0 && (
                    <>
                      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 pt-1">
                        Why Other Options Are Incorrect
                      </div>
                      <ul className="list-disc pl-5 text-xs space-y-1 text-slate-600 dark:text-slate-300">
                        {detailMcq.incorrectExplanations.map((ex, i) =>
                          i !== detailMcq.correctIndex ? (
                            <li key={i}>
                              <strong>{String.fromCharCode(65 + i)}:</strong> {ex}
                            </li>
                          ) : null
                        )}
                      </ul>
                    </>
                  )}
                  {detailMcq.pearl && (
                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                      <strong>Exam Pearl:</strong> {detailMcq.pearl}
                    </div>
                  )}
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Reference: <em>{detailMcq.reference}</em>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      ) : mode === 'review' && lastReport ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-teal-500 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-teal-700 dark:text-teal-300 tabular-nums">
                Examination Score Report: {lastReport.correct} / {lastReport.total} ({lastReport.pct}%)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Duration: {lastReport.durationSec}s
                {lastReport.negativeMarking ? ' · Negative marking applied (-0.25 per wrong answer)' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMode('practice');
                setLastReport(null);
              }}
              className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
            >
              Back to Practice
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500 dark:text-slate-400">Attempted</div>
              <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {lastReport.attempted ?? lastReport.items.filter((i) => i.sel !== undefined).length} / {lastReport.total}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800">
              <div className="text-teal-700 dark:text-teal-300">Correct</div>
              <div className="text-base font-bold font-mono tabular-nums text-teal-800 dark:text-teal-200 mt-0.5">
                {lastReport.correct}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
              <div className="text-rose-700 dark:text-rose-300">Incorrect</div>
              <div className="text-base font-bold font-mono tabular-nums text-rose-800 dark:text-rose-200 mt-0.5">
                {lastReport.incorrect ?? lastReport.items.filter((i) => i.sel !== undefined && !i.isOk).length}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500 dark:text-slate-400">Unanswered</div>
              <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {lastReport.unanswered ?? lastReport.items.filter((i) => i.sel === undefined).length}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500 dark:text-slate-400">Total Marks</div>
              <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {typeof lastReport.rawScore === 'number' ? lastReport.rawScore.toFixed(2) : lastReport.correct}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500 dark:text-slate-400">Percentage</div>
              <div className="text-base font-bold font-mono tabular-nums text-teal-700 dark:text-teal-300 mt-0.5">
                {lastReport.pct}%
              </div>
            </div>
          </div>

          {(lastReport.bySubject?.length || lastReport.byTopic?.length || lastReport.weakAreas?.length || lastReport.recommendedTopics?.length) ? (
            <div className="grid md:grid-cols-2 gap-3 text-xs">
              {lastReport.bySubject && lastReport.bySubject.length > 0 && (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">Subject-wise Performance</div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {lastReport.bySubject.map((b) => (
                      <div key={b.key} className="space-y-0.5">
                        <div className="flex justify-between tabular-nums">
                          <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{b.key}</span>
                          <span className="font-mono text-slate-600 dark:text-slate-300 shrink-0 ml-2">
                            {b.correct}/{b.total} ({b.accuracyPct}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className={`h-full ${b.accuracyPct >= 70 ? 'bg-teal-600' : 'bg-rose-500'}`}
                            style={{ width: `${Math.max(b.total > 0 ? 3 : 0, b.accuracyPct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {((lastReport.byTopic && lastReport.byTopic.length > 0) ||
                (lastReport.weakAreas && lastReport.weakAreas.length > 0) ||
                (lastReport.recommendedTopics && lastReport.recommendedTopics.length > 0)) && (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                  {lastReport.byTopic && lastReport.byTopic.length > 0 && (
                    <>
                      <div className="font-semibold text-slate-800 dark:text-slate-100">Topic-wise Accuracy</div>
                      <div className="space-y-1 max-h-24 overflow-y-auto pr-1">
                        {lastReport.byTopic.map((t) => (
                          <div key={t.key} className="flex justify-between tabular-nums">
                            <span className="text-slate-700 dark:text-slate-200 truncate">{t.key}</span>
                            <span className="font-mono text-slate-600 dark:text-slate-300 shrink-0 ml-2">
                              {t.correct}/{t.total} ({t.accuracyPct}%)
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  {lastReport.weakAreas && lastReport.weakAreas.length > 0 && (
                    <div className="pt-1 text-rose-700 dark:text-rose-300">
                      <strong>Weak Areas (&lt;70%):</strong> {lastReport.weakAreas.join(', ')}
                    </div>
                  )}
                  {lastReport.recommendedTopics && lastReport.recommendedTopics.length > 0 && (
                    <div className="text-amber-800 dark:text-amber-300">
                      <strong>Recommended Revision:</strong> {lastReport.recommendedTopics.join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}

          <div className="space-y-3 max-h-[500px] overflow-y-auto scrollbar-thin pr-1">
            {lastReport.items.map((it, idx) => (
              <div
                key={it.q.id}
                className={`p-4 rounded-lg border text-xs space-y-1.5 ${
                  it.isOk
                    ? 'border-teal-200 bg-teal-50/40 dark:border-teal-800 dark:bg-teal-950/30'
                    : 'border-rose-200 bg-rose-50/40 dark:border-rose-800 dark:bg-rose-950/30'
                }`}
              >
                <div className="font-bold text-slate-900 dark:text-white">
                  {idx + 1}. {it.q.question}
                </div>
                <div>
                  Your answer:{' '}
                  <strong>
                    {it.sel !== undefined
                      ? `${String.fromCharCode(65 + it.sel)}. ${it.q.options[it.sel]}`
                      : 'Unanswered'}
                  </strong>
                  <span className="mx-2" aria-hidden="true">·</span>
                  Correct:{' '}
                  <strong className="text-teal-700 dark:text-teal-300">
                    {String.fromCharCode(65 + it.q.correctIndex)}. {it.q.options[it.q.correctIndex]}
                  </strong>
                </div>
                <p className="text-slate-700 dark:text-slate-300">{it.q.explanation}</p>
                {it.q.learningObjective && (
                  <div className="text-teal-800 dark:text-teal-300">
                    <strong>Learning Objective:</strong> {it.q.learningObjective}
                  </div>
                )}
                {it.q.pearl && (
                  <div className="text-amber-800 dark:text-amber-300">
                    <strong>Pearl:</strong> {it.q.pearl}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Clickable Question Cards Grid / Collection Browser */}
          {bankError ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-rose-300 dark:border-rose-800 p-6 text-center space-y-3">
              <p className="text-sm text-rose-700 dark:text-rose-300">{bankError}</p>
              <button
                type="button"
                onClick={() => void fetchPaginatedBank()}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
              >
                Retry Loading MCQs
              </button>
            </div>
          ) : activeList.length > 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <h2 className="font-bold text-sm text-slate-900 dark:text-white">
                  Browse &amp; Click Any MCQ Card ({activeList.length} on Page {serverPage})
                </h2>
                <span className="text-slate-500 dark:text-slate-400">
                  Tap or click a card to open its full view &amp; explanation
                </span>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-80 overflow-y-auto pr-1">
                {activeList.map((m, idx) => {
                  const locked = !effectivePremium && Boolean(m.accessLocked || m.correctIndex < 0);
                  const isCurrent = idx === safeIndex;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-mcq-id={m.id}
                      onClick={() => {
                        setMcqIndex(idx);
                        setShowAnswer(false);
                        setSelectedOpt(null);
                        onSelectMcqId?.(m.id);
                      }}
                      className={`text-left p-3 rounded-lg border transition-colors flex flex-col justify-between gap-1.5 ${
                        isCurrent
                          ? 'border-teal-600 bg-teal-50/50 dark:bg-teal-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:border-teal-500 bg-slate-50/50 dark:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-teal-700 dark:text-teal-400 truncate">
                          {m.id} · {m.subject}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                          {locked ? 'Premium Locked' : `L${m.difficultyLevel}`}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                        {m.question}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {[m.academicLevel, m.chapter, m.topic].filter(Boolean).join(' · ')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {currentMcq && mode === 'flashcard' ? (
            !effectivePremium &&
            (currentMcq.accessLocked ||
              currentMcq.correctIndex < 0 ||
              isPremiumAcademicLevel(currentMcq.academicLevel) ||
              isPremiumCollection(currentMcq.collection)) ? (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-400/70 dark:border-amber-700 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase">
                    Premium Question Bank
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Unlock FCPS Part 1, FCPS Part 2 &amp; Postgraduate Flashcards
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    This flashcard belongs to a Premium tier bank. Upgrade to view the answer and explanation.
                  </p>
                </div>
                {onNavigateSubscriptions && (
                  <button
                    type="button"
                    onClick={onNavigateSubscriptions}
                    className="px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
                  >
                    Upgrade to Premium
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                  <span>Flashcard Mode</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span>{currentMcq.specialty || currentMcq.subject}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span>{currentMcq.topic}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Level {currentMcq.difficultyLevel} ({currentMcq.difficulty})
                  </span>
                </div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  {currentMcq.question}
                </h2>
                {currentMcq.imageFindings && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
                    <strong>Diagnostic / Imaging Findings:</strong> {currentMcq.imageFindings}
                  </div>
                )}
                {showAnswer && (
                  <div className="p-4 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 space-y-2 text-sm">
                    <div className="font-bold text-teal-800 dark:text-teal-300">
                      Answer ({String.fromCharCode(65 + currentMcq.correctIndex)}): {currentMcq.options[currentMcq.correctIndex]}
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">{currentMcq.explanation}</p>
                    {currentMcq.learningObjective && (
                      <div className="text-xs text-teal-800 dark:text-teal-200">
                        <strong>Learning Objective:</strong> {currentMcq.learningObjective}
                      </div>
                    )}
                    {currentMcq.pearl && (
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        <strong>Pearl:</strong> {currentMcq.pearl}
                      </div>
                    )}
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Reference: <em>{currentMcq.reference}</em>
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    disabled={safeIndex === 0 && serverPage === 1}
                    onClick={handlePrevItem}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAnswer((s) => !s)}
                    className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold"
                  >
                    {showAnswer ? 'Hide Answer' : 'Reveal Answer'}
                  </button>
                  <button
                    type="button"
                    disabled={safeIndex >= activeList.length - 1 && serverPage >= serverTotalPages}
                    onClick={handleNextItem}
                    className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-sm disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )
          ) : !effectivePremium &&
            (isPremiumAcademicLevel(filterAcademicLevel) ||
              isPremiumCollection(filterCollection) ||
              (currentMcq &&
                (currentMcq.accessLocked ||
                  currentMcq.correctIndex < 0 ||
                  isPremiumAcademicLevel(currentMcq.academicLevel) ||
                  isPremiumCollection(currentMcq.collection)))) ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-amber-400/70 dark:border-amber-700 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase">
                  Premium Question Bank
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Unlock FCPS Part 1, FCPS Part 2 &amp; Postgraduate Specialties
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Free accounts include MBBS &amp; House Officer practice (up to {quota.limit} MCQs/day). Subscribe via
                  Easypaisa to unlock unlimited FCPS &amp; Postgraduate MCQs.
                </p>
              </div>
              {onNavigateSubscriptions && (
                <button
                  type="button"
                  onClick={onNavigateSubscriptions}
                  className="px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  Upgrade to Premium
                </button>
              )}
            </div>
          ) : currentMcq ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">
                    {currentMcq.id}
                  </span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="font-medium text-teal-700 dark:text-teal-400">
                    {currentMcq.specialty || currentMcq.subject}
                  </span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span>{currentMcq.topic}</span>
                  {currentMcq.category && (
                    <>
                      <span className="mx-2" aria-hidden="true">·</span>
                      <span className="text-slate-700 dark:text-slate-300 font-medium">{currentMcq.category}</span>
                    </>
                  )}
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Level {currentMcq.difficultyLevel} ({currentMcq.difficulty})
                  </span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span>{currentMcq.academicLevel}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                    {currentMcq.options.length}-Option (A–{String.fromCharCode(64 + currentMcq.options.length)})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {onSelectMcqId && (
                    <button
                      type="button"
                      onClick={() => onSelectMcqId(currentMcq.id)}
                      className="px-2.5 py-1 rounded-lg border border-teal-500 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 whitespace-nowrap shrink-0 font-semibold"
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
                  {onConvertToFlashcard && (
                    <button
                      type="button"
                      onClick={() => onConvertToFlashcard(currentMcq)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-teal-500 text-teal-700 dark:text-teal-300 whitespace-nowrap shrink-0"
                    >
                      + Flashcard
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onReportMcq(currentMcq.id);
                      onNotify(`Reported ${currentMcq.id} to Admin review queue.`, 'warn');
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap shrink-0"
                  >
                    Report
                  </button>
                </div>
              </div>

              <h2 className="text-base sm:text-lg font-semibold leading-snug text-slate-900 dark:text-white">
                <span className="font-mono tabular-nums mr-1.5">{globalPosition}.</span>
                {currentMcq.question}
              </h2>

              {currentMcq.imageFindings && (
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
                  <strong className="text-slate-900 dark:text-white">Diagnostic / Imaging Findings:</strong>{' '}
                  {currentMcq.imageFindings}
                </div>
              )}

              <div className="space-y-2.5">
                {currentMcq.options.map((opt, i) => {
                  let cls =
                    'border-slate-200 dark:border-slate-700 hover:border-teal-500 text-slate-800 dark:text-slate-200';
                  let statusLabel = '';
                  if (showAnswer) {
                    if (i === currentMcq.correctIndex) {
                      cls =
                        'border-teal-600 ring-2 ring-teal-500/30 bg-teal-50 dark:bg-teal-950/60 text-teal-950 dark:text-teal-100 font-semibold';
                      statusLabel = i === selectedOpt ? 'Correct · Your choice' : 'Correct answer';
                    } else if (i === selectedOpt) {
                      cls =
                        'border-rose-500 ring-2 ring-rose-500/30 bg-rose-50 dark:bg-rose-950/60 text-rose-950 dark:text-rose-100 font-semibold';
                      statusLabel = 'Incorrect · Your choice';
                    }
                  } else if (selectedOpt === i) {
                    cls =
                      'border-teal-600 ring-2 ring-teal-500/25 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-white font-semibold';
                    statusLabel = 'Selected';
                  }
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        if (showAnswer) return;
                        setSelectedOpt(i);
                      }}
                      className={`w-full text-left p-3.5 rounded-lg border text-sm transition-colors flex items-center justify-between gap-3 ${cls}`}
                    >
                      <span>
                        <span className="font-mono font-bold mr-2">{String.fromCharCode(65 + i)}.</span>
                        {opt}
                      </span>
                      {statusLabel && (
                        <span className="text-xs font-semibold shrink-0">{statusLabel}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {!showAnswer && (
                quota.exhausted ? (
                  <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-amber-900 dark:text-amber-200">
                      <strong>Daily Free Limit Reached ({quota.limit}/{quota.limit} MCQs):</strong> Upgrade to MedSurg
                      Pro Premium for unlimited daily MCQs across all MBBS &amp; Postgraduate levels.
                    </div>
                    {onNavigateSubscriptions && (
                      <button
                        type="button"
                        onClick={onNavigateSubscriptions}
                        className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        Subscribe to Premium
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedOpt !== null
                        ? `Option ${String.fromCharCode(65 + selectedOpt)} selected — click Submit Answer to check.`
                        : `Select an option (A–${String.fromCharCode(64 + currentMcq.options.length)}) then submit your answer.`}
                    </span>
                    <button
                      type="button"
                      disabled={selectedOpt === null}
                      onClick={() => {
                        if (selectedOpt === null || quota.exhausted) return;
                        setShowAnswer(true);
                        onRecordAnswer(currentMcq, selectedOpt);
                      }}
                      className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
                    >
                      Submit Answer
                    </button>
                  </div>
                )
              )}

              {showAnswer && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5 text-sm">
                  <div
                    className={`font-bold ${
                      selectedOpt === currentMcq.correctIndex
                        ? 'text-teal-700 dark:text-teal-300'
                        : 'text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {selectedOpt === currentMcq.correctIndex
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

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={serverPage <= 1}
                    onClick={() => {
                      setServerPage((p) => Math.max(1, p - 1));
                      setMcqIndex(0);
                      setShowAnswer(false);
                      setSelectedOpt(null);
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs disabled:opacity-40"
                  >
                    Prev Page
                  </button>
                  <button
                    type="button"
                    disabled={safeIndex === 0 && serverPage === 1}
                    onClick={handlePrevItem}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm disabled:opacity-40"
                  >
                    Previous
                  </button>
                </div>

                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Question {globalPosition.toLocaleString()} / {totalMatchingCount.toLocaleString()} · Page{' '}
                  {serverPage} / {serverTotalPages.toLocaleString()}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeIndex >= activeList.length - 1 && serverPage >= serverTotalPages}
                    onClick={handleNextItem}
                    className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-sm disabled:opacity-40"
                  >
                    Next
                  </button>
                  <button
                    type="button"
                    disabled={serverPage >= serverTotalPages}
                    onClick={() => {
                      setServerPage((p) => Math.min(serverTotalPages, p + 1));
                      setMcqIndex(0);
                      setShowAnswer(false);
                      setSelectedOpt(null);
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs disabled:opacity-40"
                  >
                    Next Page
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              {loadingBank
                ? 'Loading MCQs from database...'
                : 'No published MCQs match the selected filters.'}
            </div>
          )}
        </div>
      )}

      {/* Custom Question-Paper Generator Modal */}
      {showExamBuilder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Custom Question-Paper Generator"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl w-full max-w-lg p-6">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1">
              Custom Question-Paper Generator
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 tabular-nums">
              Sample from all 200,000 DB MCQs · Live matching pool:{' '}
              <strong>{effectivePaperPoolCount.toLocaleString()}</strong> MCQs
            </p>
            <form onSubmit={handleStartCustomExam} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block font-semibold mb-1" htmlFor="paper-level">
                    Academic Level
                  </label>
                  <select
                    id="paper-level"
                    value={paperAcademicLevel}
                    onChange={(e) => setPaperAcademicLevel(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {academicLevels.map((l) => (
                      <option key={l} value={l}>
                        {l === 'All' ? 'All 11 Levels / Years' : l}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1" htmlFor="paper-col">
                    Bank Collection
                  </label>
                  <select
                    id="paper-col"
                    value={paperCollection}
                    onChange={(e) => setPaperCollection(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {collections.map((c) => (
                      <option key={c} value={c}>
                        {c === 'All' ? 'All Collections' : c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1" htmlFor="paper-spec">
                    Specialty / Subject
                  </label>
                  <select
                    id="paper-spec"
                    value={paperSpecialty}
                    onChange={(e) => {
                      setPaperSpecialty(e.target.value);
                      setPaperTopic('All');
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {specialties.map((sp) => (
                      <option key={sp} value={sp}>
                        {sp === 'All' ? 'All Specialties' : sp}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1" htmlFor="paper-topic">
                    Topic
                  </label>
                  <select
                    id="paper-topic"
                    value={paperTopic}
                    onChange={(e) => setPaperTopic(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {[
                      'All',
                      ...Array.from(
                        new Set(
                          publishedMcqs
                            .filter((m) => paperSpecialty === 'All' || (m.specialty || m.subject) === paperSpecialty)
                            .map((m) => m.topic)
                        )
                      ).sort(),
                    ].map((t) => (
                      <option key={t} value={t}>
                        {t === 'All' ? 'All Topics' : t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1" htmlFor="paper-diff">
                    Difficulty
                  </label>
                  <select
                    id="paper-diff"
                    value={paperDifficulty}
                    onChange={(e) => setPaperDifficulty(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {difficulties.map((d) => (
                      <option key={d} value={d}>
                        {d === 'All' ? 'All Difficulties' : d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1" htmlFor="paper-opts">
                    Options Format
                  </label>
                  <select
                    id="paper-opts"
                    value={paperOptionsCount}
                    onChange={(e) => setPaperOptionsCount(Number(e.target.value) as 0 | 4 | 5)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    <option value={0}>All (4 &amp; 5 Options)</option>
                    <option value={5}>5 Options (A–E Only)</option>
                    <option value={4}>4 Options (A–D Only)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold mb-1" htmlFor="exam-q-count">
                    Questions (max {Math.max(1, Math.min(500, effectivePaperPoolCount))})
                  </label>
                  <input
                    id="exam-q-count"
                    type="number"
                    min={1}
                    max={Math.max(1, Math.min(500, effectivePaperPoolCount))}
                    value={examCount}
                    onChange={(e) => setExamCount(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1" htmlFor="exam-mins">
                    Time Limit (minutes)
                  </label>
                  <input
                    id="exam-mins"
                    type="number"
                    min={1}
                    max={240}
                    value={examMins}
                    onChange={(e) => setExamMins(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent tabular-nums"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={negativeMarking}
                  onChange={(e) => setNegativeMarking(e.target.checked)}
                />
                Enable Negative Marking (-0.25 per wrong answer)
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowExamBuilder(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                >
                  Generate &amp; Start Paper
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
