import { describe, expect, it } from 'vitest';
import { computePinchTransform } from '$lib/layoutstudio/client/touchGestures';

describe('computePinchTransform', () => {
  it('calculates scaleRatio = 2 when finger distance doubles', () => {
    const result = computePinchTransform(
      [
        { x: 100, y: 200 },
        { x: 200, y: 200 },
      ],
      [
        { x: 50, y: 200 },
        { x: 250, y: 200 },
      ]
    );

    expect(result.scaleRatio).toBeCloseTo(2, 6);
    expect(result.deltaX).toBeCloseTo(0, 6);
    expect(result.deltaY).toBeCloseTo(0, 6);
    expect(result.midpoint).toEqual({ x: 150, y: 200 });
  });

  it('computes midpoint shift and scaleRatio accurately when fingers scale and translate', () => {
    const result = computePinchTransform(
      [
        { x: 10, y: 20 },
        { x: 50, y: 20 },
      ],
      [
        { x: 40, y: 50 },
        { x: 60, y: 50 },
      ]
    );

    expect(result.scaleRatio).toBeCloseTo(0.5, 6);
    expect(result.midpoint).toEqual({ x: 50, y: 50 });
    expect(result.deltaX).toBeCloseTo(20, 6);
    expect(result.deltaY).toBeCloseTo(30, 6);
  });

  it('clamps degenerate zero-distance input safely to scaleRatio = 1', () => {
    const zeroPrev = computePinchTransform(
      [
        { x: 120, y: 180 },
        { x: 120, y: 180 },
      ],
      [
        { x: 100, y: 180 },
        { x: 160, y: 180 },
      ]
    );
    expect(zeroPrev.scaleRatio).toBe(1);
    expect(zeroPrev.midpoint).toEqual({ x: 130, y: 180 });
    expect(zeroPrev.deltaX).toBeCloseTo(10, 6);
    expect(zeroPrev.deltaY).toBeCloseTo(0, 6);

    const zeroNext = computePinchTransform(
      [
        { x: 100, y: 180 },
        { x: 160, y: 180 },
      ],
      [
        { x: 150, y: 200 },
        { x: 150, y: 200 },
      ]
    );
    expect(zeroNext.scaleRatio).toBe(1);
    expect(zeroNext.midpoint).toEqual({ x: 150, y: 200 });
    expect(zeroNext.deltaX).toBeCloseTo(20, 6);
    expect(zeroNext.deltaY).toBeCloseTo(20, 6);

    const bothZero = computePinchTransform(
      [
        { x: 50, y: 50 },
        { x: 50, y: 50 },
      ],
      [
        { x: 75, y: 90 },
        { x: 75, y: 90 },
      ]
    );
    expect(bothZero.scaleRatio).toBe(1);
    expect(bothZero.deltaX).toBeCloseTo(25, 6);
    expect(bothZero.deltaY).toBeCloseTo(40, 6);
  });
});
