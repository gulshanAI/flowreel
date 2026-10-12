import manifest from '../../public/sounds/manifest.json';

export type SoundCategory =
  | 'whoosh'
  | 'pop'
  | 'click'
  | 'typing'
  | 'notify'
  | 'success'
  | 'error'
  | 'impact'
  | 'glitch'
  | 'riser'
  | 'jingle'
  | 'music';

/** One built-in sound, as listed in public/sounds/manifest.json. */
export interface BuiltinSound {
  name: string;
  category: SoundCategory;
  description: string;
  /** Seconds (of the first take, for sounds with several). */
  duration: number;
  /** Its MP3 in public/sounds/ (absent for generated sounds and for sounds with several takes). */
  file?: string;
  /** Several takes played in turn (typing). */
  variants?: string[];
  /** Made in src/audio/synth.ts. */
  generated?: boolean;
  source: string;
  author: string;
  license: 'CC0-1.0' | 'generated';
}

export const SOUND_CATEGORIES: { id: SoundCategory; label: string }[] = [
  { id: 'whoosh', label: 'Whooshes' },
  { id: 'pop', label: 'Pops' },
  { id: 'click', label: 'Clicks and ticks' },
  { id: 'typing', label: 'Typing' },
  { id: 'notify', label: 'Notifications' },
  { id: 'success', label: 'Success' },
  { id: 'error', label: 'Errors' },
  { id: 'impact', label: 'Impacts' },
  { id: 'glitch', label: 'Glitches' },
  { id: 'riser', label: 'Risers' },
  { id: 'jingle', label: 'Jingles' },
  { id: 'music', label: 'Music' },
];

export const BUILTIN_SOUNDS = manifest as BuiltinSound[];
const byName = new Map(BUILTIN_SOUNDS.map((sound) => [sound.name, sound]));
export const BUILTIN_NAMES: readonly string[] = BUILTIN_SOUNDS.map((sound) => sound.name);
export const builtinSound = (name: string): BuiltinSound | undefined => byName.get(name);
/** How many takes a built-in sound has: several for typing, one for most. */
export const takesOf = (name: string): number => builtinSound(name)?.variants?.length ?? 1;
