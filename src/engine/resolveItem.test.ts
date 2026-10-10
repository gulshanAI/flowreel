import { describe, expect, it } from 'vitest';
import { phaseDurations, resolveItem, REST, settledLength, settledTime } from './resolveItem';
import { createItem } from '../model/createItem';
import { POP_FROM, SLIDE_OFFSET } from '../model/defaults';
import type { Anim, AnimType, Item } from '../model/types';

const anim = (type: AnimType, duration = 1): Anim => ({ type, duration, easing: 'linear' });

const item = (over: Partial<Item> = {}): Item => ({
  ...createItem('rect', { center: { x: 100, y: 100 }, time: 0, projectDuration: 10, existing: [] }),
  start: 1,
  end: 5,
  animIn: anim('fade'),
  animOut: anim('fade'),
  ...over,
});

describe('visibility', () => {
  it('is hidden before start, at end and after end', () => {
    for (const t of [0, 0.99, 5, 6]) expect(resolveItem(item(), t).visible).toBe(false);
  });

  it('is visible from its start time', () => {
    expect(resolveItem(item(), 1).visible).toBe(true);
  });

  it('is at rest between the in and out phases', () => {
    expect(resolveItem(item(), 3)).toEqual({ ...REST, age: 2 });
  });
});

describe('in animations', () => {
  it('fade goes from 0 to 1 opacity', () => {
    expect(resolveItem(item(), 1).opacity).toBe(0);
    expect(resolveItem(item(), 1.5).opacity).toBeCloseTo(0.5);
  });

  it('slideUp enters from below', () => {
    const r = resolveItem(item({ animIn: anim('slideUp') }), 1);
    expect(r.dy).toBeCloseTo(SLIDE_OFFSET);
    expect(r.dx).toBeCloseTo(0);
    expect(r.opacity).toBe(0);
  });

  it('slideDown enters from above', () => {
    expect(resolveItem(item({ animIn: anim('slideDown') }), 1).dy).toBeCloseTo(-SLIDE_OFFSET);
  });

  it('slideLeft enters from the right', () => {
    expect(resolveItem(item({ animIn: anim('slideLeft') }), 1).dx).toBeCloseTo(SLIDE_OFFSET);
  });

  it('slideRight enters from the left', () => {
    expect(resolveItem(item({ animIn: anim('slideRight') }), 1).dx).toBeCloseTo(-SLIDE_OFFSET);
  });

  it('pop scales up from POP_FROM', () => {
    expect(resolveItem(item({ animIn: anim('pop') }), 1).scale).toBeCloseTo(POP_FROM);
    expect(resolveItem(item({ animIn: anim('pop') }), 1.5).scale).toBeCloseTo((POP_FROM + 1) / 2);
  });

  it('typewriter reveals text at full opacity', () => {
    const r = resolveItem(item({ animIn: anim('typewriter') }), 1.5);
    expect(r.textProgress).toBeCloseTo(0.5);
    expect(r.opacity).toBe(1);
  });

  it('draw reveals the line length', () => {
    expect(resolveItem(item({ animIn: anim('draw') }), 1.25).drawProgress).toBeCloseTo(0.25);
  });

  it('none shows the item at rest immediately', () => {
    expect(resolveItem(item({ animIn: anim('none') }), 1)).toEqual({ ...REST, age: 0 });
  });
});

describe('out animations', () => {
  it('fade goes from 1 to 0 opacity', () => {
    expect(resolveItem(item(), 4).opacity).toBeCloseTo(1);
    expect(resolveItem(item(), 4.5).opacity).toBeCloseTo(0.5);
  });

  it('slideUp leaves upwards', () => {
    expect(resolveItem(item({ animOut: anim('slideUp') }), 4.999).dy).toBeCloseTo(-SLIDE_OFFSET, 0);
  });

  it('slideLeft leaves to the left', () => {
    expect(resolveItem(item({ animOut: anim('slideLeft') }), 4.5).dx).toBeCloseTo(-SLIDE_OFFSET / 2);
  });

  it('pop shrinks', () => {
    expect(resolveItem(item({ animOut: anim('pop') }), 4.5).scale).toBeCloseTo((POP_FROM + 1) / 2);
  });
});

describe('easing and clamping', () => {
  it('never pushes opacity above 1 with back easing', () => {
    const bouncy = item({ animIn: { type: 'fade', duration: 1, easing: 'back' } });
    for (let t = 1; t < 2; t += 0.05) expect(resolveItem(bouncy, t).opacity).toBeLessThanOrEqual(1);
  });

  it('scales in/out durations down when they exceed the item length', () => {
    expect(phaseDurations(item({ start: 0, end: 1 }))).toEqual({ inDur: 0.5, outDur: 0.5 });
  });

  it('ignores the duration of a "none" animation', () => {
    expect(phaseDurations(item({ animIn: anim('none', 3) }))).toEqual({ inDur: 0, outDur: 1 });
  });
});

describe('age and the settled clock', () => {
  it('reports how long the item has been on', () => {
    expect(resolveItem(item(), 2.5).age).toBe(1.5);
    expect(resolveItem(item(), 0.5).age).toBe(0);
  });

  it('counts settled time from the end of the in-animation', () => {
    const it1 = item();
    expect(settledTime(it1, resolveItem(it1, 1.5))).toBeCloseTo(-0.5);
    expect(settledTime(it1, resolveItem(it1, 3))).toBeCloseTo(1);
  });

  it('measures the settled length between the in and out animations', () => {
    expect(settledLength(item())).toBeCloseTo(2);
    expect(settledLength(item({ start: 1, end: 2 }))).toBe(0);
  });
});
