import { describe, expect, it } from 'vitest';
import { ease } from './easing';
import type { Easing } from '../model/types';

const NAMES: Easing[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'back'];

describe('ease', () => {
  it.each(NAMES)('%s starts at 0 and ends at 1', (name) => {
    expect(ease(name, 0)).toBeCloseTo(0);
    expect(ease(name, 1)).toBeCloseTo(1);
  });

  it('clamps input outside 0..1', () => {
    expect(ease('linear', -1)).toBe(0);
    expect(ease('linear', 2)).toBe(1);
  });

  it('easeOut runs ahead of linear and easeIn behind it', () => {
    expect(ease('easeOut', 0.5)).toBeGreaterThan(0.5);
    expect(ease('easeIn', 0.5)).toBeLessThan(0.5);
  });

  it('easeInOut passes through the midpoint', () => {
    expect(ease('easeInOut', 0.5)).toBeCloseTo(0.5);
  });

  it('back overshoots past 1 before settling', () => {
    const peak = Math.max(...Array.from({ length: 101 }, (_, i) => ease('back', i / 100)));
    expect(peak).toBeGreaterThan(1);
  });
});

describe('spring', () => {
  it('starts at 0 and lands exactly on 1', () => {
    expect(ease('spring', 0)).toBe(0);
    expect(ease('spring', 1)).toBe(1);
  });

  it('overshoots by about a fifth early on, then settles', () => {
    const values = Array.from({ length: 101 }, (_, i) => ease('spring', i / 100));
    const peak = Math.max(...values);
    expect(peak).toBeGreaterThan(1.15);
    expect(peak).toBeLessThan(1.25);
    expect(values.indexOf(peak)).toBeLessThan(35);
    expect(Math.abs(ease('spring', 0.9) - 1)).toBeLessThan(0.02);
  });
});
