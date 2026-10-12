import { describe, expect, it } from 'vitest';
import type { Project } from '../model/types';
import type { SoundEvent, SoundPlan } from './plan';
import { AudioEngine } from './engine';

const event: SoundEvent = {
  source: { builtin: 'ding' },
  take: 0,
  at: 0,
  offset: 0,
  duration: 5,
  gain: [[0, 1], [5, 1]],
};
const project = {} as Project;
const silent: SoundPlan = { events: [] } as unknown as SoundPlan;
const noisy: SoundPlan = { events: [event] } as unknown as SoundPlan;

function setup(plan: SoundPlan) {
  const clock = { wall: 0, audio: 0.008 };
  const starts: number[][] = [];
  let made = 0;
  const ctx = {
    state: 'running',
    get currentTime() {
      return clock.audio;
    },
    resume: async () => undefined,
    createBufferSource: () => ({
      buffer: null,
      connect: () => undefined,
      disconnect: () => undefined,
      stop: () => undefined,
      start: (...a: number[]) => starts.push(a),
    }),
    createGain: () => ({
      gain: { setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined },
      connect: () => undefined,
    }),
  };
  const engine = new AudioEngine({
    wall: () => clock.wall,
    makeContext: () => {
      made++;
      return ctx as unknown as AudioContext;
    },
    master: () => ({}) as AudioNode,
    plan: () => plan,
    load: async () => ({}) as AudioBuffer,
  });
  return { engine, clock, starts, made: () => made };
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('audio engine clock', () => {
  it('keeps the playhead moving with wall time when the audio clock is frozen, and re-anchors the sound', async () => {
    const { engine, clock, starts } = setup(noisy);
    await engine.play(() => project, () => 0);
    await flush();
    expect(starts).toHaveLength(1);
    clock.wall = 1000;
    const t = engine.now();
    expect(t).toBeGreaterThan(0.9);
    expect(t).toBeLessThan(1.1);
    await flush();
    expect(starts.length).toBeGreaterThan(1);
    clock.wall = 2000;
    expect(engine.now()).toBeGreaterThan(1.9);
  });

  it('follows a healthy audio clock without re-anchoring', async () => {
    const { engine, clock, starts } = setup(noisy);
    await engine.play(() => project, () => 0);
    await flush();
    clock.wall = 1050;
    clock.audio = 1.058;
    expect(engine.now()).toBeCloseTo(1, 1);
    await flush();
    expect(starts).toHaveLength(1);
  });

  it('stays off the audio clock when nothing sounds', async () => {
    const { engine, made } = setup(silent);
    await engine.play(() => project, () => 0);
    expect(made()).toBe(0);
    expect(engine.now()).toBeNull();
  });

  it('plays the project as it is after the audio resumes', async () => {
    const plans = [silent, noisy];
    let reads = 0;
    const clock = { audio: 0 };
    const starts: number[][] = [];
    const ctx = {
      state: 'suspended',
      get currentTime() {
        return clock.audio;
      },
      resume: async function (this: { state: string }) {
        this.state = 'running';
      },
      createBufferSource: () => ({ connect: () => undefined, disconnect: () => undefined, stop: () => undefined, start: (...a: number[]) => starts.push(a) }),
      createGain: () => ({ gain: { setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined }, connect: () => undefined }),
    };
    const engine = new AudioEngine({
      wall: () => 0,
      makeContext: () => ctx as unknown as AudioContext,
      master: () => ({}) as AudioNode,
      plan: () => plans[Math.min(reads++, 1)],
      load: async () => ({}) as AudioBuffer,
    });
    // First read (silent) would skip; make the first read noisy so the context is created, the second is read after resume.
    plans[0] = noisy;
    plans[1] = noisy;
    await engine.play(() => project, () => 0);
    await flush();
    expect(reads).toBe(2);
    expect(starts).toHaveLength(1);
  });
});
