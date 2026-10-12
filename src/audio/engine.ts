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

/** Plays the project's sounds in step with the playhead, and previews library sounds. */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: AudioNode | null = null;
  private nodes: AudioBufferSourceNode[] = [];
  /** Video time `from` is context time `at`. */
  private origin: { from: number; at: number } | null = null;
  private session = 0;
  private key = '';
  private replanTimer: number | undefined;
  private pending: Project | null = null;
  /** While recording a voiceover: the clock runs, nothing sounds. */
  muted = false;

  private context(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof AudioContext === 'undefined') return null;
    this.ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' });
    this.master = masterChain(this.ctx);
    // iPhone: play even with the silent switch on (Safari 16.4+).
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    return this.ctx;
  }

  /** Starts the project's sounds from the playhead `time()` gives once audio is running (browsers need a tap first). */
  async play(project: Project, time: () => number): Promise<void> {
    this.stop();
    const session = this.session;
    const ctx = this.context();
    if (!ctx) return;
    if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
    if (session !== this.session || ctx.state !== 'running') return;
    this.origin = { from: time(), at: ctx.currentTime + LEAD };
    this.schedule(soundPlan(project, planSources()), session);
  }

  /** After an edit during playback: reschedules from the playhead when what sounds changed (at most every 150 ms). */
  update(project: Project): void {
    if (!this.origin) return;
    this.pending = project;
    if (this.replanTimer !== undefined) return;
    this.replanTimer = window.setTimeout(() => {
      this.replanTimer = undefined;
      const next = this.pending;
      this.pending = null;
      const now = this.now();
      if (!next || now === null || !this.ctx) return;
      const plan = soundPlan(next, planSources());
      if (planKey(plan) === this.key) return;
      this.stopNodes();
      const session = ++this.session;
      this.origin = { from: now, at: this.ctx.currentTime };
      this.schedule(plan, session);
    }, REPLAN_EVERY);
  }

  stop(): void {
    this.session++;
    this.origin = null;
    this.pending = null;
    window.clearTimeout(this.replanTimer);
    this.replanTimer = undefined;
    this.stopNodes();
  }

  /** The playhead from the audio clock while playing, or null (no audio, or not running yet). */
  now(): number | null {
    if (!this.ctx || !this.origin || this.ctx.state !== 'running') return null;
    return this.origin.from + Math.max(0, this.ctx.currentTime - this.origin.at);
  }

  /** Plays one sound on its own (the library's listen button); returns a function that stops it. */
  preview(source: SoundSource, onEnd?: () => void): () => void {
    const ctx = this.context();
    if (!ctx) return () => undefined;
    let node: AudioBufferSourceNode | null = null;
    let stopped = false;
    void ctx
      .resume()
      .then(() => loadBuffer(source))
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
    if (this.muted) return;
    const ctx = this.ctx!;
    const loaded = new Map<string, AudioBuffer>();
    const groups = new Map<string, SoundEvent[]>();
    for (const event of plan.events) {
      const key = takeKey(event.source, event.take);
      groups.set(key, [...(groups.get(key) ?? []), event]);
    }
    for (const [key, events] of groups) {
      loadBuffer(events[0].source, events[0].take).then(
        (buffer) => {
          if (session !== this.session || !this.origin) return;
          loaded.set(key, buffer);
          // Sounds that load late start where the playhead is now, part way through.
          const from = Math.max(this.origin.from, this.now() ?? this.origin.from);
          const when = this.origin.at + (from - this.origin.from);
          this.nodes.push(...scheduleInto(ctx, this.master!, events, (e) => loaded.get(takeKey(e.source, e.take)), from, when));
        },
        () => undefined,
      );
    }
  }

  private stopNodes(): void {
    for (const node of this.nodes) {
      try {
        node.stop();
      } catch {
        // Not started yet.
      }
      node.disconnect();
    }
    this.nodes = [];
  }
}

export const audioEngine = new AudioEngine();
