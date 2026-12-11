import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

let db: DatabaseSync | null = null;
let activeDir: string | null = null;

/** Resolve the LayoutStudio data directory (explicit argument > DATA_DIR env > ./data). */
export function resolveDataDir(dataDir?: string): string {
  const raw = dataDir !== undefined ? dataDir : process.env.DATA_DIR;
  return resolve(raw?.trim() || './data');
}

const SCHEMA_SQL = `
  PRAGMA busy_timeout = 5000;
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    username_lower TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    thumbnail TEXT,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id, updated_at);

  CREATE TABLE IF NOT EXISTS project_shares (
    token TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shared_templates (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    area_sqm REAL,
    description TEXT,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS uploads (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    mime TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    filename TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_uploads_project ON uploads(project_id);
`;

/** Open (or reuse) the singleton SQLite WAL database and ensure data/uploads directories exist. */
export function getDb(dataDir?: string): DatabaseSync {
  const dir = resolveDataDir(dataDir);
  if (db && activeDir === dir) return db;

  closeDb();
  mkdirSync(join(dir, 'uploads'), { recursive: true });

  const instance = new DatabaseSync(join(dir, 'layoutstudio.db'));
  try {
    instance.exec(SCHEMA_SQL);
  } catch (err) {
    try {
      instance.close();
    } catch {
      /* ignore close error */
    }
    throw err;
  }

  db = instance;
  activeDir = dir;
  return db;
}

/** Close the cached SQLite connection if open. */
export function closeDb(): void {
  if (!db) return;
  try {
    db.close();
  } finally {
    db = null;
    activeDir = null;
  }
}
