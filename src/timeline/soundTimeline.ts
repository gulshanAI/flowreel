import type { Item, Project, SoundClip, SoundSource } from '../model/types';
import { MIN_CLIP_LENGTH } from '../model/sound';
import { clamp, round2 } from '../model/math';
import { clipSpan } from '../audio/plan';
import { phaseDurations } from '../engine/resolveItem';
import { cycleStarts, type LoopTiming } from '../engine/loop';

/** At most this many marks per item (a loop on busy traffic would draw hundreds). */
const MAX_MARKS = 40;

/** How long a clip's bar is: as long as it plays, or (a file not on this device) its own length, else 1 s. */
export function shownLength(clip: SoundClip, sourceDuration: number | undefined, videoEnd: number): number {
  if (sourceDuration === undefined) return Math.min(clip.length ?? 1, videoEnd - clip.at);
  const span = clipSpan(clip, sourceDuration, videoEnd);
  return span ? span.end - span.start : MIN_CLIP_LENGTH;
}

export type ClipDragMode = 'move' | 'start' | 'end';

/** A clip after its bar is dragged `delta` seconds: moved, trimmed at its start (`at` and `trim` together) or at its end (`length`). */
export function dragClip(clip: SoundClip, mode: ClipDragMode, delta: number, sourceDuration: number | undefined, videoEnd: number): Partial<SoundClip> {
  const length = shownLength(clip, sourceDuration, videoEnd);
  if (mode === 'move') {
    // The whole bar stays inside the video; a bar that fills to the end (looping music) only keeps a sliver.
    const whole = sourceDuration === undefined ? length : shownLength(clip, sourceDuration, Infinity);
    const most = Number.isFinite(whole) ? videoEnd - whole : videoEnd - MIN_CLIP_LENGTH;
    return { at: round2(clamp(clip.at + delta, 0, Math.max(0, most))) };
  }
  if (mode === 'start') {
    const d = clamp(delta, -Math.min(clip.trim, clip.at), length - MIN_CLIP_LENGTH);
    return { at: round2(clip.at + d), trim: round2(clip.trim + d), length: round2(length - d) };
  }
  const looping = clip.kind === 'music' && clip.loop;
  const most = looping || sourceDuration === undefined ? videoEnd - clip.at : Math.min(sourceDuration - clip.trim, videoEnd - clip.at);
  return { length: round2(clamp(length + delta, MIN_CLIP_LENGTH, most)) };
}

/** Where the voice ends if the video were long enough: the latest end of a voice clip (0 without voice). */
export function voiceEnd(project: Pick<Project, 'sounds'>, durationOf: (source: SoundSource) => number | undefined): number {
  let end = 0;
  for (const clip of project.sounds ?? []) {
    if (clip.kind !== 'voice') continue;
    const duration = durationOf(clip.source);
    if (duration === undefined) continue;
    end = Math.max(end, clip.at + Math.min(clip.length ?? Infinity, duration - clip.trim));
  }
  return round2(end);
}

/** When an item's sounds play, for small marks on its bar. */
export function soundMarks(item: Item, timing: LoopTiming): number[] {
  const marks: number[] = [];
  if (item.sounds?.in) marks.push(item.start);
  if (item.sounds?.loop && item.loop && !item.link) marks.push(...cycleStarts(item, item.loop, timing, item.end).slice(0, MAX_MARKS));
  if (item.sounds?.out) marks.push(item.end - phaseDurations(item).outDur);
  return marks.sort((a, b) => a - b);
}
