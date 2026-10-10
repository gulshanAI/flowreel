import { CANVAS_MAX, CANVAS_MIN, MIN_ITEM_LENGTH } from './defaults';
import { clamp, round2 } from './math';

export function clampTiming(start: number, end: number, duration: number): { start: number; end: number } {
  const s = clamp(start, 0, Math.max(0, duration - MIN_ITEM_LENGTH));
  const e = clamp(end, s + MIN_ITEM_LENGTH, duration);
  return { start: round2(s), end: round2(e) };
}

export function normalizeCanvasSide(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return clamp(Math.round(value / 2) * 2, CANVAS_MIN, CANVAS_MAX);
}
