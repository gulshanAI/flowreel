import type { Item, Move, Point } from '../model/types';
import type { Resolved } from '../engine/resolveItem';
import { basePose, editTarget, poseAt, restCenter, type EditTarget, type MoveLookup } from '../engine/move';
import { DEFAULT_MOVE_EASING, MOVE_SCALE } from '../model/defaults';
import { clamp, round2 } from '../model/math';
import { dragPatch, transformPatch, type NodeTransform } from './transformMath';

/** What a canvas gesture changes: a patch for the item, where the playhead goes afterwards, or why it was refused. */
export interface CanvasEdit {
  patch: Partial<Item>;
  jumpTo?: number;
  refused?: string;
}

/** The change applied to a move (new or existing); the playhead goes to that move's end. */
function withMove(item: Item, target: EditTarget, change: Partial<Move>): CanvasEdit {
  const moves = item.moves ?? [];
  if (target.kind === 'new') {
    const move: Move = { start: target.start, end: target.end, easing: DEFAULT_MOVE_EASING, ...change };
    return { patch: { moves: [...moves, move].sort((a, b) => a.start - b.start) }, jumpTo: target.end };
  }
  if (target.kind === 'move') {
    return { patch: { moves: moves.map((m, i) => (i === target.index ? { ...m, ...change } : m)) }, jumpTo: moves[target.index].end };
  }
  return { patch: {} };
}

/** Where the item's moved centre went, with in/out and loop offsets taken out (they aren't part of a move). */
function movedCenter(item: Item, r: Resolved, nodeX: number, nodeY: number): Point {
  const pose = r.pose ?? basePose(item);
  const [rx, ry] = restCenter(item);
  return [round2(pose.center[0] + nodeX - (rx + r.dx)), round2(pose.center[1] + nodeY - (ry + r.dy))];
}

/** A drag at playhead `t`: the item itself, a new move ending at `t`, or the move the playhead is in (see editTarget). */
export function dragEdit(item: Item, r: Resolved, t: number, nodeX: number, nodeY: number, lineName: (id: string) => string): CanvasEdit {
  const target = editTarget(item, t);
  if (target.kind === 'item') return { patch: dragPatch(item, r, nodeX, nodeY) };
  const along = target.kind === 'move' ? item.moves![target.index].along : undefined;
  if (along) return { patch: {}, refused: `This move follows ${lineName(along.line)}. Change it in Moves.` };
  return withMove(item, target, { to: movedCenter(item, r, nodeX, nodeY) });
}

/** A resize or rotation at playhead `t`: on a move it sets scale, rotation and (unless it travels a line) where it goes. */
export function transformEdit(item: Item, r: Resolved, t: number, node: NodeTransform, lineName: (id: string) => string): CanvasEdit {
  const target = editTarget(item, t);
  if (target.kind === 'item') return { patch: transformPatch(item, r, node) };
  const pose = r.pose ?? basePose(item);
  const along = target.kind === 'move' ? item.moves![target.index].along : undefined;
  const change: Partial<Move> = {};
  const scale = round2(clamp((pose.scale * node.scaleX) / r.scale, MOVE_SCALE[0], MOVE_SCALE[1]));
  if (Math.abs(scale - pose.scale) > 0.005) change.scale = scale;
  // The group's rotation is the pose's plus a loop's spin: keep only the pose's part.
  const rotation = round2(node.rotation - (r.rotation - (pose.rotation - item.rotation)));
  if (Math.abs(rotation - pose.rotation) > 0.01) {
    if (along?.turn) return { patch: {}, refused: `This move turns along ${lineName(along.line)}. Change it in Moves.` };
    change.rotation = rotation;
  }
  if (!along) {
    const to = movedCenter(item, r, node.x, node.y);
    if (Math.hypot(to[0] - pose.center[0], to[1] - pose.center[1]) > 0.5) change.to = to;
  }
  return Object.keys(change).length ? withMove(item, target, change) : { patch: {} };
}

/** The selected item's route for the editor: its base centre, then each move's end (along-moves follow the line's path at `t`). */
export function motionPath(item: Item, lookup: MoveLookup, t: number): { points: Point[]; ends: Point[] } {
  const points: Point[] = [restCenter(item)];
  const ends: Point[] = [];
  for (const move of item.moves ?? []) {
    if (move.along) {
      const path = lookup.path(move.along.line, t, item.id);
      if (path) points.push(...(move.along.reverse ? [...path].reverse() : path));
    }
    const end = poseAt(item, move.end, lookup)?.center;
    if (!end) continue;
    if (!move.along) points.push(end);
    ends.push(end);
  }
  return { points, ends };
}
