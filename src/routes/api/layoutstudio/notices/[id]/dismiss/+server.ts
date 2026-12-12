import type { RequestHandler } from './$types';
import { getDb } from '$lib/layoutstudio/server/db';
import { dismissPopupNotice } from '$lib/layoutstudio/server/notices';
import { jsonNoStore, unauthorizedResponse } from '$lib/layoutstudio/server/projects';

export const POST: RequestHandler = async ({ params, locals }) => {
  if (!locals.user) return unauthorizedResponse();

  const noticeId = params.id?.trim();
  if (!noticeId) {
    return jsonNoStore({ error: '공지사항 ID가 필요합니다.' }, 400);
  }

  const dismissed = dismissPopupNotice(getDb(), locals.user.id, noticeId);
  if (!dismissed) {
    return jsonNoStore({ error: '공지사항을 찾을 수 없습니다.' }, 404);
  }

  return jsonNoStore({ ok: true }, 200);
};
