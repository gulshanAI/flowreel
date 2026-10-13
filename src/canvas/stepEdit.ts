import type { Item, Project, Step, StepChange } from '../model/types';
import type { Resolved } from '../engine/resolveItem';
import { basePose, restCenter } from '../engine/move';
import { stepEditTarget, stepSpans } from '../engine/steps';
import { MOVE_SCALE } from '../model/defaults';
import { clamp, round2 } from '../model/math';
import { dragPatch, transformPatch, type NodeTransform } from './transformMath';

/** What a gesture on an item that steps control changes: the item, or the steps (then where the playhead goes); or why not. */
export interface StepEdit {
  patch?: Partial<Item>;
  steps?: Step[];
  jumpTo?: number;
  refused?: string;
}

function withChange(project: Project, index: number, id: string, change: StepChange): StepEdit {
  const steps = project.steps!.map((s, k) => (k === index ? { ...s, move: { ...s.move, [id]: { ...s.move[id], ...change } } } : s));
  return { steps, jumpTo: stepSpans(project.steps!, project.duration)[index].settled };
}

const refusal = (project: Project, index: number, id: string, lineName: (id: string) => string): string | undefined => {
  const along = project.steps![index].move[id]?.along;
  return along ? `This step moves it along ${lineName(along.line)}. Change it in Properties.` : undefined;
};

/** A drag at playhead `t`: the item in its add step, a place in a later step, nothing while it's off screen. */
export function stepDragEdit(project: Project, item: Item, r: Resolved, t: number, nodeX: number, nodeY: number, lineName: (id: string) => string): StepEdit {
  const target = stepEditTarget(project, item.id, t);
  if (!target || target.kind === 'none') return {};
  if (target.kind === 'item') return { patch: dragPatch(item, r, nodeX, nodeY) };
  const refused = refusal(project, target.index, item.id, lineName);
  if (refused) return { refused };
  const pose = r.pose ?? basePose(item);
  const [rx, ry] = restCenter(item);
  return withChange(project, target.index, item.id, { to: [round2(pose.center[0] + nodeX - (rx + r.dx)), round2(pose.center[1] + nodeY - (ry + r.dy))] });
}

/** A resize or rotation at playhead `t`: the item in its add step, scale and rotation in a later step. */
export function stepTransformEdit(project: Project, item: Item, r: Resolved, t: number, node: NodeTransform, lineName: (id: string) => string): StepEdit {
  const target = stepEditTarget(project, item.id, t);
  if (!target || target.kind === 'none') return {};
  if (target.kind === 'item') return { patch: transformPatch(item, r, node) };
  const pose = r.pose ?? basePose(item);
  const change: StepChange = {};
  const scale = round2(clamp((pose.scale * node.scaleX) / r.scale, MOVE_SCALE[0], MOVE_SCALE[1]));
  if (Math.abs(scale - pose.scale) > 0.005) change.scale = scale;
  const rotation = round2(node.rotation - (r.rotation - (pose.rotation - item.rotation)));
  if (Math.abs(rotation - pose.rotation) > 0.01) {
    if (project.steps![target.index].move[item.id]?.along?.turn) return { refused: refusal(project, target.index, item.id, lineName) };
    change.rotation = rotation;
  }
  return Object.keys(change).length ? withChange(project, target.index, item.id, change) : {};
}
