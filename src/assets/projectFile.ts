import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import type { Item, Project, SoundSource } from '../model/types';
import { FILE_NAME, MAX_FILE_BYTES } from '../model/sound';
import { knownImageSize, type ImageSizeLookup } from '../model/imageSizes';
import { sceneToProject } from '../scene';
import { patchScene } from '../scene/patch';

export const PROJECT_FILE_VERSION = 1;

/** A file (sound or picture) inside a project file. */
export interface PackedFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

/** The most a project file may be, and may inflate to, in bytes. */
export const MAX_PROJECT_BYTES = 512 * 1024 * 1024;

export class ProjectFileError extends Error {}

/** A .flowreel file: a zip of flowreel.json, scene.yaml and files/<name> for each of the project's own files (sounds and pictures; stored, not compressed). */
export function packProject(sceneText: string, files: readonly PackedFile[]): Uint8Array {
  const zip: Zippable = {
    'flowreel.json': strToU8(JSON.stringify({ version: PROJECT_FILE_VERSION, files: files.map(({ name, mime }) => ({ name, mime })) }, null, 2)),
    'scene.yaml': strToU8(sceneText),
  };
  for (const file of files) zip[`files/${file.name}`] = [file.bytes, { level: 0 }];
  return zipSync(zip);
}

const tooLarge = () => new ProjectFileError('This project file is too large');

export function unpackProject(bytes: Uint8Array): { sceneText: string; files: PackedFile[] } {
  if (bytes.length > MAX_PROJECT_BYTES) throw tooLarge();
  let entries: Record<string, Uint8Array>;
  let total = 0;
  let oversize = false;
  try {
    // Only the entries we use are inflated, and only when they claim a sane size.
    entries = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        const wanted = name === 'flowreel.json' || name === 'scene.yaml' || (name.startsWith('files/') && FILE_NAME.test(name.slice(6)));
        if (!wanted) return false;
        total += originalSize;
        if (originalSize > MAX_FILE_BYTES || total > MAX_PROJECT_BYTES) oversize = true;
        return !oversize;
      },
    });
  } catch {
    throw new ProjectFileError("This isn't a Flowreel project file");
  }
  if (oversize) throw tooLarge();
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

/** The project with its files (sounds and pictures) renamed (opening a project file renames files whose names were taken). */
export function renameFiles(project: Project, renamed: ReadonlyMap<string, string>): Project {
  if (!renamed.size) return project;
  const rename = (source: SoundSource): SoundSource => ('file' in source && renamed.has(source.file) ? { file: renamed.get(source.file)! } : source);
  const renameItem = (item: Item): Item => {
    let next = item;
    if (item.image && renamed.has(item.image.file)) next = { ...next, image: { ...item.image, file: renamed.get(item.image.file)! } };
    if (!item.sounds) return next;
    const sounds: NonNullable<Item['sounds']> = {};
    for (const [moment, sound] of Object.entries(item.sounds) as [keyof NonNullable<Item['sounds']>, NonNullable<Item['sounds']>['in']][]) {
      if (sound) sounds[moment] = { ...sound, source: rename(sound.source) };
    }
    return { ...next, sounds };
  };
  return {
    ...project,
    items: project.items.map(renameItem),
    ...(project.sounds && { sounds: project.sounds.map((clip) => ({ ...clip, source: rename(clip.source) })) }),
  };
}

/**
 * A project file's scene code with the files renamed on opening named as they now are. Images without a size take
 * the shape of the picture that came in the file (now under its new name), not of the local picture that had its name.
 */
export function renamedScene(sceneText: string, renamed: ReadonlyMap<string, string>, imageSize: ImageSizeLookup = knownImageSize): string {
  if (!renamed.size) return sceneText;
  const theirs: ImageSizeLookup = (file) => imageSize(renamed.get(file) ?? file);
  const { project } = sceneToProject(sceneText, undefined, theirs);
  return project ? patchScene(sceneText, renameFiles(project, renamed), undefined, theirs) : sceneText;
}
