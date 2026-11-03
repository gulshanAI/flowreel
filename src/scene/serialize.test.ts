import { describe, expect, it } from 'vitest';
import { clipValue, moveValue, serializeProject } from './serialize';
import { newClip } from '../model/sound';
import { sceneToProject } from './index';
import { sameProject } from './compare';
import { createItem, defaultLabel, linkLabel, meterLabel } from '../model/createItem';
import { newLoop } from '../engine/loop';
import { newGlow } from '../engine/glow';
import { defaultProject } from '../model/defaults';
import { newPattern, PATTERN_MOTIONS, PATTERN_TYPES, withMotion } from '../model/pattern';
import { parse } from 'yaml';
import { fitTextBox } from '../model/textFit';
import type { Item, ItemType, Project } from '../model/types';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;

function richProject(): Project {
  const project: Project = { ...defaultProject(), name: 'Index lookup', duration: 8 };
  const add = (type: ItemType, over: Partial<Item> = {}, iconName?: string): Item => {
    const created = createItem(type, { center: { x: 300, y: 400 }, time: 1, projectDuration: 8, existing: project.items, iconName, measure });
    const draft = { ...created, ...over };
    const item = type === 'text' ? fitTextBox(draft, measure) : draft;
    project.items.push(item);
    return item;
  };
  add('text', {
    text: { content: 'SQL', fontSize: 72, fontWeight: 700, color: '#ffffff', align: 'center', pill: { enabled: true, color: '#333333', padding: 20 } },
    animIn: { type: 'typewriter', duration: 0.6, easing: 'linear' },
  });
  const box = add('rect', {
    text: { ...defaultLabel(), content: 'users', fontSize: 40 },
    style: { fill: '#111111', stroke: 'transparent', strokeWidth: 3, cornerRadius: 8 },
    rotation: 15,
    opacity: 0.8,
  });
  const db = add('icon', { x: 700, y: 900, width: 120, height: 120, style: { fill: 'transparent', stroke: '#f5a524', strokeWidth: 2, cornerRadius: 0 } }, 'database');
  add('arrow', {
    link: { from: { item: box.id }, to: { item: db.id }, route: 'curve', dash: true, heads: 'both' },
    text: linkLabel('lookup'),
    animIn: { type: 'draw', duration: 0.6, easing: 'easeOut' },
  });
  add('line', { link: { from: { point: [100, 200] }, to: { point: [400, 200] }, route: 'straight', dash: false, heads: 'none' } });
  add('circle', { width: 180, height: 180, animOut: { type: 'none', duration: 0.5, easing: 'easeOut' } });
  add('rect', { loop: { ...newLoop('pulse'), duration: 0.4, repeat: 3, start: { item: 'text1', delay: 0.5 }, strength: 2 } });
  add('circle', { loop: { ...newLoop('ping'), on: 'arrivals', color: '#38bdf8' } });
  add('meter', { meter: { level: { steps: [[1, 20], [3, 80]] }, warn: true, percent: false, color: '#38bdf8' }, text: meterLabel('RAM', 32) });
  add('arrow', { link: { from: { item: box.id }, to: { point: [900, 1500] }, route: 'elbow', dash: false, heads: 'end', flow: { dots: 12, speed: 500, color: '#22c55e' } } });
  add('rect', { glow: { ...newGlow([{ item: 'text1' }, { from: 2, to: 3.5 }]), color: '#38bdf8', strength: 1.5, breathe: true, focus: true } });
  add('icon', { glow: newGlow([{ from: 0, to: null }]) }, 'server');
  add('arrow', { link: { from: { item: box.id }, to: { item: db.id }, route: 'elbow', dash: false, heads: 'end' }, glow: newGlow([{ from: 4, to: null }]) });
  return project;
}

describe('serializeProject', () => {
  it('round-trips a project through scene code', () => {
    const project = richProject();
    const back = sceneToProject(serializeProject(project), measure);
    expect(back.problems).toEqual([]);
    expect(sameProject(back.project!, project)).toBe(true);
  });

  it('writes glows compactly', () => {
    const text = serializeProject(richProject());
    expect(text).toContain('glow: [text1, 2s - 3.5s]');
    expect(text).toContain('glowColor: "#38bdf8"');
    expect(text).toContain('glowStrength: 1.5');
    expect(text).toContain('breathe: true');
    expect(text).toContain('focus: true');
    expect(text).toContain('glow: true');
    expect(text).toContain('glow: 4s');
  });

  it('writes compact, readable code', () => {
    const text = serializeProject(richProject());
    expect(text).toContain('size: 9:16');
    expect(text).toContain('length: 8');
    expect(text).toContain('- id: text1\n    text: SQL');
    expect(text).toContain('pill: "#333333"');
    expect(text).toContain('in: typewriter 0.6s linear');
    expect(text).toContain('arrow: box1 -> database1');
    expect(text).toContain('route: curve');
    expect(text).toContain('dash: true');
    expect(text).toContain('heads: both');
    expect(text).toContain('label: lookup');
    expect(text).toContain('line: [[100, 200], [400, 200]]');
    expect(text).toContain('border: none');
    expect(text).toContain('out: none');
    expect(text).toContain('meter: RAM');
    expect(text).toMatch(/level: \[("1s 20%"|1s 20%), ("3s 80%"|3s 80%)\]/);
    expect(text).toContain('warn: true');
    expect(text).toContain('percent: false');
    expect(text).toContain('color: "#38bdf8"');
    expect(text).toContain('fontSize: 32');
    expect(text).toContain('flow: 12');
    expect(text).toContain('flowSpeed: 500');
    expect(text).toContain('flowColor: "#22c55e"');
    expect(text).toContain('loop: pulse 0.4s');
    expect(text).toContain('repeat: 3');
    expect(text).toMatch(/start: text1 0\.5s/);
    expect(text).toContain('strength: 2');
    expect(text).toContain('loop: ping');
    expect(text).toContain('on: arrivals');
    expect(text).toContain('loopColor: "#38bdf8"');
    expect(text).not.toContain('every:');
  });

  it('writes a default meter and flow briefly', () => {
    const meter = createItem('meter', { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [] });
    const arrow = createItem('arrow', { center: { x: 540, y: 1400 }, time: 0, projectDuration: 10, existing: [meter] });
    const text = serializeProject({ ...defaultProject(), items: [meter, { ...arrow, link: { ...arrow.link!, flow: { dots: 5, speed: 360, color: '#f5a524' } } }] });
    expect(text).toContain('meter: Memory');
    expect(text).toContain('level: 0% -> 100%');
    expect(text).not.toMatch(/warn|percent|flowSpeed|flowColor|size: \[|fontSize/);
    expect(text).toContain('flow: 5');
  });

  it('leaves out values that match the defaults', () => {
    const box = createItem('rect', { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [] });
    const text = serializeProject({ ...defaultProject(), items: [box] });
    expect(text).not.toContain('fill');
    expect(text).not.toContain('in:');
    expect(text).toContain('box: ""');
    expect(text).toContain('at: [540, 960]');
    expect(text).toContain('time: 0 - 3');
  });
});

describe('background patterns in scene code', () => {
  const withPattern = (pattern: Project['pattern']): Project => ({ ...defaultProject(), pattern });
  const canvasOf = (project: Project) => parse(serializeProject(project)).canvas;

  it('writes a pattern at its defaults as just its type, after the background', () => {
    const code = serializeProject(withPattern(newPattern('dots')));
    expect(code).toContain('  background: "#0b0b0c"\n  pattern: dots\n  length: 10\n');
    expect(serializeProject(defaultProject())).not.toContain('pattern');
  });

  it('writes only the values that differ from the defaults, and only the ones that apply', () => {
    const grid = { ...withMotion(newPattern('grid'), 'drift'), opacity: 0.1, major: 4, speed: 30, angle: 10, every: 9, strength: 3 };
    expect(canvasOf(withPattern(grid)).pattern).toEqual({ type: 'grid', opacity: 0.1, major: 4, motion: 'drift', speed: 30 });
    expect(canvasOf(withPattern({ ...newPattern('lines'), angle: 45 })).pattern).toBe('lines');
    expect(canvasOf(withPattern(withMotion(newPattern('grid'), 'sweep'))).pattern).toEqual({ type: 'grid', motion: 'sweep' });
    expect(canvasOf(withPattern({ ...withMotion(newPattern('rings'), 'wave'), every: 5, strength: 1.5, color: '#38bdf8', fade: 'top' })).pattern).toEqual({
      type: 'rings',
      color: '#38bdf8',
      fade: 'top',
      motion: 'wave',
      every: '5s',
      strength: 1.5,
    });
  });

  it('round-trips every type and motion', () => {
    for (const type of PATTERN_TYPES) {
      for (const motion of PATTERN_MOTIONS) {
        const pattern = { ...withMotion(newPattern(type), motion), opacity: 0.125, fade: 'center' as const, spacing: 50, size: 3 };
        if (type === 'grid') pattern.major = 3;
        if (type === 'lines') pattern.angle = 30;
        if (motion === 'drift') Object.assign(pattern, { direction: 'down-left', speed: 50 });
        if (motion === 'sweep') pattern.direction = 'right';
        if (motion === 'breathe' || motion === 'wave' || motion === 'sweep') Object.assign(pattern, { every: 6.5, strength: 2 });
        const project = withPattern(pattern);
        const { project: back, problems } = sceneToProject(serializeProject(project), measure);
        expect(problems).toEqual([]);
        expect(back!.pattern).toEqual(pattern);
        expect(sameProject(back!, project)).toBe(true);
      }
    }
  });
});


describe('sounds', () => {
  const withSounds = (): Project => {
    const base = sceneToProject('items:\n  - id: title\n    text: Hi\n  - id: server\n    box: Server\n    loop: pulse\n').project!;
    return {
      ...base,
      items: [
        { ...base.items[0], sounds: { in: { source: { builtin: 'whoosh' }, volume: 1 }, out: { source: { file: 'bye.mp3' }, volume: 0.6 } } },
        { ...base.items[1], sounds: { loop: { source: { builtin: 'ding' }, volume: 1 } } },
      ],
      sounds: [
        newClip('voice1', 'voice', { file: 'intro.webm' }, 0.5),
        { ...newClip('music1', 'music', { builtin: 'riser-long' }), volume: 0.25, fadeIn: 1.5, fadeOut: 1.5, duck: false },
        { ...newClip('hit', 'effect', { builtin: 'riser' }, 7.5), trim: 0.2, length: 1.5 },
      ],
    };
  };

  it('writes sounds between the canvas and the items, leaving out each kind\'s defaults', () => {
    const text = serializeProject(withSounds());
    expect(text.indexOf('sounds:')).toBeGreaterThan(text.indexOf('canvas:'));
    expect(text.indexOf('sounds:')).toBeLessThan(text.indexOf('items:'));
    expect(text).toContain('  - id: voice1\n    voice: intro.webm\n    at: 0.5\n');
    expect(text).toContain('  - id: music1\n    music: riser-long\n    volume: 25%\n    fade: 1.5\n    duck: false\n');
    expect(text).toContain('  - id: hit\n    sound: riser\n    at: 7.5\n    trim: 0.2\n    length: 1.5\n');
    expect(text).toContain('    sound: whoosh\n    soundOut: bye.mp3 60%\n');
    expect(text).toContain('    loopSound: ding\n');
  });

  it('round-trips through scene code', () => {
    const project = withSounds();
    expect(sameProject(sceneToProject(serializeProject(project)).project!, project)).toBe(true);
  });

  it('writes fadeIn and fadeOut separately when they differ from each other', () => {
    expect(clipValue({ ...newClip('music1', 'music', { builtin: 'riser' }), fadeIn: 0, fadeOut: 3 })).toEqual({ id: 'music1', music: 'riser', fadeIn: 0, fadeOut: 3 });
  });

  it('writes no sounds list when there are none', () => {
    expect(serializeProject(defaultProject())).not.toContain('sounds:');
  });
});

describe('moves', () => {
  it('writes each move: time, where it goes, then only the targets it sets; ease only when not easeInOut', () => {
    expect(moveValue({ start: 1, end: 2.5, easing: 'easeInOut', along: { line: 'l', reverse: true, turn: true } })).toEqual({ time: '1 - 2.5', along: 'l back', turn: true });
    expect(moveValue({ start: 3, end: 3.6, easing: 'spring', to: [10.123, 20], scale: 1.2, rotation: 15, opacity: 0.5, fill: 'transparent', border: '#ffffff', color: '#000000' })).toEqual({
      time: '3 - 3.6',
      to: [10.12, 20],
      scale: 1.2,
      rotate: 15,
      opacity: 0.5,
      fill: 'none',
      border: '#ffffff',
      color: '#000000',
      ease: 'spring',
    });
  });

  it('round-trips a project with moves', () => {
    const text = `items:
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
      - time: 1 - 2
        along: l
      - time: 3 - 4
        to: [500, 900]
        ease: back
`;
    const project = sceneToProject(text).project!;
    const again = sceneToProject(serializeProject(project)).project!;
    expect(sameProject(again, project)).toBe(true);
    expect(serializeProject(project)).toContain('      - time: 1 - 2\n        along: l\n');
  });
});

describe('steps', () => {
  it('writes steps after the items, with only what differs from the defaults, and no time on items steps control', () => {
    const text = `items:
  - id: a
    box: a
  - id: b
    box: b
steps:
  - say: One
    add: a
  - id: two
    add: [b]
    hold: 4
    move:
      a: [10, 20]
      b: { scale: 1.1 }
`;
    const out = serializeProject(sceneToProject(text).project!);
    expect(out).toContain('steps:\n  - id: step1\n    say: One\n    add: [a]\n  - id: two\n    hold: 4\n    add: [b]\n    move:\n      a: [10, 20]\n      b:\n        scale: 1.1\n');
    expect(out.indexOf('steps:')).toBeGreaterThan(out.indexOf('items:'));
    expect(out).not.toMatch(/- id: a\n(?:.*\n)*?\s+time:/);
    expect(sameProject(sceneToProject(out).project!, sceneToProject(text).project!)).toBe(true);
  });
});

describe('image items', () => {
  const written = (text: string) => parse(serializeProject(sceneToProject(text).project!)).items[0];

  it('always writes the size, and image keys only when they are not the defaults', () => {
    const plain = written('items:\n  - { id: shot, image: a.png, at: [540, 960], size: [600, 300], time: 0 - 5 }\n');
    expect(plain).toMatchObject({ image: 'a.png', size: [600, 300] });
    for (const key of ['fit', 'shape', 'zoom', 'pan', 'radius', 'border', 'borderWidth', 'fill']) expect(plain).not.toHaveProperty(key);
    const styled = written('items:\n  - { id: me, image: b.jpg, at: [540, 960], size: 220, shape: circle, fit: contain, zoom: in, pan: left, border: "#ffffff", borderWidth: 4, time: 0 - 5 }\n');
    expect(styled).toMatchObject({ image: 'b.jpg', size: 220, shape: 'circle', fit: 'contain', zoom: 'in', pan: 'left', border: '#ffffff', borderWidth: 4 });
  });

  it('writes a zoom amount that is not 15%', () => {
    expect(written('items:\n  - { image: a.png, size: 100, zoom: out 40% }\n').zoom).toBe('out 40%');
  });

  it('round-trips images through scene code', () => {
    const text = 'items:\n  - { id: me, image: b.jpg, at: [540, 960], size: 220, shape: circle, zoom: in 30%, pan: down, radius: 0, time: 1 - 4 }\n';
    const once = sceneToProject(text).project!;
    const again = sceneToProject(serializeProject(once)).project!;
    expect(again.items).toEqual(once.items);
  });
});

describe('themes in scene code', () => {
  const PAPER = `canvas:
  size: 9:16
  theme: paper
items:
  - { id: card, box: Orders, at: [540, 600] }
  - { id: key, text: 10 crore rows, pill: true, at: [540, 900] }
  - { id: lifted, box: Lifted, shadow: soft, at: [540, 1200] }
`;
  const load = (text: string) => {
    const { project, problems } = sceneToProject(text, measure);
    if (!project) throw new Error(JSON.stringify(problems));
    return project;
  };

  it('writes a paper scene with only what differs from the theme', () => {
    const text = serializeProject(load(PAPER));
    expect(text).toContain('theme: paper');
    expect(text).toContain('shadow: soft');
    expect(text).toContain('pill: true');
    for (const key of ['fill:', 'background:', 'pillBorder:', 'font:']) expect(text).not.toContain(key);
  });

  it('round-trips a paper scene', () => {
    const project = load(PAPER);
    expect(sameProject(load(serializeProject(project)), project)).toBe(true);
  });

  it('writes font only on the item whose font differs from the scene font', () => {
    const text = serializeProject(load(PAPER.replace('pill: true,', 'pill: true, font: mono,')));
    expect(parse(text).items.find((item: { id: string }) => item.id === 'key').font).toBe('mono');
    expect(text.match(/font:/g)).toHaveLength(1);
  });

  it('writes an Inter item under a jakarta scene as font: inter', () => {
    const text = serializeProject(load('canvas:\n  font: jakarta\nitems:\n  - { id: a, text: Hi, font: inter }\n  - { id: b, text: Yo }\n'));
    expect(parse(text).canvas.font).toBe('jakarta');
    expect(parse(text).items.map((item: { font?: string }) => item.font)).toEqual(['inter', undefined]);
  });

  it('writes a theme mapping', () => {
    const project = load('canvas:\n  theme: { base: paper, accent: "#7c3aed" }\nitems: []\n');
    expect(parse(serializeProject(project)).canvas.theme).toEqual({ base: 'paper', accent: '#7c3aed' });
    expect(sameProject(load(serializeProject(project)), project)).toBe(true);
  });

  it('writes theme and font right after the size', () => {
    const text = serializeProject(load('canvas:\n  length: 6\n  font: mono\n  theme: paper\n  size: 1:1\nitems: []\n'));
    expect(Object.keys(parse(text).canvas)).toEqual(['size', 'theme', 'font', 'length']);
  });

  it('writes a background that differs from the theme, and a scene without a theme always writes it', () => {
    expect(parse(serializeProject(load('canvas:\n  theme: paper\n  background: "#123456"\nitems: []\n'))).canvas.background).toBe('#123456');
    expect(serializeProject(defaultProject())).toContain('  background: "#0b0b0c"\n');
  });

  it('writes a pill outline only where it differs from the theme', () => {
    const paper = parse(serializeProject(load('canvas:\n  theme: paper\nitems:\n  - { id: a, text: A, pill: true, pillBorder: none }\n  - { id: b, text: B, pill: true }\n'))).items;
    expect(paper.map((item: { pillBorder?: string }) => item.pillBorder)).toEqual(['none', undefined]);
    const dark = parse(serializeProject(load('items:\n  - { id: a, text: A, pill: true, pillBorder: "#000000" }\n  - { id: b, text: B, pill: true }\n  - { id: c, text: C, pill: true, pillBorder: none }\n'))).items;
    expect(dark.map((item: { pillBorder?: string }) => item.pillBorder)).toEqual(['#000000', undefined, undefined]);
  });

  it('writes weight 800 as extrabold', () => {
    expect(serializeProject(load('items:\n  - { id: a, text: A, fontWeight: 800 }\n'))).toContain('fontWeight: extrabold');
  });

  it("leaves out the theme's accent and pattern colours", () => {
    const text = serializeProject(
      load(`canvas:
  theme: paper
  pattern: dots
items:
  - { id: a, box: A, at: [300, 300], glow: true, loop: ping }
  - { id: b, box: B, at: [700, 300] }
  - { id: l, arrow: a -> b, flow: 3 }
  - { id: m, meter: RAM, at: [540, 900] }
`),
    );
    expect(text).toContain('pattern: dots');
    expect(text).not.toMatch(/glowColor|loopColor|flowColor|color:/);
  });
});
