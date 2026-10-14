import Konva from 'konva';
import type { Project } from '../model/types';
import { backdropOpacity, describeItem, drawContext, frameAt, type IconLookup, type NodeDesc, type NodeKind } from '../render/describe';
import type { ImageLookup } from '../render/imageLayout';
import { patternShapeConfig } from '../render/pattern';
import { effectiveProject } from '../engine/steps';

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
export function drawSceneOnLayer(layer: Konva.Layer, project: Project, t: number, getIcon: IconLookup, getImage?: ImageLookup): void {
  const ctx = drawContext(project, getIcon, getImage);
  layer.destroyChildren();
  layer.add(new Konva.Rect({ x: 0, y: 0, width: project.width, height: project.height, fill: project.background }));
  if (project.pattern) layer.add(new Konva.Shape(patternShapeConfig(project, t, backdropOpacity(ctx, t))));
  for (const item of effectiveProject(project).items) {
    const resolved = frameAt(item, t, ctx);
    if (!resolved.visible) continue;
    const { group: look, children, behind, isolate } = describeItem(item, resolved, ctx);
    // A see-through item that glows is drawn with its glow as one image, faded once (so the glow can't show through it).
    const group = isolate ? { ...look, opacity: 1 } : look;
    const wrap = isolate ? new Konva.Group({ opacity: look.opacity, isolated: true }) : undefined;
    const target = wrap ?? layer;
    if (behind?.length) {
      const back = new Konva.Group(group);
      for (const child of behind) back.add(createNode(child));
      target.add(back);
    }
    const node = new Konva.Group(group);
    for (const child of children) node.add(createNode(child));
    target.add(node);
    if (wrap) layer.add(wrap);
  }
  layer.draw();
}
