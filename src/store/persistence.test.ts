import { describe, expect, it } from 'vitest';
import { isProject, loadProject, loadSceneText, saveProject, saveSceneText, STORAGE_KEY } from './persistence';
import { defaultProject } from '../model/defaults';
import { createItem } from '../model/createItem';
import { newLoop } from '../engine/loop';
import { newGlow } from '../engine/glow';
import { newPattern, withMotion } from '../model/pattern';

const memoryStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};

describe('persistence', () => {
  it('round-trips a project with items', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    project.items.push(createItem('text', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }));
    saveProject(project, storage);
    expect(loadProject(storage)).toEqual(project);
  });

  it('returns null when nothing is saved', () => {
    expect(loadProject(memoryStorage())).toBeNull();
  });

  it('returns null for corrupt JSON', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, '{nope');
    expect(loadProject(storage)).toBeNull();
  });

  it('returns null for data that is not a project', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ name: 'x', items: [{ id: 1 }] }));
    expect(loadProject(storage)).toBeNull();
  });

  it('rejects text items without text properties', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    const text = createItem('text', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    delete text.text;
    project.items.push(text);
    storage.setItem(STORAGE_KEY, JSON.stringify(project));
    expect(loadProject(storage)).toBeNull();
  });

  it('returns null when storage is unavailable', () => {
    expect(loadProject(null)).toBeNull();
  });

  it.each([
    ['text without pill', (item: Record<string, unknown>) => { item.text = { content: 'Hello', fontSize: 64, fontWeight: 600, color: '#fff', align: 'center' }; }],
    ['empty text object', (item: Record<string, unknown>) => { item.text = {}; }],
    ['animation without duration', (item: Record<string, unknown>) => { item.animIn = { type: 'fade', easing: 'easeOut' }; }],
    ['style without stroke', (item: Record<string, unknown>) => { item.style = { fill: '#000000', strokeWidth: 1, cornerRadius: 0 }; }],
  ])('rejects a project whose item has a malformed nested shape: %s', (_name, corrupt) => {
    const storage = memoryStorage();
    const project = defaultProject();
    const text = createItem('text', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    corrupt(text as unknown as Record<string, unknown>);
    project.items.push(text);
    storage.setItem(STORAGE_KEY, JSON.stringify(project));
    expect(loadProject(storage)).toBeNull();
  });

  it('rejects a connection without both ends', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    project.items.push({ ...arrow, link: undefined, connect: { from: 'a' } } as never);
    storage.setItem(STORAGE_KEY, JSON.stringify(project));
    expect(loadProject(storage)).toBeNull();
  });

  it('round-trips the scene code', () => {
    const storage = memoryStorage();
    saveSceneText('items: []\n', storage);
    expect(loadSceneText(storage)).toBe('items: []\n');
    expect(loadSceneText(memoryStorage())).toBeNull();
  });

  it('rejects a link with a broken end', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    project.items.push({ ...arrow, link: { ...arrow.link!, to: { item: 3 } as never } });
    storage.setItem(STORAGE_KEY, JSON.stringify(project));
    expect(loadProject(storage)).toBeNull();
  });

  it('accepts connections saved before links (migrated on load)', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    project.items.push({ ...arrow, link: undefined, connect: { from: 'a', to: 'b', route: 'straight' } } as never);
    storage.setItem(STORAGE_KEY, JSON.stringify(project));
    expect(loadProject(storage)).not.toBeNull();
  });

  it('round-trips meters and flowing arrows', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    const meter = createItem('meter', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [meter] });
    project.items.push(
      { ...meter, meter: { ...meter.meter!, level: { steps: [[1, 20], [3, 80]] } } },
      { ...arrow, link: { ...arrow.link!, flow: { dots: 8, speed: 360, color: '#f5a524' } } },
    );
    saveProject(project, storage);
    expect(loadProject(storage)).toEqual(project);
  });

  it('rejects a meter without its level, and a broken flow', () => {
    const storage = memoryStorage();
    const meter = createItem('meter', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...defaultProject(), items: [{ ...meter, meter: { ...meter.meter, level: 'full' } }] }));
    expect(loadProject(storage)).toBeNull();
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...defaultProject(), items: [{ ...arrow, link: { ...arrow.link, flow: { dots: 'many' } } }] }));
    expect(loadProject(storage)).toBeNull();
  });

  it('round-trips loops and rejects a broken one', () => {
    const storage = memoryStorage();
    const box = createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    const project = { ...defaultProject(), items: [{ ...box, loop: { ...newLoop('pulse'), repeat: 3, start: { item: 'x', delay: 1 } } }] };
    saveProject(project, storage);
    expect(loadProject(storage)).toEqual(project);
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...project, items: [{ ...box, loop: { type: 'wobble' } }] }));
    expect(loadProject(storage)).toBeNull();
  });

  it('round-trips glows and rejects a broken one', () => {
    const storage = memoryStorage();
    const box = createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    const glow = { ...newGlow([{ from: 1, to: null }, { item: 'x' }]), focus: true };
    const project = { ...defaultProject(), items: [{ ...box, glow }] };
    saveProject(project, storage);
    expect(loadProject(storage)).toEqual(project);
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...project, items: [{ ...box, glow: { ...glow, windows: [] } }] }));
    expect(loadProject(storage)).toBeNull();
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...project, items: [{ ...box, glow: { ...glow, windows: [{ from: 'soon' }] } }] }));
    expect(loadProject(storage)).toBeNull();
  });

  it('round-trips a background pattern and rejects a broken one', () => {
    const storage = memoryStorage();
    const project = { ...defaultProject(), pattern: { ...withMotion(newPattern('grid'), 'drift'), fade: 'center' as const } };
    saveProject(project, storage);
    expect(loadProject(storage)).toEqual(project);
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...project, pattern: { ...project.pattern, type: 'stars' } }));
    expect(loadProject(storage)).toBeNull();
    const { spacing: _spacing, ...noSpacing } = project.pattern;
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...project, pattern: noSpacing }));
    expect(loadProject(storage)).toBeNull();
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...project, pattern: { ...project.pattern, motion: 'spin' } }));
    expect(loadProject(storage)).toBeNull();
  });
  it('accepts items with moves and refuses malformed ones', () => {
    const withMoves = (moves: unknown) => {
      const project = defaultProject();
      project.items.push({ ...createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }), moves } as never);
      return project;
    };
    expect(isProject(withMoves([{ start: 1, end: 2, easing: 'spring', to: [1, 2], scale: 1.5, fill: '#ffffff' }]))).toBe(true);
    expect(isProject(withMoves([{ start: 1, end: 2, easing: 'linear', along: { line: 'l', reverse: true, turn: false } }]))).toBe(true);
    expect(isProject(withMoves([{ start: 1, end: 2, easing: 'wobble' }]))).toBe(false);
    expect(isProject(withMoves([{ start: '1', end: 2, easing: 'linear' }]))).toBe(false);
    expect(isProject(withMoves([{ start: 1, end: 2, easing: 'linear', along: { line: 'l' } }]))).toBe(false);
    expect(isProject(withMoves('fast'))).toBe(false);
  });
});

describe('sounds in saves', () => {
  const clip = { id: 'sound1', kind: 'effect', source: { builtin: 'ding' }, at: 1, trim: 0, length: null, volume: 1, fadeIn: 0, fadeOut: 0, loop: false, duck: false };

  it('accepts clips and item sounds', () => {
    const project = { ...defaultProject(), sounds: [clip] };
    expect(isProject(project)).toBe(true);
  });

  it.each([
    ['an unknown kind', { ...clip, kind: 'noise' }],
    ['a source that is neither a file nor built in', { ...clip, source: { url: 'x' } }],
    ['a text volume', { ...clip, volume: '30%' }],
    ['a missing length', { ...clip, length: undefined }],
  ])('rejects a clip with %s', (_name, bad) => {
    expect(isProject({ ...defaultProject(), sounds: [bad] })).toBe(false);
  });
});

describe('item sounds in saves', () => {
  const box = createItem('rect', { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [] });

  it('accepts an item with a sound on a moment', () => {
    const item = { ...box, sounds: { in: { source: { builtin: 'ding' }, volume: 1 } } };
    expect(isProject({ ...defaultProject(), items: [item] })).toBe(true);
  });

  it('rejects an item sound without a volume', () => {
    const item = { ...box, sounds: { in: { source: { builtin: 'ding' } } } };
    expect(isProject({ ...defaultProject(), items: [item] })).toBe(false);
  });
  it('accepts projects with steps and captions, and refuses malformed steps', () => {
    const withSteps = (steps: unknown, captions?: unknown) => ({ ...defaultProject(), steps, ...(captions !== undefined && { captions }) });
    const good = { id: 's1', say: 'Hi', hold: 3, transition: 0.8, easing: 'easeInOut', add: ['a'], remove: [], move: { a: { to: [1, 2] } } };
    expect(isProject(withSteps([good]))).toBe(true);
    expect(isProject(withSteps([{ ...good, time: 4 }], { at: [1, 2], fontSize: 40, color: '#ffffff', pill: false }))).toBe(true);
    expect(isProject(withSteps([{ ...good, hold: '3' }]))).toBe(false);
    expect(isProject(withSteps([{ ...good, add: 'a' }]))).toBe(false);
    expect(isProject(withSteps([{ ...good, move: { a: { to: 'x' } } }]))).toBe(false);
    expect(isProject(withSteps([good], { at: [1, 2] }))).toBe(false);
  });
});

describe('themes and fonts in saves', () => {
  const at = { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [] };
  const box = createItem('rect', at);
  const text = createItem('text', at);
  const themed = {
    ...defaultProject(),
    theme: { base: 'paper', colors: { accent: '#7c3aed' } },
    font: 'mono',
    items: [{ ...box, style: { ...box.style, shadow: 'hard' } }, { ...text, text: { ...text.text!, font: 'jakarta', pill: { ...text.text!.pill, border: '#1c2116' } } }],
  };

  it('accepts a themed project, and an old project without any of the new fields', () => {
    expect(isProject(themed)).toBe(true);
    expect(isProject({ ...defaultProject(), items: [box, text] })).toBe(true);
  });

  it.each([
    ['a theme written as a string', { theme: 'paper' }],
    ['a theme base it does not know', { theme: { base: 'neon' } }],
    ['a theme colour that is not text', { theme: { base: 'paper', colors: { accent: 7 } } }],
    ['theme colours that are not a mapping', { theme: { base: 'paper', colors: '#ffffff' } }],
    ['a font it does not know', { font: 'comic' }],
    ['a shadow it does not know', { items: [{ ...box, style: { ...box.style, shadow: 'blurry' } }] }],
    ['a pill outline that is not text', { items: [{ ...text, text: { ...text.text!, pill: { ...text.text!.pill, border: 3 } } }] }],
    ['a text font it does not know', { items: [{ ...text, text: { ...text.text!, font: 'comic' } }] }],
  ])('rejects %s', (_name, bad) => {
    expect(isProject({ ...themed, ...bad })).toBe(false);
  });
});
