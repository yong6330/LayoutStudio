# LayoutStudio v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade LayoutStudio into a self-hosted, mobile-friendly 2D/3D Korean apartment & furniture planner built on `laanlabs/openPlan3D` (MIT), deployed as a single Node.js + SQLite server on `onestudio` (`D:\LayoutStudio`) behind `onestudio.kr` Cloudflare Tunnel.

**Architecture:** Vendor `laanlabs/openPlan3D` (SvelteKit + Three.js + `@sveltejs/adapter-node`) as the core editor and isolate all LayoutStudio additions under `src/lib/layoutstudio/` and `src/routes/api/layoutstudio/`. Replace browser-only storage with a `node:sqlite` (WAL) backend implementing `openPlan3D`'s existing `DataStore` interface, paired with lightweight cookie auth, vector-only shared templates, Korean apartment/furniture presets, and a `< 768px` touch wrapper.

**Tech Stack:** SvelteKit 3 (`@sveltejs/adapter-node`), Svelte 5, TypeScript, Three.js, Tailwind CSS 4, Node.js 24+ built-in `node:sqlite` (`DatabaseSync`) & `node:crypto` (`scrypt`), Vitest, Playwright, Cloudflare Tunnel (`cloudflared`).

**Spec:** [docs/superpowers/specs/2026-12-11-layoutstudio-openplan3d-design.md](file:///Users/yongmacbookpro/Documents/ONESTUDIO/Layoutstudio/docs/superpowers/specs/2026-12-11-layoutstudio-openplan3d-design.md)

## Global Constraints

- Service name and GitHub repository name must both be unified to **`LayoutStudio`** (`yong6330/LayoutStudio`); preserve `v0.1.0-alpha` as a Git tag before replacing `main`.
- Permissive licenses only (MIT, Apache-2.0, ISC); preserve `laanlabs/openPlan3D`'s MIT `LICENSE` and copyright notice in `THIRD_PARTY_NOTICES.md` and UI legal info.
- Single-process deployment on Windows (`onestudio`, `D:\LayoutStudio`, data in `DATA_DIR` defaulting to `D:\LayoutStudio\data` in prod / `./data` in dev) with zero external DB server and zero native C++ build dependencies (use Node 24+ built-in `node:sqlite`).
- Default locale `'ko'`, default units metric (`mm`/`cm`); root `/` opens directly into the apartment/project picker (no marketing landing detour); ONE STUDIO legal/creator notices move to footer modals + `/about`.
- Audience is personal/small-group self-hosted: lightweight nickname + password (`scrypt`) HttpOnly/SameSite cookie auth with optional `INVITE_CODE` gate; share links (`/share/[token]`) are read-only + clone; community shared templates must strip all `backgroundImage` data (vector walls/rooms/openings only).
- Smartphone (`< 768px`) first-class scope: template/project selection, furniture placement/move/90° rotate/resize/delete/undo, 2D↔3D toggle, save/share; wall/opening CAD and 2-point image calibration remain desktop/tablet-focused.
- Out of scope for v2 MVP: `data.go.kr` public apartment API, private real-estate scraping, CRDT live collaboration, offline background sync queue, Firebase/OpenAI/MCP UI panels (hide unused upstream chrome).

## Review Focus

- **Stale concurrent edit across devices:** Saving a project with an outdated `expectedVersion` must return `409 Conflict` with the server's latest version and open the conflict dialog instead of silently overwriting newer edits. (Pinned in Task 3 & Task 4)
- **Oversized, spoofed, or path-traversal uploads:** Uploads >15MB, non-PNG/JPEG/WebP magic bytes (e.g. `.svg`/`.html` renamed `.png`), or traversal IDs (`../`) must be rejected (`400`/`413`) without writing outside `DATA_DIR/uploads`. (Pinned in Task 3)
- **Cross-user access & background image leakage on share:** Another user requesting `/api/layoutstudio/projects/:id` or `/api/layoutstudio/uploads/:id` gets `403`/`404`; publishing a community template strips every floor's `backgroundImage` so uploaded floorplan scans never leak publicly. (Pinned in Task 3 & Task 5)
- **Malformed legacy `v0.1.0-alpha` JSON import:** Missing `workspace`, invalid JSON, or non-positive mm measurements must fail with a clear Korean `Error` rather than producing `NaN` geometry. (Pinned in Task 4)
- **Narrow smartphone viewport (`390×844`) overflow & blocked controls:** Editor must have no horizontal overflow, bottom catalog sheet must open/place furniture by tap, and 90° rotate + 2D↔3D toggle must remain reachable. (Pinned in Task 7)

---

## File Structure

- **Core upstream base (minimal targeted edits only):**
  - `src/lib/i18n/index.ts` — default initial locale to `'ko'` when no saved preference exists.
  - `src/lib/stores/settings.ts` — default unit system to metric (`cm`/`mm`).
  - `src/lib/services/datastore.ts` — export active store switching cleanly to `createServerStore()` when running against LayoutStudio server.
  - `src/lib/utils/projectValidation.ts` — allow relative `/api/layoutstudio/uploads/<uuid>` URLs in `backgroundImage.dataUrl`.
  - `src/lib/utils/houseTemplates.ts` — register Korean apartment standard templates first in `houseTemplates`.
  - `src/routes/+page.svelte`, `src/routes/editor/+page.svelte`, `src/hooks.server.ts`, `src/app.html` — wire LayoutStudio start screen, auth session hook, mobile wrappers, and branding.
- **LayoutStudio isolated modules (`src/lib/layoutstudio/`):**
  - `server/db.ts` — `node:sqlite` (`DatabaseSync`) initialization, WAL mode, schema migrations (`users`, `sessions`, `projects`, `project_shares`, `shared_templates`, `uploads`).
  - `server/auth.ts` — `scrypt` password hashing/verification, session token creation/lookup/expiry, cookie helpers, `INVITE_CODE` validation.
  - `server/projects.ts` — owner-scoped project CRUD, thumbnails, optimistic-lock `version` checks.
  - `server/shares.ts` — share token creation, read-only lookup, clone-into-user-account.
  - `server/uploads.ts` — magic-byte MIME detection (`png/jpeg/webp`), 15MB cap, UUID file storage under `DATA_DIR/uploads`, owner/share-token access checks.
  - `server/templates.ts` — community template CRUD + `stripBackgroundImagesForTemplate()`.
  - `client/serverStore.ts` — `DataStore` implementation talking to `/api/layoutstudio/projects`, Base64→upload extraction, IndexedDB recovery draft, conflict error typing.
  - `client/legacyImport.ts` — `convertLegacyLayoutstudioJson()` (`v0.1.0-alpha` JSON → `openPlan3D` `Project`).
  - `client/touchGestures.ts` — pure 2-finger pinch-zoom / pan math helpers.
  - `koreanTemplates.ts` — 8 real-scale Korean residential floorplan templates (`23㎡`~`102㎡`).
  - `koreanFurniturePresets.ts` — curated Korean residential furniture/appliance presets mapped onto `openPlan3D` catalog IDs with real cm dimensions.
  - `components/` — `AuthModal.svelte`, `StartDashboard.svelte`, `KoreanPresetPicker.svelte`, `ConflictDialog.svelte`, `LegalFooter.svelte`, `MobileActionBar.svelte`, `MobileCatalogSheet.svelte`, `MobileSelectionBar.svelte`.
- **LayoutStudio routes (`src/routes/`):**
  - `api/layoutstudio/health/+server.ts`
  - `api/layoutstudio/auth/{register,login,logout,me}/+server.ts`
  - `api/layoutstudio/projects/{+server.ts,[id]/+server.ts,[id]/thumbnail/+server.ts}`
  - `api/layoutstudio/shares/{+server.ts,[token]/+server.ts,[token]/clone/+server.ts}`
  - `api/layoutstudio/templates/{+server.ts,[id]/+server.ts}`
  - `api/layoutstudio/uploads/{+server.ts,[id]/+server.ts}`
  - `share/[token]/+page.svelte`, `about/+page.svelte`
- **Deployment (`deploy/`):**
  - `deploy/windows/{install,update,backup-sqlite}.ps1`, `deploy/windows/cloudflared-ingress.example.yml`, `.env.example`, `deploy/README.md`.

---

### Task 1: Preserve `v0.1.0-alpha`, Rename Repo to `LayoutStudio`, & Integrate `openPlan3D` Base

**Files:**
- Modify: `THIRD_PARTY_NOTICES.md`, `docs/OPEN_SOURCE_NOTICES.md`
- Replace/Integrate root app with `laanlabs/openPlan3D` (`package.json`, `src/`, `static/`, `svelte.config.*`, `vite.config.*`, `tsconfig.json`, etc.) while keeping `docs/superpowers/`, `docs/PRIVACY_POLICY.md`, `docs/CREATOR_INFO.md`, `docs/USER_GUIDE.md`
- Modify: `src/lib/i18n/index.ts`, `src/lib/stores/settings.ts`, `src/app.html`, `src/lib/components/toolbar/TopBar.svelte`
- Test: `tests/layoutstudio/defaults.test.ts`

**Interfaces:**
- Consumes: `laanlabs/openPlan3D` upstream MIT repo (`main` snapshot)
- Produces: Bootable SvelteKit + Three.js workspace (`npm test`, `npm run build` pass), default locale `'ko'`, default unit `'metric'`, `LayoutStudio SPACE` page title & MIT attribution preserved.

- [ ] **Step 1: Tag `v0.1.0-alpha` and rename GitHub repo to `LayoutStudio`**

Run:
```bash
git tag -a v0.1.0-alpha -m "Archive LayoutStudio v0.1.0-alpha static release"
gh repo rename LayoutStudio --yes
git remote set-url origin https://github.com/yong6330/LayoutStudio.git
git push origin v0.1.0-alpha
```
Expected: Tag `v0.1.0-alpha` pushed and `git remote -v` points to `https://github.com/yong6330/LayoutStudio.git`.

- [ ] **Step 2: Vendor `laanlabs/openPlan3D` cleanly into repository**

Download a clean archive of `laanlabs/openPlan3D` (`main`, recording its exact commit SHA in `THIRD_PARTY_NOTICES.md`), remove legacy static v0.1 runtime files (`index.html`, `studio.html`, `src/app.js`, `styles/`, `config/`, `supabase/`), copy `openPlan3D` files into repo root while preserving `docs/superpowers/` and `docs/{CREATOR_INFO,OPEN_SOURCE_NOTICES,PRIVACY_POLICY,USER_GUIDE}.md`, copy `openPlan3D`'s `LICENSE` to `THIRD_PARTY_LICENSES/openPlan3D-MIT.txt`, and update `THIRD_PARTY_NOTICES.md` + `docs/OPEN_SOURCE_NOTICES.md` with `laanlabs/openPlan3D` MIT notice and commit SHA. Run `npm install`.

- [ ] **Step 3: Write failing test for Korean/metric defaults and branding**

Create `tests/layoutstudio/defaults.test.ts`:
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import { readFileSync } from 'node:fs';

describe('LayoutStudio defaults', () => {
  beforeEach(() => { localStorage.clear(); });

  it('defaults initial locale to ko when no saved preference exists', async () => {
    const { resolveInitialLocale } = await import('$lib/i18n');
    expect(resolveInitialLocale()).toBe('ko');
  });

  it('defaults unit setting to metric', async () => {
    const { projectSettings } = await import('$lib/stores/settings');
    expect(get(projectSettings).units).toBe('metric');
  });

  it('brands app.html as LayoutStudio SPACE and preserves openPlan3D MIT notice', () => {
    expect(readFileSync('src/app.html', 'utf8')).toContain('LayoutStudio');
    expect(readFileSync('THIRD_PARTY_NOTICES.md', 'utf8')).toContain('laanlabs/openPlan3D');
    expect(readFileSync('THIRD_PARTY_LICENSES/openPlan3D-MIT.txt', 'utf8')).toContain('MIT');
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run tests/layoutstudio/defaults.test.ts`
Expected: FAIL (`resolveInitialLocale` missing / locale `'en'` / `LayoutStudio` title missing).

- [ ] **Step 5: Apply Korean/metric defaults, branding, and hide unused external AI/Firebase/MCP chrome**

- Export `resolveInitialLocale(): Locale` in `src/lib/i18n/index.ts` returning saved `o3d_locale` if valid, else `'ko'`, and initialize `preference` / `loadLocale('ko')` accordingly.
- Ensure `src/lib/stores/settings.ts` defaults `units` to `'metric'`.
- Update `src/app.html` (`<html lang="ko">`, `<title>LayoutStudio SPACE</title>`) and brand header text in `TopBar.svelte` to `LayoutStudio`.
- Gate unused upstream Firebase/OpenAI/MCP toolbar triggers behind `PUBLIC_ENABLE_UPSTREAM_INTEGRATIONS === 'true'` (default hidden).

- [ ] **Step 6: Verify tests and production build pass**

Run: `npx vitest run tests/layoutstudio/defaults.test.ts && npm run build`
Expected: PASS and `build/index.js` emitted cleanly.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: integrate openPlan3D MIT base with Korean defaults and LayoutStudio branding"
```

---

### Task 2: SQLite Database (`node:sqlite` WAL) & Lightweight Auth/Session API

**Files:**
- Create: `src/lib/layoutstudio/server/db.ts`
- Create: `src/lib/layoutstudio/server/auth.ts`
- Create: `src/routes/api/layoutstudio/auth/register/+server.ts`
- Create: `src/routes/api/layoutstudio/auth/login/+server.ts`
- Create: `src/routes/api/layoutstudio/auth/logout/+server.ts`
- Create: `src/routes/api/layoutstudio/auth/me/+server.ts`
- Create: `src/routes/api/layoutstudio/health/+server.ts`
- Modify: `src/hooks.server.ts`, `src/app.d.ts`
- Test: `tests/layoutstudio/db-and-auth.test.ts`

**Interfaces:**
- Consumes: Node built-ins `node:sqlite`, `node:crypto`, `node:fs`, `node:path`; env vars `DATA_DIR` (default `./data`), `INVITE_CODE` (optional).
- Produces:
  - `getDb(dataDir?: string): DatabaseSync` & `closeDb(): void` in `server/db.ts`
  - `registerUser(db, { username, password, inviteCode?, expectedInviteCode? }): { user: AuthUser; sessionToken: string }`
  - `loginUser(db, { username, password }): { user: AuthUser; sessionToken: string } | null`
  - `getUserBySessionToken(db, token: string): AuthUser | null`
  - `revokeSession(db, token: string): void`
  - `SESSION_COOKIE = 'ls_session'`, `AuthUser = { id: string; username: string; createdAt: string }`
  - `event.locals.user: AuthUser | null` populated in `src/hooks.server.ts`

- [ ] **Step 1: Write failing tests for SQLite schema, WAL mode, `scrypt` auth, invite code gate, and session lifecycle**

Create `tests/layoutstudio/db-and-auth.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getDb, closeDb } from '$lib/layoutstudio/server/db';
import { registerUser, loginUser, getUserBySessionToken, revokeSession } from '$lib/layoutstudio/server/auth';

describe('SQLite DB & Auth', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ls-db-')); });
  afterEach(() => { closeDb(); rmSync(dir, { recursive: true, force: true }); });

  it('initializes WAL mode and all required tables', () => {
    const db = getDb(dir);
    const mode = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
    expect(mode.journal_mode.toLowerCase()).toBe('wal');
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[];
    expect(tables.map(t => t.name)).toEqual(expect.arrayContaining([
      'users', 'sessions', 'projects', 'project_shares', 'shared_templates', 'uploads',
    ]));
  });

  it('enforces INVITE_CODE when configured and hashes password with scrypt', () => {
    const db = getDb(dir);
    expect(() => registerUser(db, { username: 'yong', password: 'password123', inviteCode: 'wrong', expectedInviteCode: 'FAMILY2026' })).toThrow(/초대/);
    const { user, sessionToken } = registerUser(db, { username: 'yong', password: 'password123', inviteCode: 'FAMILY2026', expectedInviteCode: 'FAMILY2026' });
    expect(user.username).toBe('yong');
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string };
    expect(row.password_hash).not.toContain('password123');
    expect(getUserBySessionToken(db, sessionToken)?.id).toBe(user.id);
    expect(loginUser(db, { username: 'yong', password: 'wrong' })).toBeNull();
    expect(loginUser(db, { username: 'yong', password: 'password123' })?.user.id).toBe(user.id);
    revokeSession(db, sessionToken);
    expect(getUserBySessionToken(db, sessionToken)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/layoutstudio/db-and-auth.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `server/db.ts`, `server/auth.ts`, auth routes, `/api/layoutstudio/health`, and session hook**

- `server/db.ts`: open `<dataDir>/layoutstudio.db` via `DatabaseSync`, enable `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`, create tables `users`, `sessions`, `projects` (with `version INTEGER NOT NULL DEFAULT 1`, `thumbnail TEXT`, `data_json TEXT`), `project_shares` (`token PRIMARY KEY`, `project_id`), `shared_templates`, `uploads` (`id PRIMARY KEY`, `owner_id`, `project_id`, `mime`, `size_bytes`, `filename`). Ensure `<dataDir>/uploads` directory exists.
- `server/auth.ts`: validate username (`2..32` chars, trimmed, case-insensitive unique) and password (`>= 6` chars), hash with `crypto.scryptSync` + 16-byte random salt, verify with `crypto.timingSafeEqual`, store SHA-256 hashed session token with 30-day expiry.
- Wire `src/routes/api/layoutstudio/auth/{register,login,logout,me}/+server.ts` with HttpOnly, SameSite=Lax, Secure (when HTTPS) cookies, `src/routes/api/layoutstudio/health/+server.ts` (`{ ok: true, db: 'ok', timestamp }`), and `src/hooks.server.ts` setting `event.locals.user`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/layoutstudio/db-and-auth.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/layoutstudio/server/ src/routes/api/layoutstudio/ src/hooks.server.ts src/app.d.ts tests/layoutstudio/db-and-auth.test.ts
git commit -m "feat: add SQLite WAL persistence, scrypt session auth, and health endpoint"
```

---

### Task 3: Owner-Scoped Projects API (Optimistic Lock), Share Links, & Secured Uploads

**Files:**
- Create: `src/lib/layoutstudio/server/projects.ts`
- Create: `src/lib/layoutstudio/server/shares.ts`
- Create: `src/lib/layoutstudio/server/uploads.ts`
- Create: `src/routes/api/layoutstudio/projects/+server.ts`
- Create: `src/routes/api/layoutstudio/projects/[id]/+server.ts`
- Create: `src/routes/api/layoutstudio/projects/[id]/thumbnail/+server.ts`
- Create: `src/routes/api/layoutstudio/shares/+server.ts`
- Create: `src/routes/api/layoutstudio/shares/[token]/+server.ts`
- Create: `src/routes/api/layoutstudio/shares/[token]/clone/+server.ts`
- Create: `src/routes/api/layoutstudio/uploads/+server.ts`
- Create: `src/routes/api/layoutstudio/uploads/[id]/+server.ts`
- Test: `tests/layoutstudio/projects-shares-uploads.test.ts`

**Interfaces:**
- Consumes: `getDb` from `server/db.ts`, `AuthUser` from `server/auth.ts`.
- Produces:
  - `listProjects(db, ownerId): ProjectSummary[]`
  - `getProjectForOwner(db, ownerId, id): StoredProject | null`
  - `upsertProject(db, ownerId, { id, name, data, expectedVersion?: number | null, force?: boolean }): { version: number; updatedAt: string }` (throws `VersionConflictError(serverVersion, serverUpdatedAt)` when `expectedVersion` mismatches and `!force`)
  - `deleteProjectForOwner(db, ownerId, id): boolean`
  - `saveThumbnailForOwner(db, ownerId, id, dataUrl): void`
  - `createShareLink(db, ownerId, projectId): { token: string }`
  - `getSharedProject(db, token): { projectId: string; name: string; data: unknown; ownerName: string } | null`
  - `cloneSharedProject(db, targetOwnerId, token): StoredProject` (also clones referenced upload metadata/files so deleting original never breaks the clone)
  - `saveUpload(db, dataDir, ownerId, { projectId, buffer: Uint8Array, declaredMime: string }): { id: string; url: string; mime: string; sizeBytes: number }`
  - `readAuthorizedUpload(db, dataDir, id, { userId?: string | null; shareToken?: string | null }): { buffer: Uint8Array; mime: string } | null`

- [ ] **Step 1: Write failing tests covering CRUD, 409 version conflict, cross-user denial, share clone isolation, and upload security**

Create `tests/layoutstudio/projects-shares-uploads.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getDb, closeDb } from '$lib/layoutstudio/server/db';
import { registerUser } from '$lib/layoutstudio/server/auth';
import { upsertProject, getProjectForOwner, VersionConflictError } from '$lib/layoutstudio/server/projects';
import { createShareLink, getSharedProject, cloneSharedProject } from '$lib/layoutstudio/server/shares';
import { saveUpload, readAuthorizedUpload, MAX_UPLOAD_BYTES } from '$lib/layoutstudio/server/uploads';

const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe('Projects, Shares, and Secured Uploads', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ls-proj-')); });
  afterEach(() => { closeDb(); rmSync(dir, { recursive: true, force: true }); });

  it('rejects stale expectedVersion with VersionConflictError and blocks cross-user reads', () => {
    const db = getDb(dir);
    const alice = registerUser(db, { username: 'alice', password: 'password1' }).user;
    const bob = registerUser(db, { username: 'bob', password: 'password2' }).user;
    const v1 = upsertProject(db, alice.id, { id: 'p1', name: '84A', data: { id: 'p1' }, expectedVersion: null });
    expect(v1.version).toBe(1);
    const v2 = upsertProject(db, alice.id, { id: 'p1', name: '84A-edit', data: { id: 'p1' }, expectedVersion: 1 });
    expect(v2.version).toBe(2);
    expect(() => upsertProject(db, alice.id, { id: 'p1', name: 'stale', data: { id: 'p1' }, expectedVersion: 1 })).toThrow(VersionConflictError);
    expect(getProjectForOwner(db, bob.id, 'p1')).toBeNull();
  });

  it('validates upload magic bytes, 15MB cap, traversal IDs, and owner/share authorization', () => {
    const db = getDb(dir);
    const alice = registerUser(db, { username: 'alice', password: 'password1' }).user;
    const bob = registerUser(db, { username: 'bob', password: 'password2' }).user;
    upsertProject(db, alice.id, { id: 'p1', name: '집', data: { id: 'p1' }, expectedVersion: null });

    const svgBytes = new TextEncoder().encode('<svg><script>alert(1)</script></svg>');
    expect(() => saveUpload(db, dir, alice.id, { projectId: 'p1', buffer: svgBytes, declaredMime: 'image/png' })).toThrow(/이미지/);
    expect(() => saveUpload(db, dir, alice.id, { projectId: 'p1', buffer: new Uint8Array(MAX_UPLOAD_BYTES + 1), declaredMime: 'image/png' })).toThrow(/용량/);

    const saved = saveUpload(db, dir, alice.id, { projectId: 'p1', buffer: PNG_HEADER, declaredMime: 'image/png' });
    expect(saved.url).toMatch(/^\/api\/layoutstudio\/uploads\/[0-9a-f-]+$/);
    expect(readAuthorizedUpload(db, dir, saved.id, { userId: alice.id })?.mime).toBe('image/png');
    expect(readAuthorizedUpload(db, dir, saved.id, { userId: bob.id })).toBeNull();
    expect(readAuthorizedUpload(db, dir, '../layoutstudio.db', { userId: alice.id })).toBeNull();

    const { token } = createShareLink(db, alice.id, 'p1');
    expect(getSharedProject(db, token)?.name).toBe('집');
    expect(readAuthorizedUpload(db, dir, saved.id, { shareToken: token })?.mime).toBe('image/png');

    const cloned = cloneSharedProject(db, bob.id, token);
    expect(cloned.id).not.toBe('p1');
    expect(getProjectForOwner(db, bob.id, cloned.id)?.name).toContain('집');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/layoutstudio/projects-shares-uploads.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `server/projects.ts`, `server/shares.ts`, `server/uploads.ts`, and API routes**

- Implement magic-byte sniffing for PNG (`89 50 4E 47`), JPEG (`FF D8 FF`), and WebP (`52 49 46 46 ... 57 45 42 50`), strict `MAX_UPLOAD_BYTES = 15 * 1024 * 1024`, UUID-only regex check on `id`, and `Cache-Control: private, max-age=3600` + `X-Content-Type-Options: nosniff` on upload responses.
- Return `401` when unauthenticated on mutating routes, `404`/`403` when project is not owned, `409` JSON `{ error: 'conflict', serverVersion, serverUpdatedAt }` on `VersionConflictError`, and `413` on oversized uploads.
- When cloning a shared project that references `/api/layoutstudio/uploads/<id>`, copy the upload file to a new UUID owned by `targetOwnerId` and rewrite the URL inside the cloned project JSON.
- `saveUpload` verifies `projectId` belongs to `ownerId` (callers create/save the project record before uploading a floorplan image for it).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/layoutstudio/projects-shares-uploads.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/layoutstudio/server/ src/routes/api/layoutstudio/ tests/layoutstudio/projects-shares-uploads.test.ts
git commit -m "feat: add owner-scoped projects API, optimistic locking, share links, and secured uploads"
```

---

### Task 4: `createServerStore()` Adapter, IndexedDB Recovery Draft, & Legacy v0.1 JSON Importer

**Files:**
- Create: `src/lib/layoutstudio/client/serverStore.ts`
- Create: `src/lib/layoutstudio/client/legacyImport.ts`
- Create: `src/lib/layoutstudio/components/ConflictDialog.svelte`
- Modify: `src/lib/services/datastore.ts`, `src/lib/utils/projectValidation.ts`
- Test: `tests/layoutstudio/server-store.test.ts`, `tests/layoutstudio/legacy-import.test.ts`

**Interfaces:**
- Consumes: `DataStore`, `ProjectConflictError` from `$lib/services/datastore`, `/api/layoutstudio/{projects,uploads}` endpoints, `Project` from `$lib/models/types`.
- Produces:
  - `createServerStore(options?: { fetchImpl?: typeof fetch; draftStorage?: Storage }): DataStore & { forceSave(project: Project): Promise<void>; getRecoveryDraft(id: string): Project | null; clearRecoveryDraft(id: string): void }`
  - `isLegacyLayoutstudioJson(raw: unknown): boolean`
  - `convertLegacyLayoutstudioJson(raw: unknown): Project` (converts mm → cm, builds perimeter room walls + `backgroundImage` + mapped `FurnitureItem[]` with exact cm dimensions)

- [ ] **Step 1: Write failing tests for `createServerStore` (version tracking, conflict, Base64 offload, offline draft recovery) and `convertLegacyLayoutstudioJson`**

Create `tests/layoutstudio/server-store.test.ts` asserting:
- `load(id)` caches `version`; subsequent `save(project)` sends `expectedVersion` and extracts any `data:image/*` `backgroundImage.dataUrl` via `POST /api/layoutstudio/uploads` before saving JSON.
- `409` response throws `ProjectConflictError` (preserving `serverVersion`).
- Network error (`fetch` rejects) writes the unsaved project into recovery draft storage so `getRecoveryDraft(id)` returns it intact.

Create `tests/layoutstudio/legacy-import.test.ts` asserting:
- Valid `v0.1.0-alpha` JSON (`service: 'Layoutstudio'`, `workspace.widthMm: 6000, heightMm: 4400`, `referenceImage.dataUrl`, 2 placements in mm) converts to a `Project` with 4 perimeter walls (`600cm × 440cm`), `backgroundImage.dataUrl` preserved, and 2 `FurnitureItem`s with `width = widthMm / 10`, `depth = depthMm / 10`, `rotation` preserved.
- Malformed/missing `workspace` or `widthMm <= 0` throws a Korean `Error` with no `NaN` output.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/layoutstudio/server-store.test.ts tests/layoutstudio/legacy-import.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `serverStore.ts`, `legacyImport.ts`, `ConflictDialog.svelte`, and wire `datastore.ts` / `projectValidation.ts`**

- In `src/lib/utils/projectValidation.ts`, allow `backgroundImage.dataUrl` starting with `/api/layoutstudio/uploads/` (plus optional `?share=` query) in addition to `data:image/`.
- In `src/lib/services/datastore.ts`, route `localStore` through `createServerStore()` when authenticated, falling back cleanly to browser IndexedDB when unauthenticated/embedded.
- In `ConflictDialog.svelte`, provide the three actions: **최신 버전 불러오기**, **사본으로 저장**, **현재 내용으로 덮어쓰기**.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/layoutstudio/server-store.test.ts tests/layoutstudio/legacy-import.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/layoutstudio/ src/lib/services/datastore.ts src/lib/utils/projectValidation.ts tests/layoutstudio/
git commit -m "feat: add server DataStore adapter, conflict recovery, and v0.1 JSON importer"
```

---

### Task 5: Korean Apartment Templates (8 Standard Floorplans), Vector-Only Shared Templates, & Korean Furniture Presets

**Files:**
- Create: `src/lib/layoutstudio/koreanTemplates.ts`
- Create: `src/lib/layoutstudio/koreanFurniturePresets.ts`
- Create: `src/lib/layoutstudio/server/templates.ts`
- Create: `src/routes/api/layoutstudio/templates/+server.ts`
- Create: `src/routes/api/layoutstudio/templates/[id]/+server.ts`
- Modify: `src/lib/utils/houseTemplates.ts`
- Test: `tests/layoutstudio/korean-templates.test.ts`, `tests/layoutstudio/shared-templates.test.ts`

**Interfaces:**
- Consumes: `HouseTemplate` pattern from `src/lib/utils/houseTemplates.ts`, `furnitureCatalog` from `src/lib/utils/furnitureCatalog.ts`, `getDb` from `server/db.ts`.
- Produces:
  - `koreanApartmentTemplates: KoreanApartmentTemplate[]` (8 templates: `kr_studio_23`, `kr_officetel_40`, `kr_apt_59_3bay`, `kr_apt_59_tower`, `kr_apt_74_4bay`, `kr_apt_84_4bay`, `kr_apt_84_tower`, `kr_apt_102_4bay`; each with `areaSqm`, `pyeong`, `bayLabel`, `summaryKo`, `create(): Project`)
  - `koreanFurniturePresets: KoreanFurniturePreset[]` (at least 18 everyday Korean items: 싱글/슈퍼싱글/퀸/킹 침대, 3인/4인 소파, 1200/1600 책상, 양문형/키친핏 냉장고, 워시타워, 식탁 4인/6인, 붙박이장/옷장, 거실장, 서랍장, 책장, 식기세척기 — each referencing a valid `furnitureCatalog` `catalogId` with exact Korean cm `width`/`depth`/`height`)
  - `stripBackgroundImagesForTemplate(project: Project): Project`
  - `publishSharedTemplate(db, ownerId, { name, areaSqm?, description?, project }): SharedTemplateRecord`
  - `listSharedTemplates(db): SharedTemplateSummary[]`, `getSharedTemplate(db, id): SharedTemplateRecord | null`, `deleteSharedTemplate(db, ownerId, id): boolean`

- [ ] **Step 1: Write failing tests for Korean templates, Korean furniture catalog integrity, and background-image stripping**

Create `tests/layoutstudio/korean-templates.test.ts` asserting:
- All 8 Korean apartment templates produce valid `Project`s with non-empty `walls`, `rooms`, `doors`, `windows`, all door/window `position` strictly within `(0, 1)` and fitting inside their wall length, and Korean room names (거실, 안방, 주방 등).
- Every item in `koreanFurniturePresets` references an existing `catalogId` in `furnitureCatalog` and has positive cm dimensions (`width`, `depth`, `height`).

Create `tests/layoutstudio/shared-templates.test.ts` asserting:
- `publishSharedTemplate()` strips `backgroundImage` from every floor in `project.floors` (including multi-floor projects) before storing in SQLite, leaving walls/doors/windows/rooms intact.
- Non-owner cannot delete another user's shared template.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/layoutstudio/korean-templates.test.ts tests/layoutstudio/shared-templates.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement Korean templates, Korean furniture presets, and vector-only shared templates API**

- Build the 8 Korean residential floorplans in `koreanTemplates.ts` using cm coordinates and `openPlan3D` wall/opening conventions, and prepend them in `src/lib/utils/houseTemplates.ts`.
- Curate `koreanFurniturePresets.ts` with real Korean standard sizes (e.g., 슈퍼싱글 `110×200×50`, 퀸 `150×200×50`, 킹 `160×200×50`, 양문형 냉장고 `91×74×178`, 키친핏 냉장고 `91×68×185`, 워시타워 `70×77×189`, 책상 1200 `120×60×72`, 책상 1600 `160×70×72`).
- Implement `stripBackgroundImagesForTemplate` (deep-clones `floors` removing `backgroundImage` and stripping `customEntourage` data URLs if any) and wire `/api/layoutstudio/templates` routes.

- [ ] **Step 4: Run tests including upstream `house-template-layout.test.ts`**

Run: `npx vitest run tests/layoutstudio/korean-templates.test.ts tests/layoutstudio/shared-templates.test.ts tests/house-template-layout.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/layoutstudio/ src/lib/utils/houseTemplates.ts src/routes/api/layoutstudio/templates/ tests/layoutstudio/
git commit -m "feat: add Korean apartment templates, furniture presets, and vector-only shared templates"
```

---

### Task 6: Start Screen (`/`), Auth Modal, Share Preview (`/share/[token]`), & Legal/About (`/about`)

**Files:**
- Create: `src/lib/layoutstudio/components/AuthModal.svelte`
- Create: `src/lib/layoutstudio/components/StartDashboard.svelte`
- Create: `src/lib/layoutstudio/components/LegalFooter.svelte`
- Create: `src/routes/share/[token]/+page.svelte`
- Create: `src/routes/about/+page.svelte`
- Modify: `src/routes/+page.svelte`, `src/routes/editor/+page.svelte`
- Test: `tests/layoutstudio/start-and-share.spec.ts`

**Interfaces:**
- Consumes: `koreanApartmentTemplates`, `/api/layoutstudio/{auth,projects,shares,templates}`, `convertLegacyLayoutstudioJson`, `ConflictDialog.svelte`.
- Produces:
  - Root `/` renders `StartDashboard` directly: Korean apartment template grid, My Projects list (synced when logged in, with login/register trigger), Vector Shared Templates gallery, "내 도면 이미지로 시작" file upload, "v0.1 JSON 가져오기" button, and `LegalFooter`.
  - `/share/[token]` renders read-only 2D/3D preview (`viewOnly` store) + **"내 프로젝트로 복제하기"** CTA (prompting `AuthModal` if logged out, then cloning and navigating to `/editor?id=<newId>`).
  - `/about` displays ONE STUDIO creator info, Privacy Policy, User Guide, and `openPlan3D` MIT attribution.

- [ ] **Step 1: Write failing Playwright E2E test for `/`, auth + template creation, `/share/[token]` clone, and `/about`**

Create `tests/layoutstudio/start-and-share.spec.ts`:
- Opens `/` → asserts Korean apartment template `"84㎡ 4Bay 판상형"` is immediately visible (no landing page redirect).
- Registers a test user via UI `AuthModal`, clicks `"84㎡ 4Bay 판상형"`, verifies navigation to `/editor` with canvas rendered.
- Creates a share link, opens `/share/<token>` in a fresh browser context, asserts read-only banner + `"내 프로젝트로 복제하기"` button is visible.
- Opens `/about` → asserts `"ONE STUDIO"`, `"LayoutStudio"`, and `"openPlan3D"` MIT attribution render.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx playwright test tests/layoutstudio/start-and-share.spec.ts`
Expected: FAIL (missing Korean apartment picker / `/about` / `/share/[token]`).

- [ ] **Step 3: Implement `AuthModal.svelte`, `StartDashboard.svelte`, `LegalFooter.svelte`, `/share/[token]`, `/about`, and wire `+page.svelte` + `editor/+page.svelte`**

- Wire share button + "공유 템플릿으로 공개(배경 이미지 자동 제외)" action in `editor/+page.svelte` top bar, plus `ConflictDialog` handler on `ProjectConflictError`.
- Keep "내 도면 이미지로 시작" flow 1-click: create an empty 1-floor project first (`POST /api/layoutstudio/projects`), upload the image with that `projectId` (`POST /api/layoutstudio/uploads`), attach its URL to `backgroundImage.dataUrl`, save, and open `/editor` with `BackgroundFitBar` active.

- [ ] **Step 4: Run Playwright test to verify it passes**

Run: `npx playwright test tests/layoutstudio/start-and-share.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/layoutstudio/components/ src/routes/ tests/layoutstudio/start-and-share.spec.ts
git commit -m "feat: add apartment-first start screen, auth modal, share clone view, and about page"
```

---

### Task 7: Mobile & Tablet Touch UX (`< 768px`)

**Files:**
- Create: `src/lib/layoutstudio/client/touchGestures.ts`
- Create: `src/lib/layoutstudio/components/MobileActionBar.svelte`
- Create: `src/lib/layoutstudio/components/MobileCatalogSheet.svelte`
- Create: `src/lib/layoutstudio/components/MobileSelectionBar.svelte`
- Modify: `src/routes/editor/+page.svelte`, `src/lib/components/sidebar/objects/ObjectsPanel.svelte`, `src/lib/components/editor/FloorPlanCanvas.svelte` (minimal touch pinch/pan hook delegating to `touchGestures.ts`)
- Test: `tests/layoutstudio/touch-gestures.test.ts`, `tests/layoutstudio/mobile-editor.spec.ts`

**Interfaces:**
- Consumes: `koreanFurniturePresets`, `furnitureCatalog`, `project` store, `undo`/`redo`, 2D↔3D view state in `editor/+page.svelte`.
- Produces:
  - `computePinchTransform(prev: [TouchPt, TouchPt], next: [TouchPt, TouchPt]): { scaleRatio: number; deltaX: number; deltaY: number; midpoint: TouchPt }`
  - `MobileActionBar` (`가구 추가`, `2D/3D 전환`, `실행취소`, `저장 상태`)
  - `MobileCatalogSheet` (Bottom Sheet with tabs: `한국 주거 추천` / `전체 가구` + search; tapping an item places it at viewport center in 2D and closes sheet)
  - `MobileSelectionBar` (floating bar when furniture selected on `< 768px`: `90° 회전`, `크기(W×D×H)`, `복제`, `삭제`)

- [ ] **Step 1: Write failing unit & Playwright mobile viewport tests**

Create `tests/layoutstudio/touch-gestures.test.ts` asserting `computePinchTransform` calculates `scaleRatio = 2` when finger distance doubles, midpoint shift accurately, and clamps degenerate zero-distance input safely (`scaleRatio = 1`).

Create `tests/layoutstudio/mobile-editor.spec.ts` (`viewport: { width: 390, height: 844 }`, `hasTouch: true`):
- Opens a Korean apartment template into `/editor`.
- Asserts `document.documentElement.scrollWidth <= 390` (no horizontal overflow).
- Taps `가구 추가`, taps `"퀸 침대"` in `MobileCatalogSheet`, asserts furniture item added & `MobileSelectionBar` appears.
- Taps `90° 회전` button, asserts item rotation changes by 90°.
- Taps `3D` toggle in `MobileActionBar`, asserts 3D viewer canvas becomes visible, then taps `2D` to return.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/layoutstudio/touch-gestures.test.ts && npx playwright test tests/layoutstudio/mobile-editor.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `touchGestures.ts`, mobile components, Korean preset section in desktop `ObjectsPanel`, and `< 768px` responsive editor layout**

- Hide desktop fixed sidebars below `768px` and mount `MobileActionBar`, `MobileCatalogSheet`, and `MobileSelectionBar`.
- Add a clean "한국 주거 추천" quick section at the top of `ObjectsPanel.svelte` so desktop/tablet users get the same Korean presets too.
- Wire 2-finger pinch zoom/pan in `FloorPlanCanvas.svelte` via `computePinchTransform` without disturbing desktop mouse/wheel behavior.

- [ ] **Step 4: Run unit + mobile Playwright tests**

Run: `npx vitest run tests/layoutstudio/touch-gestures.test.ts && npx playwright test tests/layoutstudio/mobile-editor.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/layoutstudio/ src/routes/editor/+page.svelte src/lib/components/ tests/layoutstudio/
git commit -m "feat: add mobile touch bottom-sheet UX, selection bar, and pinch-zoom gestures"
```

---

### Task 8: `onestudio` Windows PC (`D:\LayoutStudio`) & `onestudio.kr` Cloudflare Tunnel Deployment Kit

**Files:**
- Create: `.env.example`
- Create: `deploy/windows/install.ps1`
- Create: `deploy/windows/update.ps1`
- Create: `deploy/windows/backup-sqlite.ps1`
- Create: `deploy/windows/cloudflared-ingress.example.yml`
- Create: `deploy/README.md`
- Modify: `README.md`
- Test: `tests/layoutstudio/production-smoke.test.ts`

**Interfaces:**
- Consumes: Built Node server `build/index.js`, `/api/layoutstudio/health`, env vars `ORIGIN`, `PORT`, `HOST`, `DATA_DIR`, `BODY_SIZE_LIMIT`, `INVITE_CODE`.
- Produces: Verified production Node server startup + reproducible Windows deployment & daily SQLite backup kit for `D:\LayoutStudio` behind `layout.onestudio.kr`.

- [ ] **Step 1: Write failing production smoke test**

Create `tests/layoutstudio/production-smoke.test.ts`:
- Spawns `node build/index.js` with `PORT` on an ephemeral free port, `HOST=127.0.0.1`, `DATA_DIR=<tempDir>`, `ORIGIN=https://layout.onestudio.kr`.
- Polls `GET /api/layoutstudio/health` until `200`, asserts `{ ok: true, db: 'ok' }`.
- Fetches `GET /` and asserts `200` with `LayoutStudio` in HTML; terminates child process cleanly in `afterAll`.

- [ ] **Step 2: Create `.env.example`, Windows PowerShell scripts, `cloudflared` ingress template, and updated `README.md`**

- `.env.example`: `HOST=127.0.0.1`, `PORT=3000`, `ORIGIN=https://layout.onestudio.kr`, `DATA_DIR=D:\LayoutStudio\data`, `BODY_SIZE_LIMIT=20M`, `INVITE_CODE=`.
- `deploy/windows/install.ps1`: checks Node >= 24, clones/builds into `D:\LayoutStudio`, creates `D:\LayoutStudio\data`, loads `.env`, registers a Windows Scheduled Task (run at startup with restart-on-failure) so no third-party service manager is required.
- `deploy/windows/update.ps1`: pulls `origin/main`, runs `npm ci && npm run build`, restarts the LayoutStudio task, verifies `http://127.0.0.1:$PORT/api/layoutstudio/health`.
- `deploy/windows/backup-sqlite.ps1`: runs a one-line Node `node:sqlite` `backup()` into `D:\LayoutStudio\backups\layoutstudio-YYYYMMDD.db` and prunes backups older than 14 days (safe while WAL server is live).
- `deploy/windows/cloudflared-ingress.example.yml` + `deploy/README.md`: exact instructions for both **appending `hostname: layout.onestudio.kr` to an existing `cloudflared` tunnel** and **creating a new tunnel + DNS CNAME on `onestudio.kr`**.
- Update `README.md` for LayoutStudio v2 (`openPlan3D` MIT credit, features, local dev, `onestudio` deployment link).

- [ ] **Step 3: Build production bundle and run full verification suite**

Run:
```bash
npm run build && npx vitest run tests/layoutstudio/ && npx playwright test tests/layoutstudio/
```
Expected: All LayoutStudio unit, API, production smoke, and Playwright E2E/mobile tests PASS.

- [ ] **Step 4: Commit & push to `origin/main` (`yong6330/LayoutStudio`)**

```bash
git add .env.example deploy/ README.md tests/layoutstudio/production-smoke.test.ts
git commit -m "chore: add Windows D:\LayoutStudio and Cloudflare Tunnel deployment kit"
```
