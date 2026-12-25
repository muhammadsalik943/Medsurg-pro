import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  Bot,
  Building2,
  CheckSquare,
  Clock,
  GraduationCap,
  Home,
  Hospital,
  Layers,
  Library,
  Menu,
  Moon,
  Search,
  Stethoscope,
  Sun,
  User,
  UserCircle,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_FLASHCARDS,
  DEFAULT_LIBRARY,
  DEFAULT_MCQS,
  DEFAULT_ONELINERS,
  DEFAULT_POSTGRAD_CASES,
  DEFAULT_TOPICS,
  NAV_ITEMS,
} from './data/curriculum';
import type {
  AdminAuthStatus,
  AiChatMessage,
  AppState,
  BankStatsResponse,
  ExamReport,
  Fcps1OneLinerChallengeAttempt,
  Fcps1OneLinerProgressState,
  LogbookEntry,
  McqItem,
  NavTab,
  OneLinerItem,
  StudyAccountPublic,
  UnfinishedExamState,
  UserProfile,
  UserSubscriptionStatusResponse,
} from './types/medical';
import { computeStats } from './utils/medicalEngine';
import { resolveEffectivePlan } from './utils/subscriptionAccess';
import { HomeView } from './components/HomeView';
import { MbbsView } from './components/MbbsView';
import { FirstYearMegaBankView } from './components/FirstYearMegaBankView';
import { Fcps1View, PostgradView } from './components/FcpsAndPostgradViews';
import { McqEngineView, type ExamLaunchRequest } from './components/McqEngineView';
import {
  LibraryView,
  OneLinersView,
  ProfileView,
  ProgressView,
} from './components/OneLinersAndLibraryViews';
import { SubscriptionView } from './components/SubscriptionView';
import { AiTutorView } from './components/AiTutorView';
import { AdminPanelView } from './components/AdminPanelView';
import { StudyToolsModal } from './components/StudyToolsModal';
import { FocusStudyRoomsView } from './components/FocusStudyRoomsView';
import { Fcps1OneLinerBankView } from './components/Fcps1OneLinerBankView';
import { InstitutesView } from './components/InstitutesView';

const STORAGE_KEY = 'medsurge_pro_state_v2';
const STUDENT_PROGRESS_PREFIX = 'medsurge_student_progress_v1:';
const FCPS1_ONELINER_PROGRESS_PREFIX = 'medsurge_fcps1_oneliner_progress_v1:';
const LEGACY_FCPS1_ONELINER_PROGRESS_KEY = 'medsurge_fcps1_oneliner_progress_v1';

const TAB_TO_PATH: Record<NavTab, string> = {
  home: '/',
  mbbs: '/mbbs',
  firstYearBank: '/first-year-bank',
  fcps1: '/fcps1',
  fcps1OneLiners: '/fcps1-oneliners',
  postgrad: '/postgrad',
  ai: '/ai',
  mcqs: '/mcqs',
  oneliners: '/oneliners',
  library: '/library',
  institutes: '/institutes',
  focus: '/focus',
  progress: '/progress',
  profile: '/profile',
  admin: '/admin',
  subscriptions: '/subscriptions',
};

const PATH_TO_TAB: Record<string, NavTab> = Object.fromEntries(
  Object.entries(TAB_TO_PATH).map(([tab, pathname]) => [pathname, tab as NavTab])
);

function resolveMcqIdFromLocation(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('mcq')?.trim();
    return id || null;
  } catch {
    return null;
  }
}

function resolveTabFromLocation(): NavTab | null {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('room')) return 'focus';
    if (params.get('mcq')) return 'mcqs';
    const qTab = params.get('tab') as NavTab | null;
    if (qTab && qTab in TAB_TO_PATH) return qTab;
    const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/';
    if (cleanPath in PATH_TO_TAB) return PATH_TO_TAB[cleanPath];
  } catch {
    /* ignore */
  }
  return null;
}

function normalizeAccountKey(email?: string): string {
  const clean = (email || '').trim().toLowerCase();
  return clean || 'guest';
}

interface StudentProgressSnapshot {
  userAnswers: AppState['userAnswers'];
  examAttempts: AppState['examAttempts'];
  bookmarks: AppState['bookmarks'];
  reportedMcqs: AppState['reportedMcqs'];
  notes: AppState['notes'];
  logbook: AppState['logbook'];
  studySessions: AppState['studySessions'];
  unfinishedExam: AppState['unfinishedExam'];
}

function createEmptyStudentProgress(): StudentProgressSnapshot {
  return {
    userAnswers: [],
    examAttempts: [],
    bookmarks: { mcqs: [], oneLiners: [], topics: [] },
    reportedMcqs: [],
    notes: [],
    logbook: [],
    studySessions: [],
    unfinishedExam: null,
  };
}

function loadStudentProgress(accountKey: string): StudentProgressSnapshot {
  const empty = createEmptyStudentProgress();
  try {
    const raw = localStorage.getItem(`${STUDENT_PROGRESS_PREFIX}${accountKey}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StudentProgressSnapshot>;
      return {
        userAnswers: Array.isArray(parsed.userAnswers) ? parsed.userAnswers : [],
        examAttempts: Array.isArray(parsed.examAttempts) ? parsed.examAttempts : [],
        bookmarks: {
          mcqs: Array.isArray(parsed.bookmarks?.mcqs) ? parsed.bookmarks.mcqs : [],
          oneLiners: Array.isArray(parsed.bookmarks?.oneLiners) ? parsed.bookmarks.oneLiners : [],
          topics: Array.isArray(parsed.bookmarks?.topics) ? parsed.bookmarks.topics : [],
        },
        reportedMcqs: Array.isArray(parsed.reportedMcqs) ? parsed.reportedMcqs : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        logbook: Array.isArray(parsed.logbook) ? parsed.logbook : [],
        studySessions: Array.isArray(parsed.studySessions) ? parsed.studySessions : [],
        unfinishedExam: parsed.unfinishedExam ?? null,
      };
    }
  } catch {
    /* ignore storage errors */
  }
  return empty;
}

function saveStudentProgress(accountKey: string, snapshot: StudentProgressSnapshot) {
  try {
    localStorage.setItem(`${STUDENT_PROGRESS_PREFIX}${accountKey}`, JSON.stringify(snapshot));
  } catch {
    /* ignore storage errors */
  }
}

function createInitialFcps1OneLinerProgress(): Fcps1OneLinerProgressState {
  return {
    learnedIds: [],
    wrongIds: [],
    subjectAttempts: {},
    challengeHistory: [],
    offlineCachedCount: 0,
  };
}

function loadFcps1OneLinerProgress(accountKey: string): Fcps1OneLinerProgressState {
  const base = createInitialFcps1OneLinerProgress();
  try {
    let raw = localStorage.getItem(`${FCPS1_ONELINER_PROGRESS_PREFIX}${accountKey}`);
    if (!raw && accountKey === 'guest') {
      raw = localStorage.getItem(LEGACY_FCPS1_ONELINER_PROGRESS_KEY);
    }
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Fcps1OneLinerProgressState>;
      return {
        ...base,
        ...parsed,
        learnedIds: Array.isArray(parsed.learnedIds) ? parsed.learnedIds : [],
        wrongIds: Array.isArray(parsed.wrongIds) ? parsed.wrongIds : [],
        subjectAttempts: parsed.subjectAttempts || {},
        challengeHistory: Array.isArray(parsed.challengeHistory) ? parsed.challengeHistory : [],
      };
    }
  } catch {
    /* ignore storage errors */
  }
  return base;
}

function saveFcps1OneLinerProgress(accountKey: string, progress: Fcps1OneLinerProgressState) {
  try {
    localStorage.setItem(`${FCPS1_ONELINER_PROGRESS_PREFIX}${accountKey}`, JSON.stringify(progress));
  } catch {
    /* ignore storage errors */
  }
}

function createInitialState(): AppState {
  const urlTab = resolveTabFromLocation();
  const base: AppState = {
    activeTab: urlTab ?? 'home',
    darkMode: false,
    user: {
      loggedIn: false,
      name: 'Guest Learner',
      email: '',
      role: 'student',
      level: '4th Year MBBS',
      dailyTarget: 20,
      plan: 'Free',
    },
    topics: DEFAULT_TOPICS,
    mcqs: DEFAULT_MCQS,
    oneLiners: DEFAULT_ONELINERS,
    library: DEFAULT_LIBRARY,
    flashcards: DEFAULT_FLASHCARDS,
    postgradCases: DEFAULT_POSTGRAD_CASES,
    userAnswers: [],
    examAttempts: [],
    bookmarks: { mcqs: [], oneLiners: [], topics: [] },
    reportedMcqs: [],
    notes: [],
    logbook: [],
    studySessions: [],
    searchHistory: [],
    aiMessages: [
      {
        role: 'assistant',
        mode: 'MBBS Tutor',
        text: 'Welcome to MedSurg Pro AI Tutor. Select a tutor mode and ask about any medical topic, request an educational clinical case, compare two diseases, or generate practice MCQs.\n\nDisclaimer: Educational use only — not a substitute for clinical judgment or patient-specific care.',
      },
    ],
    uploadedDocs: [],
    pendingQuestions: [],
    generationHistory: [],
    duplicatesBlocked: 0,
    unfinishedExam: null,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const rawUser = { ...base.user, ...(parsed.user || {}) };
      const sanitizedUser: UserProfile = {
        ...rawUser,
        role: rawUser.role === 'admin' ? 'student' : rawUser.role,
        plan: 'Free',
      };
      const accountKey = normalizeAccountKey(sanitizedUser.email);
      const hasIsolatedSnapshot = Boolean(localStorage.getItem(`${STUDENT_PROGRESS_PREFIX}${accountKey}`));
      const progress = hasIsolatedSnapshot
        ? loadStudentProgress(accountKey)
        : {
            userAnswers: Array.isArray(parsed.userAnswers) ? parsed.userAnswers : [],
            examAttempts: Array.isArray(parsed.examAttempts) ? parsed.examAttempts : [],
            bookmarks: { ...base.bookmarks, ...(parsed.bookmarks || {}) },
            reportedMcqs: Array.isArray(parsed.reportedMcqs) ? parsed.reportedMcqs : [],
            notes: Array.isArray(parsed.notes) ? parsed.notes : [],
            logbook: Array.isArray(parsed.logbook) ? parsed.logbook : [],
            studySessions: Array.isArray(parsed.studySessions) ? parsed.studySessions : [],
            unfinishedExam: parsed.unfinishedExam ?? null,
          };

      return {
        ...base,
        ...parsed,
        activeTab: urlTab ?? 'home',
        mcqs: base.mcqs,
        oneLiners: base.oneLiners,
        user: sanitizedUser,
        ...progress,
      };
    }
  } catch {
    /* ignore storage errors */
  }
  return base;
}

function renderNavIcon(icon: string) {
  const cls = 'w-4 h-4 shrink-0';
  switch (icon) {
    case 'home':
      return <Home className={cls} />;
    case 'graduation-cap':
      return <GraduationCap className={cls} />;
    case 'layers':
      return <Layers className={cls} />;
    case 'book-open-check':
      return <BookOpenCheck className={cls} />;
    case 'hospital':
      return <Hospital className={cls} />;
    case 'bot':
      return <Bot className={cls} />;
    case 'check-square':
      return <CheckSquare className={cls} />;
    case 'zap':
      return <Zap className={cls} />;
    case 'library':
      return <Library className={cls} />;
    case 'building':
      return <Building2 className={cls} />;
    case 'focus':
    case 'clock':
      return <Clock className={cls} />;
    case 'bar-chart-3':
      return <BarChart3 className={cls} />;
    case 'user':
      return <User className={cls} />;
    default:
      return <Home className={cls} />;
  }
}

interface ToastItem {
  id: number;
  msg: string;
  type: 'info' | 'success' | 'warn' | 'error';
}

export default function App() {
  const [state, setState] = useState<AppState>(() => createInitialState());
  const [bankStats, setBankStats] = useState<BankStatsResponse | null>(null);
  const [subscriptionStatus, setSubscriptionStatus] = useState<UserSubscriptionStatusResponse | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showStudyTools, setShowStudyTools] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // In-memory auth tokens + server HttpOnly session status
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus>({
    configured: false,
    claimed: false,
    envOverride: false,
    authenticated: false,
    ownerAuthenticated: false,
    checked: false,
  });
  const [studentToken, setStudentToken] = useState<string | null>(null);
  const [studentAccount, setStudentAccount] = useState<StudyAccountPublic | null>(null);
  const [selectedMcqId, setSelectedMcqId] = useState<string | null>(() => resolveMcqIdFromLocation());

  // Sub-view UI states
  const [mbbsYear, setMbbsYear] = useState('1st Year MBBS');
  const [mbbsSubject, setMbbsSubject] = useState('Anatomy');
  const [pgCategory, setPgCategory] = useState('Surgery & Allied');
  const [pgSpecialty, setPgSpecialty] = useState('General Surgery');
  const [mcqFilterCollection, setMcqFilterCollection] = useState('All');
  const [mcqFilterAcademicLevel, setMcqFilterAcademicLevel] = useState('All');
  const [mcqFilterSubject, setMcqFilterSubject] = useState('All');
  const [mcqFilterTopic, setMcqFilterTopic] = useState('All');
  const [mcqFilterDifficulty, setMcqFilterDifficulty] = useState('All');
  const [mcqFilterDifficultyLevel, setMcqFilterDifficultyLevel] = useState(0);
  const [mcqFilterBookmarkedOnly, setMcqFilterBookmarkedOnly] = useState(false);
  const [mcqFilterWrongOnly, setMcqFilterWrongOnly] = useState(false);
  const [pendingExamLaunch, setPendingExamLaunch] = useState<ExamLaunchRequest | null>(null);
  const [oneLinerSubject, setOneLinerSubject] = useState('All');
  const [fcps1OneLinerSubject, setFcps1OneLinerSubject] = useState('All');
  const [fcps1OneLinerProgress, setFcps1OneLinerProgress] = useState<Fcps1OneLinerProgressState>(() =>
    loadFcps1OneLinerProgress(normalizeAccountKey(createInitialState().user.email))
  );
  const [aiMode, setAiMode] = useState('MBBS Tutor');
  const [inviteRoomCode] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('room') || '').trim().toUpperCase();
    } catch {
      return '';
    }
  });

  useEffect(() => {
    const handlePopState = () => {
      const nextMcqId = resolveMcqIdFromLocation();
      const nextTab = resolveTabFromLocation() || 'home';
      setSelectedMcqId(nextMcqId);
      setState((prev) => (prev.activeTab === nextTab ? prev : { ...prev, activeTab: nextTab }));
      setMobileMenuOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const refreshAdminStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/auth/status', {
        credentials: 'same-origin',
        headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as AdminAuthStatus;
        setAdminAuthStatus({
          configured: Boolean(data.configured),
          claimed: Boolean(data.claimed),
          envOverride: Boolean(data.envOverride),
          authenticated: Boolean(data.authenticated),
          ownerAuthenticated: Boolean(data.ownerAuthenticated ?? data.authenticated),
          checked: true,
        });
        if (adminToken && data.authenticated === false) {
          setAdminToken(null);
        }
      } else {
        setAdminAuthStatus((prev) => ({ ...prev, checked: true }));
      }
    } catch {
      setAdminAuthStatus((prev) => ({ ...prev, checked: true }));
    }
  }, [adminToken]);

  useEffect(() => {
    void refreshAdminStatus();
  }, [refreshAdminStatus]);

  useEffect(() => {
    let cancelled = false;
    const restoreStudySession = async () => {
      try {
        const res = await fetch('/api/study/auth/status', { credentials: 'same-origin' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          authenticated?: boolean;
          account?: StudyAccountPublic | null;
        };
        if (cancelled || !data.authenticated || !data.account) return;
        const acc = data.account;
        setStudentAccount(acc);
        const targetKey = normalizeAccountKey(acc.email);
        const snap = loadStudentProgress(targetKey);
        const fcpsSnap = loadFcps1OneLinerProgress(targetKey);
        setState((prev) => ({
          ...prev,
          ...snap,
          user: {
            ...prev.user,
            loggedIn: true,
            name: acc.name,
            email: acc.email,
            level: acc.academicLevel || prev.user.level,
            role: prev.user.role === 'admin' ? 'student' : prev.user.role,
          },
        }));
        setFcps1OneLinerProgress(fcpsSnap);
      } catch {
        /* ignore transient study session check failure */
      }
    };
    void restoreStudySession();
    return () => {
      cancelled = true;
    };
  }, []);

  // Global search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  const refreshBank = useCallback(async () => {
    const authHeaders = adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined;
    const loadStats = async () => {
      try {
        const statsRes = await fetch('/api/bank/stats', {
          credentials: 'same-origin',
          headers: authHeaders,
        });
        if (statsRes.ok) {
          const s = (await statsRes.json()) as BankStatsResponse;
          setBankStats(s);
        }
      } catch {
        /* ignore transient stats error */
      }
    };

    const loadQuestions = async () => {
      try {
        const [mcqsPage1Res, olsRes] = await Promise.all([
          fetch('/api/bank/questions?type=mcq&status=published&page=1&pageSize=200', {
            credentials: 'same-origin',
            headers: authHeaders,
          }),
          fetch('/api/bank/questions?type=oneliner&status=published&page=1&pageSize=250', {
            credentials: 'same-origin',
            headers: authHeaders,
          }),
        ]);

        let serverMcqs: McqItem[] | null = null;
        let serverOls: OneLinerItem[] | null = null;

        if (mcqsPage1Res.ok) {
          const page1 = await mcqsPage1Res.json();
          serverMcqs = Array.isArray(page1.items)
            ? page1.items.map((row: { item: McqItem }) => row.item)
            : [];
        }
        if (olsRes.ok) {
          const data = await olsRes.json();
          if (Array.isArray(data.items)) {
            serverOls = data.items.map((row: { item: OneLinerItem }) => row.item);
          }
        }

        if (serverMcqs || serverOls) {
          setState((prev) => ({
            ...prev,
            ...(serverMcqs ? { mcqs: serverMcqs } : {}),
            ...(serverOls ? { oneLiners: serverOls } : {}),
          }));
        }
      } catch {
        /* fallback gracefully to cached initial state */
      }
    };

    await Promise.all([loadStats(), loadQuestions()]);
  }, [adminToken]);

  const refreshSubscription = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        email: state.user.email || '',
        name: state.user.name || '',
      });
      const headers: Record<string, string> = {};
      if (studentToken) headers['x-study-token'] = studentToken;
      if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
      const res = await fetch(`/api/subscriptions/status?${qs.toString()}`, {
        credentials: 'same-origin',
        headers,
      });
      if (res.ok) {
        const data = (await res.json()) as UserSubscriptionStatusResponse;
        setSubscriptionStatus(data);
      }
    } catch {
      /* ignore transient fetch failure */
    }
  }, [state.user.email, state.user.name, studentToken, adminToken, adminAuthStatus.ownerAuthenticated]);

  useEffect(() => {
    void refreshBank();
  }, [refreshBank]);

  useEffect(() => {
    void refreshSubscription();
  }, [refreshSubscription]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', state.darkMode);
  }, [state.darkMode]);

  useEffect(() => {
    const accountKey = normalizeAccountKey(state.user.email);
    saveStudentProgress(accountKey, {
      userAnswers: state.userAnswers,
      examAttempts: state.examAttempts,
      bookmarks: state.bookmarks,
      reportedMcqs: state.reportedMcqs,
      notes: state.notes,
      logbook: state.logbook,
      studySessions: state.studySessions,
      unfinishedExam: state.unfinishedExam,
    });
    try {
      const {
        mcqs: _mcqs,
        oneLiners: _oneLiners,
        userAnswers: _ua,
        examAttempts: _ea,
        bookmarks: _bm,
        reportedMcqs: _rm,
        notes: _nt,
        logbook: _lb,
        studySessions: _ss,
        unfinishedExam: _ue,
        ...persistable
      } = state;
      const safeUser = {
        ...persistable.user,
        role: persistable.user.role === 'admin' ? 'student' : persistable.user.role,
        plan: 'Free',
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...persistable, user: safeUser }));
    } catch {
      /* ignore storage errors */
    }
  }, [state]);

  useEffect(() => {
    const accountKey = normalizeAccountKey(state.user.email);
    saveFcps1OneLinerProgress(accountKey, fcps1OneLinerProgress);
  }, [fcps1OneLinerProgress, state.user.email]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const notify = useCallback((msg: string, type: ToastItem['type'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const stats = useMemo(
    () =>
      computeStats(
        state.userAnswers,
        state.examAttempts.map((e) => e.timestamp),
        state.studySessions.map((s) => s.timestamp)
      ),
    [state.userAnswers, state.examAttempts, state.studySessions]
  );

  const isOwner = Boolean(adminToken || adminAuthStatus.ownerAuthenticated);

  const effectiveUser = useMemo<UserProfile>(() => {
    if (isOwner) {
      return {
        ...state.user,
        loggedIn: true,
        role: 'admin',
        plan: 'Owner Full Access',
      };
    }
    return {
      ...state.user,
      role: state.user.role === 'admin' ? 'student' : state.user.role,
    };
  }, [state.user, isOwner]);

  const effectivePlan = useMemo(
    () => resolveEffectivePlan(effectiveUser, subscriptionStatus?.activeSubscription, Date.now(), isOwner),
    [effectiveUser, subscriptionStatus?.activeSubscription, isOwner]
  );
  const isPremium = effectivePlan.isPremium;
  const effectivePlanLabel = effectivePlan.planLabel;
  const effectiveState = useMemo(
    () => ({ ...state, user: { ...effectiveUser, plan: effectivePlanLabel } }),
    [state, effectiveUser, effectivePlanLabel]
  );

  const switchStudentAccount = useCallback(
    (
      nextUser: UserProfile,
      nextToken?: string | null,
      nextAccount?: StudyAccountPublic | null
    ) => {
      const prevKey = normalizeAccountKey(state.user.email);
      saveStudentProgress(prevKey, {
        userAnswers: state.userAnswers,
        examAttempts: state.examAttempts,
        bookmarks: state.bookmarks,
        reportedMcqs: state.reportedMcqs,
        notes: state.notes,
        logbook: state.logbook,
        studySessions: state.studySessions,
        unfinishedExam: state.unfinishedExam,
      });
      saveFcps1OneLinerProgress(prevKey, fcps1OneLinerProgress);

      const safeNextUser: UserProfile = {
        ...nextUser,
        role: nextUser.role === 'admin' ? 'student' : nextUser.role,
        plan: 'Free',
      };
      const nextKey = normalizeAccountKey(safeNextUser.email);
      const nextSnapshot = loadStudentProgress(nextKey);
      const nextFcps = loadFcps1OneLinerProgress(nextKey);

      setState((prev) => ({
        ...prev,
        user: safeNextUser,
        ...nextSnapshot,
      }));
      setFcps1OneLinerProgress(nextFcps);
      if (nextToken !== undefined) setStudentToken(nextToken);
      if (nextAccount !== undefined) setStudentAccount(nextAccount);
    },
    [
      state.user.email,
      state.userAnswers,
      state.examAttempts,
      state.bookmarks,
      state.reportedMcqs,
      state.notes,
      state.logbook,
      state.studySessions,
      state.unfinishedExam,
      fcps1OneLinerProgress,
    ]
  );

  const handleStudentAuthenticate = useCallback(
    async (payload: {
      name: string;
      email: string;
      academicLevel: string;
      passcode: string;
    }): Promise<{ ok: boolean; error?: string; account?: StudyAccountPublic }> => {
      try {
        const res = await fetch('/api/study/auth', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Authentication failed.' };
        }
        const acc = data.account as StudyAccountPublic;
        switchStudentAccount(
          {
            ...state.user,
            loggedIn: true,
            name: acc.name,
            email: acc.email,
            level: acc.academicLevel || state.user.level,
            role: state.user.role === 'admin' ? 'student' : state.user.role,
          },
          data.token,
          acc
        );
        notify(`Signed in as ${acc.name} (${acc.email}).`, 'success');
        return { ok: true, account: acc };
      } catch {
        return { ok: false, error: 'Network error while signing in.' };
      }
    },
    [state.user, switchStudentAccount, notify]
  );

  const handleStudentSignOut = useCallback(async () => {
    try {
      await fetch('/api/study/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'x-requested-with': 'XMLHttpRequest' },
      });
    } catch {
      /* ignore */
    }
    switchStudentAccount(
      {
        ...state.user,
        loggedIn: false,
        name: 'Guest Learner',
        email: '',
        role: 'student',
        plan: 'Free',
      },
      null,
      null
    );
    notify('Signed out. Switched to isolated guest session.', 'info');
  }, [state.user, switchStudentAccount, notify]);

  const todayExamCount = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    return state.examAttempts.filter((e) => e.timestamp.startsWith(todayStr)).length;
  }, [state.examAttempts]);

  const persistServerResponse = useCallback(
    async (mcqId: string, selectedIndex: number, mode: 'practice' | 'exam' = 'practice') => {
      try {
        const res = await fetch('/api/mbbs-mcqs/responses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mcqId,
            selectedIndex,
            mode,
            userId: state.user.email || state.user.name || 'student-guest',
            userName: state.user.name || 'Student Learner',
            userEmail: state.user.email || undefined,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.analytics) {
            setBankStats((prev) =>
              prev ? { ...prev, responseAnalytics: data.analytics } : prev
            );
          }
        }
      } catch {
        /* ignore offline/transient error */
      }
    },
    [state.user.email, state.user.name]
  );

  const recordAnswer = (mcq: McqItem, selectedIndex: number, mode: 'practice' | 'exam' = 'practice') => {
    setState((prev) => ({
      ...prev,
      userAnswers: [
        ...prev.userAnswers,
        {
          mcqId: mcq.id,
          subject: mcq.subject,
          topic: mcq.topic,
          selectedIndex,
          correct: selectedIndex === mcq.correctIndex,
          timestamp: new Date().toISOString(),
        },
      ],
    }));
    void persistServerResponse(mcq.id, selectedIndex, mode);
  };

  const toggleBookmarkMcq = (mcqId: string) =>
    setState((prev) => {
      const exists = prev.bookmarks.mcqs.includes(mcqId);
      return {
        ...prev,
        bookmarks: {
          ...prev.bookmarks,
          mcqs: exists
            ? prev.bookmarks.mcqs.filter((id) => id !== mcqId)
            : [...prev.bookmarks.mcqs, mcqId],
        },
      };
    });

  const toggleBookmarkOneLiner = (id: string) =>
    setState((prev) => {
      const exists = prev.bookmarks.oneLiners.includes(id);
      return {
        ...prev,
        bookmarks: {
          ...prev.bookmarks,
          oneLiners: exists
            ? prev.bookmarks.oneLiners.filter((x) => x !== id)
            : [...prev.bookmarks.oneLiners, id],
        },
      };
    });

  const navigate = (tab: NavTab) => {
    if (tab !== 'mcqs') {
      setSelectedMcqId(null);
    }
    setState((prev) => ({ ...prev, activeTab: tab }));
    setMobileMenuOpen(false);
    try {
      const targetPath = TAB_TO_PATH[tab] || '/';
      const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
      if (currentPath !== targetPath || (tab !== 'focus' && window.location.search)) {
        window.history.pushState({ tab }, '', targetPath);
      }
    } catch {
      /* ignore history errors */
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const syncMcqSelection = useCallback((mcqId: string | null) => {
    setSelectedMcqId(mcqId);
    try {
      const url = mcqId ? `/mcqs?mcq=${encodeURIComponent(mcqId)}` : '/mcqs';
      window.history.pushState({ tab: 'mcqs', mcq: mcqId }, '', url);
    } catch {
      /* ignore history errors */
    }
  }, []);

  const openMcqById = useCallback(
    (mcqId: string, ctx?: { collection?: string; academicLevel?: string; subject?: string }) => {
      if (ctx?.collection) setMcqFilterCollection(ctx.collection);
      else setMcqFilterCollection('All');
      if (ctx?.academicLevel) setMcqFilterAcademicLevel(ctx.academicLevel);
      else setMcqFilterAcademicLevel('All');
      if (ctx?.subject) setMcqFilterSubject(ctx.subject);
      else setMcqFilterSubject('All');
      setMcqFilterTopic('All');
      setMcqFilterDifficulty('All');
      setMcqFilterDifficultyLevel(0);
      setMcqFilterBookmarkedOnly(false);
      setMcqFilterWrongOnly(false);
      setSelectedMcqId(mcqId);
      setState((prev) => ({ ...prev, activeTab: 'mcqs' }));
      setMobileMenuOpen(false);
      try {
        window.history.pushState(
          { tab: 'mcqs', mcq: mcqId },
          '',
          `/mcqs?mcq=${encodeURIComponent(mcqId)}`
        );
      } catch {
        /* ignore */
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ type: string; label: string; action: () => void }> = [];

    Object.entries(state.topics).forEach(([subj, list]) => {
      list.forEach((t) => {
        if (t.title.toLowerCase().includes(q) || subj.toLowerCase().includes(q)) {
          results.push({
            type: 'Topic',
            label: `${t.title} (${subj})`,
            action: () => {
              setMbbsSubject(subj);
              navigate('mbbs');
            },
          });
        }
      });
    });

    state.mcqs.forEach((m) => {
      if (m.question.toLowerCase().includes(q) || m.subject.toLowerCase().includes(q)) {
        results.push({
          type: 'MCQ',
          label: `${m.id}: ${m.question.slice(0, 65)}...`,
          action: () => {
            openMcqById(m.id, {
              collection: m.collection,
              academicLevel: m.academicLevel,
              subject: m.subject,
            });
          },
        });
      }
    });

    state.oneLiners.forEach((o) => {
      if (o.fact.toLowerCase().includes(q) || o.subject.toLowerCase().includes(q)) {
        results.push({
          type: 'One-Liner',
          label: `${o.subject}: ${o.fact.slice(0, 65)}...`,
          action: () => {
            setOneLinerSubject(o.subject);
            navigate('oneliners');
          },
        });
      }
    });

    state.library.forEach((b) => {
      if (b.title.toLowerCase().includes(q) || b.specialty.toLowerCase().includes(q)) {
        results.push({
          type: 'Library',
          label: `${b.title} (${b.specialty})`,
          action: () => navigate('library'),
        });
      }
    });

    return results.slice(0, 10);
  }, [searchQuery, state.topics, state.mcqs, state.oneLiners, state.library]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors duration-200">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 h-16 bg-[#0b4d55] dark:bg-[#072f35] text-white backdrop-blur border-b border-[#093a40] dark:border-[#133f46]">
        <div className="h-full max-w-[1440px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              aria-label="Toggle Menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-white/90 hover:bg-white/15"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigate('home')}
              className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
            >
              <span className="w-8 h-8 rounded-lg bg-[#f2b830] text-[#08363b] flex items-center justify-center">
                <Stethoscope className="w-4 h-4" />
              </span>
              <span className="font-bold text-base sm:text-lg tracking-tight text-white">
                MedSurg <span className="text-[#f2b830]">Pro</span>
              </span>
            </button>
          </div>

          <div ref={searchContainerRef} className="flex-1 max-w-md relative hidden md:block">
            <Search className="w-4 h-4 text-[#cee8e9] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Global search across subjects, MCQs, one-liners, and library"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search subjects, MCQs, one-liners, library..."
              className="w-full pl-9 pr-4 py-1.5 text-sm rounded-lg bg-white/12 text-white placeholder:text-[#cee8e9]/80 border border-white/15 focus:border-[#f2b830] focus:bg-white focus:text-[#08363b] focus:placeholder:text-slate-400 focus:outline-none"
            />
            {searchFocused && searchQuery.trim() !== '' && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-80 overflow-y-auto z-50 p-1.5">
                {searchResults.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500">No matches found for &ldquo;{searchQuery}&rdquo;.</div>
                ) : (
                  searchResults.map((r, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setSearchFocused(false);
                        r.action();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 text-xs"
                    >
                      <span className="font-semibold text-teal-700 dark:text-teal-400 shrink-0">{r.type}</span>
                      <span className="truncate text-slate-700 dark:text-slate-200">{r.label}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowStudyTools(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/12 hover:bg-white/20 text-white border border-white/20 whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Study Tools</span>
            </button>

            <button
              type="button"
              aria-label={state.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              onClick={() => setState((prev) => ({ ...prev, darkMode: !prev.darkMode }))}
              className="p-2 rounded-lg text-white/90 hover:bg-white/15"
            >
              {state.darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigate('profile')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold bg-[#f2b830] hover:bg-[#e0a51e] text-[#08363b] whitespace-nowrap shrink-0"
            >
              <UserCircle className="w-4 h-4" />
              <span>{state.user.loggedIn ? state.user.name.split(' ')[0] : 'Sign In'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Body */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto flex">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 gap-1 lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:overflow-y-auto">
          <div className="text-xs font-semibold text-slate-400 px-3 pb-2">Curriculum &amp; Tools</div>
          {NAV_ITEMS.map((item) => {
            const active = state.activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-teal-600'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {renderNavIcon(item.icon)}
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="mt-auto pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1">
            <button
              type="button"
              onClick={() => navigate('admin')}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                state.activeTab === 'admin'
                  ? 'bg-slate-900 text-white dark:bg-teal-600'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Admin &amp; Question Bank
            </button>
            <button
              type="button"
              onClick={() => navigate('subscriptions')}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                state.activeTab === 'subscriptions'
                  ? 'bg-slate-900 text-white dark:bg-teal-600'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Subscriptions ({effectivePlanLabel})
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/60"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-4 overflow-y-auto flex flex-col gap-1.5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-900 dark:text-white">MedSurg Pro</span>
                <button
                  type="button"
                  aria-label="Close Menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="relative my-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Mobile search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search subjects, MCQs..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
                {searchQuery.trim() !== '' && searchResults.length > 0 && (
                  <div className="mt-1.5 bg-slate-50 dark:bg-slate-800 rounded-lg p-1 space-y-1 max-h-40 overflow-y-auto">
                    {searchResults.slice(0, 5).map((r, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => r.action()}
                        className="w-full text-left px-2 py-1.5 rounded text-xs hover:bg-slate-200 dark:hover:bg-slate-700 truncate"
                      >
                        <strong className="text-teal-700 dark:text-teal-400 mr-1.5">{r.type}:</strong>
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {NAV_ITEMS.map((item) => {
                const active = state.activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-teal-600'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {renderNavIcon(item.icon)}
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowStudyTools(true);
                }}
                className="mt-2 flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300"
              >
                <Wrench className="w-4 h-4" />
                <span>Study Tools &amp; Calculators</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="px-3 py-2 text-left rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Admin &amp; Question Bank
              </button>
              <button
                type="button"
                onClick={() => navigate('subscriptions')}
                className="px-3 py-2 text-left rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Subscriptions ({effectivePlanLabel})
              </button>
            </aside>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6">
          {state.activeTab === 'home' && (
            <HomeView
              state={effectiveState}
              stats={stats}
              bankStats={bankStats}
              onNavigate={navigate}
            />
          )}

          {state.activeTab === 'mbbs' && (
            <MbbsView
              state={effectiveState}
              bankStats={bankStats}
              isPremium={isPremium}
              isOwner={isOwner}
              todayAnswers={stats.todayAnswers}
              selectedYear={mbbsYear}
              selectedSubject={mbbsSubject}
              onSelectYear={setMbbsYear}
              onSelectSubject={setMbbsSubject}
              onToggleBookmarkTopic={(topicId) =>
                setState((prev) => {
                  const exists = prev.bookmarks.topics.includes(topicId);
                  return {
                    ...prev,
                    bookmarks: {
                      ...prev.bookmarks,
                      topics: exists
                        ? prev.bookmarks.topics.filter((id) => id !== topicId)
                        : [...prev.bookmarks.topics, topicId],
                    },
                  };
                })
              }
              onPracticeSubjectMcqs={(subj) => {
                setMcqFilterCollection('All');
                setMcqFilterAcademicLevel(mbbsYear);
                setMcqFilterSubject(subj);
                setMcqFilterTopic('All');
                setMcqFilterDifficulty('All');
                setMcqFilterDifficultyLevel(0);
                setMcqFilterBookmarkedOnly(false);
                setMcqFilterWrongOnly(false);
                navigate('mcqs');
              }}
              onStartTimedExam={(opts) => {
                setMcqFilterCollection('All');
                setMcqFilterAcademicLevel(opts.year);
                setMcqFilterSubject(opts.subject || 'All');
                setMcqFilterTopic(opts.topic || 'All');
                setMcqFilterDifficulty('All');
                setMcqFilterDifficultyLevel(opts.difficultyLevel || 0);
                setMcqFilterBookmarkedOnly(false);
                setMcqFilterWrongOnly(false);
                setPendingExamLaunch({
                  key: Date.now(),
                  title: opts.title,
                  academicLevel: opts.year,
                  collection: 'MBBS_MCQs',
                  subject: opts.subject,
                  topic: opts.topic,
                  difficultyLevel: opts.difficultyLevel,
                  count: opts.count,
                  minutes: opts.minutes,
                  negativeMarking: opts.negativeMarking ?? false,
                });
                navigate('mcqs');
              }}
              onRecordAnswer={recordAnswer}
              onToggleBookmarkMcq={toggleBookmarkMcq}
              onReportMcq={(mcqId) => {
                setState((prev) => ({
                  ...prev,
                  reportedMcqs: [
                    ...prev.reportedMcqs,
                    { mcqId, reason: 'Flagged by learner for review', timestamp: new Date().toISOString() },
                  ],
                }));
                void fetch('/api/bank/report', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ mcqId, reason: 'Flagged by learner for review' }),
                });
              }}
              onOpenMcq={openMcqById}
              onAskAiForSubject={(promptText) => {
                setAiMode('MBBS Tutor');
                setState((prev) => ({
                  ...prev,
                  aiMessages: [
                    ...prev.aiMessages,
                    {
                      role: 'assistant',
                      mode: 'MBBS Tutor',
                      text: `Suggested prompt ready: "${promptText}". Type your question below or click a suggestion chip to query the AI Tutor.`,
                    },
                  ],
                }));
                navigate('ai');
              }}
              onNavigate={navigate}
            />
          )}

          {state.activeTab === 'firstYearBank' && (
            <FirstYearMegaBankView
              state={effectiveState}
              bankStats={bankStats}
              onStartPractice={(opts) => {
                setMcqFilterCollection('All');
                setMcqFilterAcademicLevel('1st Year MBBS');
                setMcqFilterSubject(opts.subject || 'All');
                setMcqFilterTopic(opts.topic || 'All');
                setMcqFilterDifficulty('All');
                setMcqFilterDifficultyLevel(opts.difficultyLevel || 0);
                setMcqFilterBookmarkedOnly(Boolean(opts.bookmarkedOnly));
                setMcqFilterWrongOnly(Boolean(opts.wrongOnly));
                navigate('mcqs');
              }}
              onStartTimedExam={(opts) => {
                setMcqFilterCollection('All');
                setMcqFilterAcademicLevel('1st Year MBBS');
                setMcqFilterSubject(opts.subject || 'All');
                setMcqFilterTopic(opts.topic || 'All');
                setMcqFilterDifficulty('All');
                setMcqFilterDifficultyLevel(opts.difficultyLevel || 0);
                setMcqFilterBookmarkedOnly(false);
                setMcqFilterWrongOnly(false);
                setPendingExamLaunch({
                  key: Date.now(),
                  title: opts.title,
                  academicLevel: '1st Year MBBS',
                  collection: 'MBBS_MCQs',
                  subject: opts.subject,
                  topic: opts.topic,
                  difficultyLevel: opts.difficultyLevel,
                  count: opts.count,
                  minutes: opts.minutes,
                  negativeMarking: opts.mode === 'university',
                });
                navigate('mcqs');
              }}
              onNavigate={navigate}
            />
          )}

          {state.activeTab === 'fcps1' && (
            <Fcps1View
              state={effectiveState}
              stats={stats}
              bankStats={bankStats}
              isPremium={isPremium}
              fcps1OneLinerProgress={fcps1OneLinerProgress}
              onLaunchMock={() => {
                setMcqFilterCollection('FCPS1_MCQs');
                setMcqFilterSubject('All');
                navigate('mcqs');
              }}
              onSubjectTest={(subj) => {
                setMcqFilterCollection('All');
                setMcqFilterSubject(subj);
                navigate('mcqs');
              }}
              onSubjectOneLiners={(subj) => {
                setFcps1OneLinerSubject(subj);
                navigate('fcps1OneLiners');
              }}
              onRecordAnswer={recordAnswer}
              onToggleBookmarkMcq={toggleBookmarkMcq}
              onToggleBookmarkOneLiner={toggleBookmarkOneLiner}
              onToggleLearnedOneLiner={(id) =>
                setFcps1OneLinerProgress((prev) => {
                  const exists = prev.learnedIds.includes(id);
                  return {
                    ...prev,
                    learnedIds: exists
                      ? prev.learnedIds.filter((x) => x !== id)
                      : [...prev.learnedIds, id],
                  };
                })
              }
              onMarkWrongOneLiner={(id, isWrong) =>
                setFcps1OneLinerProgress((prev) => {
                  const filtered = prev.wrongIds.filter((x) => x !== id);
                  return {
                    ...prev,
                    wrongIds: isWrong ? [id, ...filtered] : filtered,
                  };
                })
              }
              onRecordRecallOneLiner={(item, correct) =>
                setFcps1OneLinerProgress((prev) => {
                  const cur = prev.subjectAttempts[item.subject] || { correct: 0, wrong: 0 };
                  return {
                    ...prev,
                    subjectAttempts: {
                      ...prev.subjectAttempts,
                      [item.subject]: {
                        correct: cur.correct + (correct ? 1 : 0),
                        wrong: cur.wrong + (correct ? 0 : 1),
                      },
                    },
                  };
                })
              }
              onCompleteOneLinerChallenge={(attempt: Fcps1OneLinerChallengeAttempt) =>
                setFcps1OneLinerProgress((prev) => ({
                  ...prev,
                  challengeHistory: [attempt, ...prev.challengeHistory].slice(0, 30),
                }))
              }
              onUpdateOneLinerOfflineMeta={(count, syncedAt) =>
                setFcps1OneLinerProgress((prev) => ({
                  ...prev,
                  offlineCachedCount: count,
                  lastOfflineSyncAt: syncedAt,
                }))
              }
              onNotify={notify}
              onOpenMcq={openMcqById}
              onNavigate={navigate}
            />
          )}

          {state.activeTab === 'fcps1OneLiners' && (
            <Fcps1OneLinerBankView
              state={effectiveState}
              bankStats={bankStats}
              isPremium={isPremium}
              initialSubject={fcps1OneLinerSubject}
              progress={fcps1OneLinerProgress}
              onToggleBookmark={toggleBookmarkOneLiner}
              onToggleLearned={(id) =>
                setFcps1OneLinerProgress((prev) => {
                  const exists = prev.learnedIds.includes(id);
                  return {
                    ...prev,
                    learnedIds: exists
                      ? prev.learnedIds.filter((x) => x !== id)
                      : [...prev.learnedIds, id],
                  };
                })
              }
              onMarkWrong={(id, isWrong) =>
                setFcps1OneLinerProgress((prev) => {
                  const filtered = prev.wrongIds.filter((x) => x !== id);
                  return {
                    ...prev,
                    wrongIds: isWrong ? [id, ...filtered] : filtered,
                  };
                })
              }
              onRecordRecall={(item, correct) =>
                setFcps1OneLinerProgress((prev) => {
                  const cur = prev.subjectAttempts[item.subject] || { correct: 0, wrong: 0 };
                  return {
                    ...prev,
                    subjectAttempts: {
                      ...prev.subjectAttempts,
                      [item.subject]: {
                        correct: cur.correct + (correct ? 1 : 0),
                        wrong: cur.wrong + (correct ? 0 : 1),
                      },
                    },
                  };
                })
              }
              onCompleteChallenge={(attempt: Fcps1OneLinerChallengeAttempt) =>
                setFcps1OneLinerProgress((prev) => ({
                  ...prev,
                  challengeHistory: [attempt, ...prev.challengeHistory].slice(0, 30),
                }))
              }
              onUpdateOfflineMeta={(count, syncedAt) =>
                setFcps1OneLinerProgress((prev) => ({
                  ...prev,
                  offlineCachedCount: count,
                  lastOfflineSyncAt: syncedAt,
                }))
              }
              onNavigate={navigate}
              onNotify={notify}
            />
          )}

          {state.activeTab === 'postgrad' && (
            <PostgradView
              state={effectiveState}
              bankStats={bankStats}
              isPremium={isPremium}
              selectedCategory={pgCategory}
              selectedSpecialty={pgSpecialty}
              onSelectCategory={setPgCategory}
              onSelectSpecialty={setPgSpecialty}
              onRunVivaAi={(spec) => {
                setAiMode('Viva Examiner');
                setState((prev) => ({
                  ...prev,
                  aiMessages: [
                    ...prev.aiMessages,
                    {
                      role: 'assistant',
                      mode: 'Viva Examiner',
                      text: `Viva Examiner Station initialized for ${spec}. Ask me to start a structured Viva station or present a long case.`,
                    },
                  ],
                }));
                navigate('ai');
              }}
              onAddLogEntry={(entry: LogbookEntry) => {
                setState((prev) => ({ ...prev, logbook: [entry, ...prev.logbook] }));
                notify('Logbook entry saved.', 'success');
              }}
              onRecordAnswer={recordAnswer}
              onToggleBookmarkMcq={toggleBookmarkMcq}
              onOpenMcq={openMcqById}
              onNavigate={navigate}
            />
          )}

          {state.activeTab === 'ai' && (
            <AiTutorView
              state={effectiveState}
              activeMode={aiMode}
              onModeChange={setAiMode}
              onAppendMessages={(msgs: AiChatMessage[]) =>
                setState((prev) => ({ ...prev, aiMessages: [...prev.aiMessages, ...msgs] }))
              }
              onClearChat={() =>
                setState((prev) => ({ ...prev, aiMessages: prev.aiMessages.slice(0, 1) }))
              }
              onUploadDoc={(name, content) =>
                setState((prev) => ({
                  ...prev,
                  uploadedDocs: [...prev.uploadedDocs, { name, content }],
                }))
              }
              onNotify={notify}
            />
          )}

          {state.activeTab === 'mcqs' && (
            <McqEngineView
              state={effectiveState}
              bankStats={bankStats}
              isPremium={isPremium}
              isOwner={isOwner}
              selectedMcqId={selectedMcqId}
              onSelectMcqId={syncMcqSelection}
              todayAnswers={stats.todayAnswers}
              todayExamCount={todayExamCount}
              filterCollection={mcqFilterCollection}
              filterSubject={mcqFilterSubject}
              filterDifficulty={mcqFilterDifficulty}
              filterAcademicLevel={mcqFilterAcademicLevel}
              filterTopic={mcqFilterTopic}
              filterDifficultyLevel={mcqFilterDifficultyLevel}
              filterBookmarkedOnly={mcqFilterBookmarkedOnly}
              filterWrongOnly={mcqFilterWrongOnly}
              pendingExamLaunch={pendingExamLaunch}
              onFilterCollectionChange={setMcqFilterCollection}
              onFilterSubjectChange={setMcqFilterSubject}
              onFilterDifficultyChange={setMcqFilterDifficulty}
              onFilterAcademicLevelChange={setMcqFilterAcademicLevel}
              onFilterTopicChange={setMcqFilterTopic}
              onFilterDifficultyLevelChange={setMcqFilterDifficultyLevel}
              onFilterBookmarkedOnlyChange={setMcqFilterBookmarkedOnly}
              onFilterWrongOnlyChange={setMcqFilterWrongOnly}
              onRecordAnswer={recordAnswer}
              onToggleBookmarkMcq={toggleBookmarkMcq}
              onConvertToFlashcard={(mcq) => {
                setState((prev) => {
                  const alreadyExists = prev.flashcards.some(
                    (fc) => fc.front === mcq.question || fc.id === `FC-${mcq.id}`
                  );
                  if (alreadyExists) return prev;
                  const backText = [
                    `Answer: ${mcq.options[mcq.correctIndex]}`,
                    mcq.explanation,
                    mcq.pearl ? `Pearl: ${mcq.pearl}` : '',
                    `Ref: ${mcq.reference}`,
                  ]
                    .filter(Boolean)
                    .join(' — ');
                  return {
                    ...prev,
                    flashcards: [
                      {
                        id: `FC-${mcq.id}`,
                        subject: mcq.subject,
                        front: mcq.question,
                        back: backText,
                      },
                      ...prev.flashcards,
                    ],
                  };
                });
                notify(`Saved ${mcq.id} as a Study Tools flashcard.`, 'success');
              }}
              onReportMcq={(mcqId) => {
                setState((prev) => ({
                  ...prev,
                  reportedMcqs: [
                    ...prev.reportedMcqs,
                    { mcqId, reason: 'Flagged by learner for review', timestamp: new Date().toISOString() },
                  ],
                }));
                void fetch('/api/bank/report', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ mcqId, reason: 'Flagged by learner for review' }),
                });
              }}
              onSaveUnfinishedExam={(exam: UnfinishedExamState | null) =>
                setState((prev) => ({ ...prev, unfinishedExam: exam }))
              }
              onCompleteExam={(report: ExamReport, title: string, answers: Record<string, number>) => {
                const nowIso = new Date().toISOString();
                const newAnswers = report.items
                  .filter((it) => answers[it.q.id] !== undefined)
                  .map((it) => ({
                    mcqId: it.q.id,
                    subject: it.q.subject,
                    topic: it.q.topic,
                    selectedIndex: answers[it.q.id],
                    correct: it.isOk,
                    timestamp: nowIso,
                  }));

                setState((prev) => ({
                  ...prev,
                  userAnswers: [...prev.userAnswers, ...newAnswers],
                  unfinishedExam: null,
                  examAttempts: [
                    {
                      id: `EX-${Date.now()}`,
                      title,
                      total: report.total,
                      correct: report.correct,
                      scorePct: report.pct,
                      durationSec: report.durationSec,
                      timestamp: nowIso,
                    },
                    ...prev.examAttempts,
                  ],
                }));

                void (async () => {
                  const attempted =
                    report.attempted ?? report.items.filter((it) => answers[it.q.id] !== undefined).length;
                  const incorrect =
                    report.incorrect ??
                    report.items.filter((it) => answers[it.q.id] !== undefined && !it.isOk).length;
                  const unanswered =
                    report.unanswered ?? Math.max(0, report.total - attempted);
                  const subjectSet = Array.from(new Set(report.items.map((it) => it.q.subject).filter(Boolean)));
                  const topicSet = Array.from(new Set(report.items.map((it) => it.q.topic).filter(Boolean)));
                  try {
                    await fetch('/api/final-year/exam-results', {
                      method: 'POST',
                      credentials: 'same-origin',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        title,
                        mode: title.toLowerCase().includes('full-length')
                          ? 'full_length'
                          : title.toLowerCase().includes('vignette')
                            ? 'vignette'
                            : title.toLowerCase().includes('difficult')
                              ? 'difficult'
                              : title.toLowerCase().includes('previous exam')
                                ? 'previous_style'
                                : title.toLowerCase().includes('timed')
                                  ? 'timed'
                                  : 'mock',
                        subject: subjectSet.length === 1 ? subjectSet[0] : undefined,
                        topic: topicSet.length === 1 ? topicSet[0] : undefined,
                        userId: state.user.email || state.user.name || 'student-guest',
                        userName: state.user.name || 'Student Learner',
                        userEmail: state.user.email || undefined,
                        total: report.total,
                        attempted,
                        correct: report.correct,
                        incorrect,
                        unanswered,
                        totalMarks: typeof report.rawScore === 'number' ? report.rawScore : report.correct,
                        negativeMarking: Boolean(report.negativeMarking),
                        percentage: report.pct,
                        durationSec: report.durationSec,
                        bySubject: report.bySubject || [],
                        byTopic: report.byTopic || [],
                        weakAreas: report.weakAreas || [],
                        recommendedTopics: report.recommendedTopics || [],
                      }),
                    });
                  } catch {
                    /* keep local exam history even if network fails */
                  }
                  for (const ans of newAnswers) {
                    await persistServerResponse(ans.mcqId, ans.selectedIndex, 'exam');
                  }
                })();
              }}
              onNotify={notify}
              onNavigateSubscriptions={() => navigate('subscriptions')}
            />
          )}

          {state.activeTab === 'oneliners' && (
            <OneLinersView
              state={effectiveState}
              isPremium={isPremium}
              selectedSubject={oneLinerSubject}
              onSelectSubject={setOneLinerSubject}
              onToggleBookmarkOneLiner={toggleBookmarkOneLiner}
              onNavigate={navigate}
            />
          )}

          {state.activeTab === 'library' && <LibraryView state={effectiveState} />}
          {state.activeTab === 'institutes' && (
            <InstitutesView
              adminToken={adminToken}
              isOwner={isOwner}
              onOpenAdminLogin={() => navigate('admin')}
              onNotify={notify}
            />
          )}
          {state.activeTab === 'focus' && (
            <FocusStudyRoomsView
              user={effectiveState.user}
              initialInviteCode={inviteRoomCode}
              initialToken={studentToken}
              initialAccount={studentAccount}
              onAuthChange={(tok, acc) => {
                if (tok && acc) {
                  switchStudentAccount(
                    {
                      ...state.user,
                      loggedIn: true,
                      name: acc.name,
                      email: acc.email,
                      level: acc.academicLevel || state.user.level,
                    },
                    tok,
                    acc
                  );
                } else {
                  setStudentToken(tok);
                  setStudentAccount(acc);
                }
              }}
              onRecordStudyMinutes={(minutes) =>
                setState((prev) => ({
                  ...prev,
                  studySessions: [
                    ...prev.studySessions,
                    { minutes, timestamp: new Date().toISOString() },
                  ],
                }))
              }
              onNotify={notify}
            />
          )}
          {state.activeTab === 'progress' && (
            <ProgressView state={effectiveState} stats={stats} adminToken={adminToken} />
          )}
          {state.activeTab === 'profile' && (
            <ProfileView
              user={effectiveState.user}
              isPremium={isPremium}
              isOwner={isOwner}
              todayAnswers={stats.todayAnswers}
              subscriptionStatus={subscriptionStatus}
              studentSignedIn={Boolean(studentToken || studentAccount)}
              onSaveProfile={(updated: UserProfile) => {
                const prevKey = normalizeAccountKey(state.user.email);
                const nextKey = normalizeAccountKey(updated.email);
                if (prevKey !== nextKey) {
                  switchStudentAccount(updated);
                } else {
                  setState((prev) => ({
                    ...prev,
                    user: {
                      ...updated,
                      role: updated.role === 'admin' ? 'student' : updated.role,
                    },
                  }));
                }
                notify('Profile saved.', 'success');
              }}
              onStudentAuthenticate={handleStudentAuthenticate}
              onStudentSignOut={handleStudentSignOut}
              onNavigate={navigate}
              onResetAll={() => {
                const accountKey = normalizeAccountKey(state.user.email);
                try {
                  localStorage.removeItem(STORAGE_KEY);
                  localStorage.removeItem(`${STUDENT_PROGRESS_PREFIX}${accountKey}`);
                  localStorage.removeItem(`${FCPS1_ONELINER_PROGRESS_PREFIX}${accountKey}`);
                  localStorage.removeItem(LEGACY_FCPS1_ONELINER_PROGRESS_KEY);
                } catch {
                  /* ignore */
                }
                setStudentToken(null);
                setStudentAccount(null);
                setState(createInitialState());
                setFcps1OneLinerProgress(createInitialFcps1OneLinerProgress());
                notify('All local progress & account data reset.', 'warn');
              }}
            />
          )}

          {state.activeTab === 'admin' && (
            <AdminPanelView
              state={effectiveState}
              bankStats={bankStats}
              adminToken={adminToken}
              adminAuthStatus={adminAuthStatus}
              onAdminAuthSuccess={(token, status) => {
                setAdminToken(token);
                setAdminAuthStatus({
                  ...status,
                  authenticated: true,
                  ownerAuthenticated: true,
                });
              }}
              onAdminLogout={async () => {
                try {
                  await fetch('/api/admin/auth/logout', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                      'x-requested-with': 'XMLHttpRequest',
                      ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
                    },
                  });
                } catch {
                  /* ignore */
                }
                setAdminToken(null);
                setAdminAuthStatus((prev) => ({
                  ...prev,
                  authenticated: false,
                  ownerAuthenticated: false,
                }));
                void refreshAdminStatus();
                void refreshSubscription();
                void refreshBank();
                notify('Signed out of Administrator Console.', 'info');
              }}
              onOpenMcq={openMcqById}
              onNavigate={navigate}
              onRefreshBank={refreshBank}
              onRefreshSubscription={refreshSubscription}
              onNotify={notify}
            />
          )}

          {state.activeTab === 'subscriptions' && (
            <SubscriptionView
              user={effectiveState.user}
              todayAnswers={stats.todayAnswers}
              subscriptionStatus={subscriptionStatus}
              isPremium={isPremium}
              isOwner={isOwner}
              onRefreshSubscription={refreshSubscription}
              onUpdateUserProfile={(patch) =>
                setState((prev) => ({ ...prev, user: { ...prev.user, ...patch } }))
              }
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-4 px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div>
            <strong className="text-slate-800 dark:text-slate-200">MedSurg Pro</strong> · Educational Medical
            Learning Platform. Not a substitute for clinical judgment.
          </div>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setShowStudyTools(true)} className="hover:text-teal-600 underline">
              Study Tools
            </button>
            <button type="button" onClick={() => navigate('admin')} className="hover:text-teal-600 underline">
              Admin Panel
            </button>
            <button
              type="button"
              onClick={() => navigate('subscriptions')}
              className="hover:text-teal-600 underline"
            >
              Subscriptions
            </button>
          </div>
        </div>
      </footer>

      {showStudyTools && (
        <StudyToolsModal
          flashcards={state.flashcards}
          notes={state.notes}
          onAddNote={(content) =>
            setState((prev) => ({
              ...prev,
              notes: [{ id: `N-${Date.now()}`, content, updatedAt: new Date().toISOString() }, ...prev.notes],
            }))
          }
          onClose={() => setShowStudyTools(false)}
        />
      )}

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm" role="status" aria-live="polite">
        {toasts.map((t) => {
          const cls =
            t.type === 'success'
              ? 'bg-teal-700 text-white border-teal-600'
              : t.type === 'warn'
                ? 'bg-amber-600 text-white border-amber-500'
                : t.type === 'error'
                  ? 'bg-rose-700 text-white border-rose-600'
                  : 'bg-slate-900 text-white border-slate-800';
          return (
            <div
              key={t.id}
              className={`px-4 py-3 rounded-xl shadow-lg border text-xs font-medium flex items-center justify-between gap-3 ${cls}`}
            >
              <span>{t.msg}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="opacity-80 hover:opacity-100"
              >
                &times;
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
