import { randomUUID } from 'node:crypto';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import type { Door, Floor, Point, Project, Room, Wall, Window } from '$lib/models/types';
import { readProject } from '$lib/utils/projectValidation';
import { resolveRoomGeometry } from '$lib/utils/roomDetection';
import {
  extensionForMime,
  MAX_UPLOAD_BYTES,
  sniffImageMime,
  type AllowedUploadMime,
} from './uploads';

export type VectorizerEngine = 'sidecar-ai' | 'sidecar-cv' | 'builtin-cv';

export interface VectorizerStats {
  wallCount: number;
  doorCount: number;
  windowCount: number;
  roomCount: number;
  widthCm: number;
  heightCm: number;
}

export interface VectorizeFloorplanInput {
  buffer: Uint8Array;
  name?: string;
  targetWidthCm?: number;
  areaSqm?: number;
  vectorizerUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface VectorizeFloorplanResult {
  project: Project;
  engine: VectorizerEngine;
  stats: VectorizerStats;
}

interface PixelSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thicknessPx?: number;
}

interface SidecarOpening {
  wallIndex: number;
  position: number;
  widthPx?: number;
}

interface SidecarResponse {
  engine: 'sidecar-ai' | 'sidecar-cv';
  imageWidth: number;
  imageHeight: number;
  walls: PixelSegment[];
  doors: SidecarOpening[];
  windows: SidecarOpening[];
}

interface CmSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
  axis: 'h' | 'v' | 'angled';
}

const DEFAULT_WIDTH_CM = 1100;
const DEFAULT_ASPECT = 1100 / 760;
const DEFAULT_WALL_HEIGHT_CM = 240;
const DEFAULT_WALL_THICKNESS_CM = 15;
const SNAP_TOLERANCE_CM = 18;
const MIN_WALL_LEN_CM = 20;
const MAX_DOWNSCALED_EDGE = 320;
const MAX_DECODE_PIXELS = 36_000_000;
const SIDECAR_TIMEOUT_MS = 20_000;

export class VectorizerError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'VectorizerError';
    this.status = status;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundCoord(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function resolveDesiredWidthCm(
  aspect: number,
  targetWidthCm?: number,
  areaSqm?: number
): number {
  if (isFinitePositive(targetWidthCm)) {
    return clamp(targetWidthCm, 200, 10000);
  }
  if (isFinitePositive(areaSqm)) {
    const safeArea = clamp(areaSqm, 5, 2000);
    return clamp(Math.sqrt(safeArea * 10000 * aspect), 250, 10000);
  }
  return DEFAULT_WIDTH_CM;
}

function parsePngDimensions(buffer: Uint8Array): { width: number; height: number } | null {
  if (buffer.byteLength < 24) return null;
  if (
    buffer[12] !== 0x49 ||
    buffer[13] !== 0x48 ||
    buffer[14] !== 0x44 ||
    buffer[15] !== 0x52
  ) {
    return null;
  }
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return { width, height };
}

function decodeImageToRgba(
  buffer: Uint8Array,
  mime: AllowedUploadMime
): { width: number; height: number; data: Uint8Array } {
  if (mime === 'image/png') {
    const dims = parsePngDimensions(buffer);
    if (!dims || dims.width <= 0 || dims.height <= 0) {
      throw new VectorizerError(400, 'PNG 이미지 헤더가 올바르지 않습니다.');
    }
    if (dims.width * dims.height > MAX_DECODE_PIXELS) {
      throw new VectorizerError(400, '이미지 해상도가 허용 범위를 초과했습니다.');
    }
    try {
      const png = PNG.sync.read(Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength));
      if (!png.width || !png.height || !png.data?.length) {
        throw new Error('empty');
      }
      return {
        width: png.width,
        height: png.height,
        data: new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.byteLength),
      };
    } catch {
      throw new VectorizerError(400, '손상되었거나 해석할 수 없는 PNG 이미지입니다.');
    }
  }

  if (mime === 'image/jpeg') {
    try {
      const decodeFn = jpeg.decode as unknown as (
        data: Uint8Array,
        opts: Record<string, unknown>
      ) => { width: number; height: number; data: Uint8Array };
      const decoded = decodeFn(buffer, {
        useTArray: true,
        formatAsRGBA: true,
        tolerantDecoding: true,
        maxResolutionInMP: 36,
        maxMemoryUsageInMB: 256,
      });
      if (
        !decoded.width ||
        !decoded.height ||
        decoded.width * decoded.height > MAX_DECODE_PIXELS ||
        !decoded.data?.length
      ) {
        throw new Error('invalid');
      }
      return {
        width: decoded.width,
        height: decoded.height,
        data: decoded.data instanceof Uint8Array ? decoded.data : new Uint8Array(decoded.data),
      };
    } catch {
      throw new VectorizerError(400, '손상되었거나 해석할 수 없는 JPEG 이미지입니다.');
    }
  }

  throw new VectorizerError(400, '내장 디코더는 PNG/JPEG만 지원합니다.');
}

/**
 * Classify whether an RGBA pixel belongs to a dark, low-saturation architectural wall line,
 * filtering out colored annotations, furniture shading, and light dimension fills.
 */
function isDarkNeutralWallPixel(r: number, g: number, b: number, a: number): boolean {
  const alpha = a / 255;
  const rr = r * alpha + 255 * (1 - alpha);
  const gg = g * alpha + 255 * (1 - alpha);
  const bb = b * alpha + 255 * (1 - alpha);

  const maxC = Math.max(rr, gg, bb);
  const minC = Math.min(rr, gg, bb);
  const delta = maxC - minC;
  const lum = 0.299 * rr + 0.587 * gg + 0.114 * bb;
  const sat = maxC > 0 ? delta / maxC : 0;

  return lum <= 145 && (sat <= 0.28 || delta <= 24);
}

function buildDownscaledWallMask(
  rgba: Uint8Array,
  origW: number,
  origH: number
): { width: number; height: number; scaleDown: number; mask: Uint8Array } {
  const longEdge = Math.max(origW, origH);
  const scaleDown = longEdge > MAX_DOWNSCALED_EDGE ? MAX_DOWNSCALED_EDGE / longEdge : 1;
  const width = Math.max(1, Math.round(origW * scaleDown));
  const height = Math.max(1, Math.round(origH * scaleDown));
  const mask = new Uint8Array(width * height);

  if (scaleDown === 1) {
    for (let i = 0, p = 0; i < width * height; i++, p += 4) {
      if (isDarkNeutralWallPixel(rgba[p], rgba[p + 1], rgba[p + 2], rgba[p + 3])) {
        mask[i] = 1;
      }
    }
    return { width, height, scaleDown, mask };
  }

  for (let y = 0; y < height; y++) {
    const sy0 = Math.floor(y / scaleDown);
    const sy1 = Math.min(origH, Math.max(sy0 + 1, Math.ceil((y + 1) / scaleDown)));
    const stepY = Math.max(1, Math.floor((sy1 - sy0) / 4));

    for (let x = 0; x < width; x++) {
      const sx0 = Math.floor(x / scaleDown);
      const sx1 = Math.min(origW, Math.max(sx0 + 1, Math.ceil((x + 1) / scaleDown)));
      const stepX = Math.max(1, Math.floor((sx1 - sx0) / 4));

      let dark = 0;
      let total = 0;
      for (let sy = sy0; sy < sy1; sy += stepY) {
        const rowOff = sy * origW;
        for (let sx = sx0; sx < sx1; sx += stepX) {
          const p = (rowOff + sx) * 4;
          total++;
          if (isDarkNeutralWallPixel(rgba[p], rgba[p + 1], rgba[p + 2], rgba[p + 3])) {
            dark++;
          }
        }
      }
      if (total > 0 && dark * 4 >= total) {
        mask[y * width + x] = 1;
      }
    }
  }

  return { width, height, scaleDown, mask };
}

interface RawRun {
  coord: number;
  start: number;
  end: number;
  thickness: number;
}

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function scanRuns(
  mask: Uint8Array,
  w: number,
  h: number,
  orientation: 'h' | 'v',
  minThickness: number,
  minRunLen: number,
  maxThickness: number
): RawRun[] {
  const primaryCount = orientation === 'h' ? h : w;
  const secondaryCount = orientation === 'h' ? w : h;
  const maxGap = 2;
  const runs: RawRun[] = [];

  const at = (p: number, s: number): number =>
    orientation === 'h' ? mask[p * w + s] : mask[s * w + p];

  const isCandidate = (p: number, s: number): boolean => {
    if (at(p, s) !== 1) return false;
    if (minThickness <= 1) return true;
    return (p > 0 && at(p - 1, s) === 1) || (p + 1 < primaryCount && at(p + 1, s) === 1);
  };

  const localThickness = (p: number, s: number): number => {
    let lo = p;
    while (lo > 0 && at(lo - 1, s) === 1) lo--;
    let hi = p;
    while (hi + 1 < primaryCount && at(hi + 1, s) === 1) hi++;
    return hi - lo + 1;
  };

  for (let p = 0; p < primaryCount; p++) {
    let s = 0;
    while (s < secondaryCount) {
      if (!isCandidate(p, s)) {
        s++;
        continue;
      }
      const start = s;
      let lastHit = s;
      let gap = 0;
      s++;
      while (s < secondaryCount) {
        if (isCandidate(p, s)) {
          lastHit = s;
          gap = 0;
        } else {
          gap++;
          if (gap > maxGap) break;
        }
        s++;
      }

      const len = lastHit - start + 1;
      if (len < minRunLen) continue;

      const sampleStep = Math.max(1, Math.floor(len / 15));
      const samples: number[] = [];
      for (let k = start; k <= lastHit; k += sampleStep) {
        if (at(p, k) === 1) {
          samples.push(localThickness(p, k));
        }
      }
      const medThick = medianNumber(samples);
      if (medThick < minThickness || medThick > maxThickness) continue;
      if (len < medThick * 1.8) continue;

      runs.push({ coord: p, start, end: lastHit, thickness: medThick });
    }
  }

  return runs;
}

interface WallBand {
  coordMin: number;
  coordMax: number;
  start: number;
  end: number;
}

function clusterRunsToBands(runs: RawRun[], maxThickness: number): WallBand[] {
  const bands: WallBand[] = [];

  for (const run of runs) {
    let matched: WallBand | null = null;
    for (let i = bands.length - 1; i >= 0; i--) {
      const b = bands[i];
      if (run.coord - b.coordMin > maxThickness + 4) break;
      if (run.coord - b.coordMax > 2) continue;
      const overlap = Math.min(run.end, b.end) - Math.max(run.start, b.start);
      const minLen = Math.min(run.end - run.start + 1, b.end - b.start + 1);
      if (overlap >= Math.max(4, minLen * 0.4)) {
        matched = b;
        break;
      }
    }

    if (matched) {
      matched.coordMax = Math.max(matched.coordMax, run.coord);
      matched.start = Math.min(matched.start, run.start);
      matched.end = Math.max(matched.end, run.end);
    } else {
      bands.push({
        coordMin: run.coord,
        coordMax: run.coord,
        start: run.start,
        end: run.end,
      });
    }
  }

  return bands;
}

function mergeCollinearBands(bands: WallBand[], maxPerpDelta: number, maxGap: number): PixelSegment[] {
  const sorted = [...bands]
    .map((b) => ({
      coord: (b.coordMin + b.coordMax) / 2,
      start: b.start,
      end: b.end,
      thickness: Math.max(2, b.coordMax - b.coordMin + 1),
    }))
    .sort((a, b) => a.coord - b.coord || a.start - b.start);

  const groups: (typeof sorted)[] = [];
  for (const item of sorted) {
    const group = groups.find(
      (g) => Math.abs(g[0].coord - item.coord) <= Math.max(maxPerpDelta, Math.max(g[0].thickness, item.thickness) * 0.85)
    );
    if (group) group.push(item);
    else groups.push([item]);
  }

  const merged: { coord: number; start: number; end: number; thickness: number }[] = [];
  for (const group of groups) {
    group.sort((a, b) => a.start - b.start);
    let cur = { ...group[0] };
    let weightSum = cur.end - cur.start;
    for (let i = 1; i < group.length; i++) {
      const next = group[i];
      if (next.start <= cur.end + maxGap) {
        const nextWeight = next.end - next.start;
        cur.coord = (cur.coord * weightSum + next.coord * nextWeight) / Math.max(1, weightSum + nextWeight);
        weightSum += nextWeight;
        cur.end = Math.max(cur.end, next.end);
        cur.thickness = Math.max(cur.thickness, next.thickness);
      } else {
        merged.push(cur);
        cur = { ...next };
        weightSum = cur.end - cur.start;
      }
    }
    merged.push(cur);
  }

  return merged.map((m) => ({
    x1: m.start,
    y1: m.coord,
    x2: m.end,
    y2: m.coord,
    thicknessPx: m.thickness,
  }));
}

function extractOrthogonalWallSegments(
  rgba: Uint8Array,
  origW: number,
  origH: number
): PixelSegment[] {
  const { width, height, scaleDown, mask } = buildDownscaledWallMask(rgba, origW, origH);
  const minDim = Math.min(width, height);
  const maxDim = Math.max(width, height);
  const minRunLen = Math.max(12, Math.round(minDim * 0.08));
  const maxThickness = Math.max(16, Math.round(minDim * 0.14));
  const maxGap = Math.max(6, Math.round(maxDim * 0.045));

  let hRuns = scanRuns(mask, width, height, 'h', 2, minRunLen, maxThickness);
  let vRuns = scanRuns(mask, width, height, 'v', 2, minRunLen, maxThickness);

  if (hRuns.length + vRuns.length < 2) {
    const thinMinLen = Math.max(18, Math.round(minDim * 0.14));
    hRuns = scanRuns(mask, width, height, 'h', 1, thinMinLen, maxThickness);
    vRuns = scanRuns(mask, width, height, 'v', 1, thinMinLen, maxThickness);
  }

  const hBands = clusterRunsToBands(hRuns, maxThickness);
  const vBands = clusterRunsToBands(vRuns, maxThickness);

  const hSegs = mergeCollinearBands(hBands, 3, maxGap);
  const vRawSegs = mergeCollinearBands(vBands, 3, maxGap);
  const vSegs: PixelSegment[] = vRawSegs.map((s) => ({
    x1: s.y1,
    y1: s.x1,
    x2: s.y2,
    y2: s.x2,
    thicknessPx: s.thicknessPx,
  }));

  const invScale = scaleDown > 0 ? 1 / scaleDown : 1;
  return [...hSegs, ...vSegs].map((s) => ({
    x1: s.x1 * invScale,
    y1: s.y1 * invScale,
    x2: s.x2 * invScale,
    y2: s.y2 * invScale,
    thicknessPx: (s.thicknessPx ?? 4) * invScale,
  }));
}

function classifyAndAlignAxisSegments(segments: CmSegment[]): void {
  for (const s of segments) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) {
      s.axis = 'angled';
      continue;
    }
    const axisTol = Math.max(3, len * 0.045);
    if (Math.abs(dy) <= axisTol) {
      const y = (s.y1 + s.y2) / 2;
      s.y1 = y;
      s.y2 = y;
      s.axis = 'h';
    } else if (Math.abs(dx) <= axisTol) {
      const x = (s.x1 + s.x2) / 2;
      s.x1 = x;
      s.x2 = x;
      s.axis = 'v';
    } else {
      s.axis = 'angled';
    }
  }
}

function clusterParallelLines(segments: CmSegment[], axis: 'h' | 'v'): void {
  const items = segments
    .filter((s) => s.axis === axis)
    .map((s) => ({
      seg: s,
      coord: axis === 'h' ? s.y1 : s.x1,
      len: axis === 'h' ? Math.abs(s.x2 - s.x1) : Math.abs(s.y2 - s.y1),
    }))
    .sort((a, b) => b.len - a.len);

  const clusters: { coord: number; maxLen: number; weight: number; segs: CmSegment[] }[] = [];
  for (const item of items) {
    let best: (typeof clusters)[number] | null = null;
    let bestDist = Infinity;
    for (const c of clusters) {
      const dist = Math.abs(item.coord - c.coord);
      if (dist <= SNAP_TOLERANCE_CM && dist < bestDist) {
        best = c;
        bestDist = dist;
      }
    }
    if (best) {
      if (item.len >= best.maxLen * 0.35) {
        best.coord = (best.coord * best.weight + item.coord * item.len) / (best.weight + item.len);
        best.weight += item.len;
      }
      best.segs.push(item.seg);
    } else {
      clusters.push({
        coord: item.coord,
        maxLen: item.len,
        weight: item.len,
        segs: [item.seg],
      });
    }
  }

  for (const c of clusters) {
    for (const s of c.segs) {
      if (axis === 'h') {
        s.y1 = c.coord;
        s.y2 = c.coord;
      } else {
        s.x1 = c.coord;
        s.x2 = c.coord;
      }
    }
  }
}

function snapOrthogonalEndpoints(segments: CmSegment[]): void {
  const hSegs = segments.filter((s) => s.axis === 'h');
  const vSegs = segments.filter((s) => s.axis === 'v');

  for (const h of hSegs) {
    const hy = h.y1;
    const snapX = (x: number): number => {
      let bestX = x;
      let bestDist = SNAP_TOLERANCE_CM + 1e-6;
      for (const v of vSegs) {
        const vMinY = Math.min(v.y1, v.y2);
        const vMaxY = Math.max(v.y1, v.y2);
        if (hy < vMinY - SNAP_TOLERANCE_CM || hy > vMaxY + SNAP_TOLERANCE_CM) continue;
        const dist = Math.abs(x - v.x1);
        if (dist <= bestDist) {
          bestDist = dist;
          bestX = v.x1;
        }
      }
      return bestX;
    };
    h.x1 = snapX(h.x1);
    h.x2 = snapX(h.x2);
  }

  for (const v of vSegs) {
    const vx = v.x1;
    const snapY = (y: number): number => {
      let bestY = y;
      let bestDist = SNAP_TOLERANCE_CM + 1e-6;
      for (const h of hSegs) {
        const hMinX = Math.min(h.x1, h.x2);
        const hMaxX = Math.max(h.x1, h.x2);
        if (vx < hMinX - SNAP_TOLERANCE_CM || vx > hMaxX + SNAP_TOLERANCE_CM) continue;
        const dist = Math.abs(y - h.y1);
        if (dist <= bestDist) {
          bestDist = dist;
          bestY = h.y1;
        }
      }
      return bestY;
    };
    v.y1 = snapY(v.y1);
    v.y2 = snapY(v.y2);
  }

  // Also snap endpoints for any angled walls or collinear endpoint gaps
  const angled = segments.filter((s) => s.axis === 'angled');
  if (angled.length > 0) {
    const allEndpoints: { x: number; y: number; assign: (nx: number, ny: number) => void }[] = [];
    for (const s of segments) {
      allEndpoints.push({
        x: s.x1,
        y: s.y1,
        assign: (nx, ny) => {
          s.x1 = nx;
          s.y1 = ny;
        },
      });
      allEndpoints.push({
        x: s.x2,
        y: s.y2,
        assign: (nx, ny) => {
          s.x2 = nx;
          s.y2 = ny;
        },
      });
    }
    for (const ep of allEndpoints) {
      for (const other of segments) {
        const dx = other.x2 - other.x1;
        const dy = other.y2 - other.y1;
        const lenSq = dx * dx + dy * dy;
        if (lenSq < 1) continue;
        const t = clamp(((ep.x - other.x1) * dx + (ep.y - other.y1) * dy) / lenSq, 0, 1);
        const px = other.x1 + t * dx;
        const py = other.y1 + t * dy;
        const dist = Math.hypot(ep.x - px, ep.y - py);
        if (dist > 0.01 && dist <= SNAP_TOLERANCE_CM) {
          ep.assign(px, py);
          break;
        }
      }
    }
  }
}

function mergeOverlappingCmSegments(segments: CmSegment[]): CmSegment[] {
  const result: CmSegment[] = [];

  for (const axis of ['h', 'v'] as const) {
    const byLine = new Map<number, { start: number; end: number; thickness: number }[]>();
    for (const s of segments) {
      if (s.axis !== axis) continue;
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      if (len < MIN_WALL_LEN_CM) continue;

      const lineCoord = roundCoord(axis === 'h' ? s.y1 : s.x1);
      const start = Math.min(axis === 'h' ? s.x1 : s.y1, axis === 'h' ? s.x2 : s.y2);
      const end = Math.max(axis === 'h' ? s.x1 : s.y1, axis === 'h' ? s.x2 : s.y2);
      const bucket = byLine.get(lineCoord) ?? [];
      bucket.push({ start, end, thickness: s.thickness });
      byLine.set(lineCoord, bucket);
    }

    for (const [coord, spans] of byLine) {
      spans.sort((a, b) => a.start - b.start);
      let cur = { ...spans[0] };
      for (let i = 1; i < spans.length; i++) {
        const next = spans[i];
        if (next.start <= cur.end + 5) {
          cur.end = Math.max(cur.end, next.end);
          cur.thickness = Math.max(cur.thickness, next.thickness);
        } else {
          result.push(
            axis === 'h'
              ? { x1: roundCoord(cur.start), y1: coord, x2: roundCoord(cur.end), y2: coord, thickness: cur.thickness, axis: 'h' }
              : { x1: coord, y1: roundCoord(cur.start), x2: coord, y2: roundCoord(cur.end), thickness: cur.thickness, axis: 'v' }
          );
          cur = { ...next };
        }
      }
      result.push(
        axis === 'h'
          ? { x1: roundCoord(cur.start), y1: coord, x2: roundCoord(cur.end), y2: coord, thickness: cur.thickness, axis: 'h' }
          : { x1: coord, y1: roundCoord(cur.start), x2: coord, y2: roundCoord(cur.end), thickness: cur.thickness, axis: 'v' }
      );
    }
  }

  for (const s of segments) {
    if (s.axis !== 'angled') continue;
    if (Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < MIN_WALL_LEN_CM) continue;
    result.push({
      x1: roundCoord(s.x1),
      y1: roundCoord(s.y1),
      x2: roundCoord(s.x2),
      y2: roundCoord(s.y2),
      thickness: s.thickness,
      axis: 'angled',
    });
  }

  return result;
}

function segmentsToWalls(segments: CmSegment[]): Wall[] {
  return segments.map((s) => ({
    id: randomUUID(),
    start: { x: roundCoord(s.x1), y: roundCoord(s.y1) },
    end: { x: roundCoord(s.x2), y: roundCoord(s.y2) },
    thickness: Math.round(clamp(s.thickness, 10, 35)),
    height: DEFAULT_WALL_HEIGHT_CM,
    startHeight: DEFAULT_WALL_HEIGHT_CM,
    endHeight: DEFAULT_WALL_HEIGHT_CM,
    color: '#444444',
  }));
}

function computeWallBounds(walls: Wall[], fallbackW: number, fallbackH: number): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (walls.length === 0) {
    return { minX: 0, minY: 0, maxX: Math.round(fallbackW), maxY: Math.round(fallbackH) };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const w of walls) {
    minX = Math.min(minX, w.start.x, w.end.x);
    minY = Math.min(minY, w.start.y, w.end.y);
    maxX = Math.max(maxX, w.start.x, w.end.x);
    maxY = Math.max(maxY, w.start.y, w.end.y);
  }
  if (maxX - minX < 200) {
    maxX = minX + Math.round(fallbackW);
  }
  if (maxY - minY < 200) {
    maxY = minY + Math.round(fallbackH);
  }
  return {
    minX: roundCoord(minX),
    minY: roundCoord(minY),
    maxX: roundCoord(maxX),
    maxY: roundCoord(maxY),
  };
}

function missingIntervals(
  covered: { start: number; end: number }[],
  rangeStart: number,
  rangeEnd: number
): { start: number; end: number }[] {
  if (covered.length === 0) {
    return [{ start: rangeStart, end: rangeEnd }];
  }
  const sorted = [...covered]
    .map((c) => ({ start: Math.max(rangeStart, c.start), end: Math.min(rangeEnd, c.end) }))
    .filter((c) => c.end > c.start)
    .sort((a, b) => a.start - b.start);

  const gaps: { start: number; end: number }[] = [];
  let cursor = rangeStart;
  for (const seg of sorted) {
    if (seg.start - cursor > 5) {
      gaps.push({ start: cursor, end: seg.start });
    }
    cursor = Math.max(cursor, seg.end);
  }
  if (rangeEnd - cursor > 5) {
    gaps.push({ start: cursor, end: rangeEnd });
  }
  return gaps;
}

function ensureEnclosingOuterBoundary(
  segments: CmSegment[],
  fallbackW: number,
  fallbackH: number
): CmSegment[] {
  const initialWalls = segmentsToWalls(segments);
  const detected = resolveRoomGeometry({ walls: initialWalls, rooms: [] });
  if (detected.length > 0 && initialWalls.length >= 4) {
    return segments;
  }

  const bounds = computeWallBounds(initialWalls, fallbackW, fallbackH);
  const augmented = [...segments];

  const addSideGaps = (axis: 'h' | 'v', coord: number, rangeStart: number, rangeEnd: number) => {
    const covered: { start: number; end: number }[] = [];
    for (const s of augmented) {
      if (s.axis !== axis) continue;
      const lineCoord = axis === 'h' ? s.y1 : s.x1;
      if (Math.abs(lineCoord - coord) > SNAP_TOLERANCE_CM) continue;
      if (axis === 'h') {
        s.y1 = coord;
        s.y2 = coord;
        covered.push({ start: Math.min(s.x1, s.x2), end: Math.max(s.x1, s.x2) });
      } else {
        s.x1 = coord;
        s.x2 = coord;
        covered.push({ start: Math.min(s.y1, s.y2), end: Math.max(s.y1, s.y2) });
      }
    }
    for (const gap of missingIntervals(covered, rangeStart, rangeEnd)) {
      if (gap.end - gap.start < MIN_WALL_LEN_CM) continue;
      augmented.push(
        axis === 'h'
          ? {
              x1: gap.start,
              y1: coord,
              x2: gap.end,
              y2: coord,
              thickness: DEFAULT_WALL_THICKNESS_CM,
              axis: 'h',
            }
          : {
              x1: coord,
              y1: gap.start,
              x2: coord,
              y2: gap.end,
              thickness: DEFAULT_WALL_THICKNESS_CM,
              axis: 'v',
            }
      );
    }
  };

  addSideGaps('h', bounds.minY, bounds.minX, bounds.maxX);
  addSideGaps('h', bounds.maxY, bounds.minX, bounds.maxX);
  addSideGaps('v', bounds.minX, bounds.minY, bounds.maxY);
  addSideGaps('v', bounds.maxX, bounds.minY, bounds.maxY);

  classifyAndAlignAxisSegments(augmented);
  snapOrthogonalEndpoints(augmented);
  return mergeOverlappingCmSegments(augmented);
}

function labelDetectedKoreanRooms(walls: Wall[]): Room[] {
  const faces = resolveRoomGeometry({ walls, rooms: [] });
  if (faces.length === 0) return [];

  let largestIdx = 0;
  for (let i = 1; i < faces.length; i++) {
    if (faces[i].room.area > faces[largestIdx].room.area) {
      largestIdx = i;
    }
  }

  const centroidOf = (poly: Point[]): Point => {
    const cx = poly.reduce((s, p) => s + p.x, 0) / Math.max(1, poly.length);
    const cy = poly.reduce((s, p) => s + p.y, 0) / Math.max(1, poly.length);
    return { x: cx, y: cy };
  };

  const otherIndices = faces
    .map((_, idx) => idx)
    .filter((idx) => idx !== largestIdx)
    .sort((a, b) => {
      const ca = centroidOf(faces[a].polygon);
      const cb = centroidOf(faces[b].polygon);
      if (Math.abs(ca.y - cb.y) > 40) return ca.y - cb.y;
      return ca.x - cb.x;
    });

  const nameByIndex = new Map<number, string>();
  nameByIndex.set(largestIdx, '거실');
  otherIndices.forEach((faceIdx, order) => {
    nameByIndex.set(faceIdx, `방 ${order + 1}`);
  });

  return faces.map((face, idx) => ({
    id: randomUUID(),
    name: nameByIndex.get(idx) ?? `방 ${idx + 1}`,
    walls: face.room.walls,
    floorTexture: 'light-oak',
    area: face.room.area,
  }));
}

function mapSidecarOpenings(
  rawWalls: PixelSegment[],
  finalWalls: Wall[],
  rawDoors: SidecarOpening[],
  rawWindows: SidecarOpening[],
  minPxX: number,
  minPxY: number,
  coordCmPerPx: number,
  widthCmPerPx = coordCmPerPx
): { doors: Door[]; windows: Window[] } {
  const doors: Door[] = [];
  const windows: Window[] = [];

  const findTargetWall = (
    opening: SidecarOpening
  ): { wall: Wall; position: number; wallLength: number } | null => {
    const src = rawWalls[opening.wallIndex];
    if (!src) return null;
    const rawPos = clamp(Number.isFinite(opening.position) ? opening.position : 0.5, 0.05, 0.95);
    const mx = ((src.x1 + (src.x2 - src.x1) * rawPos) - minPxX) * coordCmPerPx;
    const my = ((src.y1 + (src.y2 - src.y1) * rawPos) - minPxY) * coordCmPerPx;

    let bestWall: Wall | null = null;
    let bestT = 0.5;
    let bestLen = 0;
    let bestDist = 30;

    for (const w of finalWalls) {
      const dx = w.end.x - w.start.x;
      const dy = w.end.y - w.start.y;
      const len = Math.hypot(dx, dy);
      if (len < 40) continue;
      const t = clamp(((mx - w.start.x) * dx + (my - w.start.y) * dy) / (len * len), 0.05, 0.95);
      const px = w.start.x + t * dx;
      const py = w.start.y + t * dy;
      const dist = Math.hypot(mx - px, my - py);
      if (dist <= bestDist) {
        bestDist = dist;
        bestWall = w;
        bestT = t;
        bestLen = len;
      }
    }

    if (!bestWall) return null;
    return { wall: bestWall, position: Math.round(bestT * 1000) / 1000, wallLength: bestLen };
  };

  for (const d of rawDoors) {
    const target = findTargetWall(d);
    if (!target) continue;
    const rawW = isFinitePositive(d.widthPx) ? d.widthPx * widthCmPerPx : 90;
    const width = Math.round(clamp(rawW, 50, Math.min(220, target.wallLength * 0.85)));
    if (width <= 0) continue;
    doors.push({
      id: randomUUID(),
      wallId: target.wall.id,
      position: target.position,
      width,
      height: 210,
      type: 'single',
      swingDirection: 'left',
      flipSide: false,
    });
  }

  for (const winItem of rawWindows) {
    const target = findTargetWall(winItem);
    if (!target) continue;
    const rawW = isFinitePositive(winItem.widthPx) ? winItem.widthPx * widthCmPerPx : 140;
    const width = Math.round(clamp(rawW, 50, Math.min(280, target.wallLength * 0.85)));
    if (width <= 0) continue;
    windows.push({
      id: randomUUID(),
      wallId: target.wall.id,
      position: target.position,
      width,
      height: 140,
      sillHeight: 80,
      type: 'sliding',
    });
  }

  return { doors, windows };
}

function buildVectorizedProject(params: {
  imageWidth: number;
  imageHeight: number;
  rawWalls: PixelSegment[];
  rawDoors: SidecarOpening[];
  rawWindows: SidecarOpening[];
  engine: VectorizerEngine;
  name: string;
  targetWidthCm?: number;
  areaSqm?: number;
}): VectorizeFloorplanResult {
  const validRaw = params.rawWalls.filter(
    (w) =>
      Number.isFinite(w.x1) &&
      Number.isFinite(w.y1) &&
      Number.isFinite(w.x2) &&
      Number.isFinite(w.y2) &&
      Math.hypot(w.x2 - w.x1, w.y2 - w.y1) >= 2
  );

  let minPxX = 0;
  let minPxY = 0;
  let maxPxX = Math.max(1, params.imageWidth);
  let maxPxY = Math.max(1, params.imageHeight);

  if (validRaw.length > 0) {
    minPxX = Infinity;
    minPxY = Infinity;
    maxPxX = -Infinity;
    maxPxY = -Infinity;
    for (const w of validRaw) {
      minPxX = Math.min(minPxX, w.x1, w.x2);
      minPxY = Math.min(minPxY, w.y1, w.y2);
      maxPxX = Math.max(maxPxX, w.x1, w.x2);
      maxPxY = Math.max(maxPxY, w.y1, w.y2);
    }
    if (maxPxX - minPxX < 8) {
      minPxX = 0;
      maxPxX = Math.max(1, params.imageWidth);
    }
    if (maxPxY - minPxY < 8) {
      minPxY = 0;
      maxPxY = Math.max(1, params.imageHeight);
    }
  }

  const spanPxW = Math.max(1, maxPxX - minPxX);
  const spanPxH = Math.max(1, maxPxY - minPxY);
  const aspect = clamp(spanPxW / spanPxH, 0.25, 4);
  const desiredWidthCm = resolveDesiredWidthCm(aspect, params.targetWidthCm, params.areaSqm);
  const desiredHeightCm = desiredWidthCm / aspect;
  const cmPerPx = desiredWidthCm / spanPxW;

  const cmSegments: CmSegment[] = validRaw.map((w) => {
    const thickness = isFinitePositive(w.thicknessPx)
      ? clamp(Math.round(w.thicknessPx * cmPerPx), 10, 35)
      : DEFAULT_WALL_THICKNESS_CM;
    return {
      x1: (w.x1 - minPxX) * cmPerPx,
      y1: (w.y1 - minPxY) * cmPerPx,
      x2: (w.x2 - minPxX) * cmPerPx,
      y2: (w.y2 - minPxY) * cmPerPx,
      thickness,
      axis: 'angled',
    };
  });

  classifyAndAlignAxisSegments(cmSegments);
  clusterParallelLines(cmSegments, 'h');
  clusterParallelLines(cmSegments, 'v');
  snapOrthogonalEndpoints(cmSegments);

  let finalSegments = mergeOverlappingCmSegments(cmSegments);
  finalSegments = ensureEnclosingOuterBoundary(finalSegments, desiredWidthCm, desiredHeightCm);

  // Re-normalize snapped centerline bounds to origin (0, 0) and exact target scale
  let sMinX = Infinity;
  let sMinY = Infinity;
  let sMaxX = -Infinity;
  let sMaxY = -Infinity;
  for (const seg of finalSegments) {
    sMinX = Math.min(sMinX, seg.x1, seg.x2);
    sMinY = Math.min(sMinY, seg.y1, seg.y2);
    sMaxX = Math.max(sMaxX, seg.x1, seg.x2);
    sMaxY = Math.max(sMaxY, seg.y1, seg.y2);
  }
  const snappedW = Math.max(1, sMaxX - sMinX);
  const snappedH = Math.max(1, sMaxY - sMinY);
  const snappedAspect = clamp(snappedW / snappedH, 0.25, 4);
  const targetFinalW = resolveDesiredWidthCm(snappedAspect, params.targetWidthCm, params.areaSqm);
  const postScale = targetFinalW / snappedW;

  finalSegments = finalSegments.map((seg) => ({
    ...seg,
    x1: roundCoord((seg.x1 - sMinX) * postScale),
    y1: roundCoord((seg.y1 - sMinY) * postScale),
    x2: roundCoord((seg.x2 - sMinX) * postScale),
    y2: roundCoord((seg.y2 - sMinY) * postScale),
  }));

  const walls = segmentsToWalls(finalSegments);
  const rooms = labelDetectedKoreanRooms(walls);
  const effectiveCmPerPx = cmPerPx * postScale;
  const transformedRawWalls: PixelSegment[] = params.rawWalls.map((rw) => ({
    ...rw,
    x1: ((rw.x1 - minPxX) * cmPerPx - sMinX) * postScale,
    y1: ((rw.y1 - minPxY) * cmPerPx - sMinY) * postScale,
    x2: ((rw.x2 - minPxX) * cmPerPx - sMinX) * postScale,
    y2: ((rw.y2 - minPxY) * cmPerPx - sMinY) * postScale,
  }));
  const { doors, windows } = mapSidecarOpenings(
    transformedRawWalls,
    walls,
    params.rawDoors,
    params.rawWindows,
    0,
    0,
    1,
    effectiveCmPerPx
  );

  const floorId = randomUUID();
  const floor: Floor = {
    id: floorId,
    name: '1층',
    level: 0,
    walls,
    rooms,
    doors,
    windows,
    furniture: [],
    stairs: [],
    columns: [],
    guides: [],
    measurements: [],
    annotations: [],
    textAnnotations: [],
    groups: [],
  };

  const now = new Date();
  const candidate: Project = {
    id: randomUUID(),
    name: params.name,
    floors: [floor],
    activeFloorId: floorId,
    createdAt: now,
    updatedAt: now,
  };

  const project = readProject(candidate);
  const verifiedFloor = project.floors[0];
  const bounds = computeWallBounds(verifiedFloor.walls, desiredWidthCm, desiredHeightCm);

  return {
    project,
    engine: params.engine,
    stats: {
      wallCount: verifiedFloor.walls.length,
      doorCount: verifiedFloor.doors.length,
      windowCount: verifiedFloor.windows.length,
      roomCount: verifiedFloor.rooms.length,
      widthCm: Math.max(1, Math.round(bounds.maxX - bounds.minX)),
      heightCm: Math.max(1, Math.round(bounds.maxY - bounds.minY)),
    },
  };
}

function parseSidecarResponse(raw: unknown): SidecarResponse | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!isFinitePositive(obj.imageWidth) || !isFinitePositive(obj.imageHeight)) return null;
  if (!Array.isArray(obj.walls)) return null;

  const walls: PixelSegment[] = [];
  for (const item of obj.walls) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const w = item as Record<string, unknown>;
    if (
      typeof w.x1 !== 'number' ||
      typeof w.y1 !== 'number' ||
      typeof w.x2 !== 'number' ||
      typeof w.y2 !== 'number' ||
      !Number.isFinite(w.x1) ||
      !Number.isFinite(w.y1) ||
      !Number.isFinite(w.x2) ||
      !Number.isFinite(w.y2)
    ) {
      continue;
    }
    if (Math.hypot(w.x2 - w.x1, w.y2 - w.y1) < 2) continue;
    walls.push({
      x1: w.x1,
      y1: w.y1,
      x2: w.x2,
      y2: w.y2,
      thicknessPx: isFinitePositive(w.thicknessPx) ? w.thicknessPx : undefined,
    });
  }

  if (walls.length < 3) return null;

  const parseOpenings = (list: unknown): SidecarOpening[] => {
    if (!Array.isArray(list)) return [];
    const parsed: SidecarOpening[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const o = item as Record<string, unknown>;
      if (
        typeof o.wallIndex !== 'number' ||
        !Number.isInteger(o.wallIndex) ||
        o.wallIndex < 0 ||
        o.wallIndex >= walls.length
      ) {
        continue;
      }
      const pos = typeof o.position === 'number' && Number.isFinite(o.position) ? o.position : 0.5;
      parsed.push({
        wallIndex: o.wallIndex,
        position: pos,
        widthPx: isFinitePositive(o.widthPx) ? o.widthPx : undefined,
      });
    }
    return parsed;
  };

  return {
    engine: obj.engine === 'sidecar-ai' ? 'sidecar-ai' : 'sidecar-cv',
    imageWidth: obj.imageWidth,
    imageHeight: obj.imageHeight,
    walls,
    doors: parseOpenings(obj.doors),
    windows: parseOpenings(obj.windows),
  };
}

async function trySidecarVectorize(
  sidecarUrl: string,
  buffer: Uint8Array,
  mime: AllowedUploadMime,
  fetchImpl: typeof fetch
): Promise<SidecarResponse | null> {
  if (!/^https?:\/\//i.test(sidecarUrl)) return null;

  const form = new FormData();
  const payload = new Uint8Array(buffer.byteLength);
  payload.set(buffer);
  form.append('file', new Blob([payload], { type: mime }), `floorplan${extensionForMime(mime)}`);

  try {
    const res = await fetchImpl(sidecarUrl, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(SIDECAR_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    return parseSidecarResponse(json);
  } catch {
    return null;
  }
}

/**
 * Convert an uploaded floorplan image (PNG/JPEG/WebP) into a validated openPlan3D Project.
 * Delegates to the optional OpenBIM/OpenCV Python sidecar (`vectorizerUrl`) when available,
 * and falls back cleanly to the zero-native-dependency pure-JS orthogonal wall extractor.
 */
export async function vectorizeFloorplanImage(
  input: VectorizeFloorplanInput
): Promise<VectorizeFloorplanResult> {
  if (!(input.buffer instanceof Uint8Array) || input.buffer.byteLength === 0) {
    throw new VectorizerError(400, '이미지 파일 데이터가 올바르지 않습니다.');
  }
  if (input.buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new VectorizerError(413, '파일 용량은 15MB를 초과할 수 없습니다.');
  }

  const mime = sniffImageMime(input.buffer);
  if (!mime) {
    throw new VectorizerError(400, '지원하지 않는 이미지 형식입니다. (PNG, JPEG, WebP만 허용)');
  }

  const projectName = input.name?.trim().slice(0, 120) || 'AI 변환 도면';
  const sidecarUrl = (input.vectorizerUrl ?? process.env.VECTORIZER_URL ?? '').trim();

  if (sidecarUrl) {
    const sidecarResult = await trySidecarVectorize(
      sidecarUrl,
      input.buffer,
      mime,
      input.fetchImpl ?? globalThis.fetch
    );
    if (sidecarResult) {
      return buildVectorizedProject({
        imageWidth: sidecarResult.imageWidth,
        imageHeight: sidecarResult.imageHeight,
        rawWalls: sidecarResult.walls,
        rawDoors: sidecarResult.doors,
        rawWindows: sidecarResult.windows,
        engine: sidecarResult.engine,
        name: projectName,
        targetWidthCm: input.targetWidthCm,
        areaSqm: input.areaSqm,
      });
    }
  }

  if (mime === 'image/webp') {
    const fallbackWidth = Math.round(
      resolveDesiredWidthCm(DEFAULT_ASPECT, input.targetWidthCm, input.areaSqm)
    );
    const fallbackHeight = Math.round(fallbackWidth / DEFAULT_ASPECT);
    return buildVectorizedProject({
      imageWidth: fallbackWidth,
      imageHeight: fallbackHeight,
      rawWalls: [],
      rawDoors: [],
      rawWindows: [],
      engine: 'builtin-cv',
      name: projectName,
      targetWidthCm: fallbackWidth,
      areaSqm: input.areaSqm,
    });
  }

  const decoded = decodeImageToRgba(input.buffer, mime);
  const rawWalls = extractOrthogonalWallSegments(decoded.data, decoded.width, decoded.height);

  return buildVectorizedProject({
    imageWidth: decoded.width,
    imageHeight: decoded.height,
    rawWalls,
    rawDoors: [],
    rawWindows: [],
    engine: 'builtin-cv',
    name: projectName,
    targetWidthCm: input.targetWidthCm,
    areaSqm: input.areaSqm,
  });
}
