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
  getActiveServerStore,
  localStore,
  ProjectConflictError,
  setServerStoreAuthenticated,
} from '$lib/services/datastore';
import { fetchAuthSession, logoutAccount } from '$lib/layoutstudio/client/auth';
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
      const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password123', agreedTerms: true, agreedPrivacy: true }).user;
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

      // Purging cached upload URLs on delete ensures a subsequent forceSave re-uploads instead of referencing deleted uploads
      await store.forceSave(p);
      const recreated = await store.load(p.id);
      expect(recreated).not.toBeNull();
      const recreatedUrl = recreated!.floors[0].backgroundImage?.dataUrl;
      expect(recreatedUrl).toMatch(/^\/api\/layoutstudio\/uploads\/[0-9a-f-]+$/);
      expect(recreatedUrl).not.toBe(reloaded!.floors[0].backgroundImage?.dataUrl);
    });

    it('routes localStore to server when authenticated and falls back to IndexedDB when unauthenticated or embedded', async () => {
      const db = getDb(dir);
      const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password123', agreedTerms: true, agreedPrivacy: true }).user;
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

    it('serializes overlapping save() calls for the same project without false 409 conflicts and recovers after failed queued writes', async () => {
      const db = getDb(dir);
      const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password123', agreedTerms: true, agreedPrivacy: true }).user;
      const routeFetch = makeRouteFetch(alice);

      let releaseFirstWrite!: () => void;
      let startFirstResolve!: () => void;
      const firstStarted = new Promise<void>((resolve) => {
        startFirstResolve = resolve;
      });
      const firstGate = new Promise<void>((resolve) => {
        releaseFirstWrite = resolve;
      });

      const recordedWrites: Array<{ method: string; expectedVersion: number | null | undefined; name: string }> = [];
      let inFlightWrites = 0;
      let maxConcurrentWrites = 0;
      let shouldFailNext = false;

      const gatedFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const method = (init?.method ?? 'GET').toUpperCase();
        if (method === 'POST' || method === 'PUT') {
          inFlightWrites += 1;
          maxConcurrentWrites = Math.max(maxConcurrentWrites, inFlightWrites);
          try {
            if (shouldFailNext) {
              shouldFailNext = false;
              throw new TypeError('Transient network error');
            }
            const parsed = JSON.parse(init?.body as string) as {
              expectedVersion?: number | null;
              name: string;
            };
            recordedWrites.push({
              method,
              expectedVersion: parsed.expectedVersion,
              name: parsed.name,
            });
            if (recordedWrites.length === 1) {
              startFirstResolve();
              await firstGate;
            }
            return await routeFetch(input, init);
          } finally {
            inFlightWrites -= 1;
          }
        }
        return routeFetch(input, init);
      });

      const store = createServerStore({
        fetchImpl: gatedFetch as unknown as typeof fetch,
        draftStorage: memoryDraftStorage(),
      });

      const project = roomProject();
      project.name = 'First Save';
      const firstSave = store.save(project);
      await firstStarted;

      // Second save arrives while first save is still in flight
      project.name = 'Second Save';
      const secondSave = store.save(project);

      // Give microtasks a tick: second write must still be queued behind the first
      await Promise.resolve();
      expect(recordedWrites).toHaveLength(1);

      releaseFirstWrite();
      await expect(Promise.all([firstSave, secondSave])).resolves.toEqual([undefined, undefined]);

      expect(maxConcurrentWrites).toBe(1);
      expect(recordedWrites).toEqual([
        { method: 'POST', expectedVersion: null, name: 'First Save' },
        { method: 'PUT', expectedVersion: 1, name: 'Second Save' },
      ]);
      expect((await store.load(project.id))?.name).toBe('Second Save');

      // Failed queued write must not poison subsequent queued writes
      shouldFailNext = true;
      project.name = 'Failed Save';
      const failedSave = store.save(project);
      project.name = 'Recovered Save';
      const recoveredSave = store.save(project);

      await expect(failedSave).rejects.toThrow('Transient network error');
      await expect(recoveredSave).resolves.toBeUndefined();
      expect((await store.load(project.id))?.name).toBe('Recovered Save');
    });

    it('memoizes concurrent getActiveServerStore() calls and prevents stale population when auth toggles off mid-flight', async () => {
      vi.resetModules();

      let releaseImport!: () => void;
      const createGate = () =>
        new Promise<void>((resolve) => {
          releaseImport = resolve;
        });
      let gate = createGate();

      const createServerStoreSpy = vi.fn(() => {
        const instanceId = createServerStoreSpy.mock.calls.length;
        return {
          instanceId,
          has: vi.fn(async () => false),
          assertCurrent: vi.fn(async () => {}),
          saveCopy: vi.fn(async (p) => p),
          save: vi.fn(async () => {}),
          load: vi.fn(async () => null),
          list: vi.fn(async () => [{ id: `s-${instanceId}`, name: `Store ${instanceId}`, updatedAt: '2026-12-11T00:00:00Z' }]),
          delete: vi.fn(async () => {}),
          duplicate: vi.fn(async () => null),
          saveThumbnail: vi.fn(async () => {}),
          getThumbnail: vi.fn(async () => null),
          getThumbnails: vi.fn(async () => ({ [`s-${instanceId}`]: 'thumb' })),
          forceSave: vi.fn(async () => {}),
          getRecoveryDraft: vi.fn(() => null),
          clearRecoveryDraft: vi.fn(),
        };
      });

      vi.doMock('$lib/layoutstudio/client/serverStore', async () => {
        await gate;
        return { createServerStore: createServerStoreSpy };
      });

      try {
        const ds = await import('$lib/services/datastore');
        ds.setServerStoreAuthenticated(true);

        // Concurrent localStore calls while import is pending must share a single ServerDataStore instance
        const pList = ds.localStore.list();
        const pThumbs = ds.localStore.getThumbnails();
        const pStore1 = ds.getActiveServerStore();
        const pStore2 = ds.getActiveServerStore();

        releaseImport();
        const [listed, thumbs, s1, s2] = await Promise.all([pList, pThumbs, pStore1, pStore2]);
        expect(createServerStoreSpy).toHaveBeenCalledTimes(1);
        expect(s1).toBe(s2);
        expect(listed[0]?.name).toBe('Store 1');
        expect(thumbs).toEqual({ 's-1': 'thumb' });

        // Toggling auth off mid-flight prevents the in-flight import from populating serverStoreInstance
        gate = createGate();
        ds.setServerStoreAuthenticated(false);
        ds.setServerStoreAuthenticated(true);

        const midFlight = ds.getActiveServerStore();
        // Yield so dynamic import starts awaiting gate, then toggle auth off mid-flight
        await Promise.resolve();
        ds.setServerStoreAuthenticated(false);
        releaseImport();
        const staleStore = await midFlight;

        // Re-authenticating afterward must instantiate a fresh ServerDataStore instead of reusing the stale one
        gate = Promise.resolve();
        ds.setServerStoreAuthenticated(true);
        const freshStore = await ds.getActiveServerStore();
        expect(createServerStoreSpy).toHaveBeenCalledTimes(3);
        expect(freshStore).not.toBe(s1);
        expect(freshStore).not.toBe(staleStore);
      } finally {
        vi.doUnmock('$lib/layoutstudio/client/serverStore');
        vi.resetModules();
      }
    });

    it('preserves ServerDataStore version cache across repeated fetchAuthSession calls for the same user', async () => {
      const db = getDb(dir);
      const alice = registerUser(db, { nickname: 'alice', email: 'alice@example.com', password: 'password123', agreedTerms: true, agreedPrivacy: true }).user;
      const routeFetch = makeRouteFetch(alice);

      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url === '/api/layoutstudio/auth/me') {
            return new Response(
              JSON.stringify({ user: alice, inviteRequired: false }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (url === '/api/layoutstudio/auth/logout') {
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
          }
          return routeFetch(input, init);
        })
      );

      await fetchAuthSession();
      const firstStore = await getActiveServerStore();
      const project = roomProject();
      project.name = 'Initial Save';
      await localStore.save(project);

      // Second fetchAuthSession() for the same user (e.g., EditorCloudBar mount after initializeEditor)
      // must keep the same ServerDataStore instance and cached version so subsequent saves don't 409.
      await fetchAuthSession();
      const secondStore = await getActiveServerStore();
      expect(secondStore).toBe(firstStore);

      project.name = 'Updated Without False Conflict';
      await expect(localStore.save(project)).resolves.toBeUndefined();
      expect((await localStore.load(project.id))?.name).toBe('Updated Without False Conflict');

      await logoutAccount();
    });
  });
});
