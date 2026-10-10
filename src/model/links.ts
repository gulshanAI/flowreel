import type { Flow, Heads, Item, ItemType, Link, LinkEnd, Point, Route } from './types';
import { PALETTE } from './defaults';
import { round2 } from './math';

/** The item an end is attached to, if any. */
export const endItem = (end: LinkEnd): string | undefined => ('item' in end ? end.item : undefined);

/** Whether a line or arrow is attached to the item with this id. */
export const linksTo = (item: Item, id: string): boolean =>
  !!item.link && (endItem(item.link.from) === id || endItem(item.link.to) === id);

/** Rounded elbow once either end is attached to an item; straight between two free points. */
export const defaultRoute = (from: LinkEnd, to: LinkEnd): Route => ('item' in from || 'item' in to ? 'elbow' : 'straight');

export const defaultHeads = (type: ItemType): Heads => (type === 'arrow' ? 'end' : 'none');

export const withEnd = (link: Link, which: 'from' | 'to', end: LinkEnd): Link =>
  which === 'from' ? { ...link, from: end } : { ...link, to: end };

/** Shifts the free ends (attached ends follow their items). */
export function moveLink(link: Link, dx: number, dy: number): Link {
  const move = (end: LinkEnd): LinkEnd => ('point' in end ? { point: [round2(end.point[0] + dx), round2(end.point[1] + dy)] } : end);
  return { ...link, from: move(link.from), to: move(link.to) };
}

/** Where an end is: its point, or the centre of its item (`fallback` if the item is gone). */
export function endCenter(end: LinkEnd, items: readonly Item[], fallback: Point): Point {
  if ('point' in end) return end.point;
  const item = items.find((other) => other.id === end.item);
  return item ? [item.x + item.width / 2, item.y + item.height / 2] : fallback;
}

/** Default speed of flow dots, in canvas pixels per second. */
export const FLOW_SPEED = 360;

export const newFlow = (dots: number): Flow => ({ dots, speed: FLOW_SPEED, color: PALETTE.accent });
