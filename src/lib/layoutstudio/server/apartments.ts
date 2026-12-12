import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { Project } from '$lib/models/types';
import { readProject } from '$lib/utils/projectValidation';
import { koreanApartmentTemplates, type KoreanTemplateId } from '../koreanTemplates';
import { isValidProjectId } from './projects';
import { stripBackgroundImagesForTemplate } from './templates';

const MAX_FLOORPLAN_JSON_BYTES = 16 * 1024 * 1024;
const CONTROL_CHAR_REGEX = /[\x00-\x1f\x7f]/;
const DEFAULT_AREA_TYPES = ['59㎡', '84㎡'];

export type ApartmentSource = 'seed' | 'public_csv' | 'user';

export interface ApartmentSearchItem {
  id: string;
  complexName: string;
  sido: string;
  sigungu: string;
  dong: string;
  roadAddress: string;
  households: number | null;
  builtYear: number | null;
  areaTypes: string[];
  source: ApartmentSource;
  floorplanCount: number;
  createdAt: string;
}

export interface ApartmentFloorplanRecord {
  id: string;
  apartmentId: string;
  ownerId: string;
  ownerName: string;
  areaLabel: string;
  areaSqm: number;
  bayLabel: string;
  updatedAt: string;
  project: Project;
}

export interface RecommendedAreaEntry {
  areaLabel: string;
  areaSqm: number;
  floorplans: ApartmentFloorplanRecord[];
  templateId: KoreanTemplateId;
  templateName: string;
  templateBayLabel: string;
}

export interface ApartmentWithFloorplans {
  apartment: ApartmentSearchItem;
  floorplans: ApartmentFloorplanRecord[];
  recommendedAreas: RecommendedAreaEntry[];
}

export class ApartmentError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApartmentError';
    this.status = status;
  }
}

interface ApartmentRow {
  id: string;
  complex_name: string;
  sido: string;
  sigungu: string;
  dong: string;
  road_address: string;
  households: number | null;
  built_year: number | null;
  area_types_json: string;
  source: string;
  created_at: string;
  floorplan_count?: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function parseAreaTypes(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const cleaned = parsed
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim());
      if (cleaned.length > 0) return cleaned;
    }
  } catch {
    /* fallback below */
  }
  return [...DEFAULT_AREA_TYPES];
}

function parseAreaSqmFromLabel(label: string): number {
  const match = label.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 84;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 84;
}

function normalizeSource(raw: string): ApartmentSource {
  if (raw === 'public_csv' || raw === 'user') return raw;
  return 'seed';
}

function rowToApartmentSearchItem(row: ApartmentRow): ApartmentSearchItem {
  return {
    id: row.id,
    complexName: row.complex_name,
    sido: row.sido,
    sigungu: row.sigungu,
    dong: row.dong,
    roadAddress: row.road_address,
    households: row.households,
    builtYear: row.built_year,
    areaTypes: parseAreaTypes(row.area_types_json),
    source: normalizeSource(row.source),
    floorplanCount: row.floorplan_count ?? 0,
    createdAt: row.created_at,
  };
}

function normalizeTextField(
  value: unknown,
  label: string,
  options: { required: boolean; min?: number; max: number }
): string {
  if (value === undefined || value === null) {
    if (options.required) {
      throw new ApartmentError(400, `${label}을(를) 입력해 주세요.`);
    }
    return '';
  }
  if (typeof value !== 'string') {
    throw new ApartmentError(400, `${label} 형식이 올바르지 않습니다.`);
  }
  const trimmed = value.trim();
  if (CONTROL_CHAR_REGEX.test(trimmed)) {
    throw new ApartmentError(400, `${label}에 사용할 수 없는 문자가 포함되어 있습니다.`);
  }
  if (options.required && !trimmed) {
    throw new ApartmentError(400, `${label}을(를) 입력해 주세요.`);
  }
  if (options.min !== undefined && trimmed.length < options.min) {
    throw new ApartmentError(400, `${label}은(는) ${options.min}자 이상 입력해 주세요.`);
  }
  if (trimmed.length > options.max) {
    throw new ApartmentError(400, `${label}은(는) ${options.max}자 이하로 입력해 주세요.`);
  }
  return trimmed;
}

function normalizeOptionalInt(
  value: unknown,
  label: string,
  min: number,
  max: number
): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new ApartmentError(400, `${label} 값이 올바르지 않습니다.`);
  }
  return value;
}

/** Map any numeric exclusive area (㎡) to the closest standard Korean floorplan template ID. */
export function matchStandardTemplateForArea(areaSqm: number): KoreanTemplateId {
  if (!Number.isFinite(areaSqm) || areaSqm <= 0) {
    return 'kr_apt_84_4bay';
  }
  let best = koreanApartmentTemplates[0];
  let bestDiff = Math.abs(best.areaSqm - areaSqm);
  for (let i = 1; i < koreanApartmentTemplates.length; i++) {
    const candidate = koreanApartmentTemplates[i];
    const diff = Math.abs(candidate.areaSqm - areaSqm);
    if (diff < bestDiff) {
      best = candidate;
      bestDiff = diff;
    }
  }
  return best.id;
}

/**
 * Search Korean apartment complexes using SQLite FTS5 prefix matching + LIKE substring fallback
 * (handling partial Korean mid-word queries, multi-token region+name queries, and area numbers).
 */
export function searchApartments(
  db: DatabaseSync,
  options: { query?: string; limit?: number } = {}
): ApartmentSearchItem[] {
  const rawLimit = options.limit;
  const safeLimit =
    typeof rawLimit === 'number' && Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(50, Math.floor(rawLimit)))
      : 12;

  const trimmed = typeof options.query === 'string' ? options.query.trim() : '';
  if (!trimmed) {
    const rows = db
      .prepare(
        `SELECT a.id, a.complex_name, a.sido, a.sigungu, a.dong, a.road_address,
                a.households, a.built_year, a.area_types_json, a.source, a.created_at,
                COALESCE(fc.cnt, 0) AS floorplan_count
         FROM apartments a
         LEFT JOIN (
           SELECT apartment_id, COUNT(*) AS cnt
           FROM apartment_floorplans
           GROUP BY apartment_id
         ) fc ON fc.apartment_id = a.id
         ORDER BY floorplan_count DESC, COALESCE(a.households, 0) DESC, a.complex_name ASC
         LIMIT ?`
      )
      .all(safeLimit) as unknown as ApartmentRow[];
    return rows.map(rowToApartmentSearchItem);
  }

  const normalized = trimmed.toLowerCase();
  const tokens = normalized.split(/\s+/).filter(Boolean).slice(0, 8);
  const compact = tokens.join('');
  const ftsTokens = tokens
    .filter((tok) => /[0-9a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ]/.test(tok))
    .map((tok) => `"${tok.replace(/"/g, '""')}"*`);

  const params: (string | number)[] = [];
  let ftsSelectExpr = '0 AS fts_hit';
  let ftsWhereClause = '';

  if (ftsTokens.length > 0) {
    const ftsQuery = ftsTokens.join(' ');
    ftsSelectExpr =
      'CASE WHEN a.rowid IN (SELECT rowid FROM apartments_fts WHERE apartments_fts MATCH ?) THEN 1 ELSE 0 END AS fts_hit';
    params.push(ftsQuery);
    ftsWhereClause = 'a.rowid IN (SELECT rowid FROM apartments_fts WHERE apartments_fts MATCH ?) OR ';
    params.push(ftsQuery);
  }

  const tokenClauses: string[] = [];
  for (const tok of tokens) {
    const pattern = `%${escapeLike(tok)}%`;
    tokenClauses.push(
      `(
        lower(a.complex_name) LIKE ? ESCAPE '\\'
        OR lower(a.sido) LIKE ? ESCAPE '\\'
        OR lower(a.sigungu) LIKE ? ESCAPE '\\'
        OR lower(a.dong) LIKE ? ESCAPE '\\'
        OR lower(a.road_address) LIKE ? ESCAPE '\\'
        OR lower(a.area_types_json) LIKE ? ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM apartment_floorplans af
          WHERE af.apartment_id = a.id AND lower(af.area_label) LIKE ? ESCAPE '\\'
        )
      )`
    );
    params.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern);
  }

  const compactPattern = `%${escapeLike(compact)}%`;
  const likeClause =
    tokenClauses.length > 0
      ? `(${tokenClauses.join(' AND ')}) OR replace(lower(a.complex_name), ' ', '') LIKE ? ESCAPE '\\'`
      : `replace(lower(a.complex_name), ' ', '') LIKE ? ESCAPE '\\'`;
  params.push(compactPattern);

  const prefixPattern = `${escapeLike(normalized)}%`;
  params.push(normalized, prefixPattern, compactPattern, safeLimit);

  const sql = `
    SELECT a.id, a.complex_name, a.sido, a.sigungu, a.dong, a.road_address,
           a.households, a.built_year, a.area_types_json, a.source, a.created_at,
           COALESCE(fc.cnt, 0) AS floorplan_count,
           ${ftsSelectExpr}
    FROM apartments a
    LEFT JOIN (
      SELECT apartment_id, COUNT(*) AS cnt
      FROM apartment_floorplans
      GROUP BY apartment_id
    ) fc ON fc.apartment_id = a.id
    WHERE ${ftsWhereClause}(${likeClause})
    ORDER BY
      floorplan_count DESC,
      CASE
        WHEN lower(a.complex_name) = ? THEN 0
        WHEN lower(a.complex_name) LIKE ? ESCAPE '\\' THEN 1
        WHEN replace(lower(a.complex_name), ' ', '') LIKE ? ESCAPE '\\' THEN 2
        WHEN fts_hit = 1 THEN 3
        ELSE 4
      END ASC,
      COALESCE(a.households, 0) DESC,
      a.complex_name ASC
    LIMIT ?
  `;

  const rows = db.prepare(sql).all(...params) as unknown as ApartmentRow[];
  return rows.map(rowToApartmentSearchItem);
}

/** Create a custom user-submitted apartment complex entry. */
export function createApartment(
  db: DatabaseSync,
  userId: string,
  input: {
    complexName: string;
    sido: string;
    sigungu: string;
    dong?: string;
    roadAddress?: string;
    households?: number | null;
    builtYear?: number | null;
    areaTypes?: string[];
  }
): ApartmentSearchItem {
  const complexName = normalizeTextField(input.complexName, '단지명', {
    required: true,
    min: 2,
    max: 80,
  });
  const sido = normalizeTextField(input.sido, '시/도', { required: true, min: 1, max: 30 });
  const sigungu = normalizeTextField(input.sigungu, '시/군/구', { required: true, min: 1, max: 40 });
  const dong = normalizeTextField(input.dong, '읍/면/동', { required: false, max: 40 });
  const roadAddress = normalizeTextField(input.roadAddress, '도로명주소', {
    required: false,
    max: 160,
  });
  const households = normalizeOptionalInt(input.households, '세대수', 1, 100000);
  const builtYear = normalizeOptionalInt(input.builtYear, '준공연도', 1950, 2100);

  let areaTypes = [...DEFAULT_AREA_TYPES];
  if (input.areaTypes !== undefined) {
    if (!Array.isArray(input.areaTypes)) {
      throw new ApartmentError(400, '면적 타입 목록 형식이 올바르지 않습니다.');
    }
    if (input.areaTypes.length > 20) {
      throw new ApartmentError(400, '면적 타입은 최대 20개까지 등록할 수 있습니다.');
    }
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const rawItem of input.areaTypes) {
      const cleaned = normalizeTextField(rawItem, '면적 타입', {
        required: true,
        min: 1,
        max: 24,
      });
      if (!seen.has(cleaned)) {
        seen.add(cleaned);
        deduped.push(cleaned);
      }
    }
    if (deduped.length > 0) areaTypes = deduped;
  }

  const userRow = db
    .prepare('SELECT id FROM users WHERE id = ?')
    .get(userId) as { id: string } | undefined;
  if (!userRow) {
    throw new ApartmentError(404, '사용자를 찾을 수 없습니다.');
  }

  const id = `apt_user_${randomUUID()}`;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO apartments (
       id, complex_name, sido, sigungu, dong, road_address,
       households, built_year, area_types_json, source, created_by, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'user', ?, ?)`
  ).run(
    id,
    complexName,
    sido,
    sigungu,
    dong,
    roadAddress,
    households,
    builtYear,
    JSON.stringify(areaTypes),
    userId,
    createdAt
  );

  return {
    id,
    complexName,
    sido,
    sigungu,
    dong,
    roadAddress,
    households,
    builtYear,
    areaTypes,
    source: 'user',
    floorplanCount: 0,
    createdAt,
  };
}

/**
 * Fetch an apartment complex, its registered vector-only floorplans, and recommended area pairings
 * linking each area type to matching registered floorplans and the closest standard Korean template.
 */
export function getApartmentWithFloorplans(
  db: DatabaseSync,
  apartmentId: string
): ApartmentWithFloorplans | null {
  if (!isValidProjectId(apartmentId)) return null;

  const aptRow = db
    .prepare(
      `SELECT id, complex_name, sido, sigungu, dong, road_address,
              households, built_year, area_types_json, source, created_at
       FROM apartments
       WHERE id = ?`
    )
    .get(apartmentId) as ApartmentRow | undefined;
  if (!aptRow) return null;

  const fpRows = db
    .prepare(
      `SELECT f.id, f.apartment_id, f.owner_id, COALESCE(NULLIF(TRIM(u.nickname), ''), u.username) AS owner_name,
              f.area_label, f.area_sqm, f.bay_label, f.data_json, f.updated_at
       FROM apartment_floorplans f
       JOIN users u ON u.id = f.owner_id
       WHERE f.apartment_id = ?
       ORDER BY f.area_sqm ASC, f.updated_at DESC`
    )
    .all(apartmentId) as {
    id: string;
    apartment_id: string;
    owner_id: string;
    owner_name: string;
    area_label: string;
    area_sqm: number;
    bay_label: string;
    data_json: string;
    updated_at: string;
  }[];

  const floorplans: ApartmentFloorplanRecord[] = fpRows.map((row) => ({
    id: row.id,
    apartmentId: row.apartment_id,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    areaLabel: row.area_label,
    areaSqm: row.area_sqm,
    bayLabel: row.bay_label,
    updatedAt: row.updated_at,
    project: JSON.parse(row.data_json) as Project,
  }));

  const apartment = rowToApartmentSearchItem({
    ...aptRow,
    floorplan_count: floorplans.length,
  });

  const templateMap = new Map(koreanApartmentTemplates.map((t) => [t.id, t]));
  const buckets = apartment.areaTypes.map((areaLabel) => ({
    areaLabel,
    areaSqm: parseAreaSqmFromLabel(areaLabel),
    floorplans: [] as ApartmentFloorplanRecord[],
  }));

  const unmatchedFloorplans: ApartmentFloorplanRecord[] = [];
  for (const fp of floorplans) {
    let bestIdx = -1;
    let bestDiff = Infinity;
    for (let i = 0; i < buckets.length; i++) {
      const bucket = buckets[i];
      if (bucket.areaLabel === fp.areaLabel) {
        bestIdx = i;
        break;
      }
      const diff = Math.abs(bucket.areaSqm - fp.areaSqm);
      const sameIntegerArea = Math.floor(bucket.areaSqm) === Math.floor(fp.areaSqm);
      if ((sameIntegerArea || diff < 2) && diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      buckets[bestIdx].floorplans.push(fp);
    } else {
      unmatchedFloorplans.push(fp);
    }
  }

  for (const fp of unmatchedFloorplans) {
    const existing = buckets.find((b) => b.areaLabel === fp.areaLabel);
    if (existing) {
      existing.floorplans.push(fp);
    } else {
      buckets.push({
        areaLabel: fp.areaLabel,
        areaSqm: fp.areaSqm,
        floorplans: [fp],
      });
    }
  }

  const recommendedAreas: RecommendedAreaEntry[] = buckets.map((bucket) => {
    const templateId = matchStandardTemplateForArea(bucket.areaSqm);
    const tpl = templateMap.get(templateId) ?? koreanApartmentTemplates[0];
    return {
      areaLabel: bucket.areaLabel,
      areaSqm: bucket.areaSqm,
      floorplans: bucket.floorplans,
      templateId,
      templateName: tpl.name,
      templateBayLabel: tpl.bayLabel,
    };
  });

  return {
    apartment,
    floorplans,
    recommendedAreas,
  };
}

/** Register a vector-only floorplan for an apartment complex, stripping all images/photos. */
export function registerApartmentFloorplan(
  db: DatabaseSync,
  userId: string,
  apartmentId: string,
  input: {
    areaLabel: string;
    areaSqm: number;
    bayLabel?: string;
    project: Project;
  }
): ApartmentFloorplanRecord {
  if (!isValidProjectId(apartmentId)) {
    throw new ApartmentError(400, '유효하지 않은 단지 ID입니다.');
  }

  const aptExists = db
    .prepare('SELECT id FROM apartments WHERE id = ?')
    .get(apartmentId) as { id: string } | undefined;
  if (!aptExists) {
    throw new ApartmentError(404, '아파트 단지를 찾을 수 없습니다.');
  }

  const areaLabel = normalizeTextField(input.areaLabel, '면적 타입', {
    required: true,
    min: 1,
    max: 40,
  });

  if (
    typeof input.areaSqm !== 'number' ||
    !Number.isFinite(input.areaSqm) ||
    input.areaSqm <= 0 ||
    input.areaSqm > 10000
  ) {
    throw new ApartmentError(400, '전용면적(㎡) 값이 올바르지 않습니다.');
  }
  const areaSqm = Math.round(input.areaSqm * 100) / 100;

  const bayLabel = normalizeTextField(input.bayLabel, '구조 타입', {
    required: false,
    max: 40,
  });

  if (
    !isPlainObject(input.project) ||
    !Array.isArray(input.project.floors) ||
    input.project.floors.length === 0 ||
    input.project.floors.some((f) => !isPlainObject(f))
  ) {
    throw new ApartmentError(400, '유효한 도면 프로젝트 데이터가 필요합니다.');
  }

  const stripped = stripBackgroundImagesForTemplate(input.project);
  let validated: Project;
  try {
    validated = readProject(stripped);
  } catch (err) {
    const detail = err instanceof Error ? err.message : '유효하지 않은 도면 데이터';
    throw new ApartmentError(400, `유효한 도면 프로젝트 데이터가 필요합니다. (${detail})`);
  }

  let dataJson: string;
  try {
    dataJson = JSON.stringify(validated);
  } catch {
    throw new ApartmentError(400, '도면 데이터를 JSON으로 직렬화할 수 없습니다.');
  }
  if (Buffer.byteLength(dataJson, 'utf8') > MAX_FLOORPLAN_JSON_BYTES) {
    throw new ApartmentError(413, '도면 데이터 크기가 허용 한도를 초과했습니다.');
  }

  const userRow = db
    .prepare("SELECT COALESCE(NULLIF(TRIM(nickname), ''), username) AS display_name FROM users WHERE id = ?")
    .get(userId) as { display_name: string } | undefined;
  if (!userRow) {
    throw new ApartmentError(404, '사용자를 찾을 수 없습니다.');
  }

  const id = randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO apartment_floorplans (
       id, apartment_id, owner_id, area_label, area_sqm, bay_label, data_json, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, apartmentId, userId, areaLabel, areaSqm, bayLabel, dataJson, now, now);

  return {
    id,
    apartmentId,
    ownerId: userId,
    ownerName: userRow.display_name,
    areaLabel,
    areaSqm,
    bayLabel,
    updatedAt: now,
    project: JSON.parse(dataJson) as Project,
  };
}

/** Delete a registered apartment floorplan only when owned by `userId`. */
export function deleteApartmentFloorplan(
  db: DatabaseSync,
  userId: string,
  floorplanId: string,
  apartmentId?: string
): boolean {
  if (!isValidProjectId(floorplanId)) {
    throw new ApartmentError(400, '유효하지 않은 도면 ID입니다.');
  }
  if (apartmentId !== undefined && !isValidProjectId(apartmentId)) {
    throw new ApartmentError(400, '유효하지 않은 단지 ID입니다.');
  }

  const row = db
    .prepare('SELECT id, apartment_id, owner_id FROM apartment_floorplans WHERE id = ?')
    .get(floorplanId) as { id: string; apartment_id: string; owner_id: string } | undefined;

  if (!row || (apartmentId !== undefined && row.apartment_id !== apartmentId)) {
    throw new ApartmentError(404, '등록된 도면을 찾을 수 없습니다.');
  }
  if (row.owner_id !== userId) {
    throw new ApartmentError(403, '도면을 삭제할 권한이 없습니다.');
  }

  const res = db
    .prepare('DELETE FROM apartment_floorplans WHERE id = ? AND owner_id = ?')
    .run(floorplanId, userId);
  return res.changes > 0;
}
