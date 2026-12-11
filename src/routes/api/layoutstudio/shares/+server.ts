import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import { readJsonObject } from '$lib/layoutstudio/server/auth';
import { jsonNoStore, unauthorizedResponse } from '$lib/layoutstudio/server/projects';
import { ShareError, createShareLink } from '$lib/layoutstudio/server/shares';

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) return unauthorizedResponse();

  const body = await readJsonObject(request);
  if (!body || typeof body.projectId !== 'string' || !body.projectId.trim()) {
    return jsonNoStore({ error: 'projectId가 필요합니다.' }, 400);
  }

  try {
    const { token } = createShareLink(getDb(), locals.user.id, body.projectId);
    return jsonNoStore({ token, url: `/share/${token}` }, 201);
  } catch (err) {
    if (err instanceof ShareError) {
      return jsonNoStore({ error: err.message }, err.status);
    }
    throw err;
  }
};
