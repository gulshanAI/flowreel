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
  // An item that holds a port surrounds that end (a container), so it isn't in the way.
  const kept = obstacles.filter((o) => !contains(o, a.point) && !contains(o, b.point));
  const start = stubEnd(a, b, kept);
  const end = stubEnd(b, a, kept);
  const arrive: Point | undefined = b.dir ? [-b.dir[0], -b.dir[1]] : undefined;
  // Full room around each item, but never so much that it swallows a stub: close neighbours leave a narrow lane.
  const blocks = kept.map((o) => inflate(o, Math.min(MARGIN, distanceTo(o, start), distanceTo(o, end))));
  const middle = simpleRoute(start, a.dir, end, arrive, blocks) ?? gridRoute(start, a.dir, end, arrive, blocks) ?? zRoute(start, a.dir, end);
  return simplify([a.point, ...middle, b.point]);
}

/**
 * Where the straight run out of a port ends: STUB long, but at most halfway to the other port when it lies
 * ahead, and halfway to the first item straight ahead, so close items never get crossing or buried stubs.
 */
function stubEnd(port: Port, other: Port, obstacles: Box[]): Point {
  const dir = port.dir;
  if (!dir) return port.point;
  let length = STUB;
  const ahead = dot(sub(other.point, port.point), dir);
  if (ahead > 0) length = Math.min(length, ahead / 2);
  const [x, y] = port.point;
  for (const o of obstacles) {
    const inLine = dir[0] === 0 ? x > o.x && x < o.x + o.width : y > o.y && y < o.y + o.height;
    if (!inLine) continue;
    const face = dir[0] === 1 ? o.x - x : dir[0] === -1 ? x - (o.x + o.width) : dir[1] === 1 ? o.y - y : y - (o.y + o.height);
    if (face >= 0) length = Math.min(length, face / 2);
  }
  return add(port.point, dir, length);
}

/** How far a point is outside a box (the larger of the two axis distances; 0 inside). */
function distanceTo(o: Box, [x, y]: Point): number {
  const dx = Math.max(o.x - x, 0, x - (o.x + o.width));
  const dy = Math.max(o.y - y, 0, y - (o.y + o.height));
  return Math.max(dx, dy);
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
    if ((leave && dot(first, leave) < 0) || (arrive && dot(last, arrive) < 0)) return undefined;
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
