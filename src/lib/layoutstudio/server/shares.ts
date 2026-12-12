import type { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { resolveDataDir } from './db';
import { assertProjectOwner, resolveDataDirForDb, type StoredProject } from './projects';
import { extensionForMime, resolveUploadPath } from './uploads';

const UPLOAD_URL_REGEX =
  /^\/api\/layoutstudio\/uploads\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\?.*)?$/i;

export class ShareError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ShareError';
    this.status = status;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function mapUploadUrls(value: unknown, transform: (uploadId: string, original: string) => string): unknown {
  if (typeof value === 'string') {
    const match = UPLOAD_URL_REGEX.exec(value);
    return match ? transform(match[1].toLowerCase(), value) : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => mapUploadUrls(item, transform));
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__') continue;
      out[k] = mapUploadUrls(v, transform);
    }
    return out;
  }
  return value;
}

function collectUploadIds(value: unknown, ids: Set<string>): void {
  if (typeof value === 'string') {
    const match = UPLOAD_URL_REGEX.exec(value);
    if (match) ids.add(match[1].toLowerCase());
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectUploadIds(item, ids);
    return;
  }
  if (isPlainObject(value)) {
    for (const v of Object.values(value)) collectUploadIds(v, ids);
  }
}

/** Issue an unguessable share token for a project owned by `ownerId`. */
export function createShareLink(db: DatabaseSync, ownerId: string, projectId: string): { token: string } {
  assertProjectOwner(db, ownerId, projectId, (status, message) => new ShareError(status, message));
  const token = randomBytes(24).toString('base64url');
  db.prepare(
    'INSERT INTO project_shares (token, project_id, owner_id, created_at) VALUES (?, ?, ?, ?)'
  ).run(token, projectId, ownerId, new Date().toISOString());
  return { token };
}

/** Resolve a public read-only project snapshot by share token, appending `?share=` to upload URLs. */
export function getSharedProject(
  db: DatabaseSync,
  token: string
): { projectId: string; name: string; data: unknown; ownerName: string } | null {
  if (typeof token !== 'string' || token.length === 0 || token.length > 256) return null;

  const row = db
    .prepare(
      `SELECT p.id AS project_id, p.name, p.data_json, COALESCE(NULLIF(TRIM(u.nickname), ''), u.username) AS owner_name
       FROM project_shares s
       JOIN projects p ON p.id = s.project_id
       JOIN users u ON u.id = p.owner_id
       WHERE s.token = ?`
    )
    .get(token) as
    | { project_id: string; name: string; data_json: string; owner_name: string }
    | undefined;
  if (!row) return null;

  const encodedToken = encodeURIComponent(token);
  const parsed = JSON.parse(row.data_json) as unknown;
  const data = mapUploadUrls(parsed, (uploadId) => `/api/layoutstudio/uploads/${uploadId}?share=${encodedToken}`);

  return {
    projectId: row.project_id,
    name: row.name,
    data,
    ownerName: row.owner_name,
  };
}

/** Clone a shared project (and its referenced upload files) into `targetOwnerId`'s library. */
export function cloneSharedProject(
  db: DatabaseSync,
  targetOwnerId: string,
  token: string,
  dataDir?: string
): StoredProject {
  if (typeof token !== 'string' || token.length === 0 || token.length > 256) {
    throw new ShareError(404, '공유된 프로젝트를 찾을 수 없습니다.');
  }

  const row = db
    .prepare(
      `SELECT p.id AS project_id, p.name, p.thumbnail, p.data_json
       FROM project_shares s
       JOIN projects p ON p.id = s.project_id
       WHERE s.token = ?`
    )
    .get(token) as
    | { project_id: string; name: string; thumbnail: string | null; data_json: string }
    | undefined;
  if (!row) {
    throw new ShareError(404, '공유된 프로젝트를 찾을 수 없습니다.');
  }

  const resolvedDir = resolveDataDirForDb(db, dataDir);
  const parsed = JSON.parse(row.data_json) as unknown;
  const referencedIds = new Set<string>();
  collectUploadIds(parsed, referencedIds);

  const copiedFiles: string[] = [];
  const uploadIdMap = new Map<string, string>();
  const clonedUploads: Array<{
    id: string;
    mime: string;
    sizeBytes: number;
    filename: string;
  }> = [];

  try {
    if (referencedIds.size > 0) {
      mkdirSync(resolve(resolveDataDir(resolvedDir), 'uploads'), { recursive: true });
      const selectUpload = db.prepare(
        'SELECT id, mime, size_bytes, filename FROM uploads WHERE id = ? AND project_id = ?'
      );
      for (const oldId of referencedIds) {
        const uploadRow = selectUpload.get(oldId, row.project_id) as
          | { id: string; mime: string; size_bytes: number; filename: string }
          | undefined;
        if (!uploadRow) continue;

        const srcPath = resolveUploadPath(resolvedDir, uploadRow.filename);
        if (!srcPath || !existsSync(srcPath)) continue;

        const newUploadId = randomUUID();
        const newFilename = `${newUploadId}${extensionForMime(uploadRow.mime)}`;
        const destPath = resolveUploadPath(resolvedDir, newFilename);
        if (!destPath) continue;

        copyFileSync(srcPath, destPath);
        copiedFiles.push(destPath);
        uploadIdMap.set(oldId, newUploadId);
        clonedUploads.push({
          id: newUploadId,
          mime: uploadRow.mime,
          sizeBytes: uploadRow.size_bytes,
          filename: newFilename,
        });
      }
    }

    const newProjectId = randomUUID();
    const clonedName = `${row.name} (복사본)`;
    const now = new Date().toISOString();

    const rewritten = mapUploadUrls(parsed, (oldId, original) => {
      const mapped = uploadIdMap.get(oldId);
      return mapped ? `/api/layoutstudio/uploads/${mapped}` : original;
    });

    if (isPlainObject(rewritten)) {
      rewritten.id = newProjectId;
      if (typeof rewritten.name === 'string') rewritten.name = clonedName;
      if ('createdAt' in rewritten) rewritten.createdAt = now;
      if ('updatedAt' in rewritten) rewritten.updatedAt = now;
    }

    const clonedJson = JSON.stringify(rewritten);

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO projects (id, owner_id, name, version, thumbnail, data_json, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, ?, ?, ?)`
      ).run(newProjectId, targetOwnerId, clonedName, row.thumbnail, clonedJson, now, now);

      const insertUpload = db.prepare(
        `INSERT INTO uploads (id, owner_id, project_id, mime, size_bytes, filename, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const upload of clonedUploads) {
        insertUpload.run(
          upload.id,
          targetOwnerId,
          newProjectId,
          upload.mime,
          upload.sizeBytes,
          upload.filename,
          now
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* ignore rollback error */
      }
      throw err;
    }

    return {
      id: newProjectId,
      ownerId: targetOwnerId,
      name: clonedName,
      version: 1,
      thumbnail: row.thumbnail,
      data: rewritten,
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    for (const filePath of copiedFiles) {
      try {
        unlinkSync(filePath);
      } catch {
        /* ignore cleanup error */
      }
    }
    throw err;
  }
}
