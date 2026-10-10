import { describe, expect, it } from 'vitest';
import { chooseSides, elbowPath, roundCorners, routePath, type RouteEnd } from './routing';
import { contains, crossesBox, inflate, type Bounds } from './geometry';
import type { Point, Side } from '../model/types';

const box = (x: number, y: number, width = 100, height = 50): Bounds => ({ x, y, width, height, round: false });
const at = (bounds: Bounds, side?: Side): RouteEnd => ({ bounds, side });

describe('chooseSides', () => {
  it('connects side-by-side items through facing left/right sides', () => {
    expect(chooseSides(at(box(0, 0)), at(box(300, 0)))).toEqual({ from: 'right', to: 'left' });
    expect(chooseSides(at(box(300, 0)), at(box(0, 0)))).toEqual({ from: 'left', to: 'right' });
  });

  it('connects stacked items through top/bottom', () => {
    expect(chooseSides(at(box(0, 0)), at(box(0, 300)))).toEqual({ from: 'bottom', to: 'top' });
  });

  it('keeps a pinned side and faces the other end toward it', () => {
    expect(chooseSides(at(box(0, 0), 'bottom'), at(box(300, 0)))).toEqual({ from: 'bottom', to: 'left' });
  });

  it('gives free ends no side', () => {
    expect(chooseSides({ point: [0, 0] }, at(box(300, 0)))).toEqual({ from: undefined, to: 'left' });
  });
});

describe('routePath: straight and curve', () => {
  it('runs straight between facing edges, leaving a gap', () => {
    expect(routePath({ from: at(box(0, 0)), to: at(box(300, 0)), route: 'straight', obstacles: [] })).toEqual([
      [110, 25],
      [290, 25],
    ]);
  });

  it('stops at the edge of a circle along a diagonal', () => {
    const circle: Bounds = { x: 0, y: 0, width: 100, height: 100, round: true };
    const [[sx, sy]] = routePath({ from: { bounds: circle }, to: at(box(400, 400, 100, 100)), route: 'straight', obstacles: [] });
    expect(sx).toBeCloseTo(50 + 60 / Math.SQRT2);
    expect(sy).toBeCloseTo(50 + 60 / Math.SQRT2);
  });

  it('draws nothing between overlapping items', () => {
    expect(routePath({ from: at(box(0, 0)), to: at(box(40, 0)), route: 'elbow', obstacles: [] })).toEqual([]);
  });

  it('curves out of one side and into the other', () => {
    const path = routePath({ from: at(box(0, 0)), to: at(box(300, 200)), route: 'curve', obstacles: [] });
    expect(path).toHaveLength(33);
    expect(path[0]).toEqual([110, 25]);
    expect(path[32]).toEqual([290, 225]);
    expect(path[1][0]).toBeGreaterThan(110);
    expect(Math.abs(path[1][1] - 25)).toBeLessThan(1);
  });

  it('remembers routes it has already worked out', () => {
    const input = { from: at(box(0, 0)), to: at(box(300, 200)), route: 'elbow' as const, obstacles: [] };
    expect(routePath(input)).toBe(routePath({ ...input, from: at(box(0, 0)) }));
  });
});

describe('elbowPath', () => {
  const right = (point: Point) => ({ point, dir: [1, 0] as Point });
  const left = (point: Point) => ({ point, dir: [-1, 0] as Point });

  it('stays straight when the sides line up', () => {
    expect(elbowPath(right([110, 25]), left([290, 25]), [])).toEqual([
      [110, 25],
      [290, 25],
    ]);
  });

  it("bends once through the middle when they don't", () => {
    expect(elbowPath(right([110, 25]), left([290, 225]), [])).toEqual([
      [110, 25],
      [200, 25],
      [200, 225],
      [290, 225],
    ]);
  });

  it('goes around an item in the way', () => {
    const wall = box(300, -100, 100, 250);
    const path = elbowPath(right([110, 25]), left([590, 25]), [box(0, 0), box(600, 0), wall]);
    expect(path[0]).toEqual([110, 25]);
    expect(path[path.length - 1]).toEqual([590, 25]);
    const keepOut = inflate(wall, 19);
    for (let i = 1; i < path.length; i++) expect(crossesBox(path[i - 1], path[i], keepOut)).toBe(false);
  });

  it('ignores a container around both ends', () => {
    expect(elbowPath(right([110, 25]), left([590, 25]), [box(-100, -100, 900, 300)])).toEqual([
      [110, 25],
      [590, 25],
    ]);
  });

  it('falls back to a simple route when boxed in', () => {
    const ring = [box(100, -60, 80, 10), box(100, 90, 80, 10), box(60, -60, 10, 160), box(200, -60, 10, 160)];
    const path = elbowPath(right([110, 25]), left([590, 25]), ring);
    expect(path[0]).toEqual([110, 25]);
    expect(path[path.length - 1]).toEqual([590, 25]);
  });
});

describe('elbow routes between close items', () => {
  // Boxes placed with below: at the default 24 px gap.
  const users = box(360, 200, 360, 200);
  const api = box(360, 424, 360, 200);
  const elbow = (from: Bounds, to: Bounds, obstacles: Bounds[]) => routePath({ from: at(from), to: at(to), route: 'elbow', obstacles });
  const pointsOf = (path: Point[]) => path.flatMap((p, i): Point[] => (i === 0 ? [p] : [[(path[i - 1][0] + p[0]) / 2, (path[i - 1][1] + p[1]) / 2], p]));

  it('draws a short straight arrow across the default gap', () => {
    expect(elbow(users, api, [users, api])).toEqual([
      [540, 410],
      [540, 414],
    ]);
  });

  it('stays inside a narrow gap when the items are offset', () => {
    const offset = box(460, 440, 360, 200);
    const path = elbow(users, offset, [users, offset]);
    expect(path[0]).toEqual([540, 410]);
    expect(path[path.length - 1]).toEqual([640, 430]);
    for (let i = 1; i < path.length; i++) {
      expect(path[i][1]).toBeGreaterThanOrEqual(path[i - 1][1]);
      expect(path[i][1]).toBeLessThanOrEqual(430);
    }
  });

  it('goes around an item between them, even at the default gap', () => {
    const db = box(360, 648, 360, 200);
    const path = elbow(users, db, [users, api, db]);
    expect(path[0]).toEqual([540, 410]);
    expect(path[path.length - 1]).toEqual([540, 638]);
    for (const p of pointsOf(path)) expect(contains(api, p)).toBe(false);
  });
});

describe('roundCorners', () => {
  it('replaces each corner with a short arc', () => {
    const out = roundCorners(
      [
        [0, 0],
        [100, 0],
        [100, 100],
      ],
      16,
    );
    expect(out[0]).toEqual([0, 0]);
    expect(out[1]).toEqual([84, 0]);
    expect(out[7]).toEqual([100, 16]);
    expect(out[out.length - 1]).toEqual([100, 100]);
    expect(out).toHaveLength(9);
  });
});
