import type { Project } from '$lib/models/types';
import type { DataStore } from '$lib/services/datastore';
import { ProjectConflictError } from '$lib/services/datastore';
import { copyName, type CopyKind } from '$lib/utils/defaultNames';
import { readProject } from '$lib/utils/projectValidation';

const RECOVERY_DRAFT_PREFIX = 'layoutstudio:recovery-draft:';
const UPLOADABLE_DATA_URL_RE = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

export interface ServerDataStore extends DataStore {
  forceSave(project: Project): Promise<void>;
  getRecoveryDraft(id: string): Project | null;
  clearRecoveryDraft(id: string): void;
}

export interface ServerStoreOptions {
  fetchImpl?: typeof fetch;
  draftStorage?: Storage;
}

class NetworkRequestError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : '네트워크 연결에 실패했습니다.');
    this.name = 'NetworkRequestError';
    this.cause = cause;
  }
}

class TransientServerError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'TransientServerError';
    this.status = status;
  }
}

function createMemoryStorage(): Storage {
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

function draftKey(id: string): string {
  return `${RECOVERY_DRAFT_PREFIX}${id}`;
}

function generateId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `project-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}

function decodeBase64(base64: string): Uint8Array<ArrayBuffer> {
  const clean = base64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const binary = atob(clean);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  const buf = Buffer.from(clean, 'base64');
  const bytes = new Uint8Array(new ArrayBuffer(buf.length));
  bytes.set(buf);
  return bytes;
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; filename: string } | null {
  const match = UPLOADABLE_DATA_URL_RE.exec(dataUrl);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const bytes = decodeBase64(match[2]);
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return {
    blob: new Blob([bytes], { type: mime }),
    filename: `floorplan.${ext}`,
  };
}

async function readErrorPayload(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const parsed = (await res.json()) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    /* ignore non-JSON body */
  }
  return null;
}

async function throwHttpError(res: Response, fallbackMessage: string): Promise<never> {
  const payload = await readErrorPayload(res);
  if (res.status === 409) {
    const serverVersion =
      typeof payload?.serverVersion === 'number' ? payload.serverVersion : undefined;
    const serverUpdatedAt =
      typeof payload?.serverUpdatedAt === 'string' || payload?.serverUpdatedAt === null
        ? (payload.serverUpdatedAt as string | null)
        : undefined;
    throw new ProjectConflictError(serverVersion, serverUpdatedAt);
  }

  const msg = typeof payload?.error === 'string' && payload.error ? payload.error : fallbackMessage;
  if (res.status >= 500) {
    throw new TransientServerError(res.status, msg);
  }
  throw new Error(msg);
}

function hasUncachedUploadableImage(
  project: Project,
  uploadedUrls: Map<string, string>
): boolean {
  return project.floors.some((floor) => {
    const url = floor.backgroundImage?.dataUrl;
    if (!url || !UPLOADABLE_DATA_URL_RE.test(url)) return false;
    return !uploadedUrls.has(`${project.id}:${url}`);
  });
}

function stripUploadableImages(project: Project, uploadedUrls: Map<string, string>): Project {
  const clone = structuredClone(project);
  for (const floor of clone.floors) {
    const url = floor.backgroundImage?.dataUrl;
    if (!url || !UPLOADABLE_DATA_URL_RE.test(url)) continue;
    const cached = uploadedUrls.get(`${project.id}:${url}`);
    if (cached && floor.backgroundImage) {
      floor.backgroundImage.dataUrl = cached;
    } else {
      delete floor.backgroundImage;
    }
  }
  return clone;
}

export function createServerStore(options?: ServerStoreOptions): ServerDataStore {
  const fallbackStorage = createMemoryStorage();
  const versions = new Map<string, number>();
  const uploadedUrls = new Map<string, string>();
  const projectQueues = new Map<string, Promise<void>>();

  function enqueueProjectWrite<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const prev = projectQueues.get(id) ?? Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    const tail = next.then(
      () => {
        if (projectQueues.get(id) === tail) projectQueues.delete(id);
      },
      () => {
        if (projectQueues.get(id) === tail) projectQueues.delete(id);
      }
    );
    projectQueues.set(id, tail);
    return next;
  }

  const getFetch = (): typeof fetch =>
    options?.fetchImpl ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));

  const getDraftStorage = (): Storage | null => {
    if (options?.draftStorage) return options.draftStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
    return fallbackStorage;
  };

  async function request(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    try {
      return await getFetch()(input, { credentials: 'same-origin', ...init });
    } catch (err) {
      throw new NetworkRequestError(err);
    }
  }

  function writeRecoveryDraft(project: Project): void {
    const storage = getDraftStorage();
    if (!storage) return;
    try {
      storage.setItem(draftKey(project.id), JSON.stringify(project));
    } catch {
      /* ignore local draft quota failures */
    }
  }

  function clearRecoveryDraft(id: string): void {
    const storage = getDraftStorage();
    if (!storage) return;
    try {
      storage.removeItem(draftKey(id));
    } catch {
      /* ignore storage errors */
    }
  }

  function getRecoveryDraft(id: string): Project | null {
    const storage = getDraftStorage();
    if (!storage) return null;
    try {
      const raw = storage.getItem(draftKey(id));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      const project = readProject(parsed);
      return project.id === id ? project : null;
    } catch {
      return null;
    }
  }

  function rememberUploadUrl(projectId: string, dataUrl: string, uploadedUrl: string): void {
    if (uploadedUrls.size >= 32) {
      const oldest = uploadedUrls.keys().next().value;
      if (oldest !== undefined) uploadedUrls.delete(oldest);
    }
    uploadedUrls.set(`${projectId}:${dataUrl}`, uploadedUrl);
  }

  function clearCachedUploadUrls(projectId: string): void {
    const prefix = `${projectId}:`;
    for (const key of uploadedUrls.keys()) {
      if (key.startsWith(prefix)) {
        uploadedUrls.delete(key);
      }
    }
  }

  async function uploadImage(projectId: string, dataUrl: string): Promise<string> {
    const cacheKey = `${projectId}:${dataUrl}`;
    const cached = uploadedUrls.get(cacheKey);
    if (cached) return cached;

    const decoded = dataUrlToBlob(dataUrl);
    if (!decoded) return dataUrl;

    const form = new FormData();
    form.append('projectId', projectId);
    form.append('file', decoded.blob, decoded.filename);

    const res = await request('/api/layoutstudio/uploads', {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      if (res.status === 404) {
        throw new ProjectConflictError(0, null);
      }
      await throwHttpError(res, '도면 이미지를 업로드하지 못했습니다.');
    }

    const body = (await res.json()) as { url?: string };
    if (typeof body?.url !== 'string' || !body.url) {
      throw new Error('서버에서 업로드 URL을 반환하지 않았습니다.');
    }
    rememberUploadUrl(projectId, dataUrl, body.url);
    return body.url;
  }

  async function prepareProjectPayload(project: Project): Promise<Project> {
    const clone = structuredClone(project);
    for (const floor of clone.floors) {
      const bg = floor.backgroundImage;
      if (!bg || !UPLOADABLE_DATA_URL_RE.test(bg.dataUrl)) continue;
      bg.dataUrl = await uploadImage(clone.id, bg.dataUrl);
    }
    return clone;
  }

  async function createSkeletonProject(project: Project, force: boolean): Promise<number> {
    const skeleton = stripUploadableImages(project, uploadedUrls);
    const endpoint = force
      ? `/api/layoutstudio/projects/${encodeURIComponent(project.id)}`
      : '/api/layoutstudio/projects';
    const method = force ? 'PUT' : 'POST';
    const res = await request(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: skeleton.id,
        name: skeleton.name,
        data: skeleton,
        expectedVersion: null,
        ...(force ? { force: true } : {}),
      }),
    });
    if (!res.ok) {
      await throwHttpError(res, '프로젝트를 저장하지 못했습니다.');
    }
    const saved = (await res.json()) as { version: number };
    versions.set(project.id, saved.version);
    return saved.version;
  }

  async function persistProject(project: Project, force: boolean): Promise<void> {
    try {
      const knownVersion = versions.get(project.id);
      const needsCreateFirst =
        knownVersion === undefined && hasUncachedUploadableImage(project, uploadedUrls);

      if (needsCreateFirst) {
        const createdVersion = await createSkeletonProject(project, force);
        const payload = await prepareProjectPayload(project);
        const res = await request(`/api/layoutstudio/projects/${encodeURIComponent(project.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: payload.name,
            data: payload,
            expectedVersion: createdVersion,
            ...(force ? { force: true } : {}),
          }),
        });
        if (!res.ok) {
          await throwHttpError(res, '프로젝트를 저장하지 못했습니다.');
        }
        const updated = (await res.json()) as { version: number };
        versions.set(project.id, updated.version);
        clearRecoveryDraft(project.id);
        return;
      }

      let payload: Project;
      try {
        payload = await prepareProjectPayload(project);
      } catch (err) {
        if (force && err instanceof ProjectConflictError && err.serverVersion === 0) {
          await createSkeletonProject(project, true);
          payload = await prepareProjectPayload(project);
        } else {
          throw err;
        }
      }

      if (knownVersion !== undefined || force) {
        const currentKnown = versions.get(project.id);
        const res = await request(`/api/layoutstudio/projects/${encodeURIComponent(project.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: payload.name,
            data: payload,
            ...(force ? { force: true } : { expectedVersion: currentKnown }),
          }),
        });
        if (!res.ok) {
          await throwHttpError(res, '프로젝트를 저장하지 못했습니다.');
        }
        const updated = (await res.json()) as { version: number };
        versions.set(project.id, updated.version);
      } else {
        const res = await request('/api/layoutstudio/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: payload.id,
            name: payload.name,
            data: payload,
            expectedVersion: null,
          }),
        });
        if (!res.ok) {
          await throwHttpError(res, '프로젝트를 저장하지 못했습니다.');
        }
        const created = (await res.json()) as { version: number };
        versions.set(project.id, created.version);
      }

      clearRecoveryDraft(project.id);
    } catch (err) {
      if (err instanceof NetworkRequestError || err instanceof TransientServerError) {
        writeRecoveryDraft(project);
        if (err instanceof NetworkRequestError && err.cause !== undefined) {
          throw err.cause;
        }
      }
      throw err;
    }
  }

  async function fetchProjectEntry(
    id: string
  ): Promise<{
    id: string;
    name: string;
    version: number;
    thumbnail: string | null;
    data: unknown;
    updatedAt?: string;
  } | null> {
    const res = await request(`/api/layoutstudio/projects/${encodeURIComponent(id)}`, {
      method: 'GET',
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      await throwHttpError(res, '프로젝트를 불러오지 못했습니다.');
    }
    const body = (await res.json()) as {
      project: {
        id: string;
        name: string;
        version: number;
        thumbnail: string | null;
        data: unknown;
        updatedAt?: string;
      };
    };
    return body.project;
  }

  return {
    async has(id) {
      return (await fetchProjectEntry(id)) !== null;
    },

    async assertCurrent(id) {
      const entry = await fetchProjectEntry(id);
      const expected = versions.get(id);
      if (expected !== undefined) {
        if (!entry) throw new ProjectConflictError(0, null);
        if (entry.version !== expected) {
          throw new ProjectConflictError(entry.version, entry.updatedAt ?? null);
        }
        return;
      }
      if (entry) {
        throw new ProjectConflictError(entry.version, entry.updatedAt ?? null);
      }
    },

    async save(project) {
      const snapshot = structuredClone(project);
      await enqueueProjectWrite(snapshot.id, () => persistProject(snapshot, false));
    },

    async forceSave(project) {
      const snapshot = structuredClone(project);
      await enqueueProjectWrite(snapshot.id, () => persistProject(snapshot, true));
    },

    async saveCopy(project, kind: CopyKind = 'recovered') {
      const copy = readProject(project);
      copy.name = copyName(copy.name, kind);
      copy.createdAt = copy.updatedAt = new Date();
      copy.id = generateId();

      await enqueueProjectWrite(copy.id, async () => {
        // Re-upload any referenced server upload URLs so deleting the original never breaks the copy.
        for (const floor of copy.floors) {
          const bgUrl = floor.backgroundImage?.dataUrl;
          if (bgUrl && bgUrl.startsWith('/api/layoutstudio/uploads/')) {
            try {
              const imgRes = await request(bgUrl, { method: 'GET' });
              if (imgRes.ok) {
                const blob = await imgRes.blob();
                if (!versions.has(copy.id)) {
                  await createSkeletonProject(copy, false);
                }
                const form = new FormData();
                form.append('projectId', copy.id);
                form.append('file', blob, 'floorplan.png');
                const upRes = await request('/api/layoutstudio/uploads', { method: 'POST', body: form });
                if (upRes.ok) {
                  const uploaded = (await upRes.json()) as { url: string };
                  if (floor.backgroundImage) floor.backgroundImage.dataUrl = uploaded.url;
                }
              }
            } catch {
              /* preserve existing upload URL if fetch/copy fails */
            }
          }
        }

        await persistProject(copy, false);
      });
      return copy;
    },

    async load(id) {
      const entry = await fetchProjectEntry(id);
      if (!entry) {
        versions.delete(id);
        return null;
      }
      const project = readProject(entry.data);
      if (project.id !== id) {
        throw new Error('The saved project ID does not match its library entry.');
      }
      if (typeof entry.version === 'number') {
        versions.set(id, entry.version);
      }
      return project;
    },

    async list() {
      const res = await request('/api/layoutstudio/projects', { method: 'GET' });
      if (!res.ok) {
        await throwHttpError(res, '프로젝트 목록을 불러오지 못했습니다.');
      }
      const body = (await res.json()) as {
        projects: Array<{ id: string; name: string; updatedAt: string; thumbnail?: string | null }>;
      };
      return body.projects.map((p) => ({
        id: p.id,
        name: p.name,
        updatedAt: p.updatedAt,
      }));
    },

    async delete(id) {
      await enqueueProjectWrite(id, async () => {
        const res = await request(`/api/layoutstudio/projects/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (res.status === 404) {
          clearCachedUploadUrls(id);
          throw new ProjectConflictError(0, null);
        }
        if (!res.ok) {
          await throwHttpError(res, '프로젝트를 삭제하지 못했습니다.');
        }
        // Retain a non-null baseline (0 if never loaded) so this tab cannot silently recreate a deleted plan.
        if (!versions.has(id)) versions.set(id, 0);
        clearCachedUploadUrls(id);
        clearRecoveryDraft(id);
      });
    },

    async duplicate(id) {
      const entry = await fetchProjectEntry(id);
      if (!entry) return null;
      const original = readProject(entry.data);
      if (original.id !== id) {
        throw new Error('The saved project ID does not match its library entry.');
      }
      const dup = await this.saveCopy(original, 'copy');
      if (entry.thumbnail) {
        await this.saveThumbnail(dup.id, entry.thumbnail);
      }
      return dup;
    },

    async saveThumbnail(id, dataUrl) {
      try {
        await request(
          `/api/layoutstudio/projects/${encodeURIComponent(id)}/thumbnail`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dataUrl }),
          }
        );
      } catch {
        /* Previews are optional; a failed preview cannot invalidate a saved plan. */
      }
    },

    async getThumbnail(id) {
      try {
        const entry = await fetchProjectEntry(id);
        return entry?.thumbnail ?? null;
      } catch {
        return null;
      }
    },

    async getThumbnails() {
      try {
        const res = await request('/api/layoutstudio/projects', { method: 'GET' });
        if (!res.ok) return {};
        const body = (await res.json()) as {
          projects: Array<{ id: string; thumbnail?: string | null }>;
        };
        const out: Record<string, string> = {};
        for (const p of body.projects) {
          if (typeof p.thumbnail === 'string' && p.thumbnail.length > 0) {
            out[p.id] = p.thumbnail;
          }
        }
        return out;
      } catch {
        return {};
      }
    },

    getRecoveryDraft,
    clearRecoveryDraft,
  };
}
