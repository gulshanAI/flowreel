import { describe, expect, it } from 'vitest';
import { parseNumberInput } from './numberInput';

describe('parseNumberInput', () => {
  it.each(['', '  ', '-', '.', 'abc'])('treats %j as not-a-number-yet', (raw) => {
    expect(parseNumberInput(raw)).toBeNull();
  });

  it('parses decimals', () => {
    expect(parseNumberInput('12.5')).toBe(12.5);
  });

  it('clamps to the given range', () => {
    expect(parseNumberInput('500', 0, 100)).toBe(100);
    expect(parseNumberInput('-3', 0, 100)).toBe(0);
  });
});
