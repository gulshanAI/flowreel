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
