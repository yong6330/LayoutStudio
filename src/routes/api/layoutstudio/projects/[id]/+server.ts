import type { RequestHandler } from './$types';
import { getDb, resolveDataDir } from '$lib/layoutstudio/server/db';
import { readJsonObject } from '$lib/layoutstudio/server/auth';
import {
  deleteProjectForOwner,
  getProjectForOwner,
  handleProjectWriteError,
  isValidProjectId,
  jsonNoStore,
  unauthorizedResponse,
  upsertProject,
} from '$lib/layoutstudio/server/projects';

export const GET: RequestHandler = async ({ params, locals }) => {
  if (!locals.user) return unauthorizedResponse();
  if (!isValidProjectId(params.id)) {
    return jsonNoStore({ error: '유효하지 않은 프로젝트 ID입니다.' }, 400);
  }

  const project = getProjectForOwner(getDb(), locals.user.id, params.id);
  if (!project) {
    return jsonNoStore({ error: '프로젝트를 찾을 수 없습니다.' }, 404);
  }
  return jsonNoStore({ project }, 200);
};

export const PUT: RequestHandler = async ({ params, request, locals }) => {
  if (!locals.user) return unauthorizedResponse();
  if (!isValidProjectId(params.id)) {
    return jsonNoStore({ error: '유효하지 않은 프로젝트 ID입니다.' }, 400);
  }

  const body = await readJsonObject(request);
  if (!body || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)) {
    return jsonNoStore({ error: '프로젝트 데이터가 필요합니다.' }, 400);
  }
  if (body.id !== undefined && body.id !== params.id) {
    return jsonNoStore({ error: '요청 경로와 프로젝트 ID가 일치하지 않습니다.' }, 400);
  }
  if (body.name !== undefined && typeof body.name !== 'string') {
    return jsonNoStore({ error: '프로젝트 이름이 올바르지 않습니다.' }, 400);
  }
  if (body.force !== undefined && typeof body.force !== 'boolean') {
    return jsonNoStore({ error: 'force 값이 올바르지 않습니다.' }, 400);
  }

  const dataObj = body.data as Record<string, unknown>;
  const name =
    typeof body.name === 'string'
      ? body.name
      : typeof dataObj.name === 'string'
        ? dataObj.name
        : '';

  try {
    const result = upsertProject(getDb(), locals.user.id, {
      id: params.id,
      name,
      data: body.data,
      expectedVersion: body.expectedVersion as number | null | undefined,
      force: body.force,
    });
    return jsonNoStore({ id: params.id, version: result.version, updatedAt: result.updatedAt }, 200);
  } catch (err) {
    const handled = handleProjectWriteError(err);
    if (handled) return handled;
    throw err;
  }
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
  if (!locals.user) return unauthorizedResponse();
  if (!isValidProjectId(params.id)) {
    return jsonNoStore({ error: '유효하지 않은 프로젝트 ID입니다.' }, 400);
  }

  const dataDir = resolveDataDir();
  const deleted = deleteProjectForOwner(getDb(dataDir), locals.user.id, params.id, dataDir);
  if (!deleted) {
    return jsonNoStore({ error: '프로젝트를 찾을 수 없습니다.' }, 404);
  }
  return jsonNoStore({ ok: true }, 200);
};
