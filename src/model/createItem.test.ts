import { describe, expect, it } from 'vitest';
import { createItem, itemTiming } from './createItem';
import { fitTextBox } from './textFit';
import { buildTheme } from './theme';
import { defaultMeter } from './createItem';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const base = { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [], measure };

describe('createItem', () => {
  it('centers a rectangle on the given point with default timing', () => {
    const item = createItem('rect', base);
    expect(item.x + item.width / 2).toBe(540);
    expect(item.y + item.height / 2).toBe(960);
    expect(item).toMatchObject({ type: 'rect', start: 0, end: 3, id: 'box1', name: 'box1' });
    expect(item.animIn.type).toBe('fade');
  });

  it('gives readable ids, numbered per kind, and uses them as names', () => {
    const first = createItem('circle', base);
    const second = createItem('circle', { ...base, existing: [first] });
    expect([first.id, second.id]).toEqual(['circle1', 'circle2']);
    expect(second.name).toBe('circle2');
  });

  it('gives lines and arrows the draw animation by default', () => {
    expect(createItem('arrow', base).animIn.type).toBe('draw');
    expect(createItem('line', base).animIn.type).toBe('draw');
  });

  it('keeps the requested icon name', () => {
    const item = createItem('icon', { ...base, iconName: 'server' });
    expect(item.icon).toEqual({ name: 'server' });
    expect(item).toMatchObject({ id: 'server1', name: 'server1' });
  });

  it('sizes text items to their content', () => {
    const item = createItem('text', base);
    // 'Your text' = 9 chars × 64 × 0.5 = 288, +2 slack; one line of 64 × 1.2 = 76.8
    expect(item.width).toBe(290);
    expect(item.height).toBe(77);
    expect(item.x + item.width / 2).toBeCloseTo(540);
  });
  it('gives lines and arrows free ends either side of the centre', () => {
    expect(createItem('arrow', base).link).toEqual({ from: { point: [380, 960] }, to: { point: [700, 960] }, route: 'straight', dash: false, heads: 'end' });
    expect(createItem('line', base).link!.heads).toBe('none');
  });
});

describe('itemTiming', () => {
  it('starts at the playhead', () => {
    expect(itemTiming(2, 10)).toEqual({ start: 2, end: 5 });
  });

  it('shifts back so an item added near the end still gets its full length', () => {
    expect(itemTiming(9.5, 10)).toEqual({ start: 7, end: 10 });
  });

  it('fits inside very short projects', () => {
    expect(itemTiming(0, 1)).toEqual({ start: 0, end: 1 });
  });
});

describe('fitTextBox', () => {
  it('keeps the center and adds pill padding', () => {
    const item = createItem('text', base);
    const withPill = fitTextBox(
      { ...item, text: { ...item.text!, pill: { ...item.text!.pill, enabled: true, padding: 10 } } },
      measure,
    );
    expect(withPill.width).toBe(item.width + 20);
    expect(withPill.height).toBe(item.height + 10);
    expect(withPill.x + withPill.width / 2).toBeCloseTo(540);
    expect(withPill.y + withPill.height / 2).toBeCloseTo(960);
  });

  it('sizes multi-line text by its longest line', () => {
    const item = createItem('text', base);
    const multi = fitTextBox({ ...item, text: { ...item.text!, content: 'ab\nabcd' } }, measure);
    expect(multi.width).toBe(4 * 64 * 0.5 + 2);
    expect(multi.height).toBe(Math.ceil(2 * 64 * 1.2));
  });

  it('creates a meter with a label, a level and the accent bar', () => {
    const meter = createItem('meter', base);
    expect(meter).toMatchObject({ id: 'meter1', type: 'meter', width: 560, height: 96, x: 260, y: 912 });
    expect(meter.text).toMatchObject({ content: 'Memory', fontSize: 28, fontWeight: 500 });
    expect(meter.meter).toEqual({ level: { from: 0, to: 100 }, warn: false, percent: true, color: '#f5a524' });
    expect(meter.style).toMatchObject({ fill: '#161618', stroke: '#2c2c31', strokeWidth: 2 });
  });
});

describe('createItem themes', () => {
  const paper = buildTheme({ base: 'paper' });
  it('paper rect uses paper card and border', () => {
    const item = createItem('rect', { ...base, theme: paper });
    expect(item.style.fill).toBe('#ffffff');
    expect(item.style.stroke).toBe('#1c2116');
  });
  it('paper text carries colour, pill, border and font', () => {
    const item = createItem('text', { ...base, theme: paper });
    expect(item.text).toMatchObject({ color: '#1c2116', font: 'jakarta' });
    expect(item.text?.pill).toMatchObject({ color: '#d8f35c', border: '#1c2116' });
  });
  it('dark text has no font and no pill border keys', () => {
    const item = createItem('text', base);
    expect(item.text).not.toHaveProperty('font');
    expect(item.text?.pill).not.toHaveProperty('border');
  });
  it('paper meter is accent coloured', () => {
    expect(defaultMeter(paper).color).toBe('#ff6b2c');
  });
  it('measure receives the font', () => {
    const seen: unknown[] = [];
    createItem('text', { ...base, theme: paper, measure: (t, s, _w, f) => (seen.push(f), t.length * s * 0.5) });
    expect(seen).toContain('jakarta');
  });
});
