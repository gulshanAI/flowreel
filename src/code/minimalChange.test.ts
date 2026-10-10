import { describe, expect, it } from 'vitest';
import { minimalChange } from './minimalChange';

describe('minimalChange', () => {
  it('replaces only the part that differs', () => {
    expect(minimalChange('at: [1, 2]', 'at: [10, 2]')).toEqual({ from: 6, to: 6, insert: '0' });
  });

  it('handles insertions at the end and full replacements', () => {
    expect(minimalChange('abc', 'abcd')).toEqual({ from: 3, to: 3, insert: 'd' });
    expect(minimalChange('abc', 'xyz')).toEqual({ from: 0, to: 3, insert: 'xyz' });
  });

  it('is empty for identical text', () => {
    expect(minimalChange('same', 'same')).toEqual({ from: 4, to: 4, insert: '' });
  });
});
