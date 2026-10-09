import type { ComponentType } from 'react';
import { Arrow, Ellipse, Image, Line, Rect, Text } from 'react-konva';
import type { NodeDesc, NodeKind } from '../render/describe';

const COMPONENTS = { Rect, Ellipse, Line, Arrow, Text, Image } as unknown as Record<
  NodeKind,
  ComponentType<Record<string, unknown>>
>;

/** Draws one described node; hit-testing is done by the item's invisible hitbox instead. */
export function NodeView({ desc }: { desc: NodeDesc }) {
  const Component = COMPONENTS[desc.kind];
  return <Component {...desc.config} listening={false} />;
}
