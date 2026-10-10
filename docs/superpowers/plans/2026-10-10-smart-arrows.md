# Smart Arrows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eraser-style connections:
- hover dots on items, drag to connect, draggable arrow ends, and drop-to-create;
- rounded-elbow arrows (plus curve and straight) that route around other items;
- labels, dashes and arrowheads;
- all of it represented in scene code.

**Architecture:**
- A pure routing engine (`geometry.ts`, `paths.ts`, `routing.ts`) turns a line's two ends into a path. Each end is an item with an optional pinned side, or a free point. Results are cached.
- Lines and arrows get one `Item.link` model, which replaces `connect` and box-style free lines. Migration converts old saves.
- `describeItem` takes a `DrawContext` (bounds, obstacles, background, icons). The editor and the exporter both draw routed paths through it.
- The editor adds a gesture layer: hover dots, connect drag, end handles, drop-to-create and label editing. Each completed gesture is one store action.

**Tech Stack:** Existing stack; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-10-10-smart-arrows-design.md`

## Global Constraints

- **Gaps and distances:**
  - End gap 10 px, stub 28 px, obstacle margin 20 px, corner radius 16 px, turn cost 60.
  - Curves are sampled to 32 segments; curve reach is max(40, 0.45 × distance).
- **Defaults:**
  - Route: `elbow` if either end is attached, otherwise `straight`.
  - Heads: `end` for arrows, `none` for lines.
  - Label size 28, weight 500, drawn in the line colour on a canvas-coloured chip. Labels show once draw progress reaches 0.5.
- **Editor sizes (screen px):** hover dots radius 6, snap distance 18, end handles radius 7, hit band 14. Drop-to-create needs at least 30 px of movement.
- **Undo:** each completed gesture is exactly one store action, so one undo step.
- **Scene code syntax:**
  - `id`, `id.side` or `[x, y]` ends joined by `->`, or `[[x1, y1], [x2, y2]]`;
  - keys `route`, `dash`, `heads`, `label`, `fontSize` on lines and arrows.
- **Tooling:** run unit tests with `node node_modules/vitest/vitest.mjs run …`, and delete `.vitest/` afterwards.
- Code blocks titled `title="<path>"` hold a file's full content.

## Review Focus

1. **Moving items while arrows are attached**, including items placed with `below`/`rightOf` helpers and arrows whose ends overlap. Arrows must follow or draw nothing, never crash or point at stale places. Pinned by the routing tests (Task 1) and the describe link tests (Task 2).
2. **Old data:** saves with `connect`, saves with box-style free lines, and older scene code like `arrow: a -> b` or `[[...]]`. These must load and look sensible. Pinned by `migrate.test.ts` and the reader tests (Task 2).
3. **Gestures interrupted mid-way:** Esc, releasing over the source item, releasing over another line, or tiny drags. These must not create junk items or extra undo steps. Pinned by the store tests for `connect`/`connectToNew` (Task 3) and the E2E steps (Task 4).
4. **Routing performance during playback and export,** with many arrows and obstacles. Pinned by the cache test (Task 1).
5. **AI-written arrow code:** `"[x, y] -> id"` unquoted, unknown sides, the same item at both ends. These need clear messages. Pinned by the reader tests (Task 2).

---

### Task 1: Routing engine

**Files:**
- Create: `src/render/geometry.ts`, `src/render/paths.ts`, `src/render/routing.ts`
- Test: `src/render/paths.test.ts`, `src/render/routing.test.ts`

**Interfaces:**
- Consumes: `Point`, `Side`, `Route` types. Task 2 adds these to `src/model/types.ts`, so this task adds them first (see Step 3).
- Produces:
  - `geometry.ts`: `interface Box`, `interface Bounds`, `boundsOf(item)`, `SIDES`, `NORMAL`, `center`, `sidePoint`, `inflate`, `contains`, `overlaps`, `crossesBox`
  - `paths.ts`: `flatten`, `pathLength`, `partialPath`, `pointAlong`, `pathBox`, `simplify`
  - `routing.ts`: `type RouteEnd`, `interface RouteInput`, `interface Port`, `END_GAP`, `STUB`, `MARGIN`, `CORNER_RADIUS`, `chooseSides`, `routePath`, `elbowPath`, `roundCorners`

- [ ] **Step 1: Write the failing tests**

```ts title="src/render/paths.test.ts"
import { describe, expect, it } from 'vitest';
import { flatten, partialPath, pathBox, pathLength, pointAlong, simplify } from './paths';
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
```

```ts title="src/render/routing.test.ts"
import { describe, expect, it } from 'vitest';
import { chooseSides, elbowPath, roundCorners, routePath, type RouteEnd } from './routing';
import { crossesBox, inflate, type Bounds } from './geometry';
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
```

- [ ] **Step 2: Run to verify failure**

Run: `node node_modules/vitest/vitest.mjs run src/render/paths.test.ts src/render/routing.test.ts`
Expected: FAIL. `./paths` and `./routing` can't be resolved.

- [ ] **Step 3: Add the shared types and implement**

In `src/model/types.ts`, add after the `Easing` type:

```ts
export type Point = [number, number];
export type Side = 'top' | 'right' | 'bottom' | 'left';
```

and change `export type Route = 'straight' | 'elbow';` to `export type Route = 'elbow' | 'curve' | 'straight';`.

In `src/model/lineGeometry.ts`, replace `export type Point = [number, number];` with `import type { Point } from './types';` plus `export type { Point };`, and add `Point` to the existing `./types` import if one exists.

```ts title="src/render/geometry.ts"
import type { Item, Point, Side } from '../model/types';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Bounds extends Box {
  /** Ellipse instead of rectangle when working out where a straight line leaves the item. */
  round: boolean;
}

export function boundsOf(item: Item): Bounds {
  return { x: item.x, y: item.y, width: item.width, height: item.height, round: item.type === 'circle' };
}

export const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];

/** Outward direction of each side. */
export const NORMAL: Record<Side, Point> = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };

export const center = (b: Box): Point => [b.x + b.width / 2, b.y + b.height / 2];

/** The middle of one side (also on the ellipse of a round item). */
export function sidePoint(b: Box, side: Side): Point {
  const [cx, cy] = center(b);
  if (side === 'top') return [cx, b.y];
  if (side === 'bottom') return [cx, b.y + b.height];
  if (side === 'left') return [b.x, cy];
  return [b.x + b.width, cy];
}

export const inflate = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, width: b.width + 2 * by, height: b.height + 2 * by });

/** Strictly inside (points on the border are outside). */
export const contains = (b: Box, [x, y]: Point): boolean => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height;

export const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Whether an axis-aligned segment passes through the inside of a box. */
export function crossesBox(a: Point, b: Point, box: Box): boolean {
  const minX = Math.min(a[0], b[0]);
  const maxX = Math.max(a[0], b[0]);
  const minY = Math.min(a[1], b[1]);
  const maxY = Math.max(a[1], b[1]);
  const inX = minX === maxX ? minX > box.x && minX < box.x + box.width : maxX > box.x && minX < box.x + box.width;
  const inY = minY === maxY ? minY > box.y && minY < box.y + box.height : maxY > box.y && minY < box.y + box.height;
  return inX && inY;
}
```

```ts title="src/render/paths.ts"
import type { Point } from '../model/types';
import type { Box } from './geometry';

export const flatten = (points: Point[]): number[] => points.flatMap(([x, y]) => [x, y]);

export function pathLength(points: Point[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return length;
}

/** The first `fraction` (0..1) of a path. */
export function partialPath(points: Point[], fraction: number): Point[] {
  if (points.length < 2 || fraction >= 1) return points;
  if (fraction <= 0) return [];
  let remaining = pathLength(points) * fraction;
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (remaining >= length) {
      out.push(points[i]);
      remaining -= length;
      continue;
    }
    const k = length === 0 ? 0 : remaining / length;
    out.push([x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]);
    break;
  }
  return out;
}

/** The point a fraction (0..1) of the way along a path. */
export function pointAlong(points: Point[], fraction: number): Point {
  const part = partialPath(points, fraction);
  return part[part.length - 1] ?? points[0] ?? [0, 0];
}

export function pathBox(points: Point[]): Box {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Drops repeated points and the middle of straight runs. */
export function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last[0] - p[0]) < 1e-6 && Math.abs(last[1] - p[1]) < 1e-6) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const cross = (last[0] - a[0]) * (p[1] - last[1]) - (last[1] - a[1]) * (p[0] - last[0]);
      const ahead = (last[0] - a[0]) * (p[0] - last[0]) + (last[1] - a[1]) * (p[1] - last[1]) >= 0;
      if (Math.abs(cross) < 1e-6 && ahead) {
        out[out.length - 1] = p;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}
```

```ts title="src/render/routing.ts"
import type { Point, Route, Side } from '../model/types';
import { center, contains, crossesBox, inflate, NORMAL, overlaps, sidePoint, type Bounds, type Box } from './geometry';
import { simplify } from './paths';

/** One end of a route: an item (with the side it must use, if pinned) or a free point. */
export type RouteEnd = { bounds: Bounds; side?: Side } | { point: Point };

export interface RouteInput {
  from: RouteEnd;
  to: RouteEnd;
  route: Route;
  /** Items elbow routes go around. */
  obstacles: Box[];
}

/** Where a route meets an item: just outside a side, heading out of it. Free ends have no heading. */
export interface Port {
  point: Point;
  dir?: Point;
}

/** Space between a line's end and the item it touches. */
export const END_GAP = 10;
/** Straight run out of (and into) a side before an elbow turns. */
export const STUB = 28;
/** Room elbow routes keep around other items. */
export const MARGIN = 20;
export const CORNER_RADIUS = 16;
const TURN_COST = 60;
const CURVE_SAMPLES = 32;
const CACHE_LIMIT = 500;

const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const DIRECTIONS: Point[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const add = (p: Point, d: Point, k: number): Point => [p[0] + d[0] * k, p[1] + d[1] * k];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const pointBox = ([x, y]: Point): Box => ({ x, y, width: 0, height: 0 });
const boxOf = (end: RouteEnd): Box => ('bounds' in end ? end.bounds : pointBox(end.point));

/** Facing sides: left/right when the horizontal gap is at least the vertical one, else top/bottom. */
function facingSides(a: Box, b: Box): { from: Side; to: Side } {
  const [ax, ay] = center(a);
  const [bx, by] = center(b);
  const gapX = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
  const gapY = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
  const from: Side = gapX >= gapY ? (bx >= ax ? 'right' : 'left') : by >= ay ? 'bottom' : 'top';
  return { from, to: OPPOSITE[from] };
}

/** Sides for both ends: pinned sides as given, other attached ends facing what they connect to. */
export function chooseSides(from: RouteEnd, to: RouteEnd): { from?: Side; to?: Side } {
  const pinnedFrom = 'bounds' in from ? from.side : undefined;
  const pinnedTo = 'bounds' in to ? to.side : undefined;
  const a = pinnedFrom ? pointBox(sidePoint(boxOf(from), pinnedFrom)) : boxOf(from);
  const b = pinnedTo ? pointBox(sidePoint(boxOf(to), pinnedTo)) : boxOf(to);
  const facing = facingSides(a, b);
  return {
    from: 'bounds' in from ? (pinnedFrom ?? facing.from) : undefined,
    to: 'bounds' in to ? (pinnedTo ?? facing.to) : undefined,
  };
}

function port(end: RouteEnd, side?: Side): Port {
  if ('point' in end) return { point: end.point };
  if (!side) return { point: center(end.bounds) };
  const dir = NORMAL[side];
  return { point: add(sidePoint(end.bounds, side), dir, END_GAP), dir };
}

const cache = new Map<string, Point[]>();

/** The path a line takes between its ends; empty when there is nothing sensible to draw. Cached. */
export function routePath(input: RouteInput): Point[] {
  const key = JSON.stringify(input);
  let path = cache.get(key);
  if (!path) {
    path = computeRoute(input);
    if (cache.size >= CACHE_LIMIT) cache.clear();
    cache.set(key, path);
  }
  return path;
}

function computeRoute({ from, to, route, obstacles }: RouteInput): Point[] {
  if ('bounds' in from && 'bounds' in to && overlaps(inflate(from.bounds, END_GAP), inflate(to.bounds, END_GAP))) return [];
  if (route === 'straight') return straightPath(from, to);
  const sides = chooseSides(from, to);
  const a = port(from, sides.from);
  const b = port(to, sides.to);
  if (Math.hypot(b.point[0] - a.point[0], b.point[1] - a.point[1]) < 1) return [];
  return route === 'curve' ? curvePath(a, b) : roundCorners(elbowPath(a, b, obstacles), CORNER_RADIUS);
}

function straightPath(from: RouteEnd, to: RouteEnd): Point[] {
  const aim = (end: RouteEnd): Point => ('point' in end ? end.point : end.side ? sidePoint(end.bounds, end.side) : center(end.bounds));
  const a = aim(from);
  const b = aim(to);
  const start = 'point' in from ? a : exit(from, b);
  const end = 'point' in to ? b : exit(to, a);
  if (dot(sub(end, start), sub(b, a)) <= 0) return [];
  return [start, end];
}

/** Where a straight line aimed at `toward` leaves an item (at its pinned side, or its edge), plus the gap. */
function exit(end: { bounds: Bounds; side?: Side }, toward: Point): Point {
  if (end.side) return add(sidePoint(end.bounds, end.side), NORMAL[end.side], END_GAP);
  const [cx, cy] = center(end.bounds);
  const dx = toward[0] - cx;
  const dy = toward[1] - cy;
  const length = Math.hypot(dx, dy);
  if (length === 0) return [cx, cy];
  const hw = end.bounds.width / 2;
  const hh = end.bounds.height / 2;
  const scale = end.bounds.round
    ? 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2)
    : Math.min(dx === 0 ? Infinity : hw / Math.abs(dx), dy === 0 ? Infinity : hh / Math.abs(dy));
  return [cx + dx * scale + (dx / length) * END_GAP, cy + dy * scale + (dy / length) * END_GAP];
}

function curvePath(a: Port, b: Port): Point[] {
  const distance = Math.hypot(b.point[0] - a.point[0], b.point[1] - a.point[1]);
  const reach = Math.max(40, distance * 0.45);
  const toward = (from: Point, to: Point): Point => {
    const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    return [(to[0] - from[0]) / d, (to[1] - from[1]) / d];
  };
  const c1 = add(a.point, a.dir ?? toward(a.point, b.point), reach);
  const c2 = add(b.point, b.dir ?? toward(b.point, a.point), reach);
  const out: Point[] = [];
  for (let i = 0; i <= CURVE_SAMPLES; i++) {
    const t = i / CURVE_SAMPLES;
    const mt = 1 - t;
    const w = [mt * mt * mt, 3 * mt * mt * t, 3 * mt * t * t, t * t * t];
    out.push([
      w[0] * a.point[0] + w[1] * c1[0] + w[2] * c2[0] + w[3] * b.point[0],
      w[0] * a.point[1] + w[1] * c1[1] + w[2] * c2[1] + w[3] * b.point[1],
    ]);
  }
  return out;
}

/** Right-angle path between two ports, around obstacles; corners are not rounded yet. */
export function elbowPath(a: Port, b: Port, obstacles: Box[]): Point[] {
  const start = a.dir ? add(a.point, a.dir, STUB) : a.point;
  const end = b.dir ? add(b.point, b.dir, STUB) : b.point;
  const arrive: Point | undefined = b.dir ? [-b.dir[0], -b.dir[1]] : undefined;
  // An item whose padded box holds a stub surrounds that end (a container), so it isn't in the way.
  const blocks = obstacles.map((o) => inflate(o, MARGIN)).filter((o) => !contains(o, start) && !contains(o, end));
  const middle = simpleRoute(start, a.dir, end, arrive, blocks) ?? gridRoute(start, a.dir, end, arrive, blocks) ?? zRoute(start, a.dir, end);
  return simplify([a.point, ...middle, b.point]);
}

const crossesAny = (path: Point[], blocks: Box[]) => path.some((p, i) => i > 0 && blocks.some((box) => crossesBox(path[i - 1], p, box)));

/** The obvious route (a Z through the middle, or an L) if it neither doubles back nor crosses an obstacle. */
function simpleRoute(start: Point, leave: Point | undefined, end: Point, arrive: Point | undefined, blocks: Box[]): Point[] | undefined {
  const horizontalStart = leave ? leave[1] === 0 : Math.abs(end[0] - start[0]) >= Math.abs(end[1] - start[1]);
  const horizontalEnd = arrive ? arrive[1] === 0 : horizontalStart;
  let path: Point[];
  if (horizontalStart && horizontalEnd) {
    const mx = (start[0] + end[0]) / 2;
    path = [start, [mx, start[1]], [mx, end[1]], end];
  } else if (!horizontalStart && !horizontalEnd) {
    const my = (start[1] + end[1]) / 2;
    path = [start, [start[0], my], [end[0], my], end];
  } else if (horizontalStart) path = [start, [end[0], start[1]], end];
  else path = [start, [start[0], end[1]], end];
  path = simplify(path);
  if (path.length >= 2) {
    const first = sub(path[1], path[0]);
    const last = sub(path[path.length - 1], path[path.length - 2]);
    if ((leave && dot(first, leave) <= 0) || (arrive && dot(last, arrive) <= 0)) return undefined;
  }
  return crossesAny(path, blocks) ? undefined : path;
}

function zRoute(start: Point, leave: Point | undefined, end: Point): Point[] {
  const horizontal = leave ? leave[1] === 0 : Math.abs(end[0] - start[0]) >= Math.abs(end[1] - start[1]);
  if (horizontal) {
    const mx = (start[0] + end[0]) / 2;
    return [start, [mx, start[1]], [mx, end[1]], end];
  }
  const my = (start[1] + end[1]) / 2;
  return [start, [start[0], my], [end[0], my], end];
}

const sortedUnique = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
const isReverse = (a: number, b: number) =>
  a >= 0 && b >= 0 && DIRECTIONS[a][0] === -DIRECTIONS[b][0] && DIRECTIONS[a][1] === -DIRECTIONS[b][1];

interface State {
  i: number;
  j: number;
  /** Heading index into DIRECTIONS, -1 before the first move of a free end. */
  d: number;
  g: number;
  f: number;
  key: number;
}

/**
 * A* over a sparse grid: lines through both stubs, their midpoint and every obstacle edge. Turns cost
 * extra (fewer, cleaner bends) and the path never reverses.
 */
function gridRoute(start: Point, leave: Point | undefined, end: Point, arrive: Point | undefined, blocks: Box[]): Point[] | undefined {
  const xs = sortedUnique([start[0], end[0], (start[0] + end[0]) / 2, ...blocks.flatMap((b) => [b.x, b.x + b.width])]);
  const ys = sortedUnique([start[1], end[1], (start[1] + end[1]) / 2, ...blocks.flatMap((b) => [b.y, b.y + b.height])]);
  const pointAt = (i: number, j: number): Point => [xs[i], ys[j]];
  // Five headings per crossing: d + 1 runs 0..4.
  const keyOf = (i: number, j: number, d: number) => (i * ys.length + j) * 5 + d + 1;
  const heading = (dir?: Point) => (dir ? DIRECTIONS.findIndex((v) => v[0] === dir[0] && v[1] === dir[1]) : -1);
  const [endI, endJ] = [xs.indexOf(end[0]), ys.indexOf(end[1])];
  const estimate = (i: number, j: number) => Math.abs(xs[i] - end[0]) + Math.abs(ys[j] - end[1]);
  const arriveHeading = heading(arrive);

  const first: State = { i: xs.indexOf(start[0]), j: ys.indexOf(start[1]), d: heading(leave), g: 0, f: 0, key: 0 };
  first.key = keyOf(first.i, first.j, first.d);
  first.f = estimate(first.i, first.j);
  const cost = new Map<number, number>([[first.key, 0]]);
  const parent = new Map<number, number>();
  const open = new MinHeap<State>((a, b) => a.f - b.f);
  open.push(first);
  let goal: { key: number; cost: number } | undefined;

  while (open.size > 0) {
    const s = open.pop()!;
    if (s.g > (cost.get(s.key) ?? Infinity)) continue;
    if (goal && s.f >= goal.cost) break;
    if (s.i === endI && s.j === endJ) {
      const finish = arriveHeading < 0 || s.d === arriveHeading ? 0 : isReverse(s.d, arriveHeading) ? Infinity : TURN_COST;
      if (!goal || s.g + finish < goal.cost) goal = { key: s.key, cost: s.g + finish };
      continue;
    }
    for (let d = 0; d < DIRECTIONS.length; d++) {
      if (isReverse(s.d, d)) continue;
      const ni = s.i + DIRECTIONS[d][0];
      const nj = s.j + DIRECTIONS[d][1];
      if (ni < 0 || nj < 0 || ni >= xs.length || nj >= ys.length) continue;
      const from = pointAt(s.i, s.j);
      const to = pointAt(ni, nj);
      if (blocks.some((box) => contains(box, to) || crossesBox(from, to, box))) continue;
      const g = s.g + Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]) + (s.d >= 0 && s.d !== d ? TURN_COST : 0);
      const key = keyOf(ni, nj, d);
      if (g >= (cost.get(key) ?? Infinity)) continue;
      cost.set(key, g);
      parent.set(key, s.key);
      open.push({ i: ni, j: nj, d, g, f: g + estimate(ni, nj), key });
    }
  }
  if (!goal || goal.cost === Infinity) return undefined;
  const points: Point[] = [];
  for (let key: number | undefined = goal.key; key !== undefined; key = parent.get(key)) {
    const cell = Math.floor(key / 5);
    points.push(pointAt(Math.floor(cell / ys.length), cell % ys.length));
  }
  return simplify(points.reverse());
}

/** Rounds each interior corner with a short arc (radius limited by the neighbouring segments). */
export function roundCorners(points: Point[], radius: number): Point[] {
  if (points.length < 3) return points;
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i - 1];
    const [cx, cy] = points[i];
    const [nx, ny] = points[i + 1];
    const inLength = Math.hypot(cx - px, cy - py);
    const outLength = Math.hypot(nx - cx, ny - cy);
    const r = Math.min(radius, inLength / 2, outLength / 2);
    if (r < 0.5) {
      out.push(points[i]);
      continue;
    }
    const a: Point = [cx - ((cx - px) / inLength) * r, cy - ((cy - py) / inLength) * r];
    const b: Point = [cx + ((nx - cx) / outLength) * r, cy + ((ny - cy) / outLength) * r];
    for (let s = 0; s <= 6; s++) {
      const t = s / 6;
      const mt = 1 - t;
      out.push([mt * mt * a[0] + 2 * mt * t * cx + t * t * b[0], mt * mt * a[1] + 2 * mt * t * cy + t * t * b[1]]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

class MinHeap<T> {
  private items: T[] = [];
  constructor(private readonly less: (a: T, b: T) => number) {}

  get size(): number {
    return this.items.length;
  }

  push(item: T): void {
    const items = this.items;
    items.push(item);
    let i = items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.less(items[i], items[p]) >= 0) break;
      [items[i], items[p]] = [items[p], items[i]];
      i = p;
    }
  }

  pop(): T | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length > 0 && last !== undefined) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < items.length && this.less(items[l], items[m]) < 0) m = l;
        if (r < items.length && this.less(items[r], items[m]) < 0) m = r;
        if (m === i) break;
        [items[i], items[m]] = [items[m], items[i]];
        i = m;
      }
    }
    return top;
  }
}
```

- [ ] **Step 4: Run tests and type-check**

Run: `node node_modules/vitest/vitest.mjs run && ./node_modules/.bin/tsc --noEmit -p .`
Expected:
- The new tests pass and the existing suite still passes. The new `Route` value `curve` only widens a union.
- tsc may flag places that switch on `Route`. Fix only type narrowing, and add no behaviour.

- [ ] **Step 5: Commit**

```bash
git add src/render src/model/types.ts src/model/lineGeometry.ts
git commit -m "feat: routing engine for elbow, curve and straight connections"
```

---
### Task 2: One `link` model for every line and arrow

This task switches the whole app to `Item.link` in one go: model, migration, persistence, drawing, editor basics, properties and scene code. The type checker must pass at the end of the task.

**Files:**
- Create: `src/model/links.ts`, `src/model/migrate.ts`
- Replace: `src/render/describe.ts`, `src/export/drawScene.ts`, `src/render/describe.test.ts`, `src/scene/compare.ts`, `src/scene/serialize.ts`
- Delete: `src/render/connectors.ts`, `src/render/connectors.test.ts`
- Modify:
  - model: `src/model/types.ts`, `src/model/createItem.ts`, `src/model/ids.ts`
  - store: `src/store/persistence.ts`, `src/store/useEditor.ts`, `src/store/editorStore.ts`
  - editor: `src/canvas/EditorStage.tsx`, `src/panels/PropertiesPanel.tsx`, `src/styles.css`
  - scene code: `src/scene/format.ts`, `src/scene/read.ts`, `src/scene/resolve.ts`, `src/scene/patch.ts`
- Test: `src/model/links.test.ts`, `src/model/migrate.test.ts`. Update:
  - `src/model/createItem.test.ts`, `src/model/ids.test.ts`
  - `src/store/editorStore.test.ts`, `src/store/persistence.test.ts`
  - `src/scene/read.test.ts`, `src/scene/resolve.test.ts`, `src/scene/serialize.test.ts`, `src/scene/compare.test.ts`, `src/scene/patch.test.ts`

**Interfaces:**
- Consumes: Task 1 (`routePath`, `RouteEnd`, `boundsOf`, `Bounds`, `Box`, paths helpers).
- Produces:
  - types: `type Heads`, `type LinkEnd`, `interface Link`, `Item.link?: Link`. `Connection` and `Item.connect` are removed.
  - `links.ts`: `endItem(end)`, `linksTo(item, id)`, `defaultRoute(from, to)`, `defaultHeads(type)`, `withEnd(link, which, end)`, `moveLink(link, dx, dy)`, `endCenter(end, items, fallback)`
  - `createItem.ts`: `LINK_LABEL_SIZE`, `linkLabel(content, fontSize?)`; lines and arrows created with free ends
  - `migrate.ts`: `migrateProject(project)`
  - `describe.ts`: `interface DrawContext { icon; bounds; obstacles; background }`, `drawContext(project, icon)`, `linkPath(item, ctx)`, `describeItem(item, resolved, ctx)`; `ItemDesc.hitPath?`
  - scene code: `SceneItem.link`, `route`, `dash`, `heads`; `SIDE_NAMES`, `ROUTE_NAMES`, `HEAD_NAMES`; `linkValue(link)` (serialize); `sameEnd`, `sameLink` (compare)

- [ ] **Step 1: Write the failing tests**

```ts title="src/model/links.test.ts"
import { describe, expect, it } from 'vitest';
import { defaultRoute, endCenter, linksTo, moveLink, withEnd } from './links';
import { createItem } from './createItem';
import type { Item, Link } from './types';

const link: Link = { from: { item: 'a' }, to: { point: [100, 0] }, route: 'elbow', dash: false, heads: 'end' };

describe('links', () => {
  it('routes elbow once an end is attached, straight between free points', () => {
    expect(defaultRoute({ item: 'a' }, { point: [0, 0] })).toBe('elbow');
    expect(defaultRoute({ point: [0, 0] }, { point: [1, 1] })).toBe('straight');
  });

  it('knows which items a line is attached to', () => {
    const arrow: Item = { ...createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }), link };
    expect(linksTo(arrow, 'a')).toBe(true);
    expect(linksTo(arrow, 'b')).toBe(false);
  });

  it('replaces one end', () => {
    expect(withEnd(link, 'to', { item: 'b', side: 'left' })).toEqual({ ...link, to: { item: 'b', side: 'left' } });
  });

  it('moves only free ends', () => {
    expect(moveLink(link, 10, 5)).toEqual({ ...link, to: { point: [110, 5] } });
  });

  it('finds where an end is', () => {
    const box = createItem('rect', { center: { x: 300, y: 200 }, time: 0, projectDuration: 10, existing: [] });
    expect(endCenter({ item: box.id }, [box], [0, 0])).toEqual([300, 200]);
    expect(endCenter({ point: [5, 6] }, [], [0, 0])).toEqual([5, 6]);
    expect(endCenter({ item: 'gone' }, [], [7, 8])).toEqual([7, 8]);
  });
});
```

```ts title="src/model/migrate.test.ts"
import { describe, expect, it } from 'vitest';
import { migrateProject } from './migrate';
import { createItem } from './createItem';
import { defaultProject } from './defaults';
import type { Item, ItemType } from './types';

const make = (type: ItemType): Item => createItem(type, { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });

describe('migrateProject', () => {
  it('returns the same project when nothing needs changing', () => {
    const project = { ...defaultProject(), items: [make('rect'), make('arrow')] };
    expect(migrateProject(project)).toBe(project);
  });

  it('turns an old connection into attached ends, keeping its route', () => {
    const old = { ...make('arrow'), link: undefined, connect: { from: 'box1', to: 'box2', route: 'elbow' } } as unknown as Item;
    const [item] = migrateProject({ ...defaultProject(), items: [old] }).items;
    expect(item.link).toEqual({ from: { item: 'box1' }, to: { item: 'box2' }, route: 'elbow', dash: false, heads: 'end' });
    expect('connect' in item).toBe(false);
  });

  it('turns an old box-style free line into free ends', () => {
    const old = { ...make('line'), link: undefined, x: 100, y: 188, width: 300, height: 24, rotation: 0 };
    expect(migrateProject({ ...defaultProject(), items: [old] }).items[0].link).toEqual({
      from: { point: [100, 200] },
      to: { point: [400, 200] },
      route: 'straight',
      dash: false,
      heads: 'none',
    });
  });

  it('renames uuid ids inside link ends', () => {
    const box = { ...make('rect'), id: 'a1b2c3d4-0000-4000-8000-000000000000' };
    const arrow: Item = { ...make('arrow'), link: { ...make('arrow').link!, from: { item: box.id } } };
    expect(migrateProject({ ...defaultProject(), items: [box, arrow] }).items[1].link!.from).toEqual({ item: 'box1' });
  });
});
```

```ts title="src/render/describe.test.ts"
import { describe, expect, it } from 'vitest';
import { describeItem, drawContext, iconRenderSize, type DrawContext, type IconLookup } from './describe';
import type { Bounds } from './geometry';
import { REST } from '../engine/resolveItem';
import { createItem, defaultLabel, linkLabel } from '../model/createItem';
import { defaultProject } from '../model/defaults';
import type { Item, ItemType, Link } from '../model/types';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const noIcons: IconLookup = () => undefined;
const ctx = (over: Partial<DrawContext> = {}): DrawContext => ({
  icon: noIcons,
  bounds: () => undefined,
  obstacles: [],
  background: '#0b0b0c',
  ...over,
});
const make = (type: ItemType, over: Partial<Item> = {}): Item => ({
  ...createItem(type, { center: { x: 200, y: 100 }, time: 0, projectDuration: 10, existing: [], measure }),
  ...over,
});
const kinds = (item: Item, resolved = REST, icons = noIcons) =>
  describeItem(item, resolved, ctx({ icon: icons })).children.map((c) => c.kind);

describe('describeItem group', () => {
  it('sits at the item center plus the animation offset', () => {
    const rect = make('rect', { x: 10, y: 20, width: 100, height: 50, rotation: 30, opacity: 0.5 });
    const { group } = describeItem(rect, { ...REST, dx: 5, dy: -5, scale: 0.8, opacity: 0.5 }, ctx());
    expect(group).toEqual({ x: 65, y: 40, offsetX: 50, offsetY: 25, rotation: 30, scaleX: 0.8, scaleY: 0.8, opacity: 0.25 });
  });

  it('uses the item box as the hit box', () => {
    expect(describeItem(make('rect', { width: 100, height: 50 }), REST, ctx()).hitBox).toEqual({ x: 0, y: 0, width: 100, height: 50 });
  });
});

describe('describeItem shapes', () => {
  it('draws a rect with a centered label', () => {
    const rect = make('rect', { text: defaultLabel() });
    const { children } = describeItem(rect, REST, ctx());
    expect(children.map((c) => c.kind)).toEqual(['Rect', 'Text']);
    expect(children[1].config).toMatchObject({ text: 'Label', align: 'center', verticalAlign: 'middle', width: rect.width });
  });

  it('caps the corner radius at half the shortest side', () => {
    const rect = make('rect', { width: 100, height: 40, style: { ...make('rect').style, cornerRadius: 999 } });
    expect(describeItem(rect, REST, ctx()).children[0].config.cornerRadius).toBe(20);
  });

  it('draws circles as ellipses filling the box', () => {
    const circle = make('circle', { width: 200, height: 100 });
    expect(describeItem(circle, REST, ctx()).children[0]).toMatchObject({
      kind: 'Ellipse',
      config: { x: 100, y: 50, radiusX: 100, radiusY: 50 },
    });
  });
});

describe('describeItem text', () => {
  it('slices text for the typewriter and left-aligns while typing', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, content: 'Hello world' } });
    const [node] = describeItem(text, { ...REST, textProgress: 0.5 }, ctx()).children;
    expect(node.config).toMatchObject({ text: 'Hello ', align: 'left' });
  });

  it('draws a pill behind the text when enabled', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, pill: { enabled: true, color: '#333333', padding: 16 } } });
    const { children } = describeItem(text, REST, ctx());
    expect(children.map((c) => c.kind)).toEqual(['Rect', 'Text']);
    expect(children[0].config.fill).toBe('#333333');
    expect(children[1].config.x).toBe(16);
  });
});

describe('describeItem icons', () => {
  it('draws the icon image looked up at the render size bucket', () => {
    const image = {} as CanvasImageSource;
    const calls: unknown[][] = [];
    const lookup: IconLookup = (...args) => {
      calls.push(args);
      return image;
    };
    const icon = make('icon', { width: 160, height: 160 });
    const [node] = describeItem(icon, REST, ctx({ icon: lookup })).children;
    expect(calls).toEqual([['database', icon.style.stroke, icon.style.strokeWidth, 160]]);
    expect(node).toMatchObject({ kind: 'Image', config: { width: 160, height: 160, image } });
  });

  it('skips icons whose image is not loaded yet', () => {
    expect(kinds(make('icon'))).toEqual([]);
  });

  it('rounds the render size up to 32 px buckets', () => {
    expect(iconRenderSize({ width: 100, height: 60 })).toBe(128);
  });
});

describe('describeItem lines and arrows', () => {
  const boxes: Record<string, Bounds> = {
    a: { x: 0, y: 0, width: 100, height: 50, round: false },
    b: { x: 300, y: 0, width: 100, height: 50, round: false },
  };
  const linked = ctx({ bounds: (id) => boxes[id], obstacles: Object.values(boxes) });
  const arrow = (look: Partial<Link> = {}, over: Partial<Item> = {}) =>
    make('arrow', { link: { from: { item: 'a' }, to: { item: 'b' }, route: 'elbow', dash: false, heads: 'end', ...look }, ...over });

  it('draws from item to item with an arrowhead at the end', () => {
    expect(describeItem(arrow(), REST, linked).children[0]).toMatchObject({
      kind: 'Arrow',
      config: { points: [110, 25, 290, 25], pointerAtBeginning: false, pointerAtEnding: true },
    });
  });

  it('draws heads at both ends, or a plain line for none', () => {
    expect(describeItem(arrow({ heads: 'both' }), REST, linked).children[0].config).toMatchObject({
      pointerAtBeginning: true,
      pointerAtEnding: true,
    });
    expect(describeItem(arrow({ heads: 'none' }), REST, linked).children[0].kind).toBe('Line');
  });

  it('dashes the line when asked', () => {
    expect(describeItem(arrow({ dash: true }), REST, linked).children[0].config.dash).toEqual([12, 10]);
  });

  it('draws free ends where they are', () => {
    const line = make('line', { link: { from: { point: [0, 0] }, to: { point: [100, 0] }, route: 'straight', dash: false, heads: 'none' } });
    expect(describeItem(line, REST, ctx()).children[0]).toMatchObject({ kind: 'Line', config: { points: [0, 0, 100, 0] } });
  });

  it('draws along the path with draw progress', () => {
    expect(describeItem(arrow(), { ...REST, drawProgress: 0.5 }, linked).children[0].config.points).toEqual([110, 25, 200, 25]);
  });

  it('pivots about the middle of its path', () => {
    expect(describeItem(arrow(), { ...REST, dy: 10 }, linked).group).toMatchObject({ x: 200, y: 35, offsetX: 200, offsetY: 25, rotation: 0 });
  });

  it('draws nothing when an end is missing', () => {
    expect(describeItem(arrow({ to: { item: 'gone' } }), REST, linked).children).toEqual([]);
  });

  it('puts the label on a chip in the middle, once drawing reaches it', () => {
    const labelled = arrow({}, { text: linkLabel('HTTPS') });
    const nodes = describeItem(labelled, REST, linked).children;
    expect(nodes.map((n) => n.kind)).toEqual(['Arrow', 'Rect', 'Text']);
    expect(nodes[1].config.fill).toBe('#0b0b0c');
    expect(nodes[2].config).toMatchObject({ text: 'HTTPS', fill: labelled.style.stroke });
    expect((nodes[1].config.x as number) + (nodes[1].config.width as number) / 2).toBeCloseTo(200);
    expect(describeItem(labelled, { ...REST, drawProgress: 0.4 }, linked).children.map((n) => n.kind)).toEqual(['Arrow']);
  });

  it('gives a hit path along the whole route', () => {
    expect(describeItem(arrow(), { ...REST, drawProgress: 0.2 }, linked).hitPath).toEqual([110, 25, 290, 25]);
  });
});

describe('drawContext', () => {
  it('collects bounds and obstacles of placed items, not lines', () => {
    const box = make('rect');
    const line = make('line');
    const context = drawContext({ ...defaultProject(), items: [box, line] }, noIcons);
    expect(context.bounds(box.id)).toMatchObject({ x: box.x, width: box.width });
    expect(context.bounds(line.id)).toBeUndefined();
    expect(context.obstacles).toHaveLength(1);
  });
});
```

Update the existing tests:

- **`src/model/createItem.test.ts`:** append inside `describe('createItem')`:

```ts
  it('gives lines and arrows free ends either side of the centre', () => {
    expect(createItem('arrow', base).link).toEqual({ from: { point: [380, 960] }, to: { point: [700, 960] }, route: 'straight', dash: false, heads: 'end' });
    expect(createItem('line', base).link!.heads).toBe('none');
  });
```

- **`src/model/ids.test.ts`:** in "gives uuid ids readable replacements and updates connections", replace the `arrow` literal's `connect: …` with `link: { from: { item: box.id }, to: { item: 'box1' }, route: 'straight', dash: false, heads: 'end' }`. Replace the last expectation with `expect(out.items[2].link).toMatchObject({ from: { item: 'box2' }, to: { item: 'box1' } });`.
- **`src/store/editorStore.test.ts`:** in "removeItem also removes lines and arrows connected to it", replace `{ connect: { from: a, to: b, route: 'straight' } }` with `{ link: { from: { item: a }, to: { item: b }, route: 'elbow', dash: false, heads: 'end' } }`.
- **`src/store/persistence.test.ts`:** append inside the describe:

```ts
  it('rejects a link with a broken end', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    project.items.push({ ...arrow, link: { ...arrow.link!, to: { item: 3 } as never } });
    storage.setItem(STORAGE_KEY, JSON.stringify(project));
    expect(loadProject(storage)).toBeNull();
  });

  it('accepts connections saved before links (migrated on load)', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    project.items.push({ ...arrow, link: undefined, connect: { from: 'a', to: 'b', route: 'straight' } } as never);
    storage.setItem(STORAGE_KEY, JSON.stringify(project));
    expect(loadProject(storage)).not.toBeNull();
  });
```

- **`src/scene/read.test.ts`:** replace the test "reads connected and free lines" with:

```ts
  it('reads lines between items, sides and points', () => {
    expect(item({ arrow: 'users -> db' }).link).toEqual({ from: { item: 'users' }, to: { item: 'db' } });
    expect(item({ arrow: 'users.right -> db.left' }).link).toEqual({ from: { item: 'users', side: 'right' }, to: { item: 'db', side: 'left' } });
    expect(item({ arrow: 'users -> [600, 900]' }).link).toEqual({ from: { item: 'users' }, to: { point: [600, 900] } });
    expect(item({ line: [[0, 0], [100, 50]] }).link).toEqual({ from: { point: [0, 0] }, to: { point: [100, 50] } });
  });

  it('rejects broken line ends', () => {
    expect(messages({ items: [{ arrow: 'a -> a' }] })[0]).toContain('itself');
    expect(messages({ items: [{ arrow: 'nonsense' }] })[0]).toContain('"a -> b"');
    expect(messages({ items: [{ arrow: 'a.rigth -> b' }] })[0]).toContain('did you mean "right"');
    expect(messages({ items: [{ arrow: 'a -> 12 34' }] })[0]).toContain('is not an item id');
  });

  it('reads route, dash, heads and label', () => {
    expect(item({ arrow: 'a -> b', route: 'curve', dash: true, heads: 'both', label: 'HTTPS' })).toMatchObject({
      route: 'curve',
      dash: true,
      heads: 'both',
      label: 'HTTPS',
    });
    expect(messages({ items: [{ arrow: 'a -> b', heads: 'tail' }] })[0]).toContain('unknown heads');
    expect(messages({ items: [{ text: 'a', label: 'x' }] })[0]).toBe('"label" doesn\'t apply to text items');
  });
```

- **`src/scene/resolve.test.ts`:**
  - Replace "turns free line points into a line box" with:

```ts
  it('keeps free line points as free ends, straight by default', () => {
    const p = ok('items:\n  - line: [[100, 200], [400, 200]]\n');
    expect(byId(p, 'line1').link).toEqual({ from: { point: [100, 200] }, to: { point: [400, 200] }, route: 'straight', dash: false, heads: 'none' });
  });
```

  - In "connects two items", expect `.link` to equal `{ from: { item: 'a' }, to: { item: 'b' }, route: 'elbow', dash: false, heads: 'end' }`.
  - Append inside `describe('connectors')`:

```ts
  it('reads sides, a free end, the look and a label', () => {
    const p = ok('items:\n  - id: a\n    box: A\n  - arrow: a.bottom -> [540, 1500]\n    dash: true\n    heads: both\n    label: request\n    fontSize: 32\n');
    expect(byId(p, 'arrow1').link).toEqual({ from: { item: 'a', side: 'bottom' }, to: { point: [540, 1500] }, route: 'elbow', dash: true, heads: 'both' });
    expect(byId(p, 'arrow1').text).toMatchObject({ content: 'request', fontSize: 32 });
  });
```

- **`src/scene/serialize.test.ts`:**
  - In `richProject`, replace the two line/arrow `add(...)` calls with:

```ts
  add('arrow', {
    link: { from: { item: box.id }, to: { item: db.id }, route: 'curve', dash: true, heads: 'both' },
    text: linkLabel('lookup'),
    animIn: { type: 'draw', duration: 0.6, easing: 'easeOut' },
  });
  add('line', { link: { from: { point: [100, 200] }, to: { point: [400, 200] }, route: 'straight', dash: false, heads: 'none' } });
```

  - Import `linkLabel` from `../model/createItem`.
  - In "writes compact, readable code", replace `expect(text).toContain('route: elbow');` with:

```ts
    expect(text).toContain('route: curve');
    expect(text).toContain('dash: true');
    expect(text).toContain('heads: both');
    expect(text).toContain('label: lookup');
```

- **`src/scene/compare.test.ts`:** replace "ignores the box of connected lines" with:

```ts
  it('compares lines by their link, not their box', () => {
    const arrow: Item = { ...make('arrow'), link: { from: { item: 'a' }, to: { item: 'b' }, route: 'elbow', dash: false, heads: 'end' } };
    expect(sameItem(arrow, { ...arrow, x: 999 })).toBe(true);
    expect(sameItem(arrow, { ...arrow, link: { ...arrow.link!, to: { item: 'c' } } })).toBe(false);
    expect(sameItem(arrow, { ...arrow, link: { ...arrow.link!, dash: true } })).toBe(false);
  });
```

- **`src/scene/patch.test.ts`:**
  - Import `linkLabel` from `../model/createItem` and `moveLink` from `../model/links`.
  - Replace "rewires connections" with:

```ts
  it('rewires connections and writes the look', () => {
    const out = patched(
      edit(load(SCENE), 'arrow1', (item) => ({
        ...item,
        link: { ...item.link!, from: { item: 'title', side: 'bottom' }, route: 'curve', dash: true },
        text: linkLabel('lookup'),
      })),
    );
    expect(out).toContain('arrow: title.bottom -> db');
    expect(out).toContain('route: curve');
    expect(out).toContain('dash: true');
    expect(out).toContain('label: lookup');
  });

  it('moves free ends', () => {
    const text = 'items:\n  - id: f\n    arrow: [[100, 1700], [400, 1700]]\n';
    const out = patched(edit(load(text), 'f', (item) => ({ ...item, link: moveLink(item.link!, 10, 0) })), text);
    expect(out).toContain('arrow: [[110, 1700], [410, 1700]]');
  });
```

- [ ] **Step 2: Run to verify failure**

Run: `node node_modules/vitest/vitest.mjs run`
Expected: FAIL.
- `./links`, `./migrate` and the new `describe` exports are missing.
- The `link` expectations fail across the model, store and scene tests.

- [ ] **Step 3: Implement the model**

In `src/model/types.ts`, replace the `Route` line and the `Connection` interface with:

```ts
export type Route = 'elbow' | 'curve' | 'straight';
export type Heads = 'end' | 'start' | 'both' | 'none';

/** One end of a line or arrow: attached to an item (to one side, or the best side when none is set) or a free point. */
export type LinkEnd = { item: string; side?: Side } | { point: Point };

/** How a line or arrow runs: its two ends and its look. */
export interface Link {
  from: LinkEnd;
  to: LinkEnd;
  route: Route;
  dash: boolean;
  heads: Heads;
}
```

and inside `Item`, replace the `connect?: Connection;` field and its comment with:

```ts
  /** Lines and arrows: their ends and look (their box fields are unused). */
  link?: Link;
```

```ts title="src/model/links.ts"
import type { Heads, Item, ItemType, Link, LinkEnd, Point, Route } from './types';
import { round2 } from './math';

/** The item an end is attached to, if any. */
export const endItem = (end: LinkEnd): string | undefined => ('item' in end ? end.item : undefined);

/** Whether a line or arrow is attached to the item with this id. */
export const linksTo = (item: Item, id: string): boolean =>
  !!item.link && (endItem(item.link.from) === id || endItem(item.link.to) === id);

/** Rounded elbow once either end is attached to an item; straight between two free points. */
export const defaultRoute = (from: LinkEnd, to: LinkEnd): Route => ('item' in from || 'item' in to ? 'elbow' : 'straight');

export const defaultHeads = (type: ItemType): Heads => (type === 'arrow' ? 'end' : 'none');

export const withEnd = (link: Link, which: 'from' | 'to', end: LinkEnd): Link =>
  which === 'from' ? { ...link, from: end } : { ...link, to: end };

/** Shifts the free ends (attached ends follow their items). */
export function moveLink(link: Link, dx: number, dy: number): Link {
  const move = (end: LinkEnd): LinkEnd => ('point' in end ? { point: [round2(end.point[0] + dx), round2(end.point[1] + dy)] } : end);
  return { ...link, from: move(link.from), to: move(link.to) };
}

/** Where an end is: its point, or the centre of its item (`fallback` if the item is gone). */
export function endCenter(end: LinkEnd, items: readonly Item[], fallback: Point): Point {
  if ('point' in end) return end.point;
  const item = items.find((other) => other.id === end.item);
  return item ? [item.x + item.width / 2, item.y + item.height / 2] : fallback;
}
```

In `src/model/createItem.ts`:
- add `import { defaultHeads } from './links';`;
- add after `defaultLabel`:

```ts
/** Default size of a line's or arrow's label. */
export const LINK_LABEL_SIZE = 28;

export function linkLabel(content: string, fontSize = LINK_LABEL_SIZE): TextProps {
  return { ...defaultLabel(), content, fontSize };
}
```

- and before `if (type === 'icon') …`:

```ts
  if (type === 'line' || type === 'arrow') {
    const { x, y } = opts.center;
    item.link = { from: { point: [x - width / 2, y] }, to: { point: [x + width / 2, y] }, route: 'straight', dash: false, heads: defaultHeads(type) };
  }
```

```ts title="src/model/migrate.ts"
import type { Item, Link, Project } from './types';
import { migrateIds } from './ids';
import { pointsFromBox } from './lineGeometry';
import { defaultHeads } from './links';

/** How saves before `link` stored a connected line. */
interface LegacyConnection {
  from: string;
  to: string;
  route?: 'straight' | 'elbow';
}

type LegacyItem = Item & { connect?: LegacyConnection };

/** A line or arrow from an older save: `connect` (both ends attached) or a rotated box (both ends free). */
function migrateLink(item: LegacyItem): Item {
  if ((item.type !== 'line' && item.type !== 'arrow') || item.link) return item;
  const { connect, ...rest } = item;
  const heads = defaultHeads(item.type);
  if (connect) {
    return { ...rest, link: { from: { item: connect.from }, to: { item: connect.to }, route: connect.route ?? 'straight', dash: false, heads } };
  }
  const [a, b] = pointsFromBox(item);
  const link: Link = { from: { point: a }, to: { point: b }, route: 'straight', dash: false, heads };
  return { ...rest, link };
}

/** Brings a saved project up to date; returns the same object when nothing needed changing. */
export function migrateProject(project: Project): Project {
  const items = project.items.map((item) => migrateLink(item as LegacyItem));
  const linked = items.every((item, i) => item === project.items[i]) ? project : { ...project, items };
  return migrateIds(linked);
}
```

In `src/model/ids.ts`, inside `migrateIds`:
- add `LinkEnd` to the type import;
- replace the `...(item.connect ? … : {})` spread with:

```ts
      ...(item.link ? { link: { ...item.link, from: renameEnd(item.link.from), to: renameEnd(item.link.to) } } : {}),
```

- define, next to `rename`:

```ts
  const renameEnd = (end: LinkEnd): LinkEnd => ('item' in end ? { ...end, item: rename(end.item) } : end);
```

In `src/store/persistence.ts`, replace `isConnection` with:

```ts
const SIDE_NAMES = new Set(['top', 'right', 'bottom', 'left']);
const ROUTE_NAMES = new Set(['elbow', 'curve', 'straight']);
const HEAD_NAMES = new Set(['end', 'start', 'both', 'none']);
const isPoint = (value: unknown) => Array.isArray(value) && value.length === 2 && value.every(isNumber);

/** `connect` from saves made before links (converted on load). */
function isLegacyConnection(value: unknown): boolean {
  return (
    isObject(value) &&
    isString(value.from) &&
    isString(value.to) &&
    (value.route === undefined || value.route === 'straight' || value.route === 'elbow')
  );
}

function isLinkEnd(value: unknown): boolean {
  if (!isObject(value)) return false;
  if (isString(value.item)) return value.side === undefined || SIDE_NAMES.has(value.side as string);
  return isPoint(value.point);
}

function isLink(value: unknown): boolean {
  return (
    isObject(value) &&
    isLinkEnd(value.from) &&
    isLinkEnd(value.to) &&
    ROUTE_NAMES.has(value.route as string) &&
    typeof value.dash === 'boolean' &&
    HEAD_NAMES.has(value.heads as string)
  );
}
```

and in `isItemLike`, replace `(value.connect === undefined || isConnection(value.connect)) &&` with:

```ts
    (value.connect === undefined || isLegacyConnection(value.connect)) &&
    (value.link === undefined || isLink(value.link)) &&
```

In `src/store/useEditor.ts`, import `migrateProject` from `../model/migrate` (instead of `migrateIds`) and use `const project = saved ? migrateProject(saved) : undefined;`.

In `src/store/editorStore.ts`, delete the `isAttachedTo` helper, import `linksTo` from `../model/links`, and change the `removeItem` filter to `(item) => item.id !== id && !linksTo(item, id)`.

- [ ] **Step 4: Implement drawing**

Delete `src/render/connectors.ts` and `src/render/connectors.test.ts`.

```ts title="src/render/describe.ts"
import type { Item, Link, LinkEnd, Point, Project, TextProps } from '../model/types';
import type { Resolved } from '../engine/resolveItem';
import { FONT_FAMILY, LINE_HEIGHT, measureTextWidth, pillPadding } from '../model/textFit';
import { clamp } from '../model/math';
import { boundsOf, type Bounds, type Box } from './geometry';
import { flatten, partialPath, pathBox, pointAlong } from './paths';
import { routePath, type RouteEnd } from './routing';

export type NodeKind = 'Rect' | 'Ellipse' | 'Line' | 'Arrow' | 'Text' | 'Image';

export interface NodeDesc {
  kind: NodeKind;
  config: Record<string, unknown>;
}

export interface GroupDesc {
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
}

/** Konva-agnostic drawing description shared by the editor (react-konva) and the exporter (Konva). */
export interface ItemDesc {
  group: GroupDesc;
  /** Placed items: local coordinates, the box spans 0..width, 0..height. Lines: canvas coordinates. */
  children: NodeDesc[];
  /** Hit area in the group's coordinates; also the selection box in the editor. */
  hitBox: { x: number; y: number; width: number; height: number };
  /** Lines and arrows: the whole path, for a hit band along it. */
  hitPath?: number[];
}

export type IconLookup = (
  name: string,
  color: string,
  strokeWidth: number,
  size: number,
) => CanvasImageSource | undefined;

/** Rest-pose bounds of other items, for lines and arrows attached to them. */
export type BoundsLookup = (id: string) => Bounds | undefined;

/** What drawing needs besides the item itself. */
export interface DrawContext {
  icon: IconLookup;
  bounds: BoundsLookup;
  /** Items that elbow lines route around. */
  obstacles: Box[];
  /** Canvas colour, behind line labels. */
  background: string;
}

export function drawContext(project: Project, icon: IconLookup): DrawContext {
  const bounds = new Map<string, Bounds>();
  for (const item of project.items) if (!item.link) bounds.set(item.id, boundsOf(item));
  return { icon, bounds: (id) => bounds.get(id), obstacles: [...bounds.values()], background: project.background };
}

const LINK_HIT_PADDING = 12;
const LABEL_PAD_X = 10;
const LABEL_PAD_Y = 4;

/** Icons are rasterized in 32 px steps so resizing doesn't re-render them on every pixel. */
export function iconRenderSize(item: Pick<Item, 'width' | 'height'>): number {
  return Math.min(2048, Math.ceil(Math.max(item.width, item.height, 1) / 32) * 32);
}

/** The whole path of a line or arrow; empty when an attached item is missing or the ends overlap. */
export function linkPath(item: Item, ctx: Pick<DrawContext, 'bounds' | 'obstacles'>): Point[] {
  const link = item.link;
  if (!link) return [];
  const end = (e: LinkEnd): RouteEnd | undefined => {
    if ('point' in e) return { point: e.point };
    const bounds = ctx.bounds(e.item);
    if (!bounds) return undefined;
    return e.side ? { bounds, side: e.side } : { bounds };
  };
  const from = end(link.from);
  const to = end(link.to);
  return from && to ? routePath({ from, to, route: link.route, obstacles: ctx.obstacles }) : [];
}

interface TextBox {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  wrap: 'word' | 'none';
  align?: TextProps['align'];
  padding?: number;
}

function textNode(text: TextProps, box: TextBox): NodeDesc {
  return {
    kind: 'Text',
    config: {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      text: box.text,
      fontSize: text.fontSize,
      fontFamily: FONT_FAMILY,
      fontStyle: String(text.fontWeight),
      fill: text.color,
      align: box.align ?? text.align,
      verticalAlign: 'middle',
      lineHeight: LINE_HEIGHT,
      wrap: box.wrap,
      padding: box.padding ?? 0,
    },
  };
}

function lineNode(item: Item, link: Link, points: number[]): NodeDesc {
  const { stroke, strokeWidth } = item.style;
  const config: Record<string, unknown> = { points, stroke, strokeWidth, lineCap: 'round', lineJoin: 'round' };
  if (link.dash) config.dash = [strokeWidth * 3, strokeWidth * 2.5];
  if (link.heads === 'none') return { kind: 'Line', config };
  const head = strokeWidth * 3 + 6;
  Object.assign(config, {
    fill: stroke,
    pointerLength: head,
    pointerWidth: head,
    pointerAtBeginning: link.heads === 'start' || link.heads === 'both',
    pointerAtEnding: link.heads === 'end' || link.heads === 'both',
  });
  return { kind: 'Arrow', config };
}

/** A label on a background-coloured chip that cuts the line, centred on `at`. */
function labelNodes(item: Item, [x, y]: Point, background: string): NodeDesc[] {
  const label = item.text!;
  const lines = label.content.split('\n');
  const textWidth = Math.max(...lines.map((line) => measureTextWidth(line, label.fontSize, label.fontWeight)));
  const width = textWidth + 2 * LABEL_PAD_X + 2;
  const height = lines.length * label.fontSize * LINE_HEIGHT + 2 * LABEL_PAD_Y;
  const box = { x: x - width / 2, y: y - height / 2, width, height };
  return [
    { kind: 'Rect', config: { ...box, fill: background, cornerRadius: 6 } },
    {
      kind: 'Text',
      config: {
        ...box,
        text: label.content,
        fontSize: label.fontSize,
        fontFamily: FONT_FAMILY,
        fontStyle: String(label.fontWeight),
        fill: item.style.stroke,
        align: 'center',
        verticalAlign: 'middle',
        lineHeight: LINE_HEIGHT,
        wrap: 'none',
      },
    },
  ];
}

/** Lines and arrows draw in canvas coordinates along their routed path. */
function describeLink(item: Item, r: Resolved, ctx: DrawContext): ItemDesc {
  const link = item.link!;
  const path = linkPath(item, ctx);
  const box = pathBox(path);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const progress = clamp(r.drawProgress, 0, 1);
  const shown = partialPath(path, progress);
  const children: NodeDesc[] = [];
  if (shown.length >= 2) children.push(lineNode(item, link, flatten(shown)));
  if (item.text?.content && path.length >= 2 && progress >= 0.5) children.push(...labelNodes(item, pointAlong(path, 0.5), ctx.background));
  const pad = LINK_HIT_PADDING;
  return {
    group: {
      x: cx + r.dx,
      y: cy + r.dy,
      offsetX: cx,
      offsetY: cy,
      rotation: 0,
      scaleX: r.scale,
      scaleY: r.scale,
      opacity: clamp(item.opacity * r.opacity, 0, 1),
    },
    children,
    hitBox: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad },
    hitPath: path.length >= 2 ? flatten(path) : undefined,
  };
}

export function describeItem(item: Item, r: Resolved, ctx: DrawContext): ItemDesc {
  if (item.link) return describeLink(item, r, ctx);
  const { width: w, height: h } = item;
  const { fill, stroke, strokeWidth, cornerRadius } = item.style;
  const group: GroupDesc = {
    x: item.x + w / 2 + r.dx,
    y: item.y + h / 2 + r.dy,
    offsetX: w / 2,
    offsetY: h / 2,
    rotation: item.rotation,
    scaleX: r.scale,
    scaleY: r.scale,
    opacity: clamp(item.opacity * r.opacity, 0, 1),
  };
  const children: NodeDesc[] = [];
  const pushLabel = () => {
    if (item.text?.content) {
      children.push(textNode(item.text, { x: 0, y: 0, width: w, height: h, text: item.text.content, wrap: 'word', padding: 8 }));
    }
  };

  switch (item.type) {
    case 'rect':
      children.push({
        kind: 'Rect',
        config: { x: 0, y: 0, width: w, height: h, fill, stroke, strokeWidth, cornerRadius: Math.min(cornerRadius, w / 2, h / 2) },
      });
      pushLabel();
      break;
    case 'circle':
      children.push({
        kind: 'Ellipse',
        config: { x: w / 2, y: h / 2, radiusX: w / 2, radiusY: h / 2, fill, stroke, strokeWidth },
      });
      pushLabel();
      break;
    case 'text': {
      if (!item.text) break;
      const pad = pillPadding(item);
      if (item.text.pill.enabled) {
        children.push({
          kind: 'Rect',
          config: { x: 0, y: 0, width: w, height: h, fill: item.text.pill.color, cornerRadius: Math.min(h / 2, 14) },
        });
      }
      const content = item.text.content;
      const typing = r.textProgress < 1;
      children.push(
        textNode(item.text, {
          x: pad.x,
          y: 0,
          width: Math.max(1, w - 2 * pad.x),
          height: h,
          text: typing ? content.slice(0, Math.round(r.textProgress * content.length)) : content,
          wrap: 'none',
          // Typed text grows from where the full text starts, not from the center.
          align: typing ? 'left' : item.text.align,
        }),
      );
      break;
    }
    case 'icon': {
      const image = item.icon ? ctx.icon(item.icon.name, stroke, strokeWidth, iconRenderSize(item)) : undefined;
      if (image) children.push({ kind: 'Image', config: { x: 0, y: 0, width: w, height: h, image } });
      break;
    }
    default:
      // Lines and arrows without a link (none after migration) draw nothing.
      break;
  }
  return { group, children, hitBox: { x: 0, y: 0, width: w, height: h } };
}
```

```ts title="src/export/drawScene.ts"
import Konva from 'konva';
import type { Project } from '../model/types';
import { resolveItem } from '../engine/resolveItem';
import { describeItem, drawContext, type IconLookup, type NodeDesc, type NodeKind } from '../render/describe';

const CONSTRUCTORS = {
  Rect: Konva.Rect,
  Ellipse: Konva.Ellipse,
  Line: Konva.Line,
  Arrow: Konva.Arrow,
  Text: Konva.Text,
  Image: Konva.Image,
} as unknown as Record<NodeKind, new (config: Record<string, unknown>) => Konva.Shape>;

const createNode = (desc: NodeDesc) => new CONSTRUCTORS[desc.kind](desc.config);

/** Rebuilds and draws the whole scene at time `t` using the same descriptions as the editor. */
export function drawSceneOnLayer(layer: Konva.Layer, project: Project, t: number, getIcon: IconLookup): void {
  const ctx = drawContext(project, getIcon);
  layer.destroyChildren();
  layer.add(new Konva.Rect({ x: 0, y: 0, width: project.width, height: project.height, fill: project.background }));
  for (const item of project.items) {
    const resolved = resolveItem(item, t);
    if (!resolved.visible) continue;
    const { group, children } = describeItem(item, resolved, ctx);
    const node = new Konva.Group(group);
    for (const child of children) node.add(createNode(child));
    layer.add(node);
  }
  layer.draw();
}
```

In `src/canvas/EditorStage.tsx` (minimal; Task 3 replaces this file):
- Change the imports:
  - add `Line` to the `react-konva` import;
  - replace `import { boundsOf } from '../render/connectors';` with nothing;
  - import `drawContext` from `../render/describe`;
  - import `moveLink` from `../model/links`.
- In `anchorsFor`, delete the `if (item.connect) …` and line/arrow lines.
- Replace the `boundsLookup` memo with `const ctx = useMemo(() => drawContext(project, getIconImage), [project]);`.
- In the transformer effect, attach only to placed items: `const node = selected && !selected.link ? groupRefs.current.get(selected.id) : undefined;`.
- In the item map:
  - use `const { group, children, hitBox, hitPath } = describeItem(item, resolved, ctx);`;
  - set `draggable={!item.link || ('point' in item.link.from && 'point' in item.link.to)}`;
  - start `onDragEnd` with:

```tsx
                        if (item.link) {
                          updateItem(item.id, { link: moveLink(item.link, event.target.x() - group.x, event.target.y() - group.y) });
                          return;
                        }
```

  - replace the hitbox `<Rect {...hitBox} fill="transparent" />` with:

```tsx
                      {hitPath ? (
                        <Line points={hitPath} stroke="transparent" strokeWidth={1} hitStrokeWidth={14 / scale} />
                      ) : (
                        <Rect {...hitBox} fill="transparent" />
                      )}
```

- On `<Transformer`, remove the `rotateEnabled` prop.

- [ ] **Step 5: Implement the Properties section**

In `src/panels/PropertiesPanel.tsx`:
- **Imports:**
  - change the React import to `import { useEffect, useMemo, useState } from 'react';` (keep `useEffect`/`useState` only if still used);
  - remove the `boxFromPoints` and `../render/connectors` imports;
  - add `import { drawContext, linkPath } from '../render/describe';`, `import { defaultRoute, endCenter, withEnd } from '../model/links';`, and `linkLabel` to the `../model/createItem` import;
  - change the types import to include `Heads, Link, LinkEnd, Route, Side`.
- In `ItemProperties`:
  - set `const isConnector = !!item.link;`;
  - replace `{isLine && <ConnectSection item={item} update={update} />}` with `{isLine && item.link && <ArrowSection item={item} update={update} />}`.
- Replace the `ROUTES` constant and the whole `ConnectSection` component with:

```tsx
const SIDE_OPTIONS: { value: Side | ''; label: string }[] = [
  { value: '', label: 'Auto' },
  { value: 'top', label: 'Top' },
  { value: 'right', label: 'Right' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'left', label: 'Left' },
];

const ROUTE_OPTIONS: { value: Route; label: string }[] = [
  { value: 'elbow', label: 'Rounded elbow' },
  { value: 'curve', label: 'Curve' },
  { value: 'straight', label: 'Straight' },
];

const HEAD_OPTIONS: { value: Heads; label: string }[] = [
  { value: 'end', label: 'End' },
  { value: 'start', label: 'Start' },
  { value: 'both', label: 'Both' },
  { value: 'none', label: 'None' },
];

const LINE_OPTIONS: { value: 'solid' | 'dashed'; label: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
];

function ArrowSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const link = item.link!;
  const project = useEditor((s) => s.project);
  const path = useMemo(() => linkPath(item, drawContext(project, () => undefined)), [item, project]);
  const targets = project.items.filter((other) => other.id !== item.id && !other.link);
  const itemOptions = [{ value: '', label: 'Free point' }, ...targets.map((other) => ({ value: other.id, label: other.name }))];
  const setLink = (patch: Partial<Link>) => update({ link: { ...link, ...patch } });

  const setEnd = (which: 'from' | 'to', id: string) => {
    const other = which === 'from' ? link.to : link.from;
    if (id && 'item' in other && other.item === id) return; // the same item at both ends
    const here = which === 'from' ? path[0] : path[path.length - 1];
    const end: LinkEnd = id ? { item: id } : { point: here ?? endCenter(link[which], project.items, [project.width / 2, project.height / 2]) };
    const next = withEnd(link, which, end);
    // A route still at its default follows the default for the new ends.
    const route = link.route === defaultRoute(link.from, link.to) ? defaultRoute(next.from, next.to) : link.route;
    update({ link: { ...next, route } });
  };

  const setSide = (which: 'from' | 'to', side: Side | '') => {
    const end = link[which];
    if ('item' in end) update({ link: withEnd(link, which, side ? { item: end.item, side } : { item: end.item }) });
  };

  return (
    <Section title={item.type === 'arrow' ? 'Arrow' : 'Line'}>
      {(['from', 'to'] as const).map((which) => {
        const end = link[which];
        return (
          <div key={which} className="grid2">
            <SelectField
              label={which === 'from' ? 'From' : 'To'}
              value={'item' in end ? end.item : ''}
              options={itemOptions}
              onChange={(id) => setEnd(which, id)}
            />
            {'item' in end ? (
              <SelectField label="Side" value={end.side ?? ''} options={SIDE_OPTIONS} onChange={(side) => setSide(which, side)} />
            ) : (
              <span className="field muted">free point</span>
            )}
          </div>
        );
      })}
      <div className="grid2">
        <SelectField label="Route" value={link.route} options={ROUTE_OPTIONS} onChange={(route) => setLink({ route })} />
        <SelectField label="Line" value={link.dash ? 'dashed' : 'solid'} options={LINE_OPTIONS} onChange={(style) => setLink({ dash: style === 'dashed' })} />
        {item.type === 'arrow' && <SelectField label="Heads" value={link.heads} options={HEAD_OPTIONS} onChange={(heads) => setLink({ heads })} />}
      </div>
      <LabelField item={item} update={update} />
    </Section>
  );
}

function LabelField({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const gesture = useEditGesture();
  const label = item.text;
  return (
    <div className="grid2">
      <label className="field">
        <span className="field-label">Label</span>
        <input
          className="field-text"
          value={label?.content ?? ''}
          placeholder="none"
          aria-label="Label"
          onChange={(e) => update({ text: e.target.value ? { ...(label ?? linkLabel('')), content: e.target.value } : undefined })}
          {...gesture}
        />
      </label>
      {label && <NumberField label="Size" value={label.fontSize} min={8} max={400} onChange={(fontSize) => update({ text: { ...label, fontSize } })} />}
    </div>
  );
}
```

Append to `src/styles.css`:

```css
.field .field-text { flex: 1; width: 100%; min-width: 0; background: transparent; border: 0; outline: none; }
```

- [ ] **Step 6: Implement scene code**

In `src/scene/format.ts`:
- add `Heads, LinkEnd, Point, Side` to the `../model/types` import, and drop the `lineGeometry` `Point` import;
- add after `DEFAULT_GAP`:

```ts
export const SIDE_NAMES: readonly Side[] = ['top', 'right', 'bottom', 'left'];
export const ROUTE_NAMES: readonly Route[] = ['elbow', 'curve', 'straight'];
export const HEAD_NAMES: readonly Heads[] = ['end', 'start', 'both', 'none'];
```

- in `SceneItem`, replace `connect?: …;` and `points?: …;` with `link?: { from: LinkEnd; to: LinkEnd };`, and add `dash?: boolean;` and `heads?: Heads;` after `route?: Route;`;
- change the `label` doc comment to `/** text: its content; box and circle: the label (null for none); line and arrow: the \`label\` key. */`;
- change `KEYS_FOR.line` and `KEYS_FOR.arrow` to `[kind, ...COMMON, 'route', 'color', 'thickness', 'label', 'fontSize', 'dash', 'heads']` (with `'line'` / `'arrow'` first).

In `src/scene/read.ts`:
- **Imports and constants:**
  - import `HEAD_NAMES, ROUTE_NAMES, SIDE_NAMES` from `./format`, and `LinkEnd` from `../model/types`;
  - delete `CONNECTION` and `ROUTES`;
  - set `const LINE_SHAPE = 'expected "a -> b" (ids, like users or users.right, or [x, y] points) or [[x1, y1], [x2, y2]]';`
  - add:

```ts
const POINT_TEXT = /^\[\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*\]$/;
const END_TEXT = new RegExp(`^(${ID})(?:\\.(\\w+))?$`);
```

- **Reader methods.** Add these to the `Reader` class:

```ts
  /** `a -> b` with ids, ids with a side (`users.right`) or points (`[600, 900]`) at either end. */
  connection(text: string, path: Path): { from: LinkEnd; to: LinkEnd } | undefined {
    const parts = text.split('->');
    if (parts.length !== 2) return this.fail(path, `${LINE_SHAPE}, got ${show(text)}`);
    const from = this.end(parts[0], path);
    const to = this.end(parts[1], path);
    if (!from || !to) return undefined;
    if ('item' in from && 'item' in to && from.item === to.item) return this.fail(path, "a line can't connect an item to itself");
    return { from, to };
  }

  private end(text: string, path: Path): LinkEnd | undefined {
    const trimmed = text.trim();
    const point = POINT_TEXT.exec(trimmed);
    if (point) return { point: [Number(point[1]), Number(point[2])] };
    const match = END_TEXT.exec(trimmed);
    if (!match) return this.fail(path, `"${trimmed}" is not an item id (like users or users.right) or a point (like [600, 900])`);
    if (match[2] === undefined) return { item: match[1] };
    const side = this.oneOf(match[2], SIDE_NAMES, path, 'side');
    return side ? { item: match[1], side } : undefined;
  }
```

- **`readKindValue`, line/arrow branch.** Replace its body with:

```ts
      if (typeof value === 'string') {
        const link = r.connection(value, path);
        if (link) item.link = link;
      } else if (Array.isArray(value) && value.length === 2) {
        const a = r.point(value[0], [...path, 0]);
        const b = r.point(value[1], [...path, 1]);
        if (a && b) item.link = { from: { point: a }, to: { point: b } };
      } else r.fail(path, `${LINE_SHAPE}, got ${show(value)}`);
      break;
```

- **`readItem`.** Replace the `raw.route` block with:

```ts
  if (raw.route !== undefined) item.route = r.oneOf(raw.route, ROUTE_NAMES, at('route'), 'route');
  if (raw.dash !== undefined) item.dash = typeof raw.dash === 'boolean' ? raw.dash : r.fail(at('dash'), `expected true or false, got ${show(raw.dash)}`);
  if (raw.heads !== undefined) item.heads = r.oneOf(raw.heads, HEAD_NAMES, at('heads'), 'heads');
  if ((kind === 'line' || kind === 'arrow') && raw.label !== undefined) item.label = r.text(raw.label, at('label'));
```

In `src/scene/resolve.ts`:
- **Imports:**
  - remove `boxFromPoints`;
  - import `defaultHeads, defaultRoute` from `../model/links`;
  - add `linkLabel` to the `../model/createItem` import.
- **`buildItem`.** Replace the `s.connect` and `s.points` lines with:

```ts
  if (s.link) {
    item.link = {
      from: s.link.from,
      to: s.link.to,
      route: s.route ?? defaultRoute(s.link.from, s.link.to),
      dash: s.dash ?? false,
      heads: s.heads ?? defaultHeads(type),
    };
  }
  if ((type === 'line' || type === 'arrow') && s.label) item.text = linkLabel(s.label, s.fontSize);
```

- **`centerOf`.** Delete the `if (s.points) …` branch, so `else if (s.at)` becomes `if (s.at)`.
- **Placement loop.** Change `if (item.connect) return;` to `if (item.link) return;`.
- **Connection check.** Replace it with:

```ts
  // Lines join placed items (boxes, circles, text, icons), not other lines.
  scene.items.forEach((s, i) => {
    if (!s.link) return;
    for (const end of [s.link.from, s.link.to]) {
      if (!('item' in end)) continue;
      const j = findRef(end.item, ['items', i, s.kind]);
      if (j !== undefined && isLineKind(scene.items[j])) {
        fail(['items', i, s.kind], `can't connect to the ${scene.items[j].kind} "${end.item}"; connect boxes, circles, text or icons`);
      }
    }
  });
```

```ts title="src/scene/compare.ts"
import type { Anim, Item, Link, LinkEnd, Project, TextProps } from '../model/types';

/** Scene code rounds to hundredths, so positions and sizes compare with a little slack. */
export const near = (a: number, b: number, tolerance = 0.05): boolean => Math.abs(a - b) <= tolerance;

export function sameAnim(a: Anim, b: Anim): boolean {
  if (a.type === 'none' && b.type === 'none') return true;
  return a.type === b.type && near(a.duration, b.duration, 0.005) && a.easing === b.easing;
}

export function sameEnd(a: LinkEnd, b: LinkEnd): boolean {
  if ('item' in a) return 'item' in b && a.item === b.item && a.side === b.side;
  return 'point' in b && near(a.point[0], b.point[0]) && near(a.point[1], b.point[1]);
}

export function sameLink(a?: Link, b?: Link): boolean {
  if (!a || !b) return !a && !b;
  return sameEnd(a.from, b.from) && sameEnd(a.to, b.to) && a.route === b.route && a.dash === b.dash && a.heads === b.heads;
}

export function sameGeometry(a: Item, b: Item): boolean {
  return near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height) && near(a.rotation, b.rotation);
}

/** Text that scene code can tell apart: an empty label is no label, and pill details only count when it's on. */
export function sameText(a: TextProps | undefined, b: TextProps | undefined, isText: boolean): boolean {
  const shown = (t?: TextProps) => (t && (isText || t.content) ? t : undefined);
  const x = shown(a);
  const y = shown(b);
  if (!x || !y) return !x && !y;
  const pill =
    !isText ||
    (x.pill.enabled === y.pill.enabled && (!x.pill.enabled || (x.pill.color === y.pill.color && near(x.pill.padding, y.pill.padding))));
  return (
    x.content === y.content &&
    near(x.fontSize, y.fontSize) &&
    x.fontWeight === y.fontWeight &&
    x.color === y.color &&
    x.align === y.align &&
    pill
  );
}

export function sameItem(a: Item, b: Item): boolean {
  return (
    a.id === b.id &&
    a.type === b.type &&
    a.name === b.name &&
    (a.link || b.link ? sameLink(a.link, b.link) : sameGeometry(a, b)) &&
    near(a.opacity, b.opacity, 0.005) &&
    a.style.fill === b.style.fill &&
    a.style.stroke === b.style.stroke &&
    near(a.style.strokeWidth, b.style.strokeWidth) &&
    near(a.style.cornerRadius, b.style.cornerRadius) &&
    sameText(a.text, b.text, a.type === 'text') &&
    a.icon?.name === b.icon?.name &&
    near(a.start, b.start, 0.005) &&
    near(a.end, b.end, 0.005) &&
    sameAnim(a.animIn, b.animIn) &&
    sameAnim(a.animOut, b.animOut)
  );
}

export function sameCanvas(a: Project, b: Project): boolean {
  return a.name === b.name && a.width === b.width && a.height === b.height && a.background === b.background && near(a.duration, b.duration, 0.005);
}

export function sameProject(a: Project, b: Project): boolean {
  return sameCanvas(a, b) && a.items.length === b.items.length && a.items.every((item, i) => sameItem(item, b.items[i]));
}
```

```ts title="src/scene/serialize.ts"
import { Document, isMap, isScalar, isSeq } from 'yaml';
import type { Anim, Item, ItemType, Link, LinkEnd, Point, Project } from '../model/types';
import { PALETTE } from '../model/defaults';
import { createItem, defaultLabel, LINK_LABEL_SIZE } from '../model/createItem';
import { defaultHeads, defaultRoute } from '../model/links';
import { round2 } from '../model/math';
import { CANVAS_PRESETS, DEFAULT_EASING, TYPE_KIND, WEIGHT_NAMES } from './format';
import { sameAnim } from './compare';

/** No line folding; `[540, 960]` rather than `[ 540, 960 ]`. */
export const STRINGIFY_OPTIONS = { lineWidth: 0, flowCollectionPadding: false };

export function animText(anim: Anim): string {
  if (anim.type === 'none') return 'none';
  return `${anim.type} ${round2(anim.duration)}s${anim.easing === DEFAULT_EASING ? '' : ` ${anim.easing}`}`;
}

export const timeText = (item: Pick<Item, 'start' | 'end'>): string => `${round2(item.start)} - ${round2(item.end)}`;

export const centerOf = (item: Pick<Item, 'x' | 'y' | 'width' | 'height'>): [number, number] => [
  round2(item.x + item.width / 2),
  round2(item.y + item.height / 2),
];

export function sizeValue(item: Pick<Item, 'width' | 'height'>): number | [number, number] {
  const width = round2(item.width);
  const height = round2(item.height);
  return width === height ? width : [width, height];
}

export const colorValue = (color: string): string => (color === 'transparent' ? 'none' : color);
export const pillValue = (color: string): string | true => (color === PALETTE.pill ? true : color);

const roundPoint = (p: Point): Point => [round2(p[0]), round2(p[1])];
const endText = (end: LinkEnd): string =>
  'point' in end ? `[${round2(end.point[0])}, ${round2(end.point[1])}]` : end.side ? `${end.item}.${end.side}` : end.item;

/** A line's kind value: `a -> b` (ids, ids with sides, or [x, y] points), or [[x1, y1], [x2, y2]] when both ends are free. */
export function linkValue(link: Link): string | [Point, Point] {
  if ('point' in link.from && 'point' in link.to) return [roundPoint(link.from.point), roundPoint(link.to.point)];
  return `${endText(link.from)} -> ${endText(link.to)}`;
}

export function canvasSizeValue(project: Pick<Project, 'width' | 'height'>): string {
  const preset = Object.entries(CANVAS_PRESETS).find(([, [w, h]]) => w === project.width && h === project.height);
  return preset ? preset[0] : `${project.width}x${project.height}`;
}

const kindDefaults = new Map<ItemType, Item>();

/** A fresh item of this type: what scene code produces when a key is left out. */
export function defaultsFor(type: ItemType): Item {
  let item = kindDefaults.get(type);
  if (!item) {
    item = createItem(type, { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [], iconName: 'database', measure: () => 0 });
    kindDefaults.set(type, item);
  }
  return item;
}

function styleValues(item: Item, d: Item): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  const { style } = item;
  if (item.type === 'rect' || item.type === 'circle') {
    if (style.fill !== d.style.fill) value.fill = colorValue(style.fill);
    if (style.stroke !== d.style.stroke) value.border = colorValue(style.stroke);
    if (style.strokeWidth !== d.style.strokeWidth) value.borderWidth = round2(style.strokeWidth);
    if (item.type === 'rect' && style.cornerRadius !== d.style.cornerRadius) value.radius = round2(style.cornerRadius);
  } else if (item.type !== 'text') {
    if (style.stroke !== d.style.stroke) value.color = colorValue(style.stroke);
    if (style.strokeWidth !== d.style.strokeWidth) value.thickness = round2(style.strokeWidth);
  }
  return value;
}

function textValues(item: Item): Record<string, unknown> {
  const text = item.text;
  if (!text || item.link || (item.type !== 'text' && !text.content)) return {};
  const base = item.type === 'text' ? defaultsFor('text').text! : defaultLabel();
  const value: Record<string, unknown> = {};
  if (text.color !== base.color) value.color = colorValue(text.color);
  if (text.fontSize !== base.fontSize) value.fontSize = round2(text.fontSize);
  if (text.fontWeight !== base.fontWeight) value.fontWeight = WEIGHT_NAMES[text.fontWeight];
  if (text.align !== base.align) value.align = text.align;
  if (item.type === 'text' && text.pill.enabled) {
    value.pill = pillValue(text.pill.color);
    if (text.pill.padding !== base.pill.padding) value.pillPadding = round2(text.pill.padding);
  }
  return value;
}

/** Look keys of a line or arrow, only where they differ from the defaults. */
function linkValues(item: Item, link: Link): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  if (link.route !== defaultRoute(link.from, link.to)) value.route = link.route;
  if (link.dash) value.dash = true;
  if (link.heads !== defaultHeads(item.type)) value.heads = link.heads;
  if (item.text?.content) {
    value.label = item.text.content;
    if (item.text.fontSize !== LINK_LABEL_SIZE) value.fontSize = round2(item.text.fontSize);
  }
  return value;
}

/** One item as scene code: explicit id, kind, geometry and timing, and only the style that isn't default. */
export function sceneItemValue(item: Item): Record<string, unknown> {
  const kind = TYPE_KIND[item.type];
  const d = defaultsFor(item.type);
  const value: Record<string, unknown> = { id: item.id };
  if (item.name !== item.id) value.name = item.name;
  if (item.link) {
    value[kind] = linkValue(item.link);
    Object.assign(value, linkValues(item, item.link));
  } else {
    value[kind] = item.type === 'icon' ? (item.icon?.name ?? 'database') : (item.text?.content ?? '');
    value.at = centerOf(item);
    if (item.type !== 'text' && (item.width !== d.width || item.height !== d.height)) value.size = sizeValue(item);
    if (item.rotation) value.rotate = round2(item.rotation);
  }
  if (item.opacity !== 1) value.opacity = round2(item.opacity);
  Object.assign(value, styleValues(item, d), textValues(item));
  value.time = timeText(item);
  if (!sameAnim(item.animIn, d.animIn)) value.in = animText(item.animIn);
  if (!sameAnim(item.animOut, d.animOut)) value.out = animText(item.animOut);
  return value;
}

/** Short lists of numbers (and lists of those) read best inline: `at: [540, 960]`. */
export function flowLeafArrays(node: unknown): void {
  if (isMap(node)) node.items.forEach((pair) => flowLeafArrays(pair.value));
  else if (isSeq(node)) {
    node.items.forEach(flowLeafArrays);
    node.flow = node.items.every((child) => isScalar(child) || (isSeq(child) && child.flow === true));
  }
}

/** Fresh, tidy scene code for a project. */
export function serializeProject(project: Project): string {
  const doc = new Document({
    version: 1,
    name: project.name,
    canvas: { size: canvasSizeValue(project), background: project.background, length: round2(project.duration) },
    items: project.items.map(sceneItemValue),
  });
  flowLeafArrays(doc.contents);
  return doc.toString(STRINGIFY_OPTIONS);
}
```

In `src/scene/patch.ts`:
- **Imports:**
  - remove `pointsFromBox`, `sameGeometry` and `connectionText`;
  - add `linkValue` to the `./serialize` import and `sameEnd` to the `./compare` import;
  - add `import { defaultHeads, defaultRoute } from '../model/links';` and `import { LINK_LABEL_SIZE } from '../model/createItem';`.
- **`patchText`.** Add `if (want.type === 'line' || want.type === 'arrow') return;` as its first line.
- **`patchLine`.** Replace the function with:

```ts
function patchLine(set: Setter, remove: Remover, kind: string, have: Item, want: Item): void {
  const a = have.link;
  const b = want.link;
  if (!b) return;
  if (!a || !sameEnd(a.from, b.from) || !sameEnd(a.to, b.to)) set(kind, linkValue(b));
  if (a?.route !== b.route) {
    if (b.route === defaultRoute(b.from, b.to)) remove(['route']);
    else set('route', b.route);
  }
  if (a?.dash !== b.dash) {
    if (b.dash) set('dash', true);
    else remove(['dash']);
  }
  if (a?.heads !== b.heads) {
    if (b.heads === defaultHeads(want.type)) remove(['heads']);
    else set('heads', b.heads);
  }
  const before = have.text?.content ? have.text : undefined;
  const after = want.text?.content ? want.text : undefined;
  if (before?.content !== after?.content) {
    if (after) set('label', after.content);
    else remove(['label', 'fontSize']);
  }
  if (after && (before?.fontSize ?? LINK_LABEL_SIZE) !== after.fontSize) {
    if (after.fontSize === LINK_LABEL_SIZE) remove(['fontSize']);
    else set('fontSize', round2(after.fontSize));
  }
}
```

- [ ] **Step 7: Run tests, type-check and build**

Run: `node node_modules/vitest/vitest.mjs run && ./node_modules/.bin/tsc --noEmit -p . && ./node_modules/.bin/vite build`
Expected: all pass, tsc clean, build OK. (`grep -rn "connect" src` should show only the legacy migration and persistence code and the store's `connect` action, which Task 3 adds.)

In Chrome, load the static project from earlier (old box-style free arrow). Check that:
- it migrates;
- the arrow still shows;
- a connected arrow between two boxes is drawn as a rounded elbow and follows a dragged box;
- the Properties panel shows the Arrow section.

- [ ] **Step 8: Commit**

```bash
git add -A src
git commit -m "feat: one link model for lines and arrows, routed drawing, labels and scene code"
```

---
### Task 3: Connecting on the canvas

**Files:**
- Modify: `src/store/editorStore.ts` (adds `connect` and `connectToNew`; `addItem` reuses a shared `placeInTime`)
- Replace: `src/canvas/EditorStage.tsx`
- Modify: `src/styles.css`
- Test: append to `src/store/editorStore.test.ts`

**Interfaces:**
- Consumes: `Link`, `LinkEnd`, `Side`, `Point`, `defaultRoute`, `withEnd`, `moveLink`, `linkLabel`, `drawContext`, `linkPath`, `describeItem`, `routePath`, `RouteEnd`, `boundsOf`, `inflate`, `contains`, `sidePoint`, `SIDES`, `flatten`, `pointAlong`.
- Produces: `EditorState.connect(from: LinkEnd, to: LinkEnd): string` and `EditorState.connectToNew(from: { item: string; side?: Side }, at: Point): string | null`.

- [ ] **Step 1: Write the failing store tests**

Append to `src/store/editorStore.test.ts`:

```ts
describe('connecting', () => {
  it('connect adds a rounded-elbow arrow between two items and selects it', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('circle');
    const id = store.getState().connect({ item: a, side: 'right' }, { item: b });
    expect(items(store).at(-1)).toMatchObject({
      id,
      type: 'arrow',
      link: { from: { item: a, side: 'right' }, to: { item: b }, route: 'elbow', dash: false, heads: 'end' },
    });
    expect(store.getState().selectedId).toBe(id);
  });

  it('connectToNew adds a copy of the box where the drag ended, connected, as one undo step', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    store.getState().updateItem(a, { width: 200, height: 100, style: { ...items(store)[0].style, fill: '#ff0000' } });
    const before = store.temporal.getState().pastStates.length;
    const id = store.getState().connectToNew({ item: a, side: 'bottom' }, [540, 1500])!;
    const created = items(store).find((item) => item.id === id)!;
    expect(created).toMatchObject({ type: 'rect', width: 200, height: 100, x: 440, y: 1450 });
    expect(created.style.fill).toBe('#ff0000');
    expect(items(store).at(-1)!.link).toMatchObject({ from: { item: a, side: 'bottom' }, to: { item: id } });
    expect(store.getState().selectedId).toBe(id);
    expect(store.temporal.getState().pastStates).toHaveLength(before + 1);
  });

  it('connectToNew makes a box when the source is text or an icon', () => {
    const store = fresh();
    const text = store.getState().addItem('text');
    const id = store.getState().connectToNew({ item: text }, [540, 1500])!;
    expect(items(store).find((item) => item.id === id)!.type).toBe('rect');
  });

  it('connectToNew ignores an unknown source', () => {
    expect(fresh().getState().connectToNew({ item: 'nope' }, [0, 0])).toBeNull();
  });
});
```

Run: `node node_modules/vitest/vitest.mjs run src/store`
Expected: FAIL. `connect` and `connectToNew` are not functions.

- [ ] **Step 2: Implement the store actions**

In `src/store/editorStore.ts`:
- add `ItemType`, `Link`, `LinkEnd`, `Point` and `Side` to the `../model/types` import, and `defaultRoute` to the `../model/links` import;
- add to `EditorState` (after `addItem`):

```ts
  /** Adds an arrow between two ends (items or points) and selects it; returns its id. */
  connect: (from: LinkEnd, to: LinkEnd) => string;
  /** Adds a box (a circle for circles, copying size and style) at `at`, connected from `from`; returns its id. */
  connectToNew: (from: { item: string; side?: Side }, at: Point) => string | null;
```

- add above `createEditorStore`:

```ts
/**
 * New items start one in-animation before the playhead, so they're fully in (visible and editable) there;
 * where that can't hold (very start or end of the timeline) the playhead moves to where they are.
 */
function placeInTime(draft: Item, project: Project, time: number): { item: Item; time: number } {
  const item = { ...draft, ...itemTiming(Math.max(0, time - draft.animIn.duration), project.duration) };
  const { inDur, outDur } = phaseDurations(item);
  const fullyIn = item.start + inDur;
  const atRest = time >= fullyIn && time < item.end - outDur;
  return { item, time: atRest ? time : fullyIn };
}
```

- replace the body of `addItem` after `const draft = createItem(…)` with:

```ts
            const placed = placeInTime(draft, project, time);
            commit({ ...project, items: [...project.items, placed.item] }, { selectedId: placed.item.id, time: placed.time });
            return placed.item.id;
```

- add after `addItem`:

```ts
          connect: (from, to) => {
            const { project, time } = get();
            const draft = createItem('arrow', { center: { x: 0, y: 0 }, time, projectDuration: project.duration, existing: project.items });
            const link: Link = { from, to, route: defaultRoute(from, to), dash: false, heads: 'end' };
            const placed = placeInTime({ ...draft, link }, project, time);
            commit({ ...project, items: [...project.items, placed.item] }, { selectedId: placed.item.id, time: placed.time });
            return placed.item.id;
          },

          connectToNew: (from, at) => {
            const { project, time } = get();
            const source = project.items.find((item) => item.id === from.item);
            if (!source) return null;
            const type: ItemType = source.type === 'circle' ? 'circle' : 'rect';
            let shape = createItem(type, { center: { x: at[0], y: at[1] }, time, projectDuration: project.duration, existing: project.items });
            if (source.type === type) {
              shape = { ...shape, width: source.width, height: source.height, x: at[0] - source.width / 2, y: at[1] - source.height / 2, style: { ...source.style } };
            }
            const placedShape = placeInTime(shape, project, time);
            const items = [...project.items, placedShape.item];
            const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time, projectDuration: project.duration, existing: items });
            const link: Link = { from, to: { item: placedShape.item.id }, route: 'elbow', dash: false, heads: 'end' };
            const placedArrow = placeInTime({ ...arrow, link }, project, time);
            commit({ ...project, items: [...items, placedArrow.item] }, { selectedId: placedShape.item.id, time: placedShape.time });
            return placedShape.item.id;
          },
```

Run: `node node_modules/vitest/vitest.mjs run src/store`
Expected: PASS.

- [ ] **Step 3: Build the canvas interactions**

```tsx title="src/canvas/EditorStage.tsx"
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import { Arrow, Circle, Group, Layer, Line, Rect, Stage, Transformer } from 'react-konva';
import type Konva from 'konva';
import { useEditor } from '../store/useEditor';
import { resolveItem } from '../engine/resolveItem';
import { describeItem, drawContext, linkPath } from '../render/describe';
import { boundsOf, contains, inflate, sidePoint, SIDES } from '../render/geometry';
import { flatten, pointAlong } from '../render/paths';
import { routePath } from '../render/routing';
import { getIconImage, iconImagesVersion, subscribeIconImages } from '../icons/iconImages';
import { hasLibraryDrag, readLibraryDrag } from '../panels/libraryDrag';
import { useElementSize } from '../ui/useElementSize';
import { linkLabel } from '../model/createItem';
import { defaultRoute, moveLink, withEnd } from '../model/links';
import { round2 } from '../model/math';
import { NodeView } from './NodeView';
import { dragPatch, transformPatch } from './transformMath';
import { acceptBox } from './boundBox';
import type { Item, Link, LinkEnd, Point, Side } from '../model/types';

const PADDING = 32;
const ACCENT = '#f5a524';
const DARK = '#111111';
// Screen pixels; divided by the zoom so they look the same at any canvas size.
const DOT_RADIUS = 6;
const HANDLE_RADIUS = 7;
const SNAP_DISTANCE = 18;
const HOVER_MARGIN = 14;
const HIT_BAND = 14;
const MIN_DRAG = 3;
const MIN_CREATE_DRAG = 30;

/** What a dragged end would attach to: an item, at a side if the pointer is on one of its dots. */
interface Target {
  item: string;
  side?: Side;
}

type Gesture =
  | { kind: 'connect'; from: { item: string; side: Side }; pointer: Point; target?: Target; moved: number }
  | { kind: 'end'; linkId: string; end: 'from' | 'to'; pointer: Point; target?: Target; moved: number };

const asEnd = (target: Target): LinkEnd => (target.side ? { item: target.item, side: target.side } : { item: target.item });
const roundPoint = ([x, y]: Point): Point => [round2(x), round2(y)];

/** A line or arrow with one end moved; a route still at its default follows the default for the new ends. */
function relink(link: Link, which: 'from' | 'to', end: LinkEnd): Link {
  const next = withEnd(link, which, end);
  const route = link.route === defaultRoute(link.from, link.to) ? defaultRoute(next.from, next.to) : link.route;
  return { ...next, route };
}

function anchorsFor(item: Item): string[] {
  if (item.type === 'text' || item.type === 'icon') return ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  return ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'];
}

const setCursor = (event: Konva.KonvaEventObject<MouseEvent>, cursor: string) => {
  const stage = event.target.getStage();
  if (stage) stage.container().style.cursor = cursor;
};

export function EditorStage() {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const selectedId = useEditor((s) => s.selectedId);
  const { select, updateItem, addItem, setPlaying, connect, connectToNew } = useEditor.getState();
  useSyncExternalStore(subscribeIconImages, iconImagesVersion);

  const wrapRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(wrapRef);
  const scale =
    size.width > 0 && size.height > 0
      ? Math.max(0.01, Math.min((size.width - PADDING * 2) / project.width, (size.height - PADDING * 2) / project.height))
      : 0;
  const originX = (size.width - project.width * scale) / 2;
  const originY = (size.height - project.height * scale) / 2;
  /** Screen pixels in canvas units. */
  const px = (screen: number) => screen / scale;

  const ctx = useMemo(() => drawContext(project, getIconImage), [project]);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [labelEdit, setLabelEdit] = useState<{ id: string; value: string; x: number; y: number } | null>(null);
  const cancelLabel = useRef(false);

  const groupRefs = useRef(new Map<string, Konva.Group>());
  const transformerRef = useRef<Konva.Transformer>(null);
  const selected = project.items.find((item) => item.id === selectedId) ?? null;

  // Gesture handlers run outside React's render; they read the latest values from here.
  const live = useRef({ project, time, scale, originX, originY });
  live.current = { project, time, scale, originX, originY };

  // Item groups mount/unmount as the playhead moves, so re-attach the transformer after every render.
  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const node = selected && !selected.link ? groupRefs.current.get(selected.id) : undefined;
    transformer.nodes(node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  });

  const toCanvas = (clientX: number, clientY: number): Point => {
    const rect = wrapRef.current!.getBoundingClientRect();
    const { originX: ox, originY: oy, scale: s } = live.current;
    return [(clientX - rect.left - ox) / s, (clientY - rect.top - oy) / s];
  };

  /** The topmost visible item (not a line) under a canvas point, with a small margin around it. */
  const itemAt = (point: Point, exclude?: string): Item | undefined => {
    const { project: p, time: t, scale: s } = live.current;
    for (let i = p.items.length - 1; i >= 0; i--) {
      const item = p.items[i];
      if (item.link || item.id === exclude || !resolveItem(item, t).visible) continue;
      if (contains(inflate(boundsOf(item), HOVER_MARGIN / s), point)) return item;
    }
    return undefined;
  };

  const targetAt = (point: Point, exclude?: string): Target | undefined => {
    const item = itemAt(point, exclude);
    if (!item) return undefined;
    const bounds = boundsOf(item);
    const side = SIDES.find((s) => {
      const [x, y] = sidePoint(bounds, s);
      return Math.hypot(x - point[0], y - point[1]) <= SNAP_DISTANCE / live.current.scale;
    });
    return side ? { item: item.id, side } : { item: item.id };
  };

  const finishGesture = (g: Gesture) => {
    if (g.moved < MIN_DRAG) return;
    if (g.kind === 'connect') {
      if (g.target) connect({ item: g.from.item, side: g.from.side }, asEnd(g.target));
      else if (g.moved >= MIN_CREATE_DRAG) connectToNew(g.from, roundPoint(g.pointer));
      return;
    }
    const item = live.current.project.items.find((other) => other.id === g.linkId);
    if (!item?.link) return;
    updateItem(item.id, { link: relink(item.link, g.end, g.target ? asEnd(g.target) : { point: roundPoint(g.pointer) }) });
  };

  /** Follows the mouse until release (commit) or Esc (cancel). The store only changes on commit: one undo step. */
  const runGesture = (start: Gesture, event: MouseEvent) => {
    setPlaying(false);
    setHoverId(null);
    const startX = event.clientX;
    const startY = event.clientY;
    let exclude: string | undefined;
    if (start.kind === 'connect') exclude = start.from.item;
    else {
      const link = live.current.project.items.find((item) => item.id === start.linkId)?.link;
      const other = link && (start.end === 'from' ? link.to : link.from);
      exclude = other && 'item' in other ? other.item : undefined;
    }
    let current = start;
    setGesture(current);
    const move = (e: MouseEvent) => {
      const pointer = toCanvas(e.clientX, e.clientY);
      const moved = Math.max(current.moved, Math.hypot(e.clientX - startX, e.clientY - startY));
      current = { ...current, pointer, target: targetAt(pointer, exclude), moved };
      setGesture(current);
    };
    const stop = (commit: boolean) => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      window.removeEventListener('keydown', key);
      setGesture(null);
      if (commit) finishGesture(current);
    };
    const up = () => stop(true);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop(false);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    window.addEventListener('keydown', key);
  };

  const previewPath = useMemo((): Point[] => {
    if (!gesture) return [];
    if (gesture.kind === 'connect') {
      const fromBounds = ctx.bounds(gesture.from.item);
      if (!fromBounds) return [];
      const targetBounds = gesture.target && ctx.bounds(gesture.target.item);
      const to = targetBounds ? { bounds: targetBounds, side: gesture.target!.side } : { point: gesture.pointer };
      return routePath({ from: { bounds: fromBounds, side: gesture.from.side }, to, route: 'elbow', obstacles: ctx.obstacles });
    }
    const item = project.items.find((other) => other.id === gesture.linkId);
    if (!item?.link) return [];
    const end = gesture.target ? asEnd(gesture.target) : { point: gesture.pointer };
    return linkPath({ ...item, link: relink(item.link, gesture.end, end) }, ctx);
  }, [gesture, ctx, project.items]);

  const selectedPath = useMemo(() => (selected?.link && !gesture ? linkPath(selected, ctx) : []), [selected, ctx, gesture]);
  const hovered = !gesture && hoverId ? project.items.find((item) => item.id === hoverId && !item.link) : undefined;
  const targetItem = gesture?.target ? project.items.find((item) => item.id === gesture.target!.item) : undefined;

  const openLabelEditor = (item: Item) => {
    const path = linkPath(item, ctx);
    if (path.length < 2) return;
    const [x, y] = pointAlong(path, 0.5);
    setLabelEdit({ id: item.id, value: item.text?.content ?? '', x: originX + x * scale, y: originY + y * scale });
  };

  const commitLabel = (id: string, value: string) => {
    const item = live.current.project.items.find((other) => other.id === id);
    if (!item) return;
    const content = value.trim();
    if ((item.text?.content ?? '') === content) return;
    updateItem(id, { text: content ? { ...(item.text ?? linkLabel('')), content } : undefined });
  };

  const onDrop = (event: DragEvent) => {
    const data = readLibraryDrag(event.dataTransfer);
    if (!data || scale === 0) return;
    event.preventDefault();
    const [x, y] = toCanvas(event.clientX, event.clientY);
    addItem(data.type, { center: { x, y }, iconName: data.iconName });
  };

  return (
    <div
      className="stage-wrap"
      ref={wrapRef}
      onDragOver={(event) => {
        if (hasLibraryDrag(event.dataTransfer)) event.preventDefault();
      }}
      onDrop={onDrop}
    >
      {scale > 0 && (
        <Stage
          width={size.width}
          height={size.height}
          onMouseDown={(event) => {
            if (event.target === event.target.getStage()) select(null);
          }}
          onMouseMove={(event) => {
            if (gesture) return;
            const id = itemAt(toCanvas(event.evt.clientX, event.evt.clientY))?.id ?? null;
            if (id !== hoverId) setHoverId(id);
          }}
          onMouseLeave={() => setHoverId(null)}
        >
          <Layer>
            <Group x={originX} y={originY} scaleX={scale} scaleY={scale}>
              <Rect
                width={project.width}
                height={project.height}
                fill={project.background}
                shadowColor="black"
                shadowBlur={40}
                shadowOpacity={0.6}
                onMouseDown={() => select(null)}
              />
              <Group clipX={0} clipY={0} clipWidth={project.width} clipHeight={project.height}>
                {project.items.map((item) => {
                  const resolved = resolveItem(item, time);
                  if (!resolved.visible) return null;
                  const { group, children, hitBox, hitPath } = describeItem(item, resolved, ctx);
                  return (
                    <Group
                      key={item.id}
                      {...group}
                      ref={(node) => {
                        if (node) groupRefs.current.set(item.id, node);
                        else groupRefs.current.delete(item.id);
                      }}
                      draggable={!item.link || ('point' in item.link.from && 'point' in item.link.to)}
                      onMouseDown={() => select(item.id)}
                      onDblClick={() => {
                        if (item.link) openLabelEditor(item);
                      }}
                      onDragStart={() => {
                        setPlaying(false);
                        select(item.id);
                      }}
                      onDragEnd={(event) => {
                        if (item.link) {
                          updateItem(item.id, { link: moveLink(item.link, event.target.x() - group.x, event.target.y() - group.y) });
                          return;
                        }
                        updateItem(item.id, dragPatch(item, resolved, event.target.x(), event.target.y()));
                      }}
                      onTransformEnd={(event) => {
                        const node = event.target;
                        const patch = transformPatch(item, resolved, {
                          x: node.x(),
                          y: node.y(),
                          scaleX: node.scaleX(),
                          scaleY: node.scaleY(),
                          rotation: node.rotation(),
                        });
                        // react-konva only re-applies props that changed; scale props didn't, so reset by hand.
                        node.scaleX(resolved.scale);
                        node.scaleY(resolved.scale);
                        updateItem(item.id, patch);
                      }}
                    >
                      {hitPath ? (
                        <Line points={hitPath} stroke="transparent" strokeWidth={1} hitStrokeWidth={px(HIT_BAND)} />
                      ) : (
                        <Rect {...hitBox} fill="transparent" />
                      )}
                      {children.map((child, index) => (
                        <NodeView key={index} desc={child} />
                      ))}
                    </Group>
                  );
                })}
              </Group>

              {selectedPath.length >= 2 && (
                <>
                  <Line points={flatten(selectedPath)} stroke={ACCENT} strokeWidth={px(2)} opacity={0.7} lineCap="round" lineJoin="round" listening={false} />
                  {(['from', 'to'] as const).map((end) => {
                    const [x, y] = end === 'from' ? selectedPath[0] : selectedPath[selectedPath.length - 1];
                    return (
                      <Circle
                        key={end}
                        x={x}
                        y={y}
                        radius={px(HANDLE_RADIUS)}
                        fill={DARK}
                        stroke={ACCENT}
                        strokeWidth={px(2)}
                        onMouseEnter={(e) => setCursor(e, 'crosshair')}
                        onMouseLeave={(e) => setCursor(e, 'default')}
                        onMouseDown={(e) => {
                          e.cancelBubble = true;
                          runGesture({ kind: 'end', linkId: selected!.id, end, pointer: [x, y], moved: 0 }, e.evt);
                        }}
                      />
                    );
                  })}
                </>
              )}

              {hovered &&
                SIDES.map((side) => {
                  const [x, y] = sidePoint(boundsOf(hovered), side);
                  return (
                    <Circle
                      key={side}
                      x={x}
                      y={y}
                      radius={px(DOT_RADIUS)}
                      fill={ACCENT}
                      stroke={DARK}
                      strokeWidth={px(1.5)}
                      onMouseEnter={(e) => setCursor(e, 'crosshair')}
                      onMouseLeave={(e) => setCursor(e, 'default')}
                      onMouseDown={(e) => {
                        e.cancelBubble = true;
                        runGesture({ kind: 'connect', from: { item: hovered.id, side }, pointer: [x, y], moved: 0 }, e.evt);
                      }}
                    />
                  );
                })}

              {gesture && (
                <Group listening={false}>
                  {targetItem && (
                    <>
                      <Rect {...inflate(boundsOf(targetItem), px(6))} stroke={ACCENT} strokeWidth={px(2)} cornerRadius={px(8)} />
                      {SIDES.map((side) => {
                        const [x, y] = sidePoint(boundsOf(targetItem), side);
                        const snapped = gesture.target?.side === side;
                        return <Circle key={side} x={x} y={y} radius={px(snapped ? 8 : 5)} fill={snapped ? ACCENT : DARK} stroke={ACCENT} strokeWidth={px(1.5)} />;
                      })}
                    </>
                  )}
                  {previewPath.length >= 2 && (
                    <Arrow
                      points={flatten(previewPath)}
                      stroke={ACCENT}
                      fill={ACCENT}
                      strokeWidth={px(2.5)}
                      dash={[px(8), px(6)]}
                      pointerLength={px(10)}
                      pointerWidth={px(10)}
                      lineCap="round"
                      lineJoin="round"
                    />
                  )}
                </Group>
              )}
            </Group>
            <Transformer
              ref={transformerRef}
              enabledAnchors={selected ? anchorsFor(selected) : []}
              keepRatio={selected?.type === 'text' || selected?.type === 'icon'}
              flipEnabled={false}
              rotateAnchorOffset={28}
              anchorSize={9}
              anchorStroke={ACCENT}
              anchorFill={DARK}
              borderStroke={ACCENT}
              boundBoxFunc={acceptBox}
              onMouseDown={(event) => {
                event.cancelBubble = true;
              }}
            />
          </Layer>
        </Stage>
      )}
      {labelEdit && (
        <input
          className="label-editor"
          style={{ left: labelEdit.x, top: labelEdit.y }}
          autoFocus
          value={labelEdit.value}
          placeholder="Label"
          aria-label="Line label"
          onChange={(e) => setLabelEdit({ ...labelEdit, value: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              cancelLabel.current = true;
              e.currentTarget.blur();
            }
          }}
          onBlur={() => {
            if (!cancelLabel.current) commitLabel(labelEdit.id, labelEdit.value);
            cancelLabel.current = false;
            setLabelEdit(null);
          }}
        />
      )}
    </div>
  );
}
```

Append to `src/styles.css`:

```css
.label-editor { position: absolute; z-index: 5; min-width: 180px; padding: 6px 10px; font-weight: 500; text-align: center; color: var(--text); background: var(--panel-2); border: 1px solid var(--accent); border-radius: 6px; outline: none; transform: translate(-50%, -50%); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45); }
```

- [ ] **Step 4: Run tests, type-check, build, and use it**

Run: `node node_modules/vitest/vitest.mjs run && ./node_modules/.bin/tsc --noEmit -p . && ./node_modules/.bin/vite build`
Expected: all pass, tsc clean, build OK.

In Chrome (dev server), using a scene with two boxes and a wide box between them:
1. Hover a box: 4 dots show.
2. Drag from its right dot to the other box: a dashed preview follows the pointer and the target highlights. On release a rounded-elbow arrow appears that goes around the box in between, and the code shows `arrow: a.right -> b`.
3. Drag the second box: the arrow follows.
4. Drag from a dot to empty canvas: a connected copy of the box appears.
5. Select an arrow: handles appear. Drag an end onto another box (it re-attaches) or onto empty space (it becomes a free end).
6. Double-click an arrow, type "HTTPS" and press Enter: the label shows on a chip.
7. Press Esc during a drag: nothing changes.

- [ ] **Step 5: Commit**

```bash
git add src/store src/canvas/EditorStage.tsx src/styles.css
git commit -m "feat: connect items on the canvas with hover dots, end handles, drop-to-create and labels"
```

---

### Task 4: Guide, schema, examples and end-to-end check

**Files:**
- Modify: `docs/scene-format.md`, `public/scene.schema.json`, `examples/index-lookup.scene.yaml`, `package.json`, `README.md`
- Create: `examples/https.scene.yaml`, `examples/request-flow.scene.yaml`, `e2e/arrows.e2e.mjs`
- Regenerate: `skills/motion-scene/SKILL.md` (`npm run sync:skill`)
- Test: `src/scene/examples.test.ts` (existing; now also covers the new examples and keys). Add one negative case to it.

**Interfaces:**
- Consumes: everything above.
- Produces: the guide (single source), the schema, examples, the `arrows.e2e.mjs` check, and `npm run test:e2e` running all three E2E scripts.

- [ ] **Step 1: Write the failing test**

In `src/scene/examples.test.ts`:
- add to the "the schema rejects" table: `['an unknown arrow side', { items: [{ arrow: 'a.middle -> b' }] }],`;
- add a test:

```ts
  it('documents connected arrows with labels in an example', () => {
    const flow = Object.entries(examples).find(([path]) => path.endsWith('request-flow.scene.yaml'))?.[1] ?? '';
    expect(flow).toContain('label:');
    expect(flow).toMatch(/arrow: \w+\.\w+ -> \w+\.\w+/);
    expect(sceneToProject(flow).project?.items.some((item) => item.link?.route === 'curve')).toBe(true);
  });
```

Run: `node node_modules/vitest/vitest.mjs run src/scene/examples.test.ts`
Expected: FAIL. The new example doesn't exist, and the schema still accepts `a.middle`.

- [ ] **Step 2: Update the guide, schema and examples**

In `docs/scene-format.md`:

1. In the Items table, replace the `arrow` and `line` rows with:

```md
| `arrow` | `arrow: users -> db` | Joins two items and follows them (see "Lines and arrows"). `[[x1, y1], [x2, y2]]` draws between two points. |
| `line` | `line: users -> db` | Like `arrow`, without an arrowhead. |
```

2. In the Style table, replace the `route` row with:

```md
| `route` | line, arrow | `elbow` (rounded right angles), `curve` or `straight` |
```

3. Add this section right after the Style section, before "## Timing":

````md
## Lines and arrows

```yaml
- arrow: users -> db                # attached to both items; the best sides are picked automatically
- arrow: users.bottom -> db.top     # leave users from its bottom, enter db from its top
- arrow: users -> [600, 900]        # one free end at a point
- arrow: "[100, 1700] -> db"        # quote the value when it starts with [
- line: [[100, 200], [400, 200]]    # two free points
```

- Attached ends follow their items when they move, and elbow routes go around other items.
- `route`: `elbow` (rounded right angles; the default when an end is attached), `curve`, or
  `straight` (the default between two free points).
- `heads`: `end` (the default for arrows), `start`, `both` or `none`. Lines have no heads unless
  you set `heads`.
- `dash: true` draws a dashed line.
- `label: HTTPS request` puts text in the middle of the line, in the line's colour. `fontSize` sets
  its size (default 28).
- Lines and arrows connect boxes, circles, text and icons, not other lines.
````

4. In the first example, add `label: reads every row` to the `arrow: users -> db` item (after `after: db`).
5. In "Rules for writing good scenes", add a rule 9: `9. Connect related items with \`arrow: a -> b\` instead of drawing arrows by coordinates, and give arrows a short \`label\` saying what flows.`

In `examples/index-lookup.scene.yaml`, add `    label: reads every row` after the arrow's `after: db` line, the same as in the guide.

In `public/scene.schema.json`:
- replace `$defs.lineValue` with:

```json
    "lineValue": {
      "oneOf": [
        {
          "type": "string",
          "pattern": "^\\s*([A-Za-z_][A-Za-z0-9_-]*(\\.(top|right|bottom|left))?|\\[\\s*-?\\d*\\.?\\d+\\s*,\\s*-?\\d*\\.?\\d+\\s*\\])\\s*->\\s*([A-Za-z_][A-Za-z0-9_-]*(\\.(top|right|bottom|left))?|\\[\\s*-?\\d*\\.?\\d+\\s*,\\s*-?\\d*\\.?\\d+\\s*\\])\\s*$"
        },
        { "type": "array", "items": { "$ref": "#/$defs/point" }, "minItems": 2, "maxItems": 2 }
      ]
    },
    "lineLook": {
      "properties": {
        "route": { "enum": ["elbow", "curve", "straight"] },
        "color": { "$ref": "#/$defs/color" },
        "thickness": { "type": "number", "exclusiveMinimum": 0 },
        "dash": { "type": "boolean" },
        "heads": { "enum": ["end", "start", "both", "none"] },
        "label": { "type": ["string", "number"] },
        "fontSize": { "type": "number", "minimum": 8, "maximum": 400 }
      }
    },
```

- in both `lineItem` and `arrowItem`:
  - change `"allOf"` to `[{ "$ref": "#/$defs/common" }, { "$ref": "#/$defs/lineLook" }]`;
  - delete their own `route`, `color` and `thickness` properties, keeping only `line`/`arrow`, `in` and `out`.

```yaml title="examples/https.scene.yaml"
# How HTTPS works: the TLS handshake, step by step
version: 1
name: How HTTPS works
canvas:
  size: 9:16
  background: "#0b0b0c"
  length: 11
defaults:
  out: fade 0.4s

items:
  - id: title
    text: How HTTPS works
    fontSize: 76
    at: [540, 200]
    in: slideUp 0.5s
  - id: tls
    text: the TLS handshake
    fontSize: 44
    pill: true
    below: title
    gap: 20
    after: title
    in: pop 0.4s back

  - id: browser
    icon: monitor
    size: 140
    at: [220, 520]
    after: tls
    in: pop 0.5s back
  - id: browserLabel
    text: Browser
    fontSize: 32
    fontWeight: medium
    below: browser
    gap: 12
    with: browser
  - id: server
    icon: server
    size: 140
    at: [860, 520]
    with: browser
    in: pop 0.5s back
  - id: serverLabel
    text: Server
    fontSize: 32
    fontWeight: medium
    below: server
    gap: 12
    with: server
  - id: lifeL
    line: [[220, 670], [220, 1340]]
    color: "#2c2c31"
    thickness: 3
    after: browser
    in: draw 0.6s
  - id: lifeR
    line: [[860, 670], [860, 1340]]
    color: "#2c2c31"
    thickness: 3
    with: lifeL
    in: draw 0.6s

  - id: hello
    arrow: [[240, 800], [840, 800]]
    label: 1 · Hello + my supported ciphers
    fontSize: 30
    after: lifeL
    in: draw 0.6s
  - id: cert
    arrow: [[840, 950], [240, 950]]
    label: 2 · Certificate + public key
    fontSize: 30
    after: hello
    delay: 0.4
    in: draw 0.6s

  - id: verifyBg            # hides the lifeline behind the icon
    circle: ""
    size: 120
    fill: "#0b0b0c"
    border: none
    at: [220, 1090]
    with: verifyIcon
  - id: verifyIcon
    icon: shield-check
    size: 96
    color: "#4ade80"
    at: [220, 1090]
    after: cert
    delay: 0.4
    in: pop 0.5s back
  - id: verify
    text: "3 · Browser checks the certificate\nis signed by a trusted CA"
    fontSize: 28
    fontWeight: medium
    align: left
    at: [560, 1090]
    with: verifyIcon
    in: typewriter 0.8s linear

  - id: secret
    arrow: [[240, 1250], [840, 1250]]
    color: "#f5a524"
    label: 4 · Encrypted session secret
    fontSize: 30
    after: verify
    delay: 0.4
    in: draw 0.6s
  - id: keyL
    icon: key-round
    size: 84
    color: "#f5a524"
    at: [220, 1420]
    after: secret
    in: pop 0.5s back
  - id: keyR
    icon: key-round
    size: 84
    color: "#f5a524"
    at: [860, 1420]
    with: keyL
    in: pop 0.5s back
  - id: sameKey
    text: same session key on both sides
    fontSize: 28
    pill: true
    at: [540, 1420]
    with: keyL

  - id: lock
    icon: lock
    size: 110
    color: "#f5a524"
    at: [540, 1600]
    after: sameKey
    delay: 0.4
    in: pop 0.5s back
  - id: secure
    text: 5 · Everything after this is encrypted
    fontSize: 30
    fontWeight: medium
    below: lock
    gap: 20
    with: lock
    in: fade 0.5s
  - id: formula
    text: HTTPS = HTTP + TLS
    fontSize: 56
    fontWeight: bold
    color: "#111111"
    pill: "#f5a524"
    at: [540, 1800]
    after: secure
    delay: 0.3
    in: pop 0.5s back
```

```yaml title="examples/request-flow.scene.yaml"
# Where a web request goes: connected arrows that follow their boxes
version: 1
name: Request flow
canvas:
  size: 9:16
  length: 9
defaults:
  out: fade 0.4s
items:
  - id: title
    text: Where does a request go?
    fontSize: 64
    at: [540, 200]
    in: slideUp
  - id: client
    box: Browser
    size: [320, 130]
    at: [540, 470]
    after: title
    in: pop 0.5s back
  - id: cdn
    box: CDN
    size: [240, 130]
    at: [220, 820]
    after: client
    in: pop 0.5s back
  - arrow: client.left -> cdn.top
    label: static files
    with: cdn
    in: draw 0.6s
  - id: api
    box: API server
    size: [320, 130]
    at: [540, 1180]
    after: cdn
    delay: 0.4
    in: pop 0.5s back
  - arrow: client.bottom -> api.top
    label: API call
    with: api
    in: draw 0.6s
  - id: cache
    circle: cache
    size: 170
    at: [880, 820]
    after: api
    delay: 0.4
    in: pop 0.5s back
  - arrow: api.right -> cache.bottom
    route: curve
    dash: true
    heads: both
    label: lookup
    with: cache
    in: draw 0.6s
  - id: db
    icon: database
    size: 140
    at: [540, 1560]
    after: cache
    delay: 0.4
    in: pop 0.5s back
  - arrow: api -> db
    label: SQL
    with: db
    in: draw 0.6s
```

Run: `npm run sync:skill`
Expected: `skills/motion-scene/SKILL.md updated`

Run: `node node_modules/vitest/vitest.mjs run`
Expected: PASS, including every example and guide scene against the schema and the editor.

- [ ] **Step 3: Write the end-to-end check**

```js title="e2e/arrows.e2e.mjs"
// End-to-end check for smart arrows, in headless Google Chrome: connect two boxes by dragging from a hover
// dot, drop on empty canvas to create a connected box, double-click to label, move a box, export an MP4.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'e2e', 'output');
mkdirSync(outDir, { recursive: true });

const scene = `version: 1
name: Arrows E2E
canvas:
  size: 9:16
  length: 6
items:
  - id: a
    box: A
    at: [300, 500]
  - id: b
    box: B
    at: [780, 1300]
  - id: wall
    box: wall
    size: [700, 120]
    at: [540, 900]
`;

const server = await createServer({ root, logLevel: 'error', server: { port: 5197, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const savedScene = async () => {
    await page.waitForTimeout(600);
    return page.evaluate(() => localStorage.getItem('motion-poc:scene'));
  };

  await page.goto('http://localhost:5197/');
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(scene);
  await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Properties' }).click();

  // Scrub to 3 s, where every box is on screen; map canvas points to the screen.
  const ruler = await page.locator('.tl-ruler').boundingBox();
  await page.mouse.click(ruler.x + ruler.width * 0.5, ruler.y + ruler.height / 2);
  const stage = await page.locator('.stage-wrap').boundingBox();
  const scale = Math.min((stage.width - 64) / 1080, (stage.height - 64) / 1920);
  const screen = ([x, y]) => [stage.x + (stage.width - 1080 * scale) / 2 + x * scale, stage.y + (stage.height - 1920 * scale) / 2 + y * scale];
  const drag = async (from, to) => {
    await page.mouse.move(...screen(from));
    await page.mouse.down();
    await page.mouse.move(...screen(to), { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(300);
  };

  // 1. Hover A, drag from its right dot onto B.
  await page.mouse.move(...screen([300, 500]));
  await page.waitForTimeout(150);
  await drag([480, 500], [780, 1300]);
  let code = await savedScene();
  assert.match(code, /arrow: a\.right -> b/, 'dragging from the right dot to b connects them');
  await page.screenshot({ path: join(outDir, 'arrows-connected.png') });

  // 2. Hover B, drag from its bottom dot to empty canvas: a connected copy appears there.
  await page.mouse.move(...screen([780, 1300]));
  await page.waitForTimeout(150);
  await drag([780, 1400], [780, 1650]);
  code = await savedScene();
  assert.match(code, /id: box1\n\s+box: ""/, 'a new box is created');
  assert.match(code, /arrow: b\.bottom -> box1/, 'and connected from b');

  // 3. Double-click the short vertical arrow between b and box1, and label it.
  await page.mouse.click(10, 10);
  await page.mouse.dblclick(...screen([780, 1475]));
  await page.locator('.label-editor').fill('cache miss');
  await page.keyboard.press('Enter');
  code = await savedScene();
  assert.match(code, /label: cache miss/, 'the label is saved');

  // 4. Move B: arrows stay attached.
  await drag([700, 1300], [600, 1250]);
  code = await savedScene();
  assert.match(code, /arrow: a\.right -> b/);
  assert.ok(!code.includes('at: [780, 1300]'), 'b moved');
  await page.screenshot({ path: join(outDir, 'arrows-moved.png') });

  // 5. Export.
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 120_000 }),
    page.getByRole('button', { name: 'Start export' }).click(),
  ]);
  const videoPath = join(outDir, 'arrows.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', videoPath]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 180);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '4', '-i', videoPath, '-frames:v', '1', join(outDir, 'arrows-4s.png')]);
  assert.deepEqual(errors, []);
  console.log('E2E arrows OK');
} finally {
  await browser.close();
  await server.close();
}
```

In `package.json`, set `"test:e2e"` to `"node e2e/export.e2e.mjs && node e2e/scene.e2e.mjs && node e2e/arrows.e2e.mjs"`.

Append to the README's "Scene code" section:

```md
- Arrows: hover an item and drag from one of its dots to another item to connect them. Move either item
  and the arrow re-routes. Select an arrow to drag its ends, and double-click it to add a label.
```

- [ ] **Step 4: Verify everything**

Run: `node node_modules/vitest/vitest.mjs run && ./node_modules/.bin/tsc --noEmit -p . && ./node_modules/.bin/vite build && npm run test:e2e`
Expected:
- all unit tests pass, tsc clean, build OK;
- `E2E export OK`, `E2E scene code OK` and `E2E arrows OK`;
- `arrows-connected.png` shows a rounded elbow from A that goes around the wall to B;
- `arrows-4s.png` shows the labelled arrow in the exported video.

Render `examples/request-flow.scene.yaml` and `examples/https.scene.yaml` in the editor and look at them.

- [ ] **Step 5: Commit**

```bash
git add docs/scene-format.md public examples skills e2e/arrows.e2e.mjs package.json README.md src/scene/examples.test.ts
git commit -m "feat: document smart arrows, schema and examples, with an end-to-end check"
```
