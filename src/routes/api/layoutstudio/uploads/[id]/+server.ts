import type { RequestHandler } from './$types';
import { getDb, resolveDataDir } from '$lib/layoutstudio/server/db';
import { jsonNoStore, unauthorizedResponse } from '$lib/layoutstudio/server/projects';
import { isValidUuid, readAuthorizedUpload } from '$lib/layoutstudio/server/uploads';

export const GET: RequestHandler = async ({ params, url, locals }) => {
  const shareToken = url.searchParams.get('share')?.trim() || null;
  const userId = locals.user?.id ?? null;

  if (!userId && !shareToken) {
    return unauthorizedResponse();
  }

  if (!isValidUuid(params.id)) {
    return jsonNoStore({ error: '유효하지 않은 파일 ID입니다.' }, 400);
  }

  const dataDir = resolveDataDir();
  const result = readAuthorizedUpload(getDb(dataDir), dataDir, params.id, {
    userId,
    shareToken,
  });

  if (!result) {
    return jsonNoStore({ error: '파일을 찾을 수 없습니다.' }, 404);
  }

  return new Response(new Uint8Array(result.buffer), {
    status: 200,
    headers: {
      'Content-Type': result.mime,
      'Content-Length': String(result.buffer.byteLength),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=3600',
    },
  });
};
