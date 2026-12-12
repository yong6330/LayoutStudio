import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import { getPendingPopupNotices } from '$lib/layoutstudio/server/notices';
import { jsonNoStore, unauthorizedResponse } from '$lib/layoutstudio/server/projects';

export const GET: RequestHandler = async ({ locals }) => {
  if (!locals.user) return unauthorizedResponse();
  const notices = getPendingPopupNotices(getDb(), locals.user.id);
  return jsonNoStore({ notices }, 200);
};
