import type { Item, ItemType, Meter, TextProps } from './types';
import { DEFAULT_ITEM_LENGTH, MIN_ITEM_LENGTH } from './defaults';
import { DARK_THEME, type Theme } from './theme';
import type { FontName } from './fonts';
import { fitTextBox, type MeasureText } from './textFit';
import { clamp, round2 } from './math';
import { idBase, uniqueId } from './ids';
import { defaultHeads } from './links';
import { defaultImageProps, defaultImageSize } from './image';

const SIZES: Record<ItemType, [number, number]> = {
  rect: [360, 200],
  circle: [220, 220],
  line: [320, 24],
  arrow: [320, 24],
  text: [400, 80],
  icon: [160, 160],
  meter: [560, 96],
  image: [600, 600],
};

export interface CreateItemOptions {
  center: { x: number; y: number };
  time: number;
  projectDuration: number;
  existing: Pick<Item, 'id'>[];
  iconName?: string;
  measure?: MeasureText;
  /** The look of the new item; dark when absent. */
  theme?: Theme;
  /** The font of new text; the theme's when absent. */
  font?: FontName;
  /** Images: the picture's name in My images, and its size when known (the frame takes its shape). */
  imageFile?: string;
  imageSize?: { width: number; height: number };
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

/** Text colours, pill and font from a theme; `font` and `pill.border` are set only when not the old default. */
function themedText(
  theme: Theme,
  font: FontName,
  base: Omit<TextProps, 'color' | 'align' | 'pill' | 'font'>,
  padding: number,
): TextProps {
  const pill: TextProps['pill'] = { enabled: false, color: theme.colors.pill, padding };
  if (theme.pillBorder !== 'transparent') pill.border = theme.pillBorder;
  const text: TextProps = { ...base, color: theme.colors.text, align: 'center', pill };
  if (font !== 'inter') text.font = font;
  return text;
}

export function defaultLabel(theme: Theme = DARK_THEME, font: FontName = theme.font): TextProps {
  return themedText(theme, font, { content: 'Label', fontSize: 36, fontWeight: 500 }, 12);
}

/** Default size of a line's or arrow's label. */
export const LINK_LABEL_SIZE = 28;

export function linkLabel(content: string, fontSize = LINK_LABEL_SIZE, theme?: Theme, font?: FontName): TextProps {
  return { ...defaultLabel(theme, font), content, fontSize };
}

/** Default size of a meter's label. */
export const METER_LABEL_SIZE = 28;

export function meterLabel(content: string, fontSize = METER_LABEL_SIZE, theme?: Theme, font?: FontName): TextProps {
  return { ...defaultLabel(theme, font), content, fontSize };
}

export const defaultMeter = (theme: Theme = DARK_THEME): Meter => ({
  level: { from: 0, to: 100 },
  warn: false,
  percent: true,
  color: theme.colors.accent,
});

export function createItem(type: ItemType, opts: CreateItemOptions): Item {
  const [width, height] = type === 'image' ? defaultImageSize(opts.imageSize) : SIZES[type];
  const id = uniqueId(idBase(type, opts.iconName), new Set(opts.existing.map((item) => item.id)));
  const isStroke = type === 'line' || type === 'arrow' || type === 'icon';
  const isShape = type === 'rect' || type === 'circle' || type === 'meter';
  const theme = opts.theme ?? DARK_THEME;
  const font = opts.font ?? theme.font;
  const item: Item = {
    id,
    type,
    name: id,
    x: opts.center.x - width / 2,
    y: opts.center.y - height / 2,
    width,
    height,
    rotation: 0,
    opacity: 1,
    style: {
      fill: isShape ? theme.colors.card : 'transparent',
      stroke: isStroke ? theme.colors.text : theme.colors.border,
      strokeWidth: type === 'icon' ? 1.5 : isStroke ? 4 : type === 'image' ? 0 : 2,
      cornerRadius: type === 'rect' ? 16 : 0,
    },
    ...itemTiming(opts.time, opts.projectDuration),
    animIn: { type: type === 'line' || type === 'arrow' ? 'draw' : 'fade', duration: 0.5, easing: 'easeOut' },
    animOut: { type: 'fade', duration: 0.5, easing: 'easeOut' },
  };
  if (type === 'text') {
    item.text = themedText(theme, font, { content: 'Your text', fontSize: 64, fontWeight: 600 }, 16);
    return fitTextBox(item, opts.measure);
  }
  if (type === 'line' || type === 'arrow') {
    const { x, y } = opts.center;
    item.link = { from: { point: [x - width / 2, y] }, to: { point: [x + width / 2, y] }, route: 'straight', dash: false, heads: defaultHeads(type) };
  }
  if (type === 'icon') item.icon = { name: opts.iconName ?? 'database' };
  if (type === 'image') item.image = defaultImageProps(opts.imageFile ?? 'image.png');
  if (type === 'meter') {
    item.text = meterLabel('Memory', METER_LABEL_SIZE, theme, font);
    item.meter = defaultMeter(theme);
  }
  return item;
}
