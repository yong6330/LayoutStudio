export interface TouchPt {
  x: number;
  y: number;
}

export interface PinchTransform {
  scaleRatio: number;
  deltaX: number;
  deltaY: number;
  midpoint: TouchPt;
}

const MIN_PINCH_DISTANCE = 1e-6;

function isFinitePoint(pt: TouchPt): boolean {
  return Number.isFinite(pt.x) && Number.isFinite(pt.y);
}

/**
 * Compute pinch zoom ratio and two-finger midpoint translation between two touch frames.
 * Clamps degenerate zero-distance or non-finite inputs safely to scaleRatio = 1.
 */
export function computePinchTransform(
  prev: [TouchPt, TouchPt],
  next: [TouchPt, TouchPt]
): PinchTransform {
  if (
    !isFinitePoint(prev[0]) ||
    !isFinitePoint(prev[1]) ||
    !isFinitePoint(next[0]) ||
    !isFinitePoint(next[1])
  ) {
    return { scaleRatio: 1, deltaX: 0, deltaY: 0, midpoint: { x: 0, y: 0 } };
  }

  const prevMid: TouchPt = {
    x: (prev[0].x + prev[1].x) / 2,
    y: (prev[0].y + prev[1].y) / 2,
  };
  const nextMid: TouchPt = {
    x: (next[0].x + next[1].x) / 2,
    y: (next[0].y + next[1].y) / 2,
  };

  const prevDist = Math.hypot(prev[1].x - prev[0].x, prev[1].y - prev[0].y);
  const nextDist = Math.hypot(next[1].x - next[0].x, next[1].y - next[0].y);

  const scaleRatio =
    prevDist <= MIN_PINCH_DISTANCE || nextDist <= MIN_PINCH_DISTANCE ? 1 : nextDist / prevDist;

  return {
    scaleRatio,
    deltaX: nextMid.x - prevMid.x,
    deltaY: nextMid.y - prevMid.y,
    midpoint: nextMid,
  };
}
