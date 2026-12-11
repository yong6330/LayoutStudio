import { describe, it, expect } from 'vitest';
import {
  isLegacyLayoutstudioJson,
  convertLegacyLayoutstudioJson,
} from '$lib/layoutstudio/client/legacyImport';
import { readProject } from '$lib/utils/projectValidation';
import { createDefaultProject } from '$lib/stores/project';

describe('Layoutstudio v0.1.0-alpha JSON importer', () => {
  it('detects legacy Layoutstudio JSON vs native openPlan3D and invalid objects', () => {
    expect(
      isLegacyLayoutstudioJson({
        service: 'Layoutstudio',
        workspace: { widthMm: 6000, heightMm: 4400 },
        placements: [],
      })
    ).toBe(true);
    expect(isLegacyLayoutstudioJson(createDefaultProject('Native'))).toBe(false);
    expect(isLegacyLayoutstudioJson(null)).toBe(false);
    expect(isLegacyLayoutstudioJson([])).toBe(false);
    expect(isLegacyLayoutstudioJson({})).toBe(false);
  });

  it('converts valid v0.1.0-alpha JSON (mm -> cm, 4 perimeter walls, backgroundImage, mapped FurnitureItem[])', () => {
    const legacy = {
      schemaVersion: 1,
      appVersion: 'v0.1.0-alpha',
      service: 'Layoutstudio',
      engine: 'SPACE',
      project: {
        id: 'legacy-proj-1',
        name: '우리집 거실 배치',
        createdAt: '2026-04-01T10:00:00.000Z',
        updatedAt: '2026-04-02T12:00:00.000Z',
      },
      workspace: {
        id: 'ws-1',
        name: '거실 워크스페이스',
        widthMm: 6000,
        heightMm: 4400,
        referenceImage: {
          dataUrl: 'data:image/png;base64,AAAA',
          width: 1200,
          height: 880,
          opacity: 0.55,
        },
      },
      furnitureCatalog: [
        {
          id: 'cat-desk',
          name: '작업 책상',
          category: 'desk',
          widthMm: 1200,
          depthMm: 600,
          heightMm: 720,
          color: '#2563eb',
        },
      ],
      placements: [
        {
          id: 'pl-1',
          furnitureId: 'cat-desk',
          name: '작업 책상',
          category: 'desk',
          widthMm: 1200,
          depthMm: 600,
          heightMm: 720,
          xMm: 1000,
          yMm: 500,
          rotationDeg: 90,
          color: '#2563eb',
          memo: '창가 배치',
        },
        {
          id: 'pl-2',
          name: '퀸 침대',
          category: 'bed',
          widthMm: 1500,
          depthMm: 2000,
          heightMm: 0,
          xMm: 3000,
          yMm: 1400,
          rotationDeg: 180,
          color: '#be123c',
        },
      ],
    };

    const project = convertLegacyLayoutstudioJson(legacy);
    expect(readProject(project)).toBeTruthy();
    expect(project.name).toBe('우리집 거실 배치');
    expect(project.floors).toHaveLength(1);

    const floor = project.floors[0];
    expect(floor.walls).toHaveLength(4);
    const xs = floor.walls.flatMap((w) => [w.start.x, w.end.x]);
    const ys = floor.walls.flatMap((w) => [w.start.y, w.end.y]);
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(600);
    expect(Math.min(...ys)).toBe(0);
    expect(Math.max(...ys)).toBe(440);

    expect(floor.backgroundImage).toBeDefined();
    expect(floor.backgroundImage!.dataUrl).toBe('data:image/png;base64,AAAA');

    expect(floor.furniture).toHaveLength(2);
    expect(floor.furniture[0]).toMatchObject({
      catalogId: 'desk',
      width: 120,
      depth: 60,
      height: 72,
      rotation: 90,
      position: { x: 160, y: 80 },
      color: '#2563eb',
    });
    expect(floor.furniture[1]).toMatchObject({
      catalogId: 'bed_queen',
      width: 150,
      depth: 200,
      rotation: 180,
      position: { x: 375, y: 240 },
    });
    expect(floor.furniture[1].height).toBeUndefined();
    expect(JSON.stringify(project)).not.toContain('NaN');
  });

  it('throws a Korean Error with no NaN output on malformed/missing workspace or widthMm <= 0', () => {
    for (const invalid of [
      null,
      {},
      { service: 'Layoutstudio' },
      { service: 'Layoutstudio', workspace: null },
      { service: 'Layoutstudio', workspace: { widthMm: 0, heightMm: 4400 } },
      { service: 'Layoutstudio', workspace: { widthMm: -6000, heightMm: 4400 } },
      { service: 'Layoutstudio', workspace: { widthMm: 6000, heightMm: 0 } },
      { service: 'Layoutstudio', workspace: { widthMm: Number.NaN, heightMm: 4400 } },
      {
        service: 'Layoutstudio',
        workspace: { widthMm: 6000, heightMm: 4400 },
        placements: [{ category: 'desk', widthMm: -10, depthMm: 600 }],
      },
    ]) {
      expect(() => convertLegacyLayoutstudioJson(invalid)).toThrow(/[가-힣]/);
    }
  });
});
