import type { Door, FurnitureItem, Project, Window } from '$lib/models/types';
import { buildKoreanFloorplanProject, door, fur, rectWalls, wall, win } from './koreanTemplateHelpers';

// 5. 74㎡ 4Bay 판상형 (1200 × 620 = 74.40㎡)
export function createApt74_4Bay(): Project {
  const [top, right, bottom, left] = rectWalls(0, 0, 1200, 620);
  const w1 = wall(310, 0, 310, 470);
  const w2 = wall(0, 330, 310, 330);
  const w3 = wall(155, 330, 155, 470);
  const w4 = wall(0, 470, 310, 470);
  const w5 = wall(170, 470, 170, 620);
  const w6a = wall(640, 0, 640, 330);
  const w6b = wall(640, 465, 640, 620);
  const w7 = wall(640, 330, 1200, 330);
  const w8 = wall(920, 0, 920, 330);
  const w9 = wall(640, 465, 1200, 465);
  const w10 = wall(820, 465, 820, 620);
  const w11 = wall(1020, 465, 1020, 620);
  const walls = [top, right, bottom, left, w1, w2, w3, w4, w5, w6a, w6b, w7, w8, w9, w10, w11];

  const doors: Door[] = [
    door(bottom, 1110, 'single', 95, true),
    door(w9, 1110, 'sliding', 90),
    door(w1, 255, 'single', 90, true),
    door(w2, 105, 'single', 75, true),
    door(w2, 255, 'single', 75, true),
    door(w5, 545, 'single', 75),
    door(w7, 715, 'single', 85, true),
    door(w7, 995, 'single', 85, true),
    door(w9, 730, 'single', 75),
    door(w9, 920, 'single', 75),
  ];
  const windows: Window[] = [
    win(top, 155, 'standard', 160, 150, 70),
    win(top, 475, 'sliding', 220, 200, 20),
    win(top, 780, 'standard', 140, 150, 70),
    win(top, 1060, 'standard', 140, 150, 70),
    win(bottom, 85, 'standard', 80),
    win(bottom, 475, 'standard', 120),
  ];
  const items: FurnitureItem[] = [
    fur('bed_queen', 90, 112, { width: 150, depth: 200, height: 50 }),
    fur('dresser', 240, 438, { width: 80, depth: 45, height: 85 }),
    fur('toilet', 36, 372),
    fur('sink_b', 110, 438),
    fur('washer_dryer', 48, 545, { width: 70, depth: 77, height: 189 }),
    fur('sofa', 475, 65, { width: 210, depth: 90, height: 85 }),
    fur('tv_stand', 475, 175, { width: 160, depth: 45, height: 50 }),
    fur('dining_table', 475, 390, { width: 140, depth: 80, height: 75 }),
    fur('fridge', 575, 570, { width: 91, depth: 74, height: 178 }),
    fur('sink_k', 420, 585),
    fur('bed_twin', 855, 112, { width: 110, depth: 200, height: 50 }),
    fur('desk', 710, 42, { width: 120, depth: 60, height: 72 }),
    fur('bed_twin', 1135, 112, { width: 110, depth: 200, height: 50 }),
    fur('desk', 990, 42, { width: 120, depth: 60, height: 72 }),
    fur('toilet', 672, 575),
    fur('sink_b', 782, 585),
  ];
  return buildKoreanFloorplanProject('74㎡ 4Bay 판상형', walls, doors, windows, items, [
    { point: { x: 155, y: 165 }, name: '안방' },
    { point: { x: 78, y: 400 }, name: '안방욕실' },
    { point: { x: 235, y: 400 }, name: '드레스룸' },
    { point: { x: 85, y: 545 }, name: '다용도실' },
    { point: { x: 475, y: 200 }, name: '거실·주방' },
    { point: { x: 780, y: 165 }, name: '침실2' },
    { point: { x: 1060, y: 165 }, name: '침실3' },
    { point: { x: 730, y: 545 }, name: '공용욕실' },
    { point: { x: 920, y: 545 }, name: '팬트리' },
    { point: { x: 1110, y: 545 }, name: '현관' },
  ]);
}

// 6. 84㎡ 4Bay 판상형 (1260 × 670 = 84.42㎡)
export function createApt84_4Bay(): Project {
  const [top, right, bottom, left] = rectWalls(0, 0, 1260, 670);
  const w1 = wall(330, 0, 330, 515);
  const w2 = wall(0, 360, 330, 360);
  const w3 = wall(165, 360, 165, 515);
  const w4 = wall(0, 515, 330, 515);
  const w5 = wall(175, 515, 175, 670);
  const w6a = wall(690, 0, 690, 360);
  const w6b = wall(690, 505, 690, 670);
  const w7 = wall(690, 360, 1260, 360);
  const w8 = wall(975, 0, 975, 360);
  const w9 = wall(690, 505, 1260, 505);
  const w10 = wall(870, 505, 870, 670);
  const w11 = wall(1070, 505, 1070, 670);
  const walls = [top, right, bottom, left, w1, w2, w3, w4, w5, w6a, w6b, w7, w8, w9, w10, w11];

  const doors: Door[] = [
    door(bottom, 1165, 'single', 95, true),
    door(w9, 1165, 'sliding', 90),
    door(w1, 275, 'single', 90, true),
    door(w2, 115, 'single', 75, true),
    door(w2, 250, 'single', 75, true),
    door(w5, 592.5, 'single', 75),
    door(w7, 765, 'single', 85, true),
    door(w7, 1050, 'single', 85, true),
    door(w9, 780, 'single', 75),
    door(w9, 970, 'single', 75),
  ];
  const windows: Window[] = [
    win(top, 165, 'standard', 180, 160, 60),
    win(top, 510, 'sliding', 260, 210, 15),
    win(top, 832.5, 'standard', 150, 160, 60),
    win(top, 1117.5, 'standard', 150, 160, 60),
    win(bottom, 87.5, 'standard', 80),
    win(bottom, 510, 'standard', 140),
  ];
  const items: FurnitureItem[] = [
    fur('bed_queen', 165, 112, { width: 160, depth: 200, height: 50 }),
    fur('dresser', 230, 480, { width: 100, depth: 50, height: 85 }),
    fur('toilet', 38, 405),
    fur('sink_b', 42, 478),
    fur('washer_dryer', 48, 592, { width: 70, depth: 77, height: 189 }),
    fur('sofa', 510, 68, { width: 280, depth: 95, height: 85 }),
    fur('tv_stand', 510, 200, { width: 180, depth: 45, height: 50 }),
    fur('dining_table', 510, 420, { width: 180, depth: 85, height: 75 }),
    fur('fridge', 625, 620, { width: 91, depth: 74, height: 178 }),
    fur('sink_k', 440, 635),
    fur('dishwasher', 515, 628, { width: 60, depth: 60, height: 85 }),
    fur('bed_twin', 910, 112, { width: 110, depth: 200, height: 50 }),
    fur('desk', 765, 42, { width: 120, depth: 60, height: 72 }),
    fur('bed_twin', 1195, 112, { width: 110, depth: 200, height: 50 }),
    fur('desk', 1050, 42, { width: 120, depth: 60, height: 72 }),
    fur('toilet', 722, 625),
    fur('sink_b', 832, 630),
  ];
  return buildKoreanFloorplanProject('84㎡ 4Bay 판상형', walls, doors, windows, items, [
    { point: { x: 165, y: 180 }, name: '안방' },
    { point: { x: 82, y: 440 }, name: '안방욕실' },
    { point: { x: 248, y: 440 }, name: '드레스룸' },
    { point: { x: 88, y: 590 }, name: '다용도실' },
    { point: { x: 510, y: 240 }, name: '거실·주방' },
    { point: { x: 832, y: 180 }, name: '침실2' },
    { point: { x: 1117, y: 180 }, name: '침실3' },
    { point: { x: 780, y: 590 }, name: '공용욕실' },
    { point: { x: 970, y: 590 }, name: '팬트리' },
    { point: { x: 1165, y: 590 }, name: '현관' },
  ]);
}

// 7. 84㎡ 타워형 (L-shape 0..640×0..680 + 640..1140×0..810 = 84.02㎡)
export function createApt84Tower(): Project {
  const top = wall(0, 0, 1140, 0);
  const right = wall(1140, 0, 1140, 810);
  const extBottom = wall(1140, 810, 640, 810);
  const extLeft = wall(640, 810, 640, 680);
  const mainBottom = wall(640, 680, 0, 680);
  const left = wall(0, 680, 0, 0);

  const svcBottom = wall(0, 170, 640, 170);
  const entryRight = wall(180, 0, 180, 170);
  const bathRight = wall(360, 0, 360, 170);
  const pantryRight = wall(500, 0, 500, 170);
  const utilRight = wall(640, 0, 640, 170);
  const bedsTop = wall(0, 330, 640, 330);
  const bedsDiv = wall(320, 330, 320, 680);
  const bedsRight = wall(640, 330, 640, 680);
  const masterTop = wall(640, 450, 1140, 450);
  const masterDiv = wall(800, 450, 800, 810);
  const dressBottom = wall(640, 630, 800, 630);
  const walls = [
    top, right, extBottom, extLeft, mainBottom, left,
    svcBottom, entryRight, bathRight, pantryRight, utilRight, bedsTop, bedsDiv, bedsRight,
    masterTop, masterDiv, dressBottom,
  ];

  const doors: Door[] = [
    door(top, 90, 'single', 95, true),
    door(svcBottom, 90, 'sliding', 90),
    door(svcBottom, 270, 'single', 75, true),
    door(svcBottom, 430, 'single', 75, true),
    door(svcBottom, 570, 'sliding', 75),
    door(bedsTop, 240, 'single', 85),
    door(bedsTop, 400, 'single', 85),
    door(masterTop, 970, 'single', 90),
    door(masterDiv, 540, 'single', 75, true),
    door(masterDiv, 720, 'single', 75, true),
  ];
  const windows: Window[] = [
    win(top, 890, 'sliding', 240, 210, 15),
    win(right, 225, 'sliding', 240, 210, 15),
    win(mainBottom, 160, 'standard', 150, 160, 60),
    win(mainBottom, 480, 'standard', 150, 160, 60),
    win(extBottom, 970, 'standard', 160, 160, 60),
    win(right, 630, 'standard', 150, 160, 60),
  ];
  const items: FurnitureItem[] = [
    fur('toilet', 212, 44),
    fur('sink_b', 325, 44, { rotation: 90 }),
    fur('washer_dryer', 548, 52, { width: 70, depth: 77, height: 189 }),
    fur('bed_twin', 72, 560, { width: 110, depth: 200, height: 50 }),
    fur('desk', 245, 635, { width: 120, depth: 60, height: 72 }),
    fur('bed_twin', 568, 560, { width: 110, depth: 200, height: 50 }),
    fur('desk', 440, 635, { width: 120, depth: 60, height: 72 }),
    fur('fridge', 698, 220, { width: 91, depth: 68, height: 185 }),
    fur('dining_table', 810, 320, { width: 180, depth: 85, height: 75 }),
    fur('sofa', 910, 75, { width: 240, depth: 90, height: 85 }),
    fur('tv_stand', 910, 195, { width: 180, depth: 45, height: 50 }),
    fur('bed_queen', 1030, 680, { width: 160, depth: 200, height: 50, rotation: 180 }),
    fur('wardrobe', 680, 540, { width: 120, depth: 60, height: 200, rotation: 90 }),
    fur('toilet', 672, 675),
    fur('sink_b', 682, 775),
  ];
  return buildKoreanFloorplanProject('84㎡ 타워형', walls, doors, windows, items, [
    { point: { x: 90, y: 85 }, name: '현관' },
    { point: { x: 270, y: 85 }, name: '공용욕실' },
    { point: { x: 430, y: 85 }, name: '팬트리' },
    { point: { x: 570, y: 85 }, name: '다용도실' },
    { point: { x: 160, y: 505 }, name: '침실2' },
    { point: { x: 480, y: 505 }, name: '침실3' },
    { point: { x: 720, y: 540 }, name: '드레스룸' },
    { point: { x: 720, y: 720 }, name: '안방욕실' },
    { point: { x: 970, y: 630 }, name: '안방' },
    { point: { x: 890, y: 225 }, name: '거실·주방' },
  ]);
}

// 8. 102㎡ 4Bay 판상형 (1420 × 720 = 102.24㎡)
export function createApt102_4Bay(): Project {
  const [top, right, bottom, left] = rectWalls(0, 0, 1420, 720);
  const w1 = wall(380, 0, 380, 550);
  const w2 = wall(0, 380, 380, 380);
  const w3 = wall(180, 380, 180, 550);
  const w4 = wall(0, 550, 380, 550);
  const w5 = wall(180, 550, 180, 720);
  const w6 = wall(380, 550, 380, 720);
  const w8a = wall(800, 0, 800, 380);
  const w8b = wall(800, 530, 800, 720);
  const w9 = wall(800, 380, 1420, 380);
  const w10 = wall(1110, 0, 1110, 380);
  const w11 = wall(800, 530, 1420, 530);
  const w12 = wall(1040, 530, 1040, 720);
  const w13 = wall(1220, 530, 1220, 720);
  const walls = [top, right, bottom, left, w1, w2, w3, w4, w5, w6, w8a, w8b, w9, w10, w11, w12, w13];

  const doors: Door[] = [
    door(bottom, 1320, 'single', 95, true),
    door(w11, 1320, 'sliding', 90),
    door(w1, 300, 'single', 90, true),
    door(w2, 128, 'single', 75, true),
    door(w2, 280, 'single', 80, true),
    door(w5, 665, 'single', 75),
    door(w6, 600, 'single', 75),
    door(w9, 880, 'single', 85, true),
    door(w9, 1190, 'single', 85, true),
    door(w11, 920, 'single', 80),
    door(w11, 1130, 'single', 75),
  ];
  const windows: Window[] = [
    win(top, 190, 'standard', 180, 160, 60),
    win(top, 590, 'sliding', 280, 210, 15),
    win(top, 955, 'standard', 160, 160, 60),
    win(top, 1265, 'standard', 160, 160, 60),
    win(bottom, 280, 'standard', 90),
    win(bottom, 600, 'standard', 150),
    win(bottom, 920, 'standard', 120),
  ];
  const items: FurnitureItem[] = [
    fur('bed_queen', 190, 112, { width: 160, depth: 200, height: 50 }),
    fur('wardrobe', 280, 505, { width: 120, depth: 60, height: 220 }),
    fur('toilet', 42, 425),
    fur('sink_b', 46, 515),
    fur('washer_dryer', 328, 675, { width: 70, depth: 77, height: 189, rotation: 90 }),
    fur('sofa', 590, 68, { width: 280, depth: 95, height: 85 }),
    fur('tv_stand', 590, 200, { width: 180, depth: 45, height: 50 }),
    fur('dining_table', 590, 420, { width: 180, depth: 85, height: 75 }),
    fur('fridge', 746, 665, { width: 91, depth: 74, height: 178 }),
    fur('sink_k', 520, 685),
    fur('bed_twin', 1030, 112, { width: 110, depth: 200, height: 50 }),
    fur('desk', 880, 42, { width: 120, depth: 60, height: 72 }),
    fur('bed_twin', 1340, 112, { width: 110, depth: 200, height: 50 }),
    fur('desk', 1190, 42, { width: 120, depth: 60, height: 72 }),
    fur('desk', 920, 675, { width: 160, depth: 70, height: 72 }),
    fur('toilet', 1072, 675),
    fur('sink_b', 1175, 678),
  ];
  return buildKoreanFloorplanProject('102㎡ 4Bay 판상형', walls, doors, windows, items, [
    { point: { x: 190, y: 190 }, name: '안방' },
    { point: { x: 90, y: 465 }, name: '안방욕실' },
    { point: { x: 280, y: 465 }, name: '드레스룸' },
    { point: { x: 90, y: 635 }, name: '팬트리' },
    { point: { x: 280, y: 635 }, name: '다용도실' },
    { point: { x: 590, y: 240 }, name: '거실·주방' },
    { point: { x: 955, y: 190 }, name: '침실2' },
    { point: { x: 1265, y: 190 }, name: '침실3' },
    { point: { x: 920, y: 625 }, name: '알파룸' },
    { point: { x: 1130, y: 625 }, name: '공용욕실' },
    { point: { x: 1320, y: 625 }, name: '현관' },
  ]);
}
