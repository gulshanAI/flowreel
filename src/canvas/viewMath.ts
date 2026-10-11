import { clamp } from '../model/math';
import type { Point } from '../model/types';

/** How the editor looks at the canvas: a zoom on top of the scale that fits it, and a pan in screen pixels. */
export interface View {
  zoom: number;
  panX: number;
  panY: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Transform {
  scale: number;
  originX: number;
  originY: number;
}

/** Where two fingers were when a pinch began, and the view then. */
export interface Pinch {
  view: View;
  mid: Point;
  dist: number;
}

export const FIT_VIEW: View = { zoom: 1, panX: 0, panY: 0 };
export const MAX_ZOOM = 8;
/** Room around the canvas at the fit view, in screen pixels. */
export const PADDING = 32;

export function fitScale(stage: Size, canvas: Size): number {
  if (stage.width <= 0 || stage.height <= 0) return 0;
  return Math.max(0.01, Math.min((stage.width - PADDING * 2) / canvas.width, (stage.height - PADDING * 2) / canvas.height));
}

const centred = (stage: Size, canvas: Size, scale: number): Point => [
  (stage.width - canvas.width * scale) / 2,
  (stage.height - canvas.height * scale) / 2,
];

export function viewTransform(view: View, stage: Size, canvas: Size): Transform {
  const scale = fitScale(stage, canvas) * view.zoom;
  const [x, y] = centred(stage, canvas, scale);
  return { scale, originX: x + view.panX, originY: y + view.panY };
}

/** Zoom within 1–MAX_ZOOM, and the canvas centre inside the stage. At zoom 1 the canvas fits exactly, with no pan. */
export function clampView(view: View, stage: Size): View {
  const zoom = clamp(view.zoom, 1, MAX_ZOOM);
  if (zoom === 1) return FIT_VIEW;
  return {
    zoom,
    panX: clamp(view.panX, -stage.width / 2, stage.width / 2),
    panY: clamp(view.panY, -stage.height / 2, stage.height / 2),
  };
}

/** The view while two fingers move: the canvas point under their starting midpoint follows their midpoint, and the zoom follows their distance. */
export function pinchView(start: Pinch, mid: Point, dist: number, stage: Size, canvas: Size): View {
  const from = viewTransform(start.view, stage, canvas);
  if (from.scale === 0) return start.view;
  const under: Point = [(start.mid[0] - from.originX) / from.scale, (start.mid[1] - from.originY) / from.scale];
  const zoom = clamp(start.view.zoom * (start.dist > 0 ? dist / start.dist : 1), 1, MAX_ZOOM);
  const scale = fitScale(stage, canvas) * zoom;
  const [x, y] = centred(stage, canvas, scale);
  return clampView({ zoom, panX: mid[0] - under[0] * scale - x, panY: mid[1] - under[1] * scale - y }, stage);
}

export const isFit = (view: View): boolean => view.zoom === 1 && view.panX === 0 && view.panY === 0;
