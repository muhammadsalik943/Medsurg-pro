import type {
  FocusDashboardSummary,
  FocusSessionRecord,
  StudyRoomCategory,
  StudyRoomKind,
  StudyRoomRecord,
  SynchronizedTimerState,
  UserSoundPreferences,
} from '../types/medical.ts';

export interface PomodoroPreset {
  id: string;
  label: string;
  focusMinutes: number;
  breakMinutes: number;
  description: string;
}

export const POMODORO_PRESETS: PomodoroPreset[] = [
  {
    id: '25_5',
    label: '25 / 5 Pomodoro',
    focusMinutes: 25,
    breakMinutes: 5,
    description: 'Classic sprint with short recovery break',
  },
  {
    id: '50_10',
    label: '50 / 10 Deep Focus',
    focusMinutes: 50,
    breakMinutes: 10,
    description: 'Extended medical textbook & MCQ block',
  },
  {
    id: '90_15',
    label: '90m Deep Work',
    focusMinutes: 90,
    breakMinutes: 15,
    description: 'Full mock exam or long-case mastery block',
  },
];

export const STUDY_ROOM_CATEGORIES: StudyRoomCategory[] = [
  '1st Year MBBS',
  '2nd Year MBBS',
  '3rd Year MBBS',
  '4th Year MBBS',
  'Final Year MBBS',
  'FCPS Part 1',
  'FCPS Part 2',
  'Postgraduate Surgery',
  'Postgraduate Medicine',
  'General Medical',
];

export const DEFAULT_SOUND_PREFERENCES: UserSoundPreferences = {
  masterVolume: 0.75,
  activeTracks: [],
  favorites: [],
  updatedAt: new Date(0).toISOString(),
};

export function clampTimerMinutes(
  focusMinutes: number,
  breakMinutes: number
): { focusMinutes: number; breakMinutes: number } {
  const safeFocus = Math.min(180, Math.max(1, Math.round(Number(focusMinutes) || 25)));
  const safeBreak = Math.min(60, Math.max(1, Math.round(Number(breakMinutes) || 5)));
  return { focusMinutes: safeFocus, breakMinutes: safeBreak };
}

export function createInitialTimer(focusMinutes = 25, breakMinutes = 5): SynchronizedTimerState {
  const clamped = clampTimerMinutes(focusMinutes, breakMinutes);
  return {
    phase: 'focus',
    status: 'idle',
    focusMinutes: clamped.focusMinutes,
    breakMinutes: clamped.breakMinutes,
    remainingSecAtAnchor: clamped.focusMinutes * 60,
    anchorTimestampMs: null,
    completedCycles: 0,
    cycleVersion: 0,
    updatedBy: 'System',
  };
}

/**
 * Computes exact remaining seconds for a synchronized room or solo timer using
 * server-aligned UTC epoch milliseconds so all connected clients stay in sync.
 */
export function computeRemainingSeconds(
  timer: SynchronizedTimerState,
  nowMs: number = Date.now()
): number {
  if (timer.status !== 'running' || timer.anchorTimestampMs === null) {
    return Math.max(0, Math.round(timer.remainingSecAtAnchor));
  }
  const elapsedSec = Math.max(0, Math.floor((nowMs - timer.anchorTimestampMs) / 1000));
  return Math.max(0, Math.round(timer.remainingSecAtAnchor - elapsedSec));
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatMinutesLabel(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function formatFocusedSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe === 0) return '0m';
  if (safe < 60) return `${safe}s`;
  return formatMinutesLabel(Math.round(safe / 60));
}

export function getRoomCapacityBounds(kind: StudyRoomKind): { min: number; max: number; defaultMax: number } {
  if (kind === 'duo') {
    return { min: 2, max: 2, defaultMax: 2 };
  }
  return { min: 3, max: 50, defaultMax: 30 };
}

export function clampGroupCapacity(kind: StudyRoomKind, requested: number): number {
  const bounds = getRoomCapacityBounds(kind);
  const parsed = Math.round(Number(requested) || bounds.defaultMax);
  return Math.min(bounds.max, Math.max(bounds.min, parsed));
}

export function canControlRoomTimer(room: StudyRoomRecord, userId: string): boolean {
  const member = room.members.find((m) => m.userId === userId && m.active);
  if (!member) return false;
  if (room.kind === 'duo') return true;
  return member.role === 'owner' || member.role === 'moderator';
}

export function isRoomOwnerOrModerator(room: StudyRoomRecord, userId: string): boolean {
  const member = room.members.find((m) => m.userId === userId && m.active);
  if (!member) return false;
  return member.role === 'owner' || member.role === 'moderator';
}

export function buildWeeklyFocusBreakdown(
  sessions: FocusSessionRecord[],
  now: Date = new Date()
): Array<{ date: string; label: string; minutes: number; pomodoros: number }> {
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const days: Array<{ date: string; label: string; minutes: number; pomodoros: number }> = [];

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const iso = d.toISOString().slice(0, 10);
    days.push({
      date: iso,
      label: dayNames[d.getUTCDay()],
      minutes: 0,
      pomodoros: 0,
    });
  }

  const byDate = new Map(days.map((d) => [d.date, d]));
  for (const s of sessions) {
    if (s.phase !== 'focus') continue;
    const dayKey = (s.endedAt || s.startedAt || '').slice(0, 10);
    const bucket = byDate.get(dayKey);
    if (bucket) {
      bucket.minutes += Math.round((s.focusedSeconds || 0) / 60);
      bucket.pomodoros += s.completedPomodoros || 0;
    }
  }

  return days;
}

export function calculateStudyStreakDays(
  sessions: FocusSessionRecord[],
  now: Date = new Date()
): number {
  const activeDates = new Set(
    sessions
      .filter((s) => s.phase === 'focus' && s.focusedSeconds >= 60)
      .map((s) => (s.endedAt || s.startedAt || '').slice(0, 10))
      .filter(Boolean)
  );
  if (activeDates.size === 0) return 0;

  let streak = 0;
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const todayIso = todayUtc.toISOString().slice(0, 10);
  const startOffset = activeDates.has(todayIso) ? 0 : 1;

  for (let offset = startOffset; offset < 365; offset++) {
    const checkDate = new Date(
      Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), todayUtc.getUTCDate() - offset)
    );
    const iso = checkDate.toISOString().slice(0, 10);
    if (activeDates.has(iso)) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

export function computeFocusDashboardSummary(
  sessions: FocusSessionRecord[],
  personalGoals: FocusDashboardSummary['personalGoals'],
  groupActivity: FocusDashboardSummary['groupActivity'],
  soundPreferences: UserSoundPreferences,
  now: Date = new Date()
): FocusDashboardSummary {
  const todayIso = now.toISOString().slice(0, 10);
  const focusSessions = sessions.filter((s) => s.phase === 'focus');

  const todaySeconds = focusSessions
    .filter((s) => (s.endedAt || s.startedAt || '').slice(0, 10) === todayIso)
    .reduce((acc, s) => acc + (s.focusedSeconds || 0), 0);

  const weeklyBreakdown = buildWeeklyFocusBreakdown(focusSessions, now);
  const weeklyMinutes = weeklyBreakdown.reduce((acc, d) => acc + d.minutes, 0);
  const totalSeconds = focusSessions.reduce((acc, s) => acc + (s.focusedSeconds || 0), 0);
  const completedPomodoros = focusSessions.reduce((acc, s) => acc + (s.completedPomodoros || 0), 0);
  const streakDays = calculateStudyStreakDays(focusSessions, now);

  return {
    todaySeconds,
    todayMinutes: Math.round(todaySeconds / 60),
    weeklyMinutes,
    totalMinutes: Math.round(totalSeconds / 60),
    completedPomodoros,
    streakDays,
    weeklyBreakdown,
    recentSessions: [...sessions].sort((a, b) => b.endedAt.localeCompare(a.endedAt)).slice(0, 40),
    personalGoals,
    groupActivity,
    soundPreferences,
  };
}
