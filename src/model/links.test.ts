import { describe, expect, it } from 'vitest';
import { defaultRoute, endCenter, linksTo, moveLink, withEnd } from './links';
import { createItem } from './createItem';
import type { Item, Link } from './types';

const link: Link = { from: { item: 'a' }, to: { point: [100, 0] }, route: 'elbow', dash: false, heads: 'end' };

describe('links', () => {
  it('routes elbow once an end is attached, straight between free points', () => {
    expect(defaultRoute({ item: 'a' }, { point: [0, 0] })).toBe('elbow');
    expect(defaultRoute({ point: [0, 0] }, { point: [1, 1] })).toBe('straight');
  });

  it('knows which items a line is attached to', () => {
    const arrow: Item = { ...createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }), link };
    expect(linksTo(arrow, 'a')).toBe(true);
    expect(linksTo(arrow, 'b')).toBe(false);
  });

  it('replaces one end', () => {
    expect(withEnd(link, 'to', { item: 'b', side: 'left' })).toEqual({ ...link, to: { item: 'b', side: 'left' } });
  });

  it('moves only free ends', () => {
    expect(moveLink(link, 10, 5)).toEqual({ ...link, to: { point: [110, 5] } });
  });

  it('finds where an end is', () => {
    const box = createItem('rect', { center: { x: 300, y: 200 }, time: 0, projectDuration: 10, existing: [] });
    expect(endCenter({ item: box.id }, [box], [0, 0])).toEqual([300, 200]);
    expect(endCenter({ point: [5, 6] }, [], [0, 0])).toEqual([5, 6]);
    expect(endCenter({ item: 'gone' }, [], [7, 8])).toEqual([7, 8]);
  });
});
