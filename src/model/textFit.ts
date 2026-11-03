import type { Item } from './types';
import { fontFamily, type FontName } from './fonts';

export type MeasureText = (text: string, fontSize: number, fontWeight: number, font?: FontName) => number;

export const FONT_FAMILY = 'Inter';
export const LINE_HEIGHT = 1.2;

let context: CanvasRenderingContext2D | null | undefined;

export const measureTextWidth: MeasureText = (text, fontSize, fontWeight, font) => {
  if (context === undefined) {
    context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  if (!context) return text.length * fontSize * 0.55;
  context.font = `${fontWeight} ${fontSize}px ${fontFamily(font)}`;
  return context.measureText(text).width;
};

export function pillPadding(item: Item): { x: number; y: number } {
  const pill = item.text?.pill;
  return pill?.enabled ? { x: pill.padding, y: pill.padding / 2 } : { x: 0, y: 0 };
}

/** Resizes a text item's box to fit its content (plus pill padding), keeping the box center fixed. */
export function fitTextBox(item: Item, measure: MeasureText = measureTextWidth): Item {
  if (item.type !== 'text' || !item.text) return item;
  const { content, fontSize, fontWeight, font } = item.text;
  const lines = content.split('\n');
  const textWidth = Math.max(fontSize * 0.5, ...lines.map((line) => measure(line, fontSize, fontWeight, font)));
  const pad = pillPadding(item);
  // +2 px slack so Konva never clips the last glyph because of sub-pixel measuring differences.
  const width = Math.ceil(textWidth + 2 * pad.x + 2);
  const height = Math.ceil(lines.length * fontSize * LINE_HEIGHT + 2 * pad.y);
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  return { ...item, width, height, x: cx - width / 2, y: cy - height / 2 };
}
