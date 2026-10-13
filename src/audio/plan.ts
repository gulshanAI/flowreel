import type { Item, ItemSound, ItemSoundMoment, Project, SoundClip, SoundSource } from '../model/types';
import { DUCK_LEVEL, ITEM_SOUND_MOMENTS, sourceKey } from '../model/sound';
import { phaseDurations, resolveItem } from '../engine/resolveItem';
import { cycleStarts, type LoopTiming } from '../engine/loop';
import { drawContext } from '../render/describe';
import { effectiveProject } from '../engine/steps';
import { multiplyEnvelopes, type Envelope } from './envelope';

/** One sound to play: what, when, which part of it, and how loud over time. */
export interface SoundEvent {
  source: SoundSource;
  /** Which take of a built-in sound with several (typing); 0 otherwise. */
  take: number;
  /** Video time it starts. */
  at: number;
  /** Seconds into the source. */
  offset: number;
  /** Seconds it plays. */
  duration: number;
  /** Gain over video time. */
  gain: Envelope;
  /** The clip it comes from; item sounds have none (only they can be dropped when too many play at once). */
  clip?: string;
}

export interface SoundPlan {
  events: SoundEvent[];
  /** Sounds the project uses that aren't available here, each once. */
  missing: SoundSource[];
}

/** What the plan needs to know about the sounds it can use. */
export interface PlanSources {
  /** Seconds, or undefined when the sound isn't available (a file not on this device, a name no longer built in). */
  durationOf(source: SoundSource, take: number): number | undefined;
  /** How many takes a sound has (1 for most). */
  takes(source: SoundSource): number;
}

/** An item's sound starts at most this often (typing ticks excepted). */
export const MIN_GAP = 0.12;
/** Typing ticks of one item at most this often. */
export const TYPING_GAP = 0.035;
/** Item sounds playing at once, at most; later ones are dropped. */
export const MAX_VOICES = 24;
/** Every sound ramps in and out over at least this long, so cuts never click. */
export const DECLICK = 0.01;
/** Music lowers from this long before a voice clip until this long after it, ramping over DUCK_RAMP. */
export const DUCK_BEFORE = 0.15;
export const DUCK_AFTER = 0.3;
export const DUCK_RAMP = 0.25;
/** A music source shorter than this plays once instead of looping. */
export const MIN_LOOP = 0.25;
/** The built-in sound that ticks per letter on typewriter text. */
export const TYPING = 'typing';
/** `typing` anywhere else: a short burst of ticks. */
export const TYPING_BURST = { ticks: 10, every: 0.09 };

/** Rises to `volume` over `rise`, holds, and falls over `fall` to end at `end` (both at least DECLICK, shortened to fit). */
function shape(start: number, end: number, volume: number, rise: number, fall: number): Envelope {
  let up = Math.max(DECLICK, rise);
  let down = Math.max(DECLICK, fall);
  if (up + down > end - start) {
    const k = (end - start) / (up + down);
    up *= k;
    down *= k;
  }
  return [[start, 0], [start + up, volume], [end - down, volume], [end, 0]];
}

const loops = (clip: SoundClip, playable: number) => clip.kind === 'music' && clip.loop && playable >= MIN_LOOP;

/** Where a clip plays inside the video, and how much of its source can play; null when none of it plays. */
export function clipSpan(clip: SoundClip, sourceDuration: number, videoEnd: number): { start: number; end: number; playable: number } | null {
  const playable = sourceDuration - clip.trim;
  if (playable <= 0 || clip.at >= videoEnd) return null;
  const length = loops(clip, playable) ? (clip.length ?? videoEnd - clip.at) : Math.min(clip.length ?? playable, playable);
  const end = Math.min(clip.at + length, videoEnd);
  return end - clip.at > 0.001 ? { start: clip.at, end, playable } : null;
}

/** Music's volume while voice clips play: 1, dipping to DUCK_LEVEL around each (merged) voice span. */
function duckEnvelope(spans: { start: number; end: number }[]): Envelope | null {
  if (!spans.length) return null;
  const padded = spans.map((s) => ({ start: s.start - DUCK_BEFORE, end: s.end + DUCK_AFTER })).sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const span of padded) {
    const last = merged[merged.length - 1];
    if (last && span.start - DUCK_RAMP <= last.end + DUCK_RAMP) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  return merged.flatMap(({ start, end }): Envelope => [[start - DUCK_RAMP, 1], [start, DUCK_LEVEL], [end, DUCK_LEVEL], [end + DUCK_RAMP, 1]]);
}

function clipEvents(clip: SoundClip, span: { start: number; end: number; playable: number }, duck: Envelope | null): SoundEvent[] {
  let gain = shape(span.start, span.end, clip.volume, clip.fadeIn, clip.fadeOut);
  if (duck && clip.kind === 'music' && clip.duck) gain = multiplyEnvelopes(gain, duck);
  const events: SoundEvent[] = [];
  let at = span.start;
  do {
    events.push({ source: clip.source, take: 0, at, offset: clip.trim, duration: Math.min(span.playable, span.end - at), gain, clip: clip.id });
    at += span.playable;
  } while (loops(clip, span.playable) && at < span.end - 0.001);
  return events;
}

/** When each typed character of typewriter text appears (spaces make no sound). */
export function typingTicks(item: Item): number[] {
  const content = item.text?.content ?? '';
  const { inDur } = phaseDurations(item);
  if (item.animIn.type !== 'typewriter' || !content.trim() || inDur <= 0) return [];
  const ticks: number[] = [];
  const steps = Math.ceil(inDur / 0.002);
  let shown = 0;
  for (let k = 0; k <= steps; k++) {
    const t = Math.min(item.start + (inDur * k) / steps, item.end - 1e-6);
    const now = Math.round(resolveItem(item, t).textProgress * content.length);
    for (; shown < now; shown++) if (content[shown].trim()) ticks.push(t);
  }
  return ticks;
}

interface Start {
  at: number;
  sound: ItemSound;
  take: number;
  /** How many takes the source has; ticks cycle through them once thinned. */
  takes: number;
  /** A typing tick: spaced by TYPING_GAP rather than MIN_GAP. */
  tick: boolean;
}

function momentStarts(item: Item, moment: ItemSoundMoment, sound: ItemSound, timing: LoopTiming, takes: number): Start[] {
  const typing = 'builtin' in sound.source && sound.source.builtin === TYPING;
  const ticks = (times: number[]): Start[] => times.map((at) => ({ at, sound, take: 0, takes, tick: true }));
  const once = (at: number): Start[] =>
    typing ? ticks(Array.from({ length: TYPING_BURST.ticks }, (_, i) => at + i * TYPING_BURST.every)) : [{ at, sound, take: 0, takes, tick: false }];
  switch (moment) {
    case 'in':
      return typing && item.animIn.type === 'typewriter' ? ticks(typingTicks(item)) : once(item.start);
    case 'out':
      return once(item.end - phaseDurations(item).outDur);
    case 'loop':
      return item.loop && !item.link ? cycleStarts(item, item.loop, timing, item.end).filter((at) => at >= item.start).flatMap(once) : [];
  }
}

/** One item's sound starts, at most one per MIN_GAP (typing ticks: per TYPING_GAP). */
function thin(starts: Start[]): Start[] {
  const kept: Start[] = [];
  let lastSound = -Infinity;
  let lastTick = -Infinity;
  for (const start of [...starts].sort((a, b) => a.at - b.at)) {
    if (start.tick ? start.at - lastTick < TYPING_GAP - 1e-9 : start.at - lastSound < MIN_GAP - 1e-9) continue;
    kept.push(start);
    if (start.tick) lastTick = start.at;
    else lastSound = start.at;
  }
  return kept;
}

/** At most MAX_VOICES of these at once: later ones are dropped. */
function limitVoices(events: SoundEvent[]): SoundEvent[] {
  const kept: SoundEvent[] = [];
  let ends: number[] = [];
  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    ends = ends.filter((end) => end > event.at);
    if (ends.length >= MAX_VOICES) continue;
    ends.push(event.at + event.duration);
    kept.push(event);
  }
  return kept;
}

/**
 * Every sound the project plays: its clips (music looping and lowering under the voice) and its items' sounds (on
 * appearing, leaving and each loop cycle). Pure: the editor's preview and the export both play exactly this.
 */
export function soundPlan(project: Project, sources: PlanSources, timing: LoopTiming = drawContext(project, () => undefined)): SoundPlan {
  const shown = effectiveProject(project);
  const videoEnd = project.duration;
  const missing = new Map<string, SoundSource>();
  const durationOf = (source: SoundSource, take = 0) => {
    const duration = sources.durationOf(source, take);
    if (duration === undefined) missing.set(sourceKey(source), source);
    return duration;
  };

  const placed = (project.sounds ?? []).flatMap((clip) => {
    const duration = durationOf(clip.source);
    const span = duration === undefined ? null : clipSpan(clip, duration, videoEnd);
    return span ? [{ clip, span }] : [];
  });
  const duck = duckEnvelope(placed.filter(({ clip }) => clip.kind === 'voice').map(({ span }) => span));
  const events = placed.flatMap(({ clip, span }) => clipEvents(clip, span, duck));

  const itemEvents: SoundEvent[] = [];
  for (const item of shown.items) {
    if (!item.sounds) continue;
    const starts: Start[] = [];
    for (const moment of ITEM_SOUND_MOMENTS) {
      const sound = item.sounds[moment];
      if (sound) starts.push(...momentStarts(item, moment, sound, timing, sources.takes(sound.source)));
    }
    const playable = starts.filter((start) => {
      if (start.at < 0 || start.at >= videoEnd) return false;
      const length = durationOf(start.sound.source, 0);
      return length !== undefined && length > 0;
    });
    const seed = [...item.id].reduce((sum, c) => sum + c.charCodeAt(0), 0);
    let tickNo = 0;
    for (const kept of thin(playable)) {
      const start = kept.tick ? { ...kept, take: (seed + tickNo++) % Math.max(1, kept.takes) } : kept;
      const length = durationOf(start.sound.source, start.take);
      if (length === undefined || length <= 0) continue;
      const duration = Math.min(length, videoEnd - start.at);
      itemEvents.push({ source: start.sound.source, take: start.take, at: start.at, offset: 0, duration, gain: shape(start.at, start.at + duration, start.sound.volume, 0, 0) });
    }
  }
  events.push(...limitVoices(itemEvents));
  events.sort((a, b) => a.at - b.at);
  return { events, missing: [...missing.values()] };
}
