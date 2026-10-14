import type { Item } from '../model/types';
import type { Resolved } from '../engine/resolveItem';
import { clamp, round2 } from '../model/math';

export interface NodeTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

/**
 * The editor draws items with their animation applied (offset dx/dy, scale) and the Konva group
 * positioned at the item center. These helpers convert the dragged/transformed node back into the
 * item's rest pose, so editing mid-animation never bakes the animation into the item.
 */
export function dragPatch(item: Item, r: Resolved, nodeX: number, nodeY: number): Partial<Item> {
  return { x: round2(nodeX - r.dx - item.width / 2), y: round2(nodeY - r.dy - item.height / 2) };
}

export function transformPatch(item: Item, r: Resolved, node: NodeTransform): Partial<Item> {
  const sx = node.scaleX / r.scale;
  const sy = node.scaleY / r.scale;
  const cx = node.x - r.dx;
  const cy = node.y - r.dy;
  const rotation = round2(node.rotation - r.rotation);
  if (item.type === 'text' && item.text) {
    // Text boxes are sized by their content, so resizing scales the type instead; the store re-fits the box.
    const text = {
      ...item.text,
      // Kept within what scene code accepts (fontSize 8–400, pillPadding ≤ 200).
      fontSize: clamp(Math.round(item.text.fontSize * sy), 8, 400),
      pill: { ...item.text.pill, padding: Math.min(200, Math.round(item.text.pill.padding * sy)) },
    };
    return { text, rotation, x: round2(cx - item.width / 2), y: round2(cy - item.height / 2) };
  }
  if (item.image?.shape === 'circle') {
    const side = round2(Math.max(4, item.width * Math.max(sx, sy)));
    return { x: round2(cx - side / 2), y: round2(cy - side / 2), width: side, height: side, rotation };
  }
  const isLine = item.type === 'line' || item.type === 'arrow';
  const width = Math.max(4, item.width * sx);
  const height = isLine ? item.height : Math.max(4, item.height * sy);
  return { x: round2(cx - width / 2), y: round2(cy - height / 2), width: round2(width), height: round2(height), rotation };
}
