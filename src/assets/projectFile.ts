import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { Item, Project, SoundSource } from '../model/types';
import { FILE_NAME } from '../model/sound';

export const PROJECT_FILE_VERSION = 1;

/** A sound file inside a project file. */
export interface PackedFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

export class ProjectFileError extends Error {}

/** A .flowreel file: a zip of flowreel.json, scene.yaml and files/<name> for each of the project's own sound files (stored, not compressed). */
export function packProject(sceneText: string, files: readonly PackedFile[]): Uint8Array {
  const zip: Zippable = {
    'flowreel.json': strToU8(JSON.stringify({ version: PROJECT_FILE_VERSION, files: files.map(({ name, mime }) => ({ name, mime })) }, null, 2)),
    'scene.yaml': strToU8(sceneText),
  };
  for (const file of files) zip[`files/${file.name}`] = [file.bytes, { level: 0 }];
  return zipSync(zip);
}

export function unpackProject(bytes: Uint8Array): { sceneText: string; files: PackedFile[] } {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new ProjectFileError("This isn't a Flowreel project file");
  }
  const manifest = entries['flowreel.json'];
  const scene = entries['scene.yaml'];
  if (!manifest || !scene) throw new ProjectFileError("This isn't a Flowreel project file");
  const damaged = () => new ProjectFileError('This project file is damaged');
  let info: unknown;
  try {
    info = JSON.parse(strFromU8(manifest));
  } catch {
    throw damaged();
  }
  if (typeof info !== 'object' || info === null) throw damaged();
  const { version, files: listed } = info as { version?: unknown; files?: unknown };
  if (typeof version !== 'number') throw damaged();
  if (version > PROJECT_FILE_VERSION) throw new ProjectFileError('This project file was made by a newer Flowreel');
  if (version !== PROJECT_FILE_VERSION) throw damaged();
  const files = (Array.isArray(listed) ? listed : []).flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return [];
    const { name, mime } = entry as { name?: unknown; mime?: unknown };
    const data = typeof name === 'string' ? entries[`files/${name}`] : undefined;
    return typeof name === 'string' && FILE_NAME.test(name) && data ? [{ name, mime: typeof mime === 'string' ? mime : '', bytes: data }] : [];
  });
  return { sceneText: strFromU8(scene), files };
}

/** The project with its file sounds renamed (opening a project file renames files whose names were taken). */
export function renameFiles(project: Project, renamed: ReadonlyMap<string, string>): Project {
  if (!renamed.size) return project;
  const rename = (source: SoundSource): SoundSource => ('file' in source && renamed.has(source.file) ? { file: renamed.get(source.file)! } : source);
  const renameItem = (item: Item): Item => {
    if (!item.sounds) return item;
    const sounds: NonNullable<Item['sounds']> = {};
    for (const [moment, sound] of Object.entries(item.sounds) as [keyof NonNullable<Item['sounds']>, NonNullable<Item['sounds']>['in']][]) {
      if (sound) sounds[moment] = { ...sound, source: rename(sound.source) };
    }
    return { ...item, sounds };
  };
  return {
    ...project,
    items: project.items.map(renameItem),
    ...(project.sounds && { sounds: project.sounds.map((clip) => ({ ...clip, source: rename(clip.source) })) }),
  };
}
