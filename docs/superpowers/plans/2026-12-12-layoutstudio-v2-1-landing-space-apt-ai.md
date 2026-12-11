# LayoutStudio v2.1 Plan — Landing Page, SPACE Auth Gate, Apartment Search & AI Vectorization

**Goal:** Restore the ONE STUDIO `LayoutStudio SPACE` landing page at `/`, gate `/space` and `/editor` behind user signup/login, add instant Korean apartment-name search (`SQLite FTS5`) with per-complex vector floorplan storage, and integrate an MIT-licensed AI/CV floorplan-to-2D/3D auto-vectorizer (`Chunling1/OpenBIM-FloorPlan-AI` sidecar + pure-JS fallback).

**Architecture:**
- `/` renders the restored `v0.1-static-archive` LayoutStudio SPACE landing page with login/register modal and `"SPACE 시작하기"` CTA.
- `/space` (moved from `/`) and `/editor` enforce server-side (`+page.server.ts`) and client-side authentication, redirecting unauthenticated requests to `/?auth=login&next=<path>`. `/share/[token]` stays publicly viewable read-only (login required to clone).
- SQLite (`node:sqlite` WAL) gains `apartments`, `apartments_fts` (FTS5), and `apartment_floorplans` (vector-only, stripped via `stripBackgroundImagesForTemplate`), seeded with 150+ major Korean apartment complexes plus a CLI importer (`scripts/import-apartments-csv.mjs`) for the official `data.go.kr` CSV.
- `POST /api/layoutstudio/vectorize` converts uploaded floorplan images into editable `openPlan3D` wall/door/window/room JSON, delegating to `VECTORIZER_URL` (`vectorizer/server.py` powered by `Chunling1/OpenBIM-FloorPlan-AI` MIT + OpenCV on `onestudio` port `3001`) when configured and falling back cleanly to a pure-JS orthogonal wall extractor so vectorization works everywhere.

## Tasks

### Task 1: Restore `/` Landing Page & Auth-Gate `/space` + `/editor`
- Copy `v0.1-static-archive` assets (`assets/IMG_8847.png`, `assets/preview-image.png`, `styles/landing.css`) to `static/` and build `src/routes/+page.svelte` as the restored LayoutStudio SPACE v2 landing page with live login/signup modal & `"SPACE 시작하기"` / `"내 SPACE 열기"` CTA.
- Move `StartDashboard` to `src/routes/space/+page.svelte`.
- Add `src/routes/space/+page.server.ts` and `src/routes/editor/+page.server.ts`: when `!locals.user` (and not `?embed=1`), redirect `303` to `/?auth=login&next=<encodedPath>`.
- Update `TopBar.svelte`, `EditorCloudBar.svelte`, `StartDashboard.svelte`, `share/[token]/+page.svelte`, and `/about` links from `/` to `/space` where navigating to the workspace dashboard.
- Update & run `tests/interchange-ui.test.ts`, `tests/layoutstudio/start-and-share.spec.ts`, `tests/layoutstudio/mobile-editor.spec.ts`, `tests/layoutstudio/production-smoke.test.ts`.

### Task 2: Korean Apartment Search DB (SQLite FTS5) & Per-Complex Vector Floorplans API
- Extend `src/lib/layoutstudio/server/db.ts` with `apartments`, `apartments_fts` (FTS5), and `apartment_floorplans` tables + automatic idempotent seeding from `src/lib/layoutstudio/koreanApartmentsSeed.ts` (150+ major nationwide Korean complexes with real regions and area types).
- Add `src/lib/layoutstudio/server/apartments.ts` (`searchApartments`, `createApartment`, `getApartmentWithFloorplans`, `registerApartmentFloorplan`) enforcing `stripBackgroundImagesForTemplate` + `readProject` validation on every registered floorplan.
- Add API routes:
  - `GET / POST /api/layoutstudio/apartments`
  - `GET / POST /api/layoutstudio/apartments/[id]/floorplans`
- Add `scripts/import-apartments-csv.mjs` for bulk importing `data.go.kr` `전국공동주택표준데이터` CSVs (UTF-8 / EUC-KR).
- Test: `tests/layoutstudio/apartments.test.ts`.

### Task 3: AI Floorplan Image → 2D/3D Vectorizer API & `OpenBIM-FloorPlan-AI` (MIT) Sidecar
- Add pure-JS MIT image decoders (`pngjs`, `jpeg-js`) + `src/lib/layoutstudio/server/vectorizer.ts`:
  - `vectorizeFloorplanImage({ buffer, mime, targetWidthCm?, areaSqm?, name?, vectorizerUrl? })`: validates magic bytes & 15MB cap; tries `VECTORIZER_URL` sidecar if set, otherwise runs pure-JS dark-wall mask thresholding + horizontal/vertical run-length extraction + snapping → valid `openPlan3D` `Project` (walls, detected rooms, openings) verified by `readProject()`.
- Add `POST /api/layoutstudio/vectorize` (auth-gated).
- Add `vectorizer/server.py`, `vectorizer/requirements.txt`, `deploy/windows/install-vectorizer.ps1`, and record `Chunling1/OpenBIM-FloorPlan-AI` MIT notice in `THIRD_PARTY_NOTICES.md` and `/about`.
- Test: `tests/layoutstudio/vectorizer.test.ts` (generates synthetic PNG floorplan walls, asserts extracted `Project` passes `readProject()` with detected walls & enclosed room, plus sidecar delegation & fallback tests).

### Task 4: Apartment-Search-First `/space` UI, AI Vectorize Flow, & Register-to-Apartment
- Upgrade `StartDashboard.svelte` (`/space`) with **"우리 집 아파트 이름으로 도면 찾기"** hero search bar:
  - Debounced autocomplete hitting `GET /api/layoutstudio/apartments?q=...`.
  - Selecting a complex displays its address, area chips (`59㎡`, `74㎡`, `84㎡`, ...), any registered complex vector floorplans (1-click open), automatic standard Korean template fallback matched to the chosen area, 1-click **"도면 사진 → AI 자동 2D/3D 변환"** (`POST /api/layoutstudio/vectorize` → saves project + attaches image → opens `/editor`), and inline **"단지 직접 추가"**.
- Add **"이 아파트 도면으로 등록(벡터 전용)"** action in `EditorCloudBar.svelte` so users can register a refined/vectorized floorplan to an apartment complex & area type for instant reuse.
- Update & run Playwright E2E `tests/layoutstudio/start-and-share.spec.ts` and `tests/layoutstudio/mobile-editor.spec.ts` covering `/` landing → signup/login gate → `/space` apartment search → AI auto-vectorization → register to complex → re-search hit.

### Task 5: Full Verification, Git Push, & Live `onestudio` Deployment
- Run `NODE_ENV=production npm run build`, full `npm test`, `npm run check`, `oxlint`, `npx playwright test tests/layoutstudio/ --project=chromium`.
- Push `origin/main` (`yong6330/LayoutStudio`).
- Deploy to `onestudio` `D:\LayoutStudio`, install & start `LayoutStudioVectorizer` (Python 3.11 + OpenCV + `OpenBIM-FloorPlan-AI` MIT sidecar on `127.0.0.1:3001`), set `VECTORIZER_URL=http://127.0.0.1:3001/vectorize` in `D:\LayoutStudio\.env`, restart `LayoutStudioServer`, and verify `https://layoutstudio.onestudio.kr` live!
