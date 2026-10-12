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
  return { engine, clock, starts, made: () => made, ctx };
}
type Clock = { wall: number; audio: number };
/** Steps the wall clock every 16 ms from `from` to `to` (ms), the audio clock reading `audio(wall)`; returns the playhead steps. */
async function run(engine: AudioEngine, clock: Clock, from: number, to: number, audio: (wall: number) => number): Promise<number[]> {
  const heads: number[] = [];
  for (let wall = from; wall <= to; wall += 16) {
    clock.wall = wall;
    clock.audio = audio(wall);
    heads.push(engine.now()!);
  }
  return heads;
}
const maxBack = (heads: number[]) => Math.max(0, ...heads.slice(1).map((head, i) => heads[i] - head));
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
    expect(engine.reanchors).toBe(0);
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
    expect(engine.reanchors).toBe(1);
    expect(starts).toHaveLength(2);
    const after = heads.slice(heads.length - 12);
    for (let i = 1; i < after.length; i++) expect(Math.abs(after[i] - after[i - 1] - 0.016)).toBeLessThan(0.02);
  });

  it('never re-anchors on a healthy clock with jitter and a brief lag', async () => {
    const { engine, clock } = setup(noisy);
    await engine.play(() => project, () => 0);
    for (let wall = 16; wall <= 1000; wall += 16) {
      clock.wall = wall;
      const lagging = wall > 400 && wall < 500;
      if (!lagging) clock.audio = 0.008 + wall / 1000 + (wall % 3) * 0.002;
      engine.now();
    }
    expect(engine.reanchors).toBe(0);
  });

  it.each([60, 100, 140])('a %i ms freeze mid-play never steps the playhead back, and re-anchors at most once', async (freeze) => {
    const { engine, clock } = setup(noisy);
    await engine.play(() => project, () => 0);
    await run(engine, clock, 16, 500, (wall) => 0.058 + wall / 1000);
    const frozen = clock.audio;
    const steps = await run(engine, clock, 516, 500 + freeze, () => frozen);
    steps.push(...(await run(engine, clock, 516 + freeze, 1500, (wall) => frozen + (wall - 500 - freeze) / 1000)));
    expect(maxBack(steps)).toBe(0);
    expect(engine.reanchors).toBeLessThanOrEqual(1);
  });

  it('a clock idle for 120 ms at Play never steps the playhead back', async () => {
    const { engine, clock } = setup(noisy);
    await engine.play(() => project, () => 0);
    const steps = await run(engine, clock, 16, 120, () => 0.008);
    steps.push(...(await run(engine, clock, 136, 1000, (wall) => 0.008 + (wall - 120) / 1000)));
    expect(maxBack(steps)).toBe(0);
    expect(engine.reanchors).toBeLessThanOrEqual(1);
  });

  it('a replan during a freeze, then the clock resuming within 150 ms, never steps the playhead back', async () => {
    const { engine, clock, ctx } = setup(noisy);
    await engine.play(() => project, () => 0);
    await run(engine, clock, 16, 500, (wall) => 0.058 + wall / 1000);
    const frozen = clock.audio;
    const steps = await run(engine, clock, 516, 600, () => frozen);
    // What update() does after a changed plan.
    engine['reanchor'](ctx as unknown as AudioContext, engine.now()!, noisy);
    steps.push(...(await run(engine, clock, 616, 700, () => frozen)));
    steps.push(...(await run(engine, clock, 716, 1500, (wall) => frozen + (wall - 700) / 1000)));
    expect(maxBack(steps)).toBe(0);
  });

  it('a gap with the audio away (not running) for 1.5 s never steps the playhead back', async () => {
    const { engine, clock, ctx } = setup(noisy);
    await engine.play(() => project, () => 0);
    await run(engine, clock, 16, 500, (wall) => 0.058 + wall / 1000);
    const before = engine.now()!;
    ctx.state = 'suspended';
    clock.wall = 2000;
    expect(engine.now()).toBeNull();
    // The frame clock carries on: before + 1.5 s.
    ctx.state = 'running';
    clock.wall = 2016;
    clock.audio += 0.016;
    expect(engine.now()!).toBeGreaterThan(before + 1.5 - 0.02);
  });

  it.each([2.67, 10, 40])('a healthy clock ticking in %f ms bursts never re-anchors or steps back', async (burst) => {
    const { engine, clock } = setup(noisy);
    await engine.play(() => project, () => 0);
    const steps: number[] = [];
    let wall = 0;
    for (let i = 0; i < 200; i++) {
      wall += 12 + ((i * 7) % 9);
      clock.wall = wall;
      clock.audio = 0.058 + (Math.floor(wall / burst) * burst) / 1000;
      steps.push(engine.now()!);
    }
    expect(engine.reanchors).toBe(0);
    expect(maxBack(steps)).toBeLessThanOrEqual(0.02);
  });

  it('after a stall and recovery, an ordinary 100 ms lag does not re-anchor again', async () => {
    const { engine, clock } = setup(noisy);
    await engine.play(() => project, () => 0);
    await run(engine, clock, 16, 400, () => 0.008);
    await run(engine, clock, 416, 1200, (wall) => 0.008 + (wall - 400) / 1000);
    expect(engine.reanchors).toBe(1);
    const frozen = clock.audio;
    await run(engine, clock, 1216, 1300, () => frozen);
    await run(engine, clock, 1316, 2000, (wall) => frozen + (wall - 1300) / 1000);
    expect(engine.reanchors).toBe(2);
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
