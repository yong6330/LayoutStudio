import type { BackgroundImage, Floor, FurnitureItem, Project, Wall } from '$lib/models/types';
import { getCatalogItem } from '$lib/utils/furnitureCatalog';
import { detectRooms } from '$lib/utils/roomDetection';
import { readProject } from '$lib/utils/projectValidation';
import { defaultFloorName } from '$lib/utils/floors';

type UnknownRecord = Record<string, unknown>;

const MM_PER_CM = 10;

function isPlainObject(value: unknown): value is UnknownRecord {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function uid(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `ls-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  );
}

function readFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function resolvePositiveCm(
  mmValue: unknown,
  cmValue: unknown,
  label: string,
  fallbackCm?: number
): number {
  if (mmValue !== undefined && mmValue !== null) {
    const mm = readFiniteNumber(mmValue);
    if (mm === null || mm <= 0) {
      throw new Error(`${label}는 0보다 큰 유한한 숫자여야 합니다.`);
    }
    return mm / MM_PER_CM;
  }
  if (cmValue !== undefined && cmValue !== null) {
    const cm = readFiniteNumber(cmValue);
    if (cm === null || cm <= 0) {
      throw new Error(`${label}는 0보다 큰 유한한 숫자여야 합니다.`);
    }
    return cm;
  }
  if (fallbackCm !== undefined) return fallbackCm;
  throw new Error(`${label} 값이 필요합니다.`);
}

function resolveNonNegativeHeightCm(mmValue: unknown, fallbackMm?: unknown): number | undefined {
  const source = mmValue !== undefined && mmValue !== null ? mmValue : fallbackMm;
  if (source === undefined || source === null) return undefined;
  const mm = readFiniteNumber(source);
  if (mm === null || mm < 0) {
    throw new Error('가구 높이(heightMm)는 0 이상의 유한한 숫자여야 합니다.');
  }
  return mm > 0 ? mm / MM_PER_CM : undefined;
}

function resolveCoordinateCm(mmValue: unknown, cmValue: unknown, label: string): number {
  if (mmValue !== undefined && mmValue !== null) {
    const mm = readFiniteNumber(mmValue);
    if (mm === null) {
      throw new Error(`${label} 좌표는 유한한 숫자여야 합니다.`);
    }
    return mm / MM_PER_CM;
  }
  if (cmValue !== undefined && cmValue !== null) {
    const cm = readFiniteNumber(cmValue);
    if (cm === null) {
      throw new Error(`${label} 좌표는 유한한 숫자여야 합니다.`);
    }
    return cm;
  }
  return 0;
}

function mapLegacyCategory(
  category: string,
  widthCm: number,
  depthCm: number
): Pick<FurnitureItem, 'catalogId' | 'sourceCategory'> {
  const normalized = category.trim();
  if (!normalized || normalized === 'other') {
    return { catalogId: 'imported_object', sourceCategory: normalized || 'other' };
  }
  if (normalized === 'bed') {
    return { catalogId: widthCm > 140 || depthCm > 140 ? 'bed_queen' : 'bed_twin' };
  }
  const aliases: Record<string, string> = {
    shelf: 'bookshelf',
    refrigerator: 'fridge',
    dining: 'dining_table',
  };
  const aliased = aliases[normalized] ?? normalized;
  if (getCatalogItem(aliased)) {
    return { catalogId: aliased };
  }
  return { catalogId: 'imported_object', sourceCategory: normalized };
}

function parseDateOrNow(value: unknown): Date {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (Number.isFinite(parsed.getTime())) return parsed;
  }
  return new Date();
}

function buildPerimeterWalls(widthCm: number, heightCm: number): Wall[] {
  const corners = [
    { x: 0, y: 0 },
    { x: widthCm, y: 0 },
    { x: widthCm, y: heightCm },
    { x: 0, y: heightCm },
  ];
  return corners.map((start, idx) => ({
    id: uid(),
    start,
    end: corners[(idx + 1) % corners.length],
    thickness: 15,
    height: 280,
    startHeight: 280,
    endHeight: 280,
    color: '#444444',
  }));
}

function buildBackgroundImage(
  workspace: UnknownRecord,
  raw: UnknownRecord,
  widthCm: number,
  heightCm: number
): BackgroundImage | undefined {
  const ref = isPlainObject(workspace.referenceImage)
    ? workspace.referenceImage
    : isPlainObject(raw.referenceImage)
      ? raw.referenceImage
      : isPlainObject(raw.image)
        ? raw.image
        : null;

  if (!ref || typeof ref.dataUrl !== 'string' || !ref.dataUrl.trim()) {
    return undefined;
  }

  const pixelWidth = readFiniteNumber(ref.width);
  const scale = pixelWidth && pixelWidth > 0 ? widthCm / pixelWidth : 1;
  const rawOpacity = readFiniteNumber(ref.opacity);
  const opacity = rawOpacity === null ? 0.55 : Math.max(0, Math.min(1, rawOpacity));

  return {
    dataUrl: ref.dataUrl,
    position: { x: widthCm / 2, y: heightCm / 2 },
    scale,
    opacity,
    rotation: 0,
    locked: true,
  };
}

/** Detect whether an untrusted JSON payload matches Layoutstudio v0.1.0-alpha export structure. */
export function isLegacyLayoutstudioJson(raw: unknown): boolean {
  if (!isPlainObject(raw)) return false;
  if (Array.isArray(raw.floors)) return false;

  if (typeof raw.service === 'string' && raw.service.toLowerCase() === 'layoutstudio') {
    return true;
  }

  return (
    isPlainObject(raw.workspace) &&
    (raw.workspace.widthMm !== undefined || raw.workspace.widthCm !== undefined) &&
    (Array.isArray(raw.placements) ||
      Array.isArray(raw.furnitureCatalog) ||
      isPlainObject(raw.project))
  );
}

/** Convert a Layoutstudio v0.1.0-alpha workspace JSON export into an openPlan3D Project (cm). */
export function convertLegacyLayoutstudioJson(raw: unknown): Project {
  if (!isPlainObject(raw)) {
    throw new Error('LayoutStudio v0.1 JSON 형식이 올바르지 않습니다.');
  }
  if (!isPlainObject(raw.workspace)) {
    throw new Error('워크스페이스(workspace) 정보가 누락되었거나 올바르지 않습니다.');
  }

  const workspace = raw.workspace;
  const widthCm = resolvePositiveCm(
    workspace.widthMm,
    workspace.widthCm,
    '워크스페이스 가로 크기(widthMm)'
  );
  const heightCm = resolvePositiveCm(
    workspace.heightMm,
    workspace.heightCm,
    '워크스페이스 세로 크기(heightMm)'
  );

  if (raw.placements !== undefined && !Array.isArray(raw.placements)) {
    throw new Error('배치 가구 목록(placements) 형식이 올바르지 않습니다.');
  }
  if (raw.furnitureCatalog !== undefined && !Array.isArray(raw.furnitureCatalog)) {
    throw new Error('가구 카탈로그(furnitureCatalog) 형식이 올바르지 않습니다.');
  }

  const catalogById = new Map<string, UnknownRecord>();
  for (const item of (raw.furnitureCatalog as unknown[] | undefined) ?? []) {
    if (isPlainObject(item) && typeof item.id === 'string' && item.id) {
      catalogById.set(item.id, item);
    }
  }

  const furniture: FurnitureItem[] = [];
  for (const placement of (raw.placements as unknown[] | undefined) ?? []) {
    if (!isPlainObject(placement)) {
      throw new Error('배치 가구 항목의 형식이 올바르지 않습니다.');
    }

    const catalogItem =
      typeof placement.furnitureId === 'string'
        ? catalogById.get(placement.furnitureId)
        : undefined;

    const fallbackWidthCm = catalogItem
      ? resolvePositiveCm(catalogItem.widthMm, catalogItem.widthCm, '카탈로그 가구 가로 크기', 80)
      : 80;
    const fallbackDepthCm = catalogItem
      ? resolvePositiveCm(
          catalogItem.depthMm,
          catalogItem.depthCm ?? catalogItem.heightCm,
          '카탈로그 가구 세로 크기',
          40
        )
      : 40;

    const width = resolvePositiveCm(
      placement.widthMm,
      placement.widthCm,
      '배치 가구 가로 크기(widthMm)',
      fallbackWidthCm
    );
    const depth = resolvePositiveCm(
      placement.depthMm,
      placement.depthCm,
      '배치 가구 세로 크기(depthMm)',
      fallbackDepthCm
    );
    const height = resolveNonNegativeHeightCm(placement.heightMm, catalogItem?.heightMm);

    const xLeftCm = resolveCoordinateCm(placement.xMm, placement.xCm, '배치 가구 X');
    const yTopCm = resolveCoordinateCm(placement.yMm, placement.yCm, '배치 가구 Y');

    const rawRotation =
      placement.rotationDeg !== undefined && placement.rotationDeg !== null
        ? placement.rotationDeg
        : placement.angle;
    let rotation = 0;
    if (rawRotation !== undefined && rawRotation !== null) {
      const parsedRot = readFiniteNumber(rawRotation);
      if (parsedRot === null) {
        throw new Error('배치 가구 회전 각도(rotationDeg)는 유한한 숫자여야 합니다.');
      }
      rotation = parsedRot;
    }

    const categoryStr =
      typeof placement.category === 'string'
        ? placement.category
        : typeof catalogItem?.category === 'string'
          ? catalogItem.category
          : 'other';

    const categoryMapping = mapLegacyCategory(categoryStr, width, depth);
    const nameStr =
      typeof placement.name === 'string' && placement.name.trim()
        ? placement.name.trim()
        : typeof catalogItem?.name === 'string' && catalogItem.name.trim()
          ? catalogItem.name.trim()
          : '';
    const memoStr = typeof placement.memo === 'string' && placement.memo.trim() ? placement.memo.trim() : '';
    const note = [nameStr, memoStr].filter(Boolean).join(' — ');

    const item: FurnitureItem = {
      id: typeof placement.id === 'string' && placement.id.trim() ? placement.id.trim() : uid(),
      ...categoryMapping,
      position: { x: xLeftCm + width / 2, y: yTopCm + depth / 2 },
      rotation,
      scale: { x: 1, y: 1, z: 1 },
      width,
      depth,
      ...(height !== undefined ? { height } : {}),
      ...(typeof placement.color === 'string' && placement.color ? { color: placement.color } : {}),
      ...(typeof placement.locked === 'boolean' ? { locked: placement.locked } : {}),
      ...(note ? { details: { note } } : {}),
    };
    furniture.push(item);
  }

  const walls = buildPerimeterWalls(widthCm, heightCm);
  const rooms = detectRooms(walls);
  const backgroundImage = buildBackgroundImage(workspace, raw, widthCm, heightCm);

  const projectObj = isPlainObject(raw.project) ? raw.project : null;
  const projectId =
    projectObj && typeof projectObj.id === 'string' && projectObj.id.trim()
      ? projectObj.id.trim()
      : uid();
  const projectName =
    (projectObj && typeof projectObj.name === 'string' && projectObj.name.trim()) ||
    (typeof raw.projectName === 'string' && raw.projectName.trim()) ||
    (typeof workspace.name === 'string' && workspace.name.trim()) ||
    '가져온 LayoutStudio 프로젝트';

  const floor: Floor = {
    id: uid(),
    name: defaultFloorName(0),
    level: 0,
    walls,
    rooms,
    doors: [],
    windows: [],
    furniture,
    stairs: [],
    columns: [],
    ...(backgroundImage ? { backgroundImage } : {}),
    guides: [],
    measurements: [],
    annotations: [],
    textAnnotations: [],
    groups: [],
  };

  const converted: Project = {
    id: projectId,
    name: projectName,
    floors: [floor],
    activeFloorId: floor.id,
    createdAt: parseDateOrNow(projectObj?.createdAt ?? raw.createdAt),
    updatedAt: parseDateOrNow(projectObj?.updatedAt ?? raw.updatedAt),
  };

  return readProject(converted);
}
