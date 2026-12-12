import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getDb, closeDb } from '$lib/layoutstudio/server/db';
import { registerUser, type AuthUser } from '$lib/layoutstudio/server/auth';
import {
  listProjects,
  getProjectForOwner,
  upsertProject,
  deleteProjectForOwner,
  saveThumbnailForOwner,
  ProjectError,
  VersionConflictError,
} from '$lib/layoutstudio/server/projects';
import {
  createShareLink,
  getSharedProject,
  cloneSharedProject,
} from '$lib/layoutstudio/server/shares';
import {
  saveUpload,
  readAuthorizedUpload,
  MAX_UPLOAD_BYTES,
} from '$lib/layoutstudio/server/uploads';

import {
  GET as projectsGet,
  POST as projectsPost,
} from '../../src/routes/api/layoutstudio/projects/+server';
import {
  GET as projectGet,
  PUT as projectPut,
  DELETE as projectDelete,
} from '../../src/routes/api/layoutstudio/projects/[id]/+server';
import { PUT as thumbnailPut } from '../../src/routes/api/layoutstudio/projects/[id]/thumbnail/+server';
import { POST as sharesPost } from '../../src/routes/api/layoutstudio/shares/+server';
import { GET as shareGet } from '../../src/routes/api/layoutstudio/shares/[token]/+server';
import { POST as shareClonePost } from '../../src/routes/api/layoutstudio/shares/[token]/clone/+server';
import { POST as uploadsPost } from '../../src/routes/api/layoutstudio/uploads/+server';
import { GET as uploadGet } from '../../src/routes/api/layoutstudio/uploads/[id]/+server';

const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const WEBP_HEADER = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x12, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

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

describe('Projects, Shares, and Secured Uploads', () => {
  let dir: string;
  const prevDataDir = process.env.DATA_DIR;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ls-proj-'));
    process.env.DATA_DIR = dir;
  });

  afterEach(() => {
    closeDb();
    rmSync(dir, { recursive: true, force: true });
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
  });

  it('rejects stale expectedVersion with VersionConflictError and blocks cross-user reads', () => {
    const db = getDb(dir);
    const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password1', agreedTerms: true, agreedPrivacy: true }).user;
    const bob = registerUser(db, { nickname: 'bob', email: 'bob@example.com', password: 'password2', agreedTerms: true, agreedPrivacy: true }).user;

    const v1 = upsertProject(db, alice.id, {
      id: 'p1',
      name: '84A',
      data: { id: 'p1' },
      expectedVersion: null,
    });
    expect(v1.version).toBe(1);

    const v2 = upsertProject(db, alice.id, {
      id: 'p1',
      name: '84A-edit',
      data: { id: 'p1' },
      expectedVersion: 1,
    });
    expect(v2.version).toBe(2);

    expect(() =>
      upsertProject(db, alice.id, {
        id: 'p1',
        name: 'stale',
        data: { id: 'p1' },
        expectedVersion: 1,
      })
    ).toThrow(VersionConflictError);

    try {
      upsertProject(db, alice.id, {
        id: 'p1',
        name: 'stale',
        data: { id: 'p1' },
        expectedVersion: null,
      });
      expect.unreachable('expected VersionConflictError for expectedVersion=null on existing project');
    } catch (err) {
      expect(err).toBeInstanceOf(VersionConflictError);
      expect((err as VersionConflictError).serverVersion).toBe(2);
      expect((err as VersionConflictError).serverUpdatedAt).toBe(v2.updatedAt);
    }

    const forced = upsertProject(db, alice.id, {
      id: 'p1',
      name: '84A-forced',
      data: { id: 'p1', forced: true },
      expectedVersion: 1,
      force: true,
    });
    expect(forced.version).toBe(3);

    expect(getProjectForOwner(db, bob.id, 'p1')).toBeNull();
    expect(listProjects(db, bob.id)).toEqual([]);
    expect(listProjects(db, alice.id)).toHaveLength(1);
    expect(deleteProjectForOwner(db, bob.id, 'p1')).toBe(false);
    expect(() =>
      upsertProject(db, bob.id, {
        id: 'p1',
        name: 'hijack',
        data: { id: 'p1' },
        expectedVersion: null,
        force: true,
      })
    ).toThrow();
  });

  it('saves thumbnails without bumping version and rejects unsafe data URLs', () => {
    const db = getDb(dir);
    const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password1', agreedTerms: true, agreedPrivacy: true }).user;
    const bob = registerUser(db, { nickname: 'bob', email: 'bob@example.com', password: 'password2', agreedTerms: true, agreedPrivacy: true }).user;
    upsertProject(db, alice.id, { id: 'p1', name: '59B', data: { id: 'p1' }, expectedVersion: null });

    saveThumbnailForOwner(db, alice.id, 'p1', 'data:image/jpeg;base64,/9j/4AAQ');
    const stored = getProjectForOwner(db, alice.id, 'p1');
    expect(stored?.version).toBe(1);
    expect(stored?.thumbnail).toBe('data:image/jpeg;base64,/9j/4AAQ');

    expect(() =>
      saveThumbnailForOwner(db, alice.id, 'p1', 'data:image/svg+xml;base64,PHN2Zz4=')
    ).toThrow();
    expect(() =>
      saveThumbnailForOwner(db, bob.id, 'p1', 'data:image/png;base64,iVBORw0KGgo=')
    ).toThrow();
  });

  it('validates upload magic bytes, 15MB cap, traversal IDs, and owner/share authorization', () => {
    const db = getDb(dir);
    const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password1', agreedTerms: true, agreedPrivacy: true }).user;
    const bob = registerUser(db, { nickname: 'bob', email: 'bob@example.com', password: 'password2', agreedTerms: true, agreedPrivacy: true }).user;
    upsertProject(db, alice.id, { id: 'p1', name: '집', data: { id: 'p1' }, expectedVersion: null });
    upsertProject(db, bob.id, { id: 'p-bob', name: '밥집', data: { id: 'p-bob' }, expectedVersion: null });

    const svgBytes = new TextEncoder().encode('<svg><script>alert(1)</script></svg>');
    expect(() =>
      saveUpload(db, dir, alice.id, { projectId: 'p1', buffer: svgBytes, declaredMime: 'image/png' })
    ).toThrow(/이미지/);
    expect(() =>
      saveUpload(db, dir, alice.id, {
        projectId: 'p1',
        buffer: new Uint8Array(MAX_UPLOAD_BYTES + 1),
        declaredMime: 'image/png',
      })
    ).toThrow(/용량/);
    expect(() =>
      saveUpload(db, dir, bob.id, { projectId: 'p1', buffer: PNG_HEADER, declaredMime: 'image/png' })
    ).toThrow();

    const saved = saveUpload(db, dir, alice.id, {
      projectId: 'p1',
      buffer: PNG_HEADER,
      declaredMime: 'image/png',
    });
    expect(saved.url).toMatch(/^\/api\/layoutstudio\/uploads\/[0-9a-f-]+$/);
    expect(readAuthorizedUpload(db, dir, saved.id, { userId: alice.id })?.mime).toBe('image/png');
    expect(readAuthorizedUpload(db, dir, saved.id, { userId: bob.id })).toBeNull();
    expect(readAuthorizedUpload(db, dir, '../layoutstudio.db', { userId: alice.id })).toBeNull();

    const savedJpg = saveUpload(db, dir, alice.id, {
      projectId: 'p1',
      buffer: JPEG_HEADER,
      declaredMime: 'application/octet-stream',
    });
    expect(savedJpg.mime).toBe('image/jpeg');

    const savedWebp = saveUpload(db, dir, alice.id, {
      projectId: 'p1',
      buffer: WEBP_HEADER,
      declaredMime: 'image/webp',
    });
    expect(savedWebp.mime).toBe('image/webp');

    // Attach Alice's upload AND an unrelated Bob upload URL to p1 to verify clone isolation + scope check
    const bobSecretUpload = saveUpload(db, dir, bob.id, {
      projectId: 'p-bob',
      buffer: PNG_HEADER,
      declaredMime: 'image/png',
    });
    upsertProject(db, alice.id, {
      id: 'p1',
      name: '집',
      data: {
        id: 'p1',
        name: '집',
        floors: [
          {
            id: 'f1',
            backgroundImage: { dataUrl: saved.url },
          },
        ],
        strayRef: bobSecretUpload.url,
      },
      expectedVersion: 1,
    });

    expect(() => createShareLink(db, bob.id, 'p1')).toThrow();
    const { token } = createShareLink(db, alice.id, 'p1');
    const shared = getSharedProject(db, token);
    expect(shared?.name).toBe('집');
    expect(shared?.ownerName).toBe('alice');
    expect(readAuthorizedUpload(db, dir, saved.id, { shareToken: token })?.mime).toBe('image/png');

    const sharedData = shared?.data as { floors: Array<{ backgroundImage: { dataUrl: string } }> };
    expect(sharedData.floors[0].backgroundImage.dataUrl).toBe(`${saved.url}?share=${encodeURIComponent(token)}`);

    const cloned = cloneSharedProject(db, bob.id, token);
    expect(cloned.id).not.toBe('p1');
    const bobCopy = getProjectForOwner(db, bob.id, cloned.id);
    expect(bobCopy?.name).toContain('집');
    const clonedData = bobCopy?.data as {
      id: string;
      floors: Array<{ backgroundImage: { dataUrl: string } }>;
      strayRef: string;
    };
    expect(clonedData.id).toBe(cloned.id);
    const clonedUploadUrl = clonedData.floors[0].backgroundImage.dataUrl;
    expect(clonedUploadUrl).toMatch(/^\/api\/layoutstudio\/uploads\/[0-9a-f-]+$/);
    expect(clonedUploadUrl).not.toBe(saved.url);
    // Unrelated upload belonging to another project must never be cloned
    expect(clonedData.strayRef).toBe(bobSecretUpload.url);

    const clonedUploadId = clonedUploadUrl.split('/').pop()!;
    expect(readAuthorizedUpload(db, dir, clonedUploadId, { userId: bob.id })?.mime).toBe('image/png');
    expect(readAuthorizedUpload(db, dir, clonedUploadId, { userId: alice.id })).toBeNull();

    // Deleting Alice's original project & upload must leave Bob's cloned project and upload intact
    expect(deleteProjectForOwner(db, alice.id, 'p1', dir)).toBe(true);
    expect(existsSync(join(dir, 'uploads', `${saved.id}.png`))).toBe(false);
    expect(existsSync(join(dir, 'uploads', `${clonedUploadId}.png`))).toBe(true);
    expect(readAuthorizedUpload(db, dir, clonedUploadId, { userId: bob.id })?.buffer).toEqual(PNG_HEADER);
  });

  it('enforces HTTP route auth, optimistic lock 409, share cloning, and upload security headers', async () => {
    const db = getDb(dir);
    const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password1', agreedTerms: true, agreedPrivacy: true }).user;
    const bob = registerUser(db, { nickname: 'bob', email: 'bob@example.com', password: 'password2', agreedTerms: true, agreedPrivacy: true }).user;

    // 1. Unauthenticated requests return 401
    expect(
      (
        await projectsGet(
          routeEvent<Parameters<typeof projectsGet>[0]>({
            request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects'),
          })
        )
      ).status
    ).toBe(401);
    expect(
      (
        await projectsPost(
          routeEvent<Parameters<typeof projectsPost>[0]>({
            request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: 'p1', name: 'Test', data: { id: 'p1' } }),
            }),
          })
        )
      ).status
    ).toBe(401);

    // 2. Alice creates a project via POST
    const createRes = await projectsPost(
      routeEvent<Parameters<typeof projectsPost>[0]>({
        user: alice,
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'p1', name: '84A', data: { id: 'p1', floors: [] } }),
        }),
      })
    );
    expect(createRes.status).toBe(201);
    expect(createRes.headers.get('cache-control')).toBe('no-store');
    expect(await createRes.json()).toMatchObject({ id: 'p1', version: 1 });

    // 3. Alice updates via PUT, then stale PUT returns 409 conflict JSON
    const putOk = await projectPut(
      routeEvent<Parameters<typeof projectPut>[0]>({
        user: alice,
        params: { id: 'p1' },
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects/p1', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: '84A-v2', data: { id: 'p1', floors: [] }, expectedVersion: 1 }),
        }),
      })
    );
    expect(putOk.status).toBe(200);
    expect(putOk.headers.get('cache-control')).toBe('no-store');
    expect(await putOk.json()).toMatchObject({ id: 'p1', version: 2 });

    const putConflict = await projectPut(
      routeEvent<Parameters<typeof projectPut>[0]>({
        user: alice,
        params: { id: 'p1' },
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects/p1', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'stale', data: { id: 'p1' }, expectedVersion: 1 }),
        }),
      })
    );
    expect(putConflict.status).toBe(409);
    expect(putConflict.headers.get('cache-control')).toBe('no-store');
    const conflictJson = await putConflict.json();
    expect(conflictJson).toMatchObject({ error: 'conflict', serverVersion: 2 });
    expect(typeof conflictJson.serverUpdatedAt).toBe('string');

    // 4. Cross-user denial on GET / PUT / DELETE / thumbnail
    expect(
      (
        await projectGet(
          routeEvent<Parameters<typeof projectGet>[0]>({
            user: bob,
            params: { id: 'p1' },
          })
        )
      ).status
    ).toBe(404);
    expect(
      (
        await projectPut(
          routeEvent<Parameters<typeof projectPut>[0]>({
            user: bob,
            params: { id: 'p1' },
            request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects/p1', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: 'steal', data: { id: 'p1' }, force: true }),
            }),
          })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await projectDelete(
          routeEvent<Parameters<typeof projectDelete>[0]>({
            user: bob,
            params: { id: 'p1' },
          })
        )
      ).status
    ).toBe(404);

    // 5. Thumbnail validation & save
    const badThumbRes = await thumbnailPut(
      routeEvent<Parameters<typeof thumbnailPut>[0]>({
        user: alice,
        params: { id: 'p1' },
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects/p1/thumbnail', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }),
        }),
      })
    );
    expect(badThumbRes.status).toBe(400);

    const okThumbRes = await thumbnailPut(
      routeEvent<Parameters<typeof thumbnailPut>[0]>({
        user: alice,
        params: { id: 'p1' },
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects/p1/thumbnail', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }),
        }),
      })
    );
    expect(okThumbRes.status).toBe(200);

    // 6. Upload routes: 401, 400 (spoofed SVG), 413 (>15MB), 403 (Bob->Alice), 201 (Alice), 200 GET headers
    const makeUploadReq = (projectId: string, bytes: Uint8Array, mime: string) => {
      const form = new FormData();
      form.append('projectId', projectId);
      form.append('file', new File([bytes.slice()], 'plan.png', { type: mime }));
      return new Request('http://127.0.0.1:3000/api/layoutstudio/uploads', {
        method: 'POST',
        body: form,
      });
    };

    expect(
      (
        await uploadsPost(
          routeEvent<Parameters<typeof uploadsPost>[0]>({
            user: null,
            request: makeUploadReq('p1', PNG_HEADER, 'image/png'),
          })
        )
      ).status
    ).toBe(401);

    expect(
      (
        await uploadsPost(
          routeEvent<Parameters<typeof uploadsPost>[0]>({
            user: alice,
            request: makeUploadReq('p1', new TextEncoder().encode('<svg/>'), 'image/png'),
          })
        )
      ).status
    ).toBe(400);

    expect(
      (
        await uploadsPost(
          routeEvent<Parameters<typeof uploadsPost>[0]>({
            user: alice,
            request: makeUploadReq('p1', new Uint8Array(MAX_UPLOAD_BYTES + 1), 'image/png'),
          })
        )
      ).status
    ).toBe(413);

    expect(
      (
        await uploadsPost(
          routeEvent<Parameters<typeof uploadsPost>[0]>({
            user: bob,
            request: makeUploadReq('p1', PNG_HEADER, 'image/png'),
          })
        )
      ).status
    ).toBe(403);

    const uploadOkRes = await uploadsPost(
      routeEvent<Parameters<typeof uploadsPost>[0]>({
        user: alice,
        request: makeUploadReq('p1', PNG_HEADER, 'image/png'),
      })
    );
    expect(uploadOkRes.status).toBe(201);
    expect(uploadOkRes.headers.get('cache-control')).toBe('no-store');
    const uploaded = (await uploadOkRes.json()) as { id: string; url: string; mime: string };
    expect(uploaded.mime).toBe('image/png');

    // Update project to reference uploaded URL before creating share
    await projectPut(
      routeEvent<Parameters<typeof projectPut>[0]>({
        user: alice,
        params: { id: 'p1' },
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects/p1', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: '84A-v3',
            data: { id: 'p1', floors: [{ id: 'f1', backgroundImage: { dataUrl: uploaded.url } }] },
            expectedVersion: 2,
          }),
        }),
      })
    );

    // Unauthenticated upload GET without share token -> 401
    expect(
      (
        await uploadGet(
          routeEvent<Parameters<typeof uploadGet>[0]>({
            user: null,
            params: { id: uploaded.id },
            url: new URL(`http://127.0.0.1:3000/api/layoutstudio/uploads/${uploaded.id}`),
          })
        )
      ).status
    ).toBe(401);

    // Traversal ID while authenticated -> 400
    expect(
      (
        await uploadGet(
          routeEvent<Parameters<typeof uploadGet>[0]>({
            user: alice,
            params: { id: '../layoutstudio.db' },
            url: new URL('http://127.0.0.1:3000/api/layoutstudio/uploads/..%2Flayoutstudio.db'),
          })
        )
      ).status
    ).toBe(400);

    // Bob without share token -> 404
    expect(
      (
        await uploadGet(
          routeEvent<Parameters<typeof uploadGet>[0]>({
            user: bob,
            params: { id: uploaded.id },
            url: new URL(`http://127.0.0.1:3000/api/layoutstudio/uploads/${uploaded.id}`),
          })
        )
      ).status
    ).toBe(404);

    // Alice GET upload -> 200 + nosniff + private cache
    const ownerImgRes = await uploadGet(
      routeEvent<Parameters<typeof uploadGet>[0]>({
        user: alice,
        params: { id: uploaded.id },
        url: new URL(`http://127.0.0.1:3000/api/layoutstudio/uploads/${uploaded.id}`),
      })
    );
    expect(ownerImgRes.status).toBe(200);
    expect(ownerImgRes.headers.get('content-type')).toBe('image/png');
    expect(ownerImgRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(ownerImgRes.headers.get('cache-control')).toBe('private, max-age=3600');
    expect(new Uint8Array(await ownerImgRes.arrayBuffer())).toEqual(PNG_HEADER);

    // 7. Share creation, public read, upload access via ?share=, and authenticated clone
    expect(
      (
        await sharesPost(
          routeEvent<Parameters<typeof sharesPost>[0]>({
            user: bob,
            request: new Request('http://127.0.0.1:3000/api/layoutstudio/shares', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ projectId: 'p1' }),
            }),
          })
        )
      ).status
    ).toBe(403);

    const shareRes = await sharesPost(
      routeEvent<Parameters<typeof sharesPost>[0]>({
        user: alice,
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/shares', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: 'p1' }),
        }),
      })
    );
    expect(shareRes.status).toBe(201);
    const { token } = (await shareRes.json()) as { token: string };

    const publicShareRes = await shareGet(
      routeEvent<Parameters<typeof shareGet>[0]>({
        user: null,
        params: { token },
      })
    );
    expect(publicShareRes.status).toBe(200);
    expect(publicShareRes.headers.get('cache-control')).toBe('no-store');

    const sharedImgRes = await uploadGet(
      routeEvent<Parameters<typeof uploadGet>[0]>({
        user: null,
        params: { id: uploaded.id },
        url: new URL(
          `http://127.0.0.1:3000/api/layoutstudio/uploads/${uploaded.id}?share=${encodeURIComponent(token)}`
        ),
      })
    );
    expect(sharedImgRes.status).toBe(200);
    expect(sharedImgRes.headers.get('x-content-type-options')).toBe('nosniff');

    expect(
      (
        await shareClonePost(
          routeEvent<Parameters<typeof shareClonePost>[0]>({
            user: null,
            params: { token },
          })
        )
      ).status
    ).toBe(401);

    const cloneRes = await shareClonePost(
      routeEvent<Parameters<typeof shareClonePost>[0]>({
        user: bob,
        params: { token },
      })
    );
    expect(cloneRes.status).toBe(201);
    const cloneJson = (await cloneRes.json()) as { project: { id: string } };
    expect(cloneJson.project.id).not.toBe('p1');

    // Unknown share token returns 404
    expect(
      (
        await shareGet(
          routeEvent<Parameters<typeof shareGet>[0]>({
            user: null,
            params: { token: 'unknown-token' },
          })
        )
      ).status
    ).toBe(404);
    expect(
      (
        await shareClonePost(
          routeEvent<Parameters<typeof shareClonePost>[0]>({
            user: bob,
            params: { token: 'unknown-token' },
          })
        )
      ).status
    ).toBe(404);

    // Owner GET /projects and GET /projects/[id] and DELETE /projects/[id]
    const listRes = await projectsGet(
      routeEvent<Parameters<typeof projectsGet>[0]>({
        user: alice,
      })
    );
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('cache-control')).toBe('no-store');
    const listJson = (await listRes.json()) as { projects: Array<{ id: string; version: number }> };
    expect(listJson.projects).toHaveLength(1);
    expect(listJson.projects[0].id).toBe('p1');

    const getRes = await projectGet(
      routeEvent<Parameters<typeof projectGet>[0]>({
        user: alice,
        params: { id: 'p1' },
      })
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('cache-control')).toBe('no-store');

    const delRes = await projectDelete(
      routeEvent<Parameters<typeof projectDelete>[0]>({
        user: alice,
        params: { id: 'p1' },
      })
    );
    expect(delRes.status).toBe(200);
    expect(delRes.headers.get('cache-control')).toBe('no-store');
    expect(
      (
        await projectGet(
          routeEvent<Parameters<typeof projectGet>[0]>({
            user: alice,
            params: { id: 'p1' },
          })
        )
      ).status
    ).toBe(404);
  });

  it('enforces UTF-8 byte limit on upsertProject, syncs data.id on POST /projects, and guards __proto__ in share mapping', async () => {
    const db = getDb(dir);
    const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password1', agreedTerms: true, agreedPrivacy: true }).user;

    // 6M Korean characters = 6M UTF-16 code units (< 16M chars) but 18M UTF-8 bytes (> 16 MiB)
    const multiByteNote = '가'.repeat(6_000_000);
    let byteError: unknown;
    try {
      upsertProject(db, alice.id, {
        id: 'p-utf8',
        name: 'UTF-8 limit',
        data: { id: 'p-utf8', note: multiByteNote },
        expectedVersion: null,
      });
      expect.unreachable('expected 413 ProjectError for >16 MiB UTF-8 payload');
    } catch (err) {
      byteError = err;
    }
    expect(byteError).toBeInstanceOf(ProjectError);
    expect((byteError as ProjectError).status).toBe(413);

    // POST /projects syncs data.id when empty or mismatched
    const emptyIdPost = await projectsPost(
      routeEvent<Parameters<typeof projectsPost>[0]>({
        user: alice,
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'explicit-id',
            name: 'Sync Empty ID',
            data: { id: '', name: 'Sync Empty ID' },
          }),
        }),
      })
    );
    expect(emptyIdPost.status).toBe(201);
    const explicitStored = getProjectForOwner(db, alice.id, 'explicit-id');
    expect(explicitStored).not.toBeNull();
    expect((explicitStored!.data as { id: string }).id).toBe('explicit-id');

    const mismatchedIdPost = await projectsPost(
      routeEvent<Parameters<typeof projectsPost>[0]>({
        user: alice,
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Auto UUID Sync',
            data: { id: 'wrong-id', name: 'Auto UUID Sync' },
          }),
        }),
      })
    );
    expect(mismatchedIdPost.status).toBe(201);
    const createdBody = (await mismatchedIdPost.json()) as { id: string };
    expect(createdBody.id).not.toBe('wrong-id');
    const mismatchedStored = getProjectForOwner(db, alice.id, createdBody.id);
    expect(mismatchedStored).not.toBeNull();
    expect((mismatchedStored!.data as { id: string }).id).toBe(createdBody.id);

    // __proto__ keys inside stored project JSON must not pollute or break mapUploadUrls
    const protoPayload = JSON.parse('{"id":"p-proto","__proto__":{"polluted":true},"floors":[]}');
    upsertProject(db, alice.id, {
      id: 'p-proto',
      name: 'Proto Guard',
      data: protoPayload,
      expectedVersion: null,
    });
    const { token } = createShareLink(db, alice.id, 'p-proto');
    const shared = getSharedProject(db, token);
    expect(shared).not.toBeNull();
    expect(Object.getPrototypeOf(shared!.data)).toBe(Object.prototype);
    expect((shared!.data as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
