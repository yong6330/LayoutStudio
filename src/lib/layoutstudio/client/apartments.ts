import type { Project } from '$lib/models/types';
import type { KoreanTemplateId } from '$lib/layoutstudio/koreanTemplates';
import { localStore } from '$lib/services/datastore';
import { readProject } from '$lib/utils/projectValidation';
import {
  prepareUploadImage,
  readErrorMessage,
  stripProjectForTemplateClient,
} from './shareAndTemplate';

export type ApartmentSource = 'seed' | 'public_csv' | 'user';

export interface ApartmentSearchItem {
  id: string;
  complexName: string;
  sido: string;
  sigungu: string;
  dong: string;
  roadAddress: string;
  households: number | null;
  builtYear: number | null;
  areaTypes: string[];
  source: ApartmentSource;
  floorplanCount: number;
  createdAt: string;
}

export interface ApartmentFloorplanRecord {
  id: string;
  apartmentId: string;
  ownerId: string;
  ownerName: string;
  areaLabel: string;
  areaSqm: number;
  bayLabel: string;
  updatedAt: string;
  project: Project;
}

export interface RecommendedAreaEntry {
  areaLabel: string;
  areaSqm: number;
  floorplans: ApartmentFloorplanRecord[];
  templateId: KoreanTemplateId;
  templateName: string;
  templateBayLabel: string;
}

export interface ApartmentWithFloorplans {
  apartment: ApartmentSearchItem;
  floorplans: ApartmentFloorplanRecord[];
  recommendedAreas: RecommendedAreaEntry[];
}

export interface CreateApartmentInput {
  complexName: string;
  sido: string;
  sigungu: string;
  dong?: string;
  roadAddress?: string;
  households?: number | null;
  builtYear?: number | null;
  areaTypes?: string[];
}

export interface RegisterApartmentFloorplanPayload {
  areaLabel: string;
  areaSqm: number;
  bayLabel?: string;
  project: Project;
}

export type VectorizerEngine = 'sidecar-ai' | 'sidecar-cv' | 'builtin-cv';

export interface VectorizerStats {
  wallCount: number;
  doorCount: number;
  windowCount: number;
  roomCount: number;
  widthCm: number;
  heightCm: number;
}

export interface VectorizeAndCreateInput {
  file: File;
  name?: string;
  areaSqm?: number;
  targetWidthCm?: number;
}

export interface VectorizeAndCreateResult {
  projectId: string;
  engine: VectorizerEngine;
  stats: VectorizerStats;
}

export async function searchApartmentsClient(
  query: string,
  limit = 12
): Promise<ApartmentSearchItem[]> {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  params.set('limit', String(limit));

  const res = await fetch(`/api/layoutstudio/apartments?${params.toString()}`, {
    credentials: 'same-origin',
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '아파트 단지를 검색하지 못했습니다.'));
  }
  const body = (await res.json()) as { apartments?: ApartmentSearchItem[] };
  return Array.isArray(body?.apartments) ? body.apartments : [];
}

export async function createApartmentClient(
  input: CreateApartmentInput
): Promise<ApartmentSearchItem> {
  const res = await fetch('/api/layoutstudio/apartments', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '아파트 단지를 등록하지 못했습니다.'));
  }
  const body = (await res.json()) as { apartment: ApartmentSearchItem };
  return body.apartment;
}

export async function fetchApartmentFloorplansClient(
  apartmentId: string
): Promise<ApartmentWithFloorplans> {
  const res = await fetch(
    `/api/layoutstudio/apartments/${encodeURIComponent(apartmentId)}/floorplans`,
    { credentials: 'same-origin' }
  );
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '단지 도면 정보를 불러오지 못했습니다.'));
  }
  return (await res.json()) as ApartmentWithFloorplans;
}

export async function registerApartmentFloorplanClient(
  apartmentId: string,
  payload: RegisterApartmentFloorplanPayload
): Promise<ApartmentFloorplanRecord> {
  const stripped = stripProjectForTemplateClient(payload.project);
  const res = await fetch(
    `/api/layoutstudio/apartments/${encodeURIComponent(apartmentId)}/floorplans`,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        areaLabel: payload.areaLabel,
        areaSqm: payload.areaSqm,
        bayLabel: payload.bayLabel?.trim() || undefined,
        project: stripped,
      }),
    }
  );
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, '아파트 도면을 등록하지 못했습니다.'));
  }
  const body = (await res.json()) as { floorplan: ApartmentFloorplanRecord };
  return body.floorplan;
}

function computeFloorWallBounds(
  project: Project,
  fallbackW: number,
  fallbackH: number
): { minX: number; minY: number; maxX: number; maxY: number } {
  const walls = project.floors[0]?.walls ?? [];
  if (walls.length === 0) {
    return {
      minX: 0,
      minY: 0,
      maxX: Math.max(100, fallbackW || 1100),
      maxY: Math.max(100, fallbackH || 760),
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const wall of walls) {
    minX = Math.min(minX, wall.start.x, wall.end.x);
    minY = Math.min(minY, wall.start.y, wall.end.y);
    maxX = Math.max(maxX, wall.start.x, wall.end.x);
    maxY = Math.max(maxY, wall.start.y, wall.end.y);
  }
  return {
    minX,
    minY,
    maxX: Math.max(minX + 100, maxX),
    maxY: Math.max(minY + 100, maxY),
  };
}

async function measureBlobDimensions(
  blob: Blob
): Promise<{ width: number; height: number } | null> {
  if (
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    typeof Image === 'undefined'
  ) {
    return null;
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<{ width: number; height: number } | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        resolve(
          img.naturalWidth > 0 && img.naturalHeight > 0
            ? { width: img.naturalWidth, height: img.naturalHeight }
            : null
        );
      };
      img.onerror = () => resolve(null);
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Vectorize a floorplan image via `/api/layoutstudio/vectorize`, persist the project,
 * and attach the original image aligned behind the extracted walls (`opacity: 0.35`, `locked: true`).
 * Background image upload failures leave the vectorized project intact.
 */
export async function vectorizeAndCreateProject(
  input: VectorizeAndCreateInput
): Promise<VectorizeAndCreateResult> {
  const { uploadBlob, uploadName } = await prepareUploadImage(input.file);

  const form = new FormData();
  form.append('file', uploadBlob, uploadName);
  if (input.name?.trim()) {
    form.append('name', input.name.trim());
  }
  if (typeof input.areaSqm === 'number' && Number.isFinite(input.areaSqm) && input.areaSqm > 0) {
    form.append('areaSqm', String(input.areaSqm));
  }
  if (
    typeof input.targetWidthCm === 'number' &&
    Number.isFinite(input.targetWidthCm) &&
    input.targetWidthCm > 0
  ) {
    form.append('targetWidthCm', String(input.targetWidthCm));
  }

  const vecRes = await fetch('/api/layoutstudio/vectorize', {
    method: 'POST',
    credentials: 'same-origin',
    body: form,
  });
  if (!vecRes.ok) {
    throw new Error(await readErrorMessage(vecRes, '도면 구조를 자동으로 추출하지 못했습니다.'));
  }

  const payload = (await vecRes.json()) as {
    project: unknown;
    engine: VectorizerEngine;
    stats: VectorizerStats;
  };
  const project = readProject(payload.project);

  await localStore.save(project);

  try {
    const bounds = computeFloorWallBounds(project, payload.stats.widthCm, payload.stats.heightCm);
    const boundsW = Math.max(1, bounds.maxX - bounds.minX);
    const boundsH = Math.max(1, bounds.maxY - bounds.minY);
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    const dims = await measureBlobDimensions(uploadBlob);
    const rawScale = dims ? (boundsW / dims.width + boundsH / dims.height) / 2 : 1;
    const scale =
      Number.isFinite(rawScale) && rawScale > 0 ? Math.round(rawScale * 10000) / 10000 : 1;

    const uploadForm = new FormData();
    uploadForm.append('projectId', project.id);
    uploadForm.append('file', uploadBlob, uploadName);

    const uploadRes = await fetch('/api/layoutstudio/uploads', {
      method: 'POST',
      credentials: 'same-origin',
      body: uploadForm,
    });
    if (!uploadRes.ok) {
      return { projectId: project.id, engine: payload.engine, stats: payload.stats };
    }

    const uploaded = (await uploadRes.json()) as { url?: string };
    if (!uploaded?.url || !project.floors[0]) {
      return { projectId: project.id, engine: payload.engine, stats: payload.stats };
    }

    project.floors[0].backgroundImage = {
      dataUrl: uploaded.url,
      position: { x: centerX, y: centerY },
      scale,
      opacity: 0.35,
      rotation: 0,
      locked: true,
    };
    project.updatedAt = new Date();
    await localStore.save(project);
  } catch {
    /* Keep the vectorized project intact if background attachment fails */
  }

  return {
    projectId: project.id,
    engine: payload.engine,
    stats: payload.stats,
  };
}
