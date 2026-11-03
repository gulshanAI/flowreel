import type { Anim, AnimType, Item, Move, Pattern, Project, SoundClip, Step, StepChange, TextProps } from '../model/types';
import type { ImageSizeLookup } from '../model/imageSizes';
import { buildTheme, DARK_THEME, type Theme } from '../model/theme';
import type { FontName } from '../model/fonts';
import { createItem, defaultLabel, linkLabel, meterLabel } from '../model/createItem';
import {
  COMMON_ANIMS,
  DEFAULT_MOVE_EASING,
  DEFAULT_MOVE_LENGTH,
  DEFAULT_STEP_HOLD,
  DEFAULT_STEP_TRANSITION,
  defaultCaptions,
  defaultProject,
  DURATION_MAX,
  DURATION_MIN,
  inAnimsFor,
} from '../model/defaults';
import { clamp, round2 } from '../model/math';
import { stepMembership, stepSpans, stepTiming } from '../engine/steps';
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
  type SceneChange,
  type SceneClip,
  type SceneDoc,
  type SceneItem,
  type SceneMove,
  type ScenePattern,
  type SceneStep,
} from './format';
import { didYouMean } from './suggest';
import { newPattern, withMotion } from '../model/pattern';
import { ITEM_SOUND_MOMENTS, KIND_KEY, newClip, normalizeClip } from '../model/sound';

/** Ids for a scene's items, sounds and steps: their own, or `${base}${n}` in order (items, sounds, then steps) for those without one. */
export function sceneIds(scene: { items: readonly SceneItem[]; sounds: readonly SceneClip[]; steps?: readonly SceneStep[] }): { items: string[]; sounds: string[]; steps: string[] } {
  const steps = scene.steps ?? [];
  const taken = new Set([...scene.items, ...scene.sounds, ...steps].flatMap((x) => (x.id ? [x.id] : [])));
  const next = (base: string) => {
    const id = uniqueId(base, taken);
    taken.add(id);
    return id;
  };
  return {
    items: scene.items.map((item) => item.id ?? next(idBase(KIND_TYPE[item.kind], item.icon))),
    sounds: scene.sounds.map((clip) => clip.id ?? next(KIND_KEY[clip.kind])),
    steps: steps.map((step) => step.id ?? next('step')),
  };
}

/** Ids for scene items alone. */
export const assignIds = (items: readonly SceneItem[]): string[] => sceneIds({ items, sounds: [] }).items;

/** A step change from scene code: a move's targets, without its time and easing. */
function sceneChange(c: SceneChange): StepChange {
  const out: StepChange = {};
  if (c.to) out.to = c.to;
  if (c.along) out.along = { line: c.along.line, reverse: c.along.reverse, turn: c.turn ?? false };
  if (c.scale !== undefined) out.scale = c.scale;
  if (c.rotate !== undefined) out.rotation = c.rotate;
  if (c.opacity !== undefined) out.opacity = c.opacity;
  for (const key of ['fill', 'border', 'color'] as const) if (c[key] !== undefined) out[key] = c[key];
  return out;
}

/** A move from scene code: no end = the default length, default easing, no turning. */
export function sceneMove(m: SceneMove): Move {
  const move: Move = { start: m.time.start, end: m.time.end ?? m.time.start + DEFAULT_MOVE_LENGTH, easing: m.ease ?? DEFAULT_MOVE_EASING };
  if (m.to) move.to = m.to;
  if (m.along) move.along = { line: m.along.line, reverse: m.along.reverse, turn: m.turn ?? false };
  if (m.scale !== undefined) move.scale = m.scale;
  if (m.rotate !== undefined) move.rotation = m.rotate;
  if (m.opacity !== undefined) move.opacity = m.opacity;
  if (m.fill !== undefined) move.fill = m.fill;
  if (m.border !== undefined) move.border = m.border;
  if (m.color !== undefined) move.color = m.color;
  return move;
}

const isLineKind = (item: SceneItem) => item.kind === 'line' || item.kind === 'arrow';

function sceneAnim(own: SceneAnim | undefined, fallback: SceneAnim | undefined, kindDefault: Anim, allowed: readonly AnimType[]): Anim {
  const pick = own ?? (fallback && allowed.includes(fallback.type) ? fallback : undefined);
  if (!pick) return kindDefault;
  return { type: pick.type, duration: pick.duration ?? DEFAULT_ANIM_DURATION, easing: pick.easing ?? DEFAULT_EASING };
}

/** The font a scene item's text uses: its own, else the scene's. */
function fontOf(s: SceneItem, font: FontName): FontName {
  return s.font ?? font;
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
function buildItem(s: SceneItem, id: string, scene: SceneDoc, length: number, theme: Theme, sceneFont: FontName, measure?: MeasureText, imageSize: ImageSizeLookup = () => undefined): Item {
  const type = KIND_TYPE[s.kind];
  const font = fontOf(s, sceneFont);
  const item = createItem(type, { theme, font, center: { x: 0, y: 0 }, time: 0, projectDuration: length, existing: [], iconName: s.icon, measure, imageFile: s.image, imageSize: s.image ? imageSize(s.image) : undefined });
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
  if (s.shadow === 'soft' || s.shadow === 'hard') item.style.shadow = s.shadow;
  const pillBorder = (text: TextProps): TextProps => {
    if (s.pillBorder === undefined) return text;
    return { ...text, pill: { ...text.pill, border: s.pillBorder } };
  };

  if (type === 'text') {
    const text: TextProps = { ...item.text!, ...labelStyle(s), content: s.label ?? '' };
    if (s.pill !== undefined) {
      text.pill = { ...text.pill, enabled: s.pill !== false, ...(typeof s.pill === 'string' ? { color: s.pill } : {}) };
    }
    if (s.pillPadding !== undefined) text.pill = { ...text.pill, padding: s.pillPadding };
    item.text = pillBorder(text);
  } else if (type === 'rect' || type === 'circle') {
    item.text = s.label ? pillBorder({ ...defaultLabel(theme, font), ...labelStyle(s), content: s.label }) : undefined;
  } else if (type === 'meter') {
    // A meter's `color` is its bar; the label only takes a size.
    item.text = s.label ? meterLabel(s.label, s.fontSize, theme, font) : undefined;
    item.meter = {
      ...item.meter!,
      ...(s.level && { level: s.level }),
      ...(s.warn !== undefined && { warn: s.warn }),
      ...(s.percent !== undefined && { percent: s.percent }),
      ...(s.color !== undefined && { color: s.color }),
    };
  }
  if (s.icon) item.icon = { name: s.icon };
  if (type === 'image' && item.image) {
    item.image = {
      ...item.image,
      ...(s.fit && { fit: s.fit }),
      ...(s.shape && { shape: s.shape }),
      ...(s.zoom && { zoom: s.zoom }),
      ...(s.pan && { pan: s.pan }),
    };
    // A circle without a written size is a square of the picture frame's shorter side.
    if (item.image.shape === 'circle' && !s.size) item.width = item.height = Math.min(item.width, item.height);
  }
  if (s.link) {
    item.link = {
      from: s.link.from,
      to: s.link.to,
      route: s.route ?? defaultRoute(s.link.from, s.link.to),
      dash: s.dash ?? false,
      heads: s.heads ?? defaultHeads(type),
      ...(s.flow ? { flow: { dots: s.flow, speed: s.flowSpeed ?? FLOW_SPEED, color: s.flowColor ?? theme.colors.accent } } : {}),
    };
  }
  if ((type === 'line' || type === 'arrow') && s.label) item.text = linkLabel(s.label, s.fontSize, theme, font);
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
      color: s.loopColor ?? theme.colors.accent,
    };
  }
  if (s.glow) {
    item.glow = { ...newGlow(s.glow), color: s.glowColor ?? theme.colors.accent, strength: s.glowStrength ?? 1, breathe: s.breathe ?? false, focus: s.focus ?? false };
  }
  if (s.moves?.length) item.moves = s.moves.map(sceneMove).sort((a, b) => a.start - b.start);
  if (s.sounds) {
    item.sounds = {};
    for (const moment of ITEM_SOUND_MOMENTS) {
      const sound = s.sounds[moment];
      if (sound) item.sounds[moment] = { source: sound.source, volume: sound.volume ?? 1 };
    }
  }
  item.animIn = sceneAnim(s.in, scene.defaults.in, item.animIn, inAnimsFor(type));
  item.animOut = sceneAnim(s.out, scene.defaults.out, item.animOut, COMMON_ANIMS);
  return type === 'text' ? fitTextBox(item, measure) : item;
}

/** A pattern from scene code: its type's defaults, its motion's defaults, then the values given. */
export function resolvePattern(s: ScenePattern | null | undefined, theme: Theme = DARK_THEME): Pattern | undefined {
  if (!s) return undefined;
  const base = { ...newPattern(s.type), color: theme.patternColor };
  const pattern = s.motion ? withMotion(base, s.motion) : base;
  for (const [key, value] of Object.entries(s)) {
    if (value !== undefined) (pattern as unknown as Record<string, unknown>)[key] = value;
  }
  return pattern;
}

/** The video length the steps add up to: the last one's start plus its hold, kept within the limits. */
function stepsLength(steps: readonly SceneStep[]): number {
  let next = 0;
  for (const step of steps) next = (step.time ?? next) + (step.hold ?? DEFAULT_STEP_HOLD);
  return round2(clamp(next, DURATION_MIN, DURATION_MAX));
}

/**
 * Turns checked scene code into a project: ids, defaults, placement helpers (in dependency order),
 * relative timing and connections. Problems carry paths; the project is best effort when there are any.
 */
export function resolveScene(scene: SceneDoc, measure?: MeasureText, imageSize?: ImageSizeLookup): { project: Project; problems: Problem[] } {
  const problems: Problem[] = [];
  const fail = (path: Path, message: string) => problems.push({ path, message });
  const fallback = defaultProject();
  const theme = buildTheme(scene.canvas.theme);
  const sceneFont = scene.canvas.font ?? theme.font;
  // With steps the video is at least as long as they are (a shorter length grows to fit them, as in the editor).
  const length = scene.steps.length ? Math.max(scene.canvas.length ?? 0, stepsLength(scene.steps)) : (scene.canvas.length ?? DEFAULT_LENGTH);
  const project: Project = {
    name: scene.name ?? fallback.name,
    width: normalizeCanvasSide(scene.canvas.width, fallback.width),
    height: normalizeCanvasSide(scene.canvas.height, fallback.height),
    background: scene.canvas.background ?? theme.colors.background,
    duration: length,
    items: [],
  };
  if (scene.canvas.theme) project.theme = scene.canvas.theme;
  if (scene.canvas.font) project.font = scene.canvas.font;
  const pattern = resolvePattern(scene.canvas.pattern, theme);
  if (pattern) project.pattern = pattern;
  const { items: ids, sounds: soundIds, steps: stepIds } = sceneIds(scene);
  const index = new Map(ids.map((id, i) => [id, i]));
  const findRef = (ref: string, path: Path): number | undefined => {
    const i = index.get(ref);
    if (i === undefined) fail(path, `no item with id "${ref}"${didYouMean(ref, ids)}`);
    return i;
  };
  const items = scene.items.map((s, i) => buildItem(s, ids[i], scene, length, theme, sceneFont, measure, imageSize));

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
    const findFollowed = (ref: string, path: Path) => {
      if (!stepIds.includes(ref)) findRef(ref, path);
    };
    if (s.start?.item !== undefined) findFollowed(s.start.item, ['items', i, 'start']);
    for (const w of s.glow ?? []) if ('item' in w) findFollowed(w.item, ['items', i, 'glow']);
    (s.moves ?? []).forEach((m, k) => {
      if (!m.along) return;
      const path = ['items', i, 'moves', k, 'along'];
      const j = findRef(m.along.line, path);
      if (j === undefined) return;
      const line = scene.items[j];
      if (!isLineKind(line)) fail(path, `"${m.along.line}" is a ${line.kind}; along takes a line or arrow`);
      else if (line.link && [line.link.from, line.link.to].some((end) => 'item' in end && end.item === ids[i])) {
        fail(path, `"${ids[i]}" can't travel along "${m.along.line}": that ${line.kind} is attached to it`);
      }
    });
  });

  // Steps, as the project will hold them: they time the items they add.
  const steps = scene.steps.map((s, k): Step => {
    const move: Record<string, StepChange> = {};
    for (const [id, c] of Object.entries(s.move)) move[id] = sceneChange(c);
    return {
      id: stepIds[k],
      say: s.say ?? '',
      hold: s.hold ?? DEFAULT_STEP_HOLD,
      ...(s.time !== undefined && { time: s.time }),
      transition: s.transition ?? DEFAULT_STEP_TRANSITION,
      easing: s.ease ?? DEFAULT_MOVE_EASING,
      add: s.add,
      remove: s.remove,
      move,
    };
  });
  const spans = stepSpans(steps, length);
  const members = stepMembership(steps);

  // Timing, following after/with to the items they refer to (an item steps add is timed by them).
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
        const own = timingOf(j);
        timing.delete(i);
        const m = members.get(ids[j]);
        const other = m ? stepTiming({ ...items[j], ...own }, m, spans, length) : own;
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

  // Sounds: an id can't repeat an item's.
  const itemIds = new Set(ids);
  scene.sounds.forEach((c, i) => {
    if (c.id !== undefined && itemIds.has(c.id)) fail(['sounds', i, 'id'], `id "${c.id}" is already used by an item`);
  });
  const sounds = scene.sounds.map((c, i): SoundClip => {
    const clip = newClip(soundIds[i], c.kind, c.source, c.at ?? 0);
    for (const key of ['trim', 'length', 'volume', 'fadeIn', 'fadeOut', 'loop', 'duck'] as const) {
      if (c[key] !== undefined) (clip as unknown as Record<string, unknown>)[key] = c[key];
    }
    return normalizeClip(clip, length);
  });
  if (sounds.length) project.sounds = sounds;

  if (scene.canvas.captions) project.captions = { ...defaultCaptions(project), ...scene.canvas.captions };

  // Steps: the items they name exist, lines are lines, and ids are their own.
  const soundIdSet = new Set(soundIds);
  scene.steps.forEach((s, k) => {
    if (s.id !== undefined && itemIds.has(s.id)) fail(['steps', k, 'id'], `id "${s.id}" is already used by an item`);
    else if (s.id !== undefined && soundIdSet.has(s.id)) fail(['steps', k, 'id'], `id "${s.id}" is already used by a sound`);
    for (const id of s.add) findRef(id, ['steps', k, 'add']);
    for (const id of s.remove) findRef(id, ['steps', k, 'remove']);
    for (const [id, c] of Object.entries(s.move)) {
      const path = ['steps', k, 'move', id];
      findRef(id, path);
      if (!c.along) continue;
      const j = findRef(c.along.line, [...path, 'along']);
      if (j !== undefined && !isLineKind(scene.items[j])) fail([...path, 'along'], `"${c.along.line}" is a ${scene.items[j].kind}; along takes a line or arrow`);
    }
  });
  if (steps.length) {
    project.steps = steps;
    // A step change can't overlap a move the item makes itself.
    project.steps.forEach((step, k) => {
      for (const id of Object.keys(step.move)) {
        const own = items[index.get(id) ?? -1]?.moves ?? [];
        const from = spans[k].start;
        const to = from + step.transition;
        const hit = own.find((m) => from < m.end && m.start < to);
        if (hit) {
          fail(['steps', k, 'move', id], `this change (${round2(from)}s - ${round2(to)}s) overlaps a move of "${id}" (${round2(hit.start)}s - ${round2(hit.end)}s)`);
        }
      }
    });
  }

  project.items = items;
  return { project, problems };
}
