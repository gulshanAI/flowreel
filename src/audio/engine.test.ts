import { afterEach, describe, expect, it, vi } from 'vitest';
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

/** [wall time (ms), playhead (s)] per frame. */
type Frames = [number, number][];

function setup(planFor: (project: Project) => SoundPlan = () => noisy) {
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
    plan: planFor,
    load: async () => ({}) as AudioBuffer,
  });
  // The playhead as usePlayback shows it: the engine's, or the frame clock's while the engine has none.
  const frames: Frames = [];
  const frame = (wall: number, audio?: number) => {
    clock.wall = wall;
    if (audio !== undefined) clock.audio = audio;
    const previous = frames[frames.length - 1];
    frames.push([wall, engine.now() ?? (previous ? previous[1] + (wall - previous[0]) / 1000 : 0)]);
  };
  /** A frame every 16 ms from `from` to `to` (ms), the audio clock reading `audio(wall)`. */
  const run = (from: number, to: number, audio: (wall: number) => number) => {
    for (let wall = from; wall <= to; wall += 16) frame(wall, audio(wall));
  };
  return { engine, clock, starts, made: () => made, ctx, frames, frame, run };
}

const from = (frames: Frames, wall: number) => frames.filter(([w]) => w >= wall);
/** The biggest step back of the playhead from one frame to the next (s). */
const maxBack = (frames: Frames) => Math.max(0, ...frames.slice(1).map(([, head], i) => frames[i][1] - head));
/** The longest wall time (ms) the playhead stood still. */
function maxHold(frames: Frames): number {
  let hold = 0;
  let still = 0;
  for (let i = 1; i < frames.length; i++) {
    still = frames[i][1] > frames[i - 1][1] ? 0 : still + frames[i][0] - frames[i - 1][0];
    hold = Math.max(hold, still);
  }
  return hold;
}
/** An audio clock in step with the wall from Play, standing still for `freeze` ms from wall time `at`. */
const freezing = (at: number, freeze: number) => (wall: number) =>
  0.008 + (wall <= at ? wall : wall <= at + freeze ? at : wall - freeze) / 1000;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.useRealTimers();
});

describe('audio engine clock', () => {
  it.each([60, 100, 140, 300, 600])(
    'a %i ms freeze mid-play: the picture carries on, then the sound re-anchors exactly once, with no step back or hold',
    async (freeze) => {
      const { engine, starts, frames, run } = setup();
      await engine.play(() => project, () => 0);
      await flush();
      run(16, 1500 + freeze, freezing(500, freeze));
      await flush();
      expect(engine.reanchors).toBe(1);
      expect(starts).toHaveLength(2);
      expect(maxBack(frames)).toBe(0);
      // Past the Play floor the playhead never stands still for more than a frame, during the freeze or after it.
      expect(maxHold(from(frames, 100))).toBeLessThanOrEqual(20);
      const during = from(frames, 512).filter(([wall]) => wall <= 500 + freeze);
      for (let i = 1; i < during.length; i++) expect(during[i][1] - during[i - 1][1]).toBeCloseTo(0.016, 3);
    },
  );

  it('never re-anchors on a healthy clock with jitter and a brief lag', async () => {
    const { engine, clock } = setup();
    await engine.play(() => project, () => 0);
    for (let wall = 16; wall <= 1000; wall += 16) {
      clock.wall = wall;
      const lagging = wall > 400 && wall < 500;
      if (!lagging) clock.audio = 0.008 + wall / 1000 + (wall % 3) * 0.002;
      engine.now();
    }
    expect(engine.reanchors).toBe(0);
  });

  it.each([40, 120, 280])(
    'a clock idle for %i ms at Play: the picture waits for it, so a sound at the Play position plays from its start',
    async (idle) => {
      const { engine, starts, frames, run } = setup();
      await engine.play(() => project, () => 0);
      await flush();
      run(16, 1000, (wall) => 0.008 + Math.max(0, wall - idle) / 1000);
      await flush();
      expect(engine.reanchors).toBe(0);
      expect(starts).toHaveLength(1);
      expect(starts[0][1]).toBe(0);
      // The picture follows the audio clock exactly: it waits at 0 until the clock has covered the 50 ms lead.
      for (const [wall, head] of frames) expect(head).toBeCloseTo(Math.max(0, wall - idle - 50) / 1000, 9);
    },
  );

  it('a dead output: the picture waits at most 300 ms at Play, then carries on, and the sound re-anchors once when the clock moves', async () => {
    const { engine, starts, frames, run } = setup();
    await engine.play(() => project, () => 0);
    await flush();
    run(16, 800, () => 0.008);
    for (const [wall, head] of frames) if (wall < 300) expect(head).toBe(0);
    const moving = from(frames, 320);
    for (let i = 1; i < moving.length; i++) expect(moving[i][1] - moving[i - 1][1]).toBeCloseTo(0.016, 3);
    run(816, 1500, (wall) => 0.008 + (wall - 800) / 1000);
    await flush();
    expect(engine.reanchors).toBe(1);
    expect(starts).toHaveLength(2);
    expect(maxBack(frames)).toBe(0);
    expect(maxHold(from(frames, 320))).toBeLessThanOrEqual(20);
  });

  it('a replan during a freeze (through update and its timer) still re-anchors exactly once when the clock moves', async () => {
    vi.useFakeTimers();
    const edited = { name: 'edited' } as unknown as Project;
    const later: SoundPlan = { events: [{ ...event, offset: 3 }] } as unknown as SoundPlan;
    const { engine, clock, starts, frames, frame } = setup((p) => (p === edited ? later : noisy));
    await engine.play(() => project, () => 0);
    await vi.advanceTimersByTimeAsync(0);
    // Frozen from 500 ms to 760 ms; the edit at 544 ms reschedules about 150 ms later, during the freeze.
    const audio = freezing(500, 260);
    for (let wall = 16; wall <= 1500; wall += 16) {
      clock.wall = wall;
      clock.audio = audio(wall);
      if (wall === 544) engine.update(edited);
      await vi.advanceTimersByTimeAsync(16);
      frame(wall);
    }
    expect(engine.reanchors).toBe(1);
    // The first plan, the replan, then the re-anchor once the clock moved; both later ones play the edited sound.
    expect(starts).toHaveLength(3);
    expect(starts[1][1]).toBeGreaterThan(3);
    expect(starts[2][1]).toBeGreaterThan(3);
    expect(maxBack(frames)).toBe(0);
    expect(maxHold(from(frames, 100))).toBeLessThanOrEqual(20);
  });

  it('a 1.5 s gap with the audio away (not running): the frame clock carries the picture, then one re-anchor, no step back', async () => {
    const { engine, clock, ctx, frames, run } = setup();
    await engine.play(() => project, () => 0);
    await flush();
    run(16, 496, (wall) => 0.008 + wall / 1000);
    ctx.state = 'suspended';
    const away = clock.audio;
    run(512, 2000, () => away);
    expect(engine.now()).toBeNull();
    ctx.state = 'running';
    run(2016, 3000, (wall) => away + (wall - 2000) / 1000);
    await flush();
    expect(engine.reanchors).toBe(1);
    expect(maxBack(frames)).toBeLessThan(1e-9);
    expect(maxHold(from(frames, 100))).toBeLessThanOrEqual(20);
  });

  it('the audio going away while the picture waits at Play: the picture carries on from there, no step back', async () => {
    const { engine, ctx, frames, run } = setup();
    await engine.play(() => project, () => 0);
    await flush();
    run(16, 96, () => 0.008);
    ctx.state = 'suspended';
    run(112, 600, () => 0.008);
    ctx.state = 'running';
    run(616, 1500, (wall) => 0.008 + (wall - 600) / 1000);
    await flush();
    expect(engine.reanchors).toBe(1);
    expect(maxBack(frames)).toBeLessThan(1e-9);
    expect(maxHold(from(frames, 112))).toBeLessThanOrEqual(20);
  });

  const jittered = (i: number) => 12 + ((i * 7) % 9);
  it.each<[string, number, (i: number) => number]>([
    ['2.67 ms bursts, frames 12-20 ms apart', 2.67, jittered],
    ['10 ms bursts, frames 12-20 ms apart', 10, jittered],
    ['40 ms bursts, frames 12-20 ms apart', 40, jittered],
    ['40 ms bursts, 30 Hz frames', 40, () => 1000 / 30],
    ['40 ms bursts, 60 Hz frames with a 50 ms one each second', 40, (i) => (i % 60 === 59 ? 50 : 1000 / 60)],
    ['40 ms bursts, frames 8-50 ms apart', 40, (i) => 8 + (((i * 2654435761) % 4294967296) / 4294967296) * 42],
  ])('a healthy clock in %s never re-anchors, and the picture never stands still', async (_, burst, gap) => {
    // Where the bursts fall against the frames.
    for (const phase of [0, 0.3, 0.55, 0.8]) {
      const { engine, clock, frames, frame } = setup();
      const audio = (wall: number) => 0.008 + (Math.floor(wall / burst + phase) * burst) / 1000;
      clock.audio = audio(0);
      await engine.play(() => project, () => 0);
      await flush();
      let wall = 0;
      for (let i = 0; wall < 10000; i++) {
        wall += gap(i);
        frame(wall, audio(wall));
      }
      expect(engine.reanchors).toBe(0);
      expect(maxHold(from(frames, 200))).toBe(0);
    }
  });

  it('two freezes re-anchor once each, and the healthy clock after them never does', async () => {
    const { engine, run } = setup();
    await engine.play(() => project, () => 0);
    run(16, 1200, freezing(400, 200));
    expect(engine.reanchors).toBe(1);
    const second = freezing(1200, 100);
    run(1216, 3000, (wall) => second(wall) - 0.2);
    expect(engine.reanchors).toBe(2);
  });

  it('does not step the playhead back when play starts', async () => {
    const { engine, clock } = setup();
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
    const { engine, made } = setup(() => silent);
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

  const headAt2s = async (latency: number | undefined) => {
    const { engine, ctx, frames, run } = setup();
    (ctx as unknown as { outputLatency?: number }).outputLatency = latency;
    await engine.play(() => project, () => 0);
    await flush();
    run(16, 2000, (wall) => 0.008 + wall / 1000);
    await flush();
    expect(engine.reanchors).toBe(0);
    expect(maxBack(frames)).toBe(0);
    return frames[frames.length - 1][1];
  };

  it('the playhead lags the audio clock by the output latency, and nothing re-anchors', async () => {
    const raw = await headAt2s(undefined);
    expect(await headAt2s(0.2)).toBeCloseTo(raw - 0.2, 5);
  });

  it('an unreported output latency counts as zero', async () => {
    const raw = await headAt2s(undefined);
    expect(await headAt2s(Number.NaN)).toBe(raw);
  });

  it('stop suspends the context unless a preview is playing', async () => {
    const { engine, ctx } = setup();
    let suspended = 0;
    (ctx as unknown as { suspend: () => Promise<void> }).suspend = async () => void suspended++;
    await engine.play(() => project, () => 0);
    await flush();
    expect(suspended).toBe(0);
    engine.stop();
    expect(suspended).toBe(1);
    const stopPreview = engine.preview({ builtin: 'ding' });
    await flush();
    engine.stop();
    expect(suspended).toBe(1);
    stopPreview();
  });
});
