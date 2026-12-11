import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import {
  isValidProjectId,
  jsonNoStore,
  unauthorizedResponse,
} from '$lib/layoutstudio/server/projects';
import {
  deleteSharedTemplate,
  getSharedTemplate,
  getSharedTemplateOwnerId,
} from '$lib/layoutstudio/server/templates';

export const GET: RequestHandler = async ({ params }) => {
  if (!isValidProjectId(params.id)) {
    return jsonNoStore({ error: '유효하지 않은 템플릿 ID입니다.' }, 400);
  }

  const template = getSharedTemplate(getDb(), params.id);
  if (!template) {
    return jsonNoStore({ error: '공유 템플릿을 찾을 수 없습니다.' }, 404);
  }
  return jsonNoStore({ template }, 200);
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
  if (!locals.user) return unauthorizedResponse();
  if (!isValidProjectId(params.id)) {
    return jsonNoStore({ error: '유효하지 않은 템플릿 ID입니다.' }, 400);
  }

  const db = getDb();
  const ownerId = getSharedTemplateOwnerId(db, params.id);
  if (!ownerId) {
    return jsonNoStore({ error: '공유 템플릿을 찾을 수 없습니다.' }, 404);
  }
  if (ownerId !== locals.user.id) {
    return jsonNoStore({ error: '템플릿을 삭제할 권한이 없습니다.' }, 403);
  }

  deleteSharedTemplate(db, locals.user.id, params.id);
  return jsonNoStore({ ok: true }, 200);
};
