import { describe, expect, it } from 'vitest';
import { applyGlow, envelope, FOCUS_DIM, focusAt, glowAt, glowSpans, newGlow, NO_FOCUS, normalizeGlow, type GlowTiming } from './glow';
import { HIDDEN, REST } from './resolveItem';
import { createItem } from '../model/createItem';
import type { Glow, Item } from '../model/types';

const box = (id: string, glow?: Partial<Glow>, over: Partial<Item> = {}): Item => ({
  ...createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 20, existing: [] }),
  id,
  start: 1,
  end: 10,
  ...(glow && { glow: { ...newGlow([{ from: 2, to: 4 }]), ...glow } }),
  ...over,
});
const spans: Record<string, { start: number; end: number }> = { step: { start: 5, end: 7 } };
const spanOf = (id: string) => spans[id];
const timing = (over: Partial<GlowTiming> = {}): GlowTiming => ({ spanOf, focus: () => NO_FOCUS, ...over });

describe('glowSpans', () => {
  it('turns windows into times clipped to when the item is on screen', () => {
    const item = box('a', { windows: [{ from: 0, to: 3 }, { from: 8, to: null }, { item: 'step' }, { item: 'gone' }, { from: 12, to: 14 }] });
    expect(glowSpans(item, item.glow!, spanOf)).toEqual([
      { start: 1, end: 3 },
      { start: 8, end: 10 },
      { start: 5, end: 7, item: 'step' },
    ]);
  });
});

describe('envelope', () => {
  it('fades in and out over 0.3 s and holds in between', () => {
    const span = { start: 2, end: 4 };
    expect(envelope(span, 1.9)).toBe(0);
    expect(envelope(span, 2)).toBe(0);
    expect(envelope(span, 2.15)).toBeCloseTo(0.5);
    expect(envelope(span, 3)).toBe(1);
    expect(envelope(span, 3.85)).toBeCloseTo(0.5);
    expect(envelope(span, 4)).toBe(0);
  });

  it('fades over half of a very short window', () => {
    expect(envelope({ start: 2, end: 2.2 }, 2.1)).toBe(1);
    expect(envelope({ start: 2, end: 2.2 }, 2.05)).toBeCloseTo(0.5);
  });
});

describe('glowAt', () => {
  it('is 0 without a glow or outside its windows, and 1 inside', () => {
    expect(glowAt(box('a'), 3, spanOf)).toBe(0);
    expect(glowAt(box('a', {}), 1.5, spanOf)).toBe(0);
    expect(glowAt(box('a', {}), 3, spanOf)).toBe(1);
  });

  it('takes the strongest of overlapping windows', () => {
    expect(glowAt(box('a', { windows: [{ from: 2, to: 4 }, { from: 3, to: 6 }] }), 3.9, spanOf)).toBe(1);
  });

  it('glows while a followed item is on screen', () => {
    expect(glowAt(box('a', { windows: [{ item: 'step' }] }), 6, spanOf)).toBe(1);
    expect(glowAt(box('a', { windows: [{ item: 'step' }] }), 4, spanOf)).toBe(0);
  });

  it('breathes between full and half brightness every 2 s', () => {
    const item = box('a', { windows: [{ from: 2, to: 8 }], breathe: true });
    expect(glowAt(item, 3, spanOf)).toBeCloseTo(0.5);
    expect(glowAt(item, 3.5, spanOf)).toBeCloseTo(0.75);
    expect(glowAt(item, 4, spanOf)).toBeCloseTo(1);
  });
});

describe('focusAt', () => {
  it('is off without spotlight glows', () => {
    expect(focusAt([box('a', {})], 3, spanOf)).toBe(NO_FOCUS);
  });

  it('leaves the focused item and the item its window follows bright, and fades', () => {
    const items = [box('a', { focus: true, windows: [{ item: 'step' }] }), box('b'), box('c', { focus: true, windows: [{ from: 8, to: 9 }] })];
    const focus = focusAt(items, 6, spanOf);
    expect(focus.amount).toBe(1);
    expect([...focus.bright]).toEqual(['a', 'step', '#step']);
    expect(focusAt(items, 5.15, spanOf).amount).toBeCloseTo(0.5);
    expect(focusAt(items, 7.5, spanOf)).toBe(NO_FOCUS);
  });
});

describe('applyGlow', () => {
  it('sets the glow amount, and leaves items without glow or spotlight as they are', () => {
    expect(applyGlow(box('a', {}), REST, 3, timing()).glow).toBe(1);
    expect(applyGlow(box('a'), REST, 3, timing())).toBe(REST);
    expect(applyGlow(box('a', {}), HIDDEN, 3, timing())).toBe(HIDDEN);
  });

  it('dims items the spotlight leaves out, following its fade', () => {
    const focus = () => ({ amount: 0.5, bright: new Set(['a']) });
    expect(applyGlow(box('a'), REST, 3, timing({ focus })).opacity).toBe(1);
    expect(applyGlow(box('b'), { ...REST, opacity: 0.8 }, 3, timing({ focus })).opacity).toBeCloseTo(0.8 * (1 - FOCUS_DIM * 0.5));
  });
});

describe('normalizeGlow', () => {
  it('rounds to hundredths, keeps windows forward in time and strength in range', () => {
    const glow = normalizeGlow({ ...newGlow([{ from: -1, to: 2.345 }, { from: 3, to: 2 }, { from: 1.111, to: null }, { item: 'x' }]), strength: 9 });
    expect(glow.windows).toEqual([{ from: 0, to: 2.35 }, { from: 3, to: 3.1 }, { from: 1.11, to: null }, { item: 'x' }]);
    expect(glow.strength).toBe(5);
  });
});
