import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { KOREAN_APARTMENTS_SEED } from '../koreanApartmentsSeed';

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
    nickname TEXT,
    email TEXT,
    email_lower TEXT,
    password_hash TEXT NOT NULL,
    agreed_terms_at TEXT,
    agreed_privacy_at TEXT,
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

  CREATE TABLE IF NOT EXISTS apartments (
    id TEXT PRIMARY KEY,
    complex_name TEXT NOT NULL,
    sido TEXT NOT NULL DEFAULT '',
    sigungu TEXT NOT NULL DEFAULT '',
    dong TEXT NOT NULL DEFAULT '',
    road_address TEXT NOT NULL DEFAULT '',
    households INTEGER,
    built_year INTEGER,
    area_types_json TEXT NOT NULL DEFAULT '["59㎡","84㎡"]',
    source TEXT NOT NULL DEFAULT 'seed',
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_apartments_name ON apartments(complex_name);
  CREATE INDEX IF NOT EXISTS idx_apartments_sigungu ON apartments(sigungu);

  CREATE VIRTUAL TABLE IF NOT EXISTS apartments_fts USING fts5(
    complex_name,
    sido,
    sigungu,
    dong,
    road_address,
    content='apartments',
    content_rowid='rowid',
    tokenize='unicode61'
  );

  CREATE TRIGGER IF NOT EXISTS apartments_ai AFTER INSERT ON apartments BEGIN
    INSERT INTO apartments_fts(rowid, complex_name, sido, sigungu, dong, road_address)
    VALUES (new.rowid, new.complex_name, new.sido, new.sigungu, new.dong, new.road_address);
  END;

  CREATE TRIGGER IF NOT EXISTS apartments_ad AFTER DELETE ON apartments BEGIN
    INSERT INTO apartments_fts(apartments_fts, rowid, complex_name, sido, sigungu, dong, road_address)
    VALUES ('delete', old.rowid, old.complex_name, old.sido, old.sigungu, old.dong, old.road_address);
  END;

  CREATE TRIGGER IF NOT EXISTS apartments_au AFTER UPDATE ON apartments BEGIN
    INSERT INTO apartments_fts(apartments_fts, rowid, complex_name, sido, sigungu, dong, road_address)
    VALUES ('delete', old.rowid, old.complex_name, old.sido, old.sigungu, old.dong, old.road_address);
    INSERT INTO apartments_fts(rowid, complex_name, sido, sigungu, dong, road_address)
    VALUES (new.rowid, new.complex_name, new.sido, new.sigungu, new.dong, new.road_address);
  END;

  CREATE TABLE IF NOT EXISTS apartment_floorplans (
    id TEXT PRIMARY KEY,
    apartment_id TEXT NOT NULL REFERENCES apartments(id) ON DELETE CASCADE,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    area_label TEXT NOT NULL,
    area_sqm REAL NOT NULL,
    bay_label TEXT NOT NULL DEFAULT '',
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_apartment_floorplans_apt ON apartment_floorplans(apartment_id);

  CREATE TABLE IF NOT EXISTS notice_dismissals (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notice_id TEXT NOT NULL,
    revision TEXT NOT NULL,
    dismissed_at TEXT NOT NULL,
    PRIMARY KEY (user_id, notice_id, revision)
  );
`;

const USER_MIGRATION_COLUMNS = [
  'nickname',
  'email',
  'email_lower',
  'agreed_terms_at',
  'agreed_privacy_at',
] as const;

/** Safely upgrade pre-existing `users` tables to support separate nickname, email, and consent timestamps. */
function migrateUsersTable(instance: DatabaseSync): void {
  const columns = instance.prepare('PRAGMA table_info(users)').all() as { name: string }[];
  const existing = new Set(columns.map((c) => c.name));
  for (const col of USER_MIGRATION_COLUMNS) {
    if (!existing.has(col)) {
      instance.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT`);
    }
  }
  instance.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(email_lower) WHERE email_lower IS NOT NULL'
  );
}

/** Seed curated Korean apartment complexes into an empty `apartments` table (idempotent). */
export function seedApartmentsIfEmpty(instance: DatabaseSync): void {
  const row = instance.prepare('SELECT COUNT(*) AS cnt FROM apartments').get() as { cnt: number } | undefined;
  if ((row?.cnt ?? 0) > 0) return;

  const now = new Date().toISOString();
  const stmt = instance.prepare(
    `INSERT INTO apartments (
       id, complex_name, sido, sigungu, dong, road_address,
       households, built_year, area_types_json, source, created_by, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'seed', NULL, ?)
     ON CONFLICT(id) DO NOTHING`
  );

  instance.exec('BEGIN IMMEDIATE');
  try {
    for (const apt of KOREAN_APARTMENTS_SEED) {
      stmt.run(
        apt.id,
        apt.complexName,
        apt.sido,
        apt.sigungu,
        apt.dong,
        apt.roadAddress,
        apt.households,
        apt.builtYear,
        JSON.stringify(apt.areaTypes),
        now
      );
    }
    instance.exec('COMMIT');
  } catch (err) {
    try {
      instance.exec('ROLLBACK');
    } catch {
      /* ignore rollback error */
    }
    throw err;
  }
}

/** Open (or reuse) the singleton SQLite WAL database and ensure data/uploads directories exist. */
export function getDb(dataDir?: string): DatabaseSync {
  const dir = resolveDataDir(dataDir);
  if (db && activeDir === dir) return db;

  closeDb();
  mkdirSync(join(dir, 'uploads'), { recursive: true });

  const instance = new DatabaseSync(join(dir, 'layoutstudio.db'));
  try {
    instance.exec(SCHEMA_SQL);
    migrateUsersTable(instance);
    seedApartmentsIfEmpty(instance);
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
