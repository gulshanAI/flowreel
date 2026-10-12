import type { Project, SoundSource } from '../model/types';
import { soundPlan, type SoundEvent, type SoundPlan } from './plan';
import { loadBuffer, planSources, takeKey } from './buffers';
import { masterChain, scheduleInto } from './schedule';
import { SAMPLE_RATE } from './decode';

/** Context-time head start, so the first sounds aren't scheduled in the past. */
const LEAD = 0.05;
/** Edits during playback reschedule at most this often (ms). */
const REPLAN_EVERY = 150;

const planKey = (plan: SoundPlan) => JSON.stringify(plan.events);
/**
 * The playhead carried on by the wall clock may be this far (s) ahead of the audio clock when that clock moves again
 * before the sound is re-anchored; healthy clocks, even ones that tick in 40 ms bursts, stay well under.
 */
const TOLERANCE = 0.025;

/** What the engine takes from the outside, so its clock can be tested with a fake context. */
export interface EngineDeps {
  /** Wall time in ms. */
  wall: () => number;
  makeContext: () => AudioContext | null;
  master: (context: AudioContext) => AudioNode;
  plan: (project: Project) => SoundPlan;
  load: (source: SoundSource, take?: number) => Promise<AudioBuffer>;
}

const defaultDeps: EngineDeps = {
  wall: () => performance.now(),
  makeContext: () => {
    if (typeof AudioContext === 'undefined') return null;
    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' });
    // iPhone: play even with the silent switch on (Safari 16.4+).
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    return ctx;
  },
  master: masterChain,
  plan: (project) => soundPlan(project, planSources()),
  load: loadBuffer,
};

/** Plays the project's sounds in step with the playhead, and previews library sounds. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: AudioNode | null = null;
  private nodes: AudioBufferSourceNode[] = [];
  /** Video time `from` is context time `at`; the playhead never goes below `floor`. */
  private origin: { from: number; at: number; floor: number } | null = null;
  /** The audio clock as last seen moving: its value, and the wall time (ms) it last changed. */
  private seen = { t: 0, w: 0 };
  /** The last playhead `now()` gave in this play session; it never goes back. */
  private last = -Infinity;
  /** How many times the sound was re-anchored after the audio clock stalled (for tests). */
  reanchors = 0;
  private session = 0;
  private key = '';
  private plan: SoundPlan | null = null;
  private replanTimer: ReturnType<typeof setTimeout> | undefined;
  private pending: Project | null = null;
  /** While recording a voiceover: the clock runs, nothing sounds. */
  muted = false;

  constructor(private readonly deps: EngineDeps = defaultDeps) {}

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    this.ctx = this.deps.makeContext();
    if (this.ctx) this.master = this.deps.master(this.ctx);
    return this.ctx;
  }

  /**
   * Starts the project's sounds from the playhead `time()` gives once audio is running (browsers need a tap first).
   * A project with no sounds never touches Web Audio, and the frame clock drives the playhead.
   */
  async play(project: () => Project, time: () => number): Promise<void> {
    this.stop();
    const session = this.session;
    if (this.deps.plan(project()).events.length === 0) return;
    const ctx = this.context();
    if (!ctx) return;
    if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
    if (session !== this.session || ctx.state !== 'running') return;
    // Read after the wait: edits made while the audio was starting count.
    const start = time();
    this.anchor(ctx, ctx.currentTime, start, 0, start);
    this.schedule(this.deps.plan(project()), session);
  }

  /** After an edit during playback: reschedules from the playhead when what sounds changed (at most every 150 ms). */
  update(project: Project): void {
    if (!this.origin) return;
    this.pending = project;
    if (this.replanTimer !== undefined) return;
    this.replanTimer = setTimeout(() => {
      this.replanTimer = undefined;
      const next = this.pending;
      this.pending = null;
      const now = this.now();
      if (!next || now === null || !this.ctx) return;
      const plan = this.deps.plan(next);
      if (planKey(plan) === this.key) return;
      this.reanchor(this.ctx, now, plan);
    }, REPLAN_EVERY);
  }

  stop(): void {
    this.session++;
    this.origin = null;
    this.plan = null;
    this.last = -Infinity;
    this.pending = null;
    clearTimeout(this.replanTimer);
    this.replanTimer = undefined;
    this.stopNodes();
  }

  /**
   * The playhead from the audio clock while playing, or null (no sounds, no audio, or not running yet). While the audio
   * clock is frozen the wall clock carries the playhead on, and the sound is re-anchored once when the clock moves again.
   */
  now(): number | null {
    const { ctx, origin } = this;
    if (!ctx || !origin || ctx.state !== 'running') return null;
    const t = ctx.currentTime;
    const w = this.deps.wall();
    // Audio time as last seen, carried on by the wall clock since the audio clock last moved (so it never freezes).
    const carried = origin.from + (this.seen.t - origin.at) + (w - this.seen.w) / 1000;
    let head: number;
    if (t === this.seen.t) {
      head = carried;
    } else if (carried - (origin.from + (t - origin.at)) > TOLERANCE && this.plan) {
      // The audio clock moves again after standing still (or the context was away): the picture carried on without
      // it, so re-anchor the sound once, from where the picture got to.
      this.reanchors++;
      this.reanchor(ctx, carried, this.plan);
      head = carried;
    } else {
      this.seen = { t, w };
      head = origin.from + (t - origin.at);
    }
    this.last = Math.max(this.last, origin.floor, head);
    return Math.max(0, this.last);
  }

  /** Video time `time + ahead` is `LEAD` from context time `c` (read once), so nothing is scheduled in the past. */
  private anchor(ctx: AudioContext, c: number, time: number, ahead: number, floor: number): void {
    this.origin = { from: time + ahead, at: c + LEAD, floor };
    this.seen = { t: ctx.currentTime, w: this.deps.wall() };
  }

  /** Restarts the sounds from `time`, a little ahead so nothing is scheduled in the past; the old ones end there. */
  private reanchor(ctx: AudioContext, time: number, plan: SoundPlan): void {
    const c = ctx.currentTime;
    this.stopNodes(c + LEAD);
    const session = ++this.session;
    this.anchor(ctx, c, time, LEAD, 0);
    this.schedule(plan, session);
  }

  /** Plays one sound on its own (the library's listen button); returns a function that stops it. */
  preview(source: SoundSource, onEnd?: () => void): () => void {
    const ctx = this.context();
    if (!ctx) return () => undefined;
    let node: AudioBufferSourceNode | null = null;
    let stopped = false;
    void ctx
      .resume()
      .then(() => this.deps.load(source))
      .then(
        (buffer) => {
          if (stopped) return;
          node = ctx.createBufferSource();
          node.buffer = buffer;
          node.connect(this.master!);
          node.onended = () => onEnd?.();
          node.start();
        },
        () => onEnd?.(),
      );
    return () => {
      stopped = true;
      try {
        node?.stop();
      } catch {
        // Already over.
      }
    };
  }

  private schedule(plan: SoundPlan, session: number): void {
    this.key = planKey(plan);
    this.plan = plan;
    if (this.muted) return;
    const ctx = this.ctx!;
    const loaded = new Map<string, AudioBuffer>();
    const groups = new Map<string, SoundEvent[]>();
    for (const event of plan.events) {
      const key = takeKey(event.source, event.take);
      groups.set(key, [...(groups.get(key) ?? []), event]);
    }
    for (const [key, events] of groups) {
      this.deps.load(events[0].source, events[0].take).then(
        (buffer) => {
          if (session !== this.session || !this.origin) return;
          loaded.set(key, buffer);
          // Sounds that load late start where the playhead is now, part way through.
          const now = this.now();
          // A stalled clock may just have re-anchored, which scheduled this plan afresh.
          if (session !== this.session || !this.origin) return;
          const from = Math.max(this.origin.from, now ?? this.origin.from);
          const when = this.origin.at + (from - this.origin.from);
          this.nodes.push(...scheduleInto(ctx, this.master!, events, (e) => loaded.get(takeKey(e.source, e.take)), from, when));
        },
        () => undefined,
      );
    }
  }

  /** Stops every started sound now, or at context time `at` (so a replan doesn't cut them mid-wave early). */
  private stopNodes(at?: number): void {
    for (const node of this.nodes) {
      try {
        node.stop(at);
      } catch {
        // Not started yet.
      }
      if (at === undefined) node.disconnect();
      else node.onended = () => node.disconnect();
    }
    this.nodes = [];
  }
}

export const audioEngine = new AudioEngine();
