import { describe, it, expect } from 'vitest';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import type { AuthUser } from '$lib/layoutstudio/server/auth';
import { MAX_UPLOAD_BYTES } from '$lib/layoutstudio/server/uploads';
import { readProject } from '$lib/utils/projectValidation';
import {
  VectorizerError,
  vectorizeFloorplanImage,
} from '$lib/layoutstudio/server/vectorizer';
import { POST as vectorizePost } from '../../src/routes/api/layoutstudio/vectorize/+server';

function routeEvent<T>(event: {
  request?: Request;
  url?: URL;
  params?: Record<string, string>;
  user?: AuthUser | null;
}): T {
  return {
    request: event.request ?? new Request('http://127.0.0.1:3000/api/layoutstudio/vectorize'),
    url: event.url ?? new URL(event.request?.url ?? 'http://127.0.0.1:3000/api/layoutstudio/vectorize'),
    params: event.params ?? {},
    locals: { user: event.user ?? null },
  } as unknown as T;
}

function createCanvas(width: number, height: number): PNG {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 255;
    png.data[i + 1] = 255;
    png.data[i + 2] = 255;
    png.data[i + 3] = 255;
  }
  return png;
}

function fillRect(
  data: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgb: [number, number, number]
): void {
  const minX = Math.max(0, Math.floor(x0));
  const maxX = Math.min(width - 1, Math.floor(x1));
  const minY = Math.max(0, Math.floor(y0));
  const maxY = Math.min(height - 1, Math.floor(y1));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const idx = (y * width + x) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = 255;
    }
  }
}

function synthesizeFloorplanPng(opts: { width?: number; height?: number } = {}): Uint8Array {
  const width = opts.width ?? 300;
  const height = opts.height ?? 220;
  const png = createCanvas(width, height);
  const dark: [number, number, number] = [25, 25, 25];

  // Outer perimeter (6px thick dark walls)
  fillRect(png.data, width, height, 24, 24, 276, 29, dark); // top
  fillRect(png.data, width, height, 24, 190, 276, 195, dark); // bottom
  fillRect(png.data, width, height, 24, 24, 29, 195, dark); // left
  fillRect(png.data, width, height, 271, 24, 276, 195, dark); // right

  // Interior vertical dividing wall
  fillRect(png.data, width, height, 170, 24, 175, 195, dark);

  // Colored red & green annotation noise lines (must be ignored by HSV/saturation filtering)
  fillRect(png.data, width, height, 45, 75, 155, 80, [225, 30, 30]);
  fillRect(png.data, width, height, 190, 60, 255, 65, [20, 175, 45]);
  fillRect(png.data, width, height, 95, 40, 100, 175, [30, 90, 220]);

  // Thin 1px black dimension line inside the living room (must be rejected by thickness filter)
  fillRect(png.data, width, height, 45, 130, 150, 130, [20, 20, 20]);

  return new Uint8Array(PNG.sync.write(png));
}

describe('AI/CV Floorplan Vectorizer', () => {
  it('extracts orthogonal walls & Korean rooms from a synthesized PNG while ignoring colored and 1px noise', async () => {
    const buffer = synthesizeFloorplanPng();
    const result = await vectorizeFloorplanImage({
      buffer,
      name: '테스트 84㎡',
      areaSqm: 84,
      vectorizerUrl: '',
    });

    expect(result.engine).toBe('builtin-cv');
    expect(result.stats.wallCount).toBe(5);
    expect(result.stats.roomCount).toBe(2);

    const validated = readProject(result.project);
    const floor = validated.floors[0];
    expect(floor.name).toBe('1층');
    expect(floor.walls).toHaveLength(5);
    expect(floor.rooms.map((r) => r.name)).toContain('거실');
    expect(floor.rooms.map((r) => r.name)).toContain('방 1');

    // Area estimate scales width via Math.sqrt(areaSqm * 10000 * aspect)
    const totalArea = floor.rooms.reduce((sum, r) => sum + r.area, 0);
    expect(totalArea).toBeGreaterThan(78);
    expect(totalArea).toBeLessThan(90);
  });

  it('decodes JPEG floorplans via pure-JS jpeg-js and downscales images > 320px cleanly', async () => {
    const png = createCanvas(640, 440);
    const dark: [number, number, number] = [20, 20, 20];
    fillRect(png.data, 640, 440, 60, 50, 580, 62, dark);
    fillRect(png.data, 640, 440, 60, 378, 580, 390, dark);
    fillRect(png.data, 640, 440, 60, 50, 72, 390, dark);
    fillRect(png.data, 640, 440, 568, 50, 580, 390, dark);
    fillRect(png.data, 640, 440, 340, 50, 352, 390, dark);
    // Colored noise
    fillRect(png.data, 640, 440, 110, 210, 300, 218, [220, 25, 25]);

    const encoded = jpeg.encode({ data: png.data, width: 640, height: 440 }, 92);
    const result = await vectorizeFloorplanImage({
      buffer: new Uint8Array(encoded.data),
      targetWidthCm: 1000,
      vectorizerUrl: '',
    });

    expect(result.engine).toBe('builtin-cv');
    expect(result.stats.wallCount).toBeGreaterThanOrEqual(4);
    expect(result.stats.roomCount).toBeGreaterThanOrEqual(1);
    expect(result.stats.widthCm).toBe(1000);
    expect(() => readProject(result.project)).not.toThrow();
  });

  it('completes enclosing outer boundary on partial-line PNGs and handles WebP fallback safely', async () => {
    const partialPng = createCanvas(260, 200);
    fillRect(partialPng.data, 260, 200, 20, 20, 230, 25, [20, 20, 20]); // top only
    fillRect(partialPng.data, 260, 200, 20, 20, 25, 175, [20, 20, 20]); // left only
    const partialBuf = new Uint8Array(PNG.sync.write(partialPng));

    const partialResult = await vectorizeFloorplanImage({
      buffer: partialBuf,
      targetWidthCm: 900,
      vectorizerUrl: '',
    });
    expect(partialResult.engine).toBe('builtin-cv');
    expect(partialResult.stats.wallCount).toBeGreaterThanOrEqual(4);
    expect(partialResult.stats.roomCount).toBeGreaterThanOrEqual(1);
    expect(() => readProject(partialResult.project)).not.toThrow();

    const webpHeader = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x12, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
    ]);
    const webpResult = await vectorizeFloorplanImage({
      buffer: webpHeader,
      areaSqm: 59,
      vectorizerUrl: '',
    });
    expect(webpResult.engine).toBe('builtin-cv');
    expect(webpResult.stats.wallCount).toBe(4);
    expect(webpResult.stats.roomCount).toBe(1);
    expect(() => readProject(webpResult.project)).not.toThrow();
  });

  it('delegates to VECTORIZER_URL sidecar when available and maps walls, doors, windows & rooms', async () => {
    const pngBuffer = synthesizeFloorplanPng();
    let capturedUrl = '';
    let capturedMethod = '';

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = typeof input === 'string' ? input : input.toString();
      capturedMethod = init?.method ?? 'GET';
      expect(init?.signal).toBeDefined();
      return new Response(
        JSON.stringify({
          engine: 'sidecar-ai',
          imageWidth: 800,
          imageHeight: 600,
          walls: [
            { x1: 50, y1: 50, x2: 750, y2: 50, thicknessPx: 14 },
            { x1: 750, y1: 50, x2: 750, y2: 550, thicknessPx: 14 },
            { x1: 750, y1: 550, x2: 50, y2: 550, thicknessPx: 14 },
            { x1: 50, y1: 550, x2: 50, y2: 50, thicknessPx: 14 },
            // Deliberately slightly short by 4px (<18cm) to verify T-junction snapping
            { x1: 420, y1: 54, x2: 420, y2: 546, thicknessPx: 12 },
          ],
          doors: [
            { wallIndex: 2, position: 0.25, widthPx: 65 },
            { wallIndex: 4, position: 0.5, widthPx: 60 },
          ],
          windows: [{ wallIndex: 0, position: 0.4, widthPx: 140 }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await vectorizeFloorplanImage({
      buffer: pngBuffer,
      name: '래미안 84㎡',
      targetWidthCm: 1120,
      vectorizerUrl: 'http://127.0.0.1:3001/vectorize',
      fetchImpl: mockFetch,
    });

    expect(capturedUrl).toBe('http://127.0.0.1:3001/vectorize');
    expect(capturedMethod).toBe('POST');
    expect(result.engine).toBe('sidecar-ai');
    expect(result.stats.wallCount).toBe(5);
    expect(result.stats.doorCount).toBe(2);
    expect(result.stats.windowCount).toBe(1);
    expect(result.stats.roomCount).toBe(2);
    expect(result.stats.widthCm).toBe(1120);

    const validated = readProject(result.project);
    expect(validated.name).toBe('래미안 84㎡');
    expect(validated.floors[0].rooms.map((r) => r.name)).toContain('거실');
    expect(validated.floors[0].rooms.map((r) => r.name)).toContain('방 1');
  });

  it('automatically falls back to builtin-cv when sidecar returns 500 or throws a network error', async () => {
    const pngBuffer = synthesizeFloorplanPng();

    const failing500Fetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: 'internal error' }), { status: 500 });

    const res500 = await vectorizeFloorplanImage({
      buffer: pngBuffer,
      vectorizerUrl: 'http://127.0.0.1:3001/vectorize',
      fetchImpl: failing500Fetch,
    });
    expect(res500.engine).toBe('builtin-cv');
    expect(res500.stats.wallCount).toBe(5);
    expect(res500.stats.roomCount).toBe(2);

    const networkErrorFetch: typeof fetch = async () => {
      throw new TypeError('fetch failed: ECONNREFUSED');
    };

    const resErr = await vectorizeFloorplanImage({
      buffer: pngBuffer,
      vectorizerUrl: 'http://127.0.0.1:3001/vectorize',
      fetchImpl: networkErrorFetch,
    });
    expect(resErr.engine).toBe('builtin-cv');
    expect(resErr.stats.wallCount).toBe(5);
    expect(resErr.stats.roomCount).toBe(2);
  });

  it('enforces auth (401), rejects spoofed SVG (400) & oversized >15MB (413), and serves valid PNG on POST /api/layoutstudio/vectorize', async () => {
    const pngBuffer = synthesizeFloorplanPng();
    const user: AuthUser = {
      id: 'u-vec-1',
      username: 'designer@example.com',
      nickname: 'designer',
      email: 'designer@example.com',
      createdAt: '2026-12-11T00:00:00.000Z',
    };

    // 1. Unauthenticated -> 401
    const unauthForm = new FormData();
    unauthForm.append('file', new Blob([pngBuffer as Uint8Array<ArrayBuffer>], { type: 'image/png' }), 'plan.png');
    const unauthRes = await vectorizePost(
      routeEvent({
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/vectorize', {
          method: 'POST',
          body: unauthForm,
        }),
        user: null,
      })
    );
    expect(unauthRes.status).toBe(401);

    // 2. Spoofed SVG disguised as image/png -> 400
    const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const svgForm = new FormData();
    svgForm.append('file', new Blob([svgBytes], { type: 'image/png' }), 'evil.png');
    const svgRes = await vectorizePost(
      routeEvent({
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/vectorize', {
          method: 'POST',
          body: svgForm,
        }),
        user,
      })
    );
    expect(svgRes.status).toBe(400);

    // 3. Oversized > 15MB -> 413
    const huge = new Uint8Array(MAX_UPLOAD_BYTES + 64);
    huge.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const hugeForm = new FormData();
    hugeForm.append('file', new Blob([huge], { type: 'image/png' }), 'huge.png');
    const hugeRes = await vectorizePost(
      routeEvent({
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/vectorize', {
          method: 'POST',
          body: hugeForm,
        }),
        user,
      })
    );
    expect(hugeRes.status).toBe(413);

    // 4. Direct function rejects non-image too
    await expect(
      vectorizeFloorplanImage({ buffer: svgBytes })
    ).rejects.toBeInstanceOf(VectorizerError);

    // 5. Valid PNG upload -> 200 with validated project & stats
    const okForm = new FormData();
    okForm.append('file', new Blob([pngBuffer as Uint8Array<ArrayBuffer>], { type: 'image/png' }), 'my-apt.png');
    okForm.append('areaLabel', '84㎡');
    okForm.append('name', '반포 자이 84A');

    const okRes = await vectorizePost(
      routeEvent({
        request: new Request('http://127.0.0.1:3000/api/layoutstudio/vectorize', {
          method: 'POST',
          body: okForm,
        }),
        user,
      })
    );
    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as {
      project: unknown;
      engine: string;
      stats: { wallCount: number; roomCount: number; widthCm: number; heightCm: number };
    };
    expect(json.engine).toBe('builtin-cv');
    expect(json.stats.wallCount).toBe(5);
    expect(json.stats.roomCount).toBe(2);
    expect(() => readProject(json.project)).not.toThrow();
  });
});
