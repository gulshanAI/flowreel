import { describe, expect, it } from 'vitest';
import { createItem } from '../model/createItem';
import { defaultProject } from '../model/defaults';
import type { Item, Project, Step } from '../model/types';
import { effectiveProject, newStep, stepEditTarget } from '../engine/steps';
import { drawContext, frameAt } from '../render/describe';
import { stepDragEdit, stepTransformEdit } from './stepEdit';

const box = (id: string): Item => ({ ...createItem('rect', { center: { x: 100, y: 100 }, time: 0, projectDuration: 20, existing: [] }), id, name: id, start: 0, end: 20 });
const step = (id: string, over: Partial<Step> = {}): Step => ({ ...newStep(id), ...over });
const project = (steps: Step[], items: Item[] = [box('a')]): Project => ({ ...defaultProject(), duration: 20, items, steps });
const name = (id: string) => `arrow ${id}`;
/** What the editor would hand the gesture: the step-aware item, its look at t, and where its node sits. */
function at(p: Project, t: number) {
  const item = effectiveProject(p).items.find((i) => i.id === 'a')!;
  const r = frameAt(item, t, drawContext(p, () => undefined));
  return { item, r, node: [item.x + item.width / 2 + r.dx, item.y + item.height / 2 + r.dy] as const };
}

describe('stepEditTarget', () => {
  const p = project([step('s1'), step('s2', { add: ['a'] }), step('s3', { move: { a: { scale: 2 } } }), step('s4', { remove: ['a'] })]);
  it('sends edits to the item in its add step, to the step later, nowhere when it is off screen', () => {
    expect(stepEditTarget(p, 'a', 1)).toEqual({ kind: 'none' });
    expect(stepEditTarget(p, 'a', 4)).toEqual({ kind: 'item' });
    expect(stepEditTarget(p, 'a', 7)).toEqual({ kind: 'step', index: 2 });
    expect(stepEditTarget(p, 'a', 10)).toEqual({ kind: 'none' });
    expect(stepEditTarget(p, 'other', 4)).toBeUndefined();
  });
  it('sends edits to the step when the add step also changes the item', () => {
    expect(stepEditTarget(project([step('s1', { add: ['a'], move: { a: { scale: 2 } } })]), 'a', 1)).toEqual({ kind: 'step', index: 0 });
  });
});

describe('stepDragEdit', () => {
  it('moves the item itself in its add step', () => {
    const p = project([step('s1', { add: ['a'] })]);
    const { item, r, node } = at(p, 1);
    expect(stepDragEdit(p, item, r, 1, node[0] + 50, node[1], name)).toEqual({ patch: { x: item.x + 50, y: item.y } });
  });

  it('records the place in the step at the playhead, and jumps to when it has settled', () => {
    const p = project([step('s1', { add: ['a'] }), step('s2')]);
    const { item, r, node } = at(p, 4);
    const edit = stepDragEdit(p, item, r, 4, node[0], node[1] + 40, name);
    expect(edit.steps![1].move).toEqual({ a: { to: [100, 140] } });
    expect(edit.jumpTo).toBe(3.8);
  });

  it('refuses to drag off a line the step travels', () => {
    const p = project([step('s1', { add: ['a', 'l'] }), step('s2', { move: { a: { along: { line: 'l', reverse: false, turn: false } } } })]);
    const { item, r, node } = at(p, 4);
    expect(stepDragEdit(p, item, r, 4, node[0] + 10, node[1], name)).toEqual({ refused: 'This step moves it along arrow l. Change it in Properties.' });
  });
});

describe('stepTransformEdit', () => {
  it('sets scale and rotation in the step at the playhead', () => {
    const p = project([step('s1', { add: ['a'] }), step('s2')]);
    const { item, r, node } = at(p, 4);
    const edit = stepTransformEdit(p, item, r, 4, { x: node[0], y: node[1], scaleX: 1.5, scaleY: 1.5, rotation: 20 }, name);
    expect(edit.steps![1].move).toEqual({ a: { scale: 1.5, rotation: 20 } });
  });
});
