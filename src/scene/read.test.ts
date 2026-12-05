import { describe, expect, it } from 'vitest';
import { parse as parseYamlText } from 'yaml';
import { readMoveValue, readScene } from './read';
import { sceneToProject } from './index';

const read = (value: unknown) => readScene(value);
const messages = (value: unknown) => read(value).problems.map((p) => p.message);
const item = (raw: Record<string, unknown>) => read({ items: [raw] }).scene.items[0];

describe('readScene: top level', () => {
  it('reads a minimal scene with defaults', () => {
    const { scene, problems } = read({ items: [{ text: 'Hi' }] });
    expect(problems).toEqual([]);
    expect(scene.canvas).toEqual({ width: 1080, height: 1920 });
    expect(scene.items[0]).toEqual({ kind: 'text', label: 'Hi' });
  });

  it('reads canvas presets, sizes and lengths', () => {
    expect(read({ canvas: { size: '16:9' } }).scene.canvas).toMatchObject({ width: 1920, height: 1080 });
    expect(read({ canvas: { size: '1200x800', length: 6 } }).scene.canvas).toMatchObject({ width: 1200, height: 800, length: 6 });
    expect(read({ canvas: { size: [1000, 1000] } }).scene.canvas).toMatchObject({ width: 1000, height: 1000 });
  });

  it('rejects impossible canvas sizes and lengths', () => {
    expect(read({ canvas: { size: 'big' } }).problems[0].path).toEqual(['canvas', 'size']);
    expect(messages({ canvas: { size: [10, 10] } })[0]).toContain('between 200 and 3840');
    expect(messages({ canvas: { length: 500 } })[0]).toContain('between 1 and 120');
  });

  it('explains an empty scene', () => {
    expect(messages(null)[0]).toContain('empty');
  });

  it('points at unknown top-level keys with a suggestion', () => {
    expect(read({ itmes: [] }).problems[0]).toEqual({ path: ['itmes'], message: 'unknown key "itmes" (did you mean "items"?)' });
  });
});

describe('readScene: items', () => {
  it('needs exactly one kind', () => {
    expect(messages({ items: [{ at: [0, 0] }] })[0]).toContain('needs one of');
    expect(messages({ items: [{ text: 'a', box: 'b' }] })[0]).toContain('can\'t be both "text" and "box"');
  });

  it('suggests a fix for misspelt keys', () => {
    expect(read({ items: [{ text: 'a', colour: '#fff' }] }).problems[0]).toEqual({
      path: ['items', 0, 'colour'],
      message: 'unknown key "colour" (did you mean "color"?)',
    });
  });

  it('says when a key belongs to another kind', () => {
    expect(messages({ items: [{ text: 'a', radius: 4 }] })[0]).toBe('"radius" doesn\'t apply to text items');
  });

  it('turns numbers into text', () => {
    expect(item({ text: 1970 }).label).toBe('1970');
  });

  it('treats an empty box value as "no label"', () => {
    expect(item({ box: '' }).label).toBeNull();
    expect(item({ box: null }).label).toBeNull();
  });

  it('checks icon names against the icons Flowreel has', () => {
    expect(messages({ items: [{ icon: 'databse' }] })[0]).toContain('did you mean "database"');
    const unknown = messages({ items: [{ icon: 'redis-cache' }] })[0];
    expect(unknown).toContain('unknown icon "redis-cache"');
    expect(unknown).toContain('database-zap');
    expect(unknown).toContain('Icon names');
    expect(unknown).not.toContain('lucide.dev');
    expect(messages({ items: [{ icon: 'kafka' }] })[0]).toBe('unknown icon "kafka"; use a name from the Icon names list in the Flowreel skill (SKILL.md)');
  });

  it('reads older Lucide icon names as their current names', () => {
    expect(read({ items: [{ icon: 'alert-triangle' }] })).toEqual({ scene: expect.anything(), problems: [] });
    expect(item({ icon: 'alert-triangle' }).icon).toBe('triangle-alert');
    expect(item({ icon: 'home' }).icon).toBe('house');
  });

  it('reads lines between items, sides and points', () => {
    expect(item({ arrow: 'users -> db' }).link).toEqual({ from: { item: 'users' }, to: { item: 'db' } });
    expect(item({ arrow: 'users.right -> db.left' }).link).toEqual({ from: { item: 'users', side: 'right' }, to: { item: 'db', side: 'left' } });
    expect(item({ arrow: 'users -> [600, 900]' }).link).toEqual({ from: { item: 'users' }, to: { point: [600, 900] } });
    expect(item({ line: [[0, 0], [100, 50]] }).link).toEqual({ from: { point: [0, 0] }, to: { point: [100, 50] } });
  });

  it('rejects broken line ends', () => {
    expect(messages({ items: [{ arrow: 'a -> a' }] })[0]).toContain('itself');
    expect(messages({ items: [{ arrow: 'nonsense' }] })[0]).toContain('"a -> b"');
    expect(messages({ items: [{ arrow: 'a.rigth -> b' }] })[0]).toContain('did you mean "right"');
    expect(messages({ items: [{ arrow: 'a -> 12 34' }] })[0]).toContain('is not an item id');
  });

  it('reads route, dash, heads and label', () => {
    expect(item({ arrow: 'a -> b', route: 'curve', dash: true, heads: 'both', label: 'HTTPS' })).toMatchObject({
      route: 'curve',
      dash: true,
      heads: 'both',
      label: 'HTTPS',
    });
    expect(messages({ items: [{ arrow: 'a -> b', heads: 'tail' }] })[0]).toContain('unknown heads');
    expect(messages({ items: [{ text: 'a', label: 'x' }] })[0]).toBe('"label" doesn\'t apply to text items');
  });

  it('rejects duplicate ids', () => {
    expect(messages({ items: [{ id: 'a', text: 'x' }, { id: 'a', text: 'y' }] })[0]).toContain('already used by item 1');
  });
});

describe('readScene: placement', () => {
  it('reads a helper with the default gap', () => {
    expect(item({ text: 'a', below: 'title' }).place).toEqual({ dir: 'below', ref: 'title', gap: 24 });
  });

  it('allows only one way of placing an item', () => {
    expect(messages({ items: [{ text: 'a', below: 'x', rightOf: 'y' }] })[0]).toContain('only one of');
    expect(messages({ items: [{ text: 'a', at: [0, 0], below: 'x' }] })[0]).toContain('either "at" or "below"');
    expect(messages({ items: [{ text: 'a', gap: 10 }] })[0]).toContain('gap only works with');
  });

  it('reads sizes as pairs or squares', () => {
    expect(item({ box: 'a', size: 160 }).size).toEqual([160, 160]);
    expect(item({ box: 'a', size: [360, 200] }).size).toEqual([360, 200]);
  });
});

describe('readScene: timing and animation', () => {
  it('reads time ranges in several forms', () => {
    expect(item({ text: 'a', time: '0.4 - 3' }).time).toEqual({ start: 0.4, end: 3 });
    expect(item({ text: 'a', time: '2 -' }).time).toEqual({ start: 2 });
    expect(item({ text: 'a', time: 2 }).time).toEqual({ start: 2 });
    expect(item({ text: 'a', time: [1, 4] }).time).toEqual({ start: 1, end: 4 });
  });

  it('rejects backwards ranges and mixed timing', () => {
    expect(messages({ items: [{ text: 'a', time: '3 - 1' }] })[0]).toContain('after the start');
    expect(messages({ items: [{ text: 'a', time: 1, after: 'b' }] })[0]).toContain('either "time" or "after"');
    expect(messages({ items: [{ text: 'a', after: 'b', with: 'c' }] })[0]).toContain('either "after" or "with"');
  });

  it('reads animation strings and objects', () => {
    expect(item({ text: 'a', in: 'pop 0.5s back' }).in).toEqual({ type: 'pop', duration: 0.5, easing: 'back' });
    expect(item({ text: 'a', out: 'fade 300ms' }).out).toEqual({ type: 'fade', duration: 0.3 });
    expect(item({ text: 'a', in: { type: 'slideUp', duration: 0.6 } }).in).toEqual({ type: 'slideUp', duration: 0.6 });
  });

  it('rejects animations that do not fit', () => {
    expect(messages({ items: [{ text: 'a', in: 'fdae' }] })[0]).toContain('did you mean "fade"');
    expect(messages({ items: [{ box: 'a', in: 'typewriter' }] })[0]).toBe('typewriter only works on text');
    expect(messages({ items: [{ arrow: 'a -> b', out: 'draw' }] })[0]).toBe('draw only works as an "in" animation');
    expect(messages({ items: [{ text: 'a', in: 'fade slowly' }] })[0]).toContain('"slowly" is not a duration');
  });
});

describe('readScene: style', () => {
  it('normalizes colors', () => {
    expect(item({ box: 'a', fill: '#FFF' }).fill).toBe('#ffffff');
    expect(item({ box: 'a', fill: 'none' }).fill).toBe('transparent');
  });

  it('explains unquoted hex colors', () => {
    expect(messages({ items: [{ box: 'a', fill: null }] })[0]).toContain('quote hex colors');
    expect(messages({ items: [{ box: 'a', fill: 'red' }] })[0]).toContain('not a color');
  });

  it('reads font weights by name or number', () => {
    expect(item({ text: 'a', fontWeight: 'bold' }).fontWeight).toBe(700);
    expect(item({ text: 'a', fontWeight: 500 }).fontWeight).toBe(500);
  });

  it('reads pills as on/off or a color', () => {
    expect(item({ text: 'a', pill: true }).pill).toBe(true);
    expect(item({ text: 'a', pill: '#333' }).pill).toBe('#333333');
  });
});

describe('readScene: flows and meters', () => {
  it('reads a flowing arrow', () => {
    expect(item({ arrow: 'a -> b', flow: 8, flowSpeed: 300, flowColor: '#38BDF8' })).toMatchObject({ flow: 8, flowSpeed: 300, flowColor: '#38bdf8' });
  });

  it('rejects odd flows', () => {
    expect(messages({ items: [{ arrow: 'a -> b', flow: 2.5 }] })[0]).toContain('whole number');
    expect(messages({ items: [{ arrow: 'a -> b', flow: 80 }] })[0]).toContain('between 0 and 50');
    expect(messages({ items: [{ arrow: 'a -> b', flowSpeed: 300 }] })[0]).toBe('flowSpeed only works with flow');
    expect(messages({ items: [{ box: 'a', flow: 3 }] })[0]).toContain(`doesn't apply to box items`);
  });

  it('reads a meter with its level and switches', () => {
    expect(item({ meter: 'RAM', level: '0% -> 90% 4s', warn: true, percent: false, color: '#38bdf8' })).toMatchObject({
      kind: 'meter',
      label: 'RAM',
      level: { from: 0, to: 90, over: 4 },
      warn: true,
      percent: false,
      color: '#38bdf8',
    });
    expect(item({ meter: '' }).label).toBeNull();
    expect(item({ meter: 'RAM', level: ['1s 20%', '3s 55%'] }).level).toEqual({ steps: [[1, 20], [3, 55]] });
  });

  it('explains a bad level or switch', () => {
    expect(messages({ items: [{ meter: 'RAM', level: 'lots' }] })[0]).toContain('use a level like 0% -> 90%');
    expect(messages({ items: [{ meter: 'RAM', warn: 'yes' }] })[0]).toContain('expected true or false');
    expect(messages({ items: [{ meter: 'RAM', level: 50, radius: 4 }] })[0]).toContain(`doesn't apply to meter items`);
  });
});

describe('readScene: loops', () => {
  it('reads a loop with its timing', () => {
    expect(item({ box: 'a', loop: 'pulse 0.4s', every: '1.5s', repeat: 3, start: 'alarm 0.5s', strength: 2, loopColor: '#38BDF8' })).toMatchObject({
      loop: { type: 'pulse', duration: 0.4 },
      every: 1.5,
      repeat: 3,
      start: { item: 'alarm', delay: 0.5 },
      strength: 2,
      loopColor: '#38bdf8',
    });
    expect(item({ box: 'a', loop: 'ping', on: 'arrivals', repeat: 'forever', start: '2s' })).toMatchObject({ loop: { type: 'ping' }, on: 'arrivals', repeat: null, start: { delay: 2 } });
    expect(item({ box: 'a', loop: 'spin', start: 1.5 }).start).toEqual({ delay: 1.5 });
  });

  it('explains loop mistakes', () => {
    expect(messages({ items: [{ box: 'a', loop: 'puls' }] })[0]).toContain('did you mean "pulse"');
    expect(messages({ items: [{ box: 'a', every: '2s' }] })[0]).toBe('every only works with loop');
    expect(messages({ items: [{ box: 'a', loop: 'pulse 1s', every: '0.5s' }] })[0]).toBe("every must be at least the loop's length (1s)");
    expect(messages({ items: [{ box: 'a', loop: 'pulse', on: 'arrivals', every: '2s' }] })[0]).toBe("every doesn't apply with on: arrivals");
    expect(messages({ items: [{ box: 'a', loop: 'pulse', repeat: 2.5 }] })[0]).toContain('whole number');
    expect(messages({ items: [{ box: 'a', loop: 'pulse', on: 'arrival' }] })[0]).toContain('did you mean "arrivals"');
    expect(messages({ items: [{ box: 'a', loop: 'pulse', strength: 9 }] })[0]).toContain('between 0.1 and 5');
    expect(messages({ items: [{ box: 'a', loop: 'pulse', start: '-' }] })[0]).toContain('a time like 2s or an item id');
    expect(messages({ items: [{ arrow: 'a -> b', loop: 'pulse' }] })[0]).toContain(`doesn't apply to arrow items`);
  });
});

describe('readScene: background patterns', () => {
  const pattern = (value: unknown) => read({ canvas: { pattern: value } });
  const problem = (value: unknown) => pattern(value).problems[0];

  it('reads a type name, none, or a mapping', () => {
    expect(pattern('dots')).toEqual({ scene: expect.objectContaining({ canvas: { width: 1080, height: 1920, pattern: { type: 'dots' } } }), problems: [] });
    expect(pattern('none').scene.canvas.pattern).toBeNull();
    const full = pattern({
      type: 'grid',
      color: '#38BDF8',
      opacity: 0.1,
      spacing: 80,
      size: 2,
      major: 4,
      fade: 'center',
      motion: 'sweep',
      direction: 'left',
      every: '6s',
      strength: 2,
    });
    expect(full.problems).toEqual([]);
    expect(full.scene.canvas.pattern).toEqual({ type: 'grid', color: '#38bdf8', opacity: 0.1, spacing: 80, size: 2, major: 4, fade: 'center', motion: 'sweep', direction: 'left', every: 6, strength: 2 });
    expect(pattern({ type: 'lines', angle: 30, motion: 'drift', speed: 40 }).scene.canvas.pattern).toEqual({ type: 'lines', angle: 30, motion: 'drift', speed: 40 });
  });

  it('suggests a type, and needs one in a mapping', () => {
    expect(problem('dotz')).toEqual({ path: ['canvas', 'pattern'], message: expect.stringContaining('unknown pattern "dotz" (did you mean "dots"?)') });
    expect(problem({ opacity: 0.1 })).toEqual({ path: ['canvas', 'pattern'], message: expect.stringContaining('a pattern needs a type') });
    expect(problem(12).message).toContain('expected a pattern like "dots"');
    expect(problem({ type: 'grid', fade: 'middle' }).path).toEqual(['canvas', 'pattern', 'fade']);
    expect(problem({ type: 'grid', motion: 'drfit' }).message).toContain('did you mean "drift"');
    expect(problem({ type: 'grid', motion: 'drift', direction: 'north' }).message).toContain('unknown direction');
    expect(problem({ type: 'grid', spacng: 40 })).toEqual({ path: ['canvas', 'pattern', 'spacng'], message: 'unknown key "spacng" (did you mean "spacing"?)' });
  });

  it('refuses settings that the type or motion does not use', () => {
    expect(problem({ type: 'grid', angle: 30 })).toEqual({ path: ['canvas', 'pattern', 'angle'], message: 'angle only works with type: lines' });
    expect(problem({ type: 'dots', major: 4 }).message).toBe('major only works with type: grid');
    expect(problem({ type: 'dots', motion: 'breathe', speed: 40 }).message).toBe('speed only works with motion: drift');
    expect(problem({ type: 'dots', motion: 'wave', direction: 'up' }).message).toBe('direction only works with motion: drift or sweep');
    expect(problem({ type: 'dots', motion: 'drift', every: 3 }).message).toBe('every only works with motion: breathe, wave or sweep');
    expect(problem({ type: 'dots', strength: 2 }).message).toBe('strength only works with motion: breathe, wave or sweep');
  });

  it('checks ranges', () => {
    expect(problem({ type: 'dots', spacing: 8 }).message).toBe('must be between 16 and 400');
    expect(problem({ type: 'dots', opacity: 2 }).message).toBe('must be between 0 and 1');
    expect(problem({ type: 'dots', size: 0 }).message).toBe('must be between 0.5 and 20');
    expect(problem({ type: 'grid', major: 2.5 }).message).toBe('major is a whole number of cells from 0 to 20, got 2.5');
    expect(problem({ type: 'lines', angle: 200 }).message).toBe('must be between 0 and 180');
    expect(problem({ type: 'dots', motion: 'drift', speed: 0 }).message).toBe('must be between 1 and 500');
    expect(problem({ type: 'dots', motion: 'wave', every: '0.2s' }).message).toBe('must be between 0.5 and 60');
    expect(problem({ type: 'dots', motion: 'wave', strength: 9 }).message).toBe('must be between 0.1 and 5');
    expect(problem({ type: 'dots', color: 'blue' }).message).toContain('is not a color');
  });
});

describe('readScene: glow', () => {
  it('reads windows as times, ranges, ids, lists and true', () => {
    expect(item({ box: 'a', glow: '3s - 5s' }).glow).toEqual([{ from: 3, to: 5 }]);
    expect(item({ box: 'a', glow: '500ms to 2s' }).glow).toEqual([{ from: 0.5, to: 2 }]);
    expect(item({ box: 'a', glow: '3 - 5' }).glow).toEqual([{ from: 3, to: 5 }]);
    expect(item({ box: 'a', glow: '3s' }).glow).toEqual([{ from: 3, to: null }]);
    expect(item({ box: 'a', glow: 3 }).glow).toEqual([{ from: 3, to: null }]);
    expect(item({ box: 'a', glow: 'step-2' }).glow).toEqual([{ item: 'step-2' }]);
    expect(item({ box: 'a', glow: true }).glow).toEqual([{ from: 0, to: null }]);
    expect(item({ box: 'a', glow: false }).glow).toBeNull();
    expect(item({ arrow: 'a -> b', glow: ['2s - 4s', 'step', 8] }).glow).toEqual([{ from: 2, to: 4 }, { item: 'step' }, { from: 8, to: null }]);
  });

  it('reads the look and the spotlight', () => {
    expect(item({ icon: 'database', glow: true, glowColor: '#38BDF8', glowStrength: 1.5, breathe: true, focus: true })).toMatchObject({
      glowColor: '#38bdf8',
      glowStrength: 1.5,
      breathe: true,
      focus: true,
    });
  });

  it('explains glow mistakes', () => {
    expect(messages({ items: [{ box: 'a', glow: '5s - 3s' }] })[0]).toBe('the glow must end after it starts');
    expect(messages({ items: [{ box: 'a', glow: 'soon!' }] })[0]).toContain('a time (3s), a range (3s - 5s) or an item id');
    expect(messages({ items: [{ box: 'a', glow: [] }] })[0]).toContain('1 to 20 windows');
    expect(messages({ items: [{ box: 'a', glow: [true] }] })[0]).toContain('a time (3s)');
    expect(messages({ items: [{ box: 'a', focus: true }] })[0]).toBe('focus only works with glow');
    expect(messages({ items: [{ box: 'a', glow: false, glowColor: '#ffffff' }] })[0]).toBe('glowColor only works with glow');
    expect(messages({ items: [{ box: 'a', glow: true, glowStrength: 9 }] })[0]).toContain('between 0.1 and 5');
    expect(messages({ items: [{ box: 'a', glow: true, breathe: 'yes' }] })[0]).toContain('true or false');
  });
});

describe('sounds', () => {
  const load = (text: string) => sceneToProject(text);
  const messages = (text: string) => load(text).problems.map((p) => p.message);

  it('reads clips: kind, source, timing, volume, fades, loop and lowering', () => {
    const { project, problems } = load(`
canvas: { size: 9:16, length: 20 }
sounds:
  - voice: intro-take-2.webm
    at: 0.5
  - music: riser-long
    volume: 30%
    fade: 1s
    duck: false
  - id: hit
    sound: riser
    at: 7.5s
    trim: 0.2s
    length: 1.5s
items: []
`);
    expect(problems).toEqual([]);
    expect(project!.sounds).toEqual([
      { id: 'voice1', kind: 'voice', source: { file: 'intro-take-2.webm' }, at: 0.5, trim: 0, length: null, volume: 1, fadeIn: 0, fadeOut: 0, loop: false, duck: false },
      { id: 'music1', kind: 'music', source: { builtin: 'riser-long' }, at: 0, trim: 0, length: null, volume: 0.3, fadeIn: 1, fadeOut: 1, loop: true, duck: false },
      { id: 'hit', kind: 'effect', source: { builtin: 'riser' }, at: 7.5, trim: 0.2, length: 1.5, volume: 1, fadeIn: 0, fadeOut: 0, loop: false, duck: false },
    ]);
  });

  it('reads item sounds, with an optional volume', () => {
    const { project } = load(`
items:
  - id: title
    text: Hi
    sound: whoosh
    soundOut: ding 60%
  - id: server
    box: Server
    loop: pulse
    loopSound: riser 150%
`);
    expect(project!.items[0].sounds).toEqual({ in: { source: { builtin: 'whoosh' }, volume: 1 }, out: { source: { builtin: 'ding' }, volume: 0.6 } });
    expect(project!.items[1].sounds).toEqual({ loop: { source: { builtin: 'riser' }, volume: 1.5 } });
  });

  it('a file not on this device is not a problem', () => {
    expect(messages('sounds:\n  - voice: somewhere-else.m4a\n')).toEqual([]);
  });

  it('clip ids skip item ids, and items skip clip ids', () => {
    const { project } = load(`
sounds:
  - id: music1
    music: riser
items:
  - icon: music
`);
    expect(project!.items[0].id).toBe('music2');
  });

  it.each([
    ['an unknown built-in name, with a suggestion', 'sounds:\n  - sound: whosh\n', 'unknown sound "whosh" (did you mean "whoosh"?)'],
    ['a file name with capitals', 'sounds:\n  - voice: My Take.webm\n', 'file names use lowercase letters'],
    ['a volume written as a plain number above 2', 'sounds:\n  - sound: ding\n    volume: 30\n', 'write 30% for 30 percent'],
    ['a volume above 200%', 'sounds:\n  - sound: ding\n    volume: 250%\n', 'between 0% and 200%'],
    ['loop on a voice', 'sounds:\n  - voice: a.webm\n    loop: true\n', '"loop" doesn\'t apply to voice sounds'],
    ['fade together with fadeIn', 'sounds:\n  - music: riser\n    fade: 1\n    fadeIn: 2\n', 'use either "fade" or "fadeIn"/"fadeOut"'],
    ['an entry with two kinds', 'sounds:\n  - sound: ding\n    voice: a.webm\n', 'can\'t be both'],
    ['an entry with no kind', 'sounds:\n  - at: 2\n', 'a sound needs one of: voice, music, sound'],
    ['a fade over 10 s', 'sounds:\n  - music: riser\n    fadeOut: 12\n', 'between 0 and 10s'],
    ['a length under 0.05 s', 'sounds:\n  - sound: ding\n    length: 0.01\n', 'at least 0.05s'],
    ['sounds that are not a list', 'sounds: ding\n', 'sounds must be a list'],
    ['a repeated sound id', 'sounds:\n  - id: a\n    sound: ding\n  - id: a\n    sound: ding\n', 'already used by sound 1'],
    ['a sound id that is an item id', 'sounds:\n  - id: title\n    sound: ding\nitems:\n  - id: title\n    text: Hi\n', 'already used by an item'],
    ['loopSound without a loop', 'items:\n  - box: a\n    loopSound: ding\n', 'loopSound only works with loop'],
    ['loopSound on an arrow', 'items:\n  - arrow: [[0, 0], [10, 10]]\n    loopSound: ding\n', 'doesn\'t apply to arrow items'],
    ['an item sound with a bad volume', 'items:\n  - box: a\n    sound: ding loud\n', 'expected a volume like 30%'],
  ])('reports %s', (_name, text, message) => {
    expect(messages(text).join(' | ')).toContain(message);
  });

  it('a loop that failed to read gives one problem, not two', () => {
    expect(messages('items:\n  - box: a\n    loop: wobble\n    loopSound: ding\n')).toHaveLength(1);
  });
});

describe('moves', () => {
  const read = (moves: unknown, kind: Record<string, unknown> = { box: 'a' }) => readScene({ items: [{ ...kind, moves }] });
  const messages = (moves: unknown, kind?: Record<string, unknown>) => read(moves, kind).problems.map((p) => `${p.path.join('.')}: ${p.message}`);

  it('rejects a move shorter than the least a move lasts', () => {
    expect(messages([{ time: '1 - 1.05', to: [1, 2] }])).toEqual(['items.0.moves.0.time: a move lasts at least 0.1s']);
    expect(messages([{ time: '1 - 1.1', to: [1, 2] }])).toEqual([]);
  });

  it('reads every key', () => {
    const { scene, problems } = read([
      { time: '1 - 2', to: [10, 20], ease: 'spring', scale: 1.5, rotate: 30, opacity: 0.5, fill: '#fff', border: 'none', color: '#000000' },
      { time: 3, along: 'req1 back', turn: true },
    ]);
    expect(problems).toEqual([]);
    expect(scene.items[0].moves).toEqual([
      { time: { start: 1, end: 2 }, to: [10, 20], ease: 'spring', scale: 1.5, rotate: 30, opacity: 0.5, fill: '#ffffff', border: 'transparent', color: '#000000' },
      { time: { start: 3 }, along: { line: 'req1', reverse: true }, turn: true },
    ]);
  });

  it('explains each mistake at the value', () => {
    expect(messages('fast')).toEqual(['items.0.moves: moves must be a list (each move starts with "- ")']);
    expect(messages([{ to: [1, 2] }])).toEqual(['items.0.moves.0: a move needs a time, like "time: 2 - 3"']);
    expect(messages([{ time: 1 }])).toEqual(['items.0.moves.0: a move needs at least one of: to, along, scale, rotate, opacity, fill, border, color']);
    expect(messages([{ time: 1, to: [1, 2], along: 'l' }])).toEqual(['items.0.moves.0.along: use either "to" or "along", not both']);
    expect(messages([{ time: 1, to: [1, 2], turn: true }])).toEqual(['items.0.moves.0.turn: turn only works with along']);
    expect(messages([{ time: 1, along: 'l', turn: true, rotate: 4 }])).toEqual(["items.0.moves.0.rotate: rotate doesn't work with turn: true (turning follows the path)"]);
    expect(messages([{ time: 1, along: 'l sideways' }])[0]).toMatch(/^items\.0\.moves\.0\.along: along is a line or arrow id/);
    expect(messages([{ time: 1, fill: '#fff' }], { icon: 'mail' })).toEqual(["items.0.moves.0.fill: fill doesn't apply to icon moves"]);
    expect(messages([{ time: 1, scale: 50 }])).toEqual(['items.0.moves.0.scale: must be between 0.05 and 20']);
    expect(messages([{ time: 1, spin: 2, scale: 2 }])[0]).toMatch(/^items\.0\.moves\.0\.spin: unknown key "spin"/);
    expect(messages([{ time: '1 - 3.5', scale: 2 }, { time: '3 - 4', scale: 1 }])).toEqual([
      'items.0.moves.1.time: this move starts at 3s, before the previous one ends at 3.5s',
    ]);
    expect(messages([{ time: 1, scale: 2 }], { arrow: 'a -> b' })).toEqual(["items.0.moves: lines and arrows don't move; move the items they connect"]);
  });

  it('counts a move without an end as 0.6 s long when checking overlaps', () => {
    expect(messages([{ time: 1, scale: 2 }, { time: 1.5, scale: 1 }])).toEqual(['items.0.moves.1.time: this move starts at 1.5s, before the previous one ends at 1.6s']);
    expect(messages([{ time: 1, scale: 2 }, { time: 1.6, scale: 1 }])).toEqual([]);
  });

  it('reads one move on its own for the patcher', () => {
    expect(readMoveValue({ time: '2 - 3', along: 'l' }, 'icon')).toEqual({ time: { start: 2, end: 3 }, along: { line: 'l', reverse: false } });
    expect(readMoveValue({ time: 2 }, 'icon')).toBeUndefined();
  });
});

describe('steps', () => {
  const items = [{ id: 'a', box: 'a' }, { id: 'b', box: 'b' }, { id: 'i', icon: 'mail' }, { id: 'l', arrow: 'a -> b' }];
  const readSteps = (steps: unknown, extra: Record<string, unknown> = {}) => readScene({ items, steps, ...extra });
  const stepMessages = (steps: unknown, extra?: Record<string, unknown>) => readSteps(steps, extra).problems.map((p) => `${p.path.join('.')}: ${p.message}`);

  it('reads every key', () => {
    const { scene, problems } = readSteps([
      { id: 'one', say: 'One server', add: 'a', hold: 4, transition: 1, ease: 'spring', time: 0.5 },
      { add: ['b', 'i'], move: { a: [300, 1200], b: { scale: 1.1, fill: '#fff' } }, remove: [] },
      { remove: 'b', move: { i: { along: 'l back', turn: true } } },
    ]);
    expect(problems).toEqual([]);
    expect(scene.steps).toEqual([
      { id: 'one', say: 'One server', add: ['a'], remove: [], move: {}, hold: 4, transition: 1, ease: 'spring', time: 0.5 },
      { add: ['b', 'i'], remove: [], move: { a: { to: [300, 1200] }, b: { scale: 1.1, fill: '#ffffff' } } },
      { add: [], remove: ['b'], move: { i: { along: { line: 'l', reverse: true }, turn: true } } },
    ]);
  });

  it('reads canvas captions', () => {
    const { scene, problems } = readScene({ canvas: { captions: { at: [540, 1700], fontSize: 44, color: '#fff', pill: true } } });
    expect(problems).toEqual([]);
    expect(scene.canvas.captions).toEqual({ at: [540, 1700], fontSize: 44, color: '#ffffff', pill: true });
  });

  it('explains each mistake at the value', () => {
    expect(stepMessages('go')).toEqual(['steps: steps must be a list (each step starts with "- ")']);
    expect(stepMessages([{ add: ['a'] }, { add: 'a' }])).toEqual(['steps.1.add: "a" is already added at step 1']);
    expect(stepMessages([{ remove: 'a' }])).toEqual(['steps.0.remove: "a" isn\'t on screen at step 1 (add it in an earlier step)']);
    expect(stepMessages([{ add: 'a', remove: 'a' }])).toEqual(['steps.0.remove: "a" isn\'t on screen at step 1 (add it in an earlier step)']);
    expect(stepMessages([{ add: 'a' }, { remove: 'a' }, { remove: 'a' }])).toEqual(['steps.2.remove: "a" isn\'t on screen at step 3 (add it in an earlier step)']);
    expect(stepMessages([{ move: { a: [1, 2] } }])).toEqual(['steps.0.move.a: "a" isn\'t on screen at step 1 (add it in an earlier step)']);
    expect(stepMessages([{ add: 'i' }, { move: { i: { fill: '#fff' } } }])).toEqual(["steps.1.move.i.fill: fill doesn't apply to icon moves"]);
    expect(stepMessages([{ add: 'a' }, { move: { a: { time: 2, scale: 2 } } }])).toEqual(['steps.1.move.a.time: "time" doesn\'t apply to a step change (the step times it)']);
    expect(stepMessages([{ hold: 0.1 }])).toEqual(['steps.0.hold: must be at least 0.2s']);
    expect(stepMessages([{ time: 5 }, { time: 2 }])).toEqual(["steps.1.time: this step can't start before step 1 (at 5s)"]);
    expect(stepMessages([{ id: 'x' }, { id: 'x' }])).toEqual(['steps.1.id: id "x" is already used by step 1']);
    expect(stepMessages([{ wait: 2 }])[0]).toMatch(/^steps\.0\.wait: unknown key "wait"/);
  });

  it('refuses steps that run past the longest video', () => {
    expect(stepMessages([{ hold: 100 }, { hold: 80 }])).toEqual(['steps: the steps run to 180s, past the 120s maximum; shorten some holds']);
    expect(stepMessages([{ hold: 60 }, { hold: 60 }])).toEqual([]);
  });

  it('refuses a change on an item that leaves in the same step', () => {
    expect(stepMessages([{ add: 'a' }, { move: { a: [1, 2] }, remove: 'a' }])).toEqual(['steps.1.move.a: "a" leaves at this step, so it can\'t change']);
  });

  it('refuses timing on items steps add', () => {
    const { problems } = readScene({ items: [{ id: 'a', box: 'a', time: '1 - 3' }], steps: [{ add: 'a' }] });
    expect(problems.map((p) => `${p.path.join('.')}: ${p.message}`)).toEqual(['items.0.time: steps time this item (step 1 adds it); remove time']);
  });
});

describe('image items', () => {
  const readText = (text: string) => readScene(parseYamlText(text));

  it('reads an image and its keys', () => {
    const { scene, problems } = readText(`items:
  - id: shot
    image: dashboard.png
    size: [800, 500]
    fit: contain
    radius: 24
    fill: "#161618"
    border: "#2c2c31"
    borderWidth: 2
    zoom: in 30%
    pan: left
`);
    expect(problems).toEqual([]);
    expect(scene.items[0]).toMatchObject({
      kind: 'image',
      image: 'dashboard.png',
      size: [800, 500],
      fit: 'contain',
      radius: 24,
      zoom: { direction: 'in', amount: 0.3 },
      pan: 'left',
    });
  });

  it('defaults a zoom amount to 15%', () => {
    expect(readText('items:\n  - { image: a.png, zoom: out }').scene.items[0].zoom).toEqual({ direction: 'out', amount: 0.15 });
  });

  it.each([
    ['image: logo', 'an image is a file name with its extension, like logo.png'],
    ['image: song.mp3', 'images are png, jpg, jpeg, webp, gif or svg files'],
    ['image: My Logo.png', 'file names use lowercase letters'],
    ['{ image: a.png, zoom: sideways }', 'zoom is in or out'],
    ['{ image: a.png, zoom: in 300% }', 'a zoom amount is from 1% to 100%'],
    ['{ image: a.png, pan: diagonal }', 'unknown pan'],
    ['{ image: a.png, fit: stretch }', 'unknown fit'],
    ['{ image: a.png, shape: circle, size: [200, 100] }', 'a circle image takes one size, like size: 200'],
    ['{ image: a.png, in: typewriter }', 'typewriter only works on text'],
    ['{ image: a.png, color: "#ffffff" }', 'color'],
    ['{ box: a, fit: cover }', 'fit'],
  ])('refuses %s', (itemText, message) => {
    const { problems } = readText(`items:\n  - ${itemText}\n`);
    expect(problems.map((p) => p.message).join('\n')).toContain(message);
  });

  it('lets image moves change fill and border, not color', () => {
    const ok = readText('items:\n  - { image: a.png, moves: [{ time: 1, border: "#ffffff", fill: "#000000" }] }');
    expect(ok.problems).toEqual([]);
    const bad = readText('items:\n  - { image: a.png, moves: [{ time: 1, color: "#ffffff" }] }');
    expect(bad.problems[0].message).toContain("color doesn't apply to image moves");
  });
});

describe('readScene: themes, fonts and colour names', () => {
  const withTheme = (theme: unknown, items: Record<string, unknown>[] = [], canvas: Record<string, unknown> = {}) =>
    read({ canvas: { theme, ...canvas }, items });
  const at = (value: unknown) => read(value).problems.map((p) => `${p.path.join('.')}: ${p.message}`);

  it('reads a theme name or a mapping', () => {
    expect(withTheme('paper').scene.canvas.theme).toEqual({ base: 'paper' });
    expect(withTheme('paper').problems).toEqual([]);
    expect(withTheme({ base: 'paper', accent: '#7c3aed' }).scene.canvas.theme).toEqual({ base: 'paper', colors: { accent: '#7c3aed' } });
    expect(withTheme({ accent: '#7C3' }).scene.canvas.theme).toEqual({ base: 'dark', colors: { accent: '#77cc33' } });
  });

  it('suggests the theme and token names it knows', () => {
    const name = withTheme('papper').problems;
    expect(name).toHaveLength(1);
    expect(name[0].path).toEqual(['canvas', 'theme']);
    expect(name[0].message).toContain('did you mean "paper"');
    const token = withTheme({ base: 'paper', accnt: '#000' }).problems;
    expect(token).toHaveLength(1);
    expect(token[0].path).toEqual(['canvas', 'theme', 'accnt']);
    expect(token[0].message).toContain('did you mean "accent"');
  });

  it('keeps invalid theme colours out of the spec and refuses token names there', () => {
    const bad = withTheme({ base: 'paper', accent: 'red', pill: 'card' });
    expect(bad.problems.map((p) => p.path.join('.'))).toEqual(['canvas.theme.pill', 'canvas.theme.accent']);
    expect(bad.problems[0].message).toContain('hex');
    expect(bad.scene.canvas.theme).toEqual({ base: 'paper' });
  });

  it('refuses none and transparent as theme colours', () => {
    const { scene, problems } = withTheme({ base: 'paper', accent: 'none' });
    expect(problems.map((p) => p.path.join('.'))).toEqual(['canvas.theme.accent']);
    expect(scene.canvas.theme).toEqual({ base: 'paper' });
  });

  it('resolves colour names against the theme', () => {
    const paper = withTheme('paper', [{ box: 'a', fill: 'card', border: 'border' }]).scene.items[0];
    expect(paper).toMatchObject({ fill: '#ffffff', border: '#1c2116' });
    expect(item({ box: 'a', fill: 'accent' }).fill).toBe('#f5a524');
    expect(item({ box: 'a', fill: ' Accent ' }).fill).toBe('#f5a524');
    const custom = withTheme({ base: 'paper', accent: '#7c3aed' }, [{ icon: 'check', color: 'accent' }]).scene.items[0];
    expect(custom.color).toBe('#7c3aed');
  });

  it('resolves colour names everywhere a colour goes', () => {
    const { scene, problems } = read({
      canvas: { theme: 'paper', background: 'card', pattern: { type: 'dots', color: 'muted' }, captions: { color: 'background' } },
      items: [
        {
          id: 'a', box: 'a', moves: [{ time: '1 - 2', fill: 'success' }], glow: true, glowColor: 'info', loopColor: 'danger', loop: 'pulse',
        },
        { id: 'b', box: 'b' },
        { id: 'l', arrow: 'a -> b', flow: 2, flowColor: 'accent' },
        { id: 't', text: 'x', pill: 'text', pillBorder: 'border' },
      ],
      steps: [{ add: 'a', move: { a: { color: 'danger' } } }],
    });
    expect(problems.map((p) => `${p.path.join('.')}: ${p.message}`)).toEqual([]);
    expect(scene.canvas.background).toBe('#ffffff');
    expect(scene.canvas.pattern).toMatchObject({ color: '#6e6a5c' });
    expect(scene.canvas.captions).toEqual({ color: '#f7f3ea' });
    expect(scene.items[0]).toMatchObject({ glowColor: '#1c7ed6', loopColor: '#e03131' });
    expect(scene.items[0].moves?.[0].fill).toBe('#2f9e44');
    expect(scene.items[2].flowColor).toBe('#ff6b2c');
    expect(scene.items[3]).toMatchObject({ pill: '#1c2116', pillBorder: '#1c2116' });
    expect(scene.steps[0].move.a.color).toBe('#e03131');
  });

  it('still refuses other colour words, and lists the names', () => {
    const msg = messages({ items: [{ box: 'a', fill: 'red' }] })[0];
    expect(msg).toContain('not a color');
    expect(msg).toContain('accent');
  });

  it('reads fonts for the canvas and for text, boxes and circles', () => {
    expect(read({ canvas: { font: 'mono' } }).scene.canvas.font).toBe('mono');
    expect(item({ text: 'a', font: 'jakarta' }).font).toBe('jakarta');
    expect(item({ box: 'a', font: 'mono' }).font).toBe('mono');
    expect(messages({ items: [{ text: 'a', font: 'comic' }] })[0]).toContain('use one of: inter, jakarta, mono');
    expect(messages({ items: [{ icon: 'check', font: 'mono' }] })[0]).toContain(`"font" doesn't apply to`);
  });

  it('reads the extrabold weight', () => {
    expect(item({ text: 'a', fontWeight: 'extrabold' }).fontWeight).toBe(800);
    expect(item({ text: 'a', fontWeight: 800 }).fontWeight).toBe(800);
    expect(messages({ items: [{ text: 'a', fontWeight: 'heavy' }] })[0]).toContain('extrabold');
  });

  it('reads shadows', () => {
    expect(item({ box: 'a', shadow: true }).shadow).toBe('soft');
    expect(item({ box: 'a', shadow: 'soft' }).shadow).toBe('soft');
    expect(item({ circle: 'a', shadow: 'hard' }).shadow).toBe('hard');
    expect(item({ image: 'a.png', shadow: 'hard' }).shadow).toBe('hard');
    expect(item({ box: 'a', shadow: false }).shadow).toBe('none');
    expect(item({ box: 'a', shadow: 'none' }).shadow).toBe('none');
    const bad = messages({ items: [{ box: 'a', shadow: 'big' }] })[0];
    expect(bad).toContain('soft, hard, true, false, none');
    expect(messages({ items: [{ text: 'a', shadow: true }] })[0]).toContain(`doesn't apply`);
  });

  it('reads the pill outline', () => {
    expect(item({ text: 'a', pill: true, pillBorder: '#123' }).pillBorder).toBe('#112233');
    expect(item({ text: 'a', pill: true, pillBorder: 'none' }).pillBorder).toBe('transparent');
    expect(at({ items: [{ box: 'a', pillBorder: 'none' }] })[0]).toContain(`doesn't apply`);
  });
});
