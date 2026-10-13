import type { Point } from '../model/types';
import type { Box } from './geometry';
import { clamp } from '../model/math';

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

/** The direction of travel in degrees (0 = right, 90 = down) at a fraction (0..1) along a path, over the nearest 2 px. */
export function headingAlong(points: Point[], fraction: number): number {
  const length = pathLength(points);
  if (points.length < 2 || length === 0) return 0;
  const step = Math.min(2, length / 2) / length;
  const [ax, ay] = pointAlong(points, clamp(fraction - step, 0, 1));
  const [bx, by] = pointAlong(points, clamp(fraction + step, 0, 1));
  return (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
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
