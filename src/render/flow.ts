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

/** When dots leave the start (seconds after the flow started), without end. */
function* departures(length: number, flow: Flow, seed: string, radius: number): Generator<number> {
  const mean = length / flow.speed / flow.dots;
  const minGap = (2.5 * radius) / flow.speed;
  const next = random(hash(seed));
  for (let left = 0; ; left += Math.max(minGap, Math.min(-Math.log(1 - next()) * mean, 3 * mean))) yield left;
}

/**
 * The dots of a flow `time` seconds after it started, along `path`: uneven but repeatable traffic.
 * Gaps between dots are exponential (clusters and lulls) around the mean that keeps about `flow.dots`
 * on the path, never shorter than it takes a dot to clear the one ahead, never longer than 3× the mean.
 * `reference` is the length the schedule keeps to (the path's length when the dots started): a dot that
 * has gone d pixels sits at d / reference of the path, so dots stay on time on a line that stretches.
 */
export function flowDots(path: Point[], flow: Flow, time: number, seed: string, radius: number, reference = pathLength(path)): FlowDot[] {
  if (time < 0 || path.length < 2 || flow.dots <= 0 || flow.speed <= 0) return [];
  if (reference < 1 || pathLength(path) < 1) return [];
  const fade = Math.min(40, reference * 0.15);
  const dots: FlowDot[] = [];
  for (const left of departures(reference, flow, seed, radius)) {
    if (left > time) break;
    const distance = (time - left) * flow.speed;
    if (distance > reference) continue;
    const opacity = clamp(distance / fade, 0, 1) * clamp((reference - distance) / fade, 0, 1);
    dots.push({ point: pointAlong(path, distance / reference), opacity });
  }
  return dots;
}

/** When dots reach the end of a path `length` long (seconds after the flow started), up to `until`. */
export function flowArrivals(length: number, flow: Flow, seed: string, radius: number, until: number): number[] {
  if (flow.dots <= 0 || flow.speed <= 0 || length < 1) return [];
  const travel = length / flow.speed;
  const out: number[] = [];
  for (const left of departures(length, flow, seed, radius)) {
    if (left + travel > until) break;
    out.push(left + travel);
  }
  return out;
}
