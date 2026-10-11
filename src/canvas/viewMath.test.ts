import { describe, expect, it } from 'vitest';
import { clampView, FIT_VIEW, fitScale, isFit, MAX_ZOOM, pinchView, viewTransform, type Transform } from './viewMath';
import type { Point } from '../model/types';

const STAGE = { width: 390, height: 700 };
const CANVAS = { width: 1080, height: 1920 };
const toScreen = (t: Transform, [x, y]: Point): Point => [t.originX + x * t.scale, t.originY + y * t.scale];
const toCanvas = (t: Transform, [x, y]: Point): Point => [(x - t.originX) / t.scale, (y - t.originY) / t.scale];

describe('fitScale', () => {
  it('fits the canvas inside the stage with 32 px of room', () => {
    expect(fitScale(STAGE, CANVAS)).toBeCloseTo((390 - 64) / 1080);
  });

  it('is 0 for an empty stage and never below 0.01 otherwise', () => {
    expect(fitScale({ width: 0, height: 700 }, CANVAS)).toBe(0);
    expect(fitScale({ width: 390, height: 40 }, CANVAS)).toBe(0.01);
  });
});

describe('viewTransform', () => {
  it('centres the canvas at the fit view', () => {
    const t = viewTransform(FIT_VIEW, STAGE, CANVAS);
    expect(t.originX).toBeCloseTo(32);
    const [x, y] = toScreen(t, [540, 960]);
    expect(x).toBeCloseTo(195);
    expect(y).toBeCloseTo(350);
  });

  it('scales by the zoom and moves by the pan', () => {
    const t = viewTransform({ zoom: 2, panX: 10, panY: -20 }, STAGE, CANVAS);
    expect(t.scale).toBeCloseTo(fitScale(STAGE, CANVAS) * 2);
    const [x, y] = toScreen(t, [540, 960]);
    expect(x).toBeCloseTo(205);
    expect(y).toBeCloseTo(330);
  });
});

describe('pinchView', () => {
  const start = { view: FIT_VIEW, mid: [100, 200] as Point, dist: 80 };

  it('zooms by the change in finger distance, keeping the canvas point under the fingers', () => {
    const under = toCanvas(viewTransform(FIT_VIEW, STAGE, CANVAS), start.mid);
    const view = pinchView(start, start.mid, 160, STAGE, CANVAS);
    expect(view.zoom).toBeCloseTo(2);
    const [x, y] = toScreen(viewTransform(view, STAGE, CANVAS), under);
    expect(x).toBeCloseTo(100);
    expect(y).toBeCloseTo(200);
  });

  it('pans with the fingers when their distance holds', () => {
    const zoomed = { view: { zoom: 2, panX: 0, panY: 0 }, mid: [195, 350] as Point, dist: 80 };
    const view = pinchView(zoomed, [215, 330], 80, STAGE, CANVAS);
    expect(view.zoom).toBeCloseTo(2);
    expect(view.panX).toBeCloseTo(20);
    expect(view.panY).toBeCloseTo(-20);
  });

  it('never zooms out past the fit view or in past the maximum', () => {
    expect(pinchView(start, start.mid, 20, STAGE, CANVAS)).toEqual(FIT_VIEW);
    expect(pinchView(start, start.mid, 80 * 50, STAGE, CANVAS).zoom).toBe(MAX_ZOOM);
  });
});

describe('clampView', () => {
  it('keeps the canvas centre inside the stage', () => {
    expect(clampView({ zoom: 3, panX: 5000, panY: -5000 }, STAGE)).toEqual({ zoom: 3, panX: 195, panY: -350 });
  });

  it('drops the pan at zoom 1, so the fit view is always centred', () => {
    expect(clampView({ zoom: 0.5, panX: 40, panY: 40 }, STAGE)).toEqual(FIT_VIEW);
  });
});

describe('isFit', () => {
  it('is true only for zoom 1 without a pan', () => {
    expect(isFit({ zoom: 1, panX: 0, panY: 0 })).toBe(true);
    expect(isFit({ zoom: 1.5, panX: 0, panY: 0 })).toBe(false);
  });
});
