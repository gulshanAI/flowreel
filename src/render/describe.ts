import type { Item, TextProps } from '../model/types';
import type { Resolved } from '../engine/resolveItem';
import { FONT_FAMILY, LINE_HEIGHT, pillPadding } from '../model/textFit';
import { clamp } from '../model/math';

export type NodeKind = 'Rect' | 'Ellipse' | 'Line' | 'Arrow' | 'Text' | 'Image';

export interface NodeDesc {
  kind: NodeKind;
  config: Record<string, unknown>;
}

export interface GroupDesc {
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
}

/** Konva-agnostic drawing description shared by the editor (react-konva) and the exporter (Konva). */
export interface ItemDesc {
  group: GroupDesc;
  /** In the group's local coordinates: the item box spans 0..width, 0..height. */
  children: NodeDesc[];
}

export type IconLookup = (
  name: string,
  color: string,
  strokeWidth: number,
  size: number,
) => CanvasImageSource | undefined;

/** Icons are rasterized in 32 px steps so resizing doesn't re-render them on every pixel. */
export function iconRenderSize(item: Pick<Item, 'width' | 'height'>): number {
  return Math.min(2048, Math.ceil(Math.max(item.width, item.height, 1) / 32) * 32);
}

interface TextBox {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  wrap: 'word' | 'none';
  align?: TextProps['align'];
  padding?: number;
}

function textNode(text: TextProps, box: TextBox): NodeDesc {
  return {
    kind: 'Text',
    config: {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      text: box.text,
      fontSize: text.fontSize,
      fontFamily: FONT_FAMILY,
      fontStyle: String(text.fontWeight),
      fill: text.color,
      align: box.align ?? text.align,
      verticalAlign: 'middle',
      lineHeight: LINE_HEIGHT,
      wrap: box.wrap,
      padding: box.padding ?? 0,
    },
  };
}

export function describeItem(item: Item, r: Resolved, getIcon: IconLookup): ItemDesc {
  const { width: w, height: h } = item;
  const { fill, stroke, strokeWidth, cornerRadius } = item.style;
  const group: GroupDesc = {
    x: item.x + w / 2 + r.dx,
    y: item.y + h / 2 + r.dy,
    offsetX: w / 2,
    offsetY: h / 2,
    rotation: item.rotation,
    scaleX: r.scale,
    scaleY: r.scale,
    opacity: clamp(item.opacity * r.opacity, 0, 1),
  };
  const children: NodeDesc[] = [];
  const pushLabel = () => {
    if (item.text?.content) {
      children.push(textNode(item.text, { x: 0, y: 0, width: w, height: h, text: item.text.content, wrap: 'word', padding: 8 }));
    }
  };

  switch (item.type) {
    case 'rect':
      children.push({
        kind: 'Rect',
        config: { x: 0, y: 0, width: w, height: h, fill, stroke, strokeWidth, cornerRadius: Math.min(cornerRadius, w / 2, h / 2) },
      });
      pushLabel();
      break;
    case 'circle':
      children.push({
        kind: 'Ellipse',
        config: { x: w / 2, y: h / 2, radiusX: w / 2, radiusY: h / 2, fill, stroke, strokeWidth },
      });
      pushLabel();
      break;
    case 'line':
    case 'arrow': {
      const length = w * clamp(r.drawProgress, 0, 1);
      if (length <= 0) break;
      const config: Record<string, unknown> = {
        points: [0, h / 2, length, h / 2],
        stroke,
        strokeWidth,
        lineCap: 'round',
        lineJoin: 'round',
      };
      if (item.type === 'arrow') {
        const head = strokeWidth * 3 + 6;
        Object.assign(config, { fill: stroke, pointerLength: head, pointerWidth: head });
      }
      children.push({ kind: item.type === 'arrow' ? 'Arrow' : 'Line', config });
      break;
    }
    case 'text': {
      if (!item.text) break;
      const pad = pillPadding(item);
      if (item.text.pill.enabled) {
        children.push({
          kind: 'Rect',
          config: { x: 0, y: 0, width: w, height: h, fill: item.text.pill.color, cornerRadius: Math.min(h / 2, 14) },
        });
      }
      const content = item.text.content;
      const typing = r.textProgress < 1;
      children.push(
        textNode(item.text, {
          x: pad.x,
          y: 0,
          width: Math.max(1, w - 2 * pad.x),
          height: h,
          text: typing ? content.slice(0, Math.round(r.textProgress * content.length)) : content,
          wrap: 'none',
          // Typed text grows from where the full text starts, not from the center.
          align: typing ? 'left' : item.text.align,
        }),
      );
      break;
    }
    case 'icon': {
      const image = item.icon ? getIcon(item.icon.name, stroke, strokeWidth, iconRenderSize(item)) : undefined;
      if (image) children.push({ kind: 'Image', config: { x: 0, y: 0, width: w, height: h, image } });
      break;
    }
  }
  return { group, children };
}
