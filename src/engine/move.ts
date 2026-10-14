import type { Item, ItemType, Move, Point } from '../model/types';
import { DEFAULT_MOVE_LENGTH, MAX_MOVES, MIN_MOVE_LENGTH, MOVE_SCALE, PALETTE } from '../model/defaults';
import { clamp, round2 } from '../model/math';
import { mixColor } from '../model/color';
import { headingAlong, pointAlong } from '../render/paths';
import { ease } from './easing';
import type { Resolved } from './resolveItem';

export type MoveColorKey = 'fill' | 'border' | 'color';

/** The colour keys a move can change on each kind of item: the style keys scene code has for it. */
export function moveColorKeys(type: ItemType): MoveColorKey[] {
  if (type === 'rect' || type === 'circle' || type === 'meter') return ['fill', 'border', 'color'];
  if (type === 'text' || type === 'icon') return ['color'];
  if (type === 'image') return ['fill', 'border'];
  return [];
}

/** The ids of items that have a move along line `lineId`: they can't be attached to that line. */
export function ridersOf(items: Item[], lineId: string): Set<string> {
  const riders = new Set<string>();
  for (const item of items) if (item.moves?.some((m) => m.along?.line === lineId)) riders.add(item.id);
  return riders;
}

/** What moves change, as absolute values at one moment. */
export interface Pose {
  center: Point;
  /** × the item's own size. */
  scale: number;
  /** Degrees. */
  rotation: number;
  /** In place of the item's own opacity. */
  opacity: number;
  /** Box, circle, meter: fill and outline. `color`: label or text colour, an icon's stroke, a meter's bar. */
  fill: string;
  border: string;
  color: string;
  /** Icons during a colour move: draw the icon in `from`, then in `to` on top at opacity `amount`. */
  iconBlend?: { from: string; to: string; amount: number };
}

/** What moves need from the rest of the project. */
export interface MoveLookup {
  /** A line's or arrow's path at time `t`, start to end; undefined when it is missing, attached to `mover`, or has no path. */
  path(line: string, t: number, mover: string): Point[] | undefined;
}

/** A lookup that knows no lines: along-moves stay put. */
export const NO_PATHS: MoveLookup = { path: () => undefined };

export const restCenter = (item: Item): Point => [item.x + item.width / 2, item.y + item.height / 2];

/** The item as placed: its rest centre, its own size, rotation, opacity and colours. */
export function basePose(item: Item): Pose {
  const color =
    item.type === 'icon' ? item.style.stroke : item.type === 'meter' ? (item.meter?.color ?? PALETTE.accent) : (item.text?.color ?? PALETTE.text);
  return {
    center: restCenter(item),
    scale: 1,
    rotation: item.rotation,
    opacity: item.opacity,
    fill: item.style.fill,
    border: item.style.stroke,
    color,
  };
}

// Written so p = 1 lands exactly on b (a + (b - a) * p gives 0.19999999999999996 for 0.8 → 0.2).
const lerp = (a: number, b: number, p: number) => (1 - p) * a + p * b;

/** The pose `p` of the way through `move` (p may overshoot with back and spring), from the pose before it; `t` is when, for along-moves. */
function step(item: Item, from: Pose, move: Move, p: number, t: number, lookup: MoveLookup): Pose {
  const q = clamp(p, 0, 1);
  const next: Pose = { ...from, iconBlend: undefined };
  if (move.to) next.center = [lerp(from.center[0], move.to[0], p), lerp(from.center[1], move.to[1], p)];
  if (move.scale !== undefined) next.scale = Math.max(0, lerp(from.scale, move.scale, p));
  if (move.rotation !== undefined) next.rotation = lerp(from.rotation, move.rotation, p);
  if (move.along) {
    const path = lookup.path(move.along.line, t, item.id);
    if (path && path.length >= 2) {
      const points = move.along.reverse ? [...path].reverse() : path;
      next.center = pointAlong(points, q);
      if (move.along.turn) next.rotation = item.rotation + headingAlong(points, q);
    }
  }
  if (move.opacity !== undefined) next.opacity = lerp(from.opacity, move.opacity, q);
  if (move.fill !== undefined) next.fill = mixColor(from.fill, move.fill, q);
  if (move.border !== undefined) next.border = mixColor(from.border, move.border, q);
  if (move.color !== undefined) {
    next.color = mixColor(from.color, move.color, q);
    if (item.type === 'icon' && q > 0 && q < 1) next.iconBlend = { from: from.color, to: move.color, amount: q };
  }
  return next;
}

/** Where the item's moves have it at time `t`; undefined when it has none. A finished along-move rests where the line ended when it finished. */
export function poseAt(item: Item, t: number, lookup: MoveLookup): Pose | undefined {
  const moves = item.moves;
  if (!moves?.length || item.link) return undefined;
  let pose = basePose(item);
  for (const move of moves) {
    if (t <= move.start) break;
    const done = t >= move.end;
    const p = done ? 1 : ease(move.easing, (t - move.start) / Math.max(move.end - move.start, 1e-6));
    pose = step(item, pose, move, p, done ? move.end : t, lookup);
    if (!done) break;
  }
  return pose;
}

/** The look at `t` with the item's moves: the pose as offsets from its rest pose (in/out, loops and glow apply on top). */
export function applyMoves(item: Item, r: Resolved, pose: Pose | undefined): Resolved {
  if (!pose || !r.visible) return r;
  const [cx, cy] = restCenter(item);
  return {
    ...r,
    dx: r.dx + pose.center[0] - cx,
    dy: r.dy + pose.center[1] - cy,
    scale: r.scale * pose.scale,
    rotation: r.rotation + pose.rotation - item.rotation,
    pose,
  };
}

/** The item with the pose's opacity and colours in place of its own (position, size and rotation stay: they are offsets). */
export function posedItem(item: Item, pose: Pose): Item {
  const keys = moveColorKeys(item.type);
  const next: Item = { ...item, opacity: pose.opacity, style: { ...item.style } };
  if (keys.includes('fill')) next.style.fill = pose.fill;
  if (keys.includes('border')) next.style.stroke = pose.border;
  if (item.type === 'icon') next.style.stroke = pose.color;
  else if (item.type === 'meter') next.meter = item.meter && { ...item.meter, color: pose.color };
  else if (item.text) next.text = { ...item.text, color: pose.color };
  return next;
}

/** What a canvas edit at playhead `t` changes: the item itself, one of its moves, or a new move. */
export type EditTarget = { kind: 'item' } | { kind: 'move'; index: number } | { kind: 'new'; start: number; end: number };

export function editTarget(item: Item, t: number): EditTarget {
  const moves = item.moves ?? [];
  if (!moves.length || t <= moves[0].start) return { kind: 'item' };
  const inside = moves.findIndex((m) => m.start < t && t <= m.end);
  if (inside >= 0) return { kind: 'move', index: inside };
  let previous = 0;
  moves.forEach((m, i) => {
    if (m.end <= t) previous = i;
  });
  const start = Math.max(t - DEFAULT_MOVE_LENGTH, moves[previous].end, item.start);
  if (t - start < MIN_MOVE_LENGTH - 1e-9) return { kind: 'move', index: previous };
  return { kind: 'new', start: round2(start), end: round2(t) };
}

/** Where "+ Add move" puts a move: ending at the playhead (kept inside the item), or starting there when there's no room before; null inside a move. */
export function slotAt(item: Item, t: number): { start: number; end: number } | null {
  const at = clamp(t, item.start, item.end);
  const moves = item.moves ?? [];
  if (moves.some((m) => m.start < at && at < m.end)) return null;
  const before = Math.max(at - DEFAULT_MOVE_LENGTH, item.start, ...moves.filter((m) => m.end <= at).map((m) => m.end));
  if (at - before >= MIN_MOVE_LENGTH - 1e-9) return { start: round2(before), end: round2(at) };
  const after = Math.min(at + DEFAULT_MOVE_LENGTH, ...moves.filter((m) => m.start >= at).map((m) => m.start));
  if (after - at >= MIN_MOVE_LENGTH - 1e-9) return { start: round2(at), end: round2(after) };
  return null;
}

/** Hundredths like scene code, at least MIN_MOVE_LENGTH long, scale and opacity in range, sorted by start; none = undefined. */
export function normalizeMoves(moves: Move[] | undefined): Move[] | undefined {
  if (!moves?.length) return undefined;
  const out = moves.map((m) => {
    const start = round2(Math.max(0, m.start));
    const next: Move = { ...m, start, end: round2(Math.max(m.end, start + MIN_MOVE_LENGTH)) };
    if (m.to) next.to = [round2(m.to[0]), round2(m.to[1])];
    if (m.scale !== undefined) next.scale = round2(clamp(m.scale, MOVE_SCALE[0], MOVE_SCALE[1]));
    if (m.rotation !== undefined) next.rotation = round2(m.rotation);
    if (m.opacity !== undefined) next.opacity = round2(clamp(m.opacity, 0, 1));
    return next;
  });
  return out.sort((a, b) => a.start - b.start).slice(0, MAX_MOVES);
}

export const shiftMoves = (moves: Move[], dt: number): Move[] => moves.map((m) => ({ ...m, start: m.start + dt, end: m.end + dt }));

export const offsetMoves = (moves: Move[], dx: number, dy: number): Move[] =>
  moves.map((m) => (m.to ? { ...m, to: [m.to[0] + dx, m.to[1] + dy] as Point } : m));
