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
/** The audio clock this far behind the wall clock counts as stalled (a context that says "running" before it moves). */
const STALL = 0.15;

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
  /** Video time `from` is context time `at` and wall time `wall` (ms). */
  private origin: { from: number; at: number; wall: number } | null = null;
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
    this.anchor(ctx, time(), 0);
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
    this.pending = null;
    clearTimeout(this.replanTimer);
    this.replanTimer = undefined;
    this.stopNodes();
  }

  /**
   * The playhead from the audio clock while playing, or null (no sounds, no audio, or not running yet). If the audio
   * clock stalls behind the wall clock, the sound is re-anchored and the wall clock carries the playhead meanwhile.
   */
  now(): number | null {
    const { ctx, origin } = this;
    if (!ctx || !origin || ctx.state !== 'running') return null;
    const audio = origin.from + (ctx.currentTime - origin.at);
    const wall = origin.from + (this.deps.wall() - origin.wall) / 1000;
    if (wall - audio > STALL && this.plan) {
      this.reanchor(ctx, wall, this.plan);
      return Math.max(0, wall);
    }
    return Math.max(0, audio);
  }

  /** Video time `time + ahead` is `LEAD` from now on the context and wall clocks, so nothing is scheduled in the past. */
  private anchor(ctx: AudioContext, time: number, ahead: number): void {
    this.origin = { from: time + ahead, at: ctx.currentTime + LEAD, wall: this.deps.wall() + LEAD * 1000 };
  }

  /** Restarts the sounds from `time`, a little ahead so nothing is scheduled in the past; the old ones end there. */
  private reanchor(ctx: AudioContext, time: number, plan: SoundPlan): void {
    this.stopNodes(ctx.currentTime + LEAD);
    const session = ++this.session;
    this.anchor(ctx, time, LEAD);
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
