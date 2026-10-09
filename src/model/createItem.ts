import type { Item, ItemType, TextProps } from './types';
import { DEFAULT_ITEM_LENGTH, MIN_ITEM_LENGTH, PALETTE } from './defaults';
import { fitTextBox, type MeasureText } from './textFit';
import { clamp, round2 } from './math';

const SIZES: Record<ItemType, [number, number]> = {
  rect: [360, 200],
  circle: [220, 220],
  line: [320, 24],
  arrow: [320, 24],
  text: [400, 80],
  icon: [160, 160],
};

const NAMES: Record<ItemType, string> = {
  rect: 'Rectangle',
  circle: 'Circle',
  line: 'Line',
  arrow: 'Arrow',
  text: 'Text',
  icon: 'Icon',
};

export interface CreateItemOptions {
  center: { x: number; y: number };
  time: number;
  projectDuration: number;
  existing: Item[];
  iconName?: string;
  measure?: MeasureText;
}

/** Starts at the playhead, shifted back if needed so the item gets its full default length. */
export function itemTiming(time: number, duration: number): { start: number; end: number } {
  const start = clamp(
    Math.min(time, duration - DEFAULT_ITEM_LENGTH),
    0,
    Math.max(0, duration - MIN_ITEM_LENGTH),
  );
  return { start: round2(start), end: round2(Math.min(duration, start + DEFAULT_ITEM_LENGTH)) };
}

export function defaultLabel(): TextProps {
  return {
    content: 'Label',
    fontSize: 36,
    fontWeight: 500,
    color: PALETTE.text,
    align: 'center',
    pill: { enabled: false, color: PALETTE.pill, padding: 12 },
  };
}

export function createItem(type: ItemType, opts: CreateItemOptions): Item {
  const [width, height] = SIZES[type];
  const count = opts.existing.filter((item) => item.type === type).length + 1;
  const isStroke = type === 'line' || type === 'arrow' || type === 'icon';
  const isShape = type === 'rect' || type === 'circle';
  const item: Item = {
    id: crypto.randomUUID(),
    type,
    name: type === 'icon' ? (opts.iconName ?? NAMES.icon) : `${NAMES[type]} ${count}`,
    x: opts.center.x - width / 2,
    y: opts.center.y - height / 2,
    width,
    height,
    rotation: 0,
    opacity: 1,
    style: {
      fill: isShape ? PALETTE.card : 'transparent',
      stroke: isStroke ? PALETTE.text : PALETTE.cardStroke,
      strokeWidth: type === 'icon' ? 1.5 : isStroke ? 4 : 2,
      cornerRadius: type === 'rect' ? 16 : 0,
    },
    ...itemTiming(opts.time, opts.projectDuration),
    animIn: { type: type === 'line' || type === 'arrow' ? 'draw' : 'fade', duration: 0.5, easing: 'easeOut' },
    animOut: { type: 'fade', duration: 0.5, easing: 'easeOut' },
  };
  if (type === 'text') {
    item.text = {
      content: 'Your text',
      fontSize: 64,
      fontWeight: 600,
      color: PALETTE.text,
      align: 'center',
      pill: { enabled: false, color: PALETTE.pill, padding: 16 },
    };
    return fitTextBox(item, opts.measure);
  }
  if (type === 'icon') item.icon = { name: opts.iconName ?? 'database' };
  return item;
}
