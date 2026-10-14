import { describe, expect, it } from 'vitest';
import { gifFrame, imageProgress, imageRenderSize, imageWindow, zoomAt } from './imageLayout';

const cover = { fit: 'cover' as const };
const contain = { fit: 'contain' as const };

describe('imageWindow', () => {
  it('crops a wide picture to a square frame, centred, filling the frame', () => {
    expect(imageWindow({ width: 400, height: 200 }, { width: 100, height: 100 }, cover, 0)).toEqual({
      crop: { x: 100, y: 0, width: 200, height: 200 },
      dest: { x: 0, y: 0, width: 100, height: 100 },
    });
  });

  it('crops a tall picture to a wide frame', () => {
    expect(imageWindow({ width: 200, height: 400 }, { width: 200, height: 100 }, cover, 0).crop).toEqual({ x: 0, y: 150, width: 200, height: 100 });
  });

  it('shows the whole picture, centred, with contain', () => {
    expect(imageWindow({ width: 400, height: 200 }, { width: 100, height: 100 }, contain, 0)).toEqual({
      crop: { x: 0, y: 0, width: 400, height: 200 },
      dest: { x: 0, y: 25, width: 100, height: 50 },
    });
  });

  it('zooms in over the item: all at the start, 1/(1+amount) at the end', () => {
    const props = { fit: 'cover' as const, zoom: { direction: 'in' as const, amount: 0.25 } };
    expect(imageWindow({ width: 100, height: 100 }, { width: 50, height: 50 }, props, 0).crop).toEqual({ x: 0, y: 0, width: 100, height: 100 });
    expect(imageWindow({ width: 100, height: 100 }, { width: 50, height: 50 }, props, 1).crop).toEqual({ x: 10, y: 10, width: 80, height: 80 });
  });

  it('zooms out: starts close, ends showing all', () => {
    const props = { fit: 'cover' as const, zoom: { direction: 'out' as const, amount: 0.25 } };
    expect(imageWindow({ width: 100, height: 100 }, { width: 50, height: 50 }, props, 0).crop.width).toBe(80);
    expect(imageWindow({ width: 100, height: 100 }, { width: 50, height: 50 }, props, 1).crop.width).toBe(100);
  });

  it('pans left across the whole picture: from its right edge to its left edge', () => {
    const props = { fit: 'cover' as const, pan: 'left' as const };
    // A 200×100 picture in a 100×100 frame: the window is 100/1.15 wide and travels the full width.
    const start = imageWindow({ width: 200, height: 100 }, { width: 100, height: 100 }, props, 0).crop;
    const end = imageWindow({ width: 200, height: 100 }, { width: 100, height: 100 }, props, 1).crop;
    expect(start.x + start.width).toBeCloseTo(200);
    expect(end.x).toBeCloseTo(0);
    expect(start.width).toBeCloseTo(100 / 1.15);
  });

  it('pans right, up and down toward their edges', () => {
    const at = (pan: 'right' | 'up' | 'down', p: number) => imageWindow({ width: 100, height: 100 }, { width: 100, height: 100 }, { fit: 'cover', pan }, p).crop;
    expect(at('right', 1).x + at('right', 1).width).toBeCloseTo(100);
    expect(at('up', 1).y).toBeCloseTo(0);
    expect(at('down', 1).y + at('down', 1).height).toBeCloseTo(100);
  });

  it('pans with a zoom: the zoom sets the window, the pan moves it', () => {
    const crop = imageWindow({ width: 100, height: 100 }, { width: 100, height: 100 }, { fit: 'cover', zoom: { direction: 'in', amount: 1 }, pan: 'left' }, 1).crop;
    expect(crop).toEqual({ x: 0, y: 25, width: 50, height: 50 });
  });

  it('never returns NaN for a squashed frame or an empty picture', () => {
    const w = imageWindow({ width: 0, height: 0 }, { width: 0, height: 0 }, cover, 0.5);
    for (const value of [...Object.values(w.crop), ...Object.values(w.dest)]) expect(Number.isFinite(value)).toBe(true);
  });
});

describe('zoomAt and imageProgress', () => {
  it('is 1 without a zoom or pan, and 1 + PAN_ZOOM for a pan alone', () => {
    expect(zoomAt({}, 0.5)).toBe(1);
    expect(zoomAt({ pan: 'up' }, 0.5)).toBeCloseTo(1.15);
  });

  it('keeps progress within 0–1, and 0 for an item with no length', () => {
    expect(imageProgress({ start: 2, end: 6 }, 4)).toBe(0.5);
    expect(imageProgress({ start: 2, end: 6 }, 10)).toBe(1);
    expect(imageProgress({ start: 2, end: 6 }, 0)).toBe(0);
    expect(imageProgress({ start: 3, end: 3 }, 3)).toBe(0);
  });
});

describe('gifFrame', () => {
  it('picks the frame showing at an age, looping', () => {
    expect(gifFrame([0.2, 0.2], 0)).toBe(0);
    expect(gifFrame([0.2, 0.2], 0.1)).toBe(0);
    expect(gifFrame([0.2, 0.2], 0.2)).toBe(1);
    expect(gifFrame([0.2, 0.2], 0.45)).toBe(0);
    expect(gifFrame([0.1, 0.3], 0.35)).toBe(1);
  });

  it('shows the first frame for a negative age, no frames, or no length', () => {
    expect(gifFrame([0.2, 0.2], -1)).toBe(0);
    expect(gifFrame([], 3)).toBe(0);
    expect(gifFrame([0, 0], 3)).toBe(0);
  });
});

describe('imageRenderSize', () => {
  it('is twice the longest side, in 64 px steps, grown by moves and zoom, at most 4096', () => {
    expect(imageRenderSize({ width: 300, height: 100 })).toBe(640);
    expect(imageRenderSize({ width: 300, height: 100, moves: [{ start: 0, end: 1, easing: 'linear', scale: 2 }] })).toBe(1216);
    expect(imageRenderSize({ width: 300, height: 100, image: { file: 'a.svg', fit: 'cover', shape: 'rect', zoom: { direction: 'in', amount: 1 } } })).toBe(1216);
    expect(imageRenderSize({ width: 3000, height: 100 })).toBe(4096);
  });
});
