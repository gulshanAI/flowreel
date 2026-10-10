import { describe, expect, it } from 'vitest';
import { migrateProject } from './migrate';
import { createItem } from './createItem';
import { defaultProject } from './defaults';
import type { Item, ItemType } from './types';

const make = (type: ItemType): Item => createItem(type, { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });

describe('migrateProject', () => {
  it('returns the same project when nothing needs changing', () => {
    const project = { ...defaultProject(), items: [make('rect'), make('arrow')] };
    expect(migrateProject(project)).toBe(project);
  });

  it('turns an old connection into attached ends, keeping its route', () => {
    const old = { ...make('arrow'), link: undefined, connect: { from: 'box1', to: 'box2', route: 'elbow' } } as unknown as Item;
    const [item] = migrateProject({ ...defaultProject(), items: [old] }).items;
    expect(item.link).toEqual({ from: { item: 'box1' }, to: { item: 'box2' }, route: 'elbow', dash: false, heads: 'end' });
    expect('connect' in item).toBe(false);
  });

  it('turns an old box-style free line into free ends', () => {
    const old = { ...make('line'), link: undefined, x: 100, y: 188, width: 300, height: 24, rotation: 0 };
    expect(migrateProject({ ...defaultProject(), items: [old] }).items[0].link).toEqual({
      from: { point: [100, 200] },
      to: { point: [400, 200] },
      route: 'straight',
      dash: false,
      heads: 'none',
    });
  });

  it('renames uuid ids inside link ends', () => {
    const box = { ...make('rect'), id: 'a1b2c3d4-0000-4000-8000-000000000000' };
    const arrow: Item = { ...make('arrow'), link: { ...make('arrow').link!, from: { item: box.id } } };
    expect(migrateProject({ ...defaultProject(), items: [box, arrow] }).items[1].link!.from).toEqual({ item: 'box1' });
  });
});
