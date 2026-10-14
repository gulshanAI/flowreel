import { describe, expect, it, vi } from 'vitest';
import type { FileMeta } from '../assets/store';
import type { LoadedImage } from '../render/imageLayout';
import { createImageCache } from './imageCache';

const meta = (name: string, over: Partial<FileMeta> = {}): FileMeta => ({ name, mime: 'image/png', size: 1, duration: 0, peaks: [], added: 1, kind: 'image', width: 10, height: 5, frames: 1, ...over });
const loaded = (width = 10): LoadedImage => ({ source: {} as CanvasImageSource, width, height: 5 });

describe('the image cache', () => {
  it('is loading until My images is read, then missing for a picture it lacks', () => {
    let ready = false;
    const cache = createImageCache({ ready: () => ready, meta: () => undefined, read: async () => undefined, decode: async () => loaded() });
    expect(cache.get('a.png', 100)).toBeUndefined();
    ready = true;
    expect(cache.get('a.png', 100)).toBe('missing');
  });

  it('loads a picture once, tells subscribers, then returns it', async () => {
    const decode = vi.fn(async () => loaded());
    const cache = createImageCache({ ready: () => true, meta: (f) => (f === 'a.png' ? meta('a.png') : undefined), read: async () => new Blob(['x']), decode });
    const listener = vi.fn();
    cache.subscribe(listener);
    expect(cache.get('a.png', 100)).toBeUndefined();
    expect(cache.get('a.png', 100)).toBeUndefined();
    await cache.load('a.png', 100);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(cache.version()).toBe(1);
    expect(cache.get('a.png', 999)).toEqual(loaded());
    expect(decode).toHaveBeenCalledTimes(1);
  });

  describe('SVGs, drawn at a size', () => {
    /** A drawing whose canvas is `size` px wide, like decodeImage's. */
    const drawing = (size: number): LoadedImage => ({ source: { width: size, height: size / 2 } as unknown as CanvasImageSource, width: size, height: size / 2 });
    const svgCache = (decode: (blob: Blob, meta: FileMeta, size: number) => Promise<LoadedImage>) =>
      createImageCache({ ready: () => true, meta: () => meta('a.svg', { mime: 'image/svg+xml' }), read: async () => new Blob(['<svg/>']), decode });

    it('draws an SVG again for a bigger size, showing the smaller one meanwhile', async () => {
      const cache = svgCache(async (_b, _m, size) => drawing(size));
      await cache.load('a.svg', 128);
      expect((cache.get('a.svg', 128) as LoadedImage).width).toBe(128);
      expect((cache.get('a.svg', 512) as LoadedImage).width).toBe(128);
      await cache.load('a.svg', 512);
      expect((cache.get('a.svg', 512) as LoadedImage).width).toBe(512);
    });

    it('uses a bigger drawing for a smaller size, without drawing again', async () => {
      const decode = vi.fn(async (_b: Blob, _m: FileMeta, size: number) => drawing(size));
      const cache = svgCache(decode);
      await cache.load('a.svg', 512);
      expect((cache.get('a.svg', 128) as LoadedImage).width).toBe(512);
      expect(((await cache.load('a.svg', 256)) as LoadedImage).width).toBe(512);
      expect(decode).toHaveBeenCalledTimes(1);
    });

    it('keeps one drawing per picture: a bigger one frees the canvas of the one it replaces', async () => {
      const made: LoadedImage[] = [];
      const cache = svgCache(async (_b, _m, size) => {
        made.push(drawing(size));
        return made[made.length - 1];
      });
      await cache.load('a.svg', 128);
      await cache.load('a.svg', 512);
      expect(made[0].source).toEqual({ width: 0, height: 0 });
      expect(made[1].source).toEqual({ width: 512, height: 256 });
      expect(cache.get('a.svg', 128)).toBe(made[1]);
    });

    it('keeps the bigger drawing when a smaller one finishes after it, freeing the smaller', async () => {
      const finish = new Map<number, () => void>();
      const made = new Map<number, LoadedImage>();
      const cache = svgCache(
        (_b, _m, size) =>
          new Promise((resolve) => {
            made.set(size, drawing(size));
            finish.set(size, () => resolve(made.get(size)!));
          }),
      );
      const small = cache.load('a.svg', 128);
      const big = cache.load('a.svg', 512);
      await vi.waitFor(() => expect(finish.size).toBe(2));
      finish.get(512)!();
      await big;
      finish.get(128)!();
      expect(await small).toBe(made.get(512));
      expect(cache.get('a.svg', 128)).toBe(made.get(512));
      expect(made.get(128)!.source).toEqual({ width: 0, height: 0 });
    });
  });

  it('treats a picture it cannot read or decode as missing', async () => {
    const cache = createImageCache({ ready: () => true, meta: () => meta('a.png'), read: async () => new Blob(['x']), decode: async () => { throw new Error('bad'); } });
    expect(await cache.load('a.png', 100)).toBe('missing');
    expect(cache.get('a.png', 100)).toBe('missing');
  });

  it('loads a picture added again (a new `added`) afresh', async () => {
    let added = 1;
    const decode = vi.fn(async () => loaded());
    const cache = createImageCache({ ready: () => true, meta: () => meta('a.png', { added }), read: async () => new Blob(['x']), decode });
    await cache.load('a.png', 100);
    added = 2;
    expect(cache.get('a.png', 100)).toBeUndefined();
    await cache.load('a.png', 100);
    expect(decode).toHaveBeenCalledTimes(2);
  });
});
