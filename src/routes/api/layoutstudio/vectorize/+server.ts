import type { RequestHandler } from './$types';
import { jsonNoStore, unauthorizedResponse } from '$lib/layoutstudio/server/projects';
import { MAX_UPLOAD_BYTES } from '$lib/layoutstudio/server/uploads';
import {
  VectorizerError,
  vectorizeFloorplanImage,
} from '$lib/layoutstudio/server/vectorizer';

function parseOptionalNumberField(
  raw: FormDataEntryValue | null,
  min: number,
  max: number,
  errorMessage: string
): number | undefined {
  if (raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new VectorizerError(400, errorMessage);
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new VectorizerError(400, errorMessage);
  }
  return parsed;
}

function parseAreaFromLabel(raw: FormDataEntryValue | null): number | undefined {
  if (typeof raw !== 'string') return undefined;
  const match = raw.trim().match(/(\d+(?:\.\d+)?)/);
  if (!match) return undefined;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) && parsed >= 5 && parsed <= 2000 ? parsed : undefined;
}

function resolveDefaultName(
  nameEntry: FormDataEntryValue | null,
  areaLabelEntry: FormDataEntryValue | null,
  file: Blob
): string {
  if (typeof nameEntry === 'string' && nameEntry.trim()) {
    return nameEntry.trim().slice(0, 120);
  }
  const areaLabel = typeof areaLabelEntry === 'string' ? areaLabelEntry.trim() : '';
  if (areaLabel) {
    return `${areaLabel.slice(0, 40)} AI 도면`;
  }
  const rawFilename = (file as { name?: unknown }).name;
  if (typeof rawFilename === 'string' && rawFilename.trim()) {
    const base = rawFilename.trim().replace(/\.[^.]+$/, '').trim();
    if (base) return base.slice(0, 120);
  }
  return 'AI 변환 도면';
}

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

  const file = form.get('file');
  if (
    !file ||
    typeof file !== 'object' ||
    typeof (file as Blob).arrayBuffer !== 'function' ||
    typeof (file as Blob).size !== 'number'
  ) {
    return jsonNoStore({ error: '도면 이미지 파일이 필요합니다.' }, 400);
  }

  const blob = file as Blob;
  if (blob.size <= 0) {
    return jsonNoStore({ error: '빈 이미지 파일은 변환할 수 없습니다.' }, 400);
  }
  if (blob.size > MAX_UPLOAD_BYTES) {
    return jsonNoStore({ error: '파일 용량은 15MB를 초과할 수 없습니다.' }, 413);
  }

  let targetWidthCm: number | undefined;
  let areaSqm: number | undefined;
  try {
    targetWidthCm = parseOptionalNumberField(
      form.get('targetWidthCm'),
      100,
      10000,
      '유효한 가로 길이(cm)가 아닙니다.'
    );
    areaSqm =
      parseOptionalNumberField(
        form.get('areaSqm'),
        5,
        2000,
        '유효한 면적(㎡) 값이 아닙니다.'
      ) ?? parseAreaFromLabel(form.get('areaLabel'));
  } catch (err) {
    if (err instanceof VectorizerError) {
      return jsonNoStore({ error: err.message }, err.status);
    }
    throw err;
  }

  const buffer = new Uint8Array(await blob.arrayBuffer());
  const name = resolveDefaultName(form.get('name'), form.get('areaLabel'), blob);

  try {
    const result = await vectorizeFloorplanImage({
      buffer,
      name,
      targetWidthCm,
      areaSqm,
      vectorizerUrl: process.env.VECTORIZER_URL,
    });
    return jsonNoStore(result, 200);
  } catch (err) {
    if (err instanceof VectorizerError) {
      return jsonNoStore({ error: err.message }, err.status);
    }
    throw err;
  }
};
