import type { FileMeta } from '../assets/store';
import type { LoadedImage } from '../render/imageLayout';
import { loadImageElement } from './analyze';
import { gifFrames } from './gif';

/** A picture ready to draw: a GIF as all its frames, an SVG drawn with its longest side `size` px, anything else as a bitmap. */
export async function decodeImage(blob: Blob, meta: FileMeta, size: number): Promise<LoadedImage> {
  if (meta.mime === 'image/gif') {
    const gif = gifFrames(new Uint8Array(await blob.arrayBuffer()));
    const frames = await Promise.all(gif.pixels.map((pixels) => createImageBitmap(new ImageData(new Uint8ClampedArray(pixels), gif.width, gif.height))));
    return { source: frames[0], width: gif.width, height: gif.height, frames, delays: gif.delays };
  }
  if (meta.mime === 'image/svg+xml') {
    const image = await loadImageElement(blob);
    const width = meta.width ?? 512;
    const height = meta.height ?? 512;
    const k = size / Math.max(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * k));
    canvas.height = Math.max(1, Math.round(height * k));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { source: canvas, width: canvas.width, height: canvas.height };
  }
  const bitmap = await createImageBitmap(blob);
  return { source: bitmap, width: bitmap.width, height: bitmap.height };
}
