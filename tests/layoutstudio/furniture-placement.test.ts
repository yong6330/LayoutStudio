import { beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { placeFurnitureAtViewCenter } from '$lib/layoutstudio/client/furniturePlacement';
import {
  activeFloor,
  canvasCamX,
  canvasCamY,
  currentProject,
  elevationPickMode,
  elevationWallId,
  loadProject,
  selectedElementId,
  selectedTool,
  undo,
  undoHistoryStore,
  viewMode,
} from '$lib/stores/project';
import { setEditorMode, viewOnly } from '$lib/stores/viewOnly';
import { roomProject } from '../fixtures/project';

describe('placeFurnitureAtViewCenter', () => {
  beforeEach(() => {
    currentProject.set(null);
    elevationWallId.set(null);
    elevationPickMode.set(false);
    viewMode.set('2d');
    selectedElementId.set(null);
    selectedTool.set('select');
    canvasCamX.set(0);
    canvasCamY.set(0);
  });

  it('returns null without mutating stores when activeFloor is null', () => {
    setEditorMode('look');
    viewMode.set('3d');
    elevationWallId.set('wall-1');
    elevationPickMode.set(true);

    const result = placeFurnitureAtViewCenter({
      catalogId: 'bed_queen',
      width: 150,
      depth: 200,
      height: 50,
    });

    expect(result).toBeNull();
    expect(get(activeFloor)).toBeNull();
    expect(get(viewOnly)).toBe(true);
    expect(get(viewMode)).toBe('3d');
    expect(get(elevationWallId)).toBe('wall-1');
    expect(get(elevationPickMode)).toBe(true);
    expect(get(selectedElementId)).toBeNull();
  });

  it('clears elevationWallId/elevationPickMode, places at viewport center, selects item, and records one undo step', () => {
    const project = roomProject();
    loadProject(project);
    const wallId = project.floors[0].walls[0].id;
    const beforeCount = get(activeFloor)!.furniture.length;

    setEditorMode('look');
    viewMode.set('3d');
    elevationWallId.set(wallId);
    elevationPickMode.set(true);
    canvasCamX.set(240.4);
    canvasCamY.set(180.6);

    const createdId = placeFurnitureAtViewCenter({
      catalogId: 'bed_queen',
      width: 150,
      depth: 200,
      height: 50,
      color: '#cbd5e1',
    });

    expect(createdId).toBeTruthy();
    expect(get(viewOnly)).toBe(false);
    expect(get(viewMode)).toBe('2d');
    expect(get(elevationWallId)).toBeNull();
    expect(get(elevationPickMode)).toBe(false);
    expect(get(selectedTool)).toBe('select');
    expect(get(selectedElementId)).toBe(createdId);

    const placed = get(activeFloor)!.furniture.find((item) => item.id === createdId);
    expect(placed).toBeDefined();
    expect(placed!.position).toEqual({ x: 240, y: 181 });
    expect(placed!.width).toBe(150);
    expect(placed!.depth).toBe(200);
    expect(placed!.height).toBe(50);
    expect(placed!.color).toBe('#cbd5e1');
    expect(get(activeFloor)!.furniture).toHaveLength(beforeCount + 1);
    expect(get(undoHistoryStore).entries).toHaveLength(1);

    undo();
    expect(get(activeFloor)!.furniture).toHaveLength(beforeCount);
  });
});
