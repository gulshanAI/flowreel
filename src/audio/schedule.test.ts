import { describe, expect, it } from 'vitest';
import type { SoundEvent } from './plan';
import { scheduleInto, type ScheduleContext } from './schedule';

function fakeContext() {
  const calls: (string | number)[][] = [];
  const context = {
    createBufferSource: () => ({ buffer: null, connect: () => undefined, start: (...args: number[]) => calls.push(['start', ...args]) }),
    createGain: () => ({
      gain: {
        setValueAtTime: (value: number, time: number) => calls.push(['set', value, time]),
        linearRampToValueAtTime: (value: number, time: number) => calls.push(['ramp', value, time]),
      },
      connect: () => undefined,
    }),
  };
  return { context: context as unknown as ScheduleContext, calls };
}

const event = (patch: Partial<SoundEvent>): SoundEvent => ({
  source: { builtin: 'ding' },
  take: 0,
  at: 2,
  offset: 0.5,
  duration: 1,
  gain: [[2, 0], [2.01, 1], [2.99, 1], [3, 0]],
  ...patch,
});
const buffer = {} as AudioBuffer;
const destination = {} as AudioNode;

describe('scheduling', () => {
  it('starts an event ahead of the playhead at its time, mapped onto the context clock', () => {
    const { context, calls } = fakeContext();
    const nodes = scheduleInto(context, destination, [event({})], () => buffer, 1, 10);
    expect(nodes).toHaveLength(1);
    expect(calls).toContainEqual(['start', 11, 0.5, 1]);
    expect(calls).toContainEqual(['set', 0, 11]);
    expect(calls).toContainEqual(['ramp', 0, 12]);
  });

  it('starts an event already under way at once, part way through', () => {
    const { context, calls } = fakeContext();
    scheduleInto(context, destination, [event({})], () => buffer, 2.5, 10);
    expect(calls).toContainEqual(['start', 10, 1, 0.5]);
    expect(calls).toContainEqual(['set', 1, 10]);
  });

  it('skips events that are over, and events whose sound has not loaded', () => {
    const { context, calls } = fakeContext();
    expect(scheduleInto(context, destination, [event({ at: 0 })], () => buffer, 1.5, 10)).toEqual([]);
    expect(scheduleInto(context, destination, [event({})], () => undefined, 0, 10)).toEqual([]);
    expect(calls).toEqual([]);
  });
});
