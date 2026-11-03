import { describe, expect, it, vi } from 'vitest';
import { backdropOpacity, describeItem, drawContext, frameAt, iconRenderSize, linkPath, type DrawContext, type IconLookup } from './describe';
import { newLoop } from '../engine/loop';
import { effectiveProject, newStep } from '../engine/steps';
import { newGlow, NO_FOCUS } from '../engine/glow';
import type { Bounds } from './geometry';
import { REST } from '../engine/resolveItem';
import { createItem, defaultLabel, linkLabel, meterLabel } from '../model/createItem';
import { defaultProject } from '../model/defaults';
import type { Item, ItemType, Link, Project } from '../model/types';
import type { LoadedImage } from './imageLayout';
import { buildTheme, DARK_THEME } from '../model/theme';
import type { FontName } from '../model/fonts';
import { measureTextWidth } from '../model/textFit';

// Without a canvas the real measure can't tell fonts apart: wrapped so a test can stub it.
vi.mock('../model/textFit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../model/textFit')>();
  return { ...actual, measureTextWidth: vi.fn(actual.measureTextWidth) };
});

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const noIcons: IconLookup = () => undefined;
const ctx = (over: Partial<DrawContext> = {}): DrawContext => ({
  icon: noIcons,
  image: () => undefined,
  placeholders: false,
  bounds: () => undefined,
  obstacles: [],
  background: '#0b0b0c',
  theme: DARK_THEME,
  font: 'inter',
  startOf: () => undefined,
  arrivals: () => [],
  spanOf: () => undefined,
  focus: () => NO_FOCUS,
  path: () => undefined,
  ...over,
});
const make = (type: ItemType, over: Partial<Item> = {}): Item => ({
  ...createItem(type, { center: { x: 200, y: 100 }, time: 0, projectDuration: 10, existing: [], measure }),
  ...over,
});
const kinds = (item: Item, resolved = REST, icons = noIcons) =>
  describeItem(item, resolved, ctx({ icon: icons })).children.map((c) => c.kind);

describe('describeItem group', () => {
  it('sits at the item center plus the animation offset', () => {
    const rect = make('rect', { x: 10, y: 20, width: 100, height: 50, rotation: 30, opacity: 0.5 });
    const { group } = describeItem(rect, { ...REST, dx: 5, dy: -5, scale: 0.8, opacity: 0.5 }, ctx());
    expect(group).toEqual({ x: 65, y: 40, offsetX: 50, offsetY: 25, rotation: 30, scaleX: 0.8, scaleY: 0.8, opacity: 0.25 });
  });

  it('uses the item box as the hit box', () => {
    expect(describeItem(make('rect', { width: 100, height: 50 }), REST, ctx()).hitBox).toEqual({ x: 0, y: 0, width: 100, height: 50 });
  });
});

describe('describeItem shapes', () => {
  it('draws a rect with a centered label', () => {
    const rect = make('rect', { text: defaultLabel() });
    const { children } = describeItem(rect, REST, ctx());
    expect(children.map((c) => c.kind)).toEqual(['Rect', 'Text']);
    expect(children[1].config).toMatchObject({ text: 'Label', align: 'center', verticalAlign: 'middle', width: rect.width });
  });

  it('caps the corner radius at half the shortest side', () => {
    const rect = make('rect', { width: 100, height: 40, style: { ...make('rect').style, cornerRadius: 999 } });
    expect(describeItem(rect, REST, ctx()).children[0].config.cornerRadius).toBe(20);
  });

  it('draws circles as ellipses filling the box', () => {
    const circle = make('circle', { width: 200, height: 100 });
    expect(describeItem(circle, REST, ctx()).children[0]).toMatchObject({
      kind: 'Ellipse',
      config: { x: 100, y: 50, radiusX: 100, radiusY: 50 },
    });
  });
});

describe('describeItem text', () => {
  it('slices text for the typewriter and left-aligns while typing', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, content: 'Hello world' } });
    const [node] = describeItem(text, { ...REST, textProgress: 0.5 }, ctx()).children;
    expect(node.config).toMatchObject({ text: 'Hello ', align: 'left' });
  });

  it('draws a pill behind the text when enabled', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, pill: { enabled: true, color: '#333333', padding: 16 } } });
    const { children } = describeItem(text, REST, ctx());
    expect(children.map((c) => c.kind)).toEqual(['Rect', 'Text']);
    expect(children[0].config.fill).toBe('#333333');
    expect(children[1].config.x).toBe(16);
  });
});

describe('describeItem icons', () => {
  it('draws the icon image looked up at the render size bucket', () => {
    const image = {} as CanvasImageSource;
    const calls: unknown[][] = [];
    const lookup: IconLookup = (...args) => {
      calls.push(args);
      return image;
    };
    const icon = make('icon', { width: 160, height: 160 });
    const [node] = describeItem(icon, REST, ctx({ icon: lookup })).children;
    expect(calls).toEqual([['database', icon.style.stroke, icon.style.strokeWidth, 160]]);
    expect(node).toMatchObject({ kind: 'Image', config: { width: 160, height: 160, image } });
  });

  it('skips icons whose image is not loaded yet', () => {
    expect(kinds(make('icon'))).toEqual([]);
  });

  it('rounds the render size up to 32 px buckets', () => {
    expect(iconRenderSize({ width: 100, height: 60 })).toBe(128);
  });

  it('renders big enough for the largest move scale, never below 1x, capped at 2048', () => {
    const move = (scale: number) => ({ start: 1, end: 2, easing: 'linear' as const, scale });
    expect(iconRenderSize({ width: 100, height: 60, moves: [move(2)] })).toBe(224);
    expect(iconRenderSize({ width: 100, height: 60, moves: [move(0.5)] })).toBe(128);
    expect(iconRenderSize({ width: 1500, height: 60, moves: [move(3)] })).toBe(2048);
  });
});

describe('describeItem lines and arrows', () => {
  const boxes: Record<string, Bounds> = {
    a: { x: 0, y: 0, width: 100, height: 50, round: false },
    b: { x: 300, y: 0, width: 100, height: 50, round: false },
  };
  const linked = ctx({ bounds: (id) => boxes[id], obstacles: Object.values(boxes) });
  const arrow = (look: Partial<Link> = {}, over: Partial<Item> = {}) =>
    make('arrow', { link: { from: { item: 'a' }, to: { item: 'b' }, route: 'elbow', dash: false, heads: 'end', ...look }, ...over });

  it('draws from item to item with an arrowhead at the end', () => {
    expect(describeItem(arrow(), REST, linked).children[0]).toMatchObject({
      kind: 'Arrow',
      config: { points: [110, 25, 290, 25], pointerAtBeginning: false, pointerAtEnding: true },
    });
  });

  it('draws heads at both ends, or a plain line for none', () => {
    expect(describeItem(arrow({ heads: 'both' }), REST, linked).children[0].config).toMatchObject({
      pointerAtBeginning: true,
      pointerAtEnding: true,
    });
    expect(describeItem(arrow({ heads: 'none' }), REST, linked).children[0].kind).toBe('Line');
  });

  it('dashes the line when asked', () => {
    expect(describeItem(arrow({ dash: true }), REST, linked).children[0].config.dash).toEqual([12, 10]);
  });

  it('draws free ends where they are', () => {
    const line = make('line', { link: { from: { point: [0, 0] }, to: { point: [100, 0] }, route: 'straight', dash: false, heads: 'none' } });
    expect(describeItem(line, REST, ctx()).children[0]).toMatchObject({ kind: 'Line', config: { points: [0, 0, 100, 0] } });
  });

  it('draws along the path with draw progress', () => {
    expect(describeItem(arrow(), { ...REST, drawProgress: 0.5 }, linked).children[0].config.points).toEqual([110, 25, 200, 25]);
  });

  it('pivots about the middle of its path', () => {
    expect(describeItem(arrow(), { ...REST, dy: 10 }, linked).group).toMatchObject({ x: 200, y: 35, offsetX: 200, offsetY: 25, rotation: 0 });
  });

  it('draws nothing when an end is missing', () => {
    expect(describeItem(arrow({ to: { item: 'gone' } }), REST, linked).children).toEqual([]);
  });

  it('puts the label on a chip in the middle, once drawing reaches it', () => {
    const labelled = arrow({}, { text: linkLabel('HTTPS') });
    const nodes = describeItem(labelled, REST, linked).children;
    expect(nodes.map((n) => n.kind)).toEqual(['Arrow', 'Rect', 'Text']);
    expect(nodes[1].config.fill).toBe('#0b0b0c');
    expect(nodes[2].config).toMatchObject({ text: 'HTTPS', fill: labelled.style.stroke });
    expect((nodes[1].config.x as number) + (nodes[1].config.width as number) / 2).toBeCloseTo(200);
    expect(describeItem(labelled, { ...REST, drawProgress: 0.4 }, linked).children.map((n) => n.kind)).toEqual(['Arrow']);
  });

  it('sizes the label chip in the label font', () => {
    // Mono glyphs measure wider than Inter's here: a chip measured in Inter would be too narrow for the label.
    vi.mocked(measureTextWidth).mockImplementation((text, fontSize, _weight, font) => text.length * fontSize * (font === 'mono' ? 0.6 : 0.5));
    try {
      const label = linkLabel('HTTPS');
      const chip = (font?: FontName) => describeItem(arrow({}, { text: { ...label, font } }), REST, linked).children[1].config.width as number;
      expect(chip('mono')).toBe(5 * label.fontSize * 0.6 + 22);
      expect(chip('mono')).toBeGreaterThan(chip());
    } finally {
      vi.mocked(measureTextWidth).mockReset();
    }
  });

  it('gives a hit path along the whole route', () => {
    expect(describeItem(arrow(), { ...REST, drawProgress: 0.2 }, linked).hitPath).toEqual([110, 25, 290, 25]);
  });

  it('draws glowing flow dots along the path once it has drawn in, under the label', () => {
    const flowing = arrow({ flow: { dots: 4, speed: 100, color: '#22c55e' } }, { text: linkLabel('HTTPS'), start: 0, animIn: { type: 'draw', duration: 0.5, easing: 'easeOut' } });
    const settled = describeItem(flowing, { ...REST, age: 1.5 }, linked).children;
    const dots = settled.filter((n) => n.kind === 'Ellipse');
    expect(dots.length).toBeGreaterThan(0);
    expect(settled[0].kind).toBe('Arrow');
    expect(settled.slice(-2).map((n) => n.kind)).toEqual(['Rect', 'Text']);
    expect(dots[0].config).toMatchObject({ fill: '#22c55e', radiusX: 6, radiusY: 6, shadowColor: '#22c55e', shadowBlur: 15, shadowOpacity: 0.9 });
    for (const dot of dots) expect(dot.config.y).toBeCloseTo(25);
    expect(describeItem(flowing, { ...REST, age: 0.3, drawProgress: 0.6 }, linked).children.some((n) => n.kind === 'Ellipse')).toBe(false);
  });
});

describe('describeItem meters', () => {
  const none = { type: 'none' as const, duration: 0, easing: 'easeOut' as const };
  const meter = (over: Partial<Item> = {}) => make('meter', { start: 0, end: 10, animIn: none, animOut: none, ...over });
  const at = (item: Item, age: number) => describeItem(item, { ...REST, age }, ctx()).children;

  it('shows the label, the live percentage, the track and the bar', () => {
    const nodes = at(meter(), 5);
    expect(nodes.map((n) => n.kind)).toEqual(['Text', 'Text', 'Rect', 'Rect']);
    expect(nodes[0].config).toMatchObject({ text: 'Memory', align: 'left', x: 0, y: 0, width: 560, height: 35 });
    expect(nodes[1].config).toMatchObject({ text: '50%', align: 'right', fontStyle: '600' });
    expect(nodes[2].config).toMatchObject({ x: 0, y: 47, width: 560, height: 49, fill: '#161618', stroke: '#2c2c31', cornerRadius: 24.5 });
    expect(nodes[3].config).toMatchObject({ x: 4, y: 51, height: 41, fill: '#f5a524' });
    expect(nodes[3].config.width).toBeCloseTo(276);
  });

  it('draws no bar when empty and a full bar inside the track at 100%', () => {
    expect(at(meter(), 0).map((n) => n.kind)).toEqual(['Text', 'Text', 'Rect']);
    expect(at(meter(), 10)[3].config).toMatchObject({ x: 4, width: 552 });
  });

  it('keeps the bar a capsule when it is short', () => {
    const bar = at(meter({ meter: { level: { from: 2, to: 2 }, warn: false, percent: true, color: '#f5a524' } }), 1)[3].config;
    expect(bar.cornerRadius).toBeCloseTo((bar.width as number) / 2);
  });

  it('uses warning colours when asked', () => {
    const warned = meter({ meter: { level: { from: 0, to: 100 }, warn: true, percent: true, color: '#38bdf8' } });
    expect(at(warned, 2)[3].config.fill).toBe('#22c55e');
    expect(at(warned, 6.5)[3].config.fill).toBe('#f5a524');
    expect(at(warned, 9.6)[3].config.fill).toBe('#ef4444');
  });

  it('fills a tall meter from the bottom, with the label and percentage stacked on top', () => {
    const nodes = at(meter({ width: 80, height: 400 }), 5);
    expect(nodes.map((n) => n.kind)).toEqual(['Text', 'Text', 'Rect', 'Rect']);
    expect(nodes[0].config).toMatchObject({ align: 'center', y: 0 });
    expect(nodes[1].config).toMatchObject({ align: 'center', y: 35 });
    const track = nodes[2].config;
    const bar = nodes[3].config;
    expect(track).toMatchObject({ y: 82, height: 318, cornerRadius: 40 });
    expect((bar.y as number) + (bar.height as number)).toBeCloseTo(396);
    expect(bar.height).toBeCloseTo(155);
  });

  it("draws an unlabelled meter's percentage in the theme's text colour and the scene font", () => {
    const bare = meter({ text: undefined });
    const percent = (project: Partial<Project>) => describeItem(bare, { ...REST, age: 5 }, drawContext({ ...defaultProject(), items: [bare], ...project }, noIcons)).children[0].config;
    expect(percent({ theme: { base: 'paper' } })).toMatchObject({ text: '50%', fill: '#1c2116', fontFamily: 'Plus Jakarta Sans' });
    expect(percent({ theme: { base: 'paper' }, font: 'mono' })).toMatchObject({ fontFamily: 'JetBrains Mono' });
    expect(percent({})).toMatchObject({ text: '50%', fill: '#f4f4f5', fontFamily: 'Inter' });
  });

  it('drops the header when there is no label and no percentage', () => {
    const bare = meter({ text: undefined, meter: { level: { from: 50, to: 50 }, warn: false, percent: false, color: '#f5a524' } });
    const nodes = at(bare, 1);
    expect(nodes.map((n) => n.kind)).toEqual(['Rect', 'Rect']);
    expect(nodes[0].config).toMatchObject({ y: 0, height: 96 });
  });

  it('never draws outside a tiny meter', () => {
    for (const node of at(meter({ width: 6, height: 4 }), 10)) {
      expect(node.config.width as number).toBeGreaterThanOrEqual(0);
      expect(node.config.height as number).toBeGreaterThanOrEqual(0);
      expect((node.config.x as number) + (node.config.width as number)).toBeLessThanOrEqual(6 + 1e-9);
      expect((node.config.y as number) + (node.config.height as number)).toBeLessThanOrEqual(4 + 1e-9);
      if (node.config.cornerRadius !== undefined) expect(node.config.cornerRadius as number).toBeGreaterThanOrEqual(0);
    }
  });

  it('shrinks the header to fit a short meter and still shows the bar inside it', () => {
    const nodes = at(meter({ height: 50 }), 10);
    expect(nodes.map((n) => n.kind)).toEqual(['Text', 'Text', 'Rect', 'Rect']);
    expect(nodes[0].config.fontSize as number).toBeLessThan(28);
    expect(nodes[0].config.fontSize as number).toBeGreaterThanOrEqual(8);
    for (const node of nodes) expect((node.config.y as number) + (node.config.height as number)).toBeLessThanOrEqual(50 + 1e-9);
    expect(nodes[3].config.height as number).toBeGreaterThan(0);
  });

  it('hides the header when there is no room, keeping the track inside the meter', () => {
    const nodes = at(meter({ height: 20 }), 10);
    expect(nodes.map((n) => n.kind)).toEqual(['Rect', 'Rect']);
    expect(nodes[0].config).toMatchObject({ y: 0, height: 20 });
    const tiny = at(meter({ height: 6 }), 10);
    expect(tiny[0].config).toMatchObject({ y: 0, height: 6 });
    expect(tiny[1].config.height as number).toBeGreaterThan(0);
  });
});

describe('routing around items over time', () => {
  it('routes around items on screen with the line, not items shown at other times', () => {
    const project = defaultProject();
    const a = make('rect', { id: 'a', x: 0, y: 0, width: 100, height: 50, start: 0, end: 10 });
    const b = make('rect', { id: 'b', x: 0, y: 600, width: 100, height: 50, start: 0, end: 10 });
    const later = make('rect', { id: 'later', x: -100, y: 300, width: 300, height: 60, start: 12, end: 20 });
    const line = make('arrow', { id: 'ab', start: 0, end: 10, link: { from: { item: 'a' }, to: { item: 'b' }, route: 'elbow', dash: false, heads: 'end' } });
    project.items = [a, b, later, line];
    expect(linkPath(line, drawContext(project, () => undefined))).toEqual([
      [50, 60],
      [50, 590],
    ]);
    project.items = [a, b, { ...later, start: 5 }, line];
    expect(linkPath(line, drawContext(project, () => undefined)).length).toBeGreaterThan(2);
  });
});

describe('routing while a line fades out', () => {
  it('ignores items that only appear while the line is leaving', () => {
    const a = make('rect', { id: 'a', x: 0, y: 0, width: 100, height: 50, start: 0, end: 20 });
    const b = make('rect', { id: 'b', x: 0, y: 600, width: 100, height: 50, start: 0, end: 20 });
    const fade = (duration: number) => ({ type: 'fade' as const, duration, easing: 'linear' as const });
    const line = make('arrow', { id: 'ab', start: 0, end: 10, animIn: fade(0.5), animOut: fade(1), link: { from: { item: 'a' }, to: { item: 'b' }, route: 'elbow', dash: false, heads: 'end' } });
    const during = make('rect', { id: 'x', x: -100, y: 300, width: 300, height: 60, start: 9.5, end: 20 });
    const without = linkPath(line, drawContext({ ...defaultProject(), items: [a, b, line] }, () => undefined), 1);
    const withBox = linkPath(line, drawContext({ ...defaultProject(), items: [a, b, during, line] }, () => undefined), 1);
    expect(withBox).toEqual(without);
    const whileShown = { ...during, start: 5 };
    expect(linkPath(line, drawContext({ ...defaultProject(), items: [a, b, whileShown, line] }, () => undefined), 1)).not.toEqual(without);
  });
});

describe('drawContext', () => {
  it('collects bounds and obstacles of placed items, not lines', () => {
    const box = make('rect');
    const line = make('line');
    const context = drawContext({ ...defaultProject(), items: [box, line] }, noIcons);
    expect(context.bounds(box.id)).toMatchObject({ x: box.x, width: box.width });
    expect(context.bounds(line.id)).toBeUndefined();
    expect(context.obstacles).toHaveLength(1);
  });
});

describe('describeItem loops', () => {
  const pinged = (type: 'rect' | 'circle' | 'text') => make(type, { width: 100, height: 50, loop: { ...newLoop('ping'), color: '#38bdf8' } });

  it('draws ping rings behind the item, growing and fading, apart from the item itself', () => {
    const desc = describeItem(pinged('rect'), { ...REST, rings: [0, 0.5] }, ctx());
    const rings = desc.behind!;
    expect(rings[0]).toMatchObject({ kind: 'Rect', config: { x: -6, y: -6, width: 112, height: 62, stroke: '#38bdf8', strokeWidth: 3, opacity: 0.9, cornerRadius: 22 } });
    const g = 6 + 40 * (1 - Math.pow(0.5, 3));
    expect(rings[1].config.x).toBeCloseTo(-g);
    expect(rings[1].config.width).toBeCloseTo(100 + 2 * g);
    expect(rings[1].config.opacity).toBeCloseTo(0.9 * 0.25);
    expect(rings[1].config.fill).toBeUndefined();
    // The item's own nodes (and so its selection box) stay its own size.
    expect(desc.children.map((n) => n.kind)).toEqual(['Rect']);
    expect(describeItem(pinged('rect'), REST, ctx()).behind).toEqual([]);
  });

  it('rings circles with ellipses and other items with rounded rects', () => {
    expect(describeItem(pinged('circle'), { ...REST, rings: [0] }, ctx()).behind![0]).toMatchObject({ kind: 'Ellipse', config: { radiusX: 56, radiusY: 31 } });
    expect(describeItem(pinged('text'), { ...REST, rings: [0] }, ctx()).behind![0].config.cornerRadius).toBe(18);
  });

  it('adds the loop rotation to the item rotation', () => {
    expect(describeItem(make('rect', { rotation: 10 }), { ...REST, rotation: 90 }, ctx()).group.rotation).toBe(100);
  });
});

describe('frameAt and the loop timing in drawContext', () => {
  const instant = { type: 'none' as const, duration: 0, easing: 'easeOut' as const };

  it('pulses a server when the flow dots reach it', () => {
    const project = defaultProject();
    const user = make('rect', { id: 'user', x: 0, y: 0, width: 100, height: 50, start: 0, end: 30 });
    const server = make('rect', { id: 'server', x: 0, y: 400, width: 100, height: 50, start: 0, end: 30, animIn: instant, loop: { ...newLoop('pulse'), on: 'arrivals' } });
    const req = make('arrow', {
      id: 'req',
      start: 0,
      end: 30,
      animIn: instant,
      link: { from: { item: 'user' }, to: { item: 'server' }, route: 'straight', dash: false, heads: 'end', flow: { dots: 3, speed: 100, color: '#f5a524' } },
    });
    project.items = [user, server, req];
    const ctx = drawContext(project, () => undefined);
    const arrivals = ctx.arrivals('server');
    expect(arrivals.length).toBeGreaterThan(3);
    expect(arrivals[0]).toBeCloseTo(3.3);
    expect(frameAt(server, arrivals[0] + 0.25, ctx).scale).toBeCloseTo(1.1);
    expect(ctx.startOf('user')).toBe(0);
    expect(ctx.startOf('nope')).toBeUndefined();
  });

  it('still shows flow dots and arrivals when the line\'s ends overlapped as its dots started', () => {
    const project = defaultProject();
    const a = make('rect', { id: 'a', x: 0, y: 0, width: 100, height: 50, start: 0, end: 30 });
    const b = make('rect', {
      id: 'b',
      x: 0,
      y: 0,
      width: 100,
      height: 50,
      start: 0,
      end: 30,
      loop: { ...newLoop('pulse'), on: 'arrivals' },
      moves: [{ start: 1, end: 2, easing: 'linear', to: [600, 25] }],
    });
    const req = make('arrow', {
      id: 'req',
      start: 0,
      end: 30,
      animIn: instant,
      link: { from: { item: 'a' }, to: { item: 'b' }, route: 'straight', dash: false, heads: 'end', flow: { dots: 3, speed: 100, color: '#f5a524' } },
    });
    project.items = [a, b, req];
    const c = drawContext(project, () => undefined);
    expect(describeItem(req, { ...REST, age: 5 }, c).children.some((n) => n.kind === 'Ellipse')).toBe(true);
    expect(c.arrivals('b').length).toBeGreaterThan(0);
  });

  it('works out arrivals quickly for busy scenes', () => {
    const project = defaultProject();
    const server = make('rect', { id: 'server', x: 500, y: 1500, width: 100, height: 50, start: 0, end: 120, loop: { ...newLoop('ping'), on: 'arrivals' } });
    const users = Array.from({ length: 10 }, (_, i) => make('rect', { id: `u${i}`, x: i * 100, y: 0, width: 80, height: 50, start: 0, end: 120 }));
    const arrows = users.map((u, i) =>
      make('arrow', { id: `a${i}`, start: 0, end: 120, link: { from: { item: u.id }, to: { item: 'server' }, route: 'elbow', dash: false, heads: 'end', flow: { dots: 50, speed: 2000, color: '#f5a524' } } }),
    );
    project.items = [server, ...users, ...arrows];
    const begin = performance.now();
    const ctx = drawContext(project, () => undefined);
    for (let f = 0; f < 30; f++) frameAt(server, 60 + f / 30, ctx);
    expect(performance.now() - begin).toBeLessThan(300);
  });
});

describe('describeItem glow', () => {
  const glowing = (type: ItemType, over: Partial<Item> = {}) => make(type, { glow: newGlow([{ from: 0, to: null }]), ...over });
  const lit = { ...REST, glow: 0.5 };
  const halo = { shadowColor: '#f5a524', shadowOpacity: 1, opacity: 0.5 };

  it('draws nothing extra while the glow is off', () => {
    expect(describeItem(glowing('rect'), REST, ctx()).behind).toEqual([]);
  });

  it('puts two filled copies, a rim larger, behind a box: a wide soft halo and a tight bright one', () => {
    const [far, near] = describeItem(glowing('rect', { width: 100, height: 50 }), lit, ctx()).behind!;
    expect(far.kind).toBe('Rect');
    expect(far.config).toMatchObject({ x: -3, y: -3, width: 106, height: 56, fill: '#f5a524', strokeWidth: 0, shadowBlur: 44, ...halo });
    expect(near.config).toMatchObject({ x: -3, y: -3, width: 106, height: 56, fill: '#f5a524', shadowBlur: 12, ...halo });
  });

  it('rings the outline of a box without fill, instead of filling it', () => {
    const rect = glowing('rect', { width: 100, height: 50, style: { ...make('rect').style, fill: 'transparent', strokeWidth: 2 } });
    const [node] = describeItem(rect, lit, ctx()).behind!;
    expect(node.config).toMatchObject({ x: -3, y: -3, width: 106, height: 56, fillEnabled: false, stroke: '#f5a524', strokeWidth: 3, ...halo });
  });

  it('glows around circles, pills, meter tracks and along plain text', () => {
    expect(describeItem(glowing('circle', { width: 100, height: 100 }), lit, ctx()).behind![0].config).toMatchObject({ radiusX: 53, radiusY: 53, fill: '#f5a524' });
    const text = glowing('text');
    const plain = describeItem({ ...text, text: { ...text.text!, pill: { ...text.text!.pill, enabled: false } } }, lit, ctx()).behind![0];
    expect(plain).toMatchObject({ kind: 'Text', config: { fill: '#f5a524', text: text.text!.content } });
    const pill = describeItem({ ...text, text: { ...text.text!, pill: { ...text.text!.pill, enabled: true } } }, lit, ctx()).behind![0];
    expect(pill.kind).toBe('Rect');
    const meter = glowing('meter', { text: meterLabel('RAM') });
    const { children, behind } = describeItem(meter, lit, ctx());
    const track = children.find((c) => c.kind === 'Rect')!;
    expect(behind![0].config).toMatchObject({ y: (track.config.y as number) - 3, fill: '#f5a524' });
  });

  it('glows along the typed part of the text only', () => {
    const text = glowing('text', { animIn: { type: 'typewriter', duration: 1, easing: 'linear' } });
    const node = describeItem(text, { ...lit, textProgress: 0.5 }, ctx()).behind![0];
    expect(node.config.text).toBe(text.text!.content.slice(0, Math.round(text.text!.content.length / 2)));
  });

  it('composites a see-through glowing item with its glow, so the glow copy never shows through it', () => {
    const rect = glowing('rect');
    expect(describeItem(rect, { ...lit, opacity: 0.3 }, ctx()).isolate).toBe(true);
    expect(describeItem({ ...rect, opacity: 0.5 }, lit, ctx()).isolate).toBe(true);
    expect(describeItem(rect, lit, ctx()).isolate).toBe(false);
    expect(describeItem(rect, { ...REST, opacity: 0.3 }, ctx()).isolate).toBe(false);
  });

  it('draws an icon again in the glow colour, with thicker strokes so a rim shows', () => {
    const icons: IconLookup = (name, color, strokeWidth) => ({ name, color, strokeWidth }) as unknown as CanvasImageSource;
    const icon = glowing('icon');
    const [node] = describeItem(icon, lit, ctx({ icon: icons })).behind!;
    expect(node.kind).toBe('Image');
    expect(node.config.image).toEqual({ name: 'database', color: '#f5a524', strokeWidth: icon.style.strokeWidth + 1 });
  });

  it('spreads further with strength, and keeps glow behind ping rings', () => {
    const rect = glowing('rect', { glow: { ...newGlow([{ from: 0, to: null }]), strength: 2 }, loop: newLoop('ping') });
    const behind = describeItem(rect, { ...lit, rings: [0.5] }, ctx()).behind!;
    expect(behind.map((node) => node.config.shadowBlur)).toEqual([88, 24, undefined]);
  });

  it('glows along the drawn part of a line or arrow, heads included, without dashes', () => {
    const bounds = (id: string): Bounds | undefined => (id === 'a' ? { x: 0, y: 0, width: 100, height: 100, round: false } : id === 'b' ? { x: 400, y: 0, width: 100, height: 100, round: false } : undefined);
    const link: Link = { from: { item: 'a' }, to: { item: 'b' }, route: 'straight', dash: true, heads: 'end' };
    const arrow = glowing('arrow', { link });
    const { children, behind } = describeItem(arrow, lit, ctx({ bounds }));
    expect(behind![0]).toMatchObject({ kind: 'Arrow', config: { points: children[0].config.points, stroke: '#f5a524', fill: '#f5a524', dashEnabled: false, ...halo } });
    expect(behind![0].config.strokeWidth).toBe((children[0].config.strokeWidth as number) + 6);
    expect(describeItem(arrow, { ...lit, drawProgress: 0 }, ctx({ bounds })).behind).toEqual([]);
  });
});

describe('frameAt with glows', () => {
  it('glows inside the window and dims other items under a spotlight, but not the followed caption', () => {
    const project = {
      ...defaultProject(),
      items: [
        make('rect', { id: 'a', start: 0, end: 10, glow: { ...newGlow([{ item: 'cap' }]), focus: true } }),
        make('rect', { id: 'b', start: 0, end: 10 }),
        make('text', { id: 'cap', start: 2, end: 4 }),
      ],
    };
    const c = drawContext(project, noIcons);
    expect(frameAt(project.items[0], 3, c).glow).toBe(1);
    expect(frameAt(project.items[1], 3, c).opacity).toBeCloseTo(0.3);
    expect(frameAt(project.items[2], 3, c).opacity).toBe(1);
    expect(frameAt(project.items[1], 5, c).opacity).toBe(1);
    expect(backdropOpacity(c, 3)).toBeCloseTo(0.3);
    expect(backdropOpacity(c, 5)).toBe(1);
  });
});

describe('moving items', () => {
  const box = (id: string, x: number, y: number, over: Partial<Item> = {}): Item => ({
    ...createItem('rect', { center: { x, y }, time: 0, projectDuration: 10, existing: [] }),
    id,
    start: 0,
    end: 10,
    width: 200,
    height: 100,
    x: x - 100,
    y: y - 50,
    ...over,
  });
  const arrow = (id: string, from: string, to: string): Item => ({
    ...createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }),
    id,
    start: 0,
    end: 10,
    link: { from: { item: from, side: 'right' }, to: { item: to, side: 'left' }, route: 'straight', dash: false, heads: 'end' },
  });
  const project = (items: Item[]) => ({ ...defaultProject(), items });

  it('gives bounds where its moves put it at t, scaled about its centre', () => {
    const b = box('b', 600, 300, { moves: [{ start: 1, end: 2, easing: 'linear', to: [600, 700], scale: 2 }] });
    const ctx = drawContext(project([b]), noIcons);
    expect(ctx.bounds('b')).toMatchObject({ x: 500, y: 250, width: 200, height: 100 });
    expect(ctx.bounds('b', 0.5)).toMatchObject({ x: 500, y: 250 });
    expect(ctx.bounds('b', 3)).toMatchObject({ x: 400, y: 600, width: 400, height: 200 });
  });

  it('routes attached arrows to where the item is at t', () => {
    const a = box('a', 200, 300);
    const b = box('b', 600, 300, { moves: [{ start: 1, end: 2, easing: 'linear', to: [600, 700] }] });
    const link = arrow('l', 'a', 'b');
    const ctx = drawContext(project([a, b, link]), noIcons);
    // Arrows stop END_GAP (10 px) short of the side they point at.
    expect(linkPath(link, ctx, 0).at(-1)).toEqual([490, 300]);
    expect(linkPath(link, ctx, 3).at(-1)).toEqual([490, 700]);
  });

  it('puts an item riding a line on its path, and frameAt draws it there', () => {
    const a = box('a', 200, 300);
    const b = box('b', 600, 300);
    const link = arrow('l', 'a', 'b');
    const packet = box('p', 0, 0, { width: 40, height: 40, x: -20, y: -20, moves: [{ start: 1, end: 2, easing: 'linear', along: { line: 'l', reverse: false, turn: false } }] });
    const ctx = drawContext(project([a, b, link, packet]), noIcons);
    // The arrow runs from (310, 300) to (490, 300); halfway is (400, 300). The packet rests at (0, 0).
    const r = frameAt(packet, 1.5, ctx);
    expect([r.dx, r.dy]).toEqual([400, 300]);
    expect(r.pose?.center).toEqual([400, 300]);
  });

  it("doesn't let a packet riding a line push that line's elbow around", () => {
    const a = box('a', 200, 300);
    const b = box('b', 600, 700);
    const link = { ...arrow('l', 'a', 'b'), link: { ...arrow('l', 'a', 'b').link!, route: 'elbow' as const } };
    const packet = box('p', 400, 500, { width: 120, height: 120, x: 340, y: 440, moves: [{ start: 5, end: 6, easing: 'linear', along: { line: 'l', reverse: false, turn: false } }] });
    const without = linkPath(link, drawContext(project([a, b, link]), noIcons), 1);
    expect(linkPath(link, drawContext(project([a, b, link, packet]), noIcons), 1)).toEqual(without);
  });

  it('refuses a line attached to the moving item itself', () => {
    const a = box('a', 200, 300, { moves: [{ start: 0, end: 1, easing: 'linear', along: { line: 'l', reverse: false, turn: false } }] });
    const b = box('b', 600, 300);
    const ctx = drawContext(project([a, b, arrow('l', 'a', 'b')]), noIcons);
    expect(frameAt(a, 0.5, ctx).pose?.center).toEqual([200, 300]);
  });

  it('survives a cycle: two items riding lines attached to each other', () => {
    const a = box('a', 200, 300, { moves: [{ start: 0, end: 1, easing: 'linear', along: { line: 'l2', reverse: false, turn: false } }] });
    const b = box('b', 600, 300, { moves: [{ start: 0, end: 1, easing: 'linear', along: { line: 'l1', reverse: false, turn: false } }] });
    const c = box('c', 400, 900);
    const ctx = drawContext(project([a, b, c, arrow('l1', 'a', 'c'), arrow('l2', 'b', 'c')]), noIcons);
    const r = frameAt(a, 0.5, ctx);
    expect(Number.isFinite(r.dx) && Number.isFinite(r.dy)).toBe(true);
  });
});

describe('describeItem with a pose', () => {
  it("draws the pose's opacity and colours", () => {
    const rect = make('rect', { opacity: 1, moves: [{ start: 0, end: 1, easing: 'linear', fill: '#ffffff', opacity: 0 }] });
    const base = { ...rect, style: { ...rect.style, fill: '#000000' } };
    const project = { ...defaultProject(), items: [base] };
    const r = frameAt(base, 0.5, drawContext(project, noIcons));
    const desc = describeItem(base, r, ctx());
    expect(desc.group.opacity).toBeCloseTo(0.5);
    expect(desc.children[0].config.fill).toBe('#808080');
  });

  it("colours a meter's bar from the pose", () => {
    const plain = make('meter');
    // A steady half-full bar, so the bar is drawn at any time.
    const meter = { ...plain, meter: { ...plain.meter!, level: { from: 50, to: 50 }, warn: false }, moves: [{ start: 0, end: 1, easing: 'linear' as const, color: '#ef4444' }] };
    const r = frameAt(meter, 2, drawContext({ ...defaultProject(), items: [meter] }, noIcons));
    const bar = describeItem(meter, r, ctx()).children.filter((c) => c.kind === 'Rect').at(-1)!;
    expect(bar.config.fill).toBe('#ef4444');
  });

  it('blends an icon by drawing its old colour, then its new one on top', () => {
    const icon = make('icon', { icon: { name: 'mail' }, style: { ...make('icon').style, stroke: '#ffffff' }, moves: [{ start: 0, end: 1, easing: 'linear', color: '#ef4444' }] });
    const asked: string[] = [];
    const icons: IconLookup = (_name, color) => {
      asked.push(color);
      return {} as CanvasImageSource;
    };
    const r = frameAt(icon, 0.25, drawContext({ ...defaultProject(), items: [icon] }, icons));
    const { children } = describeItem(icon, r, ctx({ icon: icons }));
    expect(children.map((c) => c.kind)).toEqual(['Image', 'Image']);
    expect(children[1].config.opacity).toBeCloseTo(0.25);
    expect(asked.slice(-2)).toEqual(['#ffffff', '#ef4444']);
  });
});

describe('steps', () => {
  it('draw context poses, spans and starts come from the steps', () => {
    const a = { ...make('rect'), id: 'a', start: 0, end: 20 };
    const p = { ...defaultProject(), duration: 20, items: [a], steps: [{ ...newStep('s1'), add: ['a'] }, { ...newStep('s2'), move: { a: { to: [900, 900] as [number, number] } } }] };
    const ctx = drawContext(p, noIcons);
    expect(ctx.spanOf('s2')).toEqual({ start: 3, end: 20 });
    expect(ctx.startOf('s2')).toBe(3);
    expect(ctx.bounds('a', 10)).toMatchObject({ x: 900 - a.width / 2, y: 900 - a.height / 2 });
  });

  it("a spotlight that follows a step keeps that step's caption bright", () => {
    const a = { ...make('rect'), id: 'a', start: 0, end: 20, glow: { ...newGlow([{ item: 's2' }]), focus: true } };
    const b = { ...make('rect'), id: 'b', start: 0, end: 20 };
    const p = { ...defaultProject(), duration: 20, items: [a, b], steps: [{ ...newStep('s1'), add: ['a'] }, { ...newStep('s2'), say: 'Two' }] };
    const ctx = drawContext(p, noIcons);
    const shown = effectiveProject(p).items;
    const caption = shown.find((item) => item.id === '#s2')!;
    expect(frameAt(caption, 10, ctx).opacity).toBe(1);
    expect(frameAt(shown.find((item) => item.id === 'b')!, 10, ctx).opacity).toBeLessThan(1);
  });
});

describe('image items', () => {
  const picture = (width = 200, height = 100): LoadedImage => ({ source: { tag: 'bitmap' } as unknown as CanvasImageSource, width, height });
  const item = (over: Partial<Item> = {}) => ({
    ...createItem('image', { center: { x: 300, y: 300 }, time: 0, projectDuration: 10, existing: [], imageFile: 'a.png', imageSize: { width: 200, height: 100 } }),
    start: 0,
    end: 10,
    ...over,
  });
  const describeAt = (it: ReturnType<typeof item>, lookup: (file: string, size: number) => LoadedImage | 'missing' | undefined, placeholders = false, t = 1) => {
    const project = { ...defaultProject(), items: [it] };
    const c = drawContext(project, () => undefined, lookup, placeholders);
    return describeItem(it, frameAt(it, t, c), c, t);
  };

  it('draws the picture cropped to its frame', () => {
    const d = describeAt(item(), () => picture());
    expect(d.children).toHaveLength(1);
    expect(d.children[0]).toMatchObject({ kind: 'Image', config: { x: 0, y: 0, width: 600, height: 300, crop: { x: 0, y: 0, width: 200, height: 100 }, cornerRadius: 0 } });
  });

  it('puts a fill behind and the border on top, with the corner radius', () => {
    const it = item({ style: { fill: '#111111', stroke: '#ffffff', strokeWidth: 4, cornerRadius: 20 } });
    const kinds = describeAt(it, () => picture()).children.map((c) => [c.kind, c.config.fill ?? c.config.stroke, c.config.cornerRadius]);
    expect(kinds).toEqual([
      ['Rect', '#111111', 20],
      ['Image', undefined, 20],
      ['Rect', '#ffffff', 20],
    ]);
  });

  it('cuts a circle with half its side as the radius', () => {
    const it = item({ width: 200, height: 200, image: { file: 'a.png', fit: 'cover', shape: 'circle' } });
    expect(describeAt(it, () => picture()).children[0].config.cornerRadius).toBe(100);
  });

  it('shows a GIF frame by the time since it appeared', () => {
    const frames = [{ f: 0 }, { f: 1 }] as unknown as CanvasImageSource[];
    const gif: LoadedImage = { ...picture(), source: frames[0], frames, delays: [0.2, 0.2] };
    expect(describeAt(item({ start: 1 }), () => gif, false, 1.1).children[0].config.image).toBe(frames[0]);
    expect(describeAt(item({ start: 1 }), () => gif, false, 1.3).children[0].config.image).toBe(frames[1]);
  });

  it('shows a dashed placeholder with the file name only in the editor, and nothing in the export', () => {
    const editor = describeAt(item(), () => 'missing', true);
    expect(editor.children.map((c) => c.kind)).toEqual(['Rect', 'Text']);
    expect(editor.children[0].config.dash).toEqual([12, 8]);
    expect(String(editor.children[1].config.text)).toContain('a.png');
    expect(describeAt(item(), () => 'missing', false).children).toEqual([]);
    expect(describeAt(item(), () => undefined, false).children).toEqual([]);
  });

  it('draws only the placeholder while the picture is missing or loading: no fill, border, glow or rings in the editor, nothing in the export', () => {
    const styled = item({
      style: { fill: '#111111', stroke: '#ffffff', strokeWidth: 4, cornerRadius: 20 },
      glow: { windows: [{ from: 0, to: null }], color: '#f5a524', strength: 1, breathe: false, focus: false },
      loop: newLoop('ping'),
    });
    const resolved = { ...REST, rings: [0.5], glow: 1 };
    for (const look of ['missing', undefined] as const) {
      const editor = describeItem(styled, resolved, ctx({ image: () => look, placeholders: true }));
      expect(editor.children.map((c) => [c.kind, c.config.fill, c.config.stroke])).toEqual([
        ['Rect', undefined, '#8a8a90'],
        ['Text', '#8a8a90', undefined],
      ]);
      expect(editor.behind).toEqual([]);
      const video = describeItem(styled, resolved, ctx({ image: () => look }));
      expect(video.children).toEqual([]);
      expect(video.behind).toEqual([]);
    }
    // With the picture, the same item has its fill, border, glow and rings.
    const drawn = describeItem(styled, resolved, ctx({ image: () => picture() }));
    expect(drawn.children.map((c) => c.kind)).toEqual(['Rect', 'Image', 'Rect']);
    expect(drawn.behind).toHaveLength(3);
  });

  it('glows from its frame, like a box', () => {
    const it = item({ glow: { windows: [{ from: 0, to: null }], color: '#f5a524', strength: 1, breathe: false, focus: false } });
    const d = describeAt(it, () => picture());
    expect(d.behind?.length).toBe(2);
    expect(d.behind?.every((n) => n.kind === 'Rect' && n.config.fill === '#f5a524')).toBe(true);
  });

  it('asks for SVGs at the size it draws them', () => {
    const sizes: number[] = [];
    describeAt(item(), (_file, size) => {
      sizes.push(size);
      return picture();
    });
    expect(sizes).toEqual([1216]);
  });
});

describe('fonts, pill outlines and shadows', () => {
  const paper = buildTheme({ base: 'paper' });
  const soft = { shadowForStrokeEnabled: false, shadowColor: '#1c2116', shadowOpacity: 0.16, shadowBlur: 24, shadowOffsetX: 0, shadowOffsetY: 10 };
  const hard = { shadowForStrokeEnabled: false, shadowColor: '#1c2116', shadowOpacity: 1, shadowBlur: 0, shadowOffsetX: 8, shadowOffsetY: 8 };
  const withText = (text: Partial<NonNullable<Item['text']>>) => {
    const base = make('text');
    return make('text', { text: { ...base.text!, ...text } });
  };
  const first = (item: Item, theme = paper) => describeItem(item, REST, ctx({ theme })).children[0].config;
  const styled = (item: Item, shadow?: 'soft' | 'hard'): Item => ({ ...item, style: { ...item.style, ...(shadow && { shadow }) } });

  it('draws text in the item font, Inter when none, and weight 800', () => {
    expect(describeItem(withText({ font: 'mono' }), REST, ctx()).children[0].config.fontFamily).toBe('JetBrains Mono');
    expect(describeItem(withText({}), REST, ctx()).children[0].config.fontFamily).toBe('Inter');
    expect(describeItem(withText({ fontWeight: 800 }), REST, ctx()).children[0].config.fontStyle).toBe('800');
  });

  it('draws box labels in the label font', () => {
    const rect = make('rect', { text: { ...defaultLabel(), font: 'jakarta' } });
    expect(describeItem(rect, REST, ctx()).children[1].config.fontFamily).toBe('Plus Jakarta Sans');
  });

  it('outlines a pill with its border colour, and not when absent or transparent', () => {
    const pill = { enabled: true, color: '#333333', padding: 16 };
    expect(describeItem(withText({ pill: { ...pill, border: '#1c2116' } }), REST, ctx()).children[0].config).toMatchObject({ stroke: '#1c2116', strokeWidth: 3 });
    expect(describeItem(withText({ pill }), REST, ctx()).children[0].config).not.toHaveProperty('stroke');
    expect(describeItem(withText({ pill: { ...pill, border: 'transparent' } }), REST, ctx()).children[0].config).not.toHaveProperty('stroke');
  });

  it('shadows a rect from the theme, and not without one', () => {
    expect(first(styled(make('rect'), 'soft'))).toMatchObject(soft);
    expect(first(styled(make('rect'), 'hard'))).toMatchObject(hard);
    expect(first(make('rect'))).not.toHaveProperty('shadowColor');
    expect(first(make('rect'))).not.toHaveProperty('shadowForStrokeEnabled');
  });

  it('shadows a circle from the theme, and not without one', () => {
    expect(first(styled(make('circle'), 'soft'))).toMatchObject(soft);
    expect(first(styled(make('circle'), 'hard'))).toMatchObject(hard);
    expect(first(make('circle'))).not.toHaveProperty('shadowColor');
  });

  it('shadows an image frame from the theme, and not without one', () => {
    const picture = { source: {} as CanvasImageSource, width: 100, height: 100 } as LoadedImage;
    const image = make('image', { width: 200, height: 100, image: { file: 'a.png', fit: 'cover', shape: 'rect' } });
    const look = (item: Item) => describeItem(item, REST, ctx({ theme: paper, image: () => picture })).children[0].config;
    expect(look(styled(image, 'soft'))).toMatchObject(soft);
    expect(look(styled(image, 'hard'))).toMatchObject(hard);
    expect(look(image)).not.toHaveProperty('shadowColor');
    const filled = styled({ ...image, style: { ...image.style, fill: '#ffffff' } }, 'hard');
    expect(look(filled)).toMatchObject(hard);
    const drawn = describeItem(filled, REST, ctx({ theme: paper, image: () => picture })).children;
    expect(drawn[drawn.length - 1].config).not.toHaveProperty('shadowColor');
  });

  it('draws no shadow for a kind it does not know (a newer save)', () => {
    const rect = { ...make('rect'), style: { ...make('rect').style, shadow: 'blurry' as 'soft' } };
    expect(first(rect)).not.toHaveProperty('shadowColor');
  });

  it('keeps the glow halo centred on an item with a drop shadow', () => {
    const rect = styled(make('rect', { glow: newGlow([{ from: 0, to: null }]) }), 'hard');
    const behind = describeItem(rect, { ...REST, glow: 0.5 }, ctx({ theme: paper })).behind ?? [];
    expect(behind.length).toBeGreaterThan(0);
    for (const node of behind) expect(node.config).toMatchObject({ shadowOffsetX: 0, shadowOffsetY: 0 });
  });
});
