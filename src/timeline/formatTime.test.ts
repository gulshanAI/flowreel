import { describe, expect, it } from 'vitest';
import { formatTime, tickStep } from './formatTime';

describe('formatTime', () => {
  it('formats as mm:ss.cc', () => {
    expect(formatTime(0)).toBe('00:00.00');
    expect(formatTime(3.2)).toBe('00:03.20');
    expect(formatTime(65.5)).toBe('01:05.50');
  });

  it('rounds to the nearest hundredth without showing 60 seconds', () => {
    expect(formatTime(59.999)).toBe('01:00.00');
  });
});

describe('tickStep', () => {
  it('picks the smallest step that leaves room for labels', () => {
    expect(tickStep(200)).toBe(0.5);
    expect(tickStep(60)).toBe(1);
    expect(tickStep(20)).toBe(5);
    expect(tickStep(0.5)).toBe(120);
  });
});
