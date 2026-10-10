import { describe, expect, it } from 'vitest';
import { closest, didYouMean } from './suggest';

describe('closest', () => {
  it('finds a near spelling', () => {
    expect(closest('colour', ['color', 'fill'])).toBe('color');
  });

  it('ignores case', () => {
    expect(closest('rightof', ['rightOf', 'leftOf'])).toBe('rightOf');
  });

  it('gives up when nothing is close', () => {
    expect(closest('xyz', ['color', 'fill'])).toBeUndefined();
  });
});

describe('didYouMean', () => {
  it('formats a hint, or nothing', () => {
    expect(didYouMean('databse', ['database'])).toBe(' (did you mean "database"?)');
    expect(didYouMean('zzzzzz', ['database'])).toBe('');
  });
});
