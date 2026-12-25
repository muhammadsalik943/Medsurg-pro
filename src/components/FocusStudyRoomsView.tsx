import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Flame,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  UserCheck,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { ACADEMIC_LEVELS } from '../data/curriculum';
import type {
  FavoriteSoundMix,
  FocusDashboardSummary,
  SoundTrackSetting,
  StudyAccountPublic,
  StudyGoalItem,
  UserProfile,
  UserSoundPreferences,
} from '../types/medical';
import { FOCUS_SOUND_CATALOG, focusAudioEngine } from '../utils/focusAudioEngine';
import {
  clampTimerMinutes,
  DEFAULT_SOUND_PREFERENCES,
  formatCountdown,
  formatFocusedSeconds,
  formatMinutesLabel,
  POMODORO_PRESETS,
} from '../utils/focusEngine';
import { FocusSoundsPanel } from './FocusSoundsPanel';
import { StudyRoomsPanel } from './StudyRoomsPanel';

type FocusSubTab = 'solo' | 'duo' | 'group' | 'sounds' | 'stats';

const LOCAL_SOUND_KEY = 'medsurg_focus_sound_prefs_v1';

interface FocusStudyRoomsViewProps {
  user: UserProfile;
  initialInviteCode?: string;
  initialToken?: string | null;
  initialAccount?: StudyAccountPublic | null;
  onAuthChange?: (token: string | null, account: StudyAccountPublic | null) => void;
  onRecordStudyMinutes: (minutes: number) => void;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

function loadLocalSoundPrefs(): UserSoundPreferences {
  try {
    const raw = localStorage.getItem(LOCAL_SOUND_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SOUND_PREFERENCES,
        ...parsed,
        activeTracks: Array.isArray(parsed.activeTracks) ? parsed.activeTracks : [],
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_SOUND_PREFERENCES };
}

export const FocusStudyRoomsView: React.FC<FocusStudyRoomsViewProps> = ({
  user,
  initialInviteCode = '',
  initialToken = null,
  initialAccount = null,
  onAuthChange,
  onRecordStudyMinutes,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<FocusSubTab>(initialInviteCode ? 'duo' : 'solo');

  // Auth state held strictly in React memory (never persisted to localStorage)
  const [authToken, setAuthToken] = useState<string | null>(initialToken);
  const [account, setAccount] = useState<StudyAccountPublic | null>(initialAccount);

  useEffect(() => {
    try {
      localStorage.removeItem('medsurg_study_auth_v1');
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (initialToken !== undefined && initialToken !== authToken) {
      setAuthToken(initialToken);
    }
    if (initialAccount !== undefined && initialAccount !== account) {
      setAccount(initialAccount);
    }
  }, [initialToken, initialAccount]);

  const [authName, setAuthName] = useState(
    user.loggedIn ? user.name : account?.name || ''
  );
  const [authEmail, setAuthEmail] = useState(
    user.email || account?.email || ''
  );
  const [authLevel, setAuthLevel] = useState(user.level || '4th Year MBBS');
  const [authPasscode, setAuthPasscode] = useState('');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  // Persistent dashboard summary + sound prefs
  const [summary, setSummary] = useState<FocusDashboardSummary | null>(null);
  const [soundPrefs, setSoundPrefs] = useState<UserSoundPreferences>(loadLocalSoundPrefs);
  const [playingIds, setPlayingIds] = useState<string[]>([]);

  // Solo Pomodoro timer state
  const [presetId, setPresetId] = useState<string>('25_5');
  const [customFocusMin, setCustomFocusMin] = useState(25);
  const [customBreakMin, setCustomBreakMin] = useState(5);
  const [soloPhase, setSoloPhase] = useState<'focus' | 'break'>('focus');
  const [soloStatus, setSoloStatus] = useState<'idle' | 'running' | 'paused'>('idle');
  const [soloRemainingSec, setSoloRemainingSec] = useState(25 * 60);
  const [soloElapsedSec, setSoloElapsedSec] = useState(0);
  const [soloSubject, setSoloSubject] = useState(user.level || '4th Year MBBS');
  const [soloGoalText, setSoloGoalText] = useState('');
  const [soloStartedAt, setSoloStartedAt] = useState<string | null>(null);
  const [fullScreenMode, setFullScreenMode] = useState(false);

  // Personal goals
  const [personalGoalInput, setPersonalGoalInput] = useState('');

  const fullScreenRef = useRef<HTMLDivElement | null>(null);
  const soloElapsedRef = useRef(0);
  soloElapsedRef.current = soloElapsedSec;

  const refreshDashboard = useCallback(async (tokenOverride?: string | null) => {
    const tk = tokenOverride ?? authToken;
    if (!tk) return;
    try {
      const res = await fetch('/api/study/dashboard', {
        headers: { Authorization: `Bearer ${tk}` },
      });
      if (res.status === 401) {
        setAuthToken(null);
        setAccount(null);
        onAuthChange?.(null, null);
        return;
      }
      if (!res.ok) return;
      const data: FocusDashboardSummary = await res.json();
      setSummary(data);
      if (data.soundPreferences && data.soundPreferences.updatedAt !== new Date(0).toISOString()) {
        setSoundPrefs(data.soundPreferences);
        focusAudioEngine.setMasterVolume(data.soundPreferences.masterVolume);
      }
    } catch {
      /* ignore */
    }
  }, [authToken]);

  useEffect(() => {
    if (authToken) {
      void refreshDashboard(authToken);
    }
  }, [authToken, refreshDashboard]);

  // Keep AudioEngine master volume & auto-stop callback synced
  useEffect(() => {
    focusAudioEngine.setMasterVolume(soundPrefs.masterVolume);
    focusAudioEngine.setOnAutoStop((soundId) => {
      setPlayingIds((prev) => prev.filter((id) => id !== soundId));
    });
    return () => {
      focusAudioEngine.setOnAutoStop(null);
    };
  }, [soundPrefs.masterVolume]);

  const persistSoundPreferences = useCallback(
    async (next: UserSoundPreferences) => {
      setSoundPrefs(next);
      try {
        localStorage.setItem(LOCAL_SOUND_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      if (authToken) {
        try {
          await fetch('/api/study/sound-prefs', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify(next),
          });
        } catch {
          /* ignore */
        }
      }
    },
    [authToken]
  );

  // Audio handlers
  const handleToggleTrack = (soundId: string) => {
    const def = FOCUS_SOUND_CATALOG.find((s) => s.id === soundId);
    const existing = soundPrefs.activeTracks.find((t) => t.soundId === soundId);
    const setting: SoundTrackSetting = existing || {
      soundId,
      volume: def?.defaultVolume ?? 0.5,
      loop: true,
    };

    if (playingIds.includes(soundId)) {
      focusAudioEngine.stopTrack(soundId);
      setPlayingIds((prev) => prev.filter((id) => id !== soundId));
    } else {
      const started = focusAudioEngine.startTrack(setting);
      if (started) {
        setPlayingIds((prev) => (prev.includes(soundId) ? prev : [...prev, soundId]));
      }
      const nextTracks = existing
        ? soundPrefs.activeTracks
        : [...soundPrefs.activeTracks, setting];
      void persistSoundPreferences({
        ...soundPrefs,
        activeTracks: nextTracks,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleChangeTrackVolume = (soundId: string, volume: number) => {
    const def = FOCUS_SOUND_CATALOG.find((s) => s.id === soundId);
    focusAudioEngine.setTrackVolume(soundId, volume);
    const exists = soundPrefs.activeTracks.some((t) => t.soundId === soundId);
    const nextTracks = exists
      ? soundPrefs.activeTracks.map((t) =>
          t.soundId === soundId ? { ...t, volume } : t
        )
      : [
          ...soundPrefs.activeTracks,
          { soundId, volume, loop: true },
        ];
    if (!exists && def && playingIds.includes(soundId)) {
      focusAudioEngine.setTrackVolume(soundId, volume);
    }
    void persistSoundPreferences({
      ...soundPrefs,
      activeTracks: nextTracks,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleTrackLoop = (soundId: string) => {
    const def = FOCUS_SOUND_CATALOG.find((s) => s.id === soundId);
    const existing = soundPrefs.activeTracks.find((t) => t.soundId === soundId);
    const nextSetting: SoundTrackSetting = existing
      ? { ...existing, loop: !existing.loop }
      : { soundId, volume: def?.defaultVolume ?? 0.5, loop: false };

    if (playingIds.includes(soundId)) {
      focusAudioEngine.startTrack(nextSetting);
    }
    const nextTracks = existing
      ? soundPrefs.activeTracks.map((t) => (t.soundId === soundId ? nextSetting : t))
      : [...soundPrefs.activeTracks, nextSetting];
    void persistSoundPreferences({
      ...soundPrefs,
      activeTracks: nextTracks,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleChangeMasterVolume = (masterVolume: number) => {
    focusAudioEngine.setMasterVolume(masterVolume);
    void persistSoundPreferences({
      ...soundPrefs,
      masterVolume,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleStopAllSounds = () => {
    focusAudioEngine.stopAll();
    setPlayingIds([]);
  };

  const handlePlayLastSelection = () => {
    if (soundPrefs.activeTracks.length === 0) return;
    const startedIds: string[] = [];
    for (const track of soundPrefs.activeTracks) {
      if (focusAudioEngine.startTrack(track)) {
        startedIds.push(track.soundId);
      }
    }
    setPlayingIds(startedIds);
  };

  const handleSaveFavoriteMix = (name: string) => {
    const tracksToSave =
      playingIds.length > 0
        ? playingIds.map((id) => {
            const existing = soundPrefs.activeTracks.find((t) => t.soundId === id);
            const def = FOCUS_SOUND_CATALOG.find((s) => s.id === id);
            return existing || { soundId: id, volume: def?.defaultVolume ?? 0.5, loop: true };
          })
        : soundPrefs.activeTracks;

    if (tracksToSave.length === 0) return;
    const fav: FavoriteSoundMix = {
      id: `mix_${Date.now()}`,
      name,
      tracks: tracksToSave,
      createdAt: new Date().toISOString(),
    };
    void persistSoundPreferences({
      ...soundPrefs,
      favorites: [fav, ...soundPrefs.favorites].slice(0, 15),
      updatedAt: new Date().toISOString(),
    });
    onNotify(`Saved favorite sound mix "${name}".`, 'success');
  };

  const handleApplyFavoriteMix = (mix: FavoriteSoundMix) => {
    focusAudioEngine.stopAll();
    const started: string[] = [];
    for (const t of mix.tracks) {
      if (focusAudioEngine.startTrack(t)) {
        started.push(t.soundId);
      }
    }
    setPlayingIds(started);
    void persistSoundPreferences({
      ...soundPrefs,
      activeTracks: mix.tracks,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteFavoriteMix = (mixId: string) => {
    void persistSoundPreferences({
      ...soundPrefs,
      favorites: soundPrefs.favorites.filter((f) => f.id !== mixId),
      updatedAt: new Date().toISOString(),
    });
  };

  // Solo Session logging
  const commitSoloSession = useCallback(
    async (elapsedSec: number, completedPomodoros: number, phase: 'focus' | 'break') => {
      if (elapsedSec <= 0 && completedPomodoros === 0) return;
      const mins = Math.max(1, Math.round(elapsedSec / 60));
      if (phase === 'focus' && elapsedSec >= 30) {
        onRecordStudyMinutes(mins);
      }
      if (!authToken) return;
      try {
        const res = await fetch('/api/study/sessions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            mode: 'solo',
            phase,
            plannedMinutes: phase === 'focus' ? customFocusMin : customBreakMin,
            focusedSeconds: elapsedSec,
            completedPomodoros,
            subjectTag: soloSubject,
            goalText: soloGoalText || undefined,
            startedAt: soloStartedAt || new Date().toISOString(),
            endedAt: new Date().toISOString(),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.summary) setSummary(data.summary);
        }
      } catch {
        /* ignore */
      }
    },
    [authToken, customFocusMin, customBreakMin, soloSubject, soloGoalText, soloStartedAt, onRecordStudyMinutes]
  );

  // Solo Timer 1-second tick
  useEffect(() => {
    if (soloStatus !== 'running') return;
    const id = window.setInterval(() => {
      setSoloElapsedSec((e) => e + 1);
      setSoloRemainingSec((rem) => {
        if (rem <= 1) {
          const finishedElapsed = soloElapsedRef.current + 1;
          const wasFocus = soloPhase === 'focus';
          void commitSoloSession(finishedElapsed, wasFocus ? 1 : 0, soloPhase);
          setSoloElapsedSec(0);
          setSoloStatus('idle');
          const nextPhase = wasFocus ? 'break' : 'focus';
          setSoloPhase(nextPhase);
          onNotify(
            wasFocus
              ? 'Focus session complete! Time for a short recovery break.'
              : 'Break complete! Ready for your next focus block.',
            'success'
          );
          return (nextPhase === 'focus' ? customFocusMin : customBreakMin) * 60;
        }
        return rem - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [soloStatus, soloPhase, customFocusMin, customBreakMin, commitSoloSession, onNotify]);

  const applyPreset = (id: string) => {
    setPresetId(id);
    const preset = POMODORO_PRESETS.find((p) => p.id === id);
    if (preset) {
      setCustomFocusMin(preset.focusMinutes);
      setCustomBreakMin(preset.breakMinutes);
      if (soloStatus === 'idle') {
        setSoloRemainingSec(
          (soloPhase === 'focus' ? preset.focusMinutes : preset.breakMinutes) * 60
        );
      }
    }
  };

  const applyCustomMinutes = () => {
    const clamped = clampTimerMinutes(customFocusMin, customBreakMin);
    setCustomFocusMin(clamped.focusMinutes);
    setCustomBreakMin(clamped.breakMinutes);
    setPresetId('custom');
    setSoloStatus('idle');
    setSoloElapsedSec(0);
    setSoloRemainingSec((soloPhase === 'focus' ? clamped.focusMinutes : clamped.breakMinutes) * 60);
  };

  const handleSoloStartResume = () => {
    if (!soloStartedAt) setSoloStartedAt(new Date().toISOString());
    setSoloStatus('running');
  };

  const handleSoloEndAndSave = async () => {
    if (soloElapsedSec > 0) {
      await commitSoloSession(soloElapsedSec, 0, soloPhase);
      onNotify(
        `Saved ${formatFocusedSeconds(soloElapsedSec)} focus session to your history.`,
        'success'
      );
    }
    setSoloStatus('idle');
    setSoloElapsedSec(0);
    setSoloStartedAt(null);
    setSoloRemainingSec((soloPhase === 'focus' ? customFocusMin : customBreakMin) * 60);
  };

  const toggleFullScreen = async () => {
    if (!fullScreenMode) {
      setFullScreenMode(true);
      try {
        await document.documentElement.requestFullscreen?.();
      } catch {
        /* fallback overlay works even without browser Fullscreen API permission */
      }
    } else {
      setFullScreenMode(false);
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen?.();
        }
      } catch {
        /* ignore */
      }
    }
  };

  // Authentication handler
  const handleAuthenticate = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    try {
      const res = await fetch('/api/study/auth', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: authName.trim(),
          email: authEmail.trim(),
          academicLevel: authLevel,
          passcode: authPasscode.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'Authentication failed.', 'error');
        return;
      }
      setAuthToken(data.token);
      setAccount(data.account);
      onAuthChange?.(data.token, data.account);
      setAuthModalOpen(false);
      setAuthPasscode('');
      onNotify(`Signed in to Study Rooms as ${data.account.name}`, 'success');
      void refreshDashboard(data.token);
    } catch {
      onNotify('Network error authenticating study account.', 'error');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOutStudy = () => {
    void fetch('/api/study/logout', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => undefined);
    setAuthToken(null);
    setAccount(null);
    setSummary(null);
    onAuthChange?.(null, null);
    onNotify('Signed out of Study Rooms.', 'info');
  };

  // Personal Goal handlers
  const handleAddPersonalGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personalGoalInput.trim()) return;
    if (!authToken) {
      setAuthModalOpen(true);
      return;
    }
    const text = personalGoalInput.trim();
    setPersonalGoalInput('');
    const res = await fetch('/api/study/goals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ text }),
    });
    const data = await res.json();
    if (res.ok && data.goals) {
      setSummary((prev) => (prev ? { ...prev, personalGoals: data.goals } : prev));
      void refreshDashboard();
    }
  };

  const handleTogglePersonalGoal = async (goalId: string) => {
    if (!authToken) return;
    const res = await fetch(`/api/study/goals/${goalId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = await res.json();
    if (res.ok && data.goals) {
      setSummary((prev) => (prev ? { ...prev, personalGoals: data.goals } : prev));
    }
  };

  const handleDeletePersonalGoal = async (goalId: string) => {
    if (!authToken) return;
    const res = await fetch(`/api/study/goals/${goalId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = await res.json();
    if (res.ok && data.goals) {
      setSummary((prev) => (prev ? { ...prev, personalGoals: data.goals } : prev));
    }
  };

  const activeSoundLabel = useMemo(() => {
    if (playingIds.length === 0) return 'Silent';
    return playingIds
      .map((id) => FOCUS_SOUND_CATALOG.find((s) => s.id === id)?.name || id)
      .join(' + ');
  }, [playingIds]);

  const personalGoals: StudyGoalItem[] = summary?.personalGoals || [];
  const maxWeeklyMin = Math.max(30, ...(summary?.weeklyBreakdown || []).map((d) => d.minutes));

  return (
    <div className="space-y-6">
      {/* Full-Screen Distraction-Free Overlay */}
      {fullScreenMode && (
        <div
          ref={fullScreenRef}
          data-testid="distraction-free-overlay"
          className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col items-center justify-between p-6 sm:p-10"
        >
          <div className="w-full max-w-4xl flex items-center justify-between">
            <div className="text-xs font-semibold text-teal-400">
              MedSurg Pro · Distraction-Free Focus Mode
            </div>
            <button
              type="button"
              onClick={toggleFullScreen}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-xs font-semibold"
            >
              <Minimize2 className="w-4 h-4" />
              <span>Exit Full Screen</span>
            </button>
          </div>

          <div className="text-center space-y-6 max-w-2xl">
            <div className="text-sm font-semibold text-teal-300">
              {soloPhase === 'focus' ? 'Deep Focus Session' : 'Recovery Break'} · {soloSubject}
            </div>
            <div className="text-7xl sm:text-8xl font-mono font-bold tabular-nums tracking-tight">
              {formatCountdown(soloRemainingSec)}
            </div>
            {soloGoalText && (
              <p className="text-base text-slate-300">{soloGoalText}</p>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {soloStatus !== 'running' ? (
                <button
                  type="button"
                  onClick={handleSoloStartResume}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold text-sm"
                >
                  <Play className="w-4 h-4" />
                  <span>{soloStatus === 'paused' ? 'Resume' : 'Start Focus'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSoloStatus('paused')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold text-sm"
                >
                  <Pause className="w-4 h-4" />
                  <span>Pause</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSoloEndAndSave}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm"
              >
                <Square className="w-4 h-4" />
                <span>End &amp; Save</span>
              </button>
            </div>
          </div>

          <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-teal-400" />
              <span>Audio: {activeSoundLabel}</span>
            </div>
            <div className="flex items-center gap-2">
              {playingIds.length > 0 ? (
                <button
                  type="button"
                  onClick={handleStopAllSounds}
                  className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                >
                  Stop Sounds
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    soundPrefs.activeTracks.length > 0
                      ? handlePlayLastSelection()
                      : handleToggleTrack('rainfall')
                  }
                  className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                >
                  {soundPrefs.activeTracks.length > 0 ? 'Play Saved Sound Mix' : 'Play Rainfall'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Top Focus Dashboard Banner */}
      <section className="rounded-xl bg-slate-900 text-white p-5 sm:p-6 border border-slate-800 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-teal-300">
              Focus Mode &amp; Virtual Medical Study Rooms
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              MedSurg Pro Study Workspace
            </h1>
            <p className="text-xs text-slate-300">
              Study independently with distraction-free timers, pair with a partner, join 3–50 member medical classrooms, and mix ambient focus audio.
            </p>
          </div>

          {/* Study Room Auth Status */}
          <div className="flex flex-wrap items-center gap-2.5">
            {account ? (
              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 px-3.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs max-w-full">
                <UserCheck className="w-4 h-4 text-teal-400 shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{account.name}</div>
                  <div className="text-slate-400 truncate">
                    {account.email} · {account.academicLevel}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-white font-semibold whitespace-nowrap shrink-0"
                  >
                    Switch
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOutStudy}
                    className="px-2.5 py-1 rounded text-slate-300 hover:text-white hover:bg-slate-700/60 font-medium whitespace-nowrap shrink-0"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Users className="w-4 h-4" />
                <span>Sign In for Sync &amp; Study Rooms</span>
              </button>
            )}
          </div>
        </div>

        {/* Focus Dashboard Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-800">
          <div className="rounded-lg bg-slate-800/80 p-3">
            <div className="text-xs text-slate-400">Focus Timer</div>
            <div className="text-lg font-mono font-bold tabular-nums text-white mt-0.5">
              {formatCountdown(soloRemainingSec)}
            </div>
          </div>
          <div className="rounded-lg bg-slate-800/80 p-3">
            <div className="text-xs text-slate-400">Background Sound</div>
            <div className="text-xs font-semibold text-teal-300 truncate mt-1">
              {activeSoundLabel}
            </div>
          </div>
          <div className="rounded-lg bg-slate-800/80 p-3">
            <div className="text-xs text-slate-400">Focused Today</div>
            <div className="text-lg font-mono font-bold tabular-nums text-white mt-0.5">
              {formatFocusedSeconds(summary?.todaySeconds ?? 0)}
            </div>
          </div>
          <div className="rounded-lg bg-slate-800/80 p-3">
            <div className="text-xs text-slate-400">Weekly Total</div>
            <div className="text-lg font-mono font-bold tabular-nums text-white mt-0.5">
              {formatMinutesLabel(summary?.weeklyMinutes ?? 0)}
            </div>
          </div>
          <div className="rounded-lg bg-slate-800/80 p-3">
            <div className="text-xs text-slate-400">Pomodoros</div>
            <div className="text-lg font-mono font-bold tabular-nums text-white mt-0.5">
              {summary?.completedPomodoros ?? 0}
            </div>
          </div>
          <div className="rounded-lg bg-slate-800/80 p-3">
            <div className="text-xs text-slate-400">Study Streak</div>
            <div className="text-lg font-mono font-bold tabular-nums text-teal-300 mt-0.5">
              {summary?.streakDays ?? 0}d
            </div>
          </div>
        </div>
      </section>

      {/* Sign-In Prompt / Modal for Auth & Room Access Control */}
      {(authModalOpen || (!account && (subTab === 'duo' || subTab === 'group'))) && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-teal-500/40 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Authenticate Your MedSurg Pro Study Account
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Required for multi-device room synchronization, persistent study statistics, and room access control.
              </p>
            </div>
            {authModalOpen && (
              <button
                type="button"
                aria-label="Close Sign In Panel"
                onClick={() => setAuthModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <form onSubmit={handleAuthenticate} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end text-xs">
            <div>
              <label className="block font-semibold mb-1" htmlFor="study-auth-name">
                Full Name
              </label>
              <input
                id="study-auth-name"
                type="text"
                required
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                placeholder="e.g., Dr. Sara Khan"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1" htmlFor="study-auth-email">
                Email Address
              </label>
              <input
                id="study-auth-email"
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="student@medsurg.edu"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1" htmlFor="study-auth-level">
                Academic Level
              </label>
              <select
                id="study-auth-level"
                value={authLevel}
                onChange={(e) => setAuthLevel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {ACADEMIC_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1" htmlFor="study-auth-pass">
                Account Passcode (4+ chars)
              </label>
              <input
                id="study-auth-pass"
                type="password"
                value={authPasscode}
                onChange={(e) => setAuthPasscode(e.target.value)}
                placeholder="Optional security PIN"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={authBusy}
              className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold whitespace-nowrap"
            >
              {authBusy ? 'Signing In...' : 'Authenticate & Continue'}
            </button>
          </form>
        </div>
      )}

      {/* 5 Primary Focus & Study Room Tabs */}
      <div
        role="tablist"
        aria-label="Focus and Study Rooms sections"
        className="flex flex-wrap gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-xl w-fit"
      >
        {[
          { id: 'solo' as const, label: 'Solo Study' },
          { id: 'duo' as const, label: 'Study with Friend' },
          { id: 'group' as const, label: 'Group Study' },
          { id: 'sounds' as const, label: 'Focus Sounds' },
          { id: 'stats' as const, label: 'Study Statistics' },
        ].map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-slate-900 text-white dark:bg-teal-600 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Solo Study */}
      {subTab === 'solo' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Personal Solo Study Timer
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Focused time is automatically tracked and saved to your study statistics.
                </p>
              </div>
              <button
                type="button"
                onClick={toggleFullScreen}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Full-Screen Focus</span>
              </button>
            </div>

            {/* Presets */}
            <div className="flex flex-wrap gap-2">
              {POMODORO_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                    presetId === p.id
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Main Countdown Display */}
            <div className="py-7 rounded-xl bg-slate-950 text-white text-center space-y-2">
              <div className="text-xs font-semibold text-teal-300">
                {soloPhase === 'focus' ? 'Focus Block' : 'Break Block'} · {soloSubject}
              </div>
              <div
                data-testid="solo-timer-readout"
                className="text-6xl font-mono font-bold tabular-nums tracking-tight"
              >
                {formatCountdown(soloRemainingSec)}
              </div>
              <div className="text-xs text-slate-400 tabular-nums">
                Elapsed this block: {formatCountdown(soloElapsedSec)}
              </div>
            </div>

            {/* Primary Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              {soloStatus !== 'running' ? (
                <button
                  type="button"
                  onClick={handleSoloStartResume}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4" />
                  <span>{soloStatus === 'paused' ? 'Resume Session' : 'Start Session'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSoloStatus('paused')}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Pause className="w-4 h-4" />
                  <span>Pause</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSoloEndAndSave}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5" />
                <span>End &amp; Save Session</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = soloPhase === 'focus' ? 'break' : 'focus';
                  setSoloStatus('idle');
                  setSoloElapsedSec(0);
                  setSoloPhase(next);
                  setSoloRemainingSec((next === 'focus' ? customFocusMin : customBreakMin) * 60);
                }}
                className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Switch to {soloPhase === 'focus' ? 'Break' : 'Focus'}
              </button>

              <button
                type="button"
                aria-label="Reset solo timer"
                onClick={() => {
                  setSoloStatus('idle');
                  setSoloElapsedSec(0);
                  setSoloRemainingSec(
                    (soloPhase === 'focus' ? customFocusMin : customBreakMin) * 60
                  );
                }}
                className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            {/* Custom Settings & Topic */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-4 gap-3 items-end text-xs">
              <div>
                <label className="block font-semibold mb-1" htmlFor="solo-custom-focus">
                  Focus (min)
                </label>
                <input
                  id="solo-custom-focus"
                  type="number"
                  min={1}
                  max={180}
                  value={customFocusMin}
                  onChange={(e) => setCustomFocusMin(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1" htmlFor="solo-custom-break">
                  Break (min)
                </label>
                <input
                  id="solo-custom-break"
                  type="number"
                  min={1}
                  max={60}
                  value={customBreakMin}
                  onChange={(e) => setCustomBreakMin(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1" htmlFor="solo-subject-tag">
                  Subject / Level
                </label>
                <input
                  id="solo-subject-tag"
                  type="text"
                  value={soloSubject}
                  onChange={(e) => setSoloSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="button"
                onClick={applyCustomMinutes}
                className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-semibold whitespace-nowrap"
              >
                Apply Custom Timer
              </button>
            </div>

            <div className="text-xs">
              <label className="block font-semibold mb-1" htmlFor="solo-session-goal">
                Current Session Goal (Optional)
              </label>
              <input
                id="solo-session-goal"
                type="text"
                value={soloGoalText}
                onChange={(e) => setSoloGoalText(e.target.value)}
                placeholder="e.g., Revise Brachial Plexus & solve 30 Anatomy MCQs"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          {/* Right Column: Personal Goals & Recent History */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Personal Study Goals
              </h3>
              <form onSubmit={handleAddPersonalGoal} className="flex gap-2">
                <input
                  type="text"
                  value={personalGoalInput}
                  onChange={(e) => setPersonalGoalInput(e.target.value)}
                  placeholder="Add personal study goal..."
                  aria-label="Personal study goal"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>

              {personalGoals.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {account
                    ? 'Add goals above to track your daily study checklist.'
                    : 'Sign in above to persist your personal study goals.'}
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {personalGoals.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs"
                    >
                      <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={g.completed}
                          onChange={() => handleTogglePersonalGoal(g.id)}
                          className="accent-teal-600"
                        />
                        <span
                          className={`truncate ${
                            g.completed
                              ? 'line-through text-slate-400'
                              : 'text-slate-800 dark:text-slate-100 font-medium'
                          }`}
                        >
                          {g.text}
                        </span>
                      </label>
                      <button
                        type="button"
                        aria-label={`Delete personal goal ${g.text}`}
                        onClick={() => handleDeletePersonalGoal(g.id)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Recent Study Sessions
              </h3>
              {!summary || summary.recentSessions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Completed or saved study sessions will appear here.
                </p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {summary.recentSessions.slice(0, 8).map((s) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white truncate">
                          {s.subjectTag} ({s.mode.toUpperCase()})
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {new Date(s.endedAt).toLocaleString()}
                        </div>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-teal-700 dark:text-teal-400 shrink-0">
                        {formatFocusedSeconds(s.focusedSeconds)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Study with Friend */}
      {subTab === 'duo' && (
        <StudyRoomsPanel
          mode="duo"
          token={authToken}
          account={account}
          initialInviteCode={initialInviteCode}
          onNotify={onNotify}
          onRequireAuth={() => setAuthModalOpen(true)}
          onSummaryDirty={() => void refreshDashboard()}
        />
      )}

      {/* Tab 3: Group Study */}
      {subTab === 'group' && (
        <StudyRoomsPanel
          mode="group"
          token={authToken}
          account={account}
          onNotify={onNotify}
          onRequireAuth={() => setAuthModalOpen(true)}
          onSummaryDirty={() => void refreshDashboard()}
        />
      )}

      {/* Tab 4: Focus Sounds */}
      {subTab === 'sounds' && (
        <FocusSoundsPanel
          preferences={soundPrefs}
          playingIds={playingIds}
          onToggleTrack={handleToggleTrack}
          onChangeTrackVolume={handleChangeTrackVolume}
          onToggleTrackLoop={handleToggleTrackLoop}
          onChangeMasterVolume={handleChangeMasterVolume}
          onStopAll={handleStopAllSounds}
          onSaveFavoriteMix={handleSaveFavoriteMix}
          onApplyFavoriteMix={handleApplyFavoriteMix}
          onDeleteFavoriteMix={handleDeleteFavoriteMix}
          onPlayLastSelection={handlePlayLastSelection}
        />
      )}

      {/* Tab 5: Study Statistics */}
      {subTab === 'stats' && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Focused Time Today</span>
                <Clock className="w-4 h-4 text-teal-600" />
              </div>
              <div className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white mt-2">
                {formatFocusedSeconds(summary?.todaySeconds ?? 0)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Weekly Focus Total</span>
                <BarChart3 className="w-4 h-4 text-teal-600" />
              </div>
              <div className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white mt-2">
                {formatMinutesLabel(summary?.weeklyMinutes ?? 0)}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Completed Pomodoros</span>
                <CheckCircle2 className="w-4 h-4 text-teal-600" />
              </div>
              <div className="text-2xl font-mono font-bold tabular-nums text-slate-900 dark:text-white mt-2">
                {summary?.completedPomodoros ?? 0}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Current Study Streak</span>
                <Flame className="w-4 h-4 text-teal-600" />
              </div>
              <div className="text-2xl font-mono font-bold tabular-nums text-teal-700 dark:text-teal-400 mt-2">
                {summary?.streakDays ?? 0} days
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-5">
            {/* Weekly Focus Bar Chart */}
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                7-Day Focus Distribution
              </h3>
              <div className="grid grid-cols-7 gap-3 items-end h-48 pt-4">
                {(summary?.weeklyBreakdown || []).map((day) => {
                  const pct = Math.round((day.minutes / maxWeeklyMin) * 100);
                  return (
                    <div key={day.date} className="flex flex-col items-center gap-2 h-full justify-end">
                      <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {day.minutes}m
                      </span>
                      <div className="w-full max-w-10 flex-1 flex items-end bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden">
                        <div
                          className="w-full bg-teal-600 rounded-md transition-all duration-300"
                          style={{ height: `${day.minutes > 0 ? Math.max(8, pct) : 0}%` }}
                        />
                      </div>
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Group Study Activity */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Group &amp; Partner Study Activity
              </h3>
              {!summary || summary.groupActivity.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Rooms you create or join appear here with live member counts and completed cycles.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {summary.groupActivity.map((g) => (
                    <div
                      key={g.roomId}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {g.roomName} ({g.roomCode})
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {g.category} · {g.onlineCount} online / {g.memberCount} members
                        </div>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-teal-700 dark:text-teal-400">
                        {g.completedCycles} cycles
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Complete Session History Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">
              Study Session History
            </h3>
            {!summary || summary.recentSessions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No study sessions recorded yet. Start a Solo, Friend, or Group timer to log your first session.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 pr-4 font-semibold">Date</th>
                      <th className="py-2 pr-4 font-semibold">Mode</th>
                      <th className="py-2 pr-4 font-semibold">Subject / Room</th>
                      <th className="py-2 pr-4 font-semibold text-right">Duration</th>
                      <th className="py-2 font-semibold text-right">Pomodoros</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {summary.recentSessions.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {new Date(s.endedAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 capitalize font-semibold">{s.mode}</td>
                        <td className="py-2.5 pr-4">
                          {s.roomName ? `${s.roomName} · ` : ''}
                          {s.subjectTag}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                          {formatFocusedSeconds(s.focusedSeconds)}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums">
                          {s.completedPomodoros}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
