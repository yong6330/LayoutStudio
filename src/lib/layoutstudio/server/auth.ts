import type { DatabaseSync } from 'node:sqlite';
import type { Cookies } from '@sveltejs/kit';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'ls_session';

const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;
const SCRYPT_KEYLEN = 64;
const DUMMY_SALT = '0000000000000000';

export interface AuthUser {
  id: string;
  username: string;
  createdAt: string;
}

export class AuthError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt' || !parts[1] || !parts[2]) {
    return false;
  }
  const actual = scryptSync(password, parts[1], SCRYPT_KEYLEN);
  const expected = Buffer.from(parts[2], 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

function createSession(db: DatabaseSync, userId: string): string {
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(hashSessionToken(token), userId, expiresAt, now.toISOString());
  return token;
}

/** Register a new user, enforce optional invite code, hash password with scrypt, and issue a session. */
export function registerUser(
  db: DatabaseSync,
  input: {
    username: string;
    password: string;
    inviteCode?: string;
    expectedInviteCode?: string;
  }
): { user: AuthUser; sessionToken: string } {
  const expectedInvite = (input.expectedInviteCode ?? process.env.INVITE_CODE ?? '').trim();
  if (expectedInvite) {
    const providedInvite = typeof input.inviteCode === 'string' ? input.inviteCode.trim() : '';
    if (!providedInvite || !safeStringEqual(providedInvite, expectedInvite)) {
      throw new AuthError(403, '초대 코드가 올바르지 않습니다.');
    }
  }

  const username = typeof input.username === 'string' ? input.username.trim() : '';
  if (username.length < 2 || username.length > 32) {
    throw new AuthError(400, '닉네임은 2자 이상 32자 이하로 입력해 주세요.');
  }
  if (/[\x00-\x1f\x7f]/.test(username)) {
    throw new AuthError(400, '닉네임에 사용할 수 없는 문자가 포함되어 있습니다.');
  }

  const password = input.password;
  if (typeof password !== 'string' || password.length < 6) {
    throw new AuthError(400, '비밀번호는 6자 이상이어야 합니다.');
  }
  if (password.length > 256) {
    throw new AuthError(400, '비밀번호는 256자 이하로 입력해 주세요.');
  }

  const usernameLower = username.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE username_lower = ?').get(usernameLower);
  if (existing) {
    throw new AuthError(409, '이미 사용 중인 닉네임입니다.');
  }

  const user: AuthUser = {
    id: randomUUID(),
    username,
    createdAt: new Date().toISOString(),
  };
  const passwordHash = hashPassword(password);

  db.exec('BEGIN');
  try {
    db.prepare(
      'INSERT INTO users (id, username, username_lower, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(user.id, user.username, usernameLower, passwordHash, user.createdAt);
    const sessionToken = createSession(db, user.id);
    db.exec('COMMIT');
    return { user, sessionToken };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore rollback error */
    }
    if (err instanceof Error && err.message.includes('UNIQUE constraint')) {
      throw new AuthError(409, '이미 사용 중인 닉네임입니다.');
    }
    throw err;
  }
}

/** Verify credentials (case-insensitive username) and create a new session token on success. */
export function loginUser(
  db: DatabaseSync,
  input: { username: string; password: string }
): { user: AuthUser; sessionToken: string } | null {
  if (typeof input.username !== 'string' || typeof input.password !== 'string') {
    return null;
  }
  const usernameLower = input.username.trim().toLowerCase();
  if (!usernameLower || input.password.length === 0 || input.password.length > 256) {
    return null;
  }

  const row = db
    .prepare('SELECT id, username, password_hash, created_at FROM users WHERE username_lower = ?')
    .get(usernameLower) as
    | { id: string; username: string; password_hash: string; created_at: string }
    | undefined;

  if (!row) {
    // Equalize work on missing accounts to avoid username enumeration by timing.
    scryptSync(input.password, DUMMY_SALT, SCRYPT_KEYLEN);
    return null;
  }

  if (!verifyPassword(input.password, row.password_hash)) {
    return null;
  }

  const sessionToken = createSession(db, row.id);
  return {
    user: { id: row.id, username: row.username, createdAt: row.created_at },
    sessionToken,
  };
}

/** Look up an active, non-expired session by raw token; expired rows are pruned. */
export function getUserBySessionToken(db: DatabaseSync, token: string): AuthUser | null {
  if (!token || typeof token !== 'string') return null;
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as { id: string; username: string; created_at: string; expires_at: string } | undefined;

  if (!row) return null;

  const expiresMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return { id: row.id, username: row.username, createdAt: row.created_at };
}

/** Delete a session by raw token. */
export function revokeSession(db: DatabaseSync, token: string): void {
  if (!token || typeof token !== 'string') return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(token));
}

export function isHttpsRequest(url: URL, request: Request): boolean {
  if (url.protocol === 'https:') return true;
  const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  return forwarded === 'https';
}

export function setSessionCookie(cookies: Cookies, token: string, isHttps: boolean): void {
  cookies.set(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(cookies: Cookies, isHttps: boolean): void {
  cookies.delete(SESSION_COOKIE, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
  });
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}
