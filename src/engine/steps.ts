import type { Item, Move, Project, Step } from '../model/types';
import { CAPTION_FADE, DEFAULT_MOVE_EASING, DEFAULT_STEP_HOLD, DEFAULT_STEP_TRANSITION, defaultCaptions } from '../model/defaults';
import { createItem } from '../model/createItem';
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

/** Each step change on `id` as a move over that step's transition. */
function stepMoves(id: string, steps: readonly Step[], spans: readonly StepSpan[]): Move[] {
  const out: Move[] = [];
  steps.forEach((step, k) => {
    const change = step.move[id];
    if (change) out.push({ ...change, start: spans[k].start, end: spans[k].start + step.transition, easing: step.easing });
  });
  return out;
}

/** One text item per step that says something, in the caption style, on screen while its step is. */
function captionItems(project: Project, steps: readonly Step[], spans: readonly StepSpan[]): Item[] {
  const style = project.captions ?? defaultCaptions(project);
  const fade = { type: 'fade' as const, duration: CAPTION_FADE, easing: 'easeOut' as const };
  return steps.flatMap((step, k) => {
    if (!step.say.trim()) return [];
    const base = createItem('text', { center: { x: style.at[0], y: style.at[1] }, time: 0, projectDuration: project.duration, existing: [] });
    const item: Item = {
      ...base,
      id: `${CAPTION_PREFIX}${step.id}`,
      name: `Caption ${k + 1}`,
      start: spans[k].start,
      end: spans[k].end,
      animIn: fade,
      animOut: fade,
      text: { ...base.text!, content: step.say, fontSize: style.fontSize, color: style.color, align: 'center', pill: { ...base.text!.pill, enabled: style.pill } },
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
      const start = spans[m.add].start;
      const end = m.remove === undefined ? project.duration : spans[m.remove].start + phaseDurations(item).outDur;
      next = { ...next, start, end: Math.max(start, Math.min(end, project.duration)) };
      timed.set(item.id, next);
    }
    const changes = stepMoves(item.id, steps, spans);
    if (changes.length) next = { ...next, moves: [...(item.moves ?? []), ...changes].sort((a, b) => a.start - b.start) };
    return next;
  });
  // Lines no step mentions follow the items steps control at their ends.
  const mentioned = new Set(steps.flatMap((s) => [...s.add, ...s.remove, ...Object.keys(s.move)]));
  const joined = items.map((item) => {
    if (!item.link || mentioned.has(item.id)) return item;
    const ends = [item.link.from, item.link.to].flatMap((end) => ('item' in end && timed.has(end.item) ? [timed.get(end.item)!] : []));
    if (!ends.length) return item;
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
