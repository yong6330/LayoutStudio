import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { Project } from '$lib/models/types';
import { readProject } from '$lib/utils/projectValidation';
import { isValidProjectId } from './projects';

const MAX_TEMPLATE_JSON_BYTES = 16 * 1024 * 1024;
const DETAIL_LIST_KEYS = ['walls', 'doors', 'windows', 'furniture', 'rooms'] as const;

export interface SharedTemplateSummary {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  areaSqm: number | null;
  description: string | null;
  createdAt: string;
}

export interface SharedTemplateRecord extends SharedTemplateSummary {
  project: Project;
}

export class TemplateError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'TemplateError';
    this.status = status;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/**
 * Deep-clone a project and remove all user-uploaded image/binary assets
 * (`backgroundImage` on every floor, `customEntourage`, `details.photos`,
 * and package assets/custom models) while keeping vector geometry intact.
 */
export function stripBackgroundImagesForTemplate(project: Project): Project {
  const clone = structuredClone(project) as Project & Record<string, unknown>;

  const customDefIds = new Set<string>();
  if (Array.isArray(clone.customEntourage)) {
    for (const def of clone.customEntourage) {
      if (isPlainObject(def) && typeof def.id === 'string') {
        customDefIds.add(def.id);
      }
    }
  }
  delete clone.customEntourage;
  delete clone.projectPackage;
  delete clone.customModels;
  delete clone.attachmentNames;

  if (Array.isArray(clone.floors)) {
    for (const floor of clone.floors) {
      if (!isPlainObject(floor)) continue;
      delete floor.backgroundImage;

      if (customDefIds.size > 0 && Array.isArray(floor.entourage)) {
        floor.entourage = floor.entourage.filter(
          (item) => !(isPlainObject(item) && typeof item.defId === 'string' && customDefIds.has(item.defId))
        );
      }

      for (const listKey of DETAIL_LIST_KEYS) {
        const list = floor[listKey];
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          if (!isPlainObject(item)) continue;
          if (isPlainObject(item.details) && 'photos' in item.details) {
            delete item.details.photos;
            if (Object.keys(item.details).length === 0) {
              delete item.details;
            }
          }
          if (listKey === 'furniture' && 'customModelId' in item) {
            delete item.customModelId;
          }
        }
      }
    }
  }

  return clone;
}

/** Publish a vector-only community template stripped of all user background images and photos. */
export function publishSharedTemplate(
  db: DatabaseSync,
  ownerId: string,
  input: {
    name: string;
    areaSqm?: number | null;
    description?: string | null;
    project: Project;
  }
): SharedTemplateRecord {
  if (typeof input.name !== 'string' || !input.name.trim()) {
    throw new TemplateError(400, '템플릿 이름을 입력해 주세요.');
  }
  const name = input.name.trim();
  if (name.length > 120) {
    throw new TemplateError(400, '템플릿 이름은 120자 이하로 입력해 주세요.');
  }

  let areaSqm: number | null = null;
  if (input.areaSqm !== undefined && input.areaSqm !== null) {
    if (typeof input.areaSqm !== 'number' || !Number.isFinite(input.areaSqm) || input.areaSqm <= 0 || input.areaSqm > 100000) {
      throw new TemplateError(400, '면적 값이 올바르지 않습니다.');
    }
    areaSqm = Math.round(input.areaSqm * 100) / 100;
  }

  let description: string | null = null;
  if (input.description !== undefined && input.description !== null) {
    if (typeof input.description !== 'string') {
      throw new TemplateError(400, '설명이 올바르지 않습니다.');
    }
    const trimmed = input.description.trim();
    if (trimmed.length > 500) {
      throw new TemplateError(400, '설명은 500자 이하로 입력해 주세요.');
    }
    description = trimmed || null;
  }

  if (
    !isPlainObject(input.project) ||
    !Array.isArray(input.project.floors) ||
    input.project.floors.length === 0 ||
    input.project.floors.some((f) => !isPlainObject(f))
  ) {
    throw new TemplateError(400, '유효한 도면 프로젝트 데이터가 필요합니다.');
  }

  const stripped = stripBackgroundImagesForTemplate(input.project);
  let validated: Project;
  try {
    validated = readProject(stripped);
  } catch (err) {
    const detail = err instanceof Error ? err.message : '유효하지 않은 도면 데이터';
    throw new TemplateError(400, `유효한 도면 프로젝트 데이터가 필요합니다. (${detail})`);
  }

  let dataJson: string;
  try {
    dataJson = JSON.stringify(validated);
  } catch {
    throw new TemplateError(400, '템플릿 데이터를 JSON으로 직렬화할 수 없습니다.');
  }
  if (Buffer.byteLength(dataJson, 'utf8') > MAX_TEMPLATE_JSON_BYTES) {
    throw new TemplateError(413, '템플릿 데이터 크기가 허용 한도를 초과했습니다.');
  }

  const userRow = db
    .prepare("SELECT COALESCE(NULLIF(TRIM(nickname), ''), username) AS display_name FROM users WHERE id = ?")
    .get(ownerId) as { display_name: string } | undefined;
  if (!userRow) {
    throw new TemplateError(404, '사용자를 찾을 수 없습니다.');
  }

  const id = randomUUID();
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO shared_templates (id, owner_id, name, area_sqm, description, data_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, ownerId, name, areaSqm, description, dataJson, createdAt);

  return {
    id,
    ownerId,
    ownerName: userRow.display_name,
    name,
    areaSqm,
    description,
    createdAt,
    project: JSON.parse(dataJson) as Project,
  };
}

/** List published community vector templates (metadata only, newest first). */
export function listSharedTemplates(db: DatabaseSync): SharedTemplateSummary[] {
  const rows = db
    .prepare(
      `SELECT t.id, t.owner_id, COALESCE(NULLIF(TRIM(u.nickname), ''), u.username) AS owner_name, t.name, t.area_sqm, t.description, t.created_at
       FROM shared_templates t
       JOIN users u ON u.id = t.owner_id
       ORDER BY t.created_at DESC`
    )
    .all() as {
    id: string;
    owner_id: string;
    owner_name: string;
    name: string;
    area_sqm: number | null;
    description: string | null;
    created_at: string;
  }[];

  return rows.map((row) => ({
    id: row.id,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    name: row.name,
    areaSqm: row.area_sqm,
    description: row.description,
    createdAt: row.created_at,
  }));
}

/** Fetch a single published community template including its stripped vector project. */
export function getSharedTemplate(db: DatabaseSync, id: string): SharedTemplateRecord | null {
  if (!isValidProjectId(id)) return null;

  const row = db
    .prepare(
      `SELECT t.id, t.owner_id, COALESCE(NULLIF(TRIM(u.nickname), ''), u.username) AS owner_name, t.name, t.area_sqm, t.description, t.data_json, t.created_at
       FROM shared_templates t
       JOIN users u ON u.id = t.owner_id
       WHERE t.id = ?`
    )
    .get(id) as
    | {
        id: string;
        owner_id: string;
        owner_name: string;
        name: string;
        area_sqm: number | null;
        description: string | null;
        data_json: string;
        created_at: string;
      }
    | undefined;

  if (!row) return null;

  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    name: row.name,
    areaSqm: row.area_sqm,
    description: row.description,
    createdAt: row.created_at,
    project: JSON.parse(row.data_json) as Project,
  };
}

/** Look up the owner of a shared template, or null if it does not exist. */
export function getSharedTemplateOwnerId(db: DatabaseSync, id: string): string | null {
  if (!isValidProjectId(id)) return null;
  const row = db
    .prepare('SELECT owner_id FROM shared_templates WHERE id = ?')
    .get(id) as { owner_id: string } | undefined;
  return row?.owner_id ?? null;
}

/** Delete a shared template only when owned by `ownerId`. */
export function deleteSharedTemplate(db: DatabaseSync, ownerId: string, id: string): boolean {
  if (!isValidProjectId(id)) return false;
  const res = db
    .prepare('DELETE FROM shared_templates WHERE id = ? AND owner_id = ?')
    .run(id, ownerId);
  return res.changes > 0;
}
