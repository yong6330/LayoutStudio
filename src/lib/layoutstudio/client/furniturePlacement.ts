import { get } from 'svelte/store';
import {
  activeFloor,
  addFurniture,
  beginUndoGroup,
  canvasCamX,
  canvasCamY,
  elevationPickMode,
  elevationWallId,
  endUndoGroup,
  placingFurnitureId,
  selectedElementId,
  selectedElementIds,
  selectedTool,
  updateFurniture,
  viewMode,
} from '$lib/stores/project';
import { noteRecentFurniture } from '$lib/stores/objectShelf';
import { setEditorMode, viewOnly } from '$lib/stores/viewOnly';

export interface CenterFurnitureSpec {
  catalogId: string;
  width?: number;
  depth?: number;
  height?: number;
  color?: string;
}

/**
 * Place a furniture item or Korean preset at the current 2D viewport center,
 * select it, and record the placement as a single undo step.
 */
export function placeFurnitureAtViewCenter(spec: CenterFurnitureSpec): string | null {
  if (!get(activeFloor)) return null;

  if (get(viewOnly)) {
    setEditorMode('edit');
  }
  if (get(viewMode) !== '2d') {
    viewMode.set('2d');
  }
  if (get(elevationWallId) !== null) {
    elevationWallId.set(null);
  }
  if (get(elevationPickMode)) {
    elevationPickMode.set(false);
  }

  const center = {
    x: Math.round(get(canvasCamX)),
    y: Math.round(get(canvasCamY)),
  };

  let createdId: string | null = null;
  beginUndoGroup();
  try {
    createdId = addFurniture(spec.catalogId, center);
    const overrides: { width?: number; depth?: number; height?: number; color?: string } = {};
    if (spec.width !== undefined) overrides.width = spec.width;
    if (spec.depth !== undefined) overrides.depth = spec.depth;
    if (spec.height !== undefined) overrides.height = spec.height;
    if (spec.color !== undefined) overrides.color = spec.color;
    if (Object.keys(overrides).length > 0) {
      updateFurniture(createdId, overrides);
    }
  } finally {
    endUndoGroup(`Added ${spec.catalogId}`);
  }

  if (!createdId) return null;
  noteRecentFurniture(spec.catalogId);
  placingFurnitureId.set(null);
  selectedTool.set('select');
  selectedElementIds.set(new Set());
  selectedElementId.set(createdId);
  return createdId;
}
