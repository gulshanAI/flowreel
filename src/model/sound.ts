import type { ItemSound, ItemSoundMoment, Project, SoundClip, SoundKind, SoundSource } from './types';
import { clamp, round2 } from './math';

export const SOUND_KINDS: readonly SoundKind[] = ['voice', 'music', 'effect'];
/** Each kind's scene-code key, which is also its id base: voice1, music1, sound1. */
export const KIND_KEY: Record<SoundKind, 'voice' | 'music' | 'sound'> = { voice: 'voice', music: 'music', effect: 'sound' };
export const ITEM_SOUND_MOMENTS: readonly ItemSoundMoment[] = ['in', 'out', 'loop'];

export const VOLUME_MAX = 2;
export const FADE_MAX = 10;
export const MIN_CLIP_LENGTH = 0.05;
/** Music that lowers under the voice plays at this share of its volume while a voice clip plays. */
export const DUCK_LEVEL = 0.3;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FILE_SECONDS = 600;
/** Uploads longer than this are music by default; shorter ones are effects. */
const MUSIC_FROM = 20;

/** File names in My sounds (and in scene code): lowercase letters, digits, - and _, with an extension. */
export const FILE_NAME = /^[a-z0-9][a-z0-9_-]*\.[a-z0-9]+$/;

export function clipDefaults(kind: SoundKind): Pick<SoundClip, 'volume' | 'fadeIn' | 'fadeOut' | 'loop' | 'duck'> {
  return kind === 'music'
    ? { volume: 0.3, fadeIn: 1, fadeOut: 2, loop: true, duck: true }
    : { volume: 1, fadeIn: 0, fadeOut: 0, loop: false, duck: false };
}

export function newClip(id: string, kind: SoundKind, source: SoundSource, at = 0): SoundClip {
  return { id, kind, source, at: round2(Math.max(0, at)), trim: 0, length: null, ...clipDefaults(kind) };
}

/** Keeps a clip inside the video and its values inside their limits; only music loops or lowers under the voice. */
export function normalizeClip(clip: SoundClip, duration: number): SoundClip {
  return {
    ...clip,
    at: round2(clamp(clip.at, 0, Math.max(0, duration - MIN_CLIP_LENGTH))),
    trim: round2(Math.max(0, clip.trim)),
    length: clip.length === null ? null : round2(Math.max(MIN_CLIP_LENGTH, clip.length)),
    volume: round2(clamp(clip.volume, 0, VOLUME_MAX)),
    fadeIn: round2(clamp(clip.fadeIn, 0, FADE_MAX)),
    fadeOut: round2(clamp(clip.fadeOut, 0, FADE_MAX)),
    loop: clip.kind === 'music' && clip.loop,
    duck: clip.kind === 'music' && clip.duck,
  };
}

export const normalizeItemSound = (sound: ItemSound): ItemSound => ({ ...sound, volume: round2(clamp(sound.volume, 0, VOLUME_MAX)) });

export const sourceName = (source: SoundSource): string => ('file' in source ? source.file : source.builtin);
export const sourceKey = (source: SoundSource): string => ('file' in source ? `file:${source.file}` : `builtin:${source.builtin}`);
export const sameSource = (a: SoundSource, b: SoundSource): boolean => sourceKey(a) === sourceKey(b);

/** A name ending in an extension (`intro.webm`) is a file; anything else (`whoosh`) is a built-in sound. */
export const isFileName = (name: string): boolean => /\.[A-Za-z0-9]+$/.test(name);
export const sourceFromName = (name: string): SoundSource => (isFileName(name) ? { file: name } : { builtin: name });

/** Every id in use: items and clips share one id space. */
export const takenIds = (project: Pick<Project, 'items' | 'sounds' | 'steps'>): Set<string> =>
  new Set([
    ...project.items.map((item) => item.id),
    ...(project.sounds ?? []).map((clip) => clip.id),
    ...(project.steps ?? []).map((step) => step.id),
  ]);

/** Every sound the project uses, from its clips and its items' moments, each once. */
export function usedSources(project: Pick<Project, 'items' | 'sounds'>): SoundSource[] {
  const seen = new Map<string, SoundSource>();
  const add = (source: SoundSource) => {
    if (!seen.has(sourceKey(source))) seen.set(sourceKey(source), source);
  };
  project.sounds?.forEach((clip) => add(clip.source));
  for (const item of project.items) {
    for (const moment of ITEM_SOUND_MOMENTS) {
      const sound = item.sounds?.[moment];
      if (sound) add(sound.source);
    }
  }
  return [...seen.values()];
}

/** The row a sound goes on when added from the library: recordings are voice, music is music, long uploads are music. */
export function defaultKindFor(source: SoundSource, info: { category?: string; duration?: number }): SoundKind {
  if ('file' in source) {
    if (/^voice-\d+\./.test(source.file)) return 'voice';
    return (info.duration ?? 0) > MUSIC_FROM ? 'music' : 'effect';
  }
  return info.category === 'music' ? 'music' : 'effect';
}
