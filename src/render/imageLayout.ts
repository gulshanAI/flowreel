import type { ImageProps, Item } from '../model/types';
import { MAX_IMAGE_SIDE, PAN_ZOOM } from '../model/image';
import { clamp } from '../model/math';

export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The part of the picture to show (`crop`, in picture pixels) and where it is drawn in the frame (`dest`). */
export interface ImageWindow {
  crop: Rect;
  dest: Rect;
}

/** A decoded picture, ready to draw. `width`/`height` are `source`'s pixels (an SVG's raster). */
export interface LoadedImage {
  /** For a GIF: its first frame. */
  source: CanvasImageSource;
  width: number;
  height: number;
  /** GIF only: every frame at full size, and how long each shows (seconds). */
  frames?: CanvasImageSource[];
  delays?: number[];
}

/** A picture by its name in My images, at least `size` px on its longest side for an SVG: 'missing' when the device doesn't have it, undefined while it loads. */
export type ImageLookup = (file: string, size: number) => LoadedImage | 'missing' | undefined;

/** How far the view is zoomed at `progress`: 1 shows all of the fitted picture. */
export function zoomAt(props: Pick<ImageProps, 'zoom' | 'pan'>, progress: number): number {
  const p = clamp(progress, 0, 1);
  if (props.zoom) return 1 + props.zoom.amount * (props.zoom.direction === 'in' ? p : 1 - p);
  return props.pan ? 1 + PAN_ZOOM : 1;
}

/** 0 when the item appears, 1 when it leaves; 0 throughout for an item with no length. */
export function imageProgress(item: Pick<Item, 'start' | 'end'>, t: number): number {
  const length = item.end - item.start;
  return length > 0 ? clamp((t - item.start) / length, 0, 1) : 0;
}

/**
 * The window onto the picture: `cover` crops it to the frame's shape (centred) and fills the frame; `contain` shows
 * it whole, centred, at the largest size that fits. A zoom shrinks the window by `zoomAt`; a pan slides it across
 * the whole picture, from the far edge to the named one.
 */
export function imageWindow(natural: Size, frame: Size, props: Pick<ImageProps, 'fit' | 'zoom' | 'pan'>, progress: number): ImageWindow {
  const nw = Math.max(natural.width, 1);
  const nh = Math.max(natural.height, 1);
  const fw = Math.max(frame.width, 1);
  const fh = Math.max(frame.height, 1);
  let base: Size;
  let dest: Rect;
  if (props.fit === 'contain') {
    const s = Math.min(fw / nw, fh / nh);
    base = { width: nw, height: nh };
    dest = { x: (fw - nw * s) / 2, y: (fh - nh * s) / 2, width: nw * s, height: nh * s };
  } else {
    base = nw / nh > fw / fh ? { width: (nh * fw) / fh, height: nh } : { width: nw, height: (nw * fh) / fw };
    dest = { x: 0, y: 0, width: fw, height: fh };
  }
  const z = zoomAt(props, progress);
  const width = base.width / z;
  const height = base.height / z;
  const p = clamp(progress, 0, 1);
  // From the far edge (window touching it) to the near one.
  const across = (extent: number, size: number, towardStart: boolean) => {
    const from = towardStart ? extent - size / 2 : size / 2;
    const to = towardStart ? size / 2 : extent - size / 2;
    return from + (to - from) * p;
  };
  const cx = props.pan === 'left' || props.pan === 'right' ? across(nw, width, props.pan === 'left') : nw / 2;
  const cy = props.pan === 'up' || props.pan === 'down' ? across(nh, height, props.pan === 'up') : nh / 2;
  return { crop: { x: cx - width / 2, y: cy - height / 2, width, height }, dest };
}

/** The GIF frame showing `age` seconds after the item appeared, looping; 0 when there is nothing to play. */
export function gifFrame(delays: readonly number[], age: number): number {
  const total = delays.reduce((sum, d) => sum + d, 0);
  if (!delays.length || !(total > 0)) return 0;
  let t = Math.max(0, age) % total;
  for (let i = 0; i < delays.length; i++) {
    if (t < delays[i]) return i;
    t -= delays[i];
  }
  return delays.length - 1;
}

/** The size an SVG is drawn at: twice the frame's longest side (room for crops), grown by moves and zoom, in 64 px steps, at most 4096. */
export function imageRenderSize(item: Pick<Item, 'width' | 'height' | 'moves' | 'image'>): number {
  const scale = Math.max(1, ...(item.moves ?? []).map((m) => m.scale ?? 1));
  const zoom = 1 + (item.image?.zoom?.amount ?? (item.image?.pan ? PAN_ZOOM : 0));
  const wanted = Math.max(item.width, item.height, 1) * scale * zoom * 2;
  return Math.min(MAX_IMAGE_SIDE, Math.max(64, Math.ceil(wanted / 64) * 64));
}
