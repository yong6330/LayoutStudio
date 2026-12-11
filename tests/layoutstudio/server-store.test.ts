import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getDb, closeDb } from '$lib/layoutstudio/server/db';
import { registerUser, type AuthUser } from '$lib/layoutstudio/server/auth';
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
import { POST as uploadsPost } from '../../src/routes/api/layoutstudio/uploads/+server';
import { GET as uploadGet } from '../../src/routes/api/layoutstudio/uploads/[id]/+server';
import { createServerStore } from '$lib/layoutstudio/client/serverStore';
import {
  localStore,
  ProjectConflictError,
  setServerStoreAuthenticated,
} from '$lib/services/datastore';
import { startEmbedSession } from '$lib/embed/session';
import { readProject } from '$lib/utils/projectValidation';
import { roomProject } from '../fixtures/project';
import { mockStorage } from '../fixtures/indexeddb';

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG_DATA_URL = `data:image/png;base64,${PNG_BASE64}`;

function memoryDraftStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
  };
}

function makeRouteFetch(user: AuthUser): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(rawUrl, 'http://127.0.0.1:3000');
    const request = new Request(url, init);
    const method = request.method.toUpperCase();
    const pathname = url.pathname;
    const event = { request, url, params: {} as Record<string, string>, locals: { user } };

    if (pathname === '/api/layoutstudio/projects') {
      if (method === 'GET') return projectsGet(event as Parameters<typeof projectsGet>[0]);
      if (method === 'POST') return projectsPost(event as Parameters<typeof projectsPost>[0]);
    }
    const thumbMatch = /^\/api\/layoutstudio\/projects\/([^/]+)\/thumbnail$/.exec(pathname);
    if (thumbMatch && method === 'PUT') {
      event.params = { id: decodeURIComponent(thumbMatch[1]) };
      return thumbnailPut(event as Parameters<typeof thumbnailPut>[0]);
    }
    const projMatch = /^\/api\/layoutstudio\/projects\/([^/]+)$/.exec(pathname);
    if (projMatch) {
      event.params = { id: decodeURIComponent(projMatch[1]) };
      if (method === 'GET') return projectGet(event as Parameters<typeof projectGet>[0]);
      if (method === 'PUT') return projectPut(event as Parameters<typeof projectPut>[0]);
      if (method === 'DELETE') return projectDelete(event as Parameters<typeof projectDelete>[0]);
    }
    if (pathname === '/api/layoutstudio/uploads' && method === 'POST') {
      return uploadsPost(event as Parameters<typeof uploadsPost>[0]);
    }
    const uploadMatch = /^\/api\/layoutstudio\/uploads\/([^/]+)$/.exec(pathname);
    if (uploadMatch && method === 'GET') {
      event.params = { id: decodeURIComponent(uploadMatch[1]) };
      return uploadGet(event as Parameters<typeof uploadGet>[0]);
    }
    return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
  }) as typeof fetch;
}

describe('createServerStore & projectValidation upload URL support', () => {
  it('loads cached version, sends expectedVersion on save, and offloads data:image backgroundImage via /uploads', async () => {
    const base = roomProject();
    const calls: Array<{ url: string; method: string; body?: unknown; form?: FormData }> = [];
    let currentServerVersion = 3;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url === `/api/layoutstudio/projects/${base.id}` && method === 'GET') {
        calls.push({ url, method });
        return new Response(
          JSON.stringify({
            project: {
              id: base.id,
              name: base.name,
              version: currentServerVersion,
              thumbnail: null,
              data: base,
              createdAt: base.createdAt.toISOString(),
              updatedAt: base.updatedAt.toISOString(),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === '/api/layoutstudio/uploads' && method === 'POST') {
        const form = init?.body as FormData;
        calls.push({ url, method, form });
        expect(form.get('projectId')).toBe(base.id);
        const file = form.get('file') as File;
        expect(file).toBeTruthy();
        expect(file.type).toBe('image/png');
        return new Response(
          JSON.stringify({
            id: '11111111-1111-4111-8111-111111111111',
            url: '/api/layoutstudio/uploads/11111111-1111-4111-8111-111111111111',
            mime: 'image/png',
            sizeBytes: file.size,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === `/api/layoutstudio/projects/${base.id}` && method === 'PUT') {
        const body = JSON.parse(init?.body as string);
        calls.push({ url, method, body });
        currentServerVersion += 1;
        return new Response(
          JSON.stringify({
            id: base.id,
            version: currentServerVersion,
            updatedAt: new Date().toISOString(),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(null, { status: 404 });
    });

    const store = createServerStore({
      fetchImpl: fetchMock as unknown as typeof fetch,
      draftStorage: memoryDraftStorage(),
    });

    const loaded = (await store.load(base.id))!;
    expect(loaded.id).toBe(base.id);

    loaded.floors[0].backgroundImage = {
      dataUrl: PNG_DATA_URL,
      position: { x: 100, y: 80 },
      scale: 0.5,
      opacity: 0.5,
      rotation: 0,
      locked: true,
    };
    await store.save(loaded);

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      `GET /api/layoutstudio/projects/${base.id}`,
      'POST /api/layoutstudio/uploads',
      `PUT /api/layoutstudio/projects/${base.id}`,
    ]);
    const putBody = calls[2].body as { expectedVersion: number; data: { floors: Array<{ backgroundImage: { dataUrl: string } }> } };
    expect(putBody.expectedVersion).toBe(3);
    expect(putBody.data.floors[0].backgroundImage.dataUrl).toBe(
      '/api/layoutstudio/uploads/11111111-1111-4111-8111-111111111111'
    );

    // Subsequent save uses incremented version (4) and does not re-upload unchanged image
    loaded.name = 'Updated Plan';
    await store.save(loaded);
    const secondPut = calls[3].body as { expectedVersion: number; name: string };
    expect(secondPut.expectedVersion).toBe(4);
    expect(secondPut.name).toBe('Updated Plan');
    expect(calls.filter((c) => c.url === '/api/layoutstudio/uploads')).toHaveLength(1);
  });

  it('throws ProjectConflictError with serverVersion on 409 and supports forceSave', async () => {
    const project = roomProject();
    let lastBody: Record<string, unknown> | null = null;

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'GET') {
        return new Response(
          JSON.stringify({
            project: {
              id: project.id,
              name: project.name,
              version: 2,
              thumbnail: null,
              data: project,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      lastBody = JSON.parse(init?.body as string) as Record<string, unknown>;
      if (lastBody.force === true) {
        return new Response(
          JSON.stringify({ id: project.id, version: 6, updatedAt: '2026-12-11T12:00:00.000Z' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          error: 'conflict',
          serverVersion: 5,
          serverUpdatedAt: '2026-12-11T11:59:00.000Z',
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const store = createServerStore({
      fetchImpl: fetchMock as unknown as typeof fetch,
      draftStorage: memoryDraftStorage(),
    });

    await store.load(project.id);
    project.name = 'Conflicting edit';

    let caught: unknown;
    try {
      await store.save(project);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ProjectConflictError);
    expect((caught as ProjectConflictError).serverVersion).toBe(5);
    expect((caught as ProjectConflictError).serverUpdatedAt).toBe('2026-12-11T11:59:00.000Z');

    await store.forceSave(project);
    expect(lastBody).toMatchObject({ force: true, name: 'Conflicting edit' });
  });

  it('writes unsaved project into recovery draft storage on network error and clears it after successful save', async () => {
    const project = roomProject();
    project.name = 'Offline edits';
    project.floors[0].backgroundImage = {
      dataUrl: PNG_DATA_URL,
      position: { x: 10, y: 20 },
      scale: 1,
      opacity: 0.4,
      rotation: 0,
      locked: false,
    };

    const draftStorage = memoryDraftStorage();
    let online = false;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!online) {
        throw new TypeError('Failed to fetch');
      }
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/layoutstudio/uploads') {
        return new Response(
          JSON.stringify({
            id: '22222222-2222-4222-8222-222222222222',
            url: '/api/layoutstudio/uploads/22222222-2222-4222-8222-222222222222',
            mime: 'image/png',
            sizeBytes: 64,
          }),
          { status: 201 }
        );
      }
      const body = JSON.parse(init?.body as string) as { expectedVersion?: number | null };
      const nextVersion = body.expectedVersion ? body.expectedVersion + 1 : 1;
      return new Response(
        JSON.stringify({ id: project.id, version: nextVersion, updatedAt: new Date().toISOString() }),
        { status: 200 }
      );
    });

    const store = createServerStore({
      fetchImpl: fetchMock as unknown as typeof fetch,
      draftStorage,
    });

    await expect(store.save(project)).rejects.toThrow('Failed to fetch');

    const recovered = store.getRecoveryDraft(project.id);
    expect(recovered).not.toBeNull();
    expect(recovered!.id).toBe(project.id);
    expect(recovered!.name).toBe('Offline edits');
    expect(recovered!.floors).toEqual(project.floors);
    expect(recovered!.createdAt).toBeInstanceOf(Date);

    online = true;
    await store.save(recovered!);
    expect(store.getRecoveryDraft(project.id)).toBeNull();
  });

  it('allows /api/layoutstudio/uploads/ URLs (with optional ?share=) in readProject and rejects traversal paths', () => {
    const valid = roomProject();
    valid.floors[0].backgroundImage = {
      dataUrl: '/api/layoutstudio/uploads/11111111-1111-4111-8111-111111111111?share=abc_123-XYZ',
      position: { x: 0, y: 0 },
      scale: 1,
      opacity: 0.4,
      rotation: 0,
      locked: false,
    };
    expect(readProject(valid).floors[0].backgroundImage?.dataUrl).toBe(
      '/api/layoutstudio/uploads/11111111-1111-4111-8111-111111111111?share=abc_123-XYZ'
    );

    const traversal = roomProject();
    traversal.floors[0].backgroundImage = {
      dataUrl: '/api/layoutstudio/uploads/../../etc/passwd',
      position: { x: 0, y: 0 },
      scale: 1,
      opacity: 0.4,
      rotation: 0,
      locked: false,
    };
    expect(() => readProject(traversal)).toThrow('backgroundImage.dataUrl');
  });

  describe('end-to-end integration against SQLite project/upload routes & localStore fallback', () => {
    let dir: string;
    const prevDataDir = process.env.DATA_DIR;

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'ls-server-store-'));
      process.env.DATA_DIR = dir;
      mockStorage();
    });

    afterEach(() => {
      setServerStoreAuthenticated(null);
      startEmbedSession('', false, []);
      vi.unstubAllGlobals();
      closeDb();
      rmSync(dir, { recursive: true, force: true });
      if (prevDataDir === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = prevDataDir;
    });

    it('creates a new project with Base64 image before uploading, persists thumbnails, lists, and deletes cleanly', async () => {
      const db = getDb(dir);
      const alice = registerUser(db, { username: 'alice', password: 'password123' }).user;
      const store = createServerStore({
        fetchImpl: makeRouteFetch(alice),
        draftStorage: memoryDraftStorage(),
      });

      const p = roomProject();
      p.floors[0].backgroundImage = {
        dataUrl: PNG_DATA_URL,
        position: { x: 200, y: 150 },
        scale: 0.5,
        opacity: 0.45,
        rotation: 0,
        locked: true,
      };

      await store.save(p);
      await store.saveThumbnail(p.id, 'data:image/jpeg;base64,/9j/4AAQ');

      const reloaded = await store.load(p.id);
      expect(reloaded).not.toBeNull();
      expect(reloaded!.floors[0].backgroundImage?.dataUrl).toMatch(
        /^\/api\/layoutstudio\/uploads\/[0-9a-f-]+$/
      );
      expect(await store.list()).toHaveLength(1);
      expect(await store.getThumbnail(p.id)).toBe('data:image/jpeg;base64,/9j/4AAQ');

      const copy = await store.saveCopy(reloaded!, 'copy');
      expect(copy.id).not.toBe(p.id);
      expect(await store.list()).toHaveLength(2);

      await store.delete(p.id);
      expect(await store.has(p.id)).toBe(false);
    });

    it('routes localStore to server when authenticated and falls back to IndexedDB when unauthenticated or embedded', async () => {
      const db = getDb(dir);
      const alice = registerUser(db, { username: 'alice', password: 'password123' }).user;
      const routeFetch = makeRouteFetch(alice);
      vi.stubGlobal('fetch', routeFetch);

      // Authenticated -> server store
      setServerStoreAuthenticated(true);
      const serverProject = roomProject();
      serverProject.name = 'Server Stored';
      await localStore.save(serverProject);
      expect((await localStore.list()).map((item) => item.name)).toContain('Server Stored');

      // Embedded -> falls back to IndexedDB even if authenticated state was set
      startEmbedSession('?embed=1', true, ['https://host.example']);
      const localOnly = roomProject();
      localOnly.name = 'Embedded Local';
      expect(await localStore.has(serverProject.id)).toBe(false);
      startEmbedSession('', false, []);

      // Unauthenticated -> falls back to IndexedDB
      setServerStoreAuthenticated(false);
      await localStore.save(localOnly);
      expect((await localStore.list()).map((item) => item.name)).toEqual(['Embedded Local']);
    });
  });
});
