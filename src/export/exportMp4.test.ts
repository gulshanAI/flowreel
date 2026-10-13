import { describe, expect, it } from 'vitest';
import { iconsToPreload } from './exportMp4';
import { createItem } from '../model/createItem';
import { defaultProject } from '../model/defaults';
import { newStep } from '../engine/steps';

describe('iconsToPreload', () => {
  it("loads every icon in its own colour and in each colour its moves change to", () => {
    const icon = { ...createItem('icon', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [], iconName: 'mail' }), id: 'i' };
    const moving = { ...icon, style: { ...icon.style, stroke: '#ffffff' }, moves: [{ start: 0, end: 1, easing: 'linear' as const, color: '#ef4444' }, { start: 2, end: 3, easing: 'linear' as const, scale: 2 }] };
    const colors = iconsToPreload({ ...defaultProject(), items: [moving] }).map((icon) => icon.color);
    expect(colors).toEqual(['#ffffff', '#ef4444']);
  });

  it('preloads the colours steps change icons to', () => {
    const icon = { ...createItem('icon', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [], iconName: 'mail' }), id: 'i' };
    const p = { ...defaultProject(), items: [icon], steps: [{ ...newStep('s1'), add: ['i'] }, { ...newStep('s2'), move: { i: { color: '#22c55e' } } }] };
    expect(iconsToPreload(p).map((x) => x.color)).toContain('#22c55e');
  });
});
