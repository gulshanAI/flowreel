import { MAX_IMAGE_SIDE } from '../model/image';
import type { AnalyzeImage } from '../assets/store';
import { gifInfo } from './gif';
import { svgSize } from './svg';

/** Loads a picture as an <img> (an SVG this way can't run scripts or fetch anything). */
export function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('The picture could not be loaded'));
    };
    image.src = url;
  });
}

/** Throws when a canvas can't draw the picture and read it back (Safari taints a canvas with an SVG holding <foreignObject>); the MP4 export reads every frame. */
function checkReadable(image: HTMLImageElement): void {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  try {
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0, 1, 1);
    context.getImageData(0, 0, 1, 1);
  } catch {
    throw new Error("The picture can't be drawn into a video");
  }
}

/** Checks a picture and reads its size; a still larger than 4096 px on a side is scaled down (JPG and WebP at quality 0.92). */
export const analyzeImage: AnalyzeImage = async (blob, mime) => {
  const typed = new Blob([blob], { type: mime });
  if (mime === 'image/svg+xml') {
    const size = svgSize(await typed.text());
    checkReadable(await loadImageElement(typed));
    return { ...size, frames: 1, duration: 0, blob: typed };
  }
  if (mime === 'image/gif') {
    const info = gifInfo(new Uint8Array(await typed.arrayBuffer()));
    return { width: info.width, height: info.height, frames: info.frames, duration: info.duration, blob: typed };
  }
  const bitmap = await createImageBitmap(typed);
  try {
    const { width, height } = bitmap;
    const k = MAX_IMAGE_SIDE / Math.max(width, height);
    if (k >= 1) return { width, height, frames: 1, duration: 0, blob: typed };
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * k);
    canvas.height = Math.round(height * k);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const scaled = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92));
    if (!scaled) throw new Error('The picture could not be scaled down');
    return { width: canvas.width, height: canvas.height, frames: 1, duration: 0, blob: scaled };
  } finally {
    bitmap.close();
  }
};
