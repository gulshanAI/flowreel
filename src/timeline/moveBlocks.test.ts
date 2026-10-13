import { describe, expect, it } from 'vitest';
import { createItem } from '../model/createItem';
import type { Item, Move } from '../model/types';
import { barShift, dragBlock } from './moveBlocks';

const move = (start: number, end: number): Move => ({ start, end, easing: 'linear', scale: 2 });
const moves = [move(1, 2), move(3, 4), move(6, 7)];

describe('dragBlock', () => {
  it('moves a block between its neighbours', () => {
    expect(dragBlock(moves, 1, 'move', 0.5, 10)[1]).toMatchObject({ start: 3.5, end: 4.5 });
    expect(dragBlock(moves, 1, 'move', -5, 10)[1]).toMatchObject({ start: 2, end: 3 });
    expect(dragBlock(moves, 1, 'move', 5, 10)[1]).toMatchObject({ start: 5, end: 6 });
  });

  it('keeps the first block at 0 or later and the last within the video', () => {
    expect(dragBlock(moves, 0, 'move', -5, 10)[0]).toMatchObject({ start: 0, end: 1 });
    expect(dragBlock(moves, 2, 'move', 9, 10)[2]).toMatchObject({ start: 9, end: 10 });
  });

  it('stretches an edge without overlapping or going under 0.1 s', () => {
    expect(dragBlock(moves, 1, 'start', -3, 10)[1]).toMatchObject({ start: 2, end: 4 });
    expect(dragBlock(moves, 1, 'start', 2, 10)[1]).toMatchObject({ start: 3.9, end: 4 });
    expect(dragBlock(moves, 1, 'end', 5, 10)[1]).toMatchObject({ start: 3, end: 6 });
    expect(dragBlock(moves, 1, 'end', -2, 10)[1]).toMatchObject({ start: 3, end: 3.1 });
  });

  it('leaves the other moves alone', () => {
    const next = dragBlock(moves, 1, 'move', 0.5, 10);
    expect(next[0]).toBe(moves[0]);
    expect(next[2]).toBe(moves[2]);
  });
});

describe('barShift', () => {
  const item = (over: Partial<Item> = {}): Item => ({
    ...createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }),
    start: 2,
    end: 5,
    ...over,
  });

  it('moves the bar and its moves together', () => {
    expect(barShift(item({ moves: [move(3, 4)] }), 1, 10)).toEqual({ start: 3, end: 6, moves: [move(4, 5)] });
  });

  it("stops where the earliest move would go below 0", () => {
    expect(barShift(item({ moves: [move(0.5, 1)] }), -2, 10)).toEqual({ start: 1.5, end: 4.5, moves: [move(0, 0.5)] });
  });

  it('works without moves', () => {
    expect(barShift(item(), -5, 10)).toEqual({ start: 0, end: 3 });
  });
});
