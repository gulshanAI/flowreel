import type { SoundSource } from '../model/types';
import { sourceKey } from '../model/sound';
import { builtinSound, takesOf } from './builtins';
import { synthesize, type Samples } from './synth';
import { channelsOf, decodeAudio } from './decode';
import { peaksOf } from '../assets/peaks';
import { fileStore, useFiles } from '../assets/files';
import type { FileMeta } from '../assets/store';
import type { PlanSources } from './plan';

/** One take of one sound, for maps of loaded buffers. */
export const takeKey = (source: SoundSource, take = 0): string => `${sourceKey(source)}#${take}`;

const cache = new Map<string, Promise<AudioBuffer>>();

/** The decoded sound (cached). A file's key includes when it was added, so a replaced file is decoded again. */
export function loadBuffer(source: SoundSource, take = 0): Promise<AudioBuffer> {
  const added = 'file' in source ? (useFiles.getState().files.find((file) => file.name === source.file)?.added ?? 0) : 0;
  const key = `${takeKey(source, take)}@${added}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = load(source, take);
    cache.set(key, pending);
    pending.catch(() => cache.delete(key));
  }
  return pending;
}

async function load(source: SoundSource, take: number): Promise<AudioBuffer> {
  if ('file' in source) {
    const record = await fileStore().get(source.file);
    if (!record) throw new Error(`${source.file} isn't on this device`);
    return decodeAudio(record.blob);
  }
  const sound = builtinSound(source.builtin);
  if (!sound) throw new Error(`there is no built-in sound "${source.builtin}"`);
  if (sound.generated) return toAudioBuffer(synthesize(sound.name)!);
  const file = sound.variants ? sound.variants[take % sound.variants.length] : sound.file!;
  const response = await fetch(`${import.meta.env.BASE_URL}sounds/${file}`);
  if (!response.ok) throw new Error(`couldn't load the ${sound.name} sound`);
  return decodeAudio(await response.blob());
}

export function toAudioBuffer({ sampleRate, channels }: Samples): AudioBuffer {
  const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0].length, sampleRate });
  channels.forEach((channel, i) => buffer.copyToChannel(channel, i));
  return buffer;
}

/** A sound's waveform: from My sounds for files, worked out once loaded for built-in sounds. */
export async function peaksFor(source: SoundSource): Promise<number[]> {
  if ('file' in source) return useFiles.getState().files.find((file) => file.name === source.file)?.peaks ?? [];
  const buffer = await loadBuffer(source);
  return peaksOf(channelsOf(buffer), buffer.sampleRate);
}

/** What the sound plan may use: built-in sounds from the manifest, files that are in My sounds. */
export function planSources(files: readonly FileMeta[] = useFiles.getState().files): PlanSources {
  const byName = new Map(files.map((file) => [file.name, file]));
  return {
    durationOf: (source) => ('file' in source ? byName.get(source.file)?.duration : builtinSound(source.builtin)?.duration),
    takes: (source) => ('builtin' in source ? takesOf(source.builtin) : 1),
  };
}
