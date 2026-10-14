import type { ItemType } from '../model/types';

export const TYPE_ICON: Record<ItemType, string> = {
  rect: 'square',
  circle: 'circle',
  line: 'minus',
  arrow: 'move-right',
  text: 'type',
  icon: 'image',
  meter: 'gauge',
  image: 'file-image',
};
