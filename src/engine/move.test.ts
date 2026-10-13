import { describe, expect, it } from 'vitest';
import { createItem, defaultLabel } from '../model/createItem';
import type { Item, Move, Point } from '../model/types';
import { REST, type Resolved } from './resolveItem';
import {
  applyMoves,
  basePose,
  editTarget,
  moveColorKeys,
  normalizeMoves,
  NO_PATHS,
  offsetMoves,
  poseAt,
  posedItem,
  ridersOf,
  shiftMoves,
  slotAt,
  type MoveLookup,
} from './move';

const make = (over: Partial<Item> = {}): Item => ({
  ...createItem('rect', { center: { x: 100, y: 100 }, time: 0, projectDuration: 10, existing: [] }),
  start: 0,
  end: 10,
  ...over,
});
const move = (start: number, end: number, over: Partial<Move> = {}): Move => ({ start, end, easing: 'linear', ...over });
const straight = (path: Point[]): MoveLookup => ({ path: () => path });

describe('poseAt', () => {
  it('is undefined without moves', () => {
    expect(poseAt(make(), 1, NO_PATHS)).toBeUndefined();
  });

  it('starts at the base, blends during a move and holds its target afterwards', () => {
    const item = make({ moves: [move(1, 2, { to: [300, 100] })] });
    expect(poseAt(item, 0.5, NO_PATHS)!.center).toEqual([100, 100]);
    expect(poseAt(item, 1.5, NO_PATHS)!.center).toEqual([200, 100]);
    expect(poseAt(item, 5, NO_PATHS)!.center).toEqual([300, 100]);
  });

  it('chains moves: each starts where the last one left it', () => {
    const item = make({ moves: [move(1, 2, { to: [300, 100] }), move(3, 4, { to: [300, 500] })] });
    expect(poseAt(item, 2.5, NO_PATHS)!.center).toEqual([300, 100]);
    expect(poseAt(item, 3.5, NO_PATHS)!.center).toEqual([300, 300]);
  });

  it('holds scale, rotation and opacity targets, and leaves what a move does not set', () => {
    const item = make({ rotation: 10, opacity: 0.8, moves: [move(0, 1, { scale: 2 }), move(1, 2, { rotation: 100, opacity: 0.2 })] });
    const mid = poseAt(item, 1.5, NO_PATHS)!;
    expect(mid.scale).toBe(2);
    expect(mid.rotation).toBeCloseTo(55);
    expect(mid.opacity).toBeCloseTo(0.5);
    expect(poseAt(item, 9, NO_PATHS)).toMatchObject({ scale: 2, rotation: 100, opacity: 0.2 });
  });

  it('keeps opacity within 0–1 even when the easing overshoots', () => {
    const item = make({ moves: [move(0, 1, { opacity: 0, easing: 'spring' })] });
    for (let t = 0; t <= 1; t += 0.05) expect(poseAt(item, t, NO_PATHS)!.opacity).toBeGreaterThanOrEqual(0);
  });

  it('blends colours, mapping the keys by kind', () => {
    const box = make({ style: { ...make().style, fill: '#000000' }, moves: [move(0, 1, { fill: '#ffffff' })] });
    expect(poseAt(box, 0.5, NO_PATHS)!.fill).toBe('#808080');
    expect(moveColorKeys('rect')).toEqual(['fill', 'border', 'color']);
    expect(moveColorKeys('icon')).toEqual(['color']);
    expect(moveColorKeys('text')).toEqual(['color']);
    expect(moveColorKeys('arrow')).toEqual([]);
  });

  it("gives an icon's colour move a blend between two whole colours", () => {
    const icon = { ...createItem('icon', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [], iconName: 'mail' }), start: 0, end: 10 };
    const item = { ...icon, style: { ...icon.style, stroke: '#ffffff' }, moves: [move(0, 1, { color: '#ef4444' })] };
    expect(poseAt(item, 0.25, NO_PATHS)!.iconBlend).toEqual({ from: '#ffffff', to: '#ef4444', amount: 0.25 });
    expect(poseAt(item, 2, NO_PATHS)).toMatchObject({ color: '#ef4444', iconBlend: undefined });
  });

  it('travels along a line, backwards with reverse, facing its way with turn', () => {
    const line = straight([[0, 0], [100, 0], [100, 100]]);
    const item = make({ rotation: 5, moves: [move(0, 1, { along: { line: 'l', reverse: false, turn: true } })] });
    expect(poseAt(item, 0.25, line)).toMatchObject({ center: [50, 0], rotation: 5 });
    expect(poseAt(item, 0.75, line)!.rotation).toBeCloseTo(95);
    const back = make({ moves: [move(0, 1, { along: { line: 'l', reverse: true, turn: false } })] });
    expect(poseAt(back, 0.25, line)!.center).toEqual([100, 50]);
    expect(poseAt(back, 0.25, line)!.rotation).toBe(back.rotation);
  });

  it('rests where the line ended when the move finished, even if the line moves later', () => {
    const drifting: MoveLookup = { path: (_line, t) => [[0, t * 10], [100, t * 10]] };
    const item = make({ moves: [move(1, 2, { along: { line: 'l', reverse: false, turn: false } })] });
    expect(poseAt(item, 5, drifting)!.center).toEqual([100, 20]);
  });

  it('stays put during a move along a line it cannot find', () => {
    const item = make({ moves: [move(0, 1, { along: { line: 'gone', reverse: false, turn: false }, scale: 2 })] });
    expect(poseAt(item, 0.5, NO_PATHS)).toMatchObject({ center: [100, 100], scale: 1.5 });
  });

  it('asks for the line with the moving item, so lines attached to it can be refused', () => {
    const asked: string[] = [];
    const item = make({ id: 'packet', moves: [move(0, 1, { along: { line: 'l', reverse: false, turn: false } })] });
    poseAt(item, 0.5, { path: (_l, _t, mover) => (asked.push(mover), undefined) });
    expect(asked).toEqual(['packet']);
  });

  it('a move that ended before the item appears leaves it already moved', () => {
    const item = make({ start: 5, moves: [move(1, 2, { to: [400, 400] })] });
    expect(poseAt(item, 6, NO_PATHS)!.center).toEqual([400, 400]);
  });
});

describe('applyMoves', () => {
  it('turns the pose into offsets from the rest pose and keeps it', () => {
    const item = make({ rotation: 10 });
    const pose = { ...basePose(item), center: [150, 80] as Point, scale: 2, rotation: 40 };
    const r: Resolved = { ...REST, dx: 5, scale: 0.5, rotation: 3 };
    expect(applyMoves(item, r, pose)).toEqual({ ...r, dx: 55, dy: -20, scale: 1, rotation: 33, pose });
  });

  it('leaves hidden items and items without a pose alone', () => {
    expect(applyMoves(make(), REST, undefined)).toBe(REST);
  });
});

describe('posedItem', () => {
  it("puts the pose's opacity and colours in place of the item's own", () => {
    const box = make({ text: { ...defaultLabel(), content: 'hi', color: '#ffffff' } });
    const posed = posedItem(box, { ...basePose(box), opacity: 0.3, fill: '#111111', border: '#222222', color: '#333333' });
    expect(posed).toMatchObject({ opacity: 0.3, style: { fill: '#111111', stroke: '#222222' }, text: { color: '#333333' } });
  });
});

describe('editTarget (the playhead rule)', () => {
  const item = make({ start: 0, moves: [move(2, 3, { to: [0, 0] }), move(5, 6, { to: [1, 1] })] });

  it('edits the item itself without moves, or before the first move', () => {
    expect(editTarget(make(), 4)).toEqual({ kind: 'item' });
    expect(editTarget(item, 1)).toEqual({ kind: 'item' });
    expect(editTarget(item, 2)).toEqual({ kind: 'item' });
  });

  it('edits the move the playhead is in (its end included)', () => {
    expect(editTarget(item, 2.5)).toEqual({ kind: 'move', index: 0 });
    expect(editTarget(item, 3)).toEqual({ kind: 'move', index: 0 });
    expect(editTarget(item, 6)).toEqual({ kind: 'move', index: 1 });
  });

  it('makes a new 0.6 s move ending at the playhead after a move, kept clear of the one before', () => {
    expect(editTarget(item, 4.5)).toEqual({ kind: 'new', start: 3.9, end: 4.5 });
    expect(editTarget(item, 3.4)).toEqual({ kind: 'new', start: 3, end: 3.4 });
    expect(editTarget(item, 8)).toEqual({ kind: 'new', start: 7.4, end: 8 });
  });

  it('edits the move before when there would be less than 0.1 s', () => {
    expect(editTarget(item, 3.05)).toEqual({ kind: 'move', index: 0 });
  });
});

describe('slotAt ("+ Add move")', () => {
  it('ends at the playhead when there is room before it', () => {
    expect(slotAt(make(), 4)).toEqual({ start: 3.4, end: 4 });
  });

  it('starts at the playhead near the item start, up to the next move', () => {
    expect(slotAt(make({ start: 1 }), 1.05)).toEqual({ start: 1.05, end: 1.65 });
    expect(slotAt(make({ start: 1, moves: [move(1.3, 2, { scale: 2 })] }), 1)).toEqual({ start: 1, end: 1.3 });
  });

  it('keeps the playhead inside the item', () => {
    expect(slotAt(make({ start: 2, end: 5 }), 9)).toEqual({ start: 4.4, end: 5 });
  });

  it('has no room inside a move', () => {
    expect(slotAt(make({ moves: [move(1, 3, { scale: 2 })] }), 2)).toBeNull();
  });
});

describe('normalizeMoves, shiftMoves, offsetMoves', () => {
  it('sorts, rounds, keeps the minimum length and clamps scale and opacity; none left = undefined', () => {
    const moves = normalizeMoves([
      move(3.333, 3.35, { scale: 99, to: [1.234, 5.678] }),
      move(-1, 1, { opacity: 2, rotation: 12.346 }),
    ])!;
    expect(moves.map((m) => [m.start, m.end])).toEqual([[0, 1], [3.33, 3.43]]);
    expect(moves[0]).toMatchObject({ opacity: 1, rotation: 12.35 });
    expect(moves[1]).toMatchObject({ scale: 20, to: [1.23, 5.68] });
    expect(normalizeMoves([])).toBeUndefined();
  });

  it('shifts times and places', () => {
    expect(shiftMoves([move(1, 2)], 0.5)).toEqual([move(1.5, 2.5)]);
    expect(offsetMoves([move(1, 2, { to: [10, 20] }), move(3, 4, { scale: 2 })], 24, 24)).toEqual([move(1, 2, { to: [34, 44] }), move(3, 4, { scale: 2 })]);
  });
});

describe('ridersOf', () => {
  it('lists the items that travel along the line', () => {
    const along = (line: string): Move => ({ start: 1, end: 2, easing: 'linear', along: { line, reverse: false, turn: false } });
    const a = make({ id: 'a', moves: [along('l')] });
    const b = make({ id: 'b', moves: [along('m')] });
    const c = make({ id: 'c' });
    expect([...ridersOf([a, b, c], 'l')]).toEqual(['a']);
    expect(ridersOf([a, b, c], 'x').size).toBe(0);
  });
});
