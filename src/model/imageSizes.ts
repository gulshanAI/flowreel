// src/model/imageSizes.ts
/** A picture's size in pixels, by its name in My images; undefined when it isn't known (yet). */
export type ImageSizeLookup = (file: string) => { width: number; height: number } | undefined;

let current: ImageSizeLookup = () => undefined;

/** The app sets this to My images' sizes, so scene code without `size:` gives images their own shape. */
export function setImageSizeLookup(lookup: ImageSizeLookup): void {
  current = lookup;
}

export const knownImageSize: ImageSizeLookup = (file) => current(file);
