import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Project } from '$lib/models/types';
import { getDb, closeDb, seedApartmentsIfEmpty } from '$lib/layoutstudio/server/db';
import { registerUser, type AuthUser } from '$lib/layoutstudio/server/auth';
import { KOREAN_APARTMENTS_SEED } from '$lib/layoutstudio/koreanApartmentsSeed';
import {
  ApartmentError,
  createApartment,
  deleteApartmentFloorplan,
  getApartmentWithFloorplans,
  matchStandardTemplateForArea,
  registerApartmentFloorplan,
  searchApartments,
} from '$lib/layoutstudio/server/apartments';
import {
  GET as apartmentsGet,
  POST as apartmentsPost,
} from '../../src/routes/api/layoutstudio/apartments/+server';
import {
  GET as floorplansGet,
  POST as floorplansPost,
} from '../../src/routes/api/layoutstudio/apartments/[id]/floorplans/+server';
import { DELETE as floorplanDelete } from '../../src/routes/api/layoutstudio/apartments/[id]/floorplans/[floorplanId]/+server';

function routeEvent<T>(event: {
  request?: Request;
  url?: URL;
  params?: Record<string, string>;
  user?: AuthUser | null;
}): T {
  return {
    request: event.request ?? new Request('http://127.0.0.1:3000/'),
    url: event.url ?? new URL(event.request?.url ?? 'http://127.0.0.1:3000/'),
    params: event.params ?? {},
    locals: { user: event.user ?? null },
  } as unknown as T;
}

function makeProjectWithBackgroundAndPhotos(): Project {
  return {
    id: 'apt-proj-1',
    name: '래미안 원베일리 84A',
    floors: [
      {
        id: 'f1',
        name: '1층',
        level: 0,
        walls: [
          {
            id: 'w1',
            start: { x: 0, y: 0 },
            end: { x: 1200, y: 0 },
            thickness: 15,
            height: 240,
            color: '#444444',
            details: { note: '거실 외벽', photos: ['assets/secret-wall.png'] },
          },
          { id: 'w2', start: { x: 1200, y: 0 }, end: { x: 1200, y: 700 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w3', start: { x: 1200, y: 700 }, end: { x: 0, y: 700 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w4', start: { x: 0, y: 700 }, end: { x: 0, y: 0 }, thickness: 15, height: 240, color: '#444444' },
        ],
        rooms: [
          {
            id: 'r1',
            name: '거실',
            walls: ['w1', 'w2', 'w3', 'w4'],
            floorTexture: 'light-oak',
            area: 84,
            details: { roomType: 'livingRoom', note: '4Bay 판상형', photos: ['assets/living.jpg'] },
          },
        ],
        doors: [
          {
            id: 'd1',
            wallId: 'w3',
            position: 0.5,
            width: 95,
            height: 210,
            type: 'single',
            swingDirection: 'left',
            flipSide: false,
          },
        ],
        windows: [
          { id: 'win1', wallId: 'w1', position: 0.5, width: 220, height: 150, sillHeight: 70, type: 'sliding' },
        ],
        furniture: [
          {
            id: 'fur1',
            catalogId: 'sofa',
            position: { x: 400, y: 200 },
            rotation: 0,
            scale: { x: 1, y: 1, z: 1 },
            details: { note: '소파', photos: ['assets/sofa.jpg'] },
          },
        ],
        stairs: [],
        columns: [],
        backgroundImage: {
          dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
          position: { x: 0, y: 0 },
          scale: 1,
          opacity: 0.5,
          rotation: 0,
          locked: true,
        },
        guides: [],
        measurements: [],
        annotations: [],
        textAnnotations: [],
        groups: [],
        entourage: [
          { id: 'e-custom', defId: 'custom-scan', position: { x: 100, y: 100 }, width: 50, rotation: 0 },
          { id: 'e-built', defId: 'person-standing', position: { x: 200, y: 200 }, width: 50, rotation: 0 },
        ],
      },
      {
        id: 'f2',
        name: '다락/복층',
        level: 1,
        walls: [
          { id: 'w21', start: { x: 0, y: 0 }, end: { x: 500, y: 0 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w22', start: { x: 500, y: 0 }, end: { x: 500, y: 400 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w23', start: { x: 500, y: 400 }, end: { x: 0, y: 400 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w24', start: { x: 0, y: 400 }, end: { x: 0, y: 0 }, thickness: 15, height: 240, color: '#444444' },
        ],
        rooms: [{ id: 'r2', name: '서재', walls: ['w21', 'w22', 'w23', 'w24'], floorTexture: 'light-oak', area: 20 }],
        doors: [],
        windows: [],
        furniture: [],
        stairs: [],
        columns: [],
        backgroundImage: {
          dataUrl: '/api/layoutstudio/uploads/11111111-1111-4111-8111-111111111111',
          position: { x: 10, y: 10 },
          scale: 0.9,
          opacity: 0.4,
          rotation: 0,
          locked: false,
        },
        guides: [],
        measurements: [],
        annotations: [],
        textAnnotations: [],
        groups: [],
      },
    ],
    activeFloorId: 'f1',
    createdAt: new Date('2026-12-12T00:00:00Z'),
    updatedAt: new Date('2026-12-12T00:00:00Z'),
    customEntourage: [
      { id: 'custom-scan', name: '민감 도면 원본', dataUrl: 'data:image/png;base64,TOPSECRET', aspect: 1 },
    ],
  };
}

describe('Korean Apartment Search & Vector Floorplans', () => {
  let dir: string;
  const prevDataDir = process.env.DATA_DIR;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ls-apt-'));
    process.env.DATA_DIR = dir;
  });

  afterEach(() => {
    closeDb();
    rmSync(dir, { recursive: true, force: true });
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
  });

  it('auto-seeds at least 150 real Korean complexes on fresh DB with working FTS5 and idempotency', () => {
    expect(KOREAN_APARTMENTS_SEED.length).toBeGreaterThanOrEqual(150);
    const seedIds = new Set(KOREAN_APARTMENTS_SEED.map((a) => a.id));
    expect(seedIds.size).toBe(KOREAN_APARTMENTS_SEED.length);

    const db = getDb(dir);
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM apartments').get() as { cnt: number };
    expect(countRow.cnt).toBeGreaterThanOrEqual(150);

    // FTS5 virtual table and integrity check work cleanly
    expect(() =>
      db.prepare("INSERT INTO apartments_fts(apartments_fts) VALUES ('integrity-check')").run()
    ).not.toThrow();

    // Idempotent second call leaves row count identical
    seedApartmentsIfEmpty(db);
    const afterRow = db.prepare('SELECT COUNT(*) AS cnt FROM apartments').get() as { cnt: number };
    expect(afterRow.cnt).toBe(countRow.cnt);
  });

  it('supports Korean prefix, mid-word substring, multi-token, space-insensitive, and area queries', () => {
    const db = getDb(dir);

    const popular = searchApartments(db, { query: '', limit: 5 });
    expect(popular).toHaveLength(5);
    expect(popular[0].households).toBeGreaterThan(3000);

    const raemian = searchApartments(db, { query: '래미안', limit: 20 });
    expect(raemian.some((a) => a.complexName === '래미안 원베일리')).toBe(true);

    // Mid-word Korean substring must still match even though FTS5 unicode61 only indexes word prefixes
    const bailey = searchApartments(db, { query: '베일리' });
    expect(bailey.map((a) => a.complexName)).toContain('래미안 원베일리');

    const wonjuTheSharp = searchApartments(db, { query: '원주 더샵' });
    expect(wonjuTheSharp.some((a) => a.complexName.includes('원주 더샵 센트럴파크'))).toBe(true);

    const banpoRaemian = searchApartments(db, { query: '반포 래미안' });
    expect(banpoRaemian.some((a) => a.complexName === '래미안 원베일리')).toBe(true);

    const helio = searchApartments(db, { query: '헬리오시티' });
    expect(helio[0]?.complexName).toBe('헬리오시티');

    const compact = searchApartments(db, { query: '래미안원베일리' });
    expect(compact[0]?.complexName).toBe('래미안 원베일리');

    const area84 = searchApartments(db, { query: '84', limit: 10 });
    expect(area84.length).toBeGreaterThan(0);
    expect(area84.every((a) => a.areaTypes.some((t) => t.includes('84')))).toBe(true);
  });

  it('maps any areaSqm cleanly to the closest standard Korean template ID', () => {
    expect(matchStandardTemplateForArea(23)).toBe('kr_studio_23');
    expect(matchStandardTemplateForArea(40)).toBe('kr_officetel_40');
    expect(matchStandardTemplateForArea(59)).toBe('kr_apt_59_3bay');
    expect(matchStandardTemplateForArea(74)).toBe('kr_apt_74_4bay');
    expect(matchStandardTemplateForArea(84)).toBe('kr_apt_84_4bay');
    expect(matchStandardTemplateForArea(84.97)).toBe('kr_apt_84_4bay');
    expect(matchStandardTemplateForArea(102)).toBe('kr_apt_102_4bay');
    expect(matchStandardTemplateForArea(120)).toBe('kr_apt_102_4bay');
  });

  it('strips images on floorplan registration, rejects malformed projects, updates counts, and enforces owner delete', () => {
    const db = getDb(dir);
    const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password1', agreedTerms: true, agreedPrivacy: true }).user;
    const bob = registerUser(db, { nickname: 'bob', email: 'bob@example.com', password: 'password2', agreedTerms: true, agreedPrivacy: true }).user;

    const targetApt = searchApartments(db, { query: '래미안 원베일리' })[0];
    expect(targetApt.floorplanCount).toBe(0);

    // Rejects malformed project with 400 ApartmentError
    expect(() =>
      registerApartmentFloorplan(db, alice.id, targetApt.id, {
        areaLabel: '84㎡ A',
        areaSqm: 84.9,
        bayLabel: '4Bay 판상형',
        project: { id: 'bad', name: 'bad', floors: [{ invalid: true }] } as unknown as Project,
      })
    ).toThrowError(ApartmentError);

    try {
      registerApartmentFloorplan(db, alice.id, targetApt.id, {
        areaLabel: '84㎡ A',
        areaSqm: 84.9,
        project: { id: 'bad', name: 'bad', floors: [{ invalid: true }] } as unknown as Project,
      });
      expect.unreachable('expected ApartmentError(400)');
    } catch (err) {
      expect(err).toBeInstanceOf(ApartmentError);
      expect((err as ApartmentError).status).toBe(400);
    }

    const sourceProject = makeProjectWithBackgroundAndPhotos();
    const record = registerApartmentFloorplan(db, alice.id, targetApt.id, {
      areaLabel: '84㎡ A',
      areaSqm: 84.97,
      bayLabel: '4Bay 판상형',
      project: sourceProject,
    });

    // Source was not mutated
    expect(sourceProject.floors[0].backgroundImage?.dataUrl).toContain('data:image/png');
    expect(sourceProject.customEntourage).toHaveLength(1);

    // Stored DB JSON has zero backgroundImage / customEntourage / photos
    const rawRow = db
      .prepare('SELECT data_json FROM apartment_floorplans WHERE id = ?')
      .get(record.id) as { data_json: string };
    expect(rawRow.data_json).not.toContain('backgroundImage');
    expect(rawRow.data_json).not.toContain('customEntourage');
    expect(rawRow.data_json).not.toContain('TOPSECRET');
    expect(rawRow.data_json).not.toContain('secret-wall.png');
    expect(rawRow.data_json).not.toContain('/api/layoutstudio/uploads/');

    // Search increments floorplanCount
    const updatedSearch = searchApartments(db, { query: '래미안 원베일리' });
    expect(updatedSearch[0].id).toBe(targetApt.id);
    expect(updatedSearch[0].floorplanCount).toBe(1);

    // Detail response pairs recommendedAreas and omits sensitive user fields
    const detail = getApartmentWithFloorplans(db, targetApt.id);
    expect(detail).not.toBeNull();
    expect(detail!.floorplans).toHaveLength(1);
    expect(detail!.floorplans[0].ownerName).toBe('alice');
    expect(detail!.floorplans[0].project.floors[0].backgroundImage).toBeUndefined();
    expect(detail!.floorplans[0].project.floors[1].backgroundImage).toBeUndefined();
    expect(JSON.stringify(detail!.floorplans[0])).not.toContain('password');

    const area84Rec = detail!.recommendedAreas.find((r) => r.areaLabel === '84㎡');
    expect(area84Rec).toBeDefined();
    expect(area84Rec!.templateId).toBe('kr_apt_84_4bay');
    expect(area84Rec!.floorplans.map((f) => f.id)).toContain(record.id);

    // Non-owner delete is blocked with 403
    try {
      deleteApartmentFloorplan(db, bob.id, record.id, targetApt.id);
      expect.unreachable('expected ApartmentError(403)');
    } catch (err) {
      expect(err).toBeInstanceOf(ApartmentError);
      expect((err as ApartmentError).status).toBe(403);
    }

    // Owner delete succeeds
    expect(deleteApartmentFloorplan(db, alice.id, record.id, targetApt.id)).toBe(true);
    expect(searchApartments(db, { query: '래미안 원베일리' })[0].floorplanCount).toBe(0);

    // Creating custom apartment also works and is immediately searchable
    const created = createApartment(db, alice.id, {
      complexName: '원주 테스트 시그니처',
      sido: '강원특별자치도',
      sigungu: '원주시',
      dong: '흥업면',
      households: 640,
      builtYear: 2025,
      areaTypes: ['59㎡', '84㎡'],
    });
    expect(created.source).toBe('user');
    expect(searchApartments(db, { query: '원주 테스트' })[0]?.id).toBe(created.id);
  });

  it('enforces auth, validation, and owner checks across all apartment API endpoints', async () => {
    const db = getDb(dir);
    const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password1', agreedTerms: true, agreedPrivacy: true }).user;
    const bob = registerUser(db, { nickname: 'bob', email: 'bob@example.com', password: 'password2', agreedTerms: true, agreedPrivacy: true }).user;

    // Unauthenticated requests return 401
    expect(
      (
        await apartmentsGet(
          routeEvent<Parameters<typeof apartmentsGet>[0]>({
            user: null,
            url: new URL('http://127.0.0.1:3000/api/layoutstudio/apartments?q=래미안'),
          })
        )
      ).status
    ).toBe(401);

    expect(
      (
        await apartmentsPost(
          routeEvent<Parameters<typeof apartmentsPost>[0]>({
            user: null,
            request: new Request('http://127.0.0.1:3000/api/layoutstudio/apartments', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ complexName: '무단단지', sido: '서울특별시', sigungu: '서초구' }),
            }),
          })
        )
      ).status
    ).toBe(401);

    expect(
      (
        await floorplansGet(
          routeEvent<Parameters<typeof floorplansGet>[0]>({
            user: null,
            params: { id: 'apt_kr_seocho_onebailey' },
          })
        )
      ).status
    ).toBe(401);

    // Authenticated GET /apartments?q=원주 더샵 -> 200 & Cache-Control: no-store
    const searchRes = await apartmentsGet(
      routeEvent<Parameters<typeof apartmentsGet>[0]>({
        user: alice,
        url: new URL('http://127.0.0.1:3000/api/layoutstudio/apartments?q=%EC%9B%90%EC%A3%BC%20%EB%8D%94%EC%83%B5&limit=5'),
      })
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.headers.get('cache-control')).toBe('no-store');
    const searchJson = (await searchRes.json()) as { apartments: Array<{ id: string; complexName: string }> };
    expect(searchJson.apartments.length).toBeGreaterThan(0);
    expect(searchJson.apartments[0].complexName).toContain('원주 더샵');

    // Authenticated POST /apartments -> 201
    const createRes = await apartmentsPost(
      routeEvent<Parameters<typeof apartmentsPost>[0]>({
        user: alice,
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/apartments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            complexName: '반포 테스트 하우스',
            sido: '서울특별시',
            sigungu: '서초구',
            dong: '반포동',
            areaTypes: ['59㎡', '84㎡'],
          }),
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { apartment: createdApt } = (await createRes.json()) as { apartment: { id: string } };

    // Invalid floorplan project -> 400
    const badFpRes = await floorplansPost(
      routeEvent<Parameters<typeof floorplansPost>[0]>({
        user: alice,
        params: { id: createdApt.id },
        request: new Request(`http://127.0.0.1:3000/api/layoutstudio/apartments/${createdApt.id}/floorplans`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            areaLabel: '84㎡ A',
            areaSqm: 84,
            project: { id: 'bad', name: 'bad', floors: [] },
          }),
        }),
      })
    );
    expect(badFpRes.status).toBe(400);

    // Valid floorplan POST -> 201 and strips images
    const fpPostRes = await floorplansPost(
      routeEvent<Parameters<typeof floorplansPost>[0]>({
        user: alice,
        params: { id: createdApt.id },
        request: new Request(`http://127.0.0.1:3000/api/layoutstudio/apartments/${createdApt.id}/floorplans`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            areaLabel: '84㎡ A',
            areaSqm: 84.5,
            bayLabel: '4Bay 판상형',
            project: makeProjectWithBackgroundAndPhotos(),
          }),
        }),
      })
    );
    expect(fpPostRes.status).toBe(201);
    expect(fpPostRes.headers.get('cache-control')).toBe('no-store');
    const { floorplan } = (await fpPostRes.json()) as { floorplan: { id: string; project: Project } };
    expect(floorplan.project.floors[0].backgroundImage).toBeUndefined();

    // GET /apartments/[id]/floorplans -> 200, missing -> 404
    const fpGetRes = await floorplansGet(
      routeEvent<Parameters<typeof floorplansGet>[0]>({
        user: bob,
        params: { id: createdApt.id },
      })
    );
    expect(fpGetRes.status).toBe(200);
    const fpGetJson = (await fpGetRes.json()) as {
      apartment: { floorplanCount: number };
      floorplans: Array<{ id: string }>;
    };
    expect(fpGetJson.apartment.floorplanCount).toBe(1);
    expect(fpGetJson.floorplans.map((f) => f.id)).toContain(floorplan.id);

    expect(
      (
        await floorplansGet(
          routeEvent<Parameters<typeof floorplansGet>[0]>({
            user: bob,
            params: { id: 'nonexistent-apt' },
          })
        )
      ).status
    ).toBe(404);

    // DELETE floorplan: 401 unauth, 403 non-owner, 404 unknown, 200 owner
    expect(
      (
        await floorplanDelete(
          routeEvent<Parameters<typeof floorplanDelete>[0]>({
            user: null,
            params: { id: createdApt.id, floorplanId: floorplan.id },
          })
        )
      ).status
    ).toBe(401);

    expect(
      (
        await floorplanDelete(
          routeEvent<Parameters<typeof floorplanDelete>[0]>({
            user: bob,
            params: { id: createdApt.id, floorplanId: floorplan.id },
          })
        )
      ).status
    ).toBe(403);

    expect(
      (
        await floorplanDelete(
          routeEvent<Parameters<typeof floorplanDelete>[0]>({
            user: alice,
            params: { id: createdApt.id, floorplanId: 'missing-fp-id' },
          })
        )
      ).status
    ).toBe(404);

    const delOk = await floorplanDelete(
      routeEvent<Parameters<typeof floorplanDelete>[0]>({
        user: alice,
        params: { id: createdApt.id, floorplanId: floorplan.id },
      })
    );
    expect(delOk.status).toBe(200);
    expect((await delOk.json()) as { ok: boolean }).toEqual({ ok: true });
  });

  it('imports sample data.go.kr UTF-8 CSV cleanly via scripts/import-apartments-csv.mjs into a temp DB', () => {
    closeDb();
    const csvDir = join(dir, 'csv-import-db');
    const csvPath = join(dir, 'sample-apartments.csv');
    const csvBody = [
      '\uFEFF단지코드,단지명,시도명,시군구명,법정동명,도로명주소,총세대수,사용승인일,전용면적',
      'K999001,"연세미래 샘플파크, 1단지",강원특별자치도,원주시,흥업면,"강원특별자치도 원주시 흥업면 연세대길 10","1,240",2022-05-10,"59㎡, 84㎡, 102㎡"',
      'K999002,세종 공공데이터 아파트,세종특별자치시,세종시,나성동,세종특별자치시 나성로 55,860,20210915,84.97',
    ].join('\n');
    writeFileSync(csvPath, csvBody, 'utf8');

    const scriptPath = resolve(process.cwd(), 'scripts', 'import-apartments-csv.mjs');
    const stdout = execFileSync(process.execPath, [scriptPath, csvPath, '--data-dir', csvDir], {
      encoding: 'utf8',
    });
    expect(stdout).toContain('Imported 2 apartments');

    const db = getDb(csvDir);
    const hits = searchApartments(db, { query: '연세미래 샘플파크' });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      id: 'apt_csv_K999001',
      complexName: '연세미래 샘플파크, 1단지',
      sido: '강원특별자치도',
      sigungu: '원주시',
      dong: '흥업면',
      households: 1240,
      builtYear: 2022,
      areaTypes: ['59㎡', '84㎡', '102㎡'],
      source: 'public_csv',
    });

    const sejongHits = searchApartments(db, { query: '나성동 공공데이터' });
    expect(sejongHits).toHaveLength(1);
    expect(sejongHits[0]).toMatchObject({
      id: 'apt_csv_K999002',
      households: 860,
      builtYear: 2021,
      areaTypes: ['85㎡'],
      source: 'public_csv',
    });

    // Also verify EUC-KR encoded CSV fallback
    closeDb();
    const eucCsvPath = join(dir, 'sample-euckr.csv');
    const eucBytes = Buffer.from([
      0xb4, 0xdc, 0xc1, 0xf6, 0xb8, 0xed, 0x2c, // 단지명,
      0xbd, 0xc3, 0xb5, 0xb5, 0x2c,             // 시도,
      0xbd, 0xc3, 0xb1, 0xba, 0xb1, 0xb8, 0x0a, // 시군구\n
      0xbf, 0xf8, 0xc1, 0xd6, 0xc6, 0xc4, 0xc5, 0xa9, 0x2c, // 원주파크,
      0xb0, 0xad, 0xbf, 0xf8, 0x2c,             // 강원,
      0xbf, 0xf8, 0xc1, 0xd6, 0xbd, 0xc3,       // 원주시
    ]);
    writeFileSync(eucCsvPath, eucBytes);
    const eucOut = execFileSync(process.execPath, [scriptPath, eucCsvPath, '--data-dir', csvDir], {
      encoding: 'utf8',
    });
    expect(eucOut).toContain('Imported 1 apartments');
    expect(eucOut).toContain('encoding=euc-kr');

    const db2 = getDb(csvDir);
    const eucHits = searchApartments(db2, { query: '원주파크' });
    expect(eucHits).toHaveLength(1);
    expect(eucHits[0]).toMatchObject({
      complexName: '원주파크',
      sido: '강원',
      sigungu: '원주시',
      source: 'public_csv',
    });

    // Also verify Korea Real Estate Board (한국부동산원) columns & --only-apartments filter
    closeDb();
    const rebCsvPath = join(dir, 'sample-reb.csv');
    writeFileSync(
      rebCsvPath,
      [
        '단지고유번호,필지고유번호,주소,단지명_공시가격,단지명_건축물대장,단지명_도로명주소,단지종류,동수,세대수,사용승인일,도로명주소',
        '11110100000004,11110101,서울특별시 종로구 청운동 56-45,청운현대,,청운현대(아),1,3,60,2000-10-02,자하문로33길 43',
        '11110200000002,11110102,서울특별시 종로구 청운동 3,인텔빌라,인텔빌라,인텔빌라,2,2,18,1990-11-27,자하문로36길 16-11',
      ].join('\n'),
      'utf8'
    );
    const rebOut = execFileSync(
      process.execPath,
      [scriptPath, rebCsvPath, '--data-dir', csvDir, '--only-apartments'],
      { encoding: 'utf8' }
    );
    expect(rebOut).toContain('Imported 1 apartments (skipped 1');
    const db3 = getDb(csvDir);
    const rebHits = searchApartments(db3, { query: '청운현대' });
    expect(rebHits).toHaveLength(1);
    expect(rebHits[0]).toMatchObject({
      id: 'apt_csv_11110100000004',
      sido: '서울특별시',
      sigungu: '종로구',
      dong: '청운동',
      roadAddress: '서울특별시 종로구 자하문로33길 43',
      households: 60,
      builtYear: 2000,
    });
    expect(searchApartments(db3, { query: '인텔빌라' })).toHaveLength(0);
  });
});
