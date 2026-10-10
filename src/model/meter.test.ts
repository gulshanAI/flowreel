import { describe, expect, it } from 'vitest';
import { LEVEL_HELP, levelAt, levelText, parseLevel, sameLevel, toSmooth, toSteps, warnColor } from './meter';

describe('levelAt', () => {
  it('fills smoothly over the settled length', () => {
    const level = { from: 0, to: 90 };
    expect(levelAt(level, 0, 4)).toBe(0);
    expect(levelAt(level, 2, 4)).toBeCloseTo(45);
    expect(levelAt(level, 4, 4)).toBe(90);
    expect(levelAt(level, 9, 4)).toBe(90);
  });

  it('fills over its own time when given one', () => {
    expect(levelAt({ from: 20, to: 60, over: 2 }, 1, 10)).toBeCloseTo(40);
    expect(levelAt({ from: 20, to: 60, over: 2 }, 3, 10)).toBe(60);
  });

  it('holds the start value while appearing', () => {
    expect(levelAt({ from: 30, to: 90 }, -0.4, 4)).toBe(30);
    expect(levelAt({ steps: [[0, 10], [2, 50]] }, -1, 4)).toBe(10);
  });

  it('fills at once when there is no time to fill', () => {
    expect(levelAt({ from: 0, to: 80 }, 0, 0)).toBe(80);
    expect(levelAt({ from: 0, to: 80 }, 0, -1)).toBe(80);
  });

  it('eases between steps from an implicit empty start and holds the last', () => {
    const level = { steps: [[2, 40], [4, 100]] as [number, number][] };
    expect(levelAt(level, 0, 9)).toBe(0);
    expect(levelAt(level, 1, 9)).toBeCloseTo(20);
    expect(levelAt(level, 2, 9)).toBe(40);
    expect(levelAt(level, 3, 9)).toBeCloseTo(70);
    expect(levelAt(level, 8, 9)).toBe(100);
  });
});

describe('warnColor', () => {
  it('goes green, amber at 70, red at 90', () => {
    expect(warnColor(0)).toBe('#22c55e');
    expect(warnColor(69.9)).toBe('#22c55e');
    expect(warnColor(70)).toBe('#f5a524');
    expect(warnColor(89.9)).toBe('#f5a524');
    expect(warnColor(90)).toBe('#ef4444');
  });
});

describe('parseLevel and levelText', () => {
  it.each([
    [72, { from: 72, to: 72 }],
    ['72%', { from: 72, to: 72 }],
    ['0% -> 90%', { from: 0, to: 90 }],
    ['0 -> 90', { from: 0, to: 90 }],
    ['10% -> 95% 4s', { from: 10, to: 95, over: 4 }],
    [['1s 20%', '3s 55%'], { steps: [[1, 20], [3, 55]] }],
    [[[1, 20], [3, 55]], { steps: [[1, 20], [3, 55]] }],
    ['1s 20%, 3.5s 55%', { steps: [[1, 20], [3.5, 55]] }],
  ])('reads %j', (value, level) => {
    expect(parseLevel(value)).toEqual(level);
  });

  it.each([
    [{ from: 72, to: 72 }, '72%'],
    [{ from: 0, to: 90 }, '0% -> 90%'],
    [{ from: 10, to: 95, over: 4 }, '10% -> 95% 4s'],
    [{ steps: [[1, 20], [3, 55]] as [number, number][] }, ['1s 20%', '3s 55%']],
  ])('writes %j back as %j', (level, text) => {
    expect(levelText(level)).toEqual(text);
    expect(parseLevel(text)).toEqual(level);
  });

  it('explains what it expects', () => {
    expect(parseLevel('lots')).toEqual({ error: `${LEVEL_HELP}, got "lots"` });
    expect(parseLevel('0% -> 120%')).toEqual({ error: 'levels must be between 0% and 100%' });
    expect(parseLevel('0% -> 90% 0s')).toEqual({ error: 'the fill time must be more than 0s' });
    expect(parseLevel(['3s 20%', '1s 50%'])).toEqual({ error: 'step times must increase' });
    expect(parseLevel([])).toEqual({ error: 'use 1 to 20 steps' });
    expect(parseLevel(['1s 20%', 'soon'])).toEqual({ error: `${LEVEL_HELP}, got "soon"` });
  });
});

describe('sameLevel, toSteps and toSmooth', () => {
  it('compares levels with a little slack', () => {
    expect(sameLevel({ from: 0, to: 90 }, { from: 0, to: 90.001 })).toBe(true);
    expect(sameLevel({ from: 0, to: 90 }, { from: 0, to: 90, over: 2 })).toBe(false);
    expect(sameLevel({ steps: [[1, 20]] }, { steps: [[1, 20]] })).toBe(true);
    expect(sameLevel({ steps: [[1, 20]] }, { from: 0, to: 20 })).toBe(false);
  });

  it('switches between smooth and steps keeping the values', () => {
    expect(toSteps({ from: 10, to: 90, over: 4 })).toEqual({ steps: [[0, 10], [4, 90]] });
    expect(toSteps({ from: 10, to: 90 })).toEqual({ steps: [[0, 10], [3, 90]] });
    expect(toSmooth({ steps: [[1, 20], [5, 95]] })).toEqual({ from: 0, to: 95, over: 5 });
    expect(toSmooth({ steps: [[0, 30], [2, 60]] })).toEqual({ from: 30, to: 60, over: 2 });
    expect(toSteps({ steps: [[1, 20]] })).toEqual({ steps: [[1, 20]] });
    expect(toSmooth({ from: 1, to: 2 })).toEqual({ from: 1, to: 2 });
  });
});
