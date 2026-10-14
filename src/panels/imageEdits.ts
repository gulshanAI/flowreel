import type { ImageProps, Item } from '../model/types';
import { round2 } from '../model/math';

/** A patch setting the image's props (undefined zoom or pan removes it); a new circle squares the frame about its centre. */
export function withImage(item: Item, patch: Partial<ImageProps>): Partial<Item> {
  const merged = { ...item.image!, ...patch } as ImageProps;
  const image = Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== undefined)) as unknown as ImageProps;
  if (patch.shape !== 'circle' || item.image?.shape === 'circle') return { image };
  const side = Math.min(item.width, item.height);
  return { image, width: side, height: side, x: round2(item.x + (item.width - side) / 2), y: round2(item.y + (item.height - side) / 2) };
}
