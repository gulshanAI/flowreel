import type { AnimType, Item } from '../model/types';
import { POP_FROM, SLIDE_OFFSET } from '../model/defaults';
import { clamp } from '../model/math';
import type { Pose } from './move';
import { ease } from './easing';

/** How an item looks at one moment, relative to its rest pose. */
export interface Resolved {
  visible: boolean;
  dx: number;
  dy: number;
  /** Uniform scale about the item center. */
  scale: number;
  /** Multiplied with the item's own opacity. */
  opacity: number;
  /** 0..1 fraction of text characters shown. */
  textProgress: number;
  /** 0..1 fraction of a line's length drawn. */
  drawProgress: number;
  /** Seconds since the item started (0 while hidden). */
  age: number;
  /** Degrees added to the item's rotation. */
  rotation: number;
  /** Progress (0–1) of each ping ring drawn around the item. */
  rings: number[];
  /** How brightly the item glows (0–1). */
  glow: number;
  /** Where the item's moves put it at this moment, and its opacity and colours; absent without moves. */
  pose?: Pose;
}

export const HIDDEN: Resolved = { visible: false, dx: 0, dy: 0, scale: 1, opacity: 0, textProgress: 0, drawProgress: 0, age: 0, rotation: 0, rings: [], glow: 0 };
export const REST: Resolved = { visible: true, dx: 0, dy: 0, scale: 1, opacity: 1, textProgress: 1, drawProgress: 1, age: 0, rotation: 0, rings: [], glow: 0 };

/** Direction of travel for each slide. */
const SLIDE_DIRECTION: Partial<Record<AnimType, [number, number]>> = {
  slideUp: [0, -1],
  slideDown: [0, 1],
  slideLeft: [-1, 0],
  slideRight: [1, 0],
};

/** In/out durations, scaled down proportionally when together they exceed the item's length. */
export function phaseDurations(item: Item): { inDur: number; outDur: number } {
  const length = Math.max(0, item.end - item.start);
  let inDur = item.animIn.type === 'none' ? 0 : Math.max(0, item.animIn.duration);
  let outDur = item.animOut.type === 'none' ? 0 : Math.max(0, item.animOut.duration);
  const total = inDur + outDur;
  if (total > length && total > 0) {
    const k = length / total;
    inDur *= k;
    outDur *= k;
  }
  return { inDur, outDur };
}

/** presence: 0 = fully absent, 1 = at rest (may overshoot 1 with `back` easing). */
function applyPresence(type: AnimType, presence: number, phase: 'in' | 'out'): Resolved {
  const p01 = clamp(presence, 0, 1);
  const direction = SLIDE_DIRECTION[type];
  if (direction) {
    // Entering travels toward rest; leaving travels away from it, both along `direction`.
    const distance = (phase === 'in' ? -1 : 1) * (1 - presence) * SLIDE_OFFSET;
    return { ...REST, dx: direction[0] * distance + 0, dy: direction[1] * distance + 0, opacity: p01 };
  }
  switch (type) {
    case 'fade':
      return { ...REST, opacity: p01 };
    case 'pop':
      return { ...REST, scale: Math.max(0, POP_FROM + (1 - POP_FROM) * presence), opacity: p01 };
    case 'typewriter':
      return { ...REST, textProgress: p01 };
    case 'draw':
      return { ...REST, drawProgress: p01 };
    default:
      return REST;
  }
}

export function resolveItem(item: Item, t: number): Resolved {
  if (t < item.start || t >= item.end) return HIDDEN;
  return { ...presence(item, t), age: t - item.start };
}

/** Seconds since the item finished appearing (negative while it is still coming in). */
export const settledTime = (item: Item, r: Resolved): number => r.age - phaseDurations(item).inDur;

/** How long the item stays fully on screen, between its in and out animations. */
export function settledLength(item: Item): number {
  const { inDur, outDur } = phaseDurations(item);
  return Math.max(0, item.end - item.start - inDur - outDur);
}

/** The in/out animation at time `t` within the item's visible range. */
function presence(item: Item, t: number): Resolved {
  const { inDur, outDur } = phaseDurations(item);
  if (inDur > 0 && t < item.start + inDur) {
    const progress = ease(item.animIn.easing, (t - item.start) / inDur);
    return applyPresence(item.animIn.type, progress, 'in');
  }
  if (outDur > 0 && t >= item.end - outDur) {
    const progress = ease(item.animOut.easing, (t - (item.end - outDur)) / outDur);
    return applyPresence(item.animOut.type, 1 - progress, 'out');
  }
  return REST;
}
