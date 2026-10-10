import { describe, expect, it } from 'vitest';
import { beginGesture, createEditorStore, endGesture } from './editorStore';
import { defaultProject } from '../model/defaults';
import { resolveItem, REST } from '../engine/resolveItem';

const fresh = () => createEditorStore(defaultProject());
const items = (store: ReturnType<typeof fresh>) => store.getState().project.items;

describe('items', () => {
  it('addItem appends, selects and centers the item on the canvas', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    expect(store.getState().selectedId).toBe(id);
    expect(items(store)).toHaveLength(1);
    const [item] = items(store);
    expect(item.x + item.width / 2).toBe(540);
    expect(item.y + item.height / 2).toBe(960);
  });

  it('addItem starts the item one in-animation before the playhead, so it is fully in at the playhead', () => {
    const store = fresh();
    store.getState().setTime(4);
    store.getState().addItem('circle');
    expect(items(store)[0].start).toBe(3.5);
    expect(store.getState().time).toBe(4);
    expect(resolveItem(items(store)[0], 4)).toEqual(REST);
  });

  it.each([10, 9.7])('addItem near the end (playhead %s) leaves the new item fully visible at the playhead', (time) => {
    const store = fresh();
    store.getState().setTime(time);
    store.getState().addItem('rect');
    expect(resolveItem(items(store)[0], store.getState().time)).toEqual(REST);
  });

  it('addItem at the very start moves the playhead to where the new item is fully in', () => {
    const store = fresh();
    store.getState().addItem('rect');
    expect(items(store)[0].start).toBe(0);
    expect(store.getState().time).toBe(0.5);
    expect(resolveItem(items(store)[0], store.getState().time)).toEqual(REST);
  });

  it('updateItem clamps timing into the project duration', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { start: -2, end: 50 });
    expect(items(store)[0]).toMatchObject({ start: 0, end: 10 });
  });

  it('updateItem keeps end at least 0.1 s after start', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { start: 6, end: 5 });
    expect(items(store)[0]).toMatchObject({ start: 6, end: 6.1 });
  });

  it('updateItem clamps opacity to 0..1', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { opacity: 3 });
    expect(items(store)[0].opacity).toBe(1);
  });

  it('re-fits text items when their text changes', () => {
    const store = fresh();
    const id = store.getState().addItem('text');
    const before = items(store)[0];
    store.getState().updateItem(id, { text: { ...before.text!, content: 'A much longer piece of text' } });
    expect(items(store)[0].width).toBeGreaterThan(before.width);
  });

  it('removeItem clears the selection of the removed item', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().removeItem(id);
    expect(items(store)).toHaveLength(0);
    expect(store.getState().selectedId).toBeNull();
  });

  it('duplicateItem inserts an offset copy above the original and selects it', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    const copyId = store.getState().duplicateItem(id)!;
    const [original, copy] = items(store);
    expect(copy.id).toBe(copyId);
    expect(copy.id).not.toBe(original.id);
    expect(copy.x).toBe(original.x + 24);
    expect(store.getState().selectedId).toBe(copyId);
  });

  it('moveLayer swaps paint order and ignores moves past either end', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('circle');
    store.getState().moveLayer(a, 'up');
    expect(items(store).map((i) => i.id)).toEqual([b, a]);
    store.getState().moveLayer(a, 'up');
    expect(items(store).map((i) => i.id)).toEqual([b, a]);
  });
  it('removeItem also removes lines and arrows connected to it', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('circle');
    const arrow = store.getState().addItem('arrow');
    store.getState().updateItem(arrow, { connect: { from: a, to: b, route: 'straight' } });
    store.getState().select(arrow);
    store.getState().removeItem(b);
    expect(items(store).map((item) => item.id)).toEqual([a]);
    expect(store.getState().selectedId).toBeNull();
  });

  it('duplicateItem names the copy after its new readable id', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    expect(store.getState().duplicateItem(id)).toBe('box2');
    expect(items(store)[1].name).toBe('box2');
  });
});

describe('project settings', () => {
  it('rounds canvas size to even numbers and clamps it to 200..3840', () => {
    const store = fresh();
    store.getState().updateProject({ width: 1081, height: 99999 });
    expect(store.getState().project).toMatchObject({ width: 1082, height: 3840 });
    store.getState().updateProject({ width: 10 });
    expect(store.getState().project.width).toBe(200);
  });

  it('ignores non-numeric sizes', () => {
    const store = fresh();
    store.getState().updateProject({ width: Number.NaN });
    expect(store.getState().project.width).toBe(1080);
  });

  it('clamps duration to 1..120 seconds', () => {
    const store = fresh();
    store.getState().updateProject({ duration: 500 });
    expect(store.getState().project.duration).toBe(120);
    store.getState().updateProject({ duration: 0 });
    expect(store.getState().project.duration).toBe(1);
  });

  it('shrinking the duration clamps items and the playhead', () => {
    const store = fresh();
    store.getState().setTime(8);
    store.getState().addItem('rect');
    store.getState().updateProject({ duration: 5 });
    expect(items(store)[0]).toMatchObject({ start: 4.9, end: 5 });
    expect(store.getState().time).toBe(5);
  });
});

describe('playhead', () => {
  it('setTime clamps to the project duration', () => {
    const store = fresh();
    store.getState().setTime(-1);
    expect(store.getState().time).toBe(0);
    store.getState().setTime(99);
    expect(store.getState().time).toBe(10);
  });
});

describe('undo/redo', () => {
  it('undoes and redoes project edits', () => {
    const store = fresh();
    store.getState().addItem('rect');
    store.temporal.getState().undo();
    expect(items(store)).toHaveLength(0);
    store.temporal.getState().redo();
    expect(items(store)).toHaveLength(1);
  });

  it('does not record playhead, playback or selection changes', () => {
    const store = fresh();
    store.getState().setTime(3);
    store.getState().setPlaying(true);
    store.getState().select(null);
    expect(store.temporal.getState().pastStates).toHaveLength(0);
  });

  it('records a gesture of many updates as a single undo step', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    const originalX = items(store)[0].x;
    const pastBefore = store.temporal.getState().pastStates.length;
    beginGesture(store);
    for (const x of [1, 2, 3]) store.getState().updateItem(id, { x });
    endGesture(store);
    expect(store.temporal.getState().pastStates).toHaveLength(pastBefore + 1);
    store.temporal.getState().undo();
    expect(items(store)[0].x).toBe(originalX);
  });

  it('records nothing for a gesture that changed nothing', () => {
    const store = fresh();
    store.getState().addItem('rect');
    const pastBefore = store.temporal.getState().pastStates.length;
    beginGesture(store);
    endGesture(store);
    expect(store.temporal.getState().pastStates).toHaveLength(pastBefore);
  });

  it('nested gestures record one undo step and keep recording paused until the outermost ends', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    const originalX = items(store)[0].x;
    const pastBefore = store.temporal.getState().pastStates.length;
    beginGesture(store); // e.g. a focused input
    store.getState().updateItem(id, { x: 1 });
    beginGesture(store); // e.g. a timeline drag started while the input is focused
    endGesture(store); // the input blurs first
    store.getState().updateItem(id, { x: 2 });
    store.getState().updateItem(id, { x: 3 });
    endGesture(store); // the drag ends
    expect(store.temporal.getState().pastStates).toHaveLength(pastBefore + 1);
    store.temporal.getState().undo();
    expect(items(store)[0].x).toBe(originalX);
  });
});
