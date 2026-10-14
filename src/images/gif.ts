import { decompressFrames, parseGIF, type ParsedFrame, type ParsedGif } from 'gifuct-js';
import { MAX_IMAGE_SIDE } from '../model/image';

/** Browsers show delays under 20 ms as 100 ms; so do we. */
const delaySeconds = (ms: number): number => (ms < 20 ? 0.1 : ms / 1000);

const parse = (bytes: Uint8Array) => {
  const gif = parseGIF(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  if (!gif.lsd?.width || !gif.lsd?.height) throw new Error('This is not a GIF');
  return gif;
};

/**
 * The GIF's image frames; throws when one reaches outside the GIF. gifuct-js decodes each frame at its own size,
 * whatever the GIF's, so a tiny file could otherwise claim huge frames. Kept within the GIF, no frame is larger than
 * it, so width × height × frames bounds every frame decoding holds.
 */
function imageFrames(gif: ParsedGif): { gce?: { delay: number } }[] {
  const frames = gif.frames.flatMap((frame) => ('image' in frame ? [frame] : []));
  if (!frames.length) throw new Error('This GIF has no frames');
  for (const { image } of frames) {
    const { left, top, width, height } = image.descriptor;
    if (left + width > gif.lsd.width || top + height > gif.lsd.height) throw new Error('A frame of this GIF reaches outside it');
  }
  return frames;
}

/** A GIF's size, frame count and loop length (seconds), read without decoding its pixels; throws for a frame outside the GIF. */
export function gifInfo(bytes: Uint8Array): { width: number; height: number; frames: number; duration: number } {
  const gif = parse(bytes);
  const frames = imageFrames(gif);
  const duration = frames.reduce((sum, frame) => sum + delaySeconds((frame.gce?.delay ?? 0) * 10), 0);
  return { width: gif.lsd.width, height: gif.lsd.height, frames: frames.length, duration: Math.round(duration * 1000) / 1000 };
}

type Patch = Pick<ParsedFrame, 'dims' | 'patch' | 'disposalType'>;

/** Every frame as full RGBA pixels: each patch drawn over the frame before (transparent pixels keep it), then disposed (2 clears its area, 3 restores what was there). */
export function composeGif(width: number, height: number, frames: readonly Patch[]): Uint8ClampedArray[] {
  let canvas = new Uint8ClampedArray(width * height * 4);
  const out: Uint8ClampedArray[] = [];
  for (const frame of frames) {
    const before = frame.disposalType === 3 ? canvas.slice() : undefined;
    const { left, top, width: w, height: h } = frame.dims;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cx = left + x;
        const cy = top + y;
        if (cx < 0 || cy < 0 || cx >= width || cy >= height) continue;
        const s = (y * w + x) * 4;
        if (frame.patch[s + 3] === 0) continue;
        const d = (cy * width + cx) * 4;
        canvas[d] = frame.patch[s];
        canvas[d + 1] = frame.patch[s + 1];
        canvas[d + 2] = frame.patch[s + 2];
        canvas[d + 3] = frame.patch[s + 3];
      }
    }
    out.push(canvas.slice());
    if (frame.disposalType === 2) {
      for (let y = Math.max(0, top); y < Math.min(height, top + h); y++) {
        canvas.fill(0, (y * width + Math.max(0, left)) * 4, (y * width + Math.min(width, left + w)) * 4);
      }
    } else if (before) canvas = before;
  }
  return out;
}

/** Every frame of a GIF, decoded at full size, with how long each shows (seconds); a GIF over 4096 px or with a frame outside it is refused before decoding. */
export function gifFrames(bytes: Uint8Array): { width: number; height: number; pixels: Uint8ClampedArray[]; delays: number[] } {
  const gif = parse(bytes);
  const { width, height } = gif.lsd;
  if (Math.max(width, height) > MAX_IMAGE_SIDE) throw new Error(`This GIF is larger than ${MAX_IMAGE_SIDE} px`);
  imageFrames(gif);
  const frames = decompressFrames(gif, true);
  return { width, height, pixels: composeGif(width, height, frames), delays: frames.map((frame) => delaySeconds(frame.delay)) };
}
