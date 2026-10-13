import type { Item, Move } from '../model/types';
import { MIN_MOVE_LENGTH } from '../model/defaults';
import { clamp, round2 } from '../model/math';
import { shiftMoves } from '../engine/move';

export type BlockMode = 'move' | 'start' | 'end';

/** A move's times after dragging its block (or an edge) by `delta` s: between its neighbours, 0 and the video's end, at least MIN_MOVE_LENGTH. */
export function dragBlock(moves: Move[], index: number, mode: BlockMode, delta: number, duration: number): Move[] {
  const m = moves[index];
  const lo = index > 0 ? moves[index - 1].end : 0;
  const hi = index < moves.length - 1 ? moves[index + 1].start : duration;
  let { start, end } = m;
  if (mode === 'move') {
    const length = end - start;
    start = clamp(start + delta, lo, Math.max(lo, hi - length));
    end = start + length;
  } else if (mode === 'start') start = clamp(start + delta, lo, end - MIN_MOVE_LENGTH);
  else end = clamp(end + delta, start + MIN_MOVE_LENGTH, Math.max(start + MIN_MOVE_LENGTH, hi));
  return moves.map((x, i) => (i === index ? { ...x, start: round2(start), end: round2(end) } : x));
}

/** The item's bar dragged by `delta` s, its moves along with it; the earliest move doesn't go below 0. */
export function barShift(item: Item, delta: number, duration: number): Pick<Item, 'start' | 'end'> & { moves?: Move[] } {
  const length = item.end - item.start;
  const first = item.moves?.[0]?.start;
  const lowest = Math.max(0, first === undefined ? 0 : item.start - first);
  const start = round2(clamp(item.start + delta, lowest, Math.max(lowest, duration - length)));
  const shift = start - item.start;
  return { start, end: round2(start + length), ...(item.moves && { moves: shiftMoves(item.moves, shift).map((m) => ({ ...m, start: round2(m.start), end: round2(m.end) })) }) };
}
