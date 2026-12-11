import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import { jsonNoStore } from '$lib/layoutstudio/server/projects';
import { getSharedProject } from '$lib/layoutstudio/server/shares';

export const GET: RequestHandler = async ({ params }) => {
  const share = getSharedProject(getDb(), params.token);
  if (!share) {
    return jsonNoStore({ error: '공유된 프로젝트를 찾을 수 없습니다.' }, 404);
  }
  return jsonNoStore({ share }, 200);
};
