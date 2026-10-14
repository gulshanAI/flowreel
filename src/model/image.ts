// src/model/image.ts
import type { ImageFit, ImageProps, ImageShape, Item, PanDirection, Project } from './types';
import { round2 } from './math';

export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] as const;
export const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'] as const;
/** For file pickers. */
export const IMAGE_ACCEPT = [...IMAGE_MIMES, ...IMAGE_EXTENSIONS.map((e) => `.${e}`)].join(',');

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 4096;
export const MAX_GIF_FRAMES = 300;
/** Frames × width × height. */
export const MAX_GIF_PIXELS = 50_000_000;
/** A new image fits in a square this size, at its own shape. */
export const DEFAULT_IMAGE_BOX = 600;
export const DEFAULT_ZOOM = 0.15;
export const ZOOM_RANGE: readonly [number, number] = [0.01, 1];
/** A pan without a zoom looks through a window this much smaller than the picture. */
export const PAN_ZOOM = 0.15;

export const IMAGE_FITS: readonly ImageFit[] = ['cover', 'contain'];
export const IMAGE_SHAPES: readonly ImageShape[] = ['rect', 'circle'];
export const PAN_DIRECTIONS: readonly PanDirection[] = ['left', 'right', 'up', 'down'];

/** "Logo.PNG" → "png". */
export const extensionOf = (name: string): string => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');
export const isImageFileName = (name: string): boolean => (IMAGE_EXTENSIONS as readonly string[]).includes(extensionOf(name));
export const isImageMime = (mime: string): boolean => (IMAGE_MIMES as readonly string[]).includes(mime.split(';')[0].trim().toLowerCase());
/** The type an image file name implies ("logo.svg" → "image/svg+xml"); '' when it isn't a picture. */
export const imageMimeFor = (name: string): string => MIME_BY_EXTENSION[extensionOf(name)] ?? '';

/** A new image's frame: the picture's shape with its longest side 600 (600×600 when the picture isn't known). */
export function defaultImageSize(natural?: { width: number; height: number }): [number, number] {
  if (!natural || !(natural.width > 0) || !(natural.height > 0)) return [DEFAULT_IMAGE_BOX, DEFAULT_IMAGE_BOX];
  const k = DEFAULT_IMAGE_BOX / Math.max(natural.width, natural.height);
  return [round2(natural.width * k), round2(natural.height * k)];
}

export const defaultImageProps = (file: string): ImageProps => ({ file, fit: 'cover', shape: 'rect' });

/** The corner radius an image draws with: half its side for a circle, else its own, kept within the frame. */
export function imageRadius(item: Pick<Item, 'width' | 'height' | 'style' | 'image'>): number {
  if (item.image?.shape === 'circle') return Math.min(item.width, item.height) / 2;
  return Math.max(0, Math.min(item.style.cornerRadius, item.width / 2, item.height / 2));
}

/** The pictures a project's items use, once each, in order. */
export function usedImages(project: Pick<Project, 'items'>): string[] {
  return [...new Set(project.items.flatMap((item) => (item.type === 'image' && item.image ? [item.image.file] : [])))];
}
