import type { Door, FurnitureItem, Project, Window } from '$lib/models/types';
import type { HouseTemplate } from '$lib/utils/houseTemplates';
import { buildKoreanFloorplanProject, door, fur, rectWalls, wall, win } from './koreanTemplateHelpers';
import {
  createApt102_4Bay,
  createApt74_4Bay,
  createApt84Tower,
  createApt84_4Bay,
} from './koreanTemplatesLarge';

export type KoreanTemplateId =
  | 'kr_studio_23'
  | 'kr_officetel_40'
  | 'kr_apt_59_3bay'
  | 'kr_apt_59_tower'
  | 'kr_apt_74_4bay'
  | 'kr_apt_84_4bay'
  | 'kr_apt_84_tower'
  | 'kr_apt_102_4bay';

export interface KoreanApartmentTemplate extends HouseTemplate {
  id: KoreanTemplateId;
  areaSqm: number;
  pyeong: number;
  bayLabel: string;
  summaryKo: string;
}

// 1. 23㎡ 원룸 (580 × 400 = 23.20㎡)
function createStudio23(): Project {
  const [top, right, bottom, left] = rectWalls(0, 0, 580, 400);
  const lowerTop = wall(0, 240, 300, 240);
  const bathDiv = wall(140, 240, 140, 400);
  const bathRight = wall(300, 240, 300, 400);
  const walls = [top, right, bottom, left, lowerTop, bathDiv, bathRight];

  const doors: Door[] = [
    door(bottom, 70, 'single', 90, true),
    door(lowerTop, 70, 'sliding', 85),
    door(bathRight, 320, 'single', 75, true),
  ];
  const windows: Window[] = [
    win(top, 380, 'sliding', 180, 160, 60),
    win(right, 140, 'standard', 120),
  ];
  const items: FurnitureItem[] = [
    fur('toilet', 175, 285),
    fur('sink_b', 180, 368),
    fur('fridge', 48, 46),
    fur('sink_k', 120, 34),
    fur('stove', 185, 42),
    fur('washer_dryer', 250, 44),
    fur('loveseat', 375, 115),
    fur('bed_twin', 512, 112, { width: 110, depth: 200, height: 50 }),
    fur('desk', 475, 358, { width: 120, depth: 60, height: 72 }),
  ];
  return buildKoreanFloorplanProject('23㎡ 원룸', walls, doors, windows, items, [
    { point: { x: 70, y: 320 }, name: '현관' },
    { point: { x: 220, y: 320 }, name: '욕실' },
    { point: { x: 420, y: 120 }, name: '거실·주방' },
  ]);
}

// 2. 40㎡ 투룸 오피스텔 (800 × 500 = 40.00㎡)
function createOfficetel40(): Project {
  const [top, right, bottom, left] = rectWalls(0, 0, 800, 500);
  const leftCol = wall(320, 0, 320, 500);
  const leftMid = wall(0, 300, 320, 300);
  const bathRight = wall(500, 0, 500, 160);
  const bathBottom = wall(320, 160, 500, 160);
  const entryTop = wall(650, 350, 800, 350);
  const entryLeft = wall(650, 350, 650, 500);
  const walls = [top, right, bottom, left, leftCol, leftMid, bathRight, bathBottom, entryTop, entryLeft];

  const doors: Door[] = [
    door(bottom, 725, 'single', 90, true),
    door(entryTop, 725, 'sliding', 90),
    door(leftCol, 230, 'single', 90, true),
    door(leftCol, 400, 'single', 90, true),
    door(bathBottom, 380, 'single', 75, true),
  ];
  const windows: Window[] = [
    win(left, 150, 'standard', 140),
    win(left, 400, 'standard', 120),
    win(top, 410, 'standard', 80, 80, 130),
    win(top, 660, 'sliding', 200, 180, 40),
    win(right, 175, 'standard', 140),
  ];
  const items: FurnitureItem[] = [
    fur('bed_queen', 90, 112, { width: 150, depth: 200, height: 50 }),
    fur('wardrobe', 240, 42, { width: 120, depth: 60, height: 200 }),
    fur('desk', 90, 342, { width: 120, depth: 60, height: 72 }),
    fur('bookshelf', 90, 472, { width: 120, depth: 32, height: 180 }),
    fur('toilet', 468, 44),
    fur('sink_b', 466, 120, { rotation: 90 }),
    fur('fridge', 560, 48, { width: 91, depth: 68, height: 185 }),
    fur('sink_k', 645, 34),
    fur('stove', 715, 42),
    fur('sofa', 560, 225, { width: 210, depth: 90, height: 85 }),
    fur('dining_table', 550, 445, { width: 140, depth: 80, height: 75 }),
  ];
  return buildKoreanFloorplanProject('40㎡ 투룸 오피스텔', walls, doors, windows, items, [
    { point: { x: 160, y: 150 }, name: '안방' },
    { point: { x: 160, y: 400 }, name: '침실2' },
    { point: { x: 410, y: 80 }, name: '욕실' },
    { point: { x: 725, y: 425 }, name: '현관' },
    { point: { x: 560, y: 300 }, name: '거실·주방' },
  ]);
}

// 3. 59㎡ 3Bay 판상형 (1000 × 590 = 59.00㎡)
function createApt59_3Bay(): Project {
  const [top, right, bottom, left] = rectWalls(0, 0, 1000, 590);
  const w1 = wall(340, 0, 340, 460);
  const w2 = wall(0, 320, 340, 320);
  const w3 = wall(180, 320, 180, 590);
  const w4 = wall(0, 460, 340, 460);
  const w5 = wall(340, 450, 510, 450);
  const w6 = wall(510, 450, 510, 590);
  const w7 = wall(690, 0, 690, 590);
  const w8 = wall(690, 320, 1000, 320);
  const walls = [top, right, bottom, left, w1, w2, w3, w4, w5, w6, w7, w8];

  const doors: Door[] = [
    door(bottom, 90, 'single', 90, true),
    door(w3, 525, 'sliding', 85),
    door(w1, 260, 'single', 85, true),
    door(w2, 130, 'single', 75, true),
    door(w4, 290, 'single', 75),
    door(w5, 460, 'sliding', 75),
    door(w7, 250, 'single', 85),
    door(w7, 390, 'single', 85),
  ];
  const windows: Window[] = [
    win(top, 170, 'standard', 160, 150, 70),
    win(top, 515, 'sliding', 220, 200, 20),
    win(top, 845, 'standard', 140, 150, 70),
    win(bottom, 425, 'standard', 80),
    win(bottom, 600, 'standard', 110),
    win(bottom, 845, 'standard', 130),
  ];
  const items: FurnitureItem[] = [
    fur('bed_queen', 230, 112, { width: 150, depth: 200, height: 50 }),
    fur('wardrobe', 72, 42, { width: 120, depth: 60, height: 200 }),
    fur('toilet', 48, 362),
    fur('sink_b', 48, 425),
    fur('toilet', 214, 364),
    fur('sink_b', 218, 428),
    fur('washer_dryer', 384, 540, { width: 70, depth: 77, height: 189 }),
    fur('sofa', 515, 65, { width: 210, depth: 90, height: 85 }),
    fur('coffee_table', 515, 165, { width: 120, depth: 60, height: 40 }),
    fur('dining_table', 515, 340, { width: 140, depth: 80, height: 75 }),
    fur('fridge', 632, 540, { width: 91, depth: 74, height: 178 }),
    fur('bed_twin', 930, 112, { width: 110, depth: 200, height: 50 }),
    fur('desk', 760, 42, { width: 120, depth: 60, height: 72 }),
    fur('bed_twin', 935, 480, { width: 100, depth: 200, height: 50 }),
    fur('desk', 760, 550, { width: 120, depth: 60, height: 72 }),
  ];
  return buildKoreanFloorplanProject('59㎡ 3Bay 판상형', walls, doors, windows, items, [
    { point: { x: 170, y: 160 }, name: '안방' },
    { point: { x: 90, y: 390 }, name: '안방욕실' },
    { point: { x: 90, y: 525 }, name: '현관' },
    { point: { x: 260, y: 390 }, name: '공용욕실' },
    { point: { x: 425, y: 520 }, name: '다용도실' },
    { point: { x: 515, y: 200 }, name: '거실·주방' },
    { point: { x: 845, y: 160 }, name: '침실2' },
    { point: { x: 845, y: 455 }, name: '침실3' },
  ]);
}

// 4. 59㎡ 타워형 (L-shape 0..520×0..550 + 520..920×0..760 = 59.00㎡)
function createApt59Tower(): Project {
  const top = wall(0, 0, 920, 0);
  const right = wall(920, 0, 920, 760);
  const extBottom = wall(920, 760, 520, 760);
  const extLeft = wall(520, 760, 520, 550);
  const mainBottom = wall(520, 550, 0, 550);
  const left = wall(0, 550, 0, 0);

  const serviceBottom = wall(0, 160, 520, 160);
  const entryRight = wall(160, 0, 160, 160);
  const bathRight = wall(340, 0, 340, 160);
  const utilRight = wall(520, 0, 520, 160);
  const bedsTop = wall(0, 290, 520, 290);
  const bedsDiv = wall(260, 290, 260, 550);
  const bedsRight = wall(520, 290, 520, 550);
  const masterTop = wall(520, 460, 920, 460);
  const mbathTop = wall(520, 600, 700, 600);
  const mbathRight = wall(700, 600, 700, 760);
  const walls = [
    top, right, extBottom, extLeft, mainBottom, left,
    serviceBottom, entryRight, bathRight, utilRight, bedsTop, bedsDiv, bedsRight,
    masterTop, mbathTop, mbathRight,
  ];

  const doors: Door[] = [
    door(top, 80, 'single', 90, true),
    door(serviceBottom, 80, 'sliding', 85),
    door(serviceBottom, 210, 'single', 75, true),
    door(utilRight, 80, 'single', 75),
    door(bedsTop, 190, 'single', 85),
    door(bedsTop, 330, 'single', 85),
    door(masterTop, 575, 'single', 85),
    door(mbathRight, 710, 'single', 75, true),
  ];
  const windows: Window[] = [
    win(top, 720, 'sliding', 200, 200, 20),
    win(right, 260, 'sliding', 200, 200, 20),
    win(mainBottom, 130, 'standard', 130),
    win(mainBottom, 390, 'standard', 130),
    win(extBottom, 810, 'standard', 130),
    win(right, 600, 'standard', 130),
  ];
  const items: FurnitureItem[] = [
    fur('toilet', 308, 44),
    fur('sink_b', 306, 120, { rotation: 90 }),
    fur('washer_dryer', 400, 50, { width: 70, depth: 77, height: 189 }),
    fur('bed_twin', 68, 420, { width: 110, depth: 200, height: 50 }),
    fur('desk', 195, 510, { width: 100, depth: 55, height: 72 }),
    fur('bed_twin', 455, 420, { width: 100, depth: 200, height: 50 }),
    fur('desk', 325, 510, { width: 100, depth: 55, height: 72 }),
    fur('fridge', 595, 210, { width: 91, depth: 68, height: 185 }),
    fur('sink_k', 562, 325, { rotation: 90 }),
    fur('dining_table', 705, 340, { width: 140, depth: 80, height: 75 }),
    fur('sofa', 760, 75, { width: 210, depth: 90, height: 85 }),
    fur('tv_stand', 760, 205, { width: 160, depth: 45, height: 50 }),
    fur('bed_queen', 835, 570, { width: 150, depth: 200, height: 50, rotation: 180 }),
    fur('wardrobe', 685, 500, { width: 110, depth: 55, height: 200 }),
    fur('toilet', 552, 645),
    fur('sink_b', 560, 725),
  ];
  return buildKoreanFloorplanProject('59㎡ 타워형', walls, doors, windows, items, [
    { point: { x: 80, y: 80 }, name: '현관' },
    { point: { x: 250, y: 80 }, name: '공용욕실' },
    { point: { x: 430, y: 80 }, name: '다용도실' },
    { point: { x: 130, y: 420 }, name: '침실2' },
    { point: { x: 390, y: 420 }, name: '침실3' },
    { point: { x: 610, y: 680 }, name: '안방욕실' },
    { point: { x: 820, y: 620 }, name: '안방' },
    { point: { x: 720, y: 220 }, name: '거실·주방' },
  ]);
}

export const koreanApartmentTemplates: KoreanApartmentTemplate[] = [
  {
    id: 'kr_studio_23',
    name: '23㎡ 원룸',
    description: '원룸 · 주방 · 욕실 · 현관 (전용 7평)',
    summaryKo: '원룸 · 주방 · 욕실 · 현관 (전용 7평)',
    icon: '🏢',
    area: '23㎡ (7평)',
    areaSqm: 23,
    pyeong: 7,
    bayLabel: '원룸',
    tags: ['korean', 'studio', '23sqm'],
    create: createStudio23,
  },
  {
    id: 'kr_officetel_40',
    name: '40㎡ 투룸 오피스텔',
    description: '방2 · 거실·주방 · 욕실 · 현관 (전용 12평)',
    summaryKo: '방2 · 거실·주방 · 욕실 · 현관 (전용 12평)',
    icon: '🏙️',
    area: '40㎡ (12평)',
    areaSqm: 40,
    pyeong: 12,
    bayLabel: '투룸',
    tags: ['korean', 'officetel', '40sqm'],
    create: createOfficetel40,
  },
  {
    id: 'kr_apt_59_3bay',
    name: '59㎡ 3Bay 판상형',
    description: '방3 · 욕실2 · 거실·주방 · 다용도실 · 현관 (25평형)',
    summaryKo: '방3 · 욕실2 · 거실·주방 · 다용도실 · 현관 (25평형)',
    icon: '🏠',
    area: '59㎡ (25평형)',
    areaSqm: 59,
    pyeong: 25,
    bayLabel: '3Bay 판상형',
    tags: ['korean', 'apartment', '59sqm', '3bay'],
    create: createApt59_3Bay,
  },
  {
    id: 'kr_apt_59_tower',
    name: '59㎡ 타워형',
    description: '방3 · 욕실2 · 2면 개방 거실·주방 · 다용도실 (25평형)',
    summaryKo: '방3 · 욕실2 · 2면 개방 거실·주방 · 다용도실 (25평형)',
    icon: '🏬',
    area: '59㎡ (25평형)',
    areaSqm: 59,
    pyeong: 25,
    bayLabel: '타워형',
    tags: ['korean', 'apartment', '59sqm', 'tower'],
    create: createApt59Tower,
  },
  {
    id: 'kr_apt_74_4bay',
    name: '74㎡ 4Bay 판상형',
    description: '방3 · 욕실2 · 드레스룸 · 팬트리 · 다용도실 (30평형)',
    summaryKo: '방3 · 욕실2 · 드레스룸 · 팬트리 · 다용도실 (30평형)',
    icon: '🏡',
    area: '74㎡ (30평형)',
    areaSqm: 74,
    pyeong: 30,
    bayLabel: '4Bay 판상형',
    tags: ['korean', 'apartment', '74sqm', '4bay'],
    create: createApt74_4Bay,
  },
  {
    id: 'kr_apt_84_4bay',
    name: '84㎡ 4Bay 판상형',
    description: '방3 · 욕실2 · 드레스룸 · 팬트리 · 다용도실 (34평형 국민평형)',
    summaryKo: '방3 · 욕실2 · 드레스룸 · 팬트리 · 다용도실 (34평형 국민평형)',
    icon: '✨',
    area: '84㎡ (34평형)',
    areaSqm: 84,
    pyeong: 34,
    bayLabel: '4Bay 판상형',
    tags: ['korean', 'apartment', '84sqm', '4bay'],
    create: createApt84_4Bay,
  },
  {
    id: 'kr_apt_84_tower',
    name: '84㎡ 타워형',
    description: '방3 · 욕실2 · 2면 개방 거실 · 드레스룸 · 팬트리 (34평형)',
    summaryKo: '방3 · 욕실2 · 2면 개방 거실 · 드레스룸 · 팬트리 (34평형)',
    icon: '🏙️',
    area: '84㎡ (34평형)',
    areaSqm: 84,
    pyeong: 34,
    bayLabel: '타워형',
    tags: ['korean', 'apartment', '84sqm', 'tower'],
    create: createApt84Tower,
  },
  {
    id: 'kr_apt_102_4bay',
    name: '102㎡ 4Bay 판상형',
    description: '방3 + 알파룸 · 욕실2 · 드레스룸 · 팬트리 · 다용도실 (40평형)',
    summaryKo: '방3 + 알파룸 · 욕실2 · 드레스룸 · 팬트리 · 다용도실 (40평형)',
    icon: '🏘️',
    area: '102㎡ (40평형)',
    areaSqm: 102,
    pyeong: 40,
    bayLabel: '4Bay 판상형',
    tags: ['korean', 'apartment', '102sqm', '4bay'],
    create: createApt102_4Bay,
  },
];
