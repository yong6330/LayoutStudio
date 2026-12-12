import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Project } from '$lib/models/types';
import { getDb, closeDb } from '$lib/layoutstudio/server/db';
import { registerUser, type AuthUser } from '$lib/layoutstudio/server/auth';
import {
  TemplateError,
  stripBackgroundImagesForTemplate,
  publishSharedTemplate,
  listSharedTemplates,
  getSharedTemplate,
  deleteSharedTemplate,
} from '$lib/layoutstudio/server/templates';
import {
  GET as templatesGet,
  POST as templatesPost,
} from '../../src/routes/api/layoutstudio/templates/+server';
import {
  GET as templateGet,
  DELETE as templateDelete,
} from '../../src/routes/api/layoutstudio/templates/[id]/+server';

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

function makeMultiFloorProjectWithImages(): Project {
  return {
    id: 'proj-1',
    name: '내 84㎡ 도면',
    floors: [
      {
        id: 'f1',
        name: '1층',
        level: 0,
        walls: [
          { id: 'w1', start: { x: 0, y: 0 }, end: { x: 800, y: 0 }, thickness: 15, height: 240, color: '#444444', details: { note: '외벽', photos: ['assets/wall-photo.png'] } },
          { id: 'w2', start: { x: 800, y: 0 }, end: { x: 800, y: 600 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w3', start: { x: 800, y: 600 }, end: { x: 0, y: 600 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w4', start: { x: 0, y: 600 }, end: { x: 0, y: 0 }, thickness: 15, height: 240, color: '#444444' },
        ],
        rooms: [
          {
            id: 'r1',
            name: '거실',
            walls: ['w1', 'w2', 'w3', 'w4'],
            floorTexture: 'hardwood',
            area: 48,
            details: { roomType: 'livingRoom', note: '남향', photos: ['assets/room-photo.jpg'] },
          },
        ],
        doors: [
          { id: 'd1', wallId: 'w3', position: 0.5, width: 95, height: 210, type: 'single', swingDirection: 'left', flipSide: false },
        ],
        windows: [
          { id: 'win1', wallId: 'w1', position: 0.5, width: 200, height: 140, sillHeight: 80, type: 'sliding' },
        ],
        furniture: [
          {
            id: 'fur1',
            catalogId: 'sofa',
            position: { x: 300, y: 200 },
            rotation: 0,
            scale: { x: 1, y: 1, z: 1 },
            details: { note: '패브릭 소파', photos: ['assets/sofa.jpg'] },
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
          { id: 'e-custom', defId: 'custom-logo', position: { x: 100, y: 100 }, width: 50, rotation: 0 },
          { id: 'e-builtin', defId: 'person-standing', position: { x: 200, y: 200 }, width: 50, rotation: 0 },
        ],
      },
      {
        id: 'f2',
        name: '2층',
        level: 1,
        walls: [
          { id: 'w21', start: { x: 0, y: 0 }, end: { x: 600, y: 0 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w22', start: { x: 600, y: 0 }, end: { x: 600, y: 400 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w23', start: { x: 600, y: 400 }, end: { x: 0, y: 400 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w24', start: { x: 0, y: 400 }, end: { x: 0, y: 0 }, thickness: 15, height: 240, color: '#444444' },
        ],
        rooms: [{ id: 'r2', name: '다락방', walls: ['w21', 'w22', 'w23', 'w24'], floorTexture: 'light-oak', area: 24 }],
        doors: [{ id: 'd2', wallId: 'w23', position: 0.5, width: 90, height: 210, type: 'single', swingDirection: 'left', flipSide: false }],
        windows: [{ id: 'win2', wallId: 'w21', position: 0.5, width: 120, height: 120, sillHeight: 90, type: 'standard' }],
        furniture: [],
        stairs: [],
        columns: [],
        backgroundImage: {
          dataUrl: '/api/layoutstudio/uploads/11111111-1111-4111-8111-111111111111',
          position: { x: 10, y: 20 },
          scale: 0.8,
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
    createdAt: new Date('2026-12-11T00:00:00Z'),
    updatedAt: new Date('2026-12-11T00:00:00Z'),
    customEntourage: [
      { id: 'custom-logo', name: '비밀 도면 스캔', dataUrl: 'data:image/png;base64,SECRET', aspect: 1.0 },
    ],
  };
}

describe('Vector-Only Shared Templates', () => {
  let dir: string;
  const prevDataDir = process.env.DATA_DIR;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ls-tpl-'));
    process.env.DATA_DIR = dir;
  });

  afterEach(() => {
    closeDb();
    rmSync(dir, { recursive: true, force: true });
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
  });

  it('deep-clones and strips backgroundImage, customEntourage, and details.photos across all floors without mutating source', () => {
    const source = makeMultiFloorProjectWithImages();
    const stripped = stripBackgroundImagesForTemplate(source);

    // Original source untouched
    expect(source.floors[0].backgroundImage?.dataUrl).toContain('data:image/png');
    expect(source.floors[1].backgroundImage?.dataUrl).toContain('/api/layoutstudio/uploads/');
    expect(source.customEntourage).toHaveLength(1);
    expect(source.floors[0].rooms[0].details?.photos).toEqual(['assets/room-photo.jpg']);

    // Stripped clone removes all image data
    expect(stripped.customEntourage).toBeUndefined();
    for (const floor of stripped.floors) {
      expect(floor.backgroundImage).toBeUndefined();
      for (const wall of floor.walls) expect(wall.details?.photos).toBeUndefined();
      for (const room of floor.rooms) expect(room.details?.photos).toBeUndefined();
      for (const fur of floor.furniture) expect(fur.details?.photos).toBeUndefined();
    }
    // Custom entourage placement referencing removed customEntourage def is removed, built-in preserved
    expect(stripped.floors[0].entourage?.map((e) => e.defId)).toEqual(['person-standing']);

    // Vector structure and non-image metadata remain intact
    expect(stripped.floors[0].walls).toHaveLength(4);
    expect(stripped.floors[0].walls[0].details?.note).toBe('외벽');
    expect(stripped.floors[0].doors).toHaveLength(1);
    expect(stripped.floors[0].windows).toHaveLength(1);
    expect(stripped.floors[0].rooms[0].name).toBe('거실');
    expect(stripped.floors[0].rooms[0].details?.note).toBe('남향');
    expect(stripped.floors[0].furniture[0].details?.note).toBe('패브릭 소파');
    expect(stripped.floors[1].walls).toHaveLength(4);
    expect(stripped.floors[1].rooms[0].name).toBe('다락방');

    // Also strips projectPackage assets, customModels, customModelId, and attachmentNames
    const packaged = {
      ...makeMultiFloorProjectWithImages(),
      attachmentNames: { 'assets/scan.png': 'scan.png' },
      customModels: [
        {
          id: 'cm-1',
          name: 'Custom Sofa',
          assetName: 'sofa.glb',
          sourceFilename: 'sofa.glb',
          sha256: 'abc',
          byteLength: 10,
          width: 200,
          depth: 90,
          height: 80,
        },
      ],
      projectPackage: {
        version: 1 as const,
        native: {},
        mapping: [],
        assets: { 'assets/sofa.glb': 'AAAA', 'assets/scan.png': 'BBBB' },
      },
    };
    packaged.floors[0].furniture[0].customModelId = 'cm-1';
    const strippedPkg = stripBackgroundImagesForTemplate(packaged);
    expect(strippedPkg.projectPackage).toBeUndefined();
    expect(strippedPkg.customModels).toBeUndefined();
    expect(strippedPkg.attachmentNames).toBeUndefined();
    expect(strippedPkg.floors[0].furniture[0].customModelId).toBeUndefined();
    expect(strippedPkg.floors[0].furniture[0].catalogId).toBe('sofa');
  });

  it('publishes stripped templates to SQLite and blocks non-owner deletion', () => {
    const db = getDb(dir);
    const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password1', agreedTerms: true, agreedPrivacy: true }).user;
    const bob = registerUser(db, { nickname: 'bob', email: 'bob@example.com', password: 'password2', agreedTerms: true, agreedPrivacy: true }).user;

    const project = makeMultiFloorProjectWithImages();
    const record = publishSharedTemplate(db, alice.id, {
      name: '84㎡ 복층 샘플',
      areaSqm: 84,
      description: '남향 채광 구조',
      project,
    });

    expect(record.id).toBeTruthy();
    expect(record.ownerId).toBe(alice.id);
    expect(record.ownerName).toBe('alice');
    expect(record.name).toBe('84㎡ 복층 샘플');
    expect(record.areaSqm).toBe(84);
    expect(record.description).toBe('남향 채광 구조');

    const storedRow = db
      .prepare('SELECT data_json FROM shared_templates WHERE id = ?')
      .get(record.id) as { data_json: string };
    expect(storedRow.data_json).not.toContain('backgroundImage');
    expect(storedRow.data_json).not.toContain('customEntourage');
    expect(storedRow.data_json).not.toContain('SECRET');
    expect(storedRow.data_json).not.toContain('/api/layoutstudio/uploads/');
    expect(storedRow.data_json).not.toContain('room-photo.jpg');

    const fetched = getSharedTemplate(db, record.id);
    expect(fetched).not.toBeNull();
    expect(fetched!.project.floors).toHaveLength(2);
    expect(fetched!.project.floors[0].backgroundImage).toBeUndefined();
    expect(fetched!.project.floors[1].backgroundImage).toBeUndefined();
    expect(fetched!.project.floors[0].walls).toHaveLength(4);
    expect(fetched!.project.floors[0].doors).toHaveLength(1);
    expect(fetched!.project.floors[0].windows).toHaveLength(1);
    expect(fetched!.project.floors[0].rooms[0].name).toBe('거실');

    const list = listSharedTemplates(db);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: record.id,
      ownerId: alice.id,
      ownerName: 'alice',
      name: '84㎡ 복층 샘플',
      areaSqm: 84,
    });

    // Non-owner cannot delete
    expect(deleteSharedTemplate(db, bob.id, record.id)).toBe(false);
    expect(getSharedTemplate(db, record.id)).not.toBeNull();

    // Owner can delete
    expect(deleteSharedTemplate(db, alice.id, record.id)).toBe(true);
    expect(getSharedTemplate(db, record.id)).toBeNull();
  });

  it('enforces auth, vector stripping, and owner checks on /api/layoutstudio/templates routes', async () => {
    const db = getDb(dir);
    const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password1', agreedTerms: true, agreedPrivacy: true }).user;
    const bob = registerUser(db, { nickname: 'bob', email: 'bob@example.com', password: 'password2', agreedTerms: true, agreedPrivacy: true }).user;

    // 1. Unauthenticated POST -> 401
    const unauthPost = await templatesPost(
      routeEvent<Parameters<typeof templatesPost>[0]>({
        user: null,
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/templates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: '테스트', project: makeMultiFloorProjectWithImages() }),
        }),
      })
    );
    expect(unauthPost.status).toBe(401);

    // 1b. Invalid POST payloads return 400
    for (const payload of [
      { name: '  ', project: makeMultiFloorProjectWithImages() },
      { name: '음수 면적', areaSqm: -10, project: makeMultiFloorProjectWithImages() },
      { name: '빈 층', project: { id: 'p', name: 'x', floors: [] } },
      { name: '잘못된 층 구조', project: { id: 'p-bad', name: 'bad', floors: [{ bad: true }] } },
      { name: '필수 필드 누락', project: { floors: [{ bad: true }] } },
    ]) {
      const badRes = await templatesPost(
        routeEvent<Parameters<typeof templatesPost>[0]>({
          user: alice,
          request: new Request('http://127.0.0.1:3000/api/layoutstudio/templates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }),
        })
      );
      expect(badRes.status).toBe(400);
    }

    expect(() =>
      publishSharedTemplate(db, alice.id, {
        name: '직접 호출 검증',
        project: { id: 'p-bad', name: 'bad', floors: [{ bad: true }] } as unknown as Project,
      })
    ).toThrowError(TemplateError);
    try {
      publishSharedTemplate(db, alice.id, {
        name: '직접 호출 검증',
        project: { id: 'p-bad', name: 'bad', floors: [{ bad: true }] } as unknown as Project,
      });
      expect.unreachable('expected TemplateError(400)');
    } catch (err) {
      expect(err).toBeInstanceOf(TemplateError);
      expect((err as TemplateError).status).toBe(400);
    }

    // 2. Authenticated POST -> 201 and strips backgroundImage/customEntourage/photos
    const postRes = await templatesPost(
      routeEvent<Parameters<typeof templatesPost>[0]>({
        user: alice,
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/templates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: '커뮤니티 84㎡',
            areaSqm: 84.5,
            description: '벡터 전용 공유',
            project: makeMultiFloorProjectWithImages(),
          }),
        }),
      })
    );
    expect(postRes.status).toBe(201);
    expect(postRes.headers.get('cache-control')).toBe('no-store');
    const postJson = (await postRes.json()) as { template: { id: string; project: Project } };
    expect(postJson.template.project.floors[0].backgroundImage).toBeUndefined();
    expect(postJson.template.project.floors[1].backgroundImage).toBeUndefined();
    expect(postJson.template.project.customEntourage).toBeUndefined();

    // 3. Public GET /templates -> 200 with built-in presets and shared templates
    const listRes = await templatesGet(
      routeEvent<Parameters<typeof templatesGet>[0]>({
        user: null,
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/templates'),
      })
    );
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('cache-control')).toBe('no-store');
    const listJson = (await listRes.json()) as {
      presets: Array<{ id: string }>;
      templates: Array<{ id: string; name: string }>;
    };
    expect(listJson.presets).toHaveLength(8);
    expect(listJson.templates.map((t) => t.id)).toContain(postJson.template.id);

    // 4. Public GET /templates/[id] -> 200
    const getRes = await templateGet(
      routeEvent<Parameters<typeof templateGet>[0]>({
        user: null,
        params: { id: postJson.template.id },
      })
    );
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as { template: { id: string; project: Project } };
    expect(getJson.template.project.floors[0].walls).toHaveLength(4);
    expect(getJson.template.project.floors[0].backgroundImage).toBeUndefined();

    // Missing template -> 404
    expect(
      (
        await templateGet(
          routeEvent<Parameters<typeof templateGet>[0]>({
            user: null,
            params: { id: 'nonexistent-id' },
          })
        )
      ).status
    ).toBe(404);

    // 5. DELETE /templates/[id]: 401 unauth, 403 non-owner, 200 owner
    expect(
      (
        await templateDelete(
          routeEvent<Parameters<typeof templateDelete>[0]>({
            user: null,
            params: { id: postJson.template.id },
          })
        )
      ).status
    ).toBe(401);

    expect(
      (
        await templateDelete(
          routeEvent<Parameters<typeof templateDelete>[0]>({
            user: bob,
            params: { id: postJson.template.id },
          })
        )
      ).status
    ).toBe(403);

    const delOk = await templateDelete(
      routeEvent<Parameters<typeof templateDelete>[0]>({
        user: alice,
        params: { id: postJson.template.id },
      })
    );
    expect(delOk.status).toBe(200);
    expect(
      (
        await templateGet(
          routeEvent<Parameters<typeof templateGet>[0]>({
            user: null,
            params: { id: postJson.template.id },
          })
        )
      ).status
    ).toBe(404);
  });
});
