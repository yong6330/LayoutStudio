import type { Project } from '$lib/models/types';
import { localStore } from '$lib/services/datastore';
import { createDefaultProject } from '$lib/stores/project';
import { defaultProjectName } from '$lib/utils/defaultNames';
import { readProject } from '$lib/utils/projectValidation';
import { statedRooms } from '$lib/utils/statedRoomArea';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const DIRECT_UPLOAD_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const DETAIL_LIST_KEYS = ['walls', 'doors', 'windows', 'furniture', 'rooms'] as const;

export interface SharedProjectPayload {
  projectId: string;
  name: string;
  data: unknown;
  ownerName: string;
}

export interface SharedTemplateSummary {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  areaSqm: number | null;
  description: string | null;
  createdAt: string;
}

export interface SharedTemplateRecord extends SharedTemplateSummary {
  project: Project;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function generateUuid(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `ls-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  );
}

export async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const payload = (await res.json()) as { error?: unknown };
    if (typeof payload?.error === 'string' && payload.error.trim()) {
      return payload.error;
    }
  } catch {
    /* ignore non-JSON body */
  }
  return fallback;
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });
}

async function reencodeImageAsPngBlob(file: File): Promise<Blob> {
  const dataUrl = await readFileAsDataUrl(file);
  const image = new Image();
  image.src = dataUrl;
  await image.decode();

  const maxPixels = 24_000_000;
  const totalPixels = Math.max(1, image.naturalWidth * image.naturalHeight);
  const scale = Math.min(1, Math.sqrt(maxPixels / totalPixels));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('이미지를 변환할 수 없습니다.');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('지원하지 않는 이미지 형식입니다.');
  return blob;
}

/** Compute rounded total room area (m²) for pre-filling shared template metadata. */
export function computeProjectAreaSqm(project: Project | null): number | null {
  if (!project || project.floors.length === 0) return null;
  let total = 0;
  for (const floor of project.floors) {
    for (const room of statedRooms(floor, 'centerline', [])) {
      total += room.area;
    }
  }
  if (!Number.isFinite(total) || total <= 0) return null;
  return Math.round(total * 10) / 10;
}

/**
 * Strip floorplan background images and item photo/package binaries on the client
 * before sending a vector-only shared template payload (server enforces this too).
 */
export function stripProjectForTemplateClient(project: Project): Project {
  const clone = structuredClone(project) as Project & Record<string, unknown>;
  const customDefIds = new Set<string>();
  if (Array.isArray(clone.customEntourage)) {
    for (const def of clone.customEntourage) {
      if (isPlainObject(def) && typeof def.id === 'string') {
        customDefIds.add(def.id);
      }
    }
  }
  delete clone.customEntourage;
  delete clone.projectPackage;
  delete clone.customModels;
  delete clone.attachmentNames;

  for (const floor of clone.floors) {
    delete floor.backgroundImage;
    if (customDefIds.size > 0 && Array.isArray(floor.entourage)) {
      floor.entourage = floor.entourage.filter((item) => !customDefIds.has(item.defId));
    }
    const floorObj = floor as unknown as Record<string, unknown>;
    for (const listKey of DETAIL_LIST_KEYS) {
      const list = floorObj[listKey];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!isPlainObject(item)) continue;
        if (isPlainObject(item.details) && 'photos' in item.details) {
          delete item.details.photos;
          if (Object.keys(item.details).length === 0) delete item.details;
        }
        if (listKey === 'furniture' && 'customModelId' in item) {
          delete item.customModelId;
        }
      }
    }
  }
  return clone;
}

export async function prepareUploadImage(file: File): Promise<{
  uploadBlob: Blob;
  uploadName: string;
}> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('도면 이미지 용량은 15MB를 초과할 수 없습니다.');
  }
  const mime = file.type.toLowerCase();
  if (DIRECT_UPLOAD_MIMES.has(mime)) {
    return {
      uploadBlob: file,
      uploadName: file.name || 'floorplan.png',
    };
  }
  const uploadBlob = await reencodeImageAsPngBlob(file);
  return {
    uploadBlob,
    uploadName: 'floorplan.png',
  };
}

/**
 * 1-click "내 도면 이미지로 시작" flow:
 * - Logged in: creates 1-floor project first -> uploads image with projectId -> attaches upload URL -> saves.
 * - Logged out: attaches data URL directly and saves to browser IndexedDB.
 */
export async function createProjectWithBackgroundUpload(
  file: File,
  isAuthenticated: boolean
): Promise<Project> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('도면 이미지 용량은 15MB를 초과할 수 없습니다.');
  }

  const baseName = file.name.replace(/\.[^.]+$/, '').trim() || defaultProjectName();
  const project = createDefaultProject(baseName);
  project.id = generateUuid();

  if (isAuthenticated) {
    const { uploadBlob, uploadName } = await prepareUploadImage(file);

    await localStore.save(project);

    try {
      const form = new FormData();
      form.append('projectId', project.id);
      form.append('file', uploadBlob, uploadName);

      const uploadRes = await fetch('/api/layoutstudio/uploads', {
        method: 'POST',
        credentials: 'same-origin',
        body: form,
      });
      if (!uploadRes.ok) {
        throw new Error(await readErrorMessage(uploadRes, '도면 이미지를 업로드하지 못했습니다.'));
      }
      const uploaded = (await uploadRes.json()) as { url?: string };
      if (!uploaded?.url) {
        throw new Error('서버에서 업로드 이미지 주소를 반환하지 않았습니다.');
      }

      project.floors[0].backgroundImage = {
        dataUrl: uploaded.url,
        position: { x: 0, y: 0 },
        scale: 1,
        opacity: 0.4,
        rotation: 0,
        locked: false,
      };
      project.updatedAt = new Date();
      await localStore.save(project);
      return project;
    } catch (err) {
      await localStore.delete(project.id).catch(() => {});
      throw err;
    }
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const dataUrl = /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(rawDataUrl)
    ? rawDataUrl
    : await readFileAsDataUrl(await reencodeImageAsPngBlob(file));

  project.floors[0].backgroundImage = {
    dataUrl,
    position: { x: 0, y: 0 },
    scale: 1,
    opacity: 0.4,
    rotation: 0,
    locked: false,
  };
  project.updatedAt = new Date();
  await localStore.save(project);
  return project;
}

export async function createProjectShareLink(
  projectId: string
): Promise<{ token: string; url: string }> {
  const res = await fetch('/api/layoutstudio/shares', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '공유 링크를 생성하지 못했습니다.'));
  }
  return (await res.json()) as { token: string; url: string };
}

export async function fetchSharedProjectByToken(token: string): Promise<SharedProjectPayload> {
  const res = await fetch(`/api/layoutstudio/shares/${encodeURIComponent(token)}`, {
    credentials: 'same-origin',
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '공유된 프로젝트를 찾을 수 없습니다.'));
  }
  const body = (await res.json()) as { share: SharedProjectPayload };
  return body.share;
}

export async function cloneSharedProjectByToken(token: string): Promise<Project> {
  const res = await fetch(`/api/layoutstudio/shares/${encodeURIComponent(token)}/clone`, {
    method: 'POST',
    credentials: 'same-origin',
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '공유된 프로젝트를 복제하지 못했습니다.'));
  }
  const body = (await res.json()) as { project: { data: unknown } };
  return readProject(body.project.data);
}

export async function fetchTemplatesCatalog(): Promise<{ templates: SharedTemplateSummary[] }> {
  const res = await fetch('/api/layoutstudio/templates', { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '공유 템플릿 목록을 불러오지 못했습니다.'));
  }
  const body = (await res.json()) as { templates?: SharedTemplateSummary[] };
  return { templates: Array.isArray(body?.templates) ? body.templates : [] };
}

export async function fetchSharedTemplateById(id: string): Promise<SharedTemplateRecord> {
  const res = await fetch(`/api/layoutstudio/templates/${encodeURIComponent(id)}`, {
    credentials: 'same-origin',
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '공유 템플릿을 불러오지 못했습니다.'));
  }
  const body = (await res.json()) as { template: SharedTemplateRecord };
  return body.template;
}

export async function publishVectorTemplate(input: {
  name: string;
  areaSqm?: number | null;
  description?: string | null;
  project: Project;
}): Promise<SharedTemplateSummary> {
  const stripped = stripProjectForTemplateClient(input.project);
  const res = await fetch('/api/layoutstudio/templates', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name,
      areaSqm: input.areaSqm ?? null,
      description: input.description ?? null,
      project: stripped,
    }),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '공유 템플릿을 공개하지 못했습니다.'));
  }
  const body = (await res.json()) as { template: SharedTemplateSummary };
  return body.template;
}

export async function deleteSharedTemplateById(id: string): Promise<void> {
  const res = await fetch(`/api/layoutstudio/templates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '공유 템플릿을 삭제하지 못했습니다.'));
  }
}
