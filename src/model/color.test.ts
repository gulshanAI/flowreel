import { describe, expect, it } from 'vitest';
import { mixColor, parseColor } from './color';

describe('parseColor', () => {
  it('reads hex, short hex, rgba and transparent', () => {
    expect(parseColor('#ff8000')).toEqual([255, 128, 0, 1]);
    expect(parseColor('#f80')).toEqual([255, 136, 0, 1]);
    expect(parseColor('rgba(10, 20, 30, 0.5)')).toEqual([10, 20, 30, 0.5]);
    expect(parseColor('transparent')).toEqual([0, 0, 0, 0]);
    expect(parseColor('red')).toBeUndefined();
  });
});

describe('mixColor', () => {
  it('returns the ends unchanged', () => {
    expect(mixColor('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixColor('#000000', '#ffffff', 1)).toBe('#ffffff');
  });

  it('blends opaque colours channel by channel', () => {
    expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixColor('#ff0000', '#0000ff', 0.25)).toBe('#bf0040');
  });

  it('fades from and to transparent in the other colour, not through black', () => {
    expect(mixColor('transparent', '#ff0000', 0.5)).toBe('rgba(255, 0, 0, 0.5)');
    expect(mixColor('#ff0000', 'transparent', 0.25)).toBe('rgba(255, 0, 0, 0.75)');
  });

  it('switches halfway when a colour cannot be read', () => {
    expect(mixColor('#000000', 'red', 0.4)).toBe('#000000');
    expect(mixColor('#000000', 'red', 0.6)).toBe('red');
  });
});
