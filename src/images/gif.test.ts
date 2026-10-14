import { describe, expect, it, vi } from 'vitest';
import { decompressFrames } from 'gifuct-js';
import { composeGif, gifFrames, gifInfo } from './gif';

vi.mock('gifuct-js', async (original) => {
  const gifuct = await original<typeof import('gifuct-js')>();
  return { ...gifuct, decompressFrames: vi.fn(gifuct.decompressFrames) };
});

/** A GIF of `width`×`height` with one frame at `frame` ([left, top, width, height]) and no pixel data. */
function handMadeGif(width: number, height: number, frame: [number, number, number, number]): Uint8Array {
  const le = (n: number) => [n & 255, n >> 8];
  return Uint8Array.from([
    ...Array.from('GIF89a', (c) => c.charCodeAt(0)),
    // Logical screen: size, no colour table.
    ...le(width), ...le(height), 0, 0, 0,
    // Image descriptor, then image data (code size 2, no blocks), then the trailer.
    0x2c, ...frame.flatMap(le), 0,
    2, 0,
    0x3b,
  ]);
}

// A 4×4 GIF made with ffmpeg: frame 1 red, frame 2 blue, 0.2 s each, looping.
const TINY = Uint8Array.from(
  atob(
    'R0lGODlhBAAEAPcfMQAA/fwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAAPwAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQEFAAfACwAAAAABAAEAAAICgADCBxIsGCAgAAAIfkEBRQAAQAsAAAAAAQABAAACAoAAQgcSLAggIAAADs=',
  ),
  (c) => c.charCodeAt(0),
);

describe('GIFs', () => {
  it('reads a GIF size, frame count and loop length without decoding the pixels', () => {
    expect(gifInfo(TINY)).toEqual({ width: 4, height: 4, frames: 2, duration: 0.4 });
  });

  it('decodes every frame at full size, with its delay', () => {
    const gif = gifFrames(TINY);
    expect(gif.width).toBe(4);
    expect(gif.delays).toEqual([0.2, 0.2]);
    expect(Array.from(gif.pixels[0].slice(0, 4))).toEqual([252, 0, 0, 255]);
    expect(Array.from(gif.pixels[1].slice(0, 4))).toEqual([0, 0, 253, 255]);
  });

  it('throws for bytes that are not a GIF with frames', () => {
    expect(() => gifInfo(new Uint8Array([1, 2, 3]))).toThrow();
  });

  it('reads a GIF whose frames stay within it', () => {
    expect(gifInfo(handMadeGif(10, 10, [6, 6, 4, 4]))).toMatchObject({ width: 10, height: 10, frames: 1 });
  });

  it('refuses a frame larger than the GIF or reaching past its edge, without decoding it', () => {
    vi.mocked(decompressFrames).mockClear();
    for (const frame of [[0, 0, 3000, 3000], [8, 0, 4, 4], [0, 9, 1, 2]] as [number, number, number, number][]) {
      const gif = handMadeGif(10, 10, frame);
      expect(() => gifInfo(gif)).toThrow('A frame of this GIF reaches outside it');
      expect(() => gifFrames(gif)).toThrow('A frame of this GIF reaches outside it');
    }
    expect(decompressFrames).not.toHaveBeenCalled();
  });

  it('refuses to decode a GIF over 4096 px', () => {
    vi.mocked(decompressFrames).mockClear();
    expect(() => gifFrames(handMadeGif(5000, 1, [0, 0, 5000, 1]))).toThrow('larger than 4096 px');
    expect(decompressFrames).not.toHaveBeenCalled();
  });

  it('composes patches: transparent pixels keep what is below, disposal 2 clears, disposal 3 restores', () => {
    const px = (r: number, a = 255) => [r, 0, 0, a];
    const patch = (...pixels: number[][]) => new Uint8ClampedArray(pixels.flat());
    const frames = composeGif(2, 1, [
      { dims: { left: 0, top: 0, width: 2, height: 1 }, patch: patch(px(10), px(20)), disposalType: 1 },
      { dims: { left: 1, top: 0, width: 1, height: 1 }, patch: patch(px(30)), disposalType: 2 },
      { dims: { left: 0, top: 0, width: 2, height: 1 }, patch: patch(px(0, 0), px(40)), disposalType: 3 },
      { dims: { left: 0, top: 0, width: 1, height: 1 }, patch: patch(px(50)), disposalType: 1 },
    ]);
    expect(Array.from(frames[0])).toEqual([10, 0, 0, 255, 20, 0, 0, 255]);
    expect(Array.from(frames[1])).toEqual([10, 0, 0, 255, 30, 0, 0, 255]);
    // Frame 2 cleared its area (x 1) afterwards; frame 3 draws over that with a transparent first pixel.
    expect(Array.from(frames[2])).toEqual([10, 0, 0, 255, 40, 0, 0, 255]);
    // Frame 3 is restored away (disposal 3) before frame 4.
    expect(Array.from(frames[3])).toEqual([50, 0, 0, 255, 0, 0, 0, 0]);
  });
});
