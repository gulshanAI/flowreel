import { describe, expect, it } from 'vitest';
import { createItem } from '../model/createItem';
import type { Item, Move, Point } from '../model/types';
import { REST, type Resolved } from '../engine/resolveItem';
import { applyMoves, NO_PATHS, poseAt, type MoveLookup } from '../engine/move';
import { dragEdit, motionPath, transformEdit } from './moveEdit';

const make = (over: Partial<Item> = {}): Item => ({
  ...createItem('rect', { center: { x: 100, y: 100 }, time: 0, projectDuration: 10, existing: [] }),
  start: 0,
  end: 10,
  ...over,
});
const move = (start: number, end: number, over: Partial<Move> = {}): Move => ({ start, end, easing: 'linear', ...over });
const name = (id: string) => `arrow ${id}`;
/** The look at t the editor would draw (moves only, plus any extra offsets). */
const look = (item: Item, t: number, extra: Partial<Resolved> = {}): Resolved => applyMoves(item, { ...REST, ...extra }, poseAt(item, t, NO_PATHS));
/** Where the item's group sits at t (what Konva reports for an undragged node). */
const node = (item: Item, r: Resolved) => [item.x + item.width / 2 + r.dx, item.y + item.height / 2 + r.dy] as const;

describe('dragEdit', () => {
  it('moves the item itself when it has no moves', () => {
    const item = make();
    const r = look(item, 3);
    const [x, y] = node(item, r);
    expect(dragEdit(item, r, 3, x + 50, y, name)).toEqual({ patch: { x: item.x + 50, y: item.y } });
  });

  it('makes a new move ending at the playhead after the last one', () => {
    const item = make({ moves: [move(1, 2, { to: [300, 100] })] });
    const r = look(item, 5);
    const [x, y] = node(item, r);
    expect(dragEdit(item, r, 5, x, y + 40, name)).toEqual({
      patch: { moves: [move(1, 2, { to: [300, 100] }), { start: 4.4, end: 5, easing: 'easeInOut', to: [300, 140] }] },
      jumpTo: 5,
    });
  });

  it('changes where the move the playhead is in ends, and jumps to its end', () => {
    const item = make({ moves: [move(1, 3, { to: [300, 100] })] });
    const r = look(item, 2);
    const [x, y] = node(item, r);
    expect(dragEdit(item, r, 2, x + 10, y, name)).toEqual({ patch: { moves: [move(1, 3, { to: [210, 100] })] }, jumpTo: 3 });
  });

  it('ignores the slide offset of an in-animation', () => {
    const item = make({ moves: [move(1, 2, { to: [300, 100] })] });
    const r = look(item, 5, { dy: 30 });
    const [x, y] = node(item, r);
    expect(dragEdit(item, r, 5, x, y, name).patch.moves!.at(-1)!.to).toEqual([300, 100]);
  });

  it('refuses to drag an item off the line it travels along', () => {
    const item = make({ moves: [move(1, 3, { along: { line: 'l', reverse: false, turn: false } })] });
    const r = look(item, 2);
    const [x, y] = node(item, r);
    expect(dragEdit(item, r, 2, x + 10, y, name)).toEqual({ patch: {}, refused: 'This move follows arrow l. Change it in Moves.' });
  });
});

describe('transformEdit', () => {
  it('resizes and rotates the item itself without moves', () => {
    const item = make();
    const r = look(item, 1);
    const [x, y] = node(item, r);
    expect(transformEdit(item, r, 1, { x, y, scaleX: 2, scaleY: 2, rotation: 0 }, name).patch).toMatchObject({ width: item.width * 2 });
  });

  it('sets scale and rotation targets on a move', () => {
    const item = make({ moves: [move(1, 2, { scale: 2 })] });
    const r = look(item, 2);
    const [x, y] = node(item, r);
    const edit = transformEdit(item, r, 2, { x, y, scaleX: 3, scaleY: 3, rotation: 20 }, name);
    expect(edit).toEqual({ patch: { moves: [move(1, 2, { scale: 3, rotation: 20 })] }, jumpTo: 2 });
  });

  it('leaves where the move goes alone when resizing in the middle of it', () => {
    const item = make({ moves: [move(1, 2, { to: [800, 500] })] });
    const r = look(item, 1.5);
    const [x, y] = node(item, r);
    const edit = transformEdit(item, r, 1.5, { x: x + 50, y: y + 25, scaleX: 2, scaleY: 2, rotation: r.rotation }, name);
    expect(edit.patch.moves).toEqual([move(1, 2, { to: [800, 500], scale: 2 })]);
  });

  it('refuses to rotate an item that turns along its line', () => {
    const item = make({ moves: [move(1, 3, { along: { line: 'l', reverse: false, turn: true } })] });
    const r = look(item, 2);
    const [x, y] = node(item, r);
    expect(transformEdit(item, r, 2, { x, y, scaleX: 1, scaleY: 1, rotation: r.rotation + 30 }, name).refused).toBe('This move turns along arrow l. Change it in Moves.');
  });
});

describe('motionPath', () => {
  it('runs from the base through each move, following lines it travels along', () => {
    const line: MoveLookup = { path: () => [[300, 100], [300, 500]] as Point[] };
    const item = make({ moves: [move(1, 2, { to: [300, 100] }), move(3, 4, { along: { line: 'l', reverse: false, turn: false } }), move(5, 6, { scale: 2 })] });
    expect(motionPath(item, line, 0)).toEqual({
      points: [[100, 100], [300, 100], [300, 100], [300, 500], [300, 500]],
      ends: [[300, 100], [300, 500], [300, 500]],
    });
  });
});
