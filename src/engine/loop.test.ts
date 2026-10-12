import { describe, expect, it } from 'vitest';
import { activeCycles, applyLoop, cycleStarts, LOOP_DEFAULTS, newLoop, type LoopTiming } from './loop';
import { REST, resolveItem } from './resolveItem';
import { createItem } from '../model/createItem';
import type { Item, Loop } from '../model/types';

const none = { type: 'none' as const, duration: 0, easing: 'easeOut' as const };
const box = (loop: Partial<Loop> & Pick<Loop, 'type'>, over: Partial<Item> = {}): Item => ({
  ...createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 20, existing: [] }),
  start: 1,
  end: 20,
  animIn: { type: 'fade', duration: 0.5, easing: 'easeOut' },
  animOut: none,
  loop: { ...newLoop(loop.type), ...loop },
  ...over,
});
const timing = (over: Partial<LoopTiming> = {}): LoopTiming => ({ startOf: () => undefined, arrivals: () => [], ...over });
const at = (item: Item, t: number, tm = timing()) => applyLoop(item, resolveItem(item, t), t, tm);

describe('activeCycles', () => {
  it('starts once the item has appeared and repeats on its rhythm', () => {
    const item = box({ type: 'pulse', duration: 0.5, every: 1 });
    expect(activeCycles(item, item.loop!, 1.4, timing())).toEqual([]);
    expect(activeCycles(item, item.loop!, 1.75, timing())).toEqual([0.5]);
    expect(activeCycles(item, item.loop!, 2.25, timing())).toEqual([]);
    expect(activeCycles(item, item.loop!, 2.75, timing())).toEqual([0.5]);
  });

  it('stops after `repeat` cycles', () => {
    const item = box({ type: 'pulse', duration: 0.5, every: 1, repeat: 2 });
    expect(activeCycles(item, item.loop!, 2.75, timing())).toEqual([0.5]);
    expect(activeCycles(item, item.loop!, 3.75, timing())).toEqual([]);
  });

  it('waits for a delay, or starts with another item', () => {
    const delayed = box({ type: 'pulse', duration: 0.5, every: 1, start: { delay: 2 } });
    expect(activeCycles(delayed, delayed.loop!, 2.75, timing())).toEqual([]);
    expect(activeCycles(delayed, delayed.loop!, 3.75, timing())).toEqual([0.5]);
    const linked = box({ type: 'pulse', duration: 0.5, every: 1, start: { item: 'alarm', delay: 0 } });
    expect(activeCycles(linked, linked.loop!, 5.25, timing({ startOf: (id) => (id === 'alarm' ? 5 : undefined) }))).toEqual([0.5]);
    expect(activeCycles(linked, linked.loop!, 4.9, timing({ startOf: (id) => (id === 'alarm' ? 5 : undefined) }))).toEqual([]);
  });

  it('falls back to its own appearance when the start item is gone', () => {
    const linked = box({ type: 'pulse', duration: 0.5, every: 1, start: { item: 'gone', delay: 0 } });
    expect(activeCycles(linked, linked.loop!, 1.75, timing())).toEqual([0.5]);
  });

  it('runs one cycle per arriving dot, from its start, up to `repeat`', () => {
    const item = box({ type: 'pulse', duration: 0.5, on: 'arrivals', repeat: 2, start: { delay: 1 } });
    const tm = timing({ arrivals: () => [1.25, 3, 3.125, 4, 6] });
    expect(activeCycles(item, item.loop!, 1.3, tm)).toEqual([]);
    expect(activeCycles(item, item.loop!, 3.25, tm)).toEqual([0.5, 0.25]);
    expect(activeCycles(item, item.loop!, 4.1, tm)).toEqual([]);
  });

  it('gives each type its default length and spacing', () => {
    expect(LOOP_DEFAULTS.float).toEqual({ duration: 2.4, every: 2.4 });
    expect(newLoop('ping')).toEqual({ type: 'ping', duration: 1, every: 1.5, repeat: null, start: { delay: 0 }, on: 'rhythm', strength: 1, color: '#f5a524' });
  });
});

describe('applyLoop', () => {
  it('pulses the scale at the middle of a cycle', () => {
    expect(at(box({ type: 'pulse', duration: 0.5, every: 1 }), 1.75).scale).toBeCloseTo(1.1);
    expect(at(box({ type: 'pulse', duration: 0.5, every: 1, strength: 2 }), 1.75).scale).toBeCloseTo(1.2);
    expect(at(box({ type: 'pulse', duration: 0.5, every: 1 }), 2.25)).toEqual({ ...REST, age: 1.25 });
  });

  it('stays swollen under heavy arrivals', () => {
    const item = box({ type: 'pulse', duration: 0.5, on: 'arrivals' });
    const busy = timing({ arrivals: () => Array.from({ length: 40 }, (_, i) => 2 + i * 0.05) });
    for (const t of [2.5, 2.8, 3.1]) expect(at(item, t, busy).scale).toBeGreaterThan(1.09);
  });

  it('blinks, bounces, shakes, floats and spins', () => {
    expect(at(box({ type: 'blink', duration: 1, every: 2 }), 2).opacity).toBeCloseTo(0.15);
    expect(at(box({ type: 'bounce', duration: 1, every: 2 }), 2).dy).toBeCloseTo(-30);
    expect(at(box({ type: 'shake', duration: 1, every: 2 }), 1.5 + 1 / 16).dx).toBeCloseTo(12 * (15 / 16));
    expect(at(box({ type: 'float', duration: 2, every: 2 }), 2).dy).toBeCloseTo(-10);
    expect(at(box({ type: 'spin', duration: 2, every: 2 }), 2.5).rotation).toBeCloseTo(180);
  });

  it('collects ping rings, limited to the newest six', () => {
    expect(at(box({ type: 'ping', duration: 1, every: 2 }), 2).rings).toEqual([0.5]);
    const item = box({ type: 'ping', duration: 1, on: 'arrivals' });
    const rings = at(item, 3, timing({ arrivals: () => Array.from({ length: 10 }, (_, i) => 2.1 + i * 0.08) })).rings;
    expect(rings).toHaveLength(6);
    expect(rings[rings.length - 1]).toBeCloseTo(0.18);
  });

  it('leaves hidden items, lines and items without a loop alone', () => {
    const item = box({ type: 'pulse' });
    expect(applyLoop(item, resolveItem(item, 0.5), 0.5, timing()).visible).toBe(false);
    const arrow = { ...item, link: { from: { point: [0, 0] as [number, number] }, to: { point: [9, 9] as [number, number] }, route: 'straight' as const, dash: false, heads: 'end' as const } };
    expect(at(arrow, 1.75)).toEqual(resolveItem(arrow, 1.75));
    const plain = { ...item, loop: undefined };
    expect(at(plain, 1.75)).toEqual(resolveItem(plain, 1.75));
  });
});

describe('cycleStarts', () => {
  const timing = (arrivals: number[] = [], starts: Record<string, number> = {}): LoopTiming => ({
    startOf: (id) => starts[id],
    arrivals: () => arrivals,
  });
  const looping = (loop: Loop, patch: Partial<Item> = {}): Item => ({
    ...createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }),
    start: 1,
    end: 5,
    animIn: { type: 'fade', duration: 0.5, easing: 'easeOut' },
    loop,
    ...patch,
  });

  it('starts a rhythm loop once the item is in, every `every` seconds, until the end', () => {
    const loop = newLoop('pulse');
    expect(cycleStarts(looping(loop), loop, timing(), 5)).toEqual([1.5, 2.7, 3.9]);
  });

  it('stops after `repeat` cycles', () => {
    const loop = { ...newLoop('pulse'), repeat: 2 };
    expect(cycleStarts(looping(loop), loop, timing(), 5)).toEqual([1.5, 2.7]);
  });

  it('starts with another item, after its delay', () => {
    const loop = { ...newLoop('pulse'), start: { item: 'alarm', delay: 0.5 } };
    expect(cycleStarts(looping(loop), loop, timing([], { alarm: 3 }), 5)).toEqual([3.5, 4.7]);
  });

  it('on arrivals, starts at each arrival after it begins and before `until`', () => {
    const loop = { ...newLoop('pulse'), on: 'arrivals' as const };
    expect(cycleStarts(looping(loop), loop, timing([0.5, 2, 3, 9]), 5)).toEqual([2, 3]);
  });

  it('agrees with activeCycles: every running cycle started at one of these times', () => {
    const loop = { ...newLoop('pulse'), every: 0.9 };
    const item = looping(loop);
    const starts = cycleStarts(item, loop, timing(), 5);
    for (let t = 0; t < 5; t += 0.05) {
      for (const p of activeCycles(item, loop, t, timing())) {
        expect(starts.some((s) => Math.abs(t - p * loop.duration - s) < 1e-9)).toBe(true);
      }
    }
  });
});
