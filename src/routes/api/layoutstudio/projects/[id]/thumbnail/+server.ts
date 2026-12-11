import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import { readJsonObject } from '$lib/layoutstudio/server/auth';
import {
  ProjectError,
  jsonNoStore,
  saveThumbnailForOwner,
  unauthorizedResponse,
} from '$lib/layoutstudio/server/projects';

export const PUT: RequestHandler = async ({ params, request, locals }) => {
  if (!locals.user) return unauthorizedResponse();

  const body = await readJsonObject(request);
  if (!body || typeof body.dataUrl !== 'string') {
    return jsonNoStore({ error: '썸네일 dataUrl이 필요합니다.' }, 400);
  }

  try {
    saveThumbnailForOwner(getDb(), locals.user.id, params.id, body.dataUrl);
    return jsonNoStore({ ok: true }, 200);
  } catch (err) {
    if (err instanceof ProjectError) {
      return jsonNoStore({ error: err.message }, err.status);
    }
    throw err;
  }
};
