import { describe, expect, it } from 'vitest';
import { peaksOf } from './peaks';

describe('waveform peaks', () => {
  it('keep the loudest sample of each window, across channels', () => {
    const left = new Float32Array([0.1, -0.5, 0.2, 0.05]);
    const right = new Float32Array([0.0, 0.1, -0.9, 0.0]);
    expect(peaksOf([left, right], 4, 2)).toEqual([0.5, 0.9]);
  });

  it('round to hundredths and never exceed 1', () => {
    expect(peaksOf([new Float32Array([1.4, 0.123])], 2, 2)).toEqual([1, 0.12]);
  });

  it('are empty for silence of no length', () => {
    expect(peaksOf([new Float32Array(0)], 48000)).toEqual([]);
  });
});
