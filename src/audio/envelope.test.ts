import { describe, expect, it } from 'vitest';
import { envelopeAt, multiplyEnvelopes, type Envelope } from './envelope';

const ramp: Envelope = [[1, 0], [2, 1], [4, 1], [5, 0]];

describe('envelopes', () => {
  it('hold before the first point and after the last, and are linear between points', () => {
    expect(envelopeAt(ramp, 0)).toBe(0);
    expect(envelopeAt(ramp, 1.5)).toBeCloseTo(0.5);
    expect(envelopeAt(ramp, 3)).toBe(1);
    expect(envelopeAt(ramp, 4.75)).toBeCloseTo(0.25);
    expect(envelopeAt(ramp, 9)).toBe(0);
  });

  it('an empty envelope is full volume', () => {
    expect(envelopeAt([], 3)).toBe(1);
  });

  it('multiplies two envelopes at both sets of points', () => {
    const duck: Envelope = [[2.5, 1], [3, 0.3], [3.5, 0.3], [4, 1]];
    const product = multiplyEnvelopes(ramp, duck);
    expect(product.map(([t]) => t)).toEqual([1, 2, 2.5, 3, 3.5, 4, 5]);
    expect(envelopeAt(product, 3.2)).toBeCloseTo(0.3);
    expect(envelopeAt(product, 1.5)).toBeCloseTo(0.5);
  });
});
