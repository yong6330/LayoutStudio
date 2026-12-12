import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { getDb, closeDb } from '$lib/layoutstudio/server/db';
import { registerUser } from '$lib/layoutstudio/server/auth';
import {
  LAYOUTSTUDIO_NOTICES,
  formatNoticeDate,
  personalizeNoticeText,
  splitNoticeParagraphLines,
} from '$lib/layoutstudio/notices';
import {
  dismissPopupNotice,
  getPendingPopupNotices,
  listPublicNotices,
} from '$lib/layoutstudio/server/notices';
import { GET as listNoticesGet } from '../../src/routes/api/layoutstudio/notices/+server';
import { GET as pendingNoticesGet } from '../../src/routes/api/layoutstudio/notices/pending/+server';
import { POST as dismissNoticePost } from '../../src/routes/api/layoutstudio/notices/[id]/dismiss/+server';

describe('Notices data, account-scoped popup queue, and API endpoints', () => {
  let dir: string;
  const prevDataDir = process.env.DATA_DIR;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ls-notices-'));
    process.env.DATA_DIR = dir;
  });

  afterEach(() => {
    closeDb();
    rmSync(dir, { recursive: true, force: true });
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
  });

  it('references existing screenshot image files under static/ for every notice block', () => {
    const imageBlocks = LAYOUTSTUDIO_NOTICES.flatMap((notice) =>
      notice.blocks.filter((block) => Boolean(block.image))
    );
    expect(imageBlocks.length).toBe(7);

    for (const block of imageBlocks) {
      const relativePath = block.image!.replace(/^\/+/, '');
      const fullPath = resolve(process.cwd(), 'static', relativePath);
      expect(existsSync(fullPath), `Missing image asset: ${fullPath}`).toBe(true);
      expect(statSync(fullPath).size, `Empty image asset: ${fullPath}`).toBeGreaterThan(10_000);
    }
  });

  it('creates notice_dismissals table and orders public & pending popup notices correctly', () => {
    const db = getDb(dir);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as {
      name: string;
    }[];
    expect(tables.map((t) => t.name)).toContain('notice_dismissals');

    const { user: alice } = registerUser(db, {
      nickname: '앨리스',
      email: 'alice@example.com',
      password: 'password123',
      agreedTerms: true,
      agreedPrivacy: true,
    });

    const publicList = listPublicNotices();
    expect(publicList.map((n) => n.id)).toEqual([
      'major-update-v2-20261213',
      'install-guide-20261213',
    ]);

    const pending = getPendingPopupNotices(db, alice.id);
    // popup:true unified major update included; popup:false install guide excluded
    expect(pending.map((n) => n.id)).toEqual(['major-update-v2-20261213']);
    expect(pending.some((n) => n.id === 'install-guide-20261213')).toBe(false);

    // Multi-popup ordering returns oldest publishedAt first
    const multiPopup = getPendingPopupNotices(db, alice.id, [
      { ...LAYOUTSTUDIO_NOTICES[0], id: 'newer-popup', publishedAt: '2026-12-13T03:00:00+09:00', popup: true },
      { ...LAYOUTSTUDIO_NOTICES[0], id: 'older-popup', publishedAt: '2026-12-12T03:00:00+09:00', popup: true },
      { ...LAYOUTSTUDIO_NOTICES[1], id: 'non-popup', popup: false },
    ]);
    expect(multiPopup.map((n) => n.id)).toEqual(['older-popup', 'newer-popup']);

    // Same publishedAt tie-break follows LearnStudio: higher array index (earlier entry) comes first
    const tied = getPendingPopupNotices(db, alice.id, [
      { ...LAYOUTSTUDIO_NOTICES[0], id: 'newer-entry', publishedAt: '2026-12-13T00:00:00+09:00' },
      { ...LAYOUTSTUDIO_NOTICES[1], id: 'older-entry', publishedAt: '2026-12-13T00:00:00+09:00', popup: true },
    ]);
    expect(tied.map((n) => n.id)).toEqual(['older-entry', 'newer-entry']);
  });

  it('persists dismissals per user and revision, and re-shows when revision bumps', () => {
    const db = getDb(dir);
    const { user: alice } = registerUser(db, {
      nickname: '앨리스',
      email: 'alice@example.com',
      password: 'password123',
      agreedTerms: true,
      agreedPrivacy: true,
    });
    const { user: bob } = registerUser(db, {
      nickname: '보브',
      email: 'bob@example.com',
      password: 'password123',
      agreedTerms: true,
      agreedPrivacy: true,
    });

    expect(dismissPopupNotice(db, alice.id, 'unknown-id')).toBe(false);
    expect(dismissPopupNotice(db, alice.id, 'major-update-v2-20261213')).toBe(true);
    // Idempotent repeat dismiss succeeds cleanly
    expect(dismissPopupNotice(db, alice.id, 'major-update-v2-20261213')).toBe(true);

    // Alice has dismissed the popup; Bob still sees it
    expect(getPendingPopupNotices(db, alice.id).map((n) => n.id)).toEqual([]);
    expect(getPendingPopupNotices(db, bob.id).map((n) => n.id)).toEqual([
      'major-update-v2-20261213',
    ]);

    // Bumping revision re-queues the notice for Alice
    const bumpedNotices = LAYOUTSTUDIO_NOTICES.map((item) =>
      item.id === 'major-update-v2-20261213' ? { ...item, revision: '2' } : item
    );
    expect(getPendingPopupNotices(db, alice.id, bumpedNotices).map((n) => n.id)).toEqual([
      'major-update-v2-20261213',
    ]);
  });

  it('personalizes @USERNAME, splits emphasis segments safely, and formats Seoul dates', () => {
    expect(personalizeNoticeText('안녕 @USERNAME님', '석희')).toBe('안녕 석희님');
    expect(personalizeNoticeText('안녕 @USERNAME님', null)).toBe('안녕 회원님');

    const lines = splitNoticeParagraphLines(
      '안녕하세요! @USERNAME님\n전국 46,000+ 아파트 단지 검색을 시작하세요.',
      '홍길동',
      ['홍길동님', '46,000+ 아파트 단지 검색']
    );
    expect(lines).toEqual([
      [
        { text: '안녕하세요! ', emphasized: false },
        { text: '홍길동님', emphasized: true },
      ],
      [
        { text: '전국 ', emphasized: false },
        { text: '46,000+ 아파트 단지 검색', emphasized: true },
        { text: '을 시작하세요.', emphasized: false },
      ],
    ]);

    expect(formatNoticeDate('2026-12-13T03:00:00+09:00', true)).toBe('2026.12.13');
    expect(formatNoticeDate('2026-12-13T03:00:00+09:00', false)).toBe('2026년 12월 13일 03:00');
  });

  it('enforces auth and 404 semantics on /api/layoutstudio/notices endpoints', async () => {
    const db = getDb(dir);
    const { user: alice } = registerUser(db, {
      nickname: '앨리스',
      email: 'alice@example.com',
      password: 'password123',
      agreedTerms: true,
      agreedPrivacy: true,
    });

    // Public list works without auth
    const listRes = await listNoticesGet({} as Parameters<typeof listNoticesGet>[0]);
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('cache-control')).toBe('no-store');
    const listBody = (await listRes.json()) as { notices: Array<{ id: string }> };
    expect(listBody.notices.map((n) => n.id)).toEqual([
      'major-update-v2-20261213',
      'install-guide-20261213',
    ]);

    // Pending requires authentication
    const unauthPending = await pendingNoticesGet({
      locals: { user: null },
    } as Parameters<typeof pendingNoticesGet>[0]);
    expect(unauthPending.status).toBe(401);

    // Dismiss requires authentication
    const unauthDismiss = await dismissNoticePost({
      params: { id: 'major-update-v2-20261213' },
      locals: { user: null },
    } as Parameters<typeof dismissNoticePost>[0]);
    expect(unauthDismiss.status).toBe(401);

    // Authenticated pending returns the unified popup notice
    const authPending = await pendingNoticesGet({
      locals: { user: alice },
    } as Parameters<typeof pendingNoticesGet>[0]);
    expect(authPending.status).toBe(200);
    expect(authPending.headers.get('cache-control')).toBe('no-store');
    const authPendingBody = (await authPending.json()) as { notices: Array<{ id: string }> };
    expect(authPendingBody.notices.map((n) => n.id)).toEqual([
      'major-update-v2-20261213',
    ]);

    // Unknown notice ID returns 404
    const missingDismiss = await dismissNoticePost({
      params: { id: 'non-existent-notice' },
      locals: { user: alice },
    } as Parameters<typeof dismissNoticePost>[0]);
    expect(missingDismiss.status).toBe(404);

    // Dismissing valid notice succeeds and updates pending queue
    const okDismiss = await dismissNoticePost({
      params: { id: 'major-update-v2-20261213' },
      locals: { user: alice },
    } as Parameters<typeof dismissNoticePost>[0]);
    expect(okDismiss.status).toBe(200);
    expect(await okDismiss.json()).toEqual({ ok: true });

    const afterDismiss = await pendingNoticesGet({
      locals: { user: alice },
    } as Parameters<typeof pendingNoticesGet>[0]);
    const afterBody = (await afterDismiss.json()) as { notices: Array<{ id: string }> };
    expect(afterBody.notices.map((n) => n.id)).toEqual([]);
  });
});
