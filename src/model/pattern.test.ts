import { describe, expect, it } from 'vitest';
import { newPattern, PATTERN_TYPES, withMotion, withType } from './pattern';

describe('pattern model', () => {
  it('gives each type its own spacing, size and opacity, on white with no motion', () => {
    expect(newPattern('dots')).toEqual({
      type: 'dots',
      color: '#ffffff',
      opacity: 0.18,
      spacing: 32,
      size: 2.5,
      major: 0,
      angle: 45,
      fade: 'none',
      motion: 'none',
      direction: 'up',
      speed: 24,
      every: 4,
      strength: 1,
    });
    expect(newPattern('grid')).toMatchObject({ spacing: 64, size: 1.5, opacity: 0.08 });
    expect(newPattern('rings')).toMatchObject({ spacing: 96 });
    expect(PATTERN_TYPES).toEqual(['grid', 'dots', 'lines', 'plus', 'isometric', 'hexagons', 'rings']);
  });

  it('gives a motion its own cycle and direction', () => {
    const grid = newPattern('grid');
    expect(withMotion(grid, 'sweep')).toMatchObject({ motion: 'sweep', every: 4, direction: 'down' });
    expect(withMotion(grid, 'wave')).toMatchObject({ motion: 'wave', every: 3, direction: 'up' });
    expect(withMotion(grid, 'breathe')).toMatchObject({ motion: 'breathe', every: 4 });
    expect(withMotion({ ...grid, speed: 80 }, 'drift')).toMatchObject({ motion: 'drift', direction: 'up', speed: 80 });
  });

  it('resets the look but keeps the colour, fade and motion when the type changes', () => {
    const grid = { ...withMotion(newPattern('grid'), 'drift'), major: 4, angle: 90, opacity: 0.3, color: '#38bdf8', fade: 'center' as const, direction: 'left' as const, speed: 60, strength: 2 };
    expect(withType(grid, 'dots')).toEqual({
      ...newPattern('dots'),
      color: '#38bdf8',
      fade: 'center',
      motion: 'drift',
      direction: 'left',
      speed: 60,
      every: grid.every,
      strength: 2,
    });
  });
});
