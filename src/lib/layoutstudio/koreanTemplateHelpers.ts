import type { Door, Floor, FurnitureItem, Point, Project, Room, Wall, Window } from '$lib/models/types';
import { defaultFloorName } from '$lib/utils/floors';
import { resolveRoomGeometry } from '$lib/utils/roomDetection';

export interface RoomLabelSpec {
  point: Point;
  name: string;
  floorTexture?: string;
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function wall(x1: number, y1: number, x2: number, y2: number, thickness = 15, height = 240): Wall {
  return {
    id: uid(),
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    thickness,
    height,
    startHeight: height,
    endHeight: height,
    color: '#444444',
  };
}

export function rectWalls(x: number, y: number, w: number, h: number, thickness = 15, height = 240): Wall[] {
  return [
    wall(x, y, x + w, y, thickness, height),
    wall(x + w, y, x + w, y + h, thickness, height),
    wall(x + w, y + h, x, y + h, thickness, height),
    wall(x, y + h, x, y, thickness, height),
  ];
}

function along(w: Wall, at: number): number {
  const horizontal = w.start.y === w.end.y;
  const from = horizontal ? w.start.x : w.start.y;
  const to = horizontal ? w.end.x : w.end.y;
  return (at - from) / (to - from);
}

export function door(w: Wall, at: number, type: Door['type'] = 'single', width = 90, inward = false): Door {
  return {
    id: uid(),
    wallId: w.id,
    position: along(w, at),
    width,
    height: 210,
    type,
    swingDirection: 'left',
    flipSide: inward,
  };
}

export function win(
  w: Wall,
  at: number,
  type: Window['type'] = 'standard',
  width = 140,
  height = 140,
  sillHeight = 80
): Window {
  return { id: uid(), wallId: w.id, position: along(w, at), width, height, sillHeight, type };
}

export function fur(
  catalogId: string,
  x: number,
  y: number,
  opts?: { rotation?: number; width?: number; depth?: number; height?: number }
): FurnitureItem {
  const item: FurnitureItem = {
    id: uid(),
    catalogId,
    position: { x, y },
    rotation: opts?.rotation ?? 0,
    scale: { x: 1, y: 1, z: 1 },
  };
  if (opts?.width !== undefined) item.width = opts.width;
  if (opts?.depth !== undefined) item.depth = opts.depth;
  if (opts?.height !== undefined) item.height = opts.height;
  return item;
}

function pointInPolygon(p: Point, polygon: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      hit = !hit;
    }
  }
  return hit;
}

function defaultTexture(roomName: string): string {
  return /욕실|현관|다용도/.test(roomName) ? 'tile' : 'light-oak';
}

function labelDetectedRooms(walls: Wall[], specs: RoomLabelSpec[]): Room[] {
  const faces = resolveRoomGeometry({ walls, rooms: [] });
  const assigned = new Set<string>();
  const rooms: Room[] = [];

  for (const spec of specs) {
    const match = faces
      .filter((f) => pointInPolygon(spec.point, f.polygon))
      .sort((a, b) => a.room.area - b.room.area)[0];
    if (!match || assigned.has(match.room.id)) continue;
    assigned.add(match.room.id);
    rooms.push({
      id: uid(),
      name: spec.name,
      walls: match.room.walls,
      floorTexture: spec.floorTexture ?? defaultTexture(spec.name),
      area: match.room.area,
    });
  }

  for (const face of faces) {
    if (!assigned.has(face.room.id)) {
      rooms.push({ ...face.room, id: uid() });
    }
  }
  return rooms;
}

export function buildKoreanFloorplanProject(
  name: string,
  walls: Wall[],
  doors: Door[],
  windows: Window[],
  furniture: FurnitureItem[],
  roomLabels: RoomLabelSpec[]
): Project {
  const floor: Floor = {
    id: uid(),
    name: defaultFloorName(0),
    level: 0,
    walls,
    rooms: labelDetectedRooms(walls, roomLabels),
    doors,
    windows,
    furniture,
    stairs: [],
    columns: [],
    guides: [],
    measurements: [],
    annotations: [],
    textAnnotations: [],
    groups: [],
  };
  return {
    id: uid(),
    name,
    floors: [floor],
    activeFloorId: floor.id,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}
