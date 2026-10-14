import type { Project } from '../model/types';
import { fileStore, useFiles } from '../assets/files';
import { effectiveProject } from '../engine/steps';
import { imageRenderSize, type ImageLookup } from '../render/imageLayout';
import { decodeImage } from './decode';
import { createImageCache } from './imageCache';

const cache = createImageCache({
  ready: () => useFiles.getState().ready,
  meta: (file) => useFiles.getState().images.find((meta) => meta.name === file),
  read: async (file) => (await fileStore().get(file))?.blob,
  decode: decodeImage,
});

/** A picture to draw now: undefined while it loads (the editor redraws when it arrives), 'missing' when the device lacks it. */
export const getImage: ImageLookup = cache.get;
export const subscribeImages = cache.subscribe;
export const imagesVersion = cache.version;

/** Loads every picture the project draws (for the export); resolves to the ones that aren't on this device. */
export async function preloadImages(project: Project): Promise<string[]> {
  await useFiles.getState().init();
  const missing = new Set<string>();
  for (const item of effectiveProject(project).items) {
    if (item.type !== 'image' || !item.image) continue;
    if ((await cache.load(item.image.file, imageRenderSize(item))) === 'missing') missing.add(item.image.file);
  }
  return [...missing];
}
