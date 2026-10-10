import { describe, expect, it } from 'vitest';
import { boxFromPoints, pointsFromBox } from './lineGeometry';

describe('boxFromPoints', () => {
  it('turns a horizontal line into a centred box', () => {
    expect(boxFromPoints([100, 200], [400, 200])).toEqual({ x: 100, y: 188, width: 300, height: 24, rotation: 0 });
  });

  it('rotates the box to point down', () => {
    expect(boxFromPoints([0, 0], [0, 100])).toEqual({ x: -50, y: 38, width: 100, height: 24, rotation: 90 });
  });
});

describe('pointsFromBox', () => {
  it('recovers the end points of a free line', () => {
    const [a, b] = pointsFromBox(boxFromPoints([10, 20], [110, 120]));
    expect(a[0]).toBeCloseTo(10, 1);
    expect(a[1]).toBeCloseTo(20, 1);
    expect(b[0]).toBeCloseTo(110, 1);
    expect(b[1]).toBeCloseTo(120, 1);
  });
});
