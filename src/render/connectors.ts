import type { Item, Route } from '../model/types';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Ellipse instead of rectangle when working out where a connector leaves the item. */
  round: boolean;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Space between a connector's end and the item it touches. */
export const CONNECTOR_GAP = 14;

export function boundsOf(item: Item): Bounds {
  return { x: item.x, y: item.y, width: item.width, height: item.height, round: item.type === 'circle' };
}

/** Where a ray from the centre of `b` in direction (dx, dy) leaves its rectangle or ellipse. */
function exitPoint(b: Bounds, dx: number, dy: number): [number, number] {
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const hw = b.width / 2;
  const hh = b.height / 2;
  const scale = b.round
    ? 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2)
    : Math.min(dx === 0 ? Infinity : hw / Math.abs(dx), dy === 0 ? Infinity : hh / Math.abs(dy));
  return [cx + dx * scale, cy + dy * scale];
}

/** Flat point list for a connector between two items; empty when they overlap or touch. */
export function connectorPoints(from: Bounds, to: Bounds, route: Route, gap = CONNECTOR_GAP): number[] {
  const ax = from.x + from.width / 2;
  const ay = from.y + from.height / 2;
  const bx = to.x + to.width / 2;
  const by = to.y + to.height / 2;
  if (route === 'elbow') return elbowPoints(from, to, [ax, ay], [bx, by], gap);
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.hypot(dx, dy);
  if (length === 0) return [];
  const ux = dx / length;
  const uy = dy / length;
  const [sx, sy] = exitPoint(from, dx, dy);
  const [ex, ey] = exitPoint(to, -dx, -dy);
  const start = [sx + ux * gap, sy + uy * gap];
  const end = [ex - ux * gap, ey - uy * gap];
  if ((end[0] - start[0]) * ux + (end[1] - start[1]) * uy <= 0) return [];
  return [start[0], start[1], end[0], end[1]];
}

/** Right-angle path: out of one item along the dominant axis, across, and into the other. */
function elbowPoints(from: Bounds, to: Bounds, [ax, ay]: number[], [bx, by]: number[], gap: number): number[] {
  if (Math.abs(bx - ax) >= Math.abs(by - ay)) {
    const dir = Math.sign(bx - ax) || 1;
    const sx = ax + dir * (from.width / 2 + gap);
    const ex = bx - dir * (to.width / 2 + gap);
    if ((ex - sx) * dir <= 0) return [];
    const mid = (sx + ex) / 2;
    return [sx, ay, mid, ay, mid, by, ex, by];
  }
  const dir = Math.sign(by - ay) || 1;
  const sy = ay + dir * (from.height / 2 + gap);
  const ey = by - dir * (to.height / 2 + gap);
  if ((ey - sy) * dir <= 0) return [];
  const mid = (sy + ey) / 2;
  return [ax, sy, ax, mid, bx, mid, bx, ey];
}

/** The first `progress` (0..1) of a polyline's length. */
export function partialPolyline(points: number[], progress: number): number[] {
  if (points.length < 4 || progress >= 1) return points;
  if (progress <= 0) return [];
  const lengths: number[] = [];
  for (let i = 2; i < points.length; i += 2) lengths.push(Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]));
  let remaining = lengths.reduce((sum, length) => sum + length, 0) * progress;
  const out = [points[0], points[1]];
  for (let s = 0; s < lengths.length; s++) {
    const [x0, y0, x1, y1] = points.slice(2 * s, 2 * s + 4);
    if (remaining >= lengths[s]) {
      out.push(x1, y1);
      remaining -= lengths[s];
      continue;
    }
    const k = lengths[s] === 0 ? 0 : remaining / lengths[s];
    out.push(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
    break;
  }
  return out;
}

export function polylineBox(points: number[]): Box {
  if (points.length < 2) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
