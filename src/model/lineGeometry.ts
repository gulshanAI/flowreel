import type { Item } from './types';
import { round2 } from './math';

export type Point = [number, number];

/** Height of a free line's box: the line runs through its middle. */
export const LINE_BOX_HEIGHT = 24;

/** The rotated box the editor uses for a free line drawn from `a` to `b`. */
export function boxFromPoints(a: Point, b: Point, height = LINE_BOX_HEIGHT) {
  const width = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
  const cx = (a[0] + b[0]) / 2;
  const cy = (a[1] + b[1]) / 2;
  return {
    x: round2(cx - width / 2),
    y: round2(cy - height / 2),
    width: round2(width),
    height,
    rotation: round2((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI),
  };
}

/** End points of a free line's box (the line runs through the box centre along its rotation). */
export function pointsFromBox(item: Pick<Item, 'x' | 'y' | 'width' | 'height' | 'rotation'>): [Point, Point] {
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  const radians = (item.rotation * Math.PI) / 180;
  const dx = (Math.cos(radians) * item.width) / 2;
  const dy = (Math.sin(radians) * item.width) / 2;
  return [
    [round2(cx - dx), round2(cy - dy)],
    [round2(cx + dx), round2(cy + dy)],
  ];
}
