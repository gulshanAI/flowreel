import { describe, expect, it } from 'vitest';
import { sameItem, samePattern, sameTheme } from './compare';
import { newPattern, withMotion } from '../model/pattern';
import { createItem, defaultLabel, linkLabel } from '../model/createItem';
import { newLoop } from '../engine/loop';
import type { Item, ItemType } from '../model/types';

const make = (type: ItemType): Item =>
  createItem(type, { center: { x: 100, y: 100 }, time: 0, projectDuration: 10, existing: [] });

describe('sameItem', () => {
  it('treats tiny float differences as equal', () => {
    const box = make('rect');
    expect(sameItem(box, { ...box, x: box.x + 0.01 })).toBe(true);
  });

  it('notices a moved item', () => {
    const box = make('rect');
    expect(sameItem(box, { ...box, x: box.x + 5 })).toBe(false);
  });

  it('ignores the duration of "none" animations', () => {
    const box = make('rect');
    expect(
      sameItem(
        { ...box, animOut: { type: 'none', duration: 0.5, easing: 'easeOut' } },
        { ...box, animOut: { type: 'none', duration: 2, easing: 'linear' } },
      ),
    ).toBe(true);
  });

  it('compares lines by their link, not their box', () => {
    const arrow: Item = { ...make('arrow'), link: { from: { item: 'a' }, to: { item: 'b' }, route: 'elbow', dash: false, heads: 'end' } };
    expect(sameItem(arrow, { ...arrow, x: 999 })).toBe(true);
    expect(sameItem(arrow, { ...arrow, link: { ...arrow.link!, to: { item: 'c' } } })).toBe(false);
    expect(sameItem(arrow, { ...arrow, link: { ...arrow.link!, dash: true } })).toBe(false);
  });

  it('ignores pill color while the pill is off', () => {
    const text = make('text');
    expect(sameItem(text, { ...text, text: { ...text.text!, pill: { enabled: false, color: '#123456', padding: 3 } } })).toBe(true);
  });

  it('treats an empty label as no label', () => {
    const box = make('rect');
    expect(sameItem(box, { ...box, text: { ...defaultLabel(), content: '' } })).toBe(true);
  });

  it('notices flow and meter changes', () => {
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    const flowing = { ...arrow, link: { ...arrow.link!, flow: { dots: 4, speed: 360, color: '#f5a524' } } };
    expect(sameItem(arrow, flowing)).toBe(false);
    expect(sameItem(flowing, { ...flowing, link: { ...flowing.link, flow: { dots: 5, speed: 360, color: '#f5a524' } } })).toBe(false);
    const meter = createItem('meter', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    expect(sameItem(meter, { ...meter, meter: { ...meter.meter!, warn: true } })).toBe(false);
    expect(sameItem(meter, { ...meter, meter: { ...meter.meter!, level: { from: 0, to: 100.001 } } })).toBe(true);
  });

  it('notices loop changes', () => {
    const box = make('rect');
    const looped = { ...box, loop: newLoop('pulse') };
    expect(sameItem(box, looped)).toBe(false);
    expect(sameItem(looped, { ...looped, loop: { ...looped.loop, repeat: 2 } })).toBe(false);
    expect(sameItem(looped, { ...looped, loop: { ...looped.loop, start: { item: 'x', delay: 0 } } })).toBe(false);
    expect(sameItem(looped, { ...looped, loop: { ...looped.loop, every: 1.2001 } })).toBe(true);
  });
});

describe('samePattern', () => {
  it('compares what scene code would say', () => {
    const dots = newPattern('dots');
    expect(samePattern(undefined, undefined)).toBe(true);
    expect(samePattern(dots, undefined)).toBe(false);
    expect(samePattern(dots, { ...dots })).toBe(true);
    expect(samePattern(dots, { ...dots, major: 4, angle: 10, speed: 99 })).toBe(true);
    expect(samePattern(dots, { ...dots, opacity: 0.3 })).toBe(false);
    expect(samePattern(dots, withMotion(dots, 'drift'))).toBe(false);
    expect(samePattern(withMotion(dots, 'drift'), { ...withMotion(dots, 'drift'), speed: 30 })).toBe(false);
  });
});


describe('themes, fonts, shadows and pill outlines', () => {
  it('treats no font as Inter and no pill outline as none', () => {
    const text = make('text');
    const pill = { ...text.text!.pill, enabled: true };
    const on: Item = { ...text, text: { ...text.text!, pill } };
    expect(sameItem(on, { ...on, text: { ...on.text!, font: 'inter' } })).toBe(true);
    expect(sameItem(on, { ...on, text: { ...on.text!, font: 'mono' } })).toBe(false);
    expect(sameItem(on, { ...on, text: { ...on.text!, pill: { ...pill, border: 'transparent' } } })).toBe(true);
    expect(sameItem(on, { ...on, text: { ...on.text!, pill: { ...pill, border: '#000000' } } })).toBe(false);
  });

  it("ignores the font of line, arrow and meter labels, which scene code can't set (they take the canvas font)", () => {
    const arrow: Item = { ...make('arrow'), text: linkLabel('GET') };
    expect(sameItem(arrow, { ...arrow, text: { ...arrow.text!, font: 'mono' } })).toBe(true);
    const meter = make('meter');
    expect(sameItem(meter, { ...meter, text: { ...meter.text!, font: 'mono' } })).toBe(true);
    const box: Item = { ...make('rect'), text: { ...defaultLabel(), content: 'A' } };
    expect(sameItem(box, { ...box, text: { ...box.text!, font: 'mono' } })).toBe(false);
  });

  it('notices a shadow', () => {
    const box = make('rect');
    expect(sameItem(box, { ...box, style: { ...box.style, shadow: 'soft' } })).toBe(false);
  });

  it('tells themes apart by base and colours', () => {
    expect(sameTheme(undefined, undefined)).toBe(true);
    expect(sameTheme({ base: 'paper' }, undefined)).toBe(false);
    expect(sameTheme({ base: 'paper' }, { base: 'paper', colors: {} })).toBe(true);
    expect(sameTheme({ base: 'paper', colors: { accent: '#7c3aed' } }, { base: 'paper' })).toBe(false);
    expect(sameTheme({ base: 'dark' }, { base: 'paper' })).toBe(false);
  });
});
