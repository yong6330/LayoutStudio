#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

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
`;

const HEADER_ALIASES = {
  code: ['단지고유번호', '단지코드', '공동주택코드', '고유번호', 'kaptcode', 'id'],
  complexName: [
    '단지명',
    '공동주택명',
    '아파트명',
    '단지명칭',
    '단지명_공시가격',
    '단지명_건축물대장',
    '단지명_도로명주소',
    '건물명',
    'kaptname',
    'complex_name',
  ],
  complexNameAlt1: ['단지명_건축물대장'],
  complexNameAlt2: ['단지명_도로명주소'],
  kind: ['단지종류', '공동주택종류', '유형'],
  sido: ['시도명', '시도', '광역시도', 'as1', 'sido'],
  sigungu: ['시군구명', '시군구', '자치구', 'as2', 'sigungu'],
  dong: ['법정동명', '법정동', '읍면동', '읍면동명', '행정동', '동리', '동', 'as3', 'dong'],
  jibunAddress: ['주소', '지번주소', '단지주소', 'kaptaddr'],
  roadAddress: ['도로명주소', '도로명 주소', '도로명', 'dorojuso', 'road_address'],
  households: ['총세대수', '세대수', '총 세대수', '세대 수', '분양세대수', 'kaptdacnt', 'households'],
  builtYear: ['사용승인일', '준공년도', '준공연도', '사용검사일', '건축년도', '준공일', 'kaptusedate', 'built_year'],
  areaTypes: ['전용면적', '면적타입', '전용면적별세대현황', '공급면적', 'area_types'],
};

const DEFAULT_AREA_TYPES = ['59㎡', '84㎡'];

/** Decode raw CSV bytes as UTF-8 (BOM-safe) or fall back to EUC-KR when UTF-8 fails or yields replacement chars. */
export function decodeCsvBuffer(bytes) {
  let encoding = 'utf-8';
  let text = '';
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (text.includes('\uFFFD')) {
      encoding = 'euc-kr';
      text = new TextDecoder('euc-kr').decode(bytes);
    }
  } catch {
    encoding = 'euc-kr';
    text = new TextDecoder('euc-kr').decode(bytes);
  }
  return {
    encoding,
    text: text.replace(/^\uFEFF/, ''),
  };
}

/** Parse RFC 4180 CSV text into rows of string cells. */
export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((value) => value.trim().length > 0));
}

function findColumnIndex(headers, aliases) {
  const normalized = headers.map((h) => h.replace(/^\uFEFF/, '').trim().toLowerCase());
  const compact = normalized.map((h) => h.replace(/\s+/g, ''));

  for (const alias of aliases) {
    const target = alias.toLowerCase();
    const idx = normalized.indexOf(target);
    if (idx >= 0) return idx;
  }
  for (const alias of aliases) {
    const target = alias.toLowerCase().replace(/\s+/g, '');
    const idx = compact.indexOf(target);
    if (idx >= 0) return idx;
  }
  return -1;
}

function parseHouseholds(raw) {
  if (!raw) return null;
  const cleaned = raw.replace(/[,\s명세대]/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  const num = Number.parseInt(cleaned, 10);
  return num >= 1 && num <= 100000 ? num : null;
}

function parseBuiltYear(raw) {
  if (!raw) return null;
  const match = raw.match(/(19\d{2}|20\d{2})/);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  return year >= 1950 && year <= 2100 ? year : null;
}

function parseAreaTypes(raw) {
  if (!raw || !raw.trim()) return [...DEFAULT_AREA_TYPES];
  const explicitUnitMatches = [...raw.matchAll(/(\d+(?:\.\d+)?)\s*(?:㎡|m²|m2)/gi)].map((m) => m[1]);
  const matches =
    explicitUnitMatches.length > 0
      ? explicitUnitMatches
      : /세대/.test(raw)
        ? []
        : raw.match(/\d+(?:\.\d+)?/g) ?? [];
  if (matches.length === 0) return [...DEFAULT_AREA_TYPES];

  const deduped = [];
  const seen = new Set();
  for (const numStr of matches) {
    const val = Number.parseFloat(numStr);
    if (!Number.isFinite(val) || val < 10 || val > 500) continue;
    const label = `${Math.round(val)}㎡`;
    if (!seen.has(label)) {
      seen.add(label);
      deduped.push(label);
    }
    if (deduped.length >= 12) break;
  }
  return deduped.length > 0 ? deduped : [...DEFAULT_AREA_TYPES];
}

function inferAddressParts(roadAddress, sido, sigungu, dong) {
  if (!roadAddress || (sido && sigungu)) {
    return { sido, sigungu, dong };
  }
  const parts = roadAddress.trim().split(/\s+/);
  return {
    sido: sido || parts[0] || '',
    sigungu: sigungu || parts[1] || '',
    dong: dong || (parts[2] && /[동읍면리가]$/.test(parts[2]) ? parts[2] : ''),
  };
}

function makeDeterministicId(code, complexName, sido, sigungu, roadAddress) {
  const cleanCode = code.trim().replace(/[^A-Za-z0-9_-]/g, '');
  if (cleanCode) {
    return `apt_csv_${cleanCode}`.slice(0, 120);
  }
  const digest = createHash('sha256')
    .update(`${complexName}|${sido}|${sigungu}|${roadAddress}`)
    .digest('hex')
    .slice(0, 16);
  return `apt_csv_${digest}`;
}

/** Import apartment complexes from a `data.go.kr` CSV file into LayoutStudio SQLite DB. */
export function importApartmentsFromCsv({ csvPath, dataDir, onlyApartments = false }) {
  const resolvedCsvPath = resolve(csvPath);
  const resolvedDataDir = resolve(dataDir || process.env.DATA_DIR?.trim() || './data');
  mkdirSync(join(resolvedDataDir, 'uploads'), { recursive: true });

  const rawBytes = readFileSync(resolvedCsvPath);
  const { encoding, text } = decodeCsvBuffer(rawBytes);
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error('CSV 파일에 헤더와 데이터 행이 필요합니다.');
  }

  const headers = rows[0];
  const col = {
    code: findColumnIndex(headers, HEADER_ALIASES.code),
    complexName: findColumnIndex(headers, HEADER_ALIASES.complexName),
    complexNameAlt1: findColumnIndex(headers, HEADER_ALIASES.complexNameAlt1),
    complexNameAlt2: findColumnIndex(headers, HEADER_ALIASES.complexNameAlt2),
    kind: findColumnIndex(headers, HEADER_ALIASES.kind),
    sido: findColumnIndex(headers, HEADER_ALIASES.sido),
    sigungu: findColumnIndex(headers, HEADER_ALIASES.sigungu),
    dong: findColumnIndex(headers, HEADER_ALIASES.dong),
    jibunAddress: findColumnIndex(headers, HEADER_ALIASES.jibunAddress),
    roadAddress: findColumnIndex(headers, HEADER_ALIASES.roadAddress),
    households: findColumnIndex(headers, HEADER_ALIASES.households),
    builtYear: findColumnIndex(headers, HEADER_ALIASES.builtYear),
    areaTypes: findColumnIndex(headers, HEADER_ALIASES.areaTypes),
  };

  if (col.complexName < 0) {
    throw new Error('CSV 헤더에서 단지명 컬럼(단지명/공동주택명)을 찾을 수 없습니다.');
  }

  const db = new DatabaseSync(join(resolvedDataDir, 'layoutstudio.db'));
  let imported = 0;
  let skipped = 0;

  try {
    db.exec(SCHEMA_SQL);
    const now = new Date().toISOString();
    const stmt = db.prepare(
      `INSERT INTO apartments (
         id, complex_name, sido, sigungu, dong, road_address,
         households, built_year, area_types_json, source, created_by, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'public_csv', NULL, ?)
       ON CONFLICT(id) DO UPDATE SET
         complex_name = excluded.complex_name,
         sido = excluded.sido,
         sigungu = excluded.sigungu,
         dong = excluded.dong,
         road_address = excluded.road_address,
         households = COALESCE(excluded.households, apartments.households),
         built_year = COALESCE(excluded.built_year, apartments.built_year),
         area_types_json = excluded.area_types_json,
         source = 'public_csv'`
    );

    const cell = (row, idx) => (idx >= 0 && idx < row.length ? row[idx].trim() : '');

    db.exec('BEGIN IMMEDIATE');
    try {
      for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        if (onlyApartments && col.kind >= 0) {
          const kind = cell(row, col.kind);
          if (kind && kind !== '1' && !kind.includes('아파트')) {
            skipped++;
            continue;
          }
        }

        const complexName =
          cell(row, col.complexName) || cell(row, col.complexNameAlt1) || cell(row, col.complexNameAlt2);
        if (!complexName || complexName.length < 2) {
          skipped++;
          continue;
        }

        const rawRoadAddress = cell(row, col.roadAddress);
        const rawJibunAddress = cell(row, col.jibunAddress);
        const inferred = inferAddressParts(
          rawJibunAddress || rawRoadAddress,
          cell(row, col.sido),
          cell(row, col.sigungu),
          cell(row, col.dong)
        );
        const prefix = [inferred.sido, inferred.sigungu].filter(Boolean).join(' ');
        const finalAddress = rawRoadAddress
          ? prefix && !rawRoadAddress.startsWith(inferred.sido)
            ? `${prefix} ${rawRoadAddress}`
            : rawRoadAddress
          : rawJibunAddress || [inferred.sido, inferred.sigungu, inferred.dong].filter(Boolean).join(' ');
        const id = makeDeterministicId(
          cell(row, col.code),
          complexName,
          inferred.sido,
          inferred.sigungu,
          finalAddress
        );
        const households = parseHouseholds(cell(row, col.households));
        const builtYear = parseBuiltYear(cell(row, col.builtYear));
        const areaTypes = parseAreaTypes(cell(row, col.areaTypes));

        stmt.run(
          id,
          complexName.slice(0, 80),
          inferred.sido.slice(0, 30),
          inferred.sigungu.slice(0, 40),
          inferred.dong.slice(0, 40),
          finalAddress.slice(0, 160),
          households,
          builtYear,
          JSON.stringify(areaTypes),
          now
        );
        imported++;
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
  } finally {
    db.close();
  }

  return {
    encoding,
    imported,
    skipped,
    dataDir: resolvedDataDir,
  };
}

function parseCliArgs(argv) {
  let csvPath = '';
  let dataDir = '';
  let onlyApartments = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--data-dir') {
      dataDir = argv[++i] ?? '';
    } else if (arg.startsWith('--data-dir=')) {
      dataDir = arg.slice('--data-dir='.length);
    } else if (arg === '--only-apartments') {
      onlyApartments = true;
    } else if (!arg.startsWith('-') && !csvPath) {
      csvPath = arg;
    }
  }

  return { csvPath, dataDir, onlyApartments };
}

const isMainModule =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  const { csvPath, dataDir, onlyApartments } = parseCliArgs(process.argv.slice(2));
  if (!csvPath) {
    console.error('Usage: node scripts/import-apartments-csv.mjs <csvPath> [--data-dir <dir>] [--only-apartments]');
    process.exit(1);
  }
  const result = importApartmentsFromCsv({ csvPath, dataDir, onlyApartments });
  console.log(
    `Imported ${result.imported} apartments (skipped ${result.skipped}, encoding=${result.encoding}) into ${result.dataDir}`
  );
}
