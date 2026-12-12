import type { RequestHandler } from './$types';
import { listPublicNotices } from '$lib/layoutstudio/server/notices';
import { jsonNoStore } from '$lib/layoutstudio/server/projects';

export const GET: RequestHandler = async () => {
  return jsonNoStore({ notices: listPublicNotices() }, 200);
};
