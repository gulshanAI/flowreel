import { afterEach, describe, expect, it } from 'vitest';
import { setImageSizeLookup } from '../model/imageSizes';
import { patchScene } from './patch';
import { sceneToProject } from './index';
import { serializeProject } from './serialize';
import { sameProject } from './compare';
import { createItem, linkLabel } from '../model/createItem';
import { moveLink } from '../model/links';
import { newLoop } from '../engine/loop';
import { newGlow } from '../engine/glow';
import { newPattern, withMotion } from '../model/pattern';
import { newClip } from '../model/sound';
import { fitTextBox } from '../model/textFit';
import { normalizeSteps } from '../engine/steps';
import type { Item, Project } from '../model/types';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;

const SCENE = `# Index lookup
version: 1
canvas:
  size: 9:16
  length: 8
items:
  - id: title # the title
    text: Without an index
    at: [540, 360]
    in: slideUp
  - id: users
    box: users
    size: [360, 200]
    at: [320, 960]
  - id: db
    icon: database # main store
    rightOf: users
    gap: 220
  - arrow: users -> db
    after: db
`;

function load(text: string): Project {
  const { project, problems } = sceneToProject(text, measure);
  if (!project) throw new Error(JSON.stringify(problems));
  return project;
}

const edit = (project: Project, id: string, change: (item: Item) => Item): Project => ({
  ...project,
  items: project.items.map((item) => (item.id === id ? change(item) : item)),
});

const moved = (item: Item, dx: number, dy: number): Item => ({ ...item, x: item.x + dx, y: item.y + dy });

/** Patches `text` toward `want` and checks the result describes exactly `want`. */
function patched(want: Project, text = SCENE): string {
  const out = patchScene(text, want, measure);
  expect(sameProject(load(out), want)).toBe(true);
  return out;
}

describe('patchScene', () => {
  it('returns the text untouched when nothing differs', () => {
    expect(patchScene(SCENE, load(SCENE), measure)).toBe(SCENE);
  });

  it('writes a moved item as "at" and keeps comments', () => {
    const out = patched(edit(load(SCENE), 'title', (item) => moved(item, 100, 0)));
    expect(out).toContain('# Index lookup');
    expect(out).toContain('# the title');
    expect(out).toContain('at: [640, 360]');
  });

  it('turns the helper of a moved item into a fixed position', () => {
    const out = patched(edit(load(SCENE), 'db', (item) => moved(item, 0, 100)));
    expect(out).not.toContain('rightOf');
    expect(out).not.toContain('gap:');
    expect(out).toContain('at: [800, 1060]');
    expect(out).toContain('# main store');
  });

  it('pins items whose helper points at a moved item', () => {
    const out = patched(edit(load(SCENE), 'users', (item) => moved(item, 0, 140)));
    expect(out).toContain('at: [320, 1100]');
    expect(out).toContain('at: [800, 960]');
    expect(out).not.toContain('rightOf');
  });

  it('writes retimed items as "time"', () => {
    const out = patched(edit(load(SCENE), 'arrow1', (item) => ({ ...item, start: 2, end: 6 })));
    expect(out).not.toContain('after: db');
    expect(out).toContain('time: 2 - 6');
  });

  it('adds new items with explicit ids and pins generated ids', () => {
    const project = load(SCENE);
    const box = createItem('rect', { center: { x: 540, y: 1500 }, time: 0, projectDuration: 8, existing: project.items, measure });
    const out = patched({ ...project, items: [...project.items, box] });
    expect(out).toContain('- id: arrow1');
    expect(out).toContain('- id: box1');
    expect(out.indexOf('id: box1')).toBeGreaterThan(out.indexOf('id: arrow1'));
  });

  it('removes items and fixes helpers that pointed at them', () => {
    const project = load(SCENE);
    const out = patched({ ...project, items: project.items.filter((item) => item.id !== 'users' && item.id !== 'arrow1') });
    expect(out).not.toContain('id: users');
    expect(out).not.toContain('rightOf');
    expect(out).toContain('at: [800, 960]');
  });

  it('follows a new order', () => {
    const project = load(SCENE);
    const [title, ...rest] = project.items;
    const out = patched({ ...project, items: [...rest, title] });
    expect(out.indexOf('id: title')).toBeGreaterThan(out.indexOf('id: users'));
  });

  it('writes style, text and animation changes', () => {
    let project = edit(load(SCENE), 'users', (item) => ({ ...item, style: { ...item.style, fill: '#ff0000' } }));
    project = edit(project, 'title', (item) =>
      fitTextBox({ ...item, text: { ...item.text!, content: 'With an index' }, animIn: { type: 'pop', duration: 0.4, easing: 'back' } }, measure),
    );
    const out = patched(project);
    expect(out).toContain('fill: "#ff0000"');
    expect(out).toContain('text: With an index');
    expect(out).toContain('in: pop 0.4s back');
  });

  it('writes canvas changes', () => {
    const out = patched({ ...load(SCENE), background: '#101010', duration: 12 });
    expect(out).toContain('length: 12');
    expect(out).toContain('background: "#101010"');
  });

  it('adds, changes and removes a background pattern, keeping comments', () => {
    const added = patched({ ...load(SCENE), pattern: newPattern('dots') });
    expect(added).toContain('  pattern: dots\n');
    expect(added).toContain('# the title');
    expect(patched({ ...load(added), pattern: newPattern('grid') }, added)).toContain('  pattern: grid\n');
    const mapped = patched({ ...load(added), pattern: { ...newPattern('dots'), opacity: 0.3 } }, added);
    expect(mapped).toContain('  pattern:\n    type: dots\n    opacity: 0.3\n');
    const removed = patched({ ...load(mapped), pattern: undefined }, mapped);
    expect(removed).not.toContain('pattern');
    expect(removed).toContain('# the title');
  });

  it('edits a pattern mapping key by key', () => {
    const text = SCENE.replace('  length: 8\n', '  length: 8\n  pattern:\n    type: grid # faint grid\n    fade: center # keep the middle clear\n    motion: drift\n    speed: 24\n');
    const brighter = patched({ ...load(text), pattern: { ...load(text).pattern!, opacity: 0.2 } }, text);
    expect(brighter).toContain('    type: grid # faint grid\n');
    expect(brighter).toContain('    fade: center # keep the middle clear\n');
    expect(brighter).toContain('    opacity: 0.2\n');
    const waving = patched({ ...load(text), pattern: withMotion(load(text).pattern!, 'wave') }, text);
    expect(waving).toContain('    motion: wave\n');
    expect(waving).not.toContain('speed');
    expect(waving).toContain('    type: grid # faint grid\n');
    const dots = patched({ ...load(text), pattern: { ...load(text).pattern!, ...newPattern('dots'), fade: 'center', motion: 'drift' } }, text);
    expect(dots).toContain('    type: dots # faint grid\n');
  });

  it("writes explicit animations when the code's defaults would differ", () => {
    const text = SCENE.replace('items:\n', 'defaults:\n  in: pop\nitems:\n');
    const project = load(text);
    const box = createItem('rect', { center: { x: 540, y: 1500 }, time: 0, projectDuration: 8, existing: project.items, measure });
    const out = patched({ ...project, items: [...project.items, box] }, text);
    expect(out).toContain('in: fade 0.5s');
  });

  it('rewires connections and writes the look', () => {
    const out = patched(
      edit(load(SCENE), 'arrow1', (item) => ({
        ...item,
        link: { ...item.link!, from: { item: 'title', side: 'bottom' }, route: 'curve', dash: true },
        text: linkLabel('lookup'),
      })),
    );
    expect(out).toContain('arrow: title.bottom -> db');
    expect(out).toContain('route: curve');
    expect(out).toContain('dash: true');
    expect(out).toContain('label: lookup');
  });

  it('writes flow changes and removes them again', () => {
    const on = patched(edit(load(SCENE), 'arrow1', (item) => ({ ...item, link: { ...item.link!, flow: { dots: 8, speed: 360, color: '#f5a524' } } })));
    expect(on).toContain('flow: 8');
    expect(on).not.toContain('flowSpeed');
    expect(on).toContain('# main store');
    const faster = patched(edit(load(on), 'arrow1', (item) => ({ ...item, link: { ...item.link!, flow: { ...item.link!.flow!, speed: 600, color: '#22c55e' } } })), on);
    expect(faster).toContain('flowSpeed: 600');
    expect(faster).toContain('flowColor: "#22c55e"');
    const off = patched(edit(load(faster), 'arrow1', (item) => ({ ...item, link: { ...item.link!, flow: undefined } })), faster);
    expect(off).not.toMatch(/flow/);
  });

  it('writes meter changes and keeps comments', () => {
    const text = 'items:\n  - id: ram # memory\n    meter: RAM\n    level: 0% -> 90% # fills up\n';
    const out = patched(
      edit(load(text), 'ram', (item) => ({ ...item, meter: { ...item.meter!, level: { from: 0, to: 95, over: 4 }, warn: true, percent: false, color: '#38bdf8' }, text: { ...item.text!, content: 'Heap', fontSize: 34 } })),
      text,
    );
    expect(out).toContain('level: 0% -> 95% 4s # fills up');
    expect(out).toContain('id: ram # memory');
    expect(out).toContain('meter: Heap');
    expect(out).toContain('warn: true');
    expect(out).toContain('percent: false');
    expect(out).toContain('color: "#38bdf8"');
    expect(out).toContain('fontSize: 34');
    const back = patched(edit(load(out), 'ram', (item) => ({ ...item, meter: { ...item.meter!, warn: false, percent: true, color: '#f5a524' } })), out);
    expect(back).not.toMatch(/warn|percent|color/);
  });

  it('writes loop changes, keeps comments and removes defaults', () => {
    const on = patched(edit(load(SCENE), 'users', (item) => ({ ...item, loop: { ...newLoop('pulse'), repeat: 3 } })));
    expect(on).toContain('loop: pulse');
    expect(on).toContain('repeat: 3');
    expect(on).not.toContain('every:');
    expect(on).toContain('# main store');
    const slower = patched(edit(load(on), 'users', (item) => ({ ...item, loop: { ...item.loop!, every: 3, repeat: null } })), on);
    expect(slower).toContain('every: 3s');
    expect(slower).not.toContain('repeat');
    const off = patched(edit(load(slower), 'users', (item) => ({ ...item, loop: undefined })), slower);
    expect(off).not.toMatch(/loop|every|repeat/);
  });

  it('drops a loop start that pointed at a removed item', () => {
    const text = 'items:\n  - id: alarm\n    text: hot\n  - id: s # server\n    box: s\n    loop: shake\n    start: alarm 0.5s\n';
    const project = load(text);
    const removed = { ...project, items: [{ ...project.items[1], loop: { ...project.items[1].loop!, start: { delay: 0.5 } } }] };
    const out = patched(removed, text);
    expect(out).toContain('start: 0.5s');
    expect(out).toContain('id: s # server');
  });

  it('writes glow changes, keeps comments and removes defaults', () => {
    const on = patched(edit(load(SCENE), 'users', (item) => ({ ...item, glow: { ...newGlow([{ from: 1, to: 2 }]), focus: true } })));
    expect(on).toContain('glow: 1s - 2s');
    expect(on).toContain('focus: true');
    expect(on).toContain('# main store');
    const more = patched(edit(load(on), 'users', (item) => ({ ...item, glow: { ...item.glow!, windows: [...item.glow!.windows, { item: 'title' }], focus: false } })), on);
    expect(more).toContain('glow: [1s - 2s, title]');
    expect(more).not.toContain('focus');
    const off = patched(edit(load(more), 'users', (item) => ({ ...item, glow: undefined })), more);
    expect(off).not.toMatch(/glow/);
  });

  it('removes every glow and loop key when they go, even defaults written out, keeping comments', () => {
    const text = '# my scene\nitems:\n  - id: a # the api\n    box: a\n    glow: 1s - 2s\n    breathe: false\n    glowStrength: 1\n    loop: pulse\n    on: rhythm\n';
    const out = patched(edit(load(text), 'a', (item) => ({ ...item, glow: undefined, loop: undefined })), text);
    expect(out).toContain('# my scene');
    expect(out).toContain('# the api');
    expect(out).not.toMatch(/glow|breathe|loop|on:/);
  });

  it('drops glow windows that followed a removed item, keeping comments', () => {
    const text = 'items:\n  - id: cap\n    text: step\n  - id: s # server\n    box: s\n    glow: [cap, 1s - 2s]\n    focus: true\n  - id: t\n    box: t\n    glow: cap\n    glowColor: "#38bdf8"\n';
    const project = load(text);
    const [, s, t] = project.items;
    const removed = { ...project, items: [{ ...s, glow: { ...s.glow!, windows: [{ from: 1, to: 2 }] } }, { ...t, glow: undefined }] };
    const out = patched(removed, text);
    expect(out).toContain('glow: 1s - 2s');
    expect(out).toContain('id: s # server');
    expect(out).not.toContain('glowColor');
  });

  it('moves free ends', () => {
    const text = 'items:\n  - id: f\n    arrow: [[100, 1700], [400, 1700]]\n';
    const out = patched(edit(load(text), 'f', (item) => ({ ...item, link: moveLink(item.link!, 10, 0) })), text);
    expect(out).toContain('arrow: [[110, 1700], [410, 1700]]');
  });

  it('falls back to fresh code when the current code is invalid', () => {
    const project = load(SCENE);
    expect(patchScene('items: [', project, measure)).toBe(serializeProject(project));
  });

  it('falls back to fresh code instead of throwing on YAML anchors and aliases', () => {
    const anchored = 'items:\n  - id: a\n    box: A\n    fill: &accent "#f5a524"\n    at: [300, 900]\n  - id: b\n    box: B\n    fill: *accent\n    at: [700, 900]\n';
    const recolored = edit(load(anchored), 'a', (item) => ({ ...item, style: { ...item.style, fill: '#ff0000' } }));
    expect(sameProject(load(patchScene(anchored, recolored, measure)), recolored)).toBe(true);

    const aliasedItem = 'items:\n  - &x\n    box: A\n    at: [300, 900]\n  - *x\n';
    const project = load(aliasedItem);
    const box = createItem('rect', { center: { x: 540, y: 1500 }, time: 0, projectDuration: 10, existing: project.items, measure });
    const withBox = { ...project, items: [...project.items, box] };
    expect(sameProject(load(patchScene(aliasedItem, withBox, measure)), withBox)).toBe(true);
  });

  it('turns JSON input into readable block YAML when it patches it', () => {
    const json = JSON.stringify(
      { version: 1, items: [{ id: 'a', box: 'A', at: [300, 900] }, { id: 'b', text: 'B', below: 'a', fill: undefined }] },
      null,
      2,
    );
    const out = patched(edit(load(json), 'a', (item) => moved(item, 10, 0)), json);
    expect(out).not.toContain('{');
    expect(out).toContain('\n  - id: a\n    box: A\n');
    expect(out.split('\n').length).toBeGreaterThan(8);
  });
});


describe('patching sounds', () => {
  const scene = `# Sounds
canvas: { size: 9:16, length: 10 }
sounds:
  - music: riser-long # the bed
    volume: 30%
  - sound: ding # a bell
    at: 2
items:
  - id: title # the title
    text: Hi
`;
  const project = () => sceneToProject(scene).project!;

  it('changes a clip\'s volume and keeps the comments', () => {
    const p = project();
    const next = { ...p, sounds: p.sounds!.map((clip) => (clip.id === 'music1' ? { ...clip, volume: 0.5 } : clip)) };
    const text = patchScene(scene, next);
    expect(text).toContain('  - music: riser-long # the bed\n    volume: 50%\n');
    expect(text).toContain('  - sound: ding # a bell\n');
    expect(sameProject(sceneToProject(text).project!, next)).toBe(true);
  });

  it('adds a clip at the end of the list and pins the ids of the others', () => {
    const p = project();
    const next = { ...p, sounds: [...p.sounds!, newClip('voice1', 'voice', { file: 'take.webm' }, 3)] };
    const text = patchScene(scene, next);
    expect(text).toContain('  - id: voice1\n    voice: take.webm\n    at: 3\n');
    expect(sameProject(sceneToProject(text).project!, next)).toBe(true);
  });

  it('removes the sounds list with the last clip', () => {
    const text = patchScene(scene, { ...project(), sounds: undefined });
    expect(text).not.toContain('sounds:');
    expect(text).toContain('  - id: title # the title\n');
  });

  it('adds the sounds list before the items when there was none', () => {
    const plain = 'canvas: { size: 9:16, length: 10 }\nitems:\n  - id: title\n    text: Hi\n';
    const p = sceneToProject(plain).project!;
    const text = patchScene(plain, { ...p, sounds: [newClip('sound1', 'effect', { builtin: 'whoosh' }, 1)] });
    expect(text.indexOf('sounds:')).toBeLessThan(text.indexOf('items:'));
    expect(text).toContain('  - id: sound1\n    sound: whoosh\n    at: 1\n');
  });

  it('sets and removes an item sound, keeping the item\'s comment', () => {
    const p = project();
    const withSound = { ...p, items: [{ ...p.items[0], sounds: { in: { source: { builtin: 'whoosh' }, volume: 1 } } }] };
    const added = patchScene(scene, withSound);
    expect(added).toContain('  - id: title # the title\n    text: Hi\n    sound: whoosh\n');
    expect(patchScene(added, p)).not.toContain('sound: whoosh');
  });

  it('turning a voice clip into music swaps its key', () => {
    const text = 'sounds:\n  - voice: take.webm # me\nitems: []\n';
    const p = sceneToProject(text).project!;
    const next = { ...p, sounds: [{ ...p.sounds![0], kind: 'music' as const, loop: true, duck: true, volume: 0.3, fadeIn: 1, fadeOut: 2 }] };
    const patched = patchScene(text, next);
    expect(patched).not.toContain('voice:');
    expect(patched).toContain('music: take.webm # me');
    expect(sameProject(sceneToProject(patched).project!, next)).toBe(true);
  });

  it('leaves the text alone when nothing changed', () => {
    expect(patchScene(scene, project())).toBe(scene);
  });
});

describe('patching sounds that were written differently', () => {
  const editClip = (text: string, change: Partial<import('../model/types').SoundClip>) => {
    const p = sceneToProject(text).project!;
    const next = { ...p, sounds: p.sounds!.map((clip, i) => (i === 0 ? { ...clip, ...change } : clip)) };
    return { next, patched: patchScene(text, next) };
  };

  it('keeps comments when fadeIn and fadeOut were written and fadeOut goes to 0', () => {
    const text = '# keep\nsounds:\n  - sound: ding\n    fadeIn: 0.5\n    fadeOut: 0.5\nitems: []\n';
    const { next, patched } = editClip(text, { fadeOut: 0 });
    expect(patched).toContain('# keep');
    expect(sameProject(sceneToProject(patched).project!, next)).toBe(true);
  });

  it('keeps comments when fadeIn 0.5 and fadeOut 0 become a single fade', () => {
    const text = '# keep\nsounds:\n  - sound: ding\n    fadeIn: 0.5\n    fadeOut: 0\nitems: []\n';
    const { next, patched } = editClip(text, { fadeOut: 0.5 });
    expect(patched).toContain('# keep');
    expect(sameProject(sceneToProject(patched).project!, next)).toBe(true);
  });

  it('keeps comments when a music fadeOut goes back to its default', () => {
    const text = '# keep\nsounds:\n  - music: riser-long\n    fadeIn: 1\n    fadeOut: 1\nitems: []\n';
    const { next, patched } = editClip(text, { fadeOut: 2 });
    expect(patched).toContain('# keep');
    expect(sameProject(sceneToProject(patched).project!, next)).toBe(true);
  });

  it('keeps the other list\'s ids when removing an item frees one (icon vs clip)', () => {
    const text = '# keep\nsounds:\n  - music: riser-long\nitems:\n  - icon: database\n';
    const p = sceneToProject(text).project!;
    const next = { ...p, items: [] };
    const patched = patchScene(text, next);
    expect(patched).toContain('# keep');
    expect(sameProject(sceneToProject(patched).project!, next)).toBe(true);
  });

  it('keeps an item\'s id when removing a clip frees one', () => {
    const text = 'sounds:\n  - id: box1\n    sound: ding\nitems:\n  - box: A # keep\n';
    const p = sceneToProject(text).project!;
    const next = { ...p, sounds: undefined };
    const patched = patchScene(text, next);
    expect(patched).toContain('# keep');
    expect(sameProject(sceneToProject(patched).project!, next)).toBe(true);
  });

  it('renames the kind key in place, keeping other comments', () => {
    const text = 'sounds:\n  - voice: take.webm # me\n    at: 2 # two\nitems: []\n';
    const { patched } = editClip(text, { kind: 'effect' });
    expect(patched).toContain('sound: take.webm # me');
    expect(patched).toContain('at: 2 # two');
  });
});

describe('patching moves', () => {
  const TEXT = `items:
  - id: a
    box: a
    at: [200, 300]
  - id: b
    box: b
    at: [600, 300]
  - id: l
    arrow: a -> b
  - id: p
    icon: mail
    moves:
      - time: 1 - 2 # first hop
        along: l
      - time: 3 - 4 # slide
        to: [500, 900]
`;
  const withMoves = (project: Project, moves: Item['moves']) => edit(project, 'p', (item) => ({ ...item, moves }));

  it("changes only the edited move's value, keeping every comment", () => {
    const project = load(TEXT);
    const moves = project.items.find((i) => i.id === 'p')!.moves!;
    const out = patchScene(TEXT, withMoves(project, [moves[0], { ...moves[1], to: [520, 900] }]), measure);
    expect(out).toContain('- time: 1 - 2 # first hop');
    expect(out).toContain('- time: 3 - 4 # slide');
    expect(out).toContain('to: [520, 900]');
  });

  it('adds a move and keeps the comments of the others', () => {
    const project = load(TEXT);
    const moves = project.items.find((i) => i.id === 'p')!.moves!;
    const out = patchScene(TEXT, withMoves(project, [...moves, { start: 5, end: 5.6, easing: 'easeInOut', scale: 2 }]), measure);
    expect(out).toContain('# first hop');
    expect(out).toContain('# slide');
    expect(out).toContain('- time: 5 - 5.6\n        scale: 2');
  });

  it('removes the first move and the second keeps its comment', () => {
    const project = load(TEXT);
    const moves = project.items.find((i) => i.id === 'p')!.moves!;
    const out = patchScene(TEXT, withMoves(project, [moves[1]]), measure);
    expect(out).not.toContain('first hop');
    expect(out).toContain('- time: 3 - 4 # slide');
  });

  it('removes moves: altogether', () => {
    const out = patchScene(TEXT, withMoves(load(TEXT), undefined), measure);
    expect(out).not.toContain('moves:');
  });

  it('rewrites a move along a removed arrow as the project has it, keeping comments elsewhere', () => {
    const project = load(`# scene\n${TEXT}`);
    const p = project.items.find((i) => i.id === 'p')!;
    const next: Project = {
      ...project,
      items: project.items.filter((i) => i.id !== 'l').map((i) => (i.id === 'p' ? { ...p, moves: [{ start: 1, end: 2, easing: 'easeInOut', to: [500, 300] }, p.moves![1]] } : i)),
    };
    const out = patchScene(`# scene\n${TEXT}`, next, measure);
    expect(out.startsWith('# scene')).toBe(true);
    expect(out).not.toContain('along: l');
    expect(out).toContain('to: [500, 300]');
    expect(sceneToProject(out, measure).problems).toEqual([]);
  });
});

describe('patching steps', () => {
  const TEXT = `items:
  - id: a
    box: a
  - id: b
    box: b
steps:
  - say: One # the opening
    add: [a]
  - say: Two # then b
    add: [b]
    move:
      a: [10, 20] # slide a
`;

  it('edits one step key, keeping every comment', () => {
    const project = load(TEXT);
    const steps = project.steps!.map((s, i) => (i === 1 ? { ...s, hold: 5 } : s));
    // As the store has it: the video grows to fit the longer step.
    const out = patchScene(TEXT, { ...project, steps, duration: 8 }, measure);
    expect(out).toContain('say: One # the opening');
    expect(out).toContain('say: Two # then b');
    expect(out).toContain('a: [10, 20] # slide a');
    expect(out).toContain('hold: 5');
  });

  it("edits one change in a step's move, keeping the others' comments", () => {
    const project = load(TEXT);
    const steps = project.steps!.map((s, i) => (i === 1 ? { ...s, move: { a: { to: [30, 40] as [number, number] }, b: { scale: 2 } } } : s));
    const out = patchScene(TEXT, { ...project, steps }, measure);
    expect(out).toContain('a: [30, 40] # slide a');
    expect(out).toMatch(/b:\s*\n\s+scale: 2|b: \{ scale: 2 \}/);
  });

  it('adds and removes steps, keeping the comments of the others', () => {
    const project = load(TEXT);
    // The store tidies steps before patching: without step 1, step 2's change on `a` (never added) goes.
    const out = patchScene(TEXT, normalizeSteps({ ...project, steps: [project.steps![1]] }), measure);
    expect(out).not.toContain('the opening');
    expect(out).toContain('say: Two # then b');
  });

  it('never writes time on items steps control', () => {
    const project = load(TEXT);
    const items = project.items.map((item) => (item.id === 'a' ? { ...item, start: 2, end: 5, x: item.x + 10 } : item));
    const out = patchScene(TEXT, { ...project, items }, measure);
    expect(out).not.toMatch(/time:/);
    expect(sceneToProject(out, measure).problems).toEqual([]);
  });

  it('writes caption styles, adds steps to a scene without any, and drops the key with the last step', () => {
    const plain = 'items:\n  - id: a # keep\n    box: a\n';
    const base = load(plain);
    const withSteps = { ...base, steps: [{ id: 'step1', say: 'Hi', hold: 3, transition: 0.8, easing: 'easeInOut' as const, add: ['a'], remove: [], move: {} }], captions: { at: [540, 1720] as [number, number], fontSize: 50, color: '#f4f4f5', pill: false } };
    const out = patchScene(plain, withSteps, measure);
    expect(out).toContain('id: a # keep');
    expect(out).toContain('fontSize: 50');
    expect(sameProject(load(out), withSteps)).toBe(true);
    const back = patchScene(out, { ...withSteps, steps: [], captions: undefined }, measure);
    expect(back).not.toContain('steps:');
    expect(back).not.toContain('captions');
  });

  it('keeps glow lines that follow a step, and their comments', () => {
    const text = 'items:\n  - id: a # first\n    box: a\n    at: [300, 300]\n    glow: step2 # lights up\n  - id: b\n    box: b\n    at: [300, 600]\nsteps:\n  - add: a\n  - add: b\n';
    const project = load(text);
    const out = patched(edit(project, 'b', (item) => ({ ...item, y: item.y + 40 })), text);
    expect(out).toContain('glow: step2 # lights up');
    expect(out).toContain('id: a # first');
    expect(sceneToProject(out).problems).toEqual([]);
    expect(sameProject(sceneToProject(serializeProject(project)).project!, project)).toBe(true);
  });

  it('keeps a glow that follows a step when an item is removed', () => {
    const text = 'items:\n  - id: a # first\n    box: a\n    at: [300, 300]\n    glow: step2 # lights up\n  - id: b\n    box: b\n    at: [300, 600]\n  - id: c\n    box: c\n    at: [300, 900]\nsteps:\n  - add: [a, c]\n  - add: b\n';
    const project = load(text);
    const out = patched({ ...project, items: project.items.filter((item) => item.id !== 'c'), steps: project.steps!.map((s) => ({ ...s, add: s.add.filter((id) => id !== 'c') })) }, text);
    expect(out).toContain('glow: step2 # lights up');
    expect(out).toContain('id: a # first');
    expect(out).not.toContain('id: c');
  });
});

describe('image items', () => {
  const text = `items:
  # the hero shot
  - id: shot
    image: a.png
    at: [540, 960]
    size: [600, 300]
    time: 0 - 5
`;

  it('patches the picture, fit, shape, zoom, pan and border, keeping comments', () => {
    const project = sceneToProject(text).project!;
    const item = project.items[0];
    const next = { ...project, items: [{ ...item, image: { ...item.image!, file: 'b.png', fit: 'contain' as const, zoom: { direction: 'out' as const, amount: 0.15 }, pan: 'right' as const }, style: { ...item.style, strokeWidth: 2 } }] };
    const patched = patchScene(text, next);
    expect(patched).toContain('# the hero shot');
    expect(patched).toContain('image: b.png');
    expect(patched).toContain('fit: contain');
    expect(patched).toContain('zoom: out');
    expect(patched).toContain('pan: right');
    expect(patched).toContain('borderWidth: 2');
    expect(sceneToProject(patched).project!.items[0]).toEqual(next.items[0]);
  });

  it('removes image keys that go back to the defaults', () => {
    const styled = text.replace('time: 0 - 5', 'time: 0 - 5\n    fit: contain\n    pan: up');
    const project = sceneToProject(styled).project!;
    const item = project.items[0];
    const patched = patchScene(styled, { ...project, items: [{ ...item, image: { file: 'a.png', fit: 'cover', shape: 'rect' } }] });
    expect(patched).not.toMatch(/fit:|pan:/);
  });
});

describe('image items sized from My images', () => {
  const text = `items:
  - { id: shot, image: a.png, at: [500, 500], time: 0 - 5 }
  - { id: box, box: Box, at: [200, 200], size: 100, time: 0 - 5 }
`;
  afterEach(() => setImageSizeLookup(() => undefined));

  it('does not write a size for an image whose size comes from its picture', () => {
    setImageSizeLookup((file) => (file === 'a.png' ? { width: 1200, height: 600 } : undefined));
    const project = sceneToProject(text).project!;
    expect(project.items[0]).toMatchObject({ width: 600, height: 300 });
    const patched = patchScene(text, { ...project, items: project.items.map((i) => (i.id === 'box' ? { ...i, x: i.x + 50 } : i)) });
    expect(patched).not.toMatch(/shot[^\n]*size:/);
    expect(patched).not.toMatch(/image: a\.png[^\n]*size:/);
    expect(patched).not.toBe(text);
  });

  it('writes the size when the image itself is resized', () => {
    setImageSizeLookup((file) => (file === 'a.png' ? { width: 1200, height: 600 } : undefined));
    const project = sceneToProject(text).project!;
    const patched = patchScene(text, { ...project, items: project.items.map((i) => (i.id === 'shot' ? { ...i, width: 300, height: 150 } : i)) });
    expect(patched).toMatch(/image: a\.png[^\n]*size: \[300, 150\]/);
  });
});

describe('patching a themed scene', () => {
  it('keeps colour names in moves when an item is dragged', () => {
    const text = `canvas:
  theme: paper
items:
  - id: a
    box: a
    at: [200, 300]
    moves:
      - time: 1
        fill: success
`;
    const project = load(text);
    const dragged = edit(project, 'a', (item) => ({
      ...moved(item, 40, 0),
      moves: [...item.moves!, { start: 5, end: 5.6, easing: 'easeInOut', scale: 2 }],
    }));
    const out = patchScene(text, dragged, measure);
    expect(out).toContain('fill: success');
    expect(out).toContain('theme: paper');
    expect(out).not.toContain('#2f9e44');
    expect(out).toContain('- time: 5 - 5.6\n        scale: 2');
  });

  it('keeps the colour name of a move that is retimed; only its time changes', () => {
    const text = `canvas:
  theme: paper
items:
  - id: a
    box: a
    at: [200, 300]
    moves:
      - time: 1 - 2 # turns green
        fill: success
`;
    const retimed = edit(load(text), 'a', (item) => ({ ...item, moves: [{ ...item.moves![0], start: 1.5, end: 2.5 }] }));
    expect(patched(retimed, text)).toBe(text.replace('time: 1 - 2', 'time: 1.5 - 2.5'));
  });

  it("keeps the colour name of a step change when only its opacity changes", () => {
    const text = `canvas:
  theme: paper
items:
  - id: a
    box: a
    at: [200, 300]
steps:
  - add: a
  - move:
      a:
        border: danger # turns red
        opacity: 1
`;
    const project = load(text);
    const steps = project.steps!.map((s, i) => (i === 1 ? { ...s, move: { a: { ...s.move.a, opacity: 0.5 } } } : s));
    expect(patched({ ...project, steps }, text)).toBe(text.replace('opacity: 1', 'opacity: 0.5'));
  });
});

describe('patching the look of a themed scene', () => {
  const PAPER = `canvas:
  size: 9:16
  theme: paper # the light look
items:
  - id: card # orders
    box: Orders
    fill: card
    at: [540, 600]
  - id: key
    text: 10 crore rows
    color: accent
    pill: true
    at: [540, 900]
  - id: ok
    icon: check
    color: success
    at: [540, 1200]
`;
  const restyled = (id: string, change: (item: Item) => Item, text = PAPER) => patched(edit(load(text), id, change), text);
  const withText = (item: Item, text: Partial<NonNullable<Item['text']>>): Item => ({ ...item, text: { ...item.text!, ...text } });

  it('writes a shadow and removes it again', () => {
    const hard = restyled('card', (item) => ({ ...item, style: { ...item.style, shadow: 'hard' } }));
    expect(hard).toContain('shadow: hard');
    const none = restyled('card', (item) => ({ ...item, style: { ...item.style, shadow: undefined } }), hard);
    expect(none).not.toContain('shadow');
  });

  it('writes a pill outline, none, and removes it when it is the theme outline again', () => {
    const red = restyled('key', (item) => withText(item, { pill: { ...item.text!.pill, border: '#ff0000' } }));
    expect(red).toContain('pillBorder: "#ff0000"');
    const none = restyled('key', (item) => withText(item, { pill: { ...item.text!.pill, border: 'transparent' } }), red);
    expect(none).toContain('pillBorder: none');
    const back = restyled('key', (item) => withText(item, { pill: { ...item.text!.pill, border: '#1c2116' } }), none);
    expect(back).not.toContain('pillBorder');
  });

  it('writes a font, and removes it when it is the scene font again', () => {
    const mono = restyled('key', (item) => withText(item, { font: 'mono' }));
    expect(mono).toContain('font: mono');
    const back = restyled('key', (item) => withText(item, { font: 'jakarta' }), mono);
    expect(back).not.toContain('font:');
  });

  it('writes weight 800 as extrabold', () => {
    expect(restyled('key', (item) => withText(item, { fontWeight: 800 }))).toContain('fontWeight: extrabold');
  });

  it('leaves the theme and every colour name alone when an item is dragged', () => {
    const out = patchScene(PAPER, edit(load(PAPER), 'card', (item) => moved(item, 60, 0)), measure);
    expect(out).toBe(PAPER.replace('at: [540, 600]', 'at: [600, 600]'));
  });

  it("removes a meter's bar colour, a glow colour and a flow colour set back to the theme's accent", () => {
    const text = `canvas:
  theme: paper
items:
  - { id: a, box: A, at: [300, 300], glow: true, glowColor: "#000000" }
  - { id: b, box: B, at: [700, 300] }
  - { id: l, arrow: a -> b, flow: 3, flowColor: "#000000" }
  - { id: m, meter: RAM, at: [540, 900], color: "#000000" }
`;
    const project = load(text);
    const accent = '#ff6b2c';
    const want = {
      ...project,
      items: project.items.map((item) => {
        if (item.glow) return { ...item, glow: { ...item.glow, color: accent } };
        if (item.link?.flow) return { ...item, link: { ...item.link, flow: { ...item.link.flow, color: accent } } };
        if (item.meter) return { ...item, meter: { ...item.meter, color: accent } };
        return item;
      }),
    };
    expect(patched(want, text)).not.toMatch(/glowColor|flowColor|color:/);
  });

  it('writes a changed theme and font in the canvas', () => {
    const out = patched({ ...load(PAPER), theme: { base: 'paper', colors: { accent: '#7c3aed' } }, font: 'mono' }, PAPER);
    expect(out).toContain('# the light look');
    expect(out).toContain('  size: 9:16\n  theme:\n');
    expect(out).toContain('  font: mono\n');
  });
});
