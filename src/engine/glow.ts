import type { Glow, GlowWindow, Item } from '../model/types';
import { PALETTE } from '../model/defaults';
import { clamp, round2 } from '../model/math';
import type { Resolved } from './resolveItem';
import { CAPTION_PREFIX } from './steps';

/** Seconds a glow takes to fade in and out (half the window when that is shorter). */
export const GLOW_FADE = 0.3;
/** Seconds one breathe cycle takes. */
export const BREATHE_EVERY = 2;
/** How much a spotlight dims everything else: 0.7 leaves 30 % of their opacity. */
export const FOCUS_DIM = 0.7;
export const MAX_GLOW_WINDOWS = 20;
/** The shortest time window the editor keeps. */
export const MIN_GLOW_WINDOW = 0.1;

export const newGlow = (windows: GlowWindow[]): Glow => ({ windows, color: PALETTE.accent, strength: 1, breathe: false, focus: false });

/** Window times and strength in hundredths, like everything scene code writes; time windows start at 0 or later and run forward. */
export function normalizeGlow(glow: Glow): Glow {
  return {
    ...glow,
    strength: round2(clamp(glow.strength, 0.1, 5)),
    windows: glow.windows.map((w) => {
      if ('item' in w) return w;
      const from = round2(Math.max(0, w.from));
      return { from, to: w.to === null ? null : round2(Math.max(w.to, from + MIN_GLOW_WINDOW)) };
    }),
  };
}

/** How far a spotlight is on (0–1), and the items it leaves bright. */
export interface Focus {
  amount: number;
  bright: ReadonlySet<string>;
}
export const NO_FOCUS: Focus = { amount: 0, bright: new Set() };

/** What glows need from the rest of the project. */
export interface GlowTiming {
  /** When an item is on screen, for windows that follow it. */
  spanOf(id: string): { start: number; end: number } | undefined;
  /** The spotlight at time `t`. */
  focus(t: number): Focus;
}

/** A window as times; `item` is the item it follows. */
export interface GlowSpan {
  start: number;
  end: number;
  item?: string;
}

/** The glow's windows as times, clipped to when the item is on screen; windows that follow a missing item are skipped. */
export function glowSpans(item: Item, glow: Glow, spanOf: GlowTiming['spanOf']): GlowSpan[] {
  const out: GlowSpan[] = [];
  for (const w of glow.windows) {
    const span = 'item' in w ? spanOf(w.item) : { start: w.from, end: w.to ?? item.end };
    if (!span) continue;
    const start = Math.max(span.start, item.start);
    const end = Math.min(span.end, item.end);
    if (end > start) out.push('item' in w ? { start, end, item: w.item } : { start, end });
  }
  return out;
}

const smooth = (x: number) => x * x * (3 - 2 * x);

/** 0 outside the span, 1 inside it, with smooth fades at both ends. */
export function envelope(span: GlowSpan, t: number): number {
  if (t < span.start || t >= span.end) return 0;
  const ramp = Math.min(GLOW_FADE, (span.end - span.start) / 2);
  return smooth(Math.min(1, (t - span.start) / ramp, (span.end - t) / ramp));
}

/** How brightly the item glows at `t` (0–1): its strongest window, breathing from that window's start. */
export function glowAt(item: Item, t: number, spanOf: GlowTiming['spanOf']): number {
  const glow = item.glow;
  if (!glow) return 0;
  let level = 0;
  let from = 0;
  for (const span of glowSpans(item, glow, spanOf)) {
    const e = envelope(span, t);
    if (e > level) [level, from] = [e, span.start];
  }
  if (!level || !glow.breathe) return level;
  return level * (0.75 + 0.25 * Math.cos((2 * Math.PI * (t - from)) / BREATHE_EVERY));
}

/** The spotlight at `t`: its strongest focus glow, the items glowing with it, and the items (or steps, with their captions) their windows follow. */
export function focusAt(items: readonly Item[], t: number, spanOf: GlowTiming['spanOf']): Focus {
  let amount = 0;
  const bright = new Set<string>();
  for (const item of items) {
    if (!item.glow?.focus) continue;
    for (const span of glowSpans(item, item.glow, spanOf)) {
      const level = envelope(span, t);
      if (level <= 0) continue;
      amount = Math.max(amount, level);
      bright.add(item.id);
      if (span.item) bright.add(span.item).add(CAPTION_PREFIX + span.item);
    }
  }
  return amount > 0 ? { amount, bright } : NO_FOCUS;
}

/** The item's look at `t` with its glow, dimmed while a spotlight it isn't part of is on. */
export function applyGlow(item: Item, r: Resolved, t: number, timing: GlowTiming): Resolved {
  if (!r.visible) return r;
  const glow = glowAt(item, t, timing.spanOf);
  const focus = timing.focus(t);
  const dim = focus.amount > 0 && !focus.bright.has(item.id) ? 1 - FOCUS_DIM * focus.amount : 1;
  return glow === 0 && dim === 1 ? r : { ...r, glow, opacity: r.opacity * dim };
}
