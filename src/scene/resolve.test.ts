import { describe, expect, it } from 'vitest';
import { sceneToProject } from './index';
import { assignIds, resolvePattern, resolveScene, sceneIds } from './resolve';
import { readScene } from './read';
import type { Project } from '../model/types';
import { PALETTE } from '../model/defaults';
import { newPattern, withMotion } from '../model/pattern';
import { newGlow } from '../engine/glow';
import { round2 } from '../model/math';
import { phaseDurations } from '../engine/resolveItem';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const load = (yaml: string) => sceneToProject(yaml, measure);
const ok = (yaml: string): Project => {
  const { project, problems } = load(yaml);
  expect(problems).toEqual([]);
  return project!;
};
const byId = (project: Project, id: string) => project.items.find((item) => item.id === id)!;

describe('canvas', () => {
  it('fills in defaults', () => {
    expect(ok('items: []\n')).toMatchObject({ name: 'Untitled', width: 1080, height: 1920, background: '#0b0b0c', duration: 10, items: [] });
  });

  it('fills in a background pattern from its type and motion', () => {
    expect(ok('items: []\n').pattern).toBeUndefined();
    expect('pattern' in ok('canvas:\n  pattern: none\n')).toBe(false);
    expect(ok('canvas:\n  pattern: dots\n').pattern).toEqual(newPattern('dots'));
    expect(ok('canvas:\n  pattern:\n    type: grid\n    motion: sweep\n').pattern).toEqual(withMotion(newPattern('grid'), 'sweep'));
    expect(ok('canvas:\n  pattern:\n    type: grid\n    motion: sweep\n    direction: left\n    every: 6s\n    opacity: 0.2\n').pattern).toEqual({
      ...withMotion(newPattern('grid'), 'sweep'),
      direction: 'left',
      every: 6,
      opacity: 0.2,
    });
  });

  it('keeps defaults for pattern values that were left out or had problems', () => {
    expect(resolvePattern({ type: 'dots', spacing: undefined, motion: 'wave' })).toEqual(withMotion(newPattern('dots'), 'wave'));
    expect(resolvePattern(null)).toBeUndefined();
    expect(resolvePattern(undefined)).toBeUndefined();
  });

  it('reads presets and rounds odd sizes to even', () => {
    expect(ok('canvas:\n  size: 16:9\n')).toMatchObject({ width: 1920, height: 1080 });
    expect(ok('canvas:\n  size: 1081x801\n')).toMatchObject({ width: 1082, height: 802 });
  });
});

describe('placement', () => {
  it('places an item by its centre', () => {
    const p = ok('items:\n  - id: a\n    box: A\n    size: [200, 100]\n    at: [540, 960]\n');
    expect(byId(p, 'a')).toMatchObject({ x: 440, y: 910, width: 200, height: 100 });
  });

  it('puts unplaced items in the canvas centre', () => {
    const p = ok('items:\n  - id: a\n    box: A\n    size: [200, 100]\n');
    expect(byId(p, 'a')).toMatchObject({ x: 440, y: 910 });
  });

  it('places items next to each other with gaps', () => {
    const p = ok(`items:
  - id: a
    box: A
    size: [200, 100]
    at: [500, 300]
  - id: b
    box: B
    size: [100, 50]
    below: a
  - id: c
    box: C
    size: [100, 50]
    rightOf: a
    gap: 10
  - id: d
    box: D
    size: [100, 50]
    above: a
    gap: 0
  - id: e
    box: E
    size: [100, 50]
    leftOf: a
    gap: 0
`);
    expect(byId(p, 'b')).toMatchObject({ x: 450, y: 374 });
    expect(byId(p, 'c')).toMatchObject({ x: 610, y: 275 });
    expect(byId(p, 'd')).toMatchObject({ x: 450, y: 200 });
    expect(byId(p, 'e')).toMatchObject({ x: 300, y: 275 });
  });

  it('reports placement loops at their line', () => {
    const { project, problems } = load('items:\n  - id: a\n    box: A\n    below: b\n  - id: b\n    box: B\n    below: a\n');
    expect(project).toBeNull();
    expect(problems[0].message).toContain('placement loop');
    expect(problems[0].line).toBeGreaterThan(1);
  });

  it('reports unknown ids with a suggestion', () => {
    const { problems } = load('items:\n  - id: title\n    text: Hi\n  - text: Sub\n    below: tilte\n');
    expect(problems[0]).toMatchObject({ line: 5, message: 'no item with id "tilte" (did you mean "title"?)' });
  });
});

describe('ids', () => {
  it('gives items without ids readable ones that avoid explicit ids', () => {
    expect(assignIds([{ kind: 'box' }, { kind: 'box', id: 'box1' }, { kind: 'icon', icon: 'database' }])).toEqual([
      'box2',
      'box1',
      'database1',
    ]);
  });

  it('uses ids as names unless a name is given', () => {
    const p = ok('items:\n  - box: A\n  - box: B\n    name: Second box\n');
    expect(p.items.map((item) => [item.id, item.name])).toEqual([
      ['box1', 'box1'],
      ['box2', 'Second box'],
    ]);
  });
});

describe('timing', () => {
  it('resolves time ranges, after, with, delay and duration', () => {
    const p = ok(`canvas:
  length: 8
items:
  - id: a
    box: A
    time: 1 - 4
  - id: b
    box: B
    after: a
  - id: c
    box: C
    with: a
    delay: 0.2
    duration: 2
  - id: d
    box: D
`);
    expect(byId(p, 'a')).toMatchObject({ start: 1, end: 4 });
    expect(byId(p, 'b')).toMatchObject({ start: 1.5, end: 8 });
    expect(byId(p, 'c')).toMatchObject({ start: 1.2, end: 3.2 });
    expect(byId(p, 'd')).toMatchObject({ start: 0, end: 8 });
  });

  it('reports timing loops', () => {
    expect(load('items:\n  - id: a\n    box: A\n    after: b\n  - id: b\n    box: B\n    after: a\n').problems[0].message).toContain(
      'timing loop',
    );
  });
});

describe('animation', () => {
  it('applies defaults where they fit the kind', () => {
    const p = ok(`defaults:
  in: typewriter
  out: pop 0.4s back
items:
  - id: a
    box: A
  - id: t
    text: Hi
  - id: l
    line: [[0, 0], [100, 0]]
`);
    expect(byId(p, 'a').animIn).toEqual({ type: 'fade', duration: 0.5, easing: 'easeOut' });
    expect(byId(p, 'a').animOut).toEqual({ type: 'pop', duration: 0.4, easing: 'back' });
    expect(byId(p, 't').animIn).toEqual({ type: 'typewriter', duration: 0.5, easing: 'easeOut' });
    expect(byId(p, 'l').animIn.type).toBe('draw');
  });

  it("uses the item's own animation over the defaults", () => {
    const p = ok('defaults:\n  in: pop\nitems:\n  - id: a\n    box: A\n    in: slideUp 0.6s linear\n');
    expect(byId(p, 'a').animIn).toEqual({ type: 'slideUp', duration: 0.6, easing: 'linear' });
  });
});

describe('kinds and style', () => {
  it('builds text with its font and pill', () => {
    const p = ok(`items:
  - id: t
    text: SQL
    fontSize: 72
    fontWeight: bold
    color: "#ffffff"
    pill: "#333333"
    pillPadding: 20
    at: [540, 400]
`);
    const t = byId(p, 't');
    expect(t.text).toEqual({
      content: 'SQL',
      fontSize: 72,
      fontWeight: 700,
      color: '#ffffff',
      align: 'center',
      pill: { enabled: true, color: '#333333', padding: 20 },
    });
    expect(t.width).toBe(150);
    expect(t.x + t.width / 2).toBe(540);
  });

  it('uses the default pill color for pill: true', () => {
    expect(byId(ok('items:\n  - id: t\n    text: a\n    pill: true\n'), 't').text!.pill).toMatchObject({ enabled: true, color: PALETTE.pill });
  });

  it('builds boxes with labels and style', () => {
    const p = ok(`items:
  - id: b
    box: users
    fill: "#111111"
    border: none
    borderWidth: 3
    radius: 8
    color: "#eeeeee"
    fontSize: 40
  - id: e
    box: ""
`);
    expect(byId(p, 'b').style).toEqual({ fill: '#111111', stroke: 'transparent', strokeWidth: 3, cornerRadius: 8 });
    expect(byId(p, 'b').text).toMatchObject({ content: 'users', color: '#eeeeee', fontSize: 40 });
    expect(byId(p, 'e').text).toBeUndefined();
  });

  it('builds icons with color and thickness', () => {
    const p = ok('items:\n  - icon: database\n    color: "#f5a524"\n    thickness: 2\n    size: 120\n');
    expect(byId(p, 'database1')).toMatchObject({
      icon: { name: 'database' },
      width: 120,
      height: 120,
      style: { stroke: '#f5a524', strokeWidth: 2 },
    });
  });

  it('keeps free line points as free ends, straight by default', () => {
    const p = ok('items:\n  - line: [[100, 200], [400, 200]]\n');
    expect(byId(p, 'line1').link).toEqual({ from: { point: [100, 200] }, to: { point: [400, 200] }, route: 'straight', dash: false, heads: 'none' });
  });
});

describe('connectors', () => {
  it('connects two items', () => {
    const p = ok('items:\n  - id: a\n    box: A\n  - id: b\n    circle: B\n  - arrow: a -> b\n    route: elbow\n');
    expect(byId(p, 'arrow1').link).toEqual({ from: { item: 'a' }, to: { item: 'b' }, route: 'elbow', dash: false, heads: 'end' });
  });

  it('rejects unknown ends and lines as ends', () => {
    expect(load('items:\n  - id: a\n    box: A\n  - arrow: a -> nope\n').problems[0].message).toContain('no item with id "nope"');
    expect(load('items:\n  - id: a\n    box: A\n  - id: l\n    line: [[0, 0], [1, 1]]\n  - arrow: a -> l\n').problems[0].message).toContain(
      "can't connect to the line",
    );
  });

  it('reads sides, a free end, the look and a label', () => {
    const p = ok('items:\n  - id: a\n    box: A\n  - arrow: a.bottom -> [540, 1500]\n    dash: true\n    heads: both\n    label: request\n    fontSize: 32\n');
    expect(byId(p, 'arrow1').link).toEqual({ from: { item: 'a', side: 'bottom' }, to: { point: [540, 1500] }, route: 'elbow', dash: true, heads: 'both' });
    expect(byId(p, 'arrow1').text).toMatchObject({ content: 'request', fontSize: 32 });
  });
});

describe('sceneToProject', () => {
  it('reports YAML syntax errors with a line number', () => {
    const { project, problems } = load('items:\n  - text: [oops\n');
    expect(project).toBeNull();
    expect(problems[0].line).toBeGreaterThanOrEqual(2);
  });

  it('locates check problems at their line', () => {
    expect(load('items:\n  - text: Hi\n    colour: "#fff"\n').problems[0]).toMatchObject({ line: 3 });
  });

  it('explains text with an unquoted colon', () => {
    expect(load('items:\n  - text: Relational: SQL\n').problems[0].message).toContain('in quotes');
  });

  it('explains an arrow that starts at an unquoted point', () => {
    const message = load('items:\n  - id: db\n    box: db\n  - arrow: [600, 900] -> db\n').problems[0].message;
    expect(message).toContain('arrow: "[600, 900] -> db"');
  });
});

describe('resolveScene: flows and meters', () => {
  it('builds flows with defaults', () => {
    const { project } = load('items:\n  - id: a\n    box: a\n  - id: b\n    box: b\n    at: [540, 1500]\n  - arrow: a -> b\n    flow: 6\n');
    expect(project!.items[2].link!.flow).toEqual({ dots: 6, speed: 360, color: '#f5a524' });
    const off = load('items:\n  - id: a\n    box: a\n  - id: b\n    box: b\n    at: [540, 1500]\n  - arrow: a -> b\n    flow: 0\n');
    expect(off.project!.items[2].link!.flow).toBeUndefined();
  });

  it('builds a meter: label, level, bar colour, track style', () => {
    const { project, problems } = load('items:\n  - id: ram\n    meter: RAM\n    level: 72%\n    color: "#38bdf8"\n    fill: "#000000"\n    fontSize: 32\n');
    expect(problems).toEqual([]);
    const ram = project!.items[0];
    expect(ram).toMatchObject({ type: 'meter', width: 560, height: 96, x: 260, y: 912 });
    expect(ram.text).toMatchObject({ content: 'RAM', fontSize: 32, color: '#f4f4f5' });
    expect(ram.meter).toEqual({ level: { from: 72, to: 72 }, warn: false, percent: true, color: '#38bdf8' });
    expect(ram.style.fill).toBe('#000000');
    expect(load('items:\n  - meter: ""\n').project!.items[0].text).toBeUndefined();
  });

  it('places items next to a meter and connects arrows to it', () => {
    const { problems } = load('items:\n  - id: ram\n    meter: RAM\n  - id: note\n    text: full\n    below: ram\n  - arrow: note -> ram\n');
    expect(problems).toEqual([]);
  });
});

describe('resolveScene: loops', () => {
  it('builds a loop with defaults for its type', () => {
    const { project } = load('items:\n  - id: s\n    box: s\n    loop: shake\n');
    expect(project!.items[0].loop).toEqual({ type: 'shake', duration: 0.5, every: 1.5, repeat: null, start: { delay: 0 }, on: 'rhythm', strength: 1, color: '#f5a524' });
    const long = load('items:\n  - id: s\n    box: s\n    loop: pulse 2s\n').project!.items[0].loop!;
    expect(long).toMatchObject({ duration: 2, every: 2 });
  });

  it('checks the item a loop starts with', () => {
    expect(load('items:\n  - id: s\n    box: s\n    loop: shake\n    start: alrm\n  - id: alarm\n    text: hot\n').problems[0].message).toContain('did you mean "alarm"');
  });
});

describe('glow', () => {
  it('fills in the defaults and the values given', () => {
    const project = ok('items:\n  - id: cap\n    text: step one\n  - id: a\n    box: a\n    glow: [cap, 2s - 4s]\n    glowColor: "#38bdf8"\n    focus: true\n  - id: b\n    box: b\n    glow: false\n');
    expect(byId(project, 'a').glow).toEqual({ ...newGlow([{ item: 'cap' }, { from: 2, to: 4 }]), color: '#38bdf8', focus: true });
    expect(byId(project, 'b').glow).toBeUndefined();
    expect(byId(project, 'cap').glow).toBeUndefined();
  });

  it('reports windows that follow a missing item', () => {
    const { problems } = load('items:\n  - id: cap\n    text: step\n  - box: a\n    glow: capp\n');
    expect(problems.map((p) => p.message)).toEqual(['no item with id "capp" (did you mean "cap"?)']);
  });
});

describe('sceneIds', () => {
  it('numbers items first, then clips, skipping taken ids', () => {
    const ids = sceneIds({
      items: [{ kind: 'icon', icon: 'music' }, { kind: 'text', id: 'sound1' }],
      sounds: [{ kind: 'effect', source: { builtin: 'ding' } }, { kind: 'music', source: { builtin: 'riser' } }, { kind: 'voice', source: { file: 'a.webm' }, id: 'v' }],
    });
    expect(ids).toEqual({ items: ['music1', 'sound1'], sounds: ['sound2', 'music2', 'v'], steps: [] });
  });

  it('assignIds is the item half', () => {
    expect(assignIds([{ kind: 'text' }, { kind: 'text' }])).toEqual(['text1', 'text2']);
  });

  it('reports a clip id that repeats an item id', () => {
    const { problems } = load('sounds:\n  - id: a\n    sound: ding\nitems:\n  - id: a\n    text: Hi\n    sound: whoosh\n');
    expect(problems.map((p) => p.message)).toContain('id "a" is already used by an item');
  });
});

describe('moves', () => {
  const scene = (moves: unknown, extra: unknown[] = []) =>
    sceneToProject(JSON.stringify({ items: [{ id: 'a', box: 'a', at: [200, 300] }, { id: 'b', box: 'b', at: [600, 300] }, { id: 'l', arrow: 'a -> b' }, { id: 'p', icon: 'mail', moves }, ...extra] }));

  it('fills in defaults: 0.6 s without an end, easeInOut, no turn; sorted by start', () => {
    const { project, problems } = scene([{ time: 3, scale: 2 }, { time: '1 - 2', along: 'l back' }]);
    expect(problems).toEqual([]);
    expect(project!.items.find((i) => i.id === 'p')!.moves).toEqual([
      { start: 1, end: 2, easing: 'easeInOut', along: { line: 'l', reverse: true, turn: false } },
      { start: 3, end: 3.6, easing: 'easeInOut', scale: 2 },
    ]);
  });

  it('needs along to name an existing line or arrow that is not attached to the item', () => {
    expect(scene([{ time: 1, along: 'nope' }]).problems.map((p) => p.message)).toEqual(['no item with id "nope"']);
    expect(scene([{ time: 1, along: 'b' }]).problems.map((p) => p.message)).toEqual(['"b" is a box; along takes a line or arrow']);
    const own = sceneToProject(JSON.stringify({ items: [{ id: 'a', box: 'a', moves: [{ time: 1, along: 'l' }] }, { id: 'b', box: 'b' }, { id: 'l', arrow: 'a -> b' }] }));
    expect(own.problems.map((p) => p.message)).toEqual(['"a" can\'t travel along "l": that arrow is attached to it']);
  });
});

describe('steps', () => {
  const scene = (steps: unknown, canvas: Record<string, unknown> = {}) =>
    sceneToProject(JSON.stringify({ canvas, items: [{ id: 'a', box: 'a' }, { id: 'b', box: 'b' }, { id: 'l', arrow: 'a -> b' }, { id: 'p', icon: 'mail' }], steps }));

  it('builds steps with defaults and ids, and sizes the video to them', () => {
    const { project, problems } = scene([{ say: 'One', add: ['a'] }, { id: 'two', add: 'b', hold: 4, move: { a: [10, 20] } }]);
    expect(problems).toEqual([]);
    expect(project!.steps).toEqual([
      { id: 'step1', say: 'One', hold: 3, transition: 0.8, easing: 'easeInOut', add: ['a'], remove: [], move: {} },
      { id: 'two', say: '', hold: 4, transition: 0.8, easing: 'easeInOut', add: ['b'], remove: [], move: { a: { to: [10, 20] } } },
    ]);
    expect(project!.duration).toBe(7);
  });

  it('ends the video when the last hold ends, to the hundredth', () => {
    expect(scene([{ add: ['a'] }, { hold: 4.5 }]).project!.duration).toBe(7.5);
  });

  it('keeps an explicit length', () => {
    expect(scene([{ add: ['a'] }], { length: 12 }).project!.duration).toBe(12);
  });

  it('grows a length shorter than the steps to fit them', () => {
    expect(scene([{ add: ['a'] }, { hold: 4 }, { hold: 2 }], { length: 5 }).project!.duration).toBe(9);
  });

  it('times after and with by the steps when they point at an item steps control', () => {
    const text = JSON.stringify({
      items: [
        { id: 'a', box: 'a', at: [300, 300] },
        { id: 'b', box: 'b', at: [300, 600], in: 'fade 0.5s' },
        { id: 'x', text: 'After b', after: 'b' },
        { id: 'y', text: 'With b', with: 'b', delay: 0.5 },
        { id: 'z', text: 'After a', after: 'a' },
      ],
      steps: [{ add: 'a' }, { add: 'b', hold: 4 }],
    });
    const p = ok(text);
    expect(byId(p, 'x').start).toBe(3.5);
    expect(byId(p, 'y').start).toBe(3.5);
    expect(byId(p, 'z').start).toBe(round2(phaseDurations(byId(p, 'a')).inDur));
  });

  it('needs ids that exist, along on a line, and step ids that no item uses', () => {
    expect(scene([{ add: ['ghost'] }]).problems.map((p) => p.message)).toEqual(['no item with id "ghost"']);
    expect(scene([{ add: ['a', 'p'] }, { move: { p: { along: 'b' } } }]).problems.map((p) => p.message)).toEqual(['"b" is a box; along takes a line or arrow']);
    expect(scene([{ id: 'a' }]).problems.map((p) => p.message)).toEqual(['id "a" is already used by an item']);
  });

  it("refuses a step change that overlaps the item's own move", () => {
    const read = readScene({ items: [{ id: 'a', box: 'a', moves: [{ time: '3.2 - 4', scale: 2 }] }], steps: [{ add: 'a' }, { move: { a: { scale: 1.5 } } }] });
    expect(read.problems).toEqual([]);
    const { problems } = resolveScene(read.scene);
    expect(problems.map((p) => `${p.path.join('.')}: ${p.message}`)).toEqual(['steps.1.move.a: this change (3s - 3.8s) overlaps a move of "a" (3.2s - 4s)']);
  });

  it('reads caption styles over the defaults', () => {
    const { project } = scene([{ say: 'Hi' }], { captions: { fontSize: 50 } });
    expect(project!.captions).toEqual({ at: [540, 1720], fontSize: 50, color: PALETTE.text, pill: false });
  });

  it('lets glow and loop start follow a step, from the list or generated', () => {
    const text = 'items:\n  - id: a\n    box: a\n    at: [300, 300]\n    glow: step2\n  - id: b\n    box: b\n    at: [300, 600]\n    loop: pulse\n    start: step2\nsteps:\n  - add: a\n  - add: b\n';
    const { project, problems } = load(text);
    expect(problems).toEqual([]);
    expect(project!.items[0].glow!.windows).toEqual([{ item: 'step2' }]);
    expect(load('items:\n  - id: a\n    box: a\n    glow: step9\nsteps:\n  - add: a\n').problems.length).toBeGreaterThan(0);
  });
});

describe('image items', () => {
  const project = (text: string, sizes?: Record<string, [number, number]>) =>
    sceneToProject(text, undefined, (file) => (sizes?.[file] ? { width: sizes[file][0], height: sizes[file][1] } : undefined)).project!;

  it('gives an image its picture shape fitted in 600×600, or 600×600 when the picture is unknown', () => {
    expect(project('items:\n  - { image: a.png, at: [500, 500] }', { 'a.png': [1200, 600] }).items[0]).toMatchObject({ width: 600, height: 300, x: 200, y: 350 });
    expect(project('items:\n  - { image: a.png, at: [500, 500] }').items[0]).toMatchObject({ width: 600, height: 600 });
  });

  it('keeps a written size, and squares a circle to its shorter side', () => {
    expect(project('items:\n  - { image: a.png, size: [300, 200] }', { 'a.png': [1200, 600] }).items[0]).toMatchObject({ width: 300, height: 200 });
    expect(project('items:\n  - { image: a.png, shape: circle }', { 'a.png': [1200, 600] }).items[0]).toMatchObject({ width: 300, height: 300 });
  });

  it('builds the image and its style', () => {
    const item = project('items:\n  - { image: a.png, fit: contain, shape: rect, radius: 12, fill: "#111111", border: "#ffffff", borderWidth: 3, zoom: in 30%, pan: up }').items[0];
    expect(item.image).toEqual({ file: 'a.png', fit: 'contain', shape: 'rect', zoom: { direction: 'in', amount: 0.3 }, pan: 'up' });
    expect(item.style).toEqual({ fill: '#111111', stroke: '#ffffff', strokeWidth: 3, cornerRadius: 12 });
  });
});

describe('themed scenes', () => {
  const proj = (yaml: string): Project => {
    const r = sceneToProject(yaml);
    expect(r.problems).toEqual([]);
    return r.project!;
  };
  const paper = 'canvas: { theme: paper }\n';

  it('paper colours items, labels, lines and the background', () => {
    const p = proj(`${paper}items:\n  - { box: a }\n  - { text: hi, pill: true }\n  - { arrow: [[0, 0], [10, 0]] }\n`);
    expect(p.background).toBe('#f7f3ea');
    expect(p.theme).toEqual({ base: 'paper' });
    expect(p.items[0].style).toMatchObject({ fill: '#ffffff', stroke: '#1c2116' });
    expect(p.items[1].text!.pill).toMatchObject({ color: '#d8f35c', border: '#1c2116' });
    expect(p.items[1].text!.font).toBe('jakarta');
    expect(p.items[2].style.stroke).toBe('#1c2116');
  });

  it('accents come from the theme: glow, loop, flow, meter', () => {
    const p = proj(`${paper}items:\n  - { id: a, box: A, at: [100, 100], glow: [2s - 4s], loop: ping }\n  - { id: b, box: B, at: [300, 100] }\n  - { arrow: a -> b, flow: 3 }\n  - { meter: m }\n`);
    expect(p.items[0].glow!.color).toBe('#ff6b2c');
    expect(p.items[0].loop!.color).toBe('#ff6b2c');
    expect(p.items[2].link!.flow!.color).toBe('#ff6b2c');
    expect(p.items[3].meter!.color).toBe('#ff6b2c');
    expect(p.items[3].style.fill).toBe('#ffffff');
  });

  it('pattern colour follows the theme', () => {
    expect(proj('canvas: { theme: paper, pattern: dots }\nitems: []\n').pattern!.color).toBe('#1c2116');
    expect(proj('canvas: { pattern: dots }\nitems: []\n').pattern!.color).toBe('#ffffff');
    expect(resolvePattern({ type: 'dots' })!.color).toBe('#ffffff');
  });

  it('canvas font applies to text and labels; an item font wins', () => {
    const p = proj('canvas: { font: mono }\nitems:\n  - { text: hi }\n  - { box: x }\n  - { text: yo, font: inter }\n');
    expect(p.font).toBe('mono');
    expect(p.items[0].text!.font).toBe('mono');
    expect(p.items[1].text!.font).toBe('mono');
    expect('font' in p.items[2].text!).toBe(false);
  });

  it('shadow and pillBorder', () => {
    const p = proj(`${paper}items:\n  - { box: a, shadow: soft }\n  - { box: b, shadow: none }\n  - { text: t, pill: true, pillBorder: none }\n`);
    expect(p.items[0].style.shadow).toBe('soft');
    expect('shadow' in p.items[1].style).toBe(false);
    expect(p.items[2].text!.pill.border).toBe('transparent');
  });

  it('an unthemed scene has no theme or font keys', () => {
    const p = proj('items:\n  - { box: a }\n');
    expect('theme' in p).toBe(false);
    expect('font' in p).toBe(false);
  });
});
