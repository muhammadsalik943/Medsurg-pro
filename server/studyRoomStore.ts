import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  FocusDashboardSummary,
  FocusSessionRecord,
  RoomChatMessage,
  RoomMember,
  RoomStudyStatus,
  StudyAccountPublic,
  StudyAuthResponse,
  StudyGoalItem,
  StudyRoomCategory,
  StudyRoomKind,
  StudyRoomRecord,
  UserSoundPreferences,
} from '../src/types/medical.ts';
import {
  canControlRoomTimer,
  clampGroupCapacity,
  clampTimerMinutes,
  computeFocusDashboardSummary,
  computeRemainingSeconds,
  createInitialTimer,
  DEFAULT_SOUND_PREFERENCES,
  isRoomOwnerOrModerator,
  STUDY_ROOM_CATEGORIES,
} from '../src/utils/focusEngine.ts';

interface StoredStudyAccount extends StudyAccountPublic {
  passcodeHash?: string;
  token: string;
}

interface StoredRoom extends StudyRoomRecord {
  passcodeHash?: string;
}

interface StudyRoomDatabase {
  accounts: StoredStudyAccount[];
  sessions: FocusSessionRecord[];
  personalGoals: Record<string, StudyGoalItem[]>;
  soundPrefs: Record<string, UserSoundPreferences>;
  rooms: StoredRoom[];
}

function hashSecret(secret: string): string {
  const clean = secret.trim();
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(clean, salt, 64);
  return `scrypt:${salt.toString('hex')}:${derived.toString('hex')}`;
}

function isLegacySha256Hash(stored: string): boolean {
  return /^[0-9a-f]{64}$/i.test(stored);
}

function verifySecret(secret: string, stored: string): boolean {
  const clean = secret.trim();
  if (!clean || !stored) return false;
  if (stored.startsWith('scrypt:')) {
    const parts = stored.split(':');
    if (parts.length !== 3) return false;
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    if (salt.length === 0 || expected.length === 0) return false;
    const actual = crypto.scryptSync(clean, salt, expected.length);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }
  if (isLegacySha256Hash(stored)) {
    const actualHex = crypto.createHash('sha256').update(clean).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(actualHex, 'hex'), Buffer.from(stored, 'hex'));
  }
  return false;
}

function generateRoomCode(existingCodes: Set<string>): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    if (!existingCodes.has(code)) return code;
  }
  return `MS${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function toPublicAccount(acc: StoredStudyAccount): StudyAccountPublic {
  return {
    id: acc.id,
    name: acc.name,
    email: acc.email,
    academicLevel: acc.academicLevel,
    createdAt: acc.createdAt,
    lastSeenAt: acc.lastSeenAt,
  };
}

function sanitizeRoom(room: StoredRoom): StudyRoomRecord {
  const { passcodeHash: _drop, ...publicRoom } = room;
  return {
    ...publicRoom,
    members: room.members.map((m) => ({ ...m })),
    timer: { ...room.timer },
    goals: room.goals.map((g) => ({ ...g })),
    messages: room.messages.map((msg) => ({ ...msg })),
  };
}

export class StudyRoomStore {
  private filePath: string | null;
  private db: StudyRoomDatabase;

  constructor(
    filePath: string | null = path.resolve(process.cwd(), 'data', 'medsurg_study_rooms.json')
  ) {
    this.filePath = filePath;
    this.db = this.load();
  }

  private load(): StudyRoomDatabase {
    const empty: StudyRoomDatabase = {
      accounts: [],
      sessions: [],
      personalGoals: {},
      soundPrefs: {},
      rooms: [],
    };
    if (!this.filePath || !fs.existsSync(this.filePath)) {
      return empty;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8'));
      const rooms: StoredRoom[] = Array.isArray(raw.rooms)
        ? raw.rooms.map((r: StoredRoom) => ({
            ...r,
            // Server restart clears stale WS presence until clients reconnect
            members: Array.isArray(r.members)
              ? r.members.map((m) => ({ ...m, online: false }))
              : [],
          }))
        : [];
      return {
        accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
        sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
        personalGoals: raw.personalGoals && typeof raw.personalGoals === 'object' ? raw.personalGoals : {},
        soundPrefs: raw.soundPrefs && typeof raw.soundPrefs === 'object' ? raw.soundPrefs : {},
        rooms,
      };
    } catch {
      return empty;
    }
  }

  private save(): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }

  public authenticateAccount(payload: {
    name: string;
    email: string;
    academicLevel?: string;
    passcode?: string;
  }): { ok: true; auth: StudyAuthResponse } | { ok: false; status: number; error: string } {
    const cleanEmail = String(payload.email || '').trim().toLowerCase();
    const cleanName = String(payload.name || '').trim();
    const cleanLevel = String(payload.academicLevel || '4th Year MBBS').trim() || '4th Year MBBS';
    const rawPasscode = String(payload.passcode || '').trim();

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, status: 400, error: 'Please enter a valid student email address.' };
    }
    if (!cleanName || cleanName.length < 2) {
      return { ok: false, status: 400, error: 'Please enter your full name (at least 2 characters).' };
    }

    const now = new Date().toISOString();
    const existing = this.db.accounts.find((a) => a.email === cleanEmail);

    if (existing) {
      if (existing.passcodeHash) {
        if (!rawPasscode || !verifySecret(rawPasscode, existing.passcodeHash)) {
          return {
            ok: false,
            status: 401,
            error: 'Incorrect account passcode for this email address.',
          };
        }
        if (isLegacySha256Hash(existing.passcodeHash)) {
          existing.passcodeHash = hashSecret(rawPasscode);
        }
      } else if (rawPasscode.length >= 4) {
        existing.passcodeHash = hashSecret(rawPasscode);
      }

      existing.name = cleanName;
      existing.academicLevel = cleanLevel;
      existing.lastSeenAt = now;
      if (!existing.token) {
        existing.token = crypto.randomBytes(24).toString('hex');
      }
      this.save();
      return {
        ok: true,
        auth: { token: existing.token, account: toPublicAccount(existing) },
      };
    }

    const created: StoredStudyAccount = {
      id: `stu_${crypto.randomBytes(8).toString('hex')}`,
      name: cleanName,
      email: cleanEmail,
      academicLevel: cleanLevel,
      passcodeHash: rawPasscode.length >= 4 ? hashSecret(rawPasscode) : undefined,
      token: crypto.randomBytes(24).toString('hex'),
      createdAt: now,
      lastSeenAt: now,
    };
    this.db.accounts.push(created);
    this.save();
    return {
      ok: true,
      auth: { token: created.token, account: toPublicAccount(created) },
    };
  }

  public getAccountByToken(token: string | undefined | null): StudyAccountPublic | null {
    const clean = String(token || '').trim();
    if (!clean) return null;
    const found = this.db.accounts.find((a) => a.token === clean);
    return found ? toPublicAccount(found) : null;
  }

  public logFocusSession(
    account: StudyAccountPublic,
    payload: {
      mode: 'solo' | 'duo' | 'group';
      phase: 'focus' | 'break';
      plannedMinutes: number;
      focusedSeconds: number;
      completedPomodoros?: number;
      subjectTag?: string;
      goalText?: string;
      roomId?: string;
      roomName?: string;
      startedAt?: string;
      endedAt?: string;
    }
  ): FocusSessionRecord {
    const nowIso = new Date().toISOString();
    const record: FocusSessionRecord = {
      id: `fs_${crypto.randomBytes(8).toString('hex')}`,
      userId: account.id,
      userName: account.name,
      roomId: payload.roomId,
      roomName: payload.roomName,
      mode: payload.mode || 'solo',
      phase: payload.phase === 'break' ? 'break' : 'focus',
      plannedMinutes: Math.max(1, Math.round(Number(payload.plannedMinutes) || 25)),
      focusedSeconds: Math.max(0, Math.round(Number(payload.focusedSeconds) || 0)),
      completedPomodoros: Math.max(0, Math.round(Number(payload.completedPomodoros) || 0)),
      subjectTag: String(payload.subjectTag || account.academicLevel || 'General Medical').trim(),
      goalText: payload.goalText ? String(payload.goalText).trim() : undefined,
      startedAt: payload.startedAt || nowIso,
      endedAt: payload.endedAt || nowIso,
    };
    this.db.sessions.push(record);
    if (this.db.sessions.length > 2500) {
      this.db.sessions = this.db.sessions.slice(-2500);
    }
    this.save();
    return record;
  }

  public getSoundPreferences(userId: string): UserSoundPreferences {
    return this.db.soundPrefs[userId] || { ...DEFAULT_SOUND_PREFERENCES };
  }

  public saveSoundPreferences(
    userId: string,
    prefs: Partial<UserSoundPreferences>
  ): UserSoundPreferences {
    const current = this.getSoundPreferences(userId);
    const updated: UserSoundPreferences = {
      masterVolume:
        typeof prefs.masterVolume === 'number'
          ? Math.max(0, Math.min(1, prefs.masterVolume))
          : current.masterVolume,
      activeTracks: Array.isArray(prefs.activeTracks) ? prefs.activeTracks : current.activeTracks,
      favorites: Array.isArray(prefs.favorites) ? prefs.favorites.slice(0, 20) : current.favorites,
      updatedAt: new Date().toISOString(),
    };
    this.db.soundPrefs[userId] = updated;
    this.save();
    return updated;
  }

  public addPersonalGoal(account: StudyAccountPublic, text: string): StudyGoalItem[] {
    const clean = text.trim();
    if (!clean) return this.db.personalGoals[account.id] || [];
    const list = this.db.personalGoals[account.id] || [];
    const next: StudyGoalItem = {
      id: `pg_${crypto.randomBytes(6).toString('hex')}`,
      text: clean,
      completed: false,
      createdBy: account.name,
      createdAt: new Date().toISOString(),
    };
    this.db.personalGoals[account.id] = [next, ...list].slice(0, 40);
    this.save();
    return this.db.personalGoals[account.id];
  }

  public togglePersonalGoal(userId: string, goalId: string): StudyGoalItem[] {
    const list = this.db.personalGoals[userId] || [];
    this.db.personalGoals[userId] = list.map((g) =>
      g.id === goalId ? { ...g, completed: !g.completed } : g
    );
    this.save();
    return this.db.personalGoals[userId];
  }

  public deletePersonalGoal(userId: string, goalId: string): StudyGoalItem[] {
    const list = this.db.personalGoals[userId] || [];
    this.db.personalGoals[userId] = list.filter((g) => g.id !== goalId);
    this.save();
    return this.db.personalGoals[userId];
  }

  public getDashboardSummary(userId: string, now: Date = new Date()): FocusDashboardSummary {
    const userSessions = this.db.sessions.filter((s) => s.userId === userId);
    const personalGoals = this.db.personalGoals[userId] || [];
    const soundPreferences = this.getSoundPreferences(userId);
    const groupActivity = this.db.rooms
      .filter((r) => r.members.some((m) => m.userId === userId && m.active))
      .map((r) => ({
        roomId: r.id,
        roomName: r.name,
        roomCode: r.code,
        kind: r.kind,
        category: r.category,
        onlineCount: r.members.filter((m) => m.active && m.online).length,
        memberCount: r.members.filter((m) => m.active).length,
        completedCycles: r.timer.completedCycles,
      }));

    return computeFocusDashboardSummary(
      userSessions,
      personalGoals,
      groupActivity,
      soundPreferences,
      now
    );
  }

  public listPublicGroupRooms(category?: string): StudyRoomRecord[] {
    return this.db.rooms
      .filter((r) => r.kind === 'group' && r.visibility === 'public')
      .filter((r) => !category || category === 'All' || r.category === category)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(sanitizeRoom);
  }

  public listUserRooms(userId: string, kind?: StudyRoomKind): StudyRoomRecord[] {
    return this.db.rooms
      .filter((r) => !kind || r.kind === kind)
      .filter((r) => r.members.some((m) => m.userId === userId && m.active))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(sanitizeRoom);
  }

  public getRoomById(roomId: string): StudyRoomRecord | null {
    const found = this.db.rooms.find((r) => r.id === roomId);
    return found ? sanitizeRoom(found) : null;
  }

  public createRoom(
    account: StudyAccountPublic,
    payload: {
      kind: StudyRoomKind;
      name: string;
      category?: StudyRoomCategory;
      visibility?: 'public' | 'private';
      passcode?: string;
      maxParticipants?: number;
      focusMinutes?: number;
      breakMinutes?: number;
      initialGoal?: string;
    }
  ): { ok: true; room: StudyRoomRecord } | { ok: false; status: number; error: string } {
    const kind: StudyRoomKind = payload.kind === 'duo' ? 'duo' : 'group';
    const cleanName = String(payload.name || '').trim();
    if (!cleanName || cleanName.length < 3) {
      return { ok: false, status: 400, error: 'Room name must be at least 3 characters.' };
    }

    const category: StudyRoomCategory = STUDY_ROOM_CATEGORIES.includes(
      payload.category as StudyRoomCategory
    )
      ? (payload.category as StudyRoomCategory)
      : 'General Medical';

    const visibility: 'public' | 'private' =
      kind === 'duo' ? 'private' : payload.visibility === 'private' ? 'private' : 'public';
    const maxParticipants = clampGroupCapacity(kind, payload.maxParticipants || 30);
    const { focusMinutes, breakMinutes } = clampTimerMinutes(
      payload.focusMinutes || 25,
      payload.breakMinutes || 5
    );

    const existingCodes = new Set(this.db.rooms.map((r) => r.code));
    const code = generateRoomCode(existingCodes);
    const now = new Date().toISOString();
    const rawPasscode = String(payload.passcode || '').trim();

    const ownerMember: RoomMember = {
      userId: account.id,
      name: account.name,
      email: account.email,
      academicLevel: account.academicLevel,
      role: 'owner',
      online: false,
      status: 'idle',
      focusedSecondsToday: 0,
      joinedAt: now,
      lastActiveAt: now,
      active: true,
    };

    const initialGoals: StudyGoalItem[] = payload.initialGoal?.trim()
      ? [
          {
            id: `rg_${crypto.randomBytes(6).toString('hex')}`,
            text: payload.initialGoal.trim(),
            completed: false,
            createdBy: account.name,
            createdAt: now,
          },
        ]
      : [];

    const room: StoredRoom = {
      id: `room_${crypto.randomBytes(8).toString('hex')}`,
      code,
      kind,
      name: cleanName,
      category,
      visibility,
      hasPasscode: rawPasscode.length > 0,
      passcodeHash: rawPasscode.length > 0 ? hashSecret(rawPasscode) : undefined,
      maxParticipants,
      ownerId: account.id,
      members: [ownerMember],
      timer: createInitialTimer(focusMinutes, breakMinutes),
      goals: initialGoals,
      messages: [
        {
          id: `msg_${crypto.randomBytes(6).toString('hex')}`,
          userId: 'system',
          userName: 'Room Host',
          text: `${account.name} created ${kind === 'duo' ? 'a private 2-student study room' : 'a group classroom'} (${code}).`,
          kind: 'system',
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    this.db.rooms.push(room);
    this.save();
    return { ok: true, room: sanitizeRoom(room) };
  }

  public joinRoom(
    account: StudyAccountPublic,
    opts: { code?: string; roomId?: string; passcode?: string }
  ): { ok: true; room: StudyRoomRecord } | { ok: false; status: number; error: string } {
    const cleanCode = String(opts.code || '').trim().toUpperCase();
    const room = opts.roomId
      ? this.db.rooms.find((r) => r.id === opts.roomId)
      : this.db.rooms.find((r) => r.code.toUpperCase() === cleanCode);

    if (!room) {
      return { ok: false, status: 404, error: 'Study room not found. Check the room code.' };
    }

    if (room.passcodeHash) {
      const provided = String(opts.passcode || '').trim();
      if (!provided || !verifySecret(provided, room.passcodeHash)) {
        return { ok: false, status: 403, error: 'Invalid room passcode.' };
      }
    }

    const now = new Date().toISOString();
    const existingMember = room.members.find((m) => m.userId === account.id);
    const activeMembers = room.members.filter((m) => m.active);

    if (existingMember && existingMember.active) {
      existingMember.name = account.name;
      existingMember.academicLevel = account.academicLevel;
      existingMember.lastActiveAt = now;
      room.updatedAt = now;
      this.save();
      return { ok: true, room: sanitizeRoom(room) };
    }

    if (activeMembers.length >= room.maxParticipants) {
      return {
        ok: false,
        status: 409,
        error: `This ${room.kind === 'duo' ? '2-student room' : 'classroom'} has reached its ${room.maxParticipants}-student capacity.`,
      };
    }

    if (existingMember) {
      existingMember.active = true;
      existingMember.name = account.name;
      existingMember.academicLevel = account.academicLevel;
      existingMember.role = room.ownerId === account.id ? 'owner' : existingMember.role;
      existingMember.lastActiveAt = now;
    } else {
      room.members.push({
        userId: account.id,
        name: account.name,
        email: account.email,
        academicLevel: account.academicLevel,
        role: room.ownerId === account.id ? 'owner' : 'member',
        online: false,
        status: 'idle',
        focusedSecondsToday: 0,
        joinedAt: now,
        lastActiveAt: now,
        active: true,
      });
    }

    room.messages.push({
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      userId: 'system',
      userName: 'Room',
      text: `${account.name} joined the study room.`,
      kind: 'system',
      timestamp: now,
    });
    if (room.messages.length > 200) {
      room.messages = room.messages.slice(-200);
    }
    room.updatedAt = now;
    this.save();
    return { ok: true, room: sanitizeRoom(room) };
  }

  public leaveRoom(
    account: StudyAccountPublic,
    roomId: string
  ): { ok: true; room: StudyRoomRecord } | { ok: false; status: number; error: string } {
    const room = this.db.rooms.find((r) => r.id === roomId);
    if (!room) return { ok: false, status: 404, error: 'Room not found.' };
    const member = room.members.find((m) => m.userId === account.id);
    if (!member) return { ok: false, status: 403, error: 'You are not a member of this room.' };

    const now = new Date().toISOString();
    member.active = false;
    member.online = false;
    member.status = 'idle';
    member.lastActiveAt = now;

    room.messages.push({
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      userId: 'system',
      userName: 'Room',
      text: `${account.name} left the room.`,
      kind: 'system',
      timestamp: now,
    });
    room.updatedAt = now;
    this.save();
    return { ok: true, room: sanitizeRoom(room) };
  }

  public setMemberPresence(
    userId: string,
    roomId: string,
    online: boolean,
    studyStatus?: RoomStudyStatus
  ): StudyRoomRecord | null {
    const room = this.db.rooms.find((r) => r.id === roomId);
    if (!room) return null;
    const member = room.members.find((m) => m.userId === userId && m.active);
    if (!member) return null;

    member.online = online;
    member.lastActiveAt = new Date().toISOString();
    if (studyStatus) {
      member.status = studyStatus;
    } else if (!online) {
      member.status = 'idle';
    } else if (room.timer.status === 'running') {
      member.status = room.timer.phase === 'focus' ? 'studying' : 'on_break';
    }
    this.save();
    return sanitizeRoom(room);
  }

  public updateRoomTimer(
    account: StudyAccountPublic,
    roomId: string,
    action: 'start' | 'pause' | 'resume' | 'reset' | 'switch_phase' | 'configure' | 'complete_cycle',
    payload: { focusMinutes?: number; breakMinutes?: number; expectedCycleVersion?: number } = {},
    nowMs: number = Date.now()
  ): { ok: true; room: StudyRoomRecord } | { ok: false; status: number; error: string } {
    const room = this.db.rooms.find((r) => r.id === roomId);
    if (!room) return { ok: false, status: 404, error: 'Room not found.' };
    if (!canControlRoomTimer(room, account.id)) {
      return {
        ok: false,
        status: 403,
        error: 'Only the room owner or moderators can control the group timer.',
      };
    }

    const t = room.timer;
    const nowIso = new Date(nowMs).toISOString();

    if (action === 'configure') {
      const clamped = clampTimerMinutes(
        payload.focusMinutes ?? t.focusMinutes,
        payload.breakMinutes ?? t.breakMinutes
      );
      t.focusMinutes = clamped.focusMinutes;
      t.breakMinutes = clamped.breakMinutes;
      t.status = 'idle';
      t.anchorTimestampMs = null;
      t.remainingSecAtAnchor =
        (t.phase === 'focus' ? t.focusMinutes : t.breakMinutes) * 60;
      t.updatedBy = account.name;
    } else if (action === 'start' || action === 'resume') {
      if (t.status !== 'running') {
        if (t.remainingSecAtAnchor <= 0) {
          t.remainingSecAtAnchor = (t.phase === 'focus' ? t.focusMinutes : t.breakMinutes) * 60;
        }
        t.status = 'running';
        t.anchorTimestampMs = nowMs;
        t.updatedBy = account.name;
        for (const m of room.members) {
          if (m.active && m.online) {
            m.status = t.phase === 'focus' ? 'studying' : 'on_break';
          }
        }
      }
    } else if (action === 'pause') {
      const remaining = computeRemainingSeconds(t, nowMs);
      t.remainingSecAtAnchor = remaining;
      t.status = 'paused';
      t.anchorTimestampMs = null;
      t.updatedBy = account.name;
      for (const m of room.members) {
        if (m.active) m.status = 'idle';
      }
    } else if (action === 'reset') {
      t.status = 'idle';
      t.anchorTimestampMs = null;
      t.remainingSecAtAnchor = (t.phase === 'focus' ? t.focusMinutes : t.breakMinutes) * 60;
      t.updatedBy = account.name;
      for (const m of room.members) {
        if (m.active) m.status = 'idle';
      }
    } else if (action === 'switch_phase') {
      t.phase = t.phase === 'focus' ? 'break' : 'focus';
      t.status = 'idle';
      t.anchorTimestampMs = null;
      t.remainingSecAtAnchor = (t.phase === 'focus' ? t.focusMinutes : t.breakMinutes) * 60;
      t.updatedBy = account.name;
      for (const m of room.members) {
        if (m.active) m.status = 'idle';
      }
    } else if (action === 'complete_cycle') {
      // Idempotent guard against multiple clients reporting cycle end simultaneously
      if (
        typeof payload.expectedCycleVersion === 'number' &&
        payload.expectedCycleVersion !== t.cycleVersion
      ) {
        return { ok: true, room: sanitizeRoom(room) };
      }
      if (t.phase === 'focus') {
        t.completedCycles += 1;
        t.phase = 'break';
      } else {
        t.phase = 'focus';
      }
      t.cycleVersion += 1;
      t.status = 'idle';
      t.anchorTimestampMs = null;
      t.remainingSecAtAnchor = (t.phase === 'focus' ? t.focusMinutes : t.breakMinutes) * 60;
      t.updatedBy = account.name;
      for (const m of room.members) {
        if (m.active) m.status = 'idle';
      }
    }

    room.updatedAt = nowIso;
    this.save();
    return { ok: true, room: sanitizeRoom(room) };
  }

  public recordMemberFocusProgress(
    account: StudyAccountPublic,
    roomId: string,
    deltaSeconds: number
  ): { ok: true; room: StudyRoomRecord } | { ok: false; status: number; error: string } {
    const room = this.db.rooms.find((r) => r.id === roomId);
    if (!room) return { ok: false, status: 404, error: 'Room not found.' };
    const member = room.members.find((m) => m.userId === account.id && m.active);
    if (!member) return { ok: false, status: 403, error: 'Not an active room member.' };

    const safeDelta = Math.min(180, Math.max(1, Math.round(deltaSeconds)));
    member.focusedSecondsToday += safeDelta;
    member.lastActiveAt = new Date().toISOString();
    member.status = room.timer.phase === 'focus' ? 'studying' : 'on_break';
    room.updatedAt = new Date().toISOString();

    this.logFocusSession(account, {
      mode: room.kind,
      phase: room.timer.phase,
      plannedMinutes: room.timer.phase === 'focus' ? room.timer.focusMinutes : room.timer.breakMinutes,
      focusedSeconds: safeDelta,
      completedPomodoros: 0,
      subjectTag: room.category,
      roomId: room.id,
      roomName: room.name,
    });

    this.save();
    return { ok: true, room: sanitizeRoom(room) };
  }

  public addRoomGoal(
    account: StudyAccountPublic,
    roomId: string,
    text: string
  ): { ok: true; room: StudyRoomRecord } | { ok: false; status: number; error: string } {
    const room = this.db.rooms.find((r) => r.id === roomId);
    if (!room) return { ok: false, status: 404, error: 'Room not found.' };
    const member = room.members.find((m) => m.userId === account.id && m.active);
    if (!member) return { ok: false, status: 403, error: 'Join the room to add goals.' };
    const clean = text.trim();
    if (!clean) return { ok: false, status: 400, error: 'Goal text cannot be empty.' };

    room.goals.unshift({
      id: `rg_${crypto.randomBytes(6).toString('hex')}`,
      text: clean,
      completed: false,
      createdBy: account.name,
      createdAt: new Date().toISOString(),
    });
    room.goals = room.goals.slice(0, 50);
    room.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, room: sanitizeRoom(room) };
  }

  public toggleRoomGoal(
    account: StudyAccountPublic,
    roomId: string,
    goalId: string
  ): { ok: true; room: StudyRoomRecord } | { ok: false; status: number; error: string } {
    const room = this.db.rooms.find((r) => r.id === roomId);
    if (!room) return { ok: false, status: 404, error: 'Room not found.' };
    const member = room.members.find((m) => m.userId === account.id && m.active);
    if (!member) return { ok: false, status: 403, error: 'Join the room to update goals.' };

    room.goals = room.goals.map((g) =>
      g.id === goalId ? { ...g, completed: !g.completed } : g
    );
    room.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, room: sanitizeRoom(room) };
  }

  public deleteRoomGoal(
    account: StudyAccountPublic,
    roomId: string,
    goalId: string
  ): { ok: true; room: StudyRoomRecord } | { ok: false; status: number; error: string } {
    const room = this.db.rooms.find((r) => r.id === roomId);
    if (!room) return { ok: false, status: 404, error: 'Room not found.' };
    if (room.kind === 'group' && !isRoomOwnerOrModerator(room, account.id)) {
      return { ok: false, status: 403, error: 'Only owner or moderators can remove group goals.' };
    }
    const member = room.members.find((m) => m.userId === account.id && m.active);
    if (!member) return { ok: false, status: 403, error: 'Not a room member.' };

    room.goals = room.goals.filter((g) => g.id !== goalId);
    room.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, room: sanitizeRoom(room) };
  }

  public addChatMessage(
    account: StudyAccountPublic,
    roomId: string,
    text: string
  ): { ok: true; room: StudyRoomRecord; message: RoomChatMessage } | { ok: false; status: number; error: string } {
    const room = this.db.rooms.find((r) => r.id === roomId);
    if (!room) return { ok: false, status: 404, error: 'Room not found.' };
    const member = room.members.find((m) => m.userId === account.id && m.active);
    if (!member) return { ok: false, status: 403, error: 'Join the room to send chat messages.' };

    const clean = text.trim();
    if (!clean) return { ok: false, status: 400, error: 'Message cannot be empty.' };

    const message: RoomChatMessage = {
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      userId: account.id,
      userName: account.name,
      text: clean.slice(0, 800),
      kind: 'chat',
      timestamp: new Date().toISOString(),
    };
    room.messages.push(message);
    if (room.messages.length > 200) {
      room.messages = room.messages.slice(-200);
    }
    member.lastActiveAt = message.timestamp;
    room.updatedAt = message.timestamp;
    this.save();
    return { ok: true, room: sanitizeRoom(room), message };
  }

  public moderateMember(
    actor: StudyAccountPublic,
    roomId: string,
    targetUserId: string,
    action: 'promote' | 'demote' | 'remove'
  ): { ok: true; room: StudyRoomRecord } | { ok: false; status: number; error: string } {
    const room = this.db.rooms.find((r) => r.id === roomId);
    if (!room) return { ok: false, status: 404, error: 'Room not found.' };
    const actorMember = room.members.find((m) => m.userId === actor.id && m.active);
    const targetMember = room.members.find((m) => m.userId === targetUserId && m.active);
    if (!actorMember || !targetMember) {
      return { ok: false, status: 404, error: 'Member not found in room.' };
    }
    if (targetUserId === room.ownerId) {
      return { ok: false, status: 403, error: 'Room owner permissions cannot be modified.' };
    }

    if ((action === 'promote' || action === 'demote') && actorMember.role !== 'owner') {
      return { ok: false, status: 403, error: 'Only the room owner can assign moderators.' };
    }
    if (action === 'remove' && !isRoomOwnerOrModerator(room, actor.id)) {
      return { ok: false, status: 403, error: 'Only the room owner or moderators can remove members.' };
    }
    if (action === 'remove' && actorMember.role === 'moderator' && targetMember.role === 'moderator') {
      return { ok: false, status: 403, error: 'Moderators cannot remove other moderators.' };
    }

    const now = new Date().toISOString();
    if (action === 'promote') {
      targetMember.role = 'moderator';
    } else if (action === 'demote') {
      targetMember.role = 'member';
    } else {
      targetMember.active = false;
      targetMember.online = false;
      targetMember.status = 'idle';
    }

    room.messages.push({
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      userId: 'system',
      userName: 'Moderation',
      text:
        action === 'promote'
          ? `${targetMember.name} is now a room moderator.`
          : action === 'demote'
          ? `${targetMember.name} was set to standard member.`
          : `${targetMember.name} was removed from the room by ${actor.name}.`,
      kind: 'system',
      timestamp: now,
    });
    room.updatedAt = now;
    this.save();
    return { ok: true, room: sanitizeRoom(room) };
  }

  public updateRoomSettings(
    actor: StudyAccountPublic,
    roomId: string,
    payload: { visibility?: 'public' | 'private'; name?: string; maxParticipants?: number }
  ): { ok: true; room: StudyRoomRecord } | { ok: false; status: number; error: string } {
    const room = this.db.rooms.find((r) => r.id === roomId);
    if (!room) return { ok: false, status: 404, error: 'Room not found.' };
    if (!isRoomOwnerOrModerator(room, actor.id)) {
      return { ok: false, status: 403, error: 'Only room owner or moderators can edit room settings.' };
    }

    if (payload.name && payload.name.trim().length >= 3) {
      room.name = payload.name.trim();
    }
    if (room.kind === 'group' && (payload.visibility === 'public' || payload.visibility === 'private')) {
      room.visibility = payload.visibility;
    }
    if (room.kind === 'group' && typeof payload.maxParticipants === 'number') {
      room.maxParticipants = clampGroupCapacity('group', payload.maxParticipants);
    }
    room.updatedAt = new Date().toISOString();
    this.save();
    return { ok: true, room: sanitizeRoom(room) };
  }
}
