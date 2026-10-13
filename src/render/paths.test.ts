import { describe, expect, it } from 'vitest';
import { flatten, headingAlong, partialPath, pathBox, pathLength, pointAlong, simplify } from './paths';
import type { Point } from '../model/types';

const L: Point[] = [
  [0, 0],
  [100, 0],
  [100, 100],
];

describe('paths', () => {
  it('measures a path', () => {
    expect(pathLength(L)).toBe(200);
  });

  it('cuts a path at a fraction of its length', () => {
    expect(partialPath(L, 0.75)).toEqual([
      [0, 0],
      [100, 0],
      [100, 50],
    ]);
    expect(partialPath(L, 0)).toEqual([]);
    expect(partialPath(L, 1)).toBe(L);
  });

  it('finds the point halfway along', () => {
    expect(pointAlong(L, 0.5)).toEqual([100, 0]);
  });

  it('boxes and flattens a path', () => {
    expect(pathBox(L)).toEqual({ x: 0, y: 0, width: 100, height: 100 });
    expect(flatten(L)).toEqual([0, 0, 100, 0, 100, 100]);
  });

  it('drops repeated points and the middle of straight runs', () => {
    expect(
      simplify([
        [0, 0],
        [0, 0],
        [50, 0],
        [100, 0],
        [100, 100],
      ]),
    ).toEqual(L);
  });
});

describe('headingAlong', () => {
  it('gives the direction of travel in degrees', () => {
    const elbow: Point[] = [[0, 0], [100, 0], [100, 100]];
    expect(headingAlong(elbow, 0.25)).toBeCloseTo(0);
    expect(headingAlong(elbow, 0.75)).toBeCloseTo(90);
    expect(headingAlong([[100, 0], [0, 0]], 0)).toBeCloseTo(180);
  });

  it('is 0 on an empty path', () => {
    expect(headingAlong([[5, 5]], 0.5)).toBe(0);
  });
});
