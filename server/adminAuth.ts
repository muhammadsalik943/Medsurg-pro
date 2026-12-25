import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';

export interface AdminAuthRecord {
  passcodeHash: string;
  claimedAt: string;
  updatedAt: string;
}

export interface AdminSession {
  token: string;
  createdAt: number;
  expiresAt: number;
}

export interface AdminAuthStatus {
  configured: boolean;
  claimed: boolean;
  envOverride: boolean;
  authenticated?: boolean;
  ownerAuthenticated?: boolean;
}

export const ADMIN_SESSION_COOKIE = 'medsurge_admin_session';
export const STUDY_SESSION_COOKIE = 'medsurge_study_session';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const STUDY_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_PASSCODE_LENGTH = 8;

function hashScrypt(secret: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(secret, salt, 64);
  return `scrypt:${salt.toString('hex')}:${derived.toString('hex')}`;
}

function verifyScrypt(secret: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  if (salt.length === 0 || expected.length === 0) return false;
  const actual = crypto.scryptSync(secret, salt, expected.length);
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function safeEqualStrings(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a).digest();
  const bHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function isRequestHttps(req: express.Request): boolean {
  if (req.secure) return true;
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (xfProto.split(',').some((p) => p.trim() === 'https')) return true;
  const xfProtocol = String(req.headers['x-forwarded-protocol'] || '').toLowerCase();
  return xfProtocol === 'https';
}

function buildCookieString(
  req: express.Request,
  name: string,
  value: string,
  maxAgeMs: number
): string {
  const maxAgeSec = Math.max(0, Math.floor(maxAgeMs / 1000));
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isRequestHttps(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function appendSetCookie(res: express.Response, cookieStr: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing.map(String), cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
}

export function setAdminSessionCookie(
  req: express.Request,
  res: express.Response,
  token: string,
  maxAgeMs = SESSION_TTL_MS
): void {
  appendSetCookie(res, buildCookieString(req, ADMIN_SESSION_COOKIE, token, maxAgeMs));
}

export function clearAdminSessionCookie(req: express.Request, res: express.Response): void {
  appendSetCookie(res, buildCookieString(req, ADMIN_SESSION_COOKIE, '', 0));
}

export function setStudySessionCookie(
  req: express.Request,
  res: express.Response,
  token: string,
  maxAgeMs = STUDY_SESSION_TTL_MS
): void {
  appendSetCookie(res, buildCookieString(req, STUDY_SESSION_COOKIE, token, maxAgeMs));
}

export function clearStudySessionCookie(req: express.Request, res: express.Response): void {
  appendSetCookie(res, buildCookieString(req, STUDY_SESSION_COOKIE, '', 0));
}

export function extractBearerToken(req: express.Request): string {
  const auth = String(req.headers.authorization || '').trim();
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const alt = req.headers['x-admin-token'];
  if (typeof alt === 'string' && alt.trim()) {
    return alt.trim();
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  return cookies[ADMIN_SESSION_COOKIE] || '';
}

export function verifySameOriginForCookieMutation(req: express.Request): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  // Requests presenting explicit Bearer or custom header tokens are not CSRF-vulnerable
  const auth = String(req.headers.authorization || '').trim();
  const xAdmin = req.headers['x-admin-token'];
  const xRequestedWith = req.headers['x-requested-with'];
  if (auth.toLowerCase().startsWith('bearer ') || xAdmin || xRequestedWith) {
    return true;
  }

  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const origin = String(req.headers.origin || '').trim();
  const referer = String(req.headers.referer || '').trim();

  if (!origin && !referer) {
    // Non-browser or same-origin callers omitting Origin
    return true;
  }

  try {
    const sourceUrl = new URL(origin || referer);
    if (!expectedHost) return true;
    return sourceUrl.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

export class AdminAuthManager {
  private filePath: string | null;
  private sessionsPath: string | null;
  private envPasscode: string | undefined;
  private record: AdminAuthRecord | null;
  private sessions = new Map<string, AdminSession>();

  constructor(
    filePath: string | null = path.resolve(process.cwd(), 'data', 'medsurge_admin.json'),
    envPasscode: string | undefined = process.env.ADMIN_PASSCODE
  ) {
    this.filePath = filePath;
    this.sessionsPath = filePath ? `${filePath}.sessions.json` : null;
    this.envPasscode = envPasscode && envPasscode.trim() ? envPasscode.trim() : undefined;
    this.record = this.load();
    this.loadSessions();
  }

  private load(): AdminAuthRecord | null {
    if (!this.filePath || !fs.existsSync(this.filePath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<AdminAuthRecord>;
      if (typeof parsed.passcodeHash === 'string' && parsed.passcodeHash.startsWith('scrypt:')) {
        return {
          passcodeHash: parsed.passcodeHash,
          claimedAt: parsed.claimedAt || new Date().toISOString(),
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private save(record: AdminAuthRecord): void {
    this.record = record;
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }

  private loadSessions(): void {
    if (!this.sessionsPath || !fs.existsSync(this.sessionsPath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.sessionsPath, 'utf-8')) as {
        sessions?: AdminSession[];
      };
      const nowMs = Date.now();
      if (Array.isArray(raw.sessions)) {
        for (const s of raw.sessions) {
          if (s && typeof s.token === 'string' && typeof s.expiresAt === 'number' && s.expiresAt > nowMs) {
            this.sessions.set(s.token, s);
          }
        }
      }
    } catch {
      /* ignore unreadable session store */
    }
  }

  private saveSessions(): void {
    if (!this.sessionsPath) return;
    try {
      const dir = path.dirname(this.sessionsPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${this.sessionsPath}.tmp`;
      fs.writeFileSync(
        tmp,
        JSON.stringify({ sessions: Array.from(this.sessions.values()) }, null, 2),
        'utf-8'
      );
      fs.renameSync(tmp, this.sessionsPath);
    } catch {
      /* ignore transient disk write error */
    }
  }

  private pruneSessions(nowMs = Date.now()): void {
    let removed = false;
    for (const [token, session] of this.sessions.entries()) {
      if (session.expiresAt <= nowMs) {
        this.sessions.delete(token);
        removed = true;
      }
    }
    if (removed) {
      this.saveSessions();
    }
  }

  public getStatus(): AdminAuthStatus {
    const envOverride = Boolean(this.envPasscode);
    const claimed = Boolean(this.record);
    return {
      configured: envOverride || claimed,
      claimed,
      envOverride,
    };
  }

  public claim(
    passcode: string,
    nowMs = Date.now()
  ): { ok: true; token: string; expiresAt: string } | { ok: false; status: number; error: string } {
    if (this.envPasscode || this.record) {
      return {
        ok: false,
        status: 409,
        error: 'Administrator passcode is already configured. Please sign in instead.',
      };
    }
    const clean = String(passcode || '').trim();
    if (clean.length < MIN_PASSCODE_LENGTH) {
      return {
        ok: false,
        status: 400,
        error: `Administrator passcode must be at least ${MIN_PASSCODE_LENGTH} characters.`,
      };
    }

    const nowIso = new Date(nowMs).toISOString();
    this.save({
      passcodeHash: hashScrypt(clean),
      claimedAt: nowIso,
      updatedAt: nowIso,
    });

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = nowMs + SESSION_TTL_MS;
    this.sessions.set(token, { token, createdAt: nowMs, expiresAt });
    this.saveSessions();
    return { ok: true, token, expiresAt: new Date(expiresAt).toISOString() };
  }

  public login(
    passcode: string,
    nowMs = Date.now()
  ): { ok: true; token: string; expiresAt: string } | { ok: false; status: number; error: string } {
    const status = this.getStatus();
    if (!status.configured) {
      return {
        ok: false,
        status: 409,
        error: 'Administrator access has not been claimed yet. Set up your admin passcode first.',
      };
    }
    const clean = String(passcode || '').trim();
    if (!clean) {
      return { ok: false, status: 401, error: 'Administrator passcode is required.' };
    }

    let valid = false;
    if (this.envPasscode) {
      valid = safeEqualStrings(clean, this.envPasscode);
    } else if (this.record) {
      valid = verifyScrypt(clean, this.record.passcodeHash);
    }

    if (!valid) {
      return { ok: false, status: 401, error: 'Invalid administrator passcode.' };
    }

    this.pruneSessions(nowMs);
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = nowMs + SESSION_TTL_MS;
    this.sessions.set(token, { token, createdAt: nowMs, expiresAt });
    this.saveSessions();
    return { ok: true, token, expiresAt: new Date(expiresAt).toISOString() };
  }

  public verifyToken(token: string | undefined | null, nowMs = Date.now()): boolean {
    const clean = String(token || '').trim();
    if (!clean) return false;
    this.pruneSessions(nowMs);
    const session = this.sessions.get(clean);
    if (!session) return false;
    if (session.expiresAt <= nowMs) {
      this.sessions.delete(clean);
      this.saveSessions();
      return false;
    }
    return true;
  }

  public revokeToken(token: string | undefined | null): void {
    const clean = String(token || '').trim();
    if (clean && this.sessions.delete(clean)) {
      this.saveSessions();
    }
  }

  public requireAdminMiddleware = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ): void => {
    const token = extractBearerToken(req);
    if (!this.verifyToken(token)) {
      res.status(401).json({
        error: 'Administrator authentication required.',
        authStatus: this.getStatus(),
      });
      return;
    }
    if (!verifySameOriginForCookieMutation(req)) {
      res.status(403).json({ error: 'Cross-origin administrator mutation rejected.' });
      return;
    }
    next();
  };
}
