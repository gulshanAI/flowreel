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
  it('keeps the playhead moving smoothly while the audio clock is frozen, then re-anchors once when it moves', async () => {
    const { engine, clock, starts } = setup(noisy);
    await engine.play(() => project, () => 0);
    await flush();
    const heads: number[] = [];
    for (let wall = 16; wall <= 600; wall += 16) {
      clock.wall = wall;
      heads.push(engine.now()!);
    }
    await flush();
    expect(starts).toHaveLength(1);
    // After the Play floor (50 ms), every frame advances by about one frame.
    const steady = heads.slice(5);
    for (let i = 1; i < steady.length; i++) {
      const step = steady[i] - steady[i - 1];
      expect(step).toBeGreaterThan(0.01);
      expect(step).toBeLessThan(0.02);
    }
    // The clock comes back: one re-anchor, and the playhead doesn't jump.
    for (let wall = 616; wall <= 800; wall += 16) {
      clock.wall = wall;
      clock.audio = 0.008 + (wall - 600) / 1000;
      heads.push(engine.now()!);
    }
    await flush();
    expect(starts).toHaveLength(2);
    const after = heads.slice(heads.length - 12);
    for (let i = 1; i < after.length; i++) expect(Math.abs(after[i] - after[i - 1] - 0.016)).toBeLessThan(0.02);
  });

  it('never re-anchors on a healthy clock with jitter and a brief lag', async () => {
    const { engine, clock, starts } = setup(noisy);
    await engine.play(() => project, () => 0);
    await flush();
    for (let wall = 16; wall <= 1000; wall += 16) {
      clock.wall = wall;
      const lagging = wall > 400 && wall < 500;
      if (!lagging) clock.audio = 0.008 + wall / 1000 - 0.05 + (wall % 3) * 0.002;
      engine.now();
    }
    await flush();
    expect(starts).toHaveLength(1);
  });

  it('after a stall and recovery, an ordinary lag does not re-anchor', async () => {
    const { engine, clock, starts } = setup(noisy);
    await engine.play(() => project, () => 0);
    await flush();
    for (let wall = 16; wall <= 400; wall += 16) {
      clock.wall = wall;
      engine.now();
    }
    let audio = 0;
    for (let wall = 416; wall <= 1200; wall += 16) {
      clock.wall = wall;
      const lagging = wall > 800 && wall < 830;
      if (!lagging) clock.audio = audio = 0.008 + (wall - 400) / 1000;
      engine.now();
    }
    await flush();
    expect(audio).toBeGreaterThan(0.5);
    expect(starts).toHaveLength(2);
  });

  it('does not step the playhead back when play starts', async () => {
    const { engine, clock } = setup(noisy);
    await engine.play(() => project, () => 2);
    await flush();
    const heads: number[] = [];
    for (let wall = 16; wall <= 160; wall += 16) {
      clock.wall = wall;
      clock.audio = 0.008 + wall / 1000;
      heads.push(engine.now()!);
    }
    for (const head of heads) expect(head).toBeGreaterThanOrEqual(2);
  });

  it('stays off the audio clock when nothing sounds', async () => {
    const { engine, made } = setup(silent);
    await engine.play(() => project, () => 0);
    expect(made()).toBe(0);
    expect(engine.now()).toBeNull();
  });

  it('plays the project as it is after the audio resumes', async () => {
    const before = { name: 'before' } as unknown as Project;
    const after = { name: 'after' } as unknown as Project;
    let current = before;
    const starts: number[][] = [];
    const ctx = {
      state: 'suspended',
      currentTime: 0,
      resume: async function (this: { state: string }) {
        this.state = 'running';
        current = after;
      },
      createBufferSource: () => ({ connect: () => undefined, disconnect: () => undefined, stop: () => undefined, start: (...a: number[]) => starts.push(a) }),
      createGain: () => ({ gain: { setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined }, connect: () => undefined }),
    };
    const engine = new AudioEngine({
      wall: () => 0,
      makeContext: () => ctx as unknown as AudioContext,
      master: () => ({}) as AudioNode,
      plan: (p) => ({ events: [{ ...event, offset: p === after ? 0.7 : 0.1 }] }) as unknown as SoundPlan,
      load: async () => ({}) as AudioBuffer,
    });
    await engine.play(() => current, () => 0);
    await flush();
    expect(starts).toHaveLength(1);
    expect(starts[0][1]).toBe(0.7);
  });
});
