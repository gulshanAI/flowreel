import { describe, expect, it } from 'vitest';
import { createItem } from '../model/createItem';
import { defaultProject } from '../model/defaults';
import type { Item, Project, Step } from '../model/types';
import { phaseDurations } from './resolveItem';
import { CAPTION_PREFIX, effectiveProject, isCaption, joinedLines, newStep, normalizeSteps, onScreenAt, stepIndexAt, stepMembership, stepSpans } from './steps';

export const step = (id: string, over: Partial<Step> = {}): Step => ({ ...newStep(id), ...over });

describe('newStep', () => {
  it('starts empty: no caption, 3 s hold, 0.8 s easeInOut transition', () => {
    expect(newStep('step1')).toEqual({ id: 'step1', say: '', hold: 3, transition: 0.8, easing: 'easeInOut', add: [], remove: [], move: {} });
  });
});

describe('stepSpans', () => {
  it('plays steps one after another, each for its hold; the last runs to the end of the video', () => {
    expect(stepSpans([step('a', { hold: 2 }), step('b', { hold: 3, transition: 0.5 }), step('c')], 20)).toEqual([
      { id: 'a', start: 0, settled: 0.8, end: 2 },
      { id: 'b', start: 2, settled: 2.5, end: 5 },
      { id: 'c', start: 5, settled: 5.8, end: 20 },
    ]);
  });

  it('lets a step pin its start; the ones after follow it', () => {
    expect(stepSpans([step('a'), step('b', { time: 10 }), step('c')], 20).map((s) => s.start)).toEqual([0, 10, 13]);
  });

  it('a step that starts after the video ends has no length', () => {
    const [, late] = stepSpans([step('a', { hold: 30 }), step('b')], 20);
    expect(late).toMatchObject({ start: 30, end: 30 });
  });
});

describe('stepMembership', () => {
  it('records the step that adds each item and the later one that removes it', () => {
    const members = stepMembership([step('a', { add: ['x', 'y'] }), step('b', { remove: ['x', 'y'], add: ['z', 'x'] }), step('c', { remove: ['y'] })]);
    expect(Object.fromEntries(members)).toEqual({ x: { add: 0, remove: 1 }, y: { add: 0, remove: 1 }, z: { add: 1 } });
  });

  it('ignores a remove in the same step as the add, or before it', () => {
    expect(Object.fromEntries(stepMembership([step('a', { remove: ['x'] }), step('b', { add: ['x'], remove: ['x'] })]))).toEqual({ x: { add: 1 } });
  });
});

describe('stepIndexAt and onScreenAt', () => {
  const spans = stepSpans([step('a'), step('b'), step('c')], 20);
  it('finds the last step that has started', () => {
    expect([-1, 0, 2.99, 3, 8, 19].map((t) => stepIndexAt(spans, t))).toEqual([undefined, 0, 0, 1, 2, 2]);
  });
  it('knows whether an item is on screen at a step', () => {
    expect([0, 1, 2].map((k) => onScreenAt({ add: 1, remove: 2 }, k))).toEqual([false, true, false]);
    expect(onScreenAt(undefined, 0)).toBe(false);
  });
});

describe('captions ids', () => {
  it('marks caption items with a prefix no real id can contain', () => {
    expect(CAPTION_PREFIX).toBe('#');
    expect(isCaption('#step2')).toBe(true);
    expect(isCaption('step2')).toBe(false);
  });
});

const box = (id: string, x = 100, y = 100): Item => ({
  ...createItem('rect', { center: { x, y }, time: 0, projectDuration: 20, existing: [] }),
  id,
  name: id,
  start: 0,
  end: 20,
});
const arrow = (id: string, from: string, to: string): Item => ({
  ...createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 20, existing: [] }),
  id,
  name: id,
  start: 0,
  end: 20,
  link: { from: { item: from }, to: { item: to }, route: 'straight', dash: false, heads: 'end' },
});
const project = (items: Item[], steps: Step[], duration = 20): Project => ({ ...defaultProject(), duration, items, steps });
const find = (p: Project, id: string) => effectiveProject(p).items.find((item) => item.id === id)!;

describe('effectiveProject', () => {
  it('returns the very same project when there are no steps', () => {
    const p = { ...defaultProject(), items: [box('a')] };
    expect(effectiveProject(p)).toBe(p);
    const empty = { ...p, steps: [] };
    expect(effectiveProject(empty)).toBe(empty);
  });

  it('times items by the steps that add and remove them (leaving with their out animation)', () => {
    const p = project([box('a'), box('b'), box('free')], [step('s1', { add: ['a'] }), step('s2', { add: ['b'] }), step('s3', { remove: ['a'] })]);
    const a = find(p, 'a');
    expect([a.start, a.end]).toEqual([0, 6 + phaseDurations(p.items[0]).outDur]);
    expect([find(p, 'b').start, find(p, 'b').end]).toEqual([3, 20]);
    expect(find(p, 'free')).toBe(p.items[2]);
  });

  it("turns step changes into moves, sorted with the item's own", () => {
    const own = { start: 0.5, end: 1, easing: 'linear' as const, scale: 2 };
    const p = project([{ ...box('a'), moves: [own] }], [step('s1', { add: ['a'] }), step('s2', { move: { a: { to: [500, 500] } }, transition: 1, easing: 'spring' })]);
    expect(find(p, 'a').moves).toEqual([own, { start: 3, end: 4, easing: 'spring', to: [500, 500] }]);
  });

  it('shows a line no step mentions while both its controlled ends are on screen', () => {
    const p = project([box('a'), box('b'), arrow('l', 'a', 'b')], [step('s1', { add: ['a'] }), step('s2', { add: ['b'] }), step('s3', { remove: ['a'] })]);
    expect([find(p, 'l').start, find(p, 'l').end]).toEqual([3, find(p, 'a').end]);
  });

  it('hides a line whose controlled ends are never on screen together', () => {
    const p = project([box('a'), box('b'), arrow('l', 'a', 'b')], [step('s1', { add: ['a'] }), step('s2', { remove: ['a'] }), step('s3', { add: ['b'] })]);
    const l = find(p, 'l');
    expect(l.end).toBe(l.start);
  });

  it('leaves a line alone when a step mentions it, or when it has no controlled ends', () => {
    const p = project([box('a'), box('b'), box('c'), arrow('l', 'a', 'b'), arrow('m', 'c', 'c')], [step('s1', { add: ['a', 'b'] }), step('s2', { add: ['l'] })]);
    expect(find(p, 'l').start).toBe(3);
    expect(find(p, 'm')).toBe(p.items[4]);
  });

  it('adds a caption per step that says something, above every other item', () => {
    const p = project([box('a')], [step('s1', { say: 'One server', add: ['a'] }), step('s2'), step('s3', { say: 'Three' })]);
    const items = effectiveProject(p).items;
    const captions = items.filter((item) => isCaption(item.id));
    expect(captions.map((c) => [c.id, c.text!.content, c.start, c.end])).toEqual([
      ['#s1', 'One server', 0, 3],
      ['#s3', 'Three', 6, 20],
    ]);
    expect(items.at(-1)!.id).toBe('#s3');
    const [first] = captions;
    expect([first.x + first.width / 2, first.y + first.height / 2]).toEqual([540, 1720]);
    expect(first.animIn).toEqual({ type: 'fade', duration: 0.3, easing: 'easeOut' });
  });

  it('styles captions from the project', () => {
    const p = { ...project([], [step('s1', { say: 'Hi' })]), captions: { at: [300, 400] as [number, number], fontSize: 60, color: '#ff0000', pill: true } };
    expect(find(p, '#s1').text).toMatchObject({ fontSize: 60, color: '#ff0000', pill: { enabled: true } });
  });

  it('ends a step change when its step ends, so a quick next change glides on from it', () => {
    const p = project([box('a')], [
      step('s1', { add: ['a'] }),
      step('s2', { hold: 0.5, transition: 1, move: { a: { to: [500, 500] } } }),
      step('s3', { move: { a: { to: [900, 900] } } }),
    ]);
    expect(find(p, 'a').moves!.map((m) => [m.start, m.end])).toEqual([
      [3, 3.5],
      [3.5, 4.3],
    ]);
  });

  it('never makes a step change shorter than the shortest move', () => {
    const p = project([box('a')], [step('s1', { add: ['a'], hold: 20 }), step('s2', { move: { a: { scale: 2 } } })]);
    expect(find(p, 'a').moves!.map((m) => [m.start, m.end])).toEqual([[20, 20.1]]);
  });

  it('is memoised per project object', () => {
    const p = project([box('a')], [step('s1', { add: ['a'] })]);
    expect(effectiveProject(p)).toBe(effectiveProject(p));
  });
});

describe('normalizeSteps', () => {
  it('drops unknown ids, second adds, early removes and changes for items not on screen; rounds values', () => {
    const p = project([box('a'), box('b')], [
      step('s1', { add: ['a', 'ghost', 'a'], move: { b: { to: [1, 2] } } }),
      step('s2', { add: ['a', 'b'], remove: ['b'], move: { a: { to: [3.333, 4] } } }),
      step('s3', { remove: ['a', 'a'], move: { a: { scale: 99 } } }),
    ]);
    expect(normalizeSteps(p).steps!.map((s) => [s.add, s.remove, s.move])).toEqual([
      [['a'], [], {}],
      [['b'], [], { a: { to: [3.33, 4] } }],
      [[], ['a'], {}],
    ]);
  });

  it('keeps holds and transitions in range, rounds them, and drops a pin before the previous start', () => {
    const p = project([], [step('s1', { hold: 0.01, transition: 0.01 }), step('s2', { time: 5.556 }), step('s3', { time: 1 })]);
    const steps = normalizeSteps(p).steps!;
    expect(steps.map((s) => [s.hold, s.transition, s.time])).toEqual([
      [0.2, 0.1, undefined],
      [3, 0.8, 5.56],
      [3, 0.8, undefined],
    ]);
    expect('time' in steps[0]).toBe(false);
  });

  it('drops along when its line is gone, and a change left empty', () => {
    const p = project([box('a')], [step('s1', { add: ['a'] }), step('s2', { move: { a: { along: { line: 'gone', reverse: false, turn: true } } } })]);
    expect(normalizeSteps(p).steps![1].move).toEqual({});
  });

  it("drops a step change that would overlap one of the item's own moves", () => {
    const own = { start: 1.5, end: 2, easing: 'linear' as const, scale: 2 };
    const p = project([{ ...box('a'), moves: [own] }, box('b')], [
      step('s1', { add: ['a', 'b'], hold: 1.5 }),
      step('s2', { move: { a: { to: [500, 500] }, b: { to: [600, 600] } } }),
      step('s3', { move: { a: { to: [700, 700] } } }),
    ]);
    expect(normalizeSteps(p).steps!.map((s) => s.move)).toEqual([{}, { b: { to: [600, 600] } }, { a: { to: [700, 700] } }]);
  });

  it('removes the steps key when no steps are left, and leaves projects without steps alone', () => {
    const plain = project([], []);
    expect('steps' in normalizeSteps(plain)).toBe(false);
    const none = { ...defaultProject() };
    expect(normalizeSteps(none)).toBe(none);
  });
});

describe('joinedLines', () => {
  it('lists the lines no step mentions that have an end steps control: the ones that join by themselves', () => {
    const p = project(
      [box('a'), box('b'), box('c'), arrow('l', 'a', 'b'), arrow('m', 'c', 'c'), arrow('n', 'a', 'c'), arrow('o', 'a', 'b')],
      [step('s1', { add: ['a', 'b'] }), step('s2', { add: ['o'] })],
    );
    expect([...joinedLines(p)]).toEqual(['l', 'n']);
    expect(joinedLines({ ...p, steps: undefined }).size).toBe(0);
  });
});

describe('themed captions', () => {
  const say = (theme?: Project['theme']): Project => ({ ...project([], [step('s1', { say: 'hello' })]), ...(theme && { theme }) });
  it('paper captions are cream on an ink pill, no outline, in the theme font', () => {
    const c = effectiveProject(say({ base: 'paper' })).items.find((i) => isCaption(i.id))!;
    expect(c.text!.pill).toMatchObject({ enabled: true, color: '#1c2116', border: 'transparent' });
    expect(c.text!.color).toBe('#f7f3ea');
    expect(c.text!.font).toBe('jakarta');
  });
  it('dark captions are unchanged', () => {
    const c = effectiveProject(say()).items.find((i) => isCaption(i.id))!;
    expect(c.text!.pill.enabled).toBe(false);
    expect(c.text!.pill.color).toBe('#2e2e33');
    expect('border' in c.text!.pill).toBe(false);
    expect('font' in c.text!).toBe(false);
  });
});
