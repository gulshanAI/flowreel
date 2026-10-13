import type { Step } from '../model/types';
import { DEFAULT_MOVE_EASING, DEFAULT_STEP_HOLD, DEFAULT_STEP_TRANSITION } from '../model/defaults';

/** A new, empty step. */
export const newStep = (id: string): Step => ({
  id,
  say: '',
  hold: DEFAULT_STEP_HOLD,
  transition: DEFAULT_STEP_TRANSITION,
  easing: DEFAULT_MOVE_EASING,
  add: [],
  remove: [],
  move: {},
});

/** When a step starts, when its changes have finished, and when the next one starts (the last: when the video ends). */
export interface StepSpan {
  id: string;
  start: number;
  settled: number;
  end: number;
}

export function stepSpans(steps: readonly Step[], duration: number): StepSpan[] {
  const out: StepSpan[] = [];
  let next = 0;
  for (const step of steps) {
    const start = step.time ?? next;
    next = start + step.hold;
    if (out.length) out[out.length - 1].end = start;
    out.push({ id: step.id, start, settled: start + step.transition, end: start });
  }
  const last = out[out.length - 1];
  if (last) last.end = Math.max(duration, last.start);
  return out;
}

/** The step (index) that adds an item, and the later one that removes it. */
export interface Membership {
  add: number;
  remove?: number;
}

/** Every item steps control: the first step that adds it, and the first later step that removes it. */
export function stepMembership(steps: readonly Step[]): Map<string, Membership> {
  const out = new Map<string, Membership>();
  steps.forEach((step, k) => {
    for (const id of step.add) if (!out.has(id)) out.set(id, { add: k });
    for (const id of step.remove) {
      const m = out.get(id);
      if (m && m.remove === undefined && k > m.add) m.remove = k;
    }
  });
  return out;
}

/** The step that has most recently started at `t`; undefined before the first. */
export function stepIndexAt(spans: readonly StepSpan[], t: number): number | undefined {
  let found: number | undefined;
  spans.forEach((span, k) => {
    if (span.start <= t) found = k;
  });
  return found;
}

/** Whether an item is on screen at step `k`: added at or before it, and not removed at or before it. */
export const onScreenAt = (m: Membership | undefined, k: number): boolean =>
  !!m && m.add <= k && (m.remove === undefined || k < m.remove);

/** Caption items are `#` + their step's id: no real id can contain `#`. */
export const CAPTION_PREFIX = '#';
export const isCaption = (id: string): boolean => id.startsWith(CAPTION_PREFIX);
