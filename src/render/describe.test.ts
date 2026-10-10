import { describe, expect, it } from 'vitest';
import { describeItem, iconRenderSize, type BoundsLookup, type IconLookup } from './describe';
import type { Bounds } from './connectors';
import { REST } from '../engine/resolveItem';
import { createItem, defaultLabel } from '../model/createItem';
import type { Item, ItemType } from '../model/types';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const noIcons: IconLookup = () => undefined;
const make = (type: ItemType, over: Partial<Item> = {}): Item => ({
  ...createItem(type, { center: { x: 200, y: 100 }, time: 0, projectDuration: 10, existing: [], measure }),
  ...over,
});
const kinds = (item: Item, resolved = REST, icons = noIcons) => describeItem(item, resolved, icons).children.map((c) => c.kind);

describe('describeItem group', () => {
  it('sits at the item center plus the animation offset', () => {
    const rect = make('rect', { x: 10, y: 20, width: 100, height: 50, rotation: 30, opacity: 0.5 });
    const { group } = describeItem(rect, { ...REST, dx: 5, dy: -5, scale: 0.8, opacity: 0.5 }, noIcons);
    expect(group).toEqual({ x: 65, y: 40, offsetX: 50, offsetY: 25, rotation: 30, scaleX: 0.8, scaleY: 0.8, opacity: 0.25 });
  });
});

describe('describeItem shapes', () => {
  it('draws a rect with a centered label', () => {
    const rect = make('rect', { text: defaultLabel() });
    const { children } = describeItem(rect, REST, noIcons);
    expect(children.map((c) => c.kind)).toEqual(['Rect', 'Text']);
    expect(children[1].config).toMatchObject({ text: 'Label', align: 'center', verticalAlign: 'middle', width: rect.width });
  });

  it('caps the corner radius at half the shortest side', () => {
    const rect = make('rect', { width: 100, height: 40, style: { ...make('rect').style, cornerRadius: 999 } });
    expect(describeItem(rect, REST, noIcons).children[0].config.cornerRadius).toBe(20);
  });

  it('draws circles as ellipses filling the box', () => {
    const circle = make('circle', { width: 200, height: 100 });
    expect(describeItem(circle, REST, noIcons).children[0]).toMatchObject({
      kind: 'Ellipse',
      config: { x: 100, y: 50, radiusX: 100, radiusY: 50 },
    });
  });

  it('draws lines only up to the draw progress', () => {
    const line = make('line', { width: 300, height: 24 });
    const { children } = describeItem(line, { ...REST, drawProgress: 0.5 }, noIcons);
    expect(children).toHaveLength(1);
    expect(children[0]).toMatchObject({ kind: 'Line', config: { points: [0, 12, 150, 12] } });
  });

  it('omits a line with no progress', () => {
    expect(kinds(make('line'), { ...REST, drawProgress: 0 })).toEqual([]);
  });

  it('gives arrows a pointer filled with the stroke color', () => {
    const arrow = make('arrow');
    const [node] = describeItem(arrow, REST, noIcons).children;
    expect(node.kind).toBe('Arrow');
    expect(node.config.fill).toBe(arrow.style.stroke);
  });
});

describe('describeItem text', () => {
  it('slices text for the typewriter and left-aligns while typing', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, content: 'Hello world' } });
    const [node] = describeItem(text, { ...REST, textProgress: 0.5 }, noIcons).children;
    expect(node.config).toMatchObject({ text: 'Hello ', align: 'left' });
  });

  it('draws a pill behind the text when enabled', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, pill: { enabled: true, color: '#333333', padding: 16 } } });
    const { children } = describeItem(text, REST, noIcons);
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
    const [node] = describeItem(icon, REST, lookup).children;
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

describe('describeItem connectors', () => {
  const boxes: Record<string, Bounds> = {
    a: { x: 0, y: 0, width: 100, height: 50, round: false },
    b: { x: 300, y: 0, width: 100, height: 50, round: false },
  };
  const lookup: BoundsLookup = (id) => boxes[id];
  const connector = (to = 'b') => make('arrow', { connect: { from: 'a', to, route: 'straight' } });

  it('draws from item to item', () => {
    expect(describeItem(connector(), REST, noIcons, lookup).children[0]).toMatchObject({
      kind: 'Arrow',
      config: { points: [114, 25, 286, 25] },
    });
  });

  it('pivots about the middle of its path', () => {
    const { group } = describeItem(connector(), { ...REST, dy: 10 }, noIcons, lookup);
    expect(group).toMatchObject({ x: 200, y: 35, offsetX: 200, offsetY: 25, rotation: 0 });
  });

  it('draws along the path with draw progress', () => {
    const { children } = describeItem(connector(), { ...REST, drawProgress: 0.5 }, noIcons, lookup);
    expect(children[0].config.points).toEqual([114, 25, 200, 25]);
  });

  it('draws nothing when an end is missing', () => {
    expect(describeItem(connector('gone'), REST, noIcons, lookup).children).toEqual([]);
  });

  it('pads its hit box around the path', () => {
    expect(describeItem(connector(), REST, noIcons, lookup).hitBox).toEqual({ x: 102, y: 13, width: 196, height: 24 });
  });
});

describe('describeItem hit box', () => {
  it('is the item box for placed items', () => {
    expect(describeItem(make('rect', { width: 100, height: 50 }), REST, noIcons).hitBox).toEqual({ x: 0, y: 0, width: 100, height: 50 });
  });
});
