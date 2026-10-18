import { clamp } from '../model/math';

/** The desktop timeline's height in pixels, before anyone drags its top edge. */
export const TIMELINE_HEIGHT = 232;
/** Toolbar, ruler, Steps lane and one row. styles.css repeats this number. */
export const TIMELINE_MIN = 128;
/** The top bar plus the least canvas kept above the timeline. styles.css repeats this number. */
const ABOVE_TIMELINE = 212;
const STORAGE_KEY = 'motion-poc:timeline-height';

/** A height that leaves the top bar and some canvas on a window `viewport` pixels tall. */
export function clampTimelineHeight(height: number, viewport: number): number {
  return Math.round(clamp(height, TIMELINE_MIN, Math.max(TIMELINE_MIN, viewport - ABOVE_TIMELINE)));
}

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The height last chosen on this device, or the default. */
export function loadTimelineHeight(storage: Pick<Storage, 'getItem'> | null = browserStorage()): number {
  try {
    const height = Number(storage?.getItem(STORAGE_KEY));
    return height >= TIMELINE_MIN ? height : TIMELINE_HEIGHT;
  } catch {
    return TIMELINE_HEIGHT;
  }
}

export function saveTimelineHeight(height: number, storage: Pick<Storage, 'setItem'> | null = browserStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, String(height));
  } catch {
    // A private window or full storage: the height lasts until reload.
  }
}
