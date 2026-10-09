export interface Box {
  width: number;
  height: number;
}

export const MIN_BOX_SIZE = 8;
const EPSILON = 0.01;

/**
 * Transformer bound-box check. Konva also routes rotation through it, so a thin line box (a few
 * screen pixels tall at small stage scales) must still be allowed to rotate and grow: only boxes
 * shrinking below the minimum are refused.
 */
export function acceptBox<T extends Box>(oldBox: T, newBox: T): T {
  const shrinksTooSmall = (next: number, previous: number) =>
    Math.abs(next) < MIN_BOX_SIZE && Math.abs(next) < Math.abs(previous) - EPSILON;
  return shrinksTooSmall(newBox.width, oldBox.width) || shrinksTooSmall(newBox.height, oldBox.height) ? oldBox : newBox;
}
