import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, resolve, sep } from 'node:path';
import { resolveDataDir } from './db';
import { assertProjectOwner } from './projects';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export type AllowedUploadMime = 'image/png' | 'image/jpeg' | 'image/webp';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class UploadError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'UploadError';
    this.status = status;
  }
}

export function isValidUuid(id: unknown): id is string {
  return typeof id === 'string' && UUID_REGEX.test(id);
}

/** Sniff actual image format from magic bytes rather than trusting declared MIME or extensions. */
export function detectImageMime(buffer: Uint8Array): AllowedUploadMime | null {
  if (
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (buffer.byteLength >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  if (
    buffer.byteLength >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export const sniffImageMime = detectImageMime;

export function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/png':
      return '.png';
    case 'image/jpeg':
      return '.jpg';
    case 'image/webp':
      return '.webp';
    default:
      throw new UploadError(400, '지원하지 않는 이미지 형식입니다.');
  }
}

/** Resolve a filename strictly inside `<dataDir>/uploads`, returning null on any traversal attempt. */
export function resolveUploadPath(dataDir: string, filename: string): string | null {
  if (!filename || basename(filename) !== filename) return null;
  const uploadsDir = resolve(resolveDataDir(dataDir), 'uploads');
  const targetPath = resolve(uploadsDir, filename);
  if (!targetPath.startsWith(uploadsDir + sep)) return null;
  return targetPath;
}

/** Validate magic bytes & 15MB limit, verify project ownership, store file on disk, and record metadata. */
export function saveUpload(
  db: DatabaseSync,
  dataDir: string,
  ownerId: string,
  input: {
    projectId: string;
    buffer: Uint8Array;
    declaredMime: string;
  }
): { id: string; url: string; mime: string; sizeBytes: number } {
  if (!(input.buffer instanceof Uint8Array)) {
    throw new UploadError(400, '이미지 파일 데이터가 올바르지 않습니다.');
  }

  if (input.buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new UploadError(413, '파일 용량은 15MB를 초과할 수 없습니다.');
  }

  assertProjectOwner(db, ownerId, input.projectId, (status, message) => new UploadError(status, message));

  const mime = detectImageMime(input.buffer);
  if (!mime) {
    throw new UploadError(400, '지원하지 않는 이미지 형식입니다. (PNG, JPEG, WebP만 허용)');
  }

  const id = randomUUID();
  const filename = `${id}${extensionForMime(mime)}`;
  const uploadsDir = resolve(resolveDataDir(dataDir), 'uploads');
  mkdirSync(uploadsDir, { recursive: true });
  const targetPath = resolveUploadPath(dataDir, filename);
  if (!targetPath) {
    throw new UploadError(400, '파일 경로를 확인할 수 없습니다.');
  }

  writeFileSync(targetPath, input.buffer, { flag: 'wx' });
  try {
    db.prepare(
      `INSERT INTO uploads (id, owner_id, project_id, mime, size_bytes, filename, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, ownerId, input.projectId, mime, input.buffer.byteLength, filename, new Date().toISOString());
  } catch (err) {
    try {
      unlinkSync(targetPath);
    } catch {
      /* ignore cleanup error */
    }
    throw err;
  }

  return {
    id,
    url: `/api/layoutstudio/uploads/${id}`,
    mime,
    sizeBytes: input.buffer.byteLength,
  };
}

/** Read an uploaded image only when `id` is a valid UUID and the caller is the owner or holds a share token. */
export function readAuthorizedUpload(
  db: DatabaseSync,
  dataDir: string,
  id: string,
  auth: { userId?: string | null; shareToken?: string | null }
): { buffer: Uint8Array; mime: string } | null {
  if (!isValidUuid(id)) return null;

  const row = db
    .prepare('SELECT owner_id, project_id, mime, filename FROM uploads WHERE id = ?')
    .get(id) as
    | { owner_id: string; project_id: string; mime: string; filename: string }
    | undefined;
  if (!row) return null;

  const isOwner = Boolean(auth.userId && row.owner_id === auth.userId);
  let isShared = false;
  if (!isOwner && auth.shareToken) {
    const shareRow = db
      .prepare('SELECT 1 AS ok FROM project_shares WHERE token = ? AND project_id = ?')
      .get(auth.shareToken, row.project_id);
    isShared = Boolean(shareRow);
  }
  if (!isOwner && !isShared) return null;

  const filePath = resolveUploadPath(dataDir, row.filename);
  if (!filePath) return null;

  try {
    const bytes = readFileSync(filePath);
    return {
      buffer: new Uint8Array(bytes),
      mime: row.mime,
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
    throw err;
  }
}
