import type { RequestHandler } from './$types';
import { getDb, resolveDataDir } from '$lib/layoutstudio/server/db';
import { jsonNoStore, unauthorizedResponse } from '$lib/layoutstudio/server/projects';
import { MAX_UPLOAD_BYTES, UploadError, saveUpload } from '$lib/layoutstudio/server/uploads';

export const POST: RequestHandler = async ({ request, locals }) => {
  if (!locals.user) return unauthorizedResponse();

  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    return jsonNoStore({ error: 'multipart/form-data 형식으로 업로드해 주세요.' }, 400);
  }

  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES + 1024 * 1024) {
    return jsonNoStore({ error: '파일 용량은 15MB를 초과할 수 없습니다.' }, 413);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonNoStore({ error: '업로드 데이터를 읽을 수 없습니다.' }, 400);
  }

  const projectId = form.get('projectId');
  if (typeof projectId !== 'string' || !projectId.trim()) {
    return jsonNoStore({ error: 'projectId가 필요합니다.' }, 400);
  }

  const file = form.get('file');
  if (
    !file ||
    typeof file !== 'object' ||
    typeof (file as Blob).arrayBuffer !== 'function' ||
    typeof (file as Blob).size !== 'number'
  ) {
    return jsonNoStore({ error: '이미지 파일이 필요합니다.' }, 400);
  }

  const blob = file as Blob;
  if (blob.size > MAX_UPLOAD_BYTES) {
    return jsonNoStore({ error: '파일 용량은 15MB를 초과할 수 없습니다.' }, 413);
  }

  const buffer = new Uint8Array(await blob.arrayBuffer());
  const declaredMime = typeof blob.type === 'string' ? blob.type : '';

  try {
    const dataDir = resolveDataDir();
    const saved = saveUpload(getDb(dataDir), dataDir, locals.user.id, {
      projectId,
      buffer,
      declaredMime,
    });
    return jsonNoStore(saved, 201);
  } catch (err) {
    if (err instanceof UploadError) {
      return jsonNoStore({ error: err.message }, err.status);
    }
    throw err;
  }
};
