import { describe, expect, it } from 'vitest';
import { describeItem, drawContext, iconRenderSize, type DrawContext, type IconLookup } from './describe';
import type { Bounds } from './geometry';
import { REST } from '../engine/resolveItem';
import { createItem, defaultLabel, linkLabel } from '../model/createItem';
import { defaultProject } from '../model/defaults';
import type { Item, ItemType, Link } from '../model/types';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const noIcons: IconLookup = () => undefined;
const ctx = (over: Partial<DrawContext> = {}): DrawContext => ({
  icon: noIcons,
  bounds: () => undefined,
  obstacles: [],
  background: '#0b0b0c',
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

  it('gives a hit path along the whole route', () => {
    expect(describeItem(arrow(), { ...REST, drawProgress: 0.2 }, linked).hitPath).toEqual([110, 25, 290, 25]);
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
