import { describe, expect, it } from 'vitest';
import { koreanApartmentTemplates } from '$lib/layoutstudio/koreanTemplates';
import { koreanFurniturePresets } from '$lib/layoutstudio/koreanFurniturePresets';
import { houseTemplates } from '$lib/utils/houseTemplates';
import { furnitureCatalog } from '$lib/utils/furnitureCatalog';
import { readProject } from '$lib/utils/projectValidation';
import { resolveRoomGeometry } from '$lib/utils/roomDetection';
import { openingDistances } from '$lib/utils/openingClearDistance';
import { wallLength } from '$lib/utils/wallEditing';

const EXPECTED_TEMPLATE_IDS = [
  'kr_studio_23',
  'kr_officetel_40',
  'kr_apt_59_3bay',
  'kr_apt_59_tower',
  'kr_apt_74_4bay',
  'kr_apt_84_4bay',
  'kr_apt_84_tower',
  'kr_apt_102_4bay',
] as const;

describe('Korean apartment templates', () => {
  it('defines all 8 standard Korean floorplan templates and prepends them to houseTemplates', () => {
    expect(koreanApartmentTemplates).toHaveLength(8);
    expect(koreanApartmentTemplates.map((t) => t.id)).toEqual([...EXPECTED_TEMPLATE_IDS]);

    for (const template of koreanApartmentTemplates) {
      expect(template.areaSqm).toBeGreaterThan(0);
      expect(template.pyeong).toBeGreaterThan(0);
      expect(template.bayLabel.trim().length).toBeGreaterThan(0);
      expect(template.summaryKo.trim().length).toBeGreaterThan(0);
      expect(typeof template.create).toBe('function');
    }

    expect(houseTemplates.slice(0, 8).map((t) => t.name)).toEqual(
      koreanApartmentTemplates.map((t) => t.name)
    );
    expect(houseTemplates.find((t) => t.name === '84㎡ 4Bay 판상형')).toBeDefined();
  });

  it.each(EXPECTED_TEMPLATE_IDS)('%s produces a valid Project with Korean rooms and valid openings', (id) => {
    const template = koreanApartmentTemplates.find((t) => t.id === id);
    expect(template).toBeDefined();

    const project = template!.create();
    expect(readProject(project)).toEqual(project);
    expect(project.floors).toHaveLength(1);

    const floor = project.floors[0];
    expect(floor.walls.length).toBeGreaterThan(0);
    expect(floor.rooms.length).toBeGreaterThan(0);
    expect(floor.doors.length).toBeGreaterThan(0);
    expect(floor.windows.length).toBeGreaterThan(0);

    const wallMap = new Map(floor.walls.map((w) => [w.id, w]));

    for (const opening of [...floor.doors, ...floor.windows]) {
      const wall = wallMap.get(opening.wallId);
      expect(wall, `missing wall ${opening.wallId}`).toBeDefined();
      expect(opening.position).toBeGreaterThan(0);
      expect(opening.position).toBeLessThan(1);

      const len = wallLength(wall!);
      expect(opening.width).toBeGreaterThan(0);
      expect(opening.width).toBeLessThan(len);

      const centre = len * opening.position;
      expect(centre - opening.width / 2).toBeGreaterThan(0);
      expect(centre + opening.width / 2).toBeLessThan(len);

      const dist = openingDistances(wall!, opening, floor.walls, 'edge');
      expect(dist.fromA).toBeGreaterThanOrEqual(5 - 0.01);
      expect(dist.fromB).toBeGreaterThanOrEqual(5 - 0.01);
    }

    const roomNames = floor.rooms.map((r) => r.name);
    expect(roomNames.every((n) => /[가-힣]/.test(n))).toBe(true);
    expect(roomNames.some((n) => /거실|안방|주방/.test(n))).toBe(true);

    const catalogIds = new Set(furnitureCatalog.map((item) => item.id));
    for (const item of floor.furniture) {
      expect(catalogIds.has(item.catalogId), `invalid furniture catalogId ${item.catalogId}`).toBe(true);
    }

    const detected = resolveRoomGeometry(floor);
    expect(detected.length).toBe(floor.rooms.length);
    const totalArea = detected.reduce((sum, face) => sum + face.room.area, 0);
    expect(Math.abs(totalArea - template!.areaSqm) / template!.areaSqm).toBeLessThan(0.1);
  });
});

describe('Korean furniture presets', () => {
  it('provides at least 18 Korean standard presets referencing valid catalogIds and positive cm sizes', () => {
    expect(koreanFurniturePresets.length).toBeGreaterThanOrEqual(18);

    const catalogIds = new Set(furnitureCatalog.map((item) => item.id));
    const presetIds = new Set<string>();

    for (const preset of koreanFurniturePresets) {
      expect(preset.id.trim().length).toBeGreaterThan(0);
      expect(presetIds.has(preset.id)).toBe(false);
      presetIds.add(preset.id);

      expect(catalogIds.has(preset.catalogId), `invalid catalogId: ${preset.catalogId}`).toBe(true);
      expect(preset.nameKo.trim().length).toBeGreaterThan(0);
      expect(preset.categoryKo.trim().length).toBeGreaterThan(0);
      expect(preset.width).toBeGreaterThan(0);
      expect(preset.depth).toBeGreaterThan(0);
      expect(preset.height).toBeGreaterThan(0);
    }
  });

  it('includes all required Korean residential sizes accurately', () => {
    const byName = new Map(koreanFurniturePresets.map((p) => [p.nameKo, p]));

    const expectedSpecs: Array<[RegExp, { width: number; depth: number; height: number }]> = [
      [/슈퍼싱글/, { width: 110, depth: 200, height: 50 }],
      [/퀸 침대/, { width: 150, depth: 200, height: 50 }],
      [/킹 침대/, { width: 160, depth: 200, height: 50 }],
      [/양문형 냉장고/, { width: 91, depth: 74, height: 178 }],
      [/키친핏 냉장고/, { width: 91, depth: 68, height: 185 }],
      [/워시타워/, { width: 70, depth: 77, height: 189 }],
      [/책상.*1200/, { width: 120, depth: 60, height: 72 }],
      [/책상.*1600/, { width: 160, depth: 70, height: 72 }],
    ];

    for (const [pattern, dims] of expectedSpecs) {
      const match = [...byName.entries()].find(([name]) => pattern.test(name))?.[1];
      expect(match, `missing preset matching ${pattern}`).toBeDefined();
      expect({ width: match!.width, depth: match!.depth, height: match!.height }).toEqual(dims);
    }

    const requiredKeywords = [
      /싱글 침대/,
      /슈퍼싱글/,
      /퀸 침대/,
      /킹 침대/,
      /3인.*소파/,
      /4인.*소파/,
      /1200/,
      /1600/,
      /양문형/,
      /키친핏/,
      /워시타워/,
      /4인.*식탁/,
      /6인.*식탁/,
      /붙박이장/,
      /옷장/,
      /거실장/,
      /서랍장/,
      /책장/,
      /식기세척기/,
    ];
    const allNames = koreanFurniturePresets.map((p) => p.nameKo);
    for (const kw of requiredKeywords) {
      expect(allNames.some((n) => kw.test(n)), `missing keyword ${kw}`).toBe(true);
    }
  });
});
