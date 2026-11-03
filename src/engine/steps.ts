import type { Item, Move, Project, Step, StepChange } from '../model/types';
import {
  CAPTION_FADE,
  DEFAULT_MOVE_EASING,
  DEFAULT_STEP_HOLD,
  DEFAULT_STEP_TRANSITION,
  MAX_STEPS,
  MIN_MOVE_LENGTH,
  MIN_STEP_HOLD,
  MOVE_SCALE,
  defaultCaptions,
} from '../model/defaults';
import { clamp, round2 } from '../model/math';
import { createItem } from '../model/createItem';
import { projectFont, themeOf } from '../model/theme';
import { fitTextBox } from '../model/textFit';
import { phaseDurations } from './resolveItem';

/** A new, empty step. */
export const newStep = (id: string): Step => ({
  id,
  say: '',
  hold: DEFAULT_STEP_HOLD,
  transition: DEFAULT_STEP_TRANSITION,
  easing: DEFAULT_MOVE_EASING,
  add: [],
  remove: [],
  move: {},
});

/** When a step starts, when its changes have finished, and when the next one starts (the last: when the video ends). */
export interface StepSpan {
  id: string;
  start: number;
  settled: number;
  end: number;
}

export function stepSpans(steps: readonly Step[], duration: number): StepSpan[] {
  const out: StepSpan[] = [];
  let next = 0;
  for (const step of steps) {
    const start = step.time ?? next;
    next = start + step.hold;
    if (out.length) out[out.length - 1].end = start;
    out.push({ id: step.id, start, settled: start + step.transition, end: start });
  }
  const last = out[out.length - 1];
  if (last) last.end = Math.max(duration, last.start);
  return out;
}

/** The step (index) that adds an item, and the later one that removes it. */
export interface Membership {
  add: number;
  remove?: number;
}

/** Every item steps control: the first step that adds it, and the first later step that removes it. */
export function stepMembership(steps: readonly Step[]): Map<string, Membership> {
  const out = new Map<string, Membership>();
  steps.forEach((step, k) => {
    for (const id of step.add) if (!out.has(id)) out.set(id, { add: k });
    for (const id of step.remove) {
      const m = out.get(id);
      if (m && m.remove === undefined && k > m.add) m.remove = k;
    }
  });
  return out;
}

/** The step that has most recently started at `t`; undefined before the first. */
export function stepIndexAt(spans: readonly StepSpan[], t: number): number | undefined {
  let found: number | undefined;
  spans.forEach((span, k) => {
    if (span.start <= t) found = k;
  });
  return found;
}

/** Whether an item is on screen at step `k`: added at or before it, and not removed at or before it. */
export const onScreenAt = (m: Membership | undefined, k: number): boolean =>
  !!m && m.add <= k && (m.remove === undefined || k < m.remove);

/** Caption items are `#` + their step's id: no real id can contain `#`. */
export const CAPTION_PREFIX = '#';
export const isCaption = (id: string): boolean => id.startsWith(CAPTION_PREFIX);

/**
 * Each step change on `id` as a move over that step's transition, ended by the step's end when that comes first (so the
 * next step's change on it starts from where this one got to), and never shorter than MIN_MOVE_LENGTH.
 */
function stepMoves(id: string, steps: readonly Step[], spans: readonly StepSpan[]): Move[] {
  const out: Move[] = [];
  steps.forEach((step, k) => {
    const change = step.move[id];
    if (!change) return;
    const { start, end } = spans[k];
    out.push({ ...change, start, end: Math.max(start + MIN_MOVE_LENGTH, Math.min(start + step.transition, end)), easing: step.easing });
  });
  return out;
}

/** When an item steps control is on screen: from its add step's start to its remove step's start plus its out animation (or the video's end). */
export function stepTiming(item: Item, m: Membership, spans: readonly StepSpan[], duration: number): { start: number; end: number } {
  const start = spans[m.add].start;
  const end = m.remove === undefined ? duration : spans[m.remove].start + phaseDurations(item).outDur;
  return { start, end: Math.max(start, Math.min(end, duration)) };
}

/** Lines and arrows no step mentions with an end that steps control: they show while their ends are on screen. */
export function joinedLines(project: Project): Set<string> {
  const steps = project.steps ?? [];
  const out = new Set<string>();
  if (!steps.length) return out;
  const members = stepMembership(steps);
  const ids = new Set(project.items.map((item) => item.id));
  const controlled = (id: string) => members.has(id) && ids.has(id);
  const mentioned = new Set(steps.flatMap((s) => [...s.add, ...s.remove, ...Object.keys(s.move)]));
  for (const item of project.items) {
    if (!item.link || mentioned.has(item.id)) continue;
    if ([item.link.from, item.link.to].some((end) => 'item' in end && controlled(end.item))) out.add(item.id);
  }
  return out;
}

/** One text item per step that says something, in the caption style, on screen while its step is. */
function captionItems(project: Project, steps: readonly Step[], spans: readonly StepSpan[]): Item[] {
  const style = project.captions ?? defaultCaptions(project);
  const theme = themeOf(project);
  const font = projectFont(project);
  const fade = { type: 'fade' as const, duration: CAPTION_FADE, easing: 'easeOut' as const };
  return steps.flatMap((step, k) => {
    if (!step.say.trim()) return [];
    const base = createItem('text', { center: { x: style.at[0], y: style.at[1] }, time: 0, projectDuration: project.duration, existing: [], theme, font });
    const item: Item = {
      ...base,
      id: `${CAPTION_PREFIX}${step.id}`,
      name: `Caption ${k + 1}`,
      start: spans[k].start,
      end: spans[k].end,
      animIn: fade,
      animOut: fade,
      text: { ...base.text!, content: step.say, fontSize: style.fontSize, color: style.color, align: 'center', pill: { ...base.text!.pill, enabled: style.pill, color: theme.captions.pillColor, ...(theme.pillBorder === 'transparent' ? {} : { border: 'transparent' }) } },
    };
    return [fitTextBox(item)];
  });
}

function build(project: Project, steps: readonly Step[]): Project {
  const spans = stepSpans(steps, project.duration);
  const members = stepMembership(steps);
  const timed = new Map<string, { start: number; end: number }>();
  const items = project.items.map((item) => {
    const m = members.get(item.id);
    let next = item;
    if (m) {
      next = { ...next, ...stepTiming(item, m, spans, project.duration) };
      timed.set(item.id, next);
    }
    const changes = stepMoves(item.id, steps, spans);
    if (changes.length) next = { ...next, moves: [...(item.moves ?? []), ...changes].sort((a, b) => a.start - b.start) };
    return next;
  });
  // Lines no step mentions follow the items steps control at their ends.
  const joining = joinedLines(project);
  const joined = items.map((item) => {
    if (!item.link || !joining.has(item.id)) return item;
    const ends = [item.link.from, item.link.to].flatMap((end) => ('item' in end && timed.has(end.item) ? [timed.get(end.item)!] : []));
    const start = Math.max(...ends.map((e) => e.start));
    const end = Math.min(...ends.map((e) => e.end));
    return { ...item, start, end: Math.max(start, end) };
  });
  return { ...project, items: [...joined, ...captionItems(project, steps, spans)] };
}

const built = new WeakMap<Project, Project>();

/** The project as it plays: steps time their items, their changes become moves, lines join, captions show. */
export function effectiveProject(project: Project): Project {
  const steps = project.steps;
  if (!steps?.length) return project;
  let out = built.get(project);
  if (!out) {
    out = build(project, steps);
    built.set(project, out);
  }
  return out;
}

/** A step change with its numbers in range and in hundredths; `along` goes when its line is gone. */
function tidyChange(change: StepChange, lines: ReadonlySet<string>): StepChange {
  const out: StepChange = {};
  if (change.to) out.to = [round2(change.to[0]), round2(change.to[1])];
  if (change.along && lines.has(change.along.line)) out.along = change.along;
  if (change.scale !== undefined) out.scale = round2(clamp(change.scale, MOVE_SCALE[0], MOVE_SCALE[1]));
  if (change.rotation !== undefined) out.rotation = round2(change.rotation);
  if (change.opacity !== undefined) out.opacity = round2(clamp(change.opacity, 0, 1));
  for (const key of ['fill', 'border', 'color'] as const) if (change[key] !== undefined) out[key] = change[key];
  return out;
}

const unique = (ids: readonly string[]) => [...new Set(ids)];

/**
 * Steps as the editor keeps them:
 * - ids that exist; each item added once and removed once at a later step;
 * - changes only for items on screen at that step (and not leaving at it), and not over one of the item's own moves;
 * - holds and transitions in range, in hundredths; pins no earlier than the previous step's start;
 * - none left = no `steps` key.
 */
export function normalizeSteps(project: Project): Project {
  const steps = project.steps;
  if (!steps) return project;
  if (!steps.length) {
    const { steps: _gone, ...rest } = project;
    return rest;
  }
  const ids = new Set(project.items.map((item) => item.id));
  const byId = new Map(project.items.map((item) => [item.id, item]));
  const lines = new Set(project.items.filter((item) => item.link).map((item) => item.id));
  const added = new Map<string, number>();
  const removed = new Set<string>();
  let previous = -Infinity;
  let next = 0;
  const out = steps.slice(0, MAX_STEPS).map((step, k): Step => {
    const hold = round2(Math.max(MIN_STEP_HOLD, step.hold));
    const transition = round2(Math.max(MIN_MOVE_LENGTH, step.transition));
    let time = step.time === undefined ? undefined : round2(Math.max(0, step.time));
    if (time !== undefined && time < previous) time = undefined;
    const start = time ?? next;
    previous = start;
    next = start + hold;
    const add = unique(step.add).filter((id) => ids.has(id) && !added.has(id));
    for (const id of add) added.set(id, k);
    const remove = unique(step.remove).filter((id) => added.has(id) && added.get(id)! < k && !removed.has(id));
    for (const id of remove) removed.add(id);
    const move: Record<string, StepChange> = {};
    for (const [id, change] of Object.entries(step.move)) {
      if (!added.has(id) || removed.has(id)) continue;
      // The reader refuses a change over one of the item's own moves (start to start + transition), so it goes.
      if (byId.get(id)?.moves?.some((m) => start < m.end && m.start < start + transition)) continue;
      const tidy = tidyChange(change, lines);
      if (Object.keys(tidy).length) move[id] = tidy;
    }
    const { time: _old, ...rest } = step;
    return { ...rest, hold, transition, ...(time !== undefined && { time }), add, remove, move };
  });
  return { ...project, steps: out };
}

/** Where a canvas edit to an item that steps control goes at `t`; undefined for items steps don't control. */
export type StepTarget = { kind: 'none' } | { kind: 'item' } | { kind: 'step'; index: number };

export function stepEditTarget(project: Project, id: string, t: number): StepTarget | undefined {
  const steps = project.steps ?? [];
  const m = stepMembership(steps).get(id);
  if (!m) return undefined;
  const k = stepIndexAt(stepSpans(steps, project.duration), t);
  if (k === undefined || !onScreenAt(m, k)) return { kind: 'none' };
  if (k === m.add && !steps[k].move[id]) return { kind: 'item' };
  return { kind: 'step', index: k };
}
