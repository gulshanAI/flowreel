import { describe, expect, it } from 'vitest';
import { SYNTH_RATE, SYNTHS, synthesize } from './synth';

const LENGTHS: Record<string, number> = { whoosh: 0.6, swoosh: 0.35, riser: 2, 'riser-long': 4, ding: 1.2, chime: 1.6 };

describe('generated sounds', () => {
  it('has exactly the six generated sounds', () => {
    expect(Object.keys(SYNTHS).sort()).toEqual(Object.keys(LENGTHS).sort());
  });

  it.each(Object.entries(LENGTHS))('%s lasts %s s, is the same every time, is loud enough, never clips and starts and ends silent', (name, seconds) => {
    const a = synthesize(name)!;
    const b = synthesize(name)!;
    expect(a.sampleRate).toBe(SYNTH_RATE);
    expect(a.channels).toHaveLength(1);
    const samples = a.channels[0];
    expect(samples.length).toBe(Math.round(seconds * SYNTH_RATE));
    expect(Array.from(samples.subarray(0, 4000))).toEqual(Array.from(b.channels[0].subarray(0, 4000)));
    let peak = 0;
    let energy = 0;
    for (const s of samples) {
      peak = Math.max(peak, Math.abs(s));
      energy += s * s;
    }
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThanOrEqual(0.9);
    expect(Math.sqrt(energy / samples.length)).toBeGreaterThan(0.01);
    expect(Math.abs(samples[0])).toBeLessThan(0.01);
    expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.01);
  });

  it('knows no other names', () => {
    expect(synthesize('pop')).toBeUndefined();
  });
});
