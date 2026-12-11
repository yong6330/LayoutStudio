import { randomUUID } from 'node:crypto';
import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import { readJsonObject } from '$lib/layoutstudio/server/auth';
import {
  handleProjectWriteError,
  jsonNoStore,
  listProjects,
  unauthorizedResponse,
  upsertProject,
} from '$lib/layoutstudio/server/projects';

export const GET: RequestHandler = async ({ locals }) => {
  if (!locals.user) return unauthorizedResponse();
  const projects = listProjects(getDb(), locals.user.id);
  return jsonNoStore({ projects }, 200);
};

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) return unauthorizedResponse();

  const body = await readJsonObject(request);
  if (!body || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)) {
    return jsonNoStore({ error: '프로젝트 데이터가 필요합니다.' }, 400);
  }
  if (body.id !== undefined && typeof body.id !== 'string') {
    return jsonNoStore({ error: '유효하지 않은 프로젝트 ID입니다.' }, 400);
  }
  if (body.name !== undefined && typeof body.name !== 'string') {
    return jsonNoStore({ error: '프로젝트 이름이 올바르지 않습니다.' }, 400);
  }
  if (body.force !== undefined && typeof body.force !== 'boolean') {
    return jsonNoStore({ error: 'force 값이 올바르지 않습니다.' }, 400);
  }

  const dataObj = body.data as Record<string, unknown>;
  const id = typeof body.id === 'string' ? body.id : randomUUID();
  const data = dataObj.id === undefined ? { ...dataObj, id } : dataObj;
  const name =
    typeof body.name === 'string'
      ? body.name
      : typeof dataObj.name === 'string'
        ? dataObj.name
        : '';

  try {
    const result = upsertProject(getDb(), locals.user.id, {
      id,
      name,
      data,
      expectedVersion:
        body.expectedVersion === undefined ? null : (body.expectedVersion as number | null),
      force: body.force,
    });
    return jsonNoStore(
      { id, version: result.version, updatedAt: result.updatedAt },
      result.version === 1 ? 201 : 200
    );
  } catch (err) {
    const handled = handleProjectWriteError(err);
    if (handled) return handled;
    throw err;
  }
};
