import type { Item, Loop, LoopType } from '../model/types';
import { PALETTE } from '../model/defaults';
import { phaseDurations, type Resolved } from './resolveItem';

export const LOOP_TYPES: readonly LoopType[] = ['pulse', 'ping', 'shake', 'blink', 'bounce', 'float', 'spin'];

/** Seconds one cycle takes, and from one cycle's start to the next. */
export const LOOP_DEFAULTS: Record<LoopType, { duration: number; every: number }> = {
  pulse: { duration: 0.5, every: 1.2 },
  ping: { duration: 1, every: 1.5 },
  shake: { duration: 0.5, every: 1.5 },
  blink: { duration: 0.8, every: 1.6 },
  bounce: { duration: 0.6, every: 1.2 },
  float: { duration: 2.4, every: 2.4 },
  spin: { duration: 1.6, every: 1.6 },
};

/** The spacing a loop gets when only its length is given. */
export const defaultEvery = (type: LoopType, duration: number): number => Math.max(LOOP_DEFAULTS[type].every, duration);

export const newLoop = (type: LoopType): Loop => ({
  type,
  duration: LOOP_DEFAULTS[type].duration,
  every: LOOP_DEFAULTS[type].every,
  repeat: null,
  start: { delay: 0 },
  on: 'rhythm',
  strength: 1,
  color: PALETTE.accent,
});

/** What loops need from the rest of the project. */
export interface LoopTiming {
  /** When an item starts, for loops that start with it. */
  startOf(id: string): number | undefined;
  /** When flow dots reach an item, ascending. */
  arrivals(id: string): number[];
}

const MAX_RINGS = 6;

/** When the loop begins: after the item is in (or after another item starts), plus its delay. */
function loopBegin(item: Item, loop: Loop, timing: LoopTiming): number {
  const anchor = (loop.start.item !== undefined ? timing.startOf(loop.start.item) : undefined) ?? item.start + phaseDurations(item).inDur;
  return anchor + loop.start.delay;
}

/** When each of the loop's cycles starts, before `until`: the same cycles `activeCycles` runs (used for loop sounds). */
export function cycleStarts(item: Item, loop: Loop, timing: LoopTiming, until: number): number[] {
  if (loop.duration <= 0) return [];
  const begin = loopBegin(item, loop, timing);
  const limit = loop.repeat ?? Infinity;
  const out: number[] = [];
  if (loop.on === 'arrivals') {
    for (const s of timing.arrivals(item.id)) {
      if (s < begin) continue;
      if (s >= until || out.length >= limit) break;
      out.push(s);
    }
    return out;
  }
  const every = Math.max(loop.every, loop.duration);
  for (let k = 0; k < limit; k++) {
    const s = begin + k * every;
    if (s >= until) break;
    out.push(s);
  }
  return out;
}

/** Progress (0–1) of each of the loop's cycles running at time `t`, oldest first. */
export function activeCycles(item: Item, loop: Loop, t: number, timing: LoopTiming): number[] {
  const begin = loopBegin(item, loop, timing);
  const limit = loop.repeat ?? Infinity;
  const progress = (s: number) => (t - s) / loop.duration;
  const out: number[] = [];
  if (loop.duration <= 0 || t < begin) return out;
  if (loop.on === 'arrivals') {
    let taken = 0;
    for (const s of timing.arrivals(item.id)) {
      if (s < begin) continue;
      if (s > t || taken >= limit) break;
      taken++;
      if (t < s + loop.duration) out.push(progress(s));
    }
    return out;
  }
  const every = Math.max(loop.every, loop.duration);
  const last = Math.min(Math.floor((t - begin) / every), limit - 1);
  for (let k = Math.max(0, Math.ceil((t - begin - loop.duration) / every)); k <= last; k++) {
    const s = begin + k * every;
    if (t < s + loop.duration) out.push(progress(s));
  }
  return out;
}

const bump = (p: number) => Math.sin(Math.PI * p) ** 2;

/** The item's look at time `t` with its loop on top of the in/out animations. */
export function applyLoop(item: Item, r: Resolved, t: number, timing: LoopTiming): Resolved {
  const loop = item.loop;
  if (!loop || item.link || !r.visible) return r;
  const cycles = activeCycles(item, loop, t, timing);
  if (!cycles.length) return r;
  const k = loop.strength;
  const newest = cycles[cycles.length - 1];
  const most = (f: (p: number) => number) => Math.max(...cycles.map(f));
  switch (loop.type) {
    case 'pulse':
      return { ...r, scale: r.scale * (1 + 0.1 * k * most(bump)) };
    case 'blink':
      return { ...r, opacity: r.opacity * (1 - Math.min(1, 0.85 * k) * most(bump)) };
    case 'bounce':
      return { ...r, dy: r.dy - 30 * k * most((p) => 4 * p * (1 - p)) };
    case 'shake':
      return { ...r, dx: r.dx + 12 * k * Math.sin(8 * Math.PI * newest) * (1 - newest) };
    case 'float':
      return { ...r, dy: r.dy - 10 * k * Math.sin(2 * Math.PI * newest) };
    case 'spin':
      return { ...r, rotation: r.rotation + 360 * newest };
    case 'ping':
      return { ...r, rings: cycles.slice(-MAX_RINGS) };
  }
}
