import { describe, expect, it } from 'vitest';
import { dragPatch, transformPatch } from './transformMath';
import { REST, resolveItem } from '../engine/resolveItem';
import { createItem } from '../model/createItem';
import type { Item, ItemType } from '../model/types';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const make = (type: ItemType, over: Partial<Item> = {}): Item => ({
  ...createItem(type, { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [], measure }),
  ...over,
});

describe('dragPatch', () => {
  it('removes a loop offset when dragged mid-shake', () => {
    const rect = make('rect', { width: 100, height: 50 });
    expect(dragPatch(rect, { ...REST, dx: -8, dy: -30 }, 292, 170)).toEqual({ x: 250, y: 175 });
  });

  it('turns the dropped group center into the rest top-left', () => {
    const rect = make('rect', { width: 100, height: 50 });
    expect(dragPatch(rect, REST, 300, 200)).toEqual({ x: 250, y: 175 });
  });

  it('removes the animation offset when dragged mid-slide', () => {
    const rect = make('rect', { width: 100, height: 50 });
    expect(dragPatch(rect, { ...REST, dy: 30 }, 300, 230)).toEqual({ x: 250, y: 175 });
  });
});

describe('transformPatch', () => {
  it('never saves a loop: removes its scale, offset and spin', () => {
    const rect = make('rect', { width: 100, height: 50, rotation: 10 });
    const mid = { ...REST, scale: 1.1, dx: 12, rotation: 90 };
    expect(transformPatch(rect, mid, { x: 312, y: 200, scaleX: 1.1, scaleY: 1.1, rotation: 100 })).toEqual({
      x: 250,
      y: 175,
      width: 100,
      height: 50,
      rotation: 10,
    });
  });

  it('resizes around the center', () => {
    const rect = make('rect', { width: 100, height: 50 });
    expect(transformPatch(rect, REST, { x: 300, y: 200, scaleX: 2, scaleY: 1, rotation: 0 })).toEqual({
      x: 200, y: 175, width: 200, height: 50, rotation: 0,
    });
  });

  it('divides out the animation scale when resized mid-pop', () => {
    const rect = make('rect', { width: 100, height: 50 });
    const patch = transformPatch(rect, { ...REST, scale: 0.5 }, { x: 300, y: 200, scaleX: 1, scaleY: 0.5, rotation: 0 });
    expect(patch).toMatchObject({ width: 200, height: 50 });
  });

  it('keeps line thickness box height', () => {
    const line = make('line', { width: 300, height: 24 });
    expect(transformPatch(line, REST, { x: 0, y: 0, scaleX: 1.5, scaleY: 3, rotation: 45.123 })).toMatchObject({
      width: 450, height: 24, rotation: 45.12,
    });
  });

  it('scales text font size and pill padding instead of the box', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, pill: { enabled: true, color: '#333333', padding: 16 } } });
    const patch = transformPatch(text, REST, { x: 500, y: 400, scaleX: 2, scaleY: 2, rotation: 0 });
    expect(patch.text).toMatchObject({ fontSize: 128, pill: { padding: 32 } });
    expect(patch.x! + text.width / 2).toBeCloseTo(500);
    expect(patch.y! + text.height / 2).toBeCloseTo(400);
  });

  it('caps scaled text at the limits scene code accepts', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, pill: { enabled: true, color: '#333333', padding: 40 } } });
    const patch = transformPatch(text, REST, { x: 500, y: 400, scaleX: 10, scaleY: 10, rotation: 0 });
    expect(patch.text).toMatchObject({ fontSize: 400, pill: { padding: 200 } });
  });

  it('keeps a circle image square', () => {
    const item = { ...createItem('image', { center: { x: 100, y: 100 }, time: 0, projectDuration: 10, existing: [], imageFile: 'a.png' }), width: 200, height: 200, image: { file: 'a.png', fit: 'cover' as const, shape: 'circle' as const } };
    const r = resolveItem(item, 1);
    const patch = transformPatch(item, r, { x: 100, y: 100, scaleX: 1.5, scaleY: 1.2, rotation: 0 });
    expect(patch.width).toBe(300);
    expect(patch.height).toBe(300);
  });
});

