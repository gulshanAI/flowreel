import { KIND_KEY } from '../model/sound';
import { ITEM_SOUND_KEYS, SOUND_KEY_MOMENT, type Path } from './format';
import { locate, parseYaml, type Located } from './parse';
import { readScene } from './read';

/** Warnings for sound files and pictures the scene names that aren't on this device; they don't stop the scene from applying. */
export function missingFileWarnings(text: string, has: (name: string) => boolean): Located[] {
  const parsed = parseYaml(text);
  if (parsed.doc.errors.length) return [];
  let value: unknown;
  try {
    value = parsed.doc.toJS();
  } catch {
    return [];
  }
  const { scene, problems } = readScene(value);
  if (problems.length) return [];
  const warnings: Located[] = [];
  const warn = (path: Path, name: string) =>
    warnings.push(locate(parsed, path, `${name} isn't on this device: add it to My sounds or open the .flowreel project file`));
  scene.sounds.forEach((clip, i) => {
    if ('file' in clip.source && !has(clip.source.file)) warn(['sounds', i, KIND_KEY[clip.kind]], clip.source.file);
  });
  scene.items.forEach((item, i) => {
    for (const key of ITEM_SOUND_KEYS) {
      const sound = item.sounds?.[SOUND_KEY_MOMENT[key]];
      if (sound && 'file' in sound.source && !has(sound.source.file)) warn(['items', i, key], sound.source.file);
    }
    if (item.image && !has(item.image)) {
      warnings.push(locate(parsed, ['items', i, 'image'], `${item.image} isn't on this device: add it to My images or open the .flowreel project file`));
    }
  });
  return warnings;
}
