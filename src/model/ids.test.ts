import { describe, expect, it } from 'vitest';
import { idBase, migrateIds, uniqueId } from './ids';
import { createItem } from './createItem';
import { defaultProject } from './defaults';
import type { Item, ItemType } from './types';

const make = (type: ItemType): Item =>
  createItem(type, { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });

describe('uniqueId', () => {
  it('numbers from 1 and skips ids already taken', () => {
    expect(uniqueId('box', new Set())).toBe('box1');
    expect(uniqueId('box', new Set(['box1', 'box2']))).toBe('box3');
  });
});

describe('idBase', () => {
  it('uses scene-code kind names', () => {
    expect(idBase('rect')).toBe('box');
    expect(idBase('text')).toBe('text');
    expect(idBase('arrow')).toBe('arrow');
  });

  it('uses the icon name for icons', () => {
    expect(idBase('icon', 'database')).toBe('database');
    expect(idBase('icon')).toBe('icon');
  });
});

describe('migrateIds', () => {
  it('leaves projects with readable ids untouched', () => {
    const project = { ...defaultProject(), items: [make('rect')] };
    expect(migrateIds(project)).toBe(project);
  });

  it('gives uuid ids readable replacements and updates connections', () => {
    const box = { ...make('rect'), id: 'a1b2c3d4-0000-4000-8000-000000000000' };
    const other = { ...make('rect'), id: 'box1' };
    const arrow: Item = {
      ...make('arrow'),
      id: 'f0f0f0f0-1111-4111-8111-111111111111',
      link: { from: { item: box.id }, to: { item: 'box1' }, route: 'straight', dash: false, heads: 'end' },
    };
    const out = migrateIds({ ...defaultProject(), items: [box, other, arrow] });
    expect(out.items.map((item) => item.id)).toEqual(['box2', 'box1', 'arrow1']);
    expect(out.items[2].link).toMatchObject({ from: { item: 'box2' }, to: { item: 'box1' } });
  });
});
