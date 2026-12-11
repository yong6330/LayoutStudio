import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Cookies, RequestEvent } from '@sveltejs/kit';

vi.mock('$app/env/public', () => ({ PUBLIC_EMBED_ALLOWED_ORIGINS: undefined }));

import { getDb, closeDb } from '$lib/layoutstudio/server/db';
import {
  SESSION_COOKIE,
  registerUser,
  loginUser,
  getUserBySessionToken,
  revokeSession,
} from '$lib/layoutstudio/server/auth';
import { GET as healthGet } from '../../src/routes/api/layoutstudio/health/+server';
import { POST as registerPost } from '../../src/routes/api/layoutstudio/auth/register/+server';
import { POST as loginPost } from '../../src/routes/api/layoutstudio/auth/login/+server';
import { POST as logoutPost } from '../../src/routes/api/layoutstudio/auth/logout/+server';
import { GET as meGet } from '../../src/routes/api/layoutstudio/auth/me/+server';
import { handle } from '../../src/hooks.server';

interface RecordedCookie {
  value: string;
  options?: Record<string, unknown>;
  deleted?: boolean;
}

function createMockCookies(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const ops: Record<string, RecordedCookie> = {};

  const cookies: Cookies = {
    get: (name) => store.get(name),
    getAll: () => [...store.entries()].map(([name, value]) => ({ name, value })),
    set: (name, value, options) => {
      store.set(name, value);
      ops[name] = { value, options: options as Record<string, unknown> };
    },
    delete: (name, options) => {
      store.delete(name);
      ops[name] = { value: '', options: options as Record<string, unknown>, deleted: true };
    },
    parse: () => {
      throw new Error('not implemented');
    },
    serialize: (name, value) => `${name}=${value}`,
  };

  return { cookies, ops, store };
}

describe('SQLite DB & Auth', () => {
  let dir: string;
  const prevDataDir = process.env.DATA_DIR;
  const prevInviteCode = process.env.INVITE_CODE;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ls-db-'));
    process.env.DATA_DIR = dir;
    delete process.env.INVITE_CODE;
  });

  afterEach(() => {
    closeDb();
    rmSync(dir, { recursive: true, force: true });
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    if (prevInviteCode === undefined) delete process.env.INVITE_CODE;
    else process.env.INVITE_CODE = prevInviteCode;
  });

  it('initializes WAL mode and all required tables', () => {
    const db = getDb(dir);
    const mode = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
    expect(mode.journal_mode.toLowerCase()).toBe('wal');
    const fk = db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number };
    expect(fk.foreign_keys).toBe(1);
    expect(existsSync(join(dir, 'uploads'))).toBe(true);

    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[];
    expect(tables.map((t) => t.name)).toEqual(
      expect.arrayContaining(['users', 'sessions', 'projects', 'project_shares', 'shared_templates', 'uploads'])
    );
  });

  it('enforces INVITE_CODE when configured and hashes password with scrypt', () => {
    const db = getDb(dir);
    expect(() =>
      registerUser(db, {
        username: 'yong',
        password: 'password123',
        inviteCode: 'wrong',
        expectedInviteCode: 'FAMILY2026',
      })
    ).toThrow(/초대/);

    const { user, sessionToken } = registerUser(db, {
      username: 'yong',
      password: 'password123',
      inviteCode: 'FAMILY2026',
      expectedInviteCode: 'FAMILY2026',
    });
    expect(user.username).toBe('yong');

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string };
    expect(row.password_hash).not.toContain('password123');
    expect(getUserBySessionToken(db, sessionToken)?.id).toBe(user.id);
    expect(loginUser(db, { username: 'yong', password: 'wrong' })).toBeNull();
    expect(loginUser(db, { username: 'yong', password: 'password123' })?.user.id).toBe(user.id);

    revokeSession(db, sessionToken);
    expect(getUserBySessionToken(db, sessionToken)).toBeNull();
  });

  it('rejects duplicate usernames case-insensitively and validates username/password length', () => {
    const db = getDb(dir);
    const { user } = registerUser(db, { username: 'YongStudio', password: 'password123' });
    expect(user.username).toBe('YongStudio');

    expect(() => registerUser(db, { username: 'yongstudio', password: 'password123' })).toThrow(/이미/);
    expect(() => registerUser(db, { username: '  YONGSTUDIO  ', password: 'password123' })).toThrow(/이미/);
    expect(() => registerUser(db, { username: 'a', password: 'password123' })).toThrow();
    expect(() => registerUser(db, { username: 'a'.repeat(33), password: 'password123' })).toThrow();
    expect(() => registerUser(db, { username: 'validuser', password: '12345' })).toThrow();

    expect(loginUser(db, { username: 'YONGSTUDIO', password: 'password123' })?.user.id).toBe(user.id);
  });

  it('stores hashed session tokens and rejects expired or invalid tokens', () => {
    const db = getDb(dir);
    const { user, sessionToken } = registerUser(db, { username: 'alice', password: 'password123' });

    const sessionRows = db.prepare('SELECT token_hash FROM sessions WHERE user_id = ?').all(user.id) as {
      token_hash: string;
    }[];
    expect(sessionRows).toHaveLength(1);
    expect(sessionRows[0].token_hash).not.toBe(sessionToken);
    expect(sessionRows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);

    expect(getUserBySessionToken(db, '')).toBeNull();
    expect(getUserBySessionToken(db, `${sessionToken}tampered`)).toBeNull();

    // Force session expiration in the past and verify lookup rejects & prunes it
    db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(
      new Date(Date.now() - 1000).toISOString(),
      sessionRows[0].token_hash
    );
    expect(getUserBySessionToken(db, sessionToken)).toBeNull();
    const remaining = db.prepare('SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?').get(user.id) as {
      cnt: number;
    };
    expect(remaining.cnt).toBe(0);
  });

  it('serves /api/layoutstudio/health and auth API endpoints with secure cookie flags and hook locals', async () => {
    const healthRes = await healthGet({} as Parameters<typeof healthGet>[0]);
    expect(healthRes.status).toBe(200);
    const healthBody = await healthRes.json();
    expect(healthBody.ok).toBe(true);
    expect(healthBody.db).toBe('ok');
    expect(Number.isNaN(Date.parse(healthBody.timestamp))).toBe(false);

    process.env.INVITE_CODE = 'SECRET2026';

    // 1. Register fails with wrong invite code
    const badInviteCookies = createMockCookies();
    const badInviteRes = await registerPost({
      request: new Request('http://127.0.0.1:3000/api/layoutstudio/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'minji', password: 'password123', inviteCode: 'nope' }),
      }),
      url: new URL('http://127.0.0.1:3000/api/layoutstudio/auth/register'),
      cookies: badInviteCookies.cookies,
    } as Parameters<typeof registerPost>[0]);
    expect(badInviteRes.status).toBe(403);
    expect(badInviteCookies.ops[SESSION_COOKIE]).toBeUndefined();

    // 2. Register succeeds over HTTPS and sets Secure + HttpOnly + SameSite=Lax cookie
    const regCookies = createMockCookies();
    const regRes = await registerPost({
      request: new Request('https://layout.onestudio.kr/api/layoutstudio/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'minji', password: 'password123', inviteCode: 'SECRET2026' }),
      }),
      url: new URL('https://layout.onestudio.kr/api/layoutstudio/auth/register'),
      cookies: regCookies.cookies,
    } as Parameters<typeof registerPost>[0]);
    expect(regRes.status).toBe(201);
    const regBody = await regRes.json();
    expect(regBody.user.username).toBe('minji');
    expect(regCookies.ops[SESSION_COOKIE].options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      path: '/',
    });
    const issuedToken = regCookies.ops[SESSION_COOKIE].value;

    // 3. Hook resolves event.locals.user from ls_session cookie
    const hookCookies = createMockCookies({ [SESSION_COOKIE]: issuedToken });
    const hookLocals = {} as App.Locals;
    const hookRes = await handle({
      event: {
        cookies: hookCookies.cookies,
        locals: hookLocals,
        url: new URL('https://layout.onestudio.kr/api/layoutstudio/auth/me'),
        request: new Request('https://layout.onestudio.kr/api/layoutstudio/auth/me'),
      } as unknown as RequestEvent,
      resolve: async (ev) => {
        return await meGet({ locals: ev.locals } as Parameters<typeof meGet>[0]);
      },
    });
    expect(hookRes.status).toBe(200);
    expect(await hookRes.json()).toEqual({
      user: regBody.user,
      inviteRequired: true,
    });

    // 4. Logout revokes session and clears cookie
    const logoutCookies = createMockCookies({ [SESSION_COOKIE]: issuedToken });
    const logoutRes = await logoutPost({
      request: new Request('http://127.0.0.1:3000/api/layoutstudio/auth/logout', { method: 'POST' }),
      url: new URL('http://127.0.0.1:3000/api/layoutstudio/auth/logout'),
      cookies: logoutCookies.cookies,
    } as Parameters<typeof logoutPost>[0]);
    expect(logoutRes.status).toBe(200);
    expect(logoutCookies.ops[SESSION_COOKIE].deleted).toBe(true);
    expect(getUserBySessionToken(getDb(dir), issuedToken)).toBeNull();

    // 5. Login over HTTP sets secure: false and returns 401 on wrong password
    const badLoginRes = await loginPost({
      request: new Request('http://127.0.0.1:3000/api/layoutstudio/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'minji', password: 'wrong' }),
      }),
      url: new URL('http://127.0.0.1:3000/api/layoutstudio/auth/login'),
      cookies: createMockCookies().cookies,
    } as Parameters<typeof loginPost>[0]);
    expect(badLoginRes.status).toBe(401);

    const loginCookies = createMockCookies();
    const okLoginRes = await loginPost({
      request: new Request('http://127.0.0.1:3000/api/layoutstudio/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'minji', password: 'password123' }),
      }),
      url: new URL('http://127.0.0.1:3000/api/layoutstudio/auth/login'),
      cookies: loginCookies.cookies,
    } as Parameters<typeof loginPost>[0]);
    expect(okLoginRes.status).toBe(200);
    expect(loginCookies.ops[SESSION_COOKIE].options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
    });
  });

  it('returns 503 from /api/layoutstudio/health when DATA_DIR is unwritable even after DB is cached', async () => {
    const okRes = await healthGet({} as Parameters<typeof healthGet>[0]);
    expect(okRes.status).toBe(200);

    const uploadsDir = join(dir, 'uploads');
    if (process.getuid?.() !== 0) {
      chmodSync(uploadsDir, 0o555);
      try {
        const roRes = await healthGet({} as Parameters<typeof healthGet>[0]);
        expect(roRes.status).toBe(503);
        const roBody = await roRes.json();
        expect(roBody).toMatchObject({ ok: false, db: 'error' });
      } finally {
        chmodSync(uploadsDir, 0o755);
      }
    }

    // Also verify missing uploads directory on a cached singleton fails closed with 503
    rmSync(uploadsDir, { recursive: true, force: true });
    const missingRes = await healthGet({} as Parameters<typeof healthGet>[0]);
    expect(missingRes.status).toBe(503);
    expect(await missingRes.json()).toMatchObject({ ok: false, db: 'error' });
  });

  it('falls back to event.locals.user = null in hooks.server.ts when DB lookup fails', async () => {
    closeDb();
    const fileAsDir = join(dir, 'not-a-directory');
    writeFileSync(fileAsDir, 'occupied');
    process.env.DATA_DIR = fileAsDir;

    const hookCookies = createMockCookies({ [SESSION_COOKIE]: 'some-session-token' });
    const hookLocals = {} as App.Locals;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await handle({
      event: {
        cookies: hookCookies.cookies,
        locals: hookLocals,
        url: new URL('http://127.0.0.1:3000/api/layoutstudio/health'),
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/health'),
      } as unknown as RequestEvent,
      resolve: async (ev) => {
        expect(ev.locals.user).toBeNull();
        return await healthGet({} as Parameters<typeof healthGet>[0]);
      },
    });

    expect(hookLocals.user).toBeNull();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ ok: false, db: 'error' });
    expect(errorSpy).toHaveBeenCalledOnce();
  });

  it('always clears session cookie in logout even when DB revocation fails, and closes DB handle if schema init fails', async () => {
    closeDb();
    const fileAsDir = join(dir, 'not-a-directory');
    writeFileSync(fileAsDir, 'occupied');
    process.env.DATA_DIR = fileAsDir;

    const logoutCookies = createMockCookies({ [SESSION_COOKIE]: 'stale-session-token' });
    await expect(
      logoutPost({
        request: new Request('https://layout.onestudio.kr/api/layoutstudio/auth/logout', { method: 'POST' }),
        url: new URL('https://layout.onestudio.kr/api/layoutstudio/auth/logout'),
        cookies: logoutCookies.cookies,
      } as Parameters<typeof logoutPost>[0])
    ).rejects.toThrow();
    expect(logoutCookies.ops[SESSION_COOKIE]).toMatchObject({
      deleted: true,
      options: { path: '/', httpOnly: true, sameSite: 'lax', secure: true },
    });

    // Corrupt SQLite file causes SCHEMA_SQL exec to fail; instance must close cleanly without poisoning singleton
    const corruptDir = join(dir, 'corrupt-db-dir');
    const validDir = join(dir, 'valid-db-dir');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(corruptDir, { recursive: true });
    writeFileSync(join(corruptDir, 'layoutstudio.db'), 'not a valid sqlite file');
    expect(() => getDb(corruptDir)).toThrow();
    expect(() => getDb(validDir)).not.toThrow();
    expect(getDb(validDir).prepare('PRAGMA busy_timeout').get()).toEqual({ timeout: 5000 });
  });
});
