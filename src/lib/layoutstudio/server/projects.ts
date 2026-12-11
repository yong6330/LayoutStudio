import type { DatabaseSync } from 'node:sqlite';
import { unlinkSync } from 'node:fs';
import { basename, dirname, resolve, sep } from 'node:path';
import { json } from '@sveltejs/kit';
import { resolveDataDir } from './db';

export const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const MAX_PROJECT_JSON_BYTES = 16 * 1024 * 1024;
const VALID_PROJECT_ID_REGEX = /^[^\x00-\x1f\x7f/\\]+$/;
const VALID_THUMBNAIL_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i;
const MAX_THUMBNAIL_CHARS = 2 * 1024 * 1024;

export interface ProjectSummary {
  id: string;
  name: string;
  version: number;
  thumbnail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredProject {
  id: string;
  ownerId: string;
  name: string;
  version: number;
  thumbnail: string | null;
  data: unknown;
  createdAt: string;
  updatedAt: string;
}

export class ProjectError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ProjectError';
    this.status = status;
  }
}

export class VersionConflictError extends Error {
  readonly status = 409;
  readonly serverVersion: number;
  readonly serverUpdatedAt: string | null;

  constructor(serverVersion: number, serverUpdatedAt: string | null) {
    super('프로젝트가 다른 기기 또는 탭에서 수정되었습니다.');
    this.name = 'VersionConflictError';
    this.serverVersion = serverVersion;
    this.serverUpdatedAt = serverUpdatedAt;
  }
}

export function jsonNoStore(data: unknown, status = 200): Response {
  return json(data, { status, headers: NO_STORE });
}

export function unauthorizedResponse(): Response {
  return jsonNoStore({ error: '로그인이 필요합니다.' }, 401);
}

export function handleProjectWriteError(err: unknown): Response | null {
  if (err instanceof VersionConflictError) {
    return jsonNoStore(
      {
        error: 'conflict',
        serverVersion: err.serverVersion,
        serverUpdatedAt: err.serverUpdatedAt,
      },
      409
    );
  }
  if (err instanceof ProjectError) {
    return jsonNoStore({ error: err.message }, err.status);
  }
  return null;
}

/** Resolve the data directory backed by `db` when opened from disk, falling back to `resolveDataDir()`. */
export function resolveDataDirForDb(db: DatabaseSync, dataDir?: string): string {
  if (dataDir !== undefined) return resolveDataDir(dataDir);
  const list = db.prepare('PRAGMA database_list').all() as { name?: string; file?: string }[];
  const mainFile = list.find((entry) => entry.name === 'main')?.file;
  if (mainFile) return dirname(mainFile);
  return resolveDataDir();
}

export function isValidProjectId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length > 0 &&
    id.length <= 128 &&
    id.trim() === id &&
    id !== '.' &&
    id !== '..' &&
    VALID_PROJECT_ID_REGEX.test(id)
  );
}

export function assertValidProjectId(
  id: unknown,
  makeError: (status: number, message: string) => Error = (status, message) => new ProjectError(status, message)
): string {
  if (!isValidProjectId(id)) {
    throw makeError(400, '유효하지 않은 프로젝트 ID입니다.');
  }
  return id;
}

/** Verify `projectId` exists and is owned by `ownerId`, throwing 404 or 403 via `makeError`. */
export function assertProjectOwner(
  db: DatabaseSync,
  ownerId: string,
  projectId: string,
  makeError: (status: number, message: string) => Error = (status, message) => new ProjectError(status, message)
): void {
  const validId = assertValidProjectId(projectId, makeError);
  const row = db
    .prepare('SELECT owner_id FROM projects WHERE id = ?')
    .get(validId) as { owner_id: string } | undefined;
  if (!row) {
    throw makeError(404, '프로젝트를 찾을 수 없습니다.');
  }
  if (row.owner_id !== ownerId) {
    throw makeError(403, '프로젝트에 접근할 권한이 없습니다.');
  }
}

/** List project summaries owned by `ownerId`, ordered by most recently updated. */
export function listProjects(db: DatabaseSync, ownerId: string): ProjectSummary[] {
  const rows = db
    .prepare(
      `SELECT id, name, version, thumbnail, created_at, updated_at
       FROM projects
       WHERE owner_id = ?
       ORDER BY updated_at DESC`
    )
    .all(ownerId) as {
    id: string;
    name: string;
    version: number;
    thumbnail: string | null;
    created_at: string;
    updated_at: string;
  }[];

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    version: row.version,
    thumbnail: row.thumbnail,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

/** Fetch a single project only if it is owned by `ownerId`. */
export function getProjectForOwner(db: DatabaseSync, ownerId: string, id: string): StoredProject | null {
  if (!isValidProjectId(id)) return null;
  const row = db
    .prepare(
      `SELECT id, owner_id, name, version, thumbnail, data_json, created_at, updated_at
       FROM projects
       WHERE id = ? AND owner_id = ?`
    )
    .get(id, ownerId) as
    | {
        id: string;
        owner_id: string;
        name: string;
        version: number;
        thumbnail: string | null;
        data_json: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row) return null;

  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    version: row.version,
    thumbnail: row.thumbnail,
    data: JSON.parse(row.data_json) as unknown,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Create or update an owner-scoped project with optimistic version locking. */
export function upsertProject(
  db: DatabaseSync,
  ownerId: string,
  input: {
    id: string;
    name: string;
    data: unknown;
    expectedVersion?: number | null;
    force?: boolean;
  }
): { version: number; updatedAt: string } {
  const id = assertValidProjectId(input.id);
  if (typeof input.name !== 'string') {
    throw new ProjectError(400, '프로젝트 이름이 올바르지 않습니다.');
  }
  const name = input.name.trim() || '제목 없는 프로젝트';

  if (!input.data || typeof input.data !== 'object' || Array.isArray(input.data)) {
    throw new ProjectError(400, '프로젝트 데이터가 올바르지 않습니다.');
  }

  let dataJson: string;
  try {
    dataJson = JSON.stringify(input.data);
  } catch {
    throw new ProjectError(400, '프로젝트 데이터를 JSON으로 직렬화할 수 없습니다.');
  }
  if (Buffer.byteLength(dataJson, 'utf8') > MAX_PROJECT_JSON_BYTES) {
    throw new ProjectError(413, '프로젝트 데이터 크기가 허용 한도를 초과했습니다.');
  }

  if (input.expectedVersion !== undefined && input.expectedVersion !== null) {
    if (
      typeof input.expectedVersion !== 'number' ||
      !Number.isSafeInteger(input.expectedVersion) ||
      input.expectedVersion < 0
    ) {
      throw new ProjectError(400, '버전 정보가 올바르지 않습니다.');
    }
  }

  const force = input.force === true;
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare('SELECT owner_id, version, updated_at FROM projects WHERE id = ?')
      .get(id) as { owner_id: string; version: number; updated_at: string } | undefined;

    if (!existing) {
      if (!force && input.expectedVersion !== undefined && input.expectedVersion !== null) {
        throw new VersionConflictError(0, null);
      }
      db.prepare(
        `INSERT INTO projects (id, owner_id, name, version, thumbnail, data_json, created_at, updated_at)
         VALUES (?, ?, ?, 1, NULL, ?, ?, ?)`
      ).run(id, ownerId, name, dataJson, now, now);
      db.exec('COMMIT');
      return { version: 1, updatedAt: now };
    }

    if (existing.owner_id !== ownerId) {
      throw new ProjectError(403, '프로젝트에 접근할 권한이 없습니다.');
    }

    if (!force && input.expectedVersion !== existing.version) {
      throw new VersionConflictError(existing.version, existing.updated_at);
    }

    const nextVersion = existing.version + 1;
    db.prepare(
      `UPDATE projects
       SET name = ?, version = ?, data_json = ?, updated_at = ?
       WHERE id = ? AND owner_id = ?`
    ).run(name, nextVersion, dataJson, now, id, ownerId);
    db.exec('COMMIT');
    return { version: nextVersion, updatedAt: now };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore rollback error */
    }
    throw err;
  }
}

/** Delete an owned project and remove its orphaned upload files from disk. */
export function deleteProjectForOwner(
  db: DatabaseSync,
  ownerId: string,
  id: string,
  dataDir?: string
): boolean {
  if (!isValidProjectId(id)) return false;

  let uploadFilenames: string[] = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    const rows = db
      .prepare('SELECT filename FROM uploads WHERE project_id = ? AND owner_id = ?')
      .all(id, ownerId) as { filename: string }[];
    uploadFilenames = rows.map((row) => row.filename);

    const res = db.prepare('DELETE FROM projects WHERE id = ? AND owner_id = ?').run(id, ownerId);
    db.exec('COMMIT');
    if (res.changes === 0) return false;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* ignore rollback error */
    }
    throw err;
  }

  const uploadsDir = resolve(resolveDataDirForDb(db, dataDir), 'uploads');
  for (const filename of uploadFilenames) {
    if (!filename || basename(filename) !== filename) continue;
    const targetPath = resolve(uploadsDir, filename);
    if (!targetPath.startsWith(uploadsDir + sep)) continue;
    try {
      unlinkSync(targetPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        console.warn('Failed to remove upload file on project delete:', filename, err);
      }
    }
  }
  return true;
}

/** Store a validated raster data-URL thumbnail for an owned project without incrementing version. */
export function saveThumbnailForOwner(
  db: DatabaseSync,
  ownerId: string,
  id: string,
  dataUrl: string
): void {
  if (
    typeof dataUrl !== 'string' ||
    dataUrl.length > MAX_THUMBNAIL_CHARS ||
    !VALID_THUMBNAIL_REGEX.test(dataUrl)
  ) {
    throw new ProjectError(400, '유효한 썸네일 이미지 형식이 아닙니다.');
  }

  assertProjectOwner(db, ownerId, id);
  db.prepare('UPDATE projects SET thumbnail = ? WHERE id = ? AND owner_id = ?').run(dataUrl, id, ownerId);
}
