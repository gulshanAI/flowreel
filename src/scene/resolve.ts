import type { Anim, AnimType, Item, Pattern, Project, TextProps } from '../model/types';
import { createItem, defaultLabel, linkLabel, meterLabel } from '../model/createItem';
import { COMMON_ANIMS, defaultProject, inAnimsFor, PALETTE } from '../model/defaults';
import { fitTextBox, type MeasureText } from '../model/textFit';
import { idBase, uniqueId } from '../model/ids';
import { defaultHeads, defaultRoute, FLOW_SPEED } from '../model/links';
import { clampTiming, normalizeCanvasSide } from '../model/limits';
import { phaseDurations } from '../engine/resolveItem';
import { defaultEvery, LOOP_DEFAULTS, newLoop } from '../engine/loop';
import { newGlow } from '../engine/glow';
import {
  DEFAULT_ANIM_DURATION,
  DEFAULT_EASING,
  DEFAULT_LENGTH,
  KIND_TYPE,
  type Path,
  type Problem,
  type SceneAnim,
  type SceneDoc,
  type SceneItem,
  type ScenePattern,
} from './format';
import { didYouMean } from './suggest';
import { newPattern, withMotion } from '../model/pattern';

/** Ids for every scene item: its own, or `${base}${n}` in order for items without one. */
export function assignIds(items: readonly SceneItem[]): string[] {
  const taken = new Set(items.flatMap((item) => (item.id ? [item.id] : [])));
  return items.map((item) => {
    if (item.id) return item.id;
    const id = uniqueId(idBase(KIND_TYPE[item.kind], item.icon), taken);
    taken.add(id);
    return id;
  });
}

const isLineKind = (item: SceneItem) => item.kind === 'line' || item.kind === 'arrow';

function sceneAnim(own: SceneAnim | undefined, fallback: SceneAnim | undefined, kindDefault: Anim, allowed: readonly AnimType[]): Anim {
  const pick = own ?? (fallback && allowed.includes(fallback.type) ? fallback : undefined);
  if (!pick) return kindDefault;
  return { type: pick.type, duration: pick.duration ?? DEFAULT_ANIM_DURATION, easing: pick.easing ?? DEFAULT_EASING };
}

function labelStyle(s: SceneItem): Partial<TextProps> {
  const style: Partial<TextProps> = {};
  if (s.fontSize !== undefined) style.fontSize = s.fontSize;
  if (s.fontWeight !== undefined) style.fontWeight = s.fontWeight;
  if (s.color !== undefined) style.color = s.color;
  if (s.align !== undefined) style.align = s.align;
  return style;
}

/** The item's kind, size, style, text and animations: everything except position and timing. */
function buildItem(s: SceneItem, id: string, scene: SceneDoc, length: number, measure?: MeasureText): Item {
  const type = KIND_TYPE[s.kind];
  const item = createItem(type, { center: { x: 0, y: 0 }, time: 0, projectDuration: length, existing: [], iconName: s.icon, measure });
  item.id = id;
  item.name = s.name ?? id;
  if (s.size) [item.width, item.height] = s.size;
  if (s.rotate !== undefined) item.rotation = s.rotate;
  if (s.opacity !== undefined) item.opacity = s.opacity;

  const stroked = type === 'icon' || type === 'line' || type === 'arrow';
  if (s.fill !== undefined) item.style.fill = s.fill;
  if (s.border !== undefined) item.style.stroke = s.border;
  if (s.borderWidth !== undefined) item.style.strokeWidth = s.borderWidth;
  if (s.radius !== undefined) item.style.cornerRadius = s.radius;
  if (stroked && s.color !== undefined) item.style.stroke = s.color;
  if (s.thickness !== undefined) item.style.strokeWidth = s.thickness;

  if (type === 'text') {
    const text: TextProps = { ...item.text!, ...labelStyle(s), content: s.label ?? '' };
    if (s.pill !== undefined) {
      text.pill = { ...text.pill, enabled: s.pill !== false, ...(typeof s.pill === 'string' ? { color: s.pill } : {}) };
    }
    if (s.pillPadding !== undefined) text.pill = { ...text.pill, padding: s.pillPadding };
    item.text = text;
  } else if (type === 'rect' || type === 'circle') {
    item.text = s.label ? { ...defaultLabel(), ...labelStyle(s), content: s.label } : undefined;
  } else if (type === 'meter') {
    // A meter's `color` is its bar; the label only takes a size.
    item.text = s.label ? meterLabel(s.label, s.fontSize) : undefined;
    item.meter = {
      ...item.meter!,
      ...(s.level && { level: s.level }),
      ...(s.warn !== undefined && { warn: s.warn }),
      ...(s.percent !== undefined && { percent: s.percent }),
      ...(s.color !== undefined && { color: s.color }),
    };
  }
  if (s.icon) item.icon = { name: s.icon };
  if (s.link) {
    item.link = {
      from: s.link.from,
      to: s.link.to,
      route: s.route ?? defaultRoute(s.link.from, s.link.to),
      dash: s.dash ?? false,
      heads: s.heads ?? defaultHeads(type),
      ...(s.flow ? { flow: { dots: s.flow, speed: s.flowSpeed ?? FLOW_SPEED, color: s.flowColor ?? PALETTE.accent } } : {}),
    };
  }
  if ((type === 'line' || type === 'arrow') && s.label) item.text = linkLabel(s.label, s.fontSize);
  if (s.loop) {
    const duration = s.loop.duration ?? LOOP_DEFAULTS[s.loop.type].duration;
    item.loop = {
      ...newLoop(s.loop.type),
      duration,
      every: s.every ?? defaultEvery(s.loop.type, duration),
      repeat: s.repeat === undefined ? null : s.repeat,
      start: s.start ?? { delay: 0 },
      on: s.on ?? 'rhythm',
      strength: s.strength ?? 1,
      color: s.loopColor ?? PALETTE.accent,
    };
  }
  if (s.glow) {
    item.glow = { ...newGlow(s.glow), color: s.glowColor ?? PALETTE.accent, strength: s.glowStrength ?? 1, breathe: s.breathe ?? false, focus: s.focus ?? false };
  }
  item.animIn = sceneAnim(s.in, scene.defaults.in, item.animIn, inAnimsFor(type));
  item.animOut = sceneAnim(s.out, scene.defaults.out, item.animOut, COMMON_ANIMS);
  return type === 'text' ? fitTextBox(item, measure) : item;
}

/** A pattern from scene code: its type's defaults, its motion's defaults, then the values given. */
export function resolvePattern(s: ScenePattern | null | undefined): Pattern | undefined {
  if (!s) return undefined;
  const base = newPattern(s.type);
  const pattern = s.motion ? withMotion(base, s.motion) : base;
  for (const [key, value] of Object.entries(s)) {
    if (value !== undefined) (pattern as unknown as Record<string, unknown>)[key] = value;
  }
  return pattern;
}

/**
 * Turns checked scene code into a project: ids, defaults, placement helpers (in dependency order),
 * relative timing and connections. Problems carry paths; the project is best effort when there are any.
 */
export function resolveScene(scene: SceneDoc, measure?: MeasureText): { project: Project; problems: Problem[] } {
  const problems: Problem[] = [];
  const fail = (path: Path, message: string) => problems.push({ path, message });
  const fallback = defaultProject();
  const length = scene.canvas.length ?? DEFAULT_LENGTH;
  const project: Project = {
    name: scene.name ?? fallback.name,
    width: normalizeCanvasSide(scene.canvas.width, fallback.width),
    height: normalizeCanvasSide(scene.canvas.height, fallback.height),
    background: scene.canvas.background ?? fallback.background,
    duration: length,
    items: [],
  };
  const pattern = resolvePattern(scene.canvas.pattern);
  if (pattern) project.pattern = pattern;
  const ids = assignIds(scene.items);
  const index = new Map(ids.map((id, i) => [id, i]));
  const findRef = (ref: string, path: Path): number | undefined => {
    const i = index.get(ref);
    if (i === undefined) fail(path, `no item with id "${ref}"${didYouMean(ref, ids)}`);
    return i;
  };
  const items = scene.items.map((s, i) => buildItem(s, ids[i], scene, length, measure));

  // Placement, following helpers to the items they refer to.
  const centers: ([number, number] | undefined)[] = [];
  const placing = new Set<number>();
  const centerOf = (i: number): [number, number] => {
    const known = centers[i];
    if (known) return known;
    const s = scene.items[i];
    const me = items[i];
    let center: [number, number] = [project.width / 2, project.height / 2];
    if (s.at) center = s.at;
    else if (s.place) {
      const path = ['items', i, s.place.dir];
      const j = findRef(s.place.ref, path);
      if (j !== undefined && isLineKind(scene.items[j])) {
        fail(path, `can't place next to the ${scene.items[j].kind} "${ids[j]}"`);
      } else if (j !== undefined && (j === i || placing.has(j))) {
        fail(path, `placement loop: "${ids[i]}" and "${ids[j]}" depend on each other`);
      } else if (j !== undefined) {
        placing.add(i);
        const [rx, ry] = centerOf(j);
        placing.delete(i);
        const ref = items[j];
        const gap = s.place.gap;
        if (s.place.dir === 'below') center = [rx, ry + ref.height / 2 + gap + me.height / 2];
        if (s.place.dir === 'above') center = [rx, ry - ref.height / 2 - gap - me.height / 2];
        if (s.place.dir === 'rightOf') center = [rx + ref.width / 2 + gap + me.width / 2, ry];
        if (s.place.dir === 'leftOf') center = [rx - ref.width / 2 - gap - me.width / 2, ry];
      }
    }
    centers[i] = center;
    return center;
  };
  items.forEach((item, i) => {
    if (item.link) return;
    const [cx, cy] = centerOf(i);
    item.x = cx - item.width / 2;
    item.y = cy - item.height / 2;
  });

  // Lines join placed items (boxes, circles, text, icons), not other lines.
  scene.items.forEach((s, i) => {
    if (!s.link) return;
    for (const end of [s.link.from, s.link.to]) {
      if (!('item' in end)) continue;
      const j = findRef(end.item, ['items', i, s.kind]);
      if (j !== undefined && isLineKind(scene.items[j])) {
        fail(['items', i, s.kind], `can't connect to the ${scene.items[j].kind} "${end.item}"; connect boxes, circles, text or icons`);
      }
    }
  });

  // Loops that start with another item, and glows that follow one, need it to exist.
  scene.items.forEach((s, i) => {
    if (s.start?.item !== undefined) findRef(s.start.item, ['items', i, 'start']);
    for (const w of s.glow ?? []) if ('item' in w) findRef(w.item, ['items', i, 'glow']);
  });

  // Timing, following after/with to the items they refer to.
  const timings: ({ start: number; end: number } | undefined)[] = [];
  const timing = new Set<number>();
  const timingOf = (i: number): { start: number; end: number } => {
    const known = timings[i];
    if (known) return known;
    const s = scene.items[i];
    let start = s.time?.start ?? 0;
    const ref = s.after ?? s.with;
    if (!s.time && ref !== undefined) {
      const key = s.after !== undefined ? 'after' : 'with';
      const path = ['items', i, key];
      const j = findRef(ref, path);
      if (j !== undefined && (j === i || timing.has(j))) {
        fail(path, `timing loop: "${ids[i]}" and "${ids[j]}" depend on each other`);
      } else if (j !== undefined) {
        timing.add(i);
        const other = timingOf(j);
        timing.delete(i);
        start = other.start + (key === 'after' ? phaseDurations({ ...items[j], ...other }).inDur : 0);
      }
    }
    if (!s.time) start += s.delay ?? 0;
    const end = s.time?.end ?? (s.duration !== undefined ? start + s.duration : length);
    const result = clampTiming(start, end, length);
    timings[i] = result;
    return result;
  };
  items.forEach((item, i) => Object.assign(item, timingOf(i)));

  project.items = items;
  return { project, problems };
}
