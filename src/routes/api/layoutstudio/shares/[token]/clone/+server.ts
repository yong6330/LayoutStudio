import type { RequestHandler } from './$types';
import { getDb, resolveDataDir } from '$lib/layoutstudio/server/db';
import { jsonNoStore, unauthorizedResponse } from '$lib/layoutstudio/server/projects';
import { ShareError, cloneSharedProject } from '$lib/layoutstudio/server/shares';

export const POST: RequestHandler = async ({ params, locals }) => {
  if (!locals.user) return unauthorizedResponse();

  try {
    const dataDir = resolveDataDir();
    const project = cloneSharedProject(getDb(dataDir), locals.user.id, params.token, dataDir);
    return jsonNoStore({ project }, 201);
  } catch (err) {
    if (err instanceof ShareError) {
      return jsonNoStore({ error: err.message }, err.status);
    }
    throw err;
  }
};
