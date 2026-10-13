import { describe, expect, it } from 'vitest';
import type { Step } from '../model/types';
import { CAPTION_PREFIX, isCaption, newStep, onScreenAt, stepIndexAt, stepMembership, stepSpans } from './steps';

export const step = (id: string, over: Partial<Step> = {}): Step => ({ ...newStep(id), ...over });

describe('newStep', () => {
  it('starts empty: no caption, 3 s hold, 0.8 s easeInOut transition', () => {
    expect(newStep('step1')).toEqual({ id: 'step1', say: '', hold: 3, transition: 0.8, easing: 'easeInOut', add: [], remove: [], move: {} });
  });
});

describe('stepSpans', () => {
  it('plays steps one after another, each for its hold; the last runs to the end of the video', () => {
    expect(stepSpans([step('a', { hold: 2 }), step('b', { hold: 3, transition: 0.5 }), step('c')], 20)).toEqual([
      { id: 'a', start: 0, settled: 0.8, end: 2 },
      { id: 'b', start: 2, settled: 2.5, end: 5 },
      { id: 'c', start: 5, settled: 5.8, end: 20 },
    ]);
  });

  it('lets a step pin its start; the ones after follow it', () => {
    expect(stepSpans([step('a'), step('b', { time: 10 }), step('c')], 20).map((s) => s.start)).toEqual([0, 10, 13]);
  });

  it('a step that starts after the video ends has no length', () => {
    const [, late] = stepSpans([step('a', { hold: 30 }), step('b')], 20);
    expect(late).toMatchObject({ start: 30, end: 30 });
  });
});

describe('stepMembership', () => {
  it('records the step that adds each item and the later one that removes it', () => {
    const members = stepMembership([step('a', { add: ['x', 'y'] }), step('b', { remove: ['x', 'y'], add: ['z', 'x'] }), step('c', { remove: ['y'] })]);
    expect(Object.fromEntries(members)).toEqual({ x: { add: 0, remove: 1 }, y: { add: 0, remove: 1 }, z: { add: 1 } });
  });

  it('ignores a remove in the same step as the add, or before it', () => {
    expect(Object.fromEntries(stepMembership([step('a', { remove: ['x'] }), step('b', { add: ['x'], remove: ['x'] })]))).toEqual({ x: { add: 1 } });
  });
});

describe('stepIndexAt and onScreenAt', () => {
  const spans = stepSpans([step('a'), step('b'), step('c')], 20);
  it('finds the last step that has started', () => {
    expect([-1, 0, 2.99, 3, 8, 19].map((t) => stepIndexAt(spans, t))).toEqual([undefined, 0, 0, 1, 2, 2]);
  });
  it('knows whether an item is on screen at a step', () => {
    expect([0, 1, 2].map((k) => onScreenAt({ add: 1, remove: 2 }, k))).toEqual([false, true, false]);
    expect(onScreenAt(undefined, 0)).toBe(false);
  });
});

describe('captions ids', () => {
  it('marks caption items with a prefix no real id can contain', () => {
    expect(CAPTION_PREFIX).toBe('#');
    expect(isCaption('#step2')).toBe(true);
    expect(isCaption('step2')).toBe(false);
  });
});
