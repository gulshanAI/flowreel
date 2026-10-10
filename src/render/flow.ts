import type { Flow, Point } from '../model/types';
import { clamp } from '../model/math';
import { pathLength, pointAlong } from './paths';

export interface FlowDot {
  point: Point;
  opacity: number;
}

/** FNV-1a: a 32-bit hash of a string, as a seed. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small, repeatable random generator returning numbers in [0, 1). */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The dots of a flow `time` seconds after it started, along `path`: uneven but repeatable traffic.
 * Gaps between dots are exponential (clusters and lulls) around the mean that keeps about `flow.dots`
 * on the path, never shorter than it takes a dot to clear the one ahead, never longer than 3× the mean.
 */
export function flowDots(path: Point[], flow: Flow, time: number, seed: string, radius: number): FlowDot[] {
  if (time < 0 || path.length < 2 || flow.dots <= 0 || flow.speed <= 0) return [];
  const length = pathLength(path);
  if (length < 1) return [];
  const mean = length / flow.speed / flow.dots;
  const minGap = (2.5 * radius) / flow.speed;
  const fade = Math.min(40, length * 0.15);
  const next = random(hash(seed));
  const dots: FlowDot[] = [];
  for (let left = 0; left <= time; left += Math.max(minGap, Math.min(-Math.log(1 - next()) * mean, 3 * mean))) {
    const distance = (time - left) * flow.speed;
    if (distance > length) continue;
    const opacity = clamp(distance / fade, 0, 1) * clamp((length - distance) / fade, 0, 1);
    dots.push({ point: pointAlong(path, distance / length), opacity });
  }
  return dots;
}
