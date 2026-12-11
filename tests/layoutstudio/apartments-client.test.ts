import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PNG } from 'pngjs';
import type { Project } from '$lib/models/types';
import { localStore, setServerStoreAuthenticated } from '$lib/services/datastore';
import {
  createApartmentClient,
  fetchApartmentFloorplansClient,
  registerApartmentFloorplanClient,
  searchApartmentsClient,
  vectorizeAndCreateProject,
} from '$lib/layoutstudio/client/apartments';

function makeMinimalPngBytes(): Uint8Array {
  const png = new PNG({ width: 16, height: 16 });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 255;
    png.data[i + 1] = 255;
    png.data[i + 2] = 255;
    png.data[i + 3] = 255;
  }
  return new Uint8Array(PNG.sync.write(png));
}

function makeVectorProject(id = 'proj-vec-1'): Project {
  const now = new Date('2026-12-12T00:00:00.000Z');
  return {
    id,
    name: '래미안 원베일리 84㎡',
    floors: [
      {
        id: 'floor-1',
        name: '1층',
        level: 0,
        walls: [
          { id: 'w1', start: { x: 0, y: 0 }, end: { x: 1000, y: 0 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w2', start: { x: 1000, y: 0 }, end: { x: 1000, y: 800 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w3', start: { x: 1000, y: 800 }, end: { x: 0, y: 800 }, thickness: 15, height: 240, color: '#444444' },
          { id: 'w4', start: { x: 0, y: 800 }, end: { x: 0, y: 0 }, thickness: 15, height: 240, color: '#444444' },
        ],
        rooms: [
          { id: 'r1', name: '거실', walls: ['w1', 'w2', 'w3', 'w4'], floorTexture: 'light-oak', area: 80 },
        ],
        doors: [],
        windows: [],
        furniture: [],
        stairs: [],
        columns: [],
        guides: [],
        measurements: [],
        annotations: [],
        textAnnotations: [],
        groups: [],
      },
    ],
    activeFloorId: 'floor-1',
    createdAt: now,
    updatedAt: now,
  };
}

describe('Client apartment & AI vectorize helpers', () => {
  beforeEach(() => {
    setServerStoreAuthenticated(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('calls apartment search, create, floorplans fetch, and strips images when registering floorplan', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    const fetchMock: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : undefined;
      calls.push({ url, method, body });

      if (url.startsWith('/api/layoutstudio/apartments?')) {
        return new Response(
          JSON.stringify({
            apartments: [{ id: 'apt-1', complexName: '래미안 원베일리', sido: '서울특별시', sigungu: '서초구', dong: '반포동', roadAddress: '', households: 2990, builtYear: 2023, areaTypes: ['84㎡'], source: 'seed', floorplanCount: 0, createdAt: '' }],
          }),
          { status: 200 }
        );
      }
      if (url === '/api/layoutstudio/apartments' && method === 'POST') {
        return new Response(
          JSON.stringify({
            apartment: { id: 'apt_user_1', complexName: '신규 단지', sido: '강원', sigungu: '원주시', dong: '', roadAddress: '', households: null, builtYear: null, areaTypes: ['84㎡'], source: 'user', floorplanCount: 0, createdAt: '' },
          }),
          { status: 201 }
        );
      }
      if (url === '/api/layoutstudio/apartments/apt-1/floorplans' && method === 'GET') {
        return new Response(
          JSON.stringify({
            apartment: { id: 'apt-1', complexName: '래미안 원베일리', sido: '서울특별시', sigungu: '서초구', dong: '반포동', roadAddress: '', households: 2990, builtYear: 2023, areaTypes: ['84㎡'], source: 'seed', floorplanCount: 0, createdAt: '' },
            floorplans: [],
            recommendedAreas: [],
          }),
          { status: 200 }
        );
      }
      if (url === '/api/layoutstudio/apartments/apt-1/floorplans' && method === 'POST') {
        return new Response(
          JSON.stringify({
            floorplan: { id: 'fp-1', apartmentId: 'apt-1', ownerId: 'u1', ownerName: 'alice', areaLabel: '84㎡ 테스트', areaSqm: 84, bayLabel: '', updatedAt: '', project: makeVectorProject() },
          }),
          { status: 201 }
        );
      }
      return new Response(JSON.stringify({ error: 'unexpected' }), { status: 500 });
    };
    vi.stubGlobal('fetch', fetchMock);

    const hits = await searchApartmentsClient('래미안 원베일리', 5);
    expect(hits).toHaveLength(1);
    expect(calls[0].url).toContain('q=%EB%9E%98%EB%AF%B8%EC%95%88+%EC%9B%90%EB%B2%A0%EC%9D%BC%EB%A6%AC');
    expect(calls[0].url).toContain('limit=5');

    const created = await createApartmentClient({ complexName: '신규 단지', sido: '강원', sigungu: '원주시' });
    expect(created.id).toBe('apt_user_1');

    const detail = await fetchApartmentFloorplansClient('apt-1');
    expect(detail.apartment.complexName).toBe('래미안 원베일리');

    const projWithBg = makeVectorProject();
    projWithBg.floors[0].backgroundImage = {
      dataUrl: '/api/layoutstudio/uploads/00000000-0000-4000-8000-000000000001',
      position: { x: 500, y: 400 },
      scale: 1,
      opacity: 0.35,
      rotation: 0,
      locked: true,
    };

    const registered = await registerApartmentFloorplanClient('apt-1', {
      areaLabel: '84㎡ 테스트',
      areaSqm: 84,
      project: projWithBg,
    });
    expect(registered.id).toBe('fp-1');
    const postBody = JSON.parse(calls[3].body!) as { project: Project };
    expect(postBody.project.floors[0].backgroundImage).toBeUndefined();
    expect(projWithBg.floors[0].backgroundImage).toBeDefined();
  });

  it('vectorizes image, saves project, attaches aligned backgroundImage, and survives upload failure', async () => {
    const savedSnapshots: Project[] = [];
    vi.spyOn(localStore, 'save').mockImplementation(async (project: Project) => {
      savedSnapshots.push(structuredClone(project));
    });

    const pngBytes = makeMinimalPngBytes();
    const file = new File([pngBytes as Uint8Array<ArrayBuffer>], 'plan.png', { type: 'image/png' });

    let uploadShouldFail = false;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/layoutstudio/vectorize') {
        return new Response(
          JSON.stringify({
            project: makeVectorProject('vec-proj-100'),
            engine: 'builtin-cv',
            stats: { wallCount: 4, doorCount: 0, windowCount: 0, roomCount: 1, widthCm: 1000, heightCm: 800 },
          }),
          { status: 200 }
        );
      }
      if (url === '/api/layoutstudio/uploads') {
        if (uploadShouldFail) {
          return new Response(JSON.stringify({ error: 'upload failed' }), { status: 500 });
        }
        return new Response(
          JSON.stringify({
            id: '11111111-1111-4111-8111-111111111111',
            url: '/api/layoutstudio/uploads/11111111-1111-4111-8111-111111111111',
            mime: 'image/png',
            sizeBytes: pngBytes.byteLength,
          }),
          { status: 201 }
        );
      }
      return new Response('{}', { status: 404 });
    });

    const res = await vectorizeAndCreateProject({ file, name: '테스트 84㎡', areaSqm: 84 });
    expect(res.projectId).toBe('vec-proj-100');
    expect(res.engine).toBe('builtin-cv');
    expect(savedSnapshots).toHaveLength(2);
    expect(savedSnapshots[0].floors[0].backgroundImage).toBeUndefined();
    expect(savedSnapshots[1].floors[0].backgroundImage).toEqual({
      dataUrl: '/api/layoutstudio/uploads/11111111-1111-4111-8111-111111111111',
      position: { x: 500, y: 400 },
      scale: 1,
      opacity: 0.35,
      rotation: 0,
      locked: true,
    });

    // If background upload fails, the initial vectorized project remains saved and returned cleanly
    savedSnapshots.length = 0;
    uploadShouldFail = true;
    const fallbackRes = await vectorizeAndCreateProject({ file, name: '실패 복구 테스트' });
    expect(fallbackRes.projectId).toBe('vec-proj-100');
    expect(savedSnapshots).toHaveLength(1);
    expect(savedSnapshots[0].floors[0].walls).toHaveLength(4);
  });
});
