import { describe, expect, it } from 'vitest';
import licenses from '../../public/sounds/LICENSES.md?raw';
import { BUILTIN_NAMES, BUILTIN_SOUNDS, builtinSound, SOUND_CATEGORIES, takesOf } from './builtins';
import { SYNTHS, SYNTH_RATE } from './synth';

/** File names of the MP3s in public/sounds/ (none until Task 3 adds them). */
const mp3s = Object.keys(import.meta.glob('../../public/sounds/*.mp3')).map((path) => path.split('/').pop()!);
const filesOf = (sound: (typeof BUILTIN_SOUNDS)[number]) => sound.variants ?? (sound.file ? [sound.file] : []);

describe('built-in sounds', () => {
  it('have unique lowercase-hyphen names that are not file names', () => {
    expect(new Set(BUILTIN_NAMES).size).toBe(BUILTIN_NAMES.length);
    for (const name of BUILTIN_NAMES) expect(name).toMatch(/^[a-z][a-z0-9-]*$/);
  });

  it('each have a known category, a description and a length', () => {
    const categories = SOUND_CATEGORIES.map((c) => c.id);
    for (const sound of BUILTIN_SOUNDS) {
      expect(categories).toContain(sound.category);
      expect(sound.description.length).toBeGreaterThan(3);
      expect(sound.duration).toBeGreaterThan(0);
    }
  });

  it('are CC0 or generated, and generated ones are exactly the synthesised ones', () => {
    for (const sound of BUILTIN_SOUNDS) expect(['CC0-1.0', 'generated']).toContain(sound.license);
    const generated = BUILTIN_SOUNDS.filter((sound) => sound.generated).map((sound) => sound.name).sort();
    expect(generated).toEqual(Object.keys(SYNTHS).sort());
    for (const name of generated) {
      expect(builtinSound(name)!.license).toBe('generated');
      expect(builtinSound(name)!.duration).toBeCloseTo(SYNTHS[name]().channels[0].length / SYNTH_RATE, 2);
    }
  });

  it('have every file on disk, every MP3 on disk is used, and the license list names each file', () => {
    const used = BUILTIN_SOUNDS.flatMap(filesOf);
    for (const file of used) {
      expect(mp3s, file).toContain(file);
      expect(licenses, file).toContain(file);
    }
    expect([...mp3s].sort()).toEqual([...used].sort());
    for (const sound of BUILTIN_SOUNDS) if (!sound.generated) expect(filesOf(sound).length, sound.name).toBeGreaterThan(0);
  });

  it('counts takes', () => {
    expect(takesOf('whoosh')).toBe(1);
    expect(takesOf('no-such-sound')).toBe(1);
  });
});
