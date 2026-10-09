import type { IconLookup } from '../render/describe';
import { iconSvg } from './lucide';

const cache = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<HTMLImageElement | undefined>>();
const listeners = new Set<() => void>();
let version = 0;

const keyOf = (name: string, color: string, strokeWidth: number, size: number) =>
  `${name}|${color}|${strokeWidth}|${size}`;

/** Rasterizes a Lucide icon at `size` px in the given color; cached per (name, color, stroke, size). */
export function loadIconImage(
  name: string,
  color: string,
  strokeWidth: number,
  size: number,
): Promise<HTMLImageElement | undefined> {
  const key = keyOf(name, color, strokeWidth, size);
  const cached = cache.get(key);
  if (cached) return Promise.resolve(cached);
  let request = pending.get(key);
  if (!request) {
    const svg = iconSvg(name, color, strokeWidth, size);
    request = !svg
      ? Promise.resolve(undefined)
      : new Promise((resolve) => {
          const image = new Image(size, size);
          image.onload = () => {
            cache.set(key, image);
            pending.delete(key);
            version++;
            listeners.forEach((listener) => listener());
            resolve(image);
          };
          image.onerror = () => {
            pending.delete(key);
            resolve(undefined);
          };
          image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        });
    pending.set(key, request);
  }
  return request;
}

/** Returns the cached image, starting a load (and notifying subscribers when done) if missing. */
export const getIconImage: IconLookup = (name, color, strokeWidth, size) => {
  const image = cache.get(keyOf(name, color, strokeWidth, size));
  if (!image) void loadIconImage(name, color, strokeWidth, size);
  return image;
};

export function subscribeIconImages(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function iconImagesVersion(): number {
  return version;
}
