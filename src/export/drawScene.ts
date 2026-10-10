import Konva from 'konva';
import type { Project } from '../model/types';
import { resolveItem } from '../engine/resolveItem';
import { describeItem, drawContext, type IconLookup, type NodeDesc, type NodeKind } from '../render/describe';

const CONSTRUCTORS = {
  Rect: Konva.Rect,
  Ellipse: Konva.Ellipse,
  Line: Konva.Line,
  Arrow: Konva.Arrow,
  Text: Konva.Text,
  Image: Konva.Image,
} as unknown as Record<NodeKind, new (config: Record<string, unknown>) => Konva.Shape>;

const createNode = (desc: NodeDesc) => new CONSTRUCTORS[desc.kind](desc.config);

/** Rebuilds and draws the whole scene at time `t` using the same descriptions as the editor. */
export function drawSceneOnLayer(layer: Konva.Layer, project: Project, t: number, getIcon: IconLookup): void {
  const ctx = drawContext(project, getIcon);
  layer.destroyChildren();
  layer.add(new Konva.Rect({ x: 0, y: 0, width: project.width, height: project.height, fill: project.background }));
  for (const item of project.items) {
    const resolved = resolveItem(item, t);
    if (!resolved.visible) continue;
    const { group, children } = describeItem(item, resolved, ctx);
    const node = new Konva.Group(group);
    for (const child of children) node.add(createNode(child));
    layer.add(node);
  }
  layer.draw();
}
