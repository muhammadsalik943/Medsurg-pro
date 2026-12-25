import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  LogOut,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  Trash2,
  UserMinus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  StudyAccountPublic,
  StudyRoomCategory,
  StudyRoomKind,
  StudyRoomRecord,
} from '../types/medical';
import {
  canControlRoomTimer,
  clampGroupCapacity,
  computeRemainingSeconds,
  formatCountdown,
  formatFocusedSeconds,
  isRoomOwnerOrModerator,
  POMODORO_PRESETS,
  STUDY_ROOM_CATEGORIES,
} from '../utils/focusEngine';

interface StudyRoomsPanelProps {
  mode: StudyRoomKind;
  token: string | null;
  account: StudyAccountPublic | null;
  initialInviteCode?: string;
  onNotify: (msg: string, type?: 'info' | 'success' | 'error') => void;
  onRequireAuth: () => void;
  onSummaryDirty: () => void;
}

type WsConnState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export const StudyRoomsPanel: React.FC<StudyRoomsPanelProps> = ({
  mode,
  token,
  account,
  initialInviteCode = '',
  onNotify,
  onRequireAuth,
  onSummaryDirty,
}) => {
  const [publicRooms, setPublicRooms] = useState<StudyRoomRecord[]>([]);
  const [myRooms, setMyRooms] = useState<StudyRoomRecord[]>([]);
  const [activeRoom, setActiveRoom] = useState<StudyRoomRecord | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [tickNow, setTickNow] = useState(() => Date.now());
  const [connState, setConnState] = useState<WsConnState>('disconnected');

  // Directory filters & forms
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [joinCode, setJoinCode] = useState(initialInviteCode);
  const [joinPasscode, setJoinPasscode] = useState('');
  const [createName, setCreateName] = useState('');
  const [createCategory, setCreateCategory] = useState<StudyRoomCategory>(
    (account?.academicLevel as StudyRoomCategory) &&
      STUDY_ROOM_CATEGORIES.includes(account?.academicLevel as StudyRoomCategory)
      ? (account?.academicLevel as StudyRoomCategory)
      : '4th Year MBBS'
  );
  const [createVisibility, setCreateVisibility] = useState<'public' | 'private'>(
    mode === 'duo' ? 'private' : 'public'
  );
  const [createCapacity, setCreateCapacity] = useState(mode === 'duo' ? 2 : 25);
  const [createPasscode, setCreatePasscode] = useState('');
  const [createFocusMin, setCreateFocusMin] = useState(25);
  const [createBreakMin, setCreateBreakMin] = useState(5);
  const [createInitialGoal, setCreateInitialGoal] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Active room controls
  const [goalInput, setGoalInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [copiedLabel, setCopiedLabel] = useState('');
  const [configFocusMin, setConfigFocusMin] = useState(25);
  const [configBreakMin, setConfigBreakMin] = useState(5);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const activeRoomIdRef = useRef<string | null>(null);
  const pendingQueueRef = useRef<Array<Record<string, unknown>>>([]);
  const cycleReportedVersionRef = useRef<number>(-1);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;
  const fetchDirectoriesRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    if (initialInviteCode) setJoinCode(initialInviteCode);
  }, [initialInviteCode]);

  useEffect(() => {
    activeRoomIdRef.current = activeRoom?.id || null;
    if (activeRoom) {
      setConfigFocusMin(activeRoom.timer.focusMinutes);
      setConfigBreakMin(activeRoom.timer.breakMinutes);
    }
  }, [activeRoom?.id, activeRoom?.timer.focusMinutes, activeRoom?.timer.breakMinutes]);

  const authHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  const fetchDirectories = useCallback(async () => {
    try {
      const qs =
        mode === 'group' && categoryFilter !== 'All'
          ? `?category=${encodeURIComponent(categoryFilter)}`
          : '';
      const res = await fetch(`/api/study/rooms${qs}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) return;
      const data = await res.json();
      setPublicRooms(Array.isArray(data.publicRooms) ? data.publicRooms : []);
      const mine: StudyRoomRecord[] =
        mode === 'duo'
          ? Array.isArray(data.myDuoRooms)
            ? data.myDuoRooms
            : []
          : Array.isArray(data.myGroupRooms)
          ? data.myGroupRooms
          : [];
      setMyRooms(mine);
      if (typeof data.serverNowMs === 'number') {
        setServerOffsetMs(data.serverNowMs - Date.now());
      }
    } catch {
      /* ignore network hiccup */
    }
  }, [mode, categoryFilter, token]);

  fetchDirectoriesRef.current = fetchDirectories;

  useEffect(() => {
    void fetchDirectories();
  }, [fetchDirectories]);

  // 1-second local countdown ticker
  useEffect(() => {
    const id = window.setInterval(() => setTickNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Live WebSocket connection with automatic exponential backoff reconnect
  const accountId = account?.id || null;
  useEffect(() => {
    if (!token || !accountId) {
      setConnState('disconnected');
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let cancelled = false;

    const connectWs = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const roomPart = activeRoomIdRef.current
        ? `&roomId=${encodeURIComponent(activeRoomIdRef.current)}`
        : '';
      const url = `${proto}//${window.location.host}/ws/study-rooms?token=${encodeURIComponent(
        token
      )}${roomPart}`;

      setConnState(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');
      const socket = new WebSocket(url);
      wsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) {
          socket.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setConnState('connected');
        if (activeRoomIdRef.current) {
          socket.send(JSON.stringify({ type: 'room:subscribe', roomId: activeRoomIdRef.current }));
        }
        // Flush queued offline actions
        while (pendingQueueRef.current.length > 0 && socket.readyState === WebSocket.OPEN) {
          const next = pendingQueueRef.current.shift();
          if (next) socket.send(JSON.stringify(next));
        }
      };

      socket.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data || '{}'));
          if (typeof msg.serverNowMs === 'number') {
            setServerOffsetMs(msg.serverNowMs - Date.now());
          }
          if (msg.type === 'room:state' && msg.room) {
            const incoming: StudyRoomRecord = msg.room;
            if (activeRoomIdRef.current === incoming.id) {
              setActiveRoom(incoming);
            }
            setMyRooms((prev) =>
              prev.some((r) => r.id === incoming.id)
                ? prev.map((r) => (r.id === incoming.id ? incoming : r))
                : prev
            );
          } else if (msg.type === 'rooms:directory_updated') {
            void fetchDirectoriesRef.current();
          } else if (msg.type === 'room:removed' && msg.roomId === activeRoomIdRef.current) {
            activeRoomIdRef.current = null;
            setActiveRoom(null);
            onNotifyRef.current('You were removed from the study room by a moderator.', 'info');
            void fetchDirectoriesRef.current();
          } else if (msg.type === 'room:error' && msg.error) {
            onNotifyRef.current(msg.error, 'error');
          }
        } catch {
          /* ignore invalid message */
        }
      };

      socket.onclose = () => {
        if (cancelled) return;
        setConnState('reconnecting');
        const delayMs = Math.min(10000, 1000 * Math.pow(2, reconnectAttemptRef.current));
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connectWs, delayMs);
      };
    };

    connectWs();

    const handleOnline = () => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        reconnectAttemptRef.current = 0;
        if (reconnectTimerRef.current !== null) {
          window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        connectWs();
      }
    };
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [token, accountId]);

  // Subscribe/unsubscribe when activeRoom changes
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (activeRoom) {
      ws.send(JSON.stringify({ type: 'room:subscribe', roomId: activeRoom.id }));
    } else {
      ws.send(JSON.stringify({ type: 'room:unsubscribe' }));
    }
  }, [activeRoom?.id]);

  // Focus progress heartbeat (every 15 seconds while synchronized timer is running in focus phase)
  useEffect(() => {
    if (!activeRoom || !token) return;
    if (activeRoom.timer.status !== 'running') return;
    const id = window.setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'progress:tick', deltaSeconds: 15 }));
      } else {
        void fetch(`/api/study/rooms/${activeRoom.id}/progress`, {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ deltaSeconds: 15 }),
        });
      }
      onSummaryDirty();
    }, 15000);
    return () => window.clearInterval(id);
  }, [activeRoom?.id, activeRoom?.timer.status, token, authHeaders, onSummaryDirty]);

  const sendWsOrQueue = useCallback(
    async (
      wsPayload: Record<string, unknown>,
      restFallback?: { url: string; method?: string; body?: unknown }
    ) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(wsPayload));
        return;
      }
      if (restFallback && navigator.onLine) {
        try {
          const res = await fetch(restFallback.url, {
            method: restFallback.method || 'POST',
            headers: authHeaders(),
            body: restFallback.body ? JSON.stringify(restFallback.body) : undefined,
          });
          if (res.ok) {
            const data = await res.json();
            if (data.room) setActiveRoom(data.room);
            if (typeof data.serverNowMs === 'number') {
              setServerOffsetMs(data.serverNowMs - Date.now());
            }
            return;
          }
        } catch {
          /* fall through to queue */
        }
      }
      pendingQueueRef.current.push(wsPayload);
      onNotify('Connection interrupted — action queued and will sync on reconnect.', 'info');
    },
    [authHeaders, onNotify]
  );

  const alignedNowMs = tickNow + serverOffsetMs;
  const remainingSeconds = useMemo(
    () => (activeRoom ? computeRemainingSeconds(activeRoom.timer, alignedNowMs) : 0),
    [activeRoom, alignedNowMs]
  );

  // Auto-report cycle completion once when countdown reaches 0
  useEffect(() => {
    if (!activeRoom || !account) return;
    if (activeRoom.timer.status !== 'running') return;
    if (remainingSeconds > 0) return;
    if (cycleReportedVersionRef.current === activeRoom.timer.cycleVersion) return;
    if (!canControlRoomTimer(activeRoom, account.id)) return;

    cycleReportedVersionRef.current = activeRoom.timer.cycleVersion;
    void sendWsOrQueue(
      {
        type: 'timer:action',
        action: 'complete_cycle',
        payload: { expectedCycleVersion: activeRoom.timer.cycleVersion },
      },
      {
        url: `/api/study/rooms/${activeRoom.id}/timer`,
        body: {
          action: 'complete_cycle',
          expectedCycleVersion: activeRoom.timer.cycleVersion,
        },
      }
    );
    onSummaryDirty();
  }, [activeRoom, account, remainingSeconds, sendWsOrQueue, onSummaryDirty]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeRoom?.messages.length]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/study/rooms', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          kind: mode,
          name: createName.trim(),
          category: createCategory,
          visibility: mode === 'duo' ? 'private' : createVisibility,
          passcode: createPasscode.trim(),
          maxParticipants: mode === 'duo' ? 2 : clampGroupCapacity('group', createCapacity),
          focusMinutes: createFocusMin,
          breakMinutes: createBreakMin,
          initialGoal: createInitialGoal.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'Could not create room.', 'error');
        return;
      }
      if (typeof data.serverNowMs === 'number') {
        setServerOffsetMs(data.serverNowMs - Date.now());
      }
      setActiveRoom(data.room);
      setCreateName('');
      setCreatePasscode('');
      setCreateInitialGoal('');
      onNotify(`Created room ${data.room.code}`, 'success');
      void fetchDirectories();
      onSummaryDirty();
    } catch {
      onNotify('Network error creating room.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinRoom = async (opts: { code?: string; roomId?: string; passcode?: string }) => {
    if (!token) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/study/rooms/join', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(opts),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'Could not join room.', 'error');
        return;
      }
      if (typeof data.serverNowMs === 'number') {
        setServerOffsetMs(data.serverNowMs - Date.now());
      }
      setActiveRoom(data.room);
      setJoinCode('');
      setJoinPasscode('');
      onNotify(`Joined "${data.room.name}"`, 'success');
      void fetchDirectories();
      onSummaryDirty();
    } catch {
      onNotify('Network error joining room.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom || !token) return;
    const leavingId = activeRoom.id;
    activeRoomIdRef.current = null;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'room:unsubscribe' }));
    }
    setActiveRoom(null);
    try {
      await fetch(`/api/study/rooms/${leavingId}/leave`, {
        method: 'POST',
        headers: authHeaders(),
      });
      onNotify('Left the study room.', 'info');
      void fetchDirectories();
      onSummaryDirty();
    } catch {
      onNotify('Failed to leave room cleanly.', 'error');
    }
  };

  const handleTimerAction = (
    action: 'start' | 'pause' | 'resume' | 'reset' | 'switch_phase' | 'configure',
    extra: Record<string, unknown> = {}
  ) => {
    if (!activeRoom) return;
    void sendWsOrQueue(
      { type: 'timer:action', action, payload: extra },
      { url: `/api/study/rooms/${activeRoom.id}/timer`, body: { action, ...extra } }
    );
  };

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !goalInput.trim()) return;
    const text = goalInput.trim();
    setGoalInput('');
    void sendWsOrQueue(
      { type: 'goal:add', text },
      { url: `/api/study/rooms/${activeRoom.id}/goals`, body: { text } }
    );
  };

  const handleToggleGoal = (goalId: string) => {
    if (!activeRoom) return;
    void sendWsOrQueue(
      { type: 'goal:toggle', goalId },
      {
        url: `/api/study/rooms/${activeRoom.id}/goals/${goalId}`,
        method: 'PATCH',
      }
    );
  };

  const handleDeleteGoal = async (goalId: string) => {
    if (!activeRoom) return;
    const res = await fetch(`/api/study/rooms/${activeRoom.id}/goals/${goalId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (res.ok && data.room) setActiveRoom(data.room);
    else if (data.error) onNotify(data.error, 'error');
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');
    void sendWsOrQueue(
      { type: 'chat:send', text },
      { url: `/api/study/rooms/${activeRoom.id}/chat`, body: { text } }
    );
  };

  const handleModerate = async (
    targetUserId: string,
    action: 'promote' | 'demote' | 'remove'
  ) => {
    if (!activeRoom) return;
    const res = await fetch(`/api/study/rooms/${activeRoom.id}/members/${targetUserId}/moderate`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (res.ok && data.room) {
      setActiveRoom(data.room);
    } else if (data.error) {
      onNotify(data.error, 'error');
    }
  };

  const handleToggleVisibility = async () => {
    if (!activeRoom) return;
    const nextVis = activeRoom.visibility === 'public' ? 'private' : 'public';
    const res = await fetch(`/api/study/rooms/${activeRoom.id}/settings`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ visibility: nextVis }),
    });
    const data = await res.json();
    if (res.ok && data.room) {
      setActiveRoom(data.room);
      void fetchDirectories();
    } else if (data.error) {
      onNotify(data.error, 'error');
    }
  };

  const copyText = (value: string, label: string) => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(value);
    }
    setCopiedLabel(label);
    onNotify(`${label} copied to clipboard.`, 'success');
    window.setTimeout(() => setCopiedLabel(''), 2000);
  };

  // Active Room Workspace
  if (activeRoom && account) {
    const activeMembers = activeRoom.members.filter((m) => m.active);
    const onlineMembers = activeMembers.filter((m) => m.online);
    const myMember = activeMembers.find((m) => m.userId === account.id);
    const canControlTimer = canControlRoomTimer(activeRoom, account.id);
    const canModerate = isRoomOwnerOrModerator(activeRoom, account.id);
    const isOwner = activeRoom.ownerId === account.id;
    const maxFocusSec = Math.max(
      60,
      ...activeMembers.map((m) => m.focusedSecondsToday)
    );
    const inviteUrl = `${window.location.origin}/?tab=focus&room=${encodeURIComponent(
      activeRoom.code
    )}`;

    return (
      <div className="space-y-5">
        {/* Room Header */}
        <div className="bg-slate-900 text-white rounded-xl border border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-teal-300 font-medium">
              <span>{activeRoom.kind === 'duo' ? '2-Student Private Room' : 'Group Classroom'}</span>
              <span aria-hidden="true">·</span>
              <span>{activeRoom.category}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{activeRoom.visibility}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                {connState === 'connected' ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Live Synced</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-amber-300">Reconnecting...</span>
                  </>
                )}
              </span>
            </div>
            <h2 className="text-xl font-bold">{activeRoom.name}</h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <span>
                Room Code:{' '}
                <strong className="font-mono text-white tracking-wider">{activeRoom.code}</strong>
              </span>
              <span>
                Online: <strong className="tabular-nums text-white">{onlineMembers.length}</strong> /{' '}
                <span className="tabular-nums">{activeMembers.length}</span> joined (max{' '}
                {activeRoom.maxParticipants})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText(activeRoom.code, 'Room code')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {copiedLabel === 'Room code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>Copy Code</span>
            </button>
            <button
              type="button"
              onClick={() => copyText(inviteUrl, 'Invite link')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {copiedLabel === 'Invite link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>Copy Invite Link</span>
            </button>
            {activeRoom.kind === 'group' && canModerate && (
              <button
                type="button"
                onClick={handleToggleVisibility}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Switch to {activeRoom.visibility === 'public' ? 'Private' : 'Public'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveRoom(null)}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Back to Rooms
            </button>
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave Room</span>
            </button>
          </div>
        </div>

        {/* Synchronized Timer & Participants */}
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Synchronized Pomodoro Timer */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {activeRoom.timer.phase === 'focus' ? 'Shared Focus Session' : 'Shared Break'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Cycles completed: <strong className="tabular-nums">{activeRoom.timer.completedCycles}</strong>
                  {' · '}Updated by {activeRoom.timer.updatedBy}
                </div>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 capitalize">
                {activeRoom.timer.status}
              </span>
            </div>

            <div
              data-testid="room-timer-countdown"
              className="py-5 rounded-xl bg-slate-950 text-white text-center space-y-1"
            >
              <div className="text-5xl font-mono font-bold tabular-nums tracking-tight">
                {formatCountdown(remainingSeconds)}
              </div>
              <div className="text-xs text-slate-400">
                {activeRoom.timer.focusMinutes}m Focus / {activeRoom.timer.breakMinutes}m Break
              </div>
            </div>

            {canControlTimer ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {activeRoom.timer.status !== 'running' ? (
                    <button
                      type="button"
                      onClick={() =>
                        handleTimerAction(
                          activeRoom.timer.status === 'paused' ? 'resume' : 'start'
                        )
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{activeRoom.timer.status === 'paused' ? 'Resume Sync' : 'Start Sync'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleTimerAction('pause')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause Sync</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleTimerAction('switch_phase')}
                    className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold whitespace-nowrap"
                  >
                    Switch to {activeRoom.timer.phase === 'focus' ? 'Break' : 'Focus'}
                  </button>
                  <button
                    type="button"
                    aria-label="Reset room timer"
                    onClick={() => handleTimerAction('reset')}
                    className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>

                {/* Room Timer Preset Config */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-2 text-xs">
                  <div>
                    <label className="block text-slate-500 mb-1" htmlFor={`rf-${activeRoom.id}`}>
                      Focus (m)
                    </label>
                    <input
                      id={`rf-${activeRoom.id}`}
                      type="number"
                      min={1}
                      max={180}
                      value={configFocusMin}
                      onChange={(e) => setConfigFocusMin(Number(e.target.value))}
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1" htmlFor={`rb-${activeRoom.id}`}>
                      Break (m)
                    </label>
                    <input
                      id={`rb-${activeRoom.id}`}
                      type="number"
                      min={1}
                      max={60}
                      value={configBreakMin}
                      onChange={(e) => setConfigBreakMin(Number(e.target.value))}
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleTimerAction('configure', {
                        focusMinutes: configFocusMin,
                        breakMinutes: configBreakMin,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white font-semibold whitespace-nowrap"
                  >
                    Apply Timer
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Synchronized by the room owner and moderators. Your countdown stays locked with the class.
              </p>
            )}

            {/* Quick self-status switch */}
            {myMember && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Your status:</span>
                <div className="flex gap-1">
                  {(['studying', 'on_break', 'idle'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        void sendWsOrQueue({ type: 'room:status', status: st })
                      }
                      className={`px-2.5 py-1 rounded font-semibold capitalize ${
                        myMember.status === st
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {st.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Participants & Focus Time Comparison */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                {activeRoom.kind === 'duo'
                  ? 'Partner Presence & Focus Comparison'
                  : `Participants (${activeMembers.length} / ${activeRoom.maxParticipants})`}
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Real live connections only
              </span>
            </div>

            {activeRoom.kind === 'duo' && activeMembers.length < 2 && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                Waiting for your study partner to join. Share code{' '}
                <strong className="font-mono text-slate-900 dark:text-white">{activeRoom.code}</strong>{' '}
                or click Copy Invite Link above.
              </div>
            )}

            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {activeMembers.map((m) => {
                const pct = Math.max(4, Math.round((m.focusedSecondsToday / maxFocusSec) * 100));
                return (
                  <div
                    key={m.userId}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm text-slate-900 dark:text-white">
                          {m.name} {m.userId === account.id ? '(You)' : ''}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {m.academicLevel} · <span className="capitalize">{m.role}</span> ·{' '}
                          <span className={m.online ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400'}>
                            {m.online ? 'Online' : 'Offline'}
                          </span>
                          {' · '}
                          <span className="capitalize">{m.status.replace('_', ' ')}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">
                          {formatFocusedSeconds(m.focusedSecondsToday)} focused
                        </span>
                        {activeRoom.kind === 'group' &&
                          m.userId !== activeRoom.ownerId &&
                          m.userId !== account.id &&
                          canModerate && (
                            <div className="flex items-center gap-1">
                              {isOwner && (
                                <button
                                  type="button"
                                  title={m.role === 'moderator' ? 'Demote Moderator' : 'Promote to Moderator'}
                                  onClick={() =>
                                    handleModerate(
                                      m.userId,
                                      m.role === 'moderator' ? 'demote' : 'promote'
                                    )
                                  }
                                  className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-teal-600"
                                >
                                  <Shield className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                title={`Remove ${m.name}`}
                                onClick={() => handleModerate(m.userId, 'remove')}
                                className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                      </div>
                    </div>

                    <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-600 rounded-full transition-all duration-300"
                        style={{ width: `${m.focusedSecondsToday > 0 ? pct : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Shared Goals & Real-Time Chat */}
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Shared / Group Study Goals */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">
              {activeRoom.kind === 'duo' ? 'Shared Study Goals' : 'Group Study Goals'}
            </h3>
            <form onSubmit={handleAddGoal} className="flex gap-2">
              <input
                type="text"
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                placeholder="Add target (e.g., 50 GI Pathology MCQs)..."
                aria-label="New room study goal"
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

            {activeRoom.goals.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No room goals added yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {activeRoom.goals.map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={g.completed}
                        onChange={() => handleToggleGoal(g.id)}
                        className="accent-teal-600"
                      />
                      <span
                        className={`truncate ${
                          g.completed ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-100 font-medium'
                        }`}
                      >
                        {g.text}
                      </span>
                    </label>
                    <span className="text-slate-400 shrink-0">{g.createdBy.split(' ')[0]}</span>
                    {(activeRoom.kind === 'duo' || canModerate) && (
                      <button
                        type="button"
                        aria-label={`Delete goal ${g.text}`}
                        onClick={() => handleDeleteGoal(g.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Private / Group Chat */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col space-y-3">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">
              {activeRoom.kind === 'duo' ? 'Private Partner Chat' : 'Classroom Chat'}
            </h3>
            <div
              data-testid="room-chat-feed"
              className="flex-1 min-h-52 max-h-72 overflow-y-auto space-y-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
            >
              {activeRoom.messages.map((m) => (
                <div
                  key={m.id}
                  className={`text-xs ${
                    m.kind === 'system'
                      ? 'text-slate-500 dark:text-slate-400 italic text-center py-0.5'
                      : m.userId === account.id
                      ? 'bg-teal-600 text-white rounded-lg px-3 py-2 ml-auto max-w-[85%]'
                      : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 mr-auto max-w-[85%]'
                  }`}
                >
                  {m.kind !== 'system' && (
                    <div
                      className={`font-semibold mb-0.5 ${
                        m.userId === account.id ? 'text-teal-100' : 'text-teal-700 dark:text-teal-400'
                      }`}
                    >
                      {m.userName} ·{' '}
                      <span className="font-normal opacity-80">
                        {new Date(m.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  )}
                  <div>{m.text}</div>
                </div>
              ))}
              <div ref={chatBottomRef} />
            </div>

            <form onSubmit={handleSendChat} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  activeRoom.kind === 'duo'
                    ? 'Message your study partner...'
                    : 'Send a message to the classroom...'
                }
                aria-label="Room chat message"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white text-xs font-semibold shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // Room Lobby (Create / Join / Browse)
  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-12 gap-5">
        {/* Create Room Form */}
        <form
          onSubmit={handleCreateRoom}
          className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
        >
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {mode === 'duo'
                ? 'Create Private Two-Student Room'
                : 'Create Group Study Classroom (3–50 Participants)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {mode === 'duo'
                ? 'Private 2-person virtual room with synchronized Pomodoro timer, partner comparison, and private chat.'
                : 'Host an MBBS, FCPS, or Postgraduate classroom with synchronized countdown, roles, and group goals.'}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1" htmlFor={`create-room-name-${mode}`}>
                Room Name
              </label>
              <input
                id={`create-room-name-${mode}`}
                type="text"
                required
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder={
                  mode === 'duo'
                    ? 'e.g., Anatomy Viva Prep Partner'
                    : 'e.g., Final Year Surgery Ward Prep'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1" htmlFor={`create-room-cat-${mode}`}>
                Academic Group / Level
              </label>
              <select
                id={`create-room-cat-${mode}`}
                value={createCategory}
                onChange={(e) => setCreateCategory(e.target.value as StudyRoomCategory)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {STUDY_ROOM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {mode === 'group' && (
              <>
                <div>
                  <label className="block font-semibold mb-1" htmlFor="create-group-vis">
                    Room Visibility
                  </label>
                  <select
                    id="create-group-vis"
                    value={createVisibility}
                    onChange={(e) =>
                      setCreateVisibility(e.target.value === 'private' ? 'private' : 'public')
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="public">Public (listed in directory)</option>
                    <option value="private">Private (room code only)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1" htmlFor="create-group-cap">
                    Max Participants (3–50)
                  </label>
                  <input
                    id="create-group-cap"
                    type="number"
                    min={3}
                    max={50}
                    value={createCapacity}
                    onChange={(e) => setCreateCapacity(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block font-semibold mb-1" htmlFor={`create-room-pass-${mode}`}>
                Passcode (Optional)
              </label>
              <input
                id={`create-room-pass-${mode}`}
                type="password"
                value={createPasscode}
                onChange={(e) => setCreatePasscode(e.target.value)}
                placeholder="Optional room lock"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1" htmlFor={`create-room-preset-${mode}`}>
                Pomodoro Preset
              </label>
              <select
                id={`create-room-preset-${mode}`}
                value={`${createFocusMin}_${createBreakMin}`}
                onChange={(e) => {
                  const [f, b] = e.target.value.split('_').map(Number);
                  setCreateFocusMin(f || 25);
                  setCreateBreakMin(b || 5);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {POMODORO_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-semibold mb-1" htmlFor={`create-room-goal-${mode}`}>
              Initial Shared Goal (Optional)
            </label>
            <input
              id={`create-room-goal-${mode}`}
              type="text"
              value={createInitialGoal}
              onChange={(e) => setCreateInitialGoal(e.target.value)}
              placeholder="e.g., Complete CVS Physiology & 40 MCQs"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
          >
            {mode === 'duo' ? 'Create 2-Student Room' : 'Create Group Classroom'}
          </button>
        </form>

        {/* Join by Code + My Joined Rooms */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Join via Room Code
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Enter the 6-character code shared by your friend or class coordinator.
            </p>
            <div className="space-y-2.5 text-xs">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Room Code (e.g., K7M9P2)"
                aria-label="Room code"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono uppercase"
              />
              <input
                type="password"
                value={joinPasscode}
                onChange={(e) => setJoinPasscode(e.target.value)}
                placeholder="Passcode (if room is locked)"
                aria-label="Join room passcode"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                disabled={submitting || !joinCode.trim()}
                onClick={() =>
                  handleJoinRoom({ code: joinCode.trim(), passcode: joinPasscode.trim() })
                }
                className="w-full px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 disabled:opacity-50 text-white font-semibold"
              >
                Join Study Room
              </button>
            </div>
          </div>

          {myRooms.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Your Active {mode === 'duo' ? 'Partner Rooms' : 'Classrooms'}
              </h3>
              <div className="space-y-2">
                {myRooms.map((r) => (
                  <div
                    key={r.id}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {r.name}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{r.code}</span> ·{' '}
                        {r.members.filter((m) => m.active && m.online).length} online
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveRoom(r)}
                      className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold whitespace-nowrap shrink-0"
                    >
                      Open Room
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Group Directory (only real public classrooms) */}
      {mode === 'group' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Public Medical Classrooms
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live classrooms created by MedSurg Pro students and study groups.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Filter classrooms by medical group"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="All">All Groups &amp; Years</option>
                {STUDY_ROOM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Refresh public classrooms"
                onClick={() => void fetchDirectories()}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {publicRooms.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No public classrooms open for this filter yet. Create one above to start studying with classmates.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {publicRooms.map((r) => {
                const activeCount = r.members.filter((m) => m.active).length;
                const onlineCount = r.members.filter((m) => m.active && m.online).length;
                return (
                  <div
                    key={r.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                        {r.category} · <span className="font-mono">{r.code}</span>
                      </div>
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white">{r.name}</h4>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                        <Users className="w-3.5 h-3.5" />
                        <span className="tabular-nums">
                          {activeCount} / {r.maxParticipants} members ({onlineCount} online)
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleJoinRoom({ roomId: r.id })}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-700 text-white text-xs font-semibold"
                    >
                      Join Classroom
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
