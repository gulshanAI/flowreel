import { Document, isMap, isScalar, isSeq } from 'yaml';
import type { Anim, GlowWindow, Item, ItemSound, ItemType, Link, LinkEnd, Move, Point, Project, SoundClip, Step, StepChange } from '../model/types';
import { DEFAULT_MOVE_EASING, DEFAULT_STEP_HOLD, DEFAULT_STEP_TRANSITION, defaultCaptions } from '../model/defaults';
import { COLOR_TOKENS, DARK_THEME, projectFont, themeOf, type Theme, type ThemeSpec } from '../model/theme';
import type { FontName } from '../model/fonts';
import { stepMembership } from '../engine/steps';
import { createItem, defaultLabel, LINK_LABEL_SIZE, METER_LABEL_SIZE } from '../model/createItem';
import { defaultHeads, defaultRoute, FLOW_SPEED } from '../model/links';
import { levelText } from '../model/meter';
import { defaultEvery, LOOP_DEFAULTS } from '../engine/loop';
import { DEFAULT_ZOOM } from '../model/image';
import { round2 } from '../model/math';
import { clipDefaults, KIND_KEY, sourceName } from '../model/sound';
import { CANVAS_PRESETS, DEFAULT_EASING, ITEM_SOUND_KEYS, SOUND_KEY_MOMENT, TYPE_KIND, WEIGHT_NAMES } from './format';
import { pillOutline, sameAnim, textFont } from './compare';
import { patternValue } from './patternFields';

/** No line folding; `[540, 960]` rather than `[ 540, 960 ]`. */
export const STRINGIFY_OPTIONS = { lineWidth: 0, flowCollectionPadding: false };

export function animText(anim: Anim): string {
  if (anim.type === 'none') return 'none';
  return `${anim.type} ${round2(anim.duration)}s${anim.easing === DEFAULT_EASING ? '' : ` ${anim.easing}`}`;
}

export const timeText = (item: Pick<Item, 'start' | 'end'>): string => `${round2(item.start)} - ${round2(item.end)}`;

export const centerOf = (item: Pick<Item, 'x' | 'y' | 'width' | 'height'>): [number, number] => [
  round2(item.x + item.width / 2),
  round2(item.y + item.height / 2),
];

export function sizeValue(item: Pick<Item, 'width' | 'height'>): number | [number, number] {
  const width = round2(item.width);
  const height = round2(item.height);
  return width === height ? width : [width, height];
}

export const colorValue = (color: string): string => (color === 'transparent' ? 'none' : color);
/** `true` for the theme's pill colour, else the colour. */
export const pillValue = (color: string, theme: Theme = DARK_THEME): string | true => (color === theme.colors.pill ? true : color);

/** A theme as scene code: its base name, or a mapping of the base and its colour overrides (in token order). */
export function themeValue(spec: ThemeSpec): string | Record<string, string> {
  const tokens = COLOR_TOKENS.filter((token) => spec.colors?.[token] !== undefined);
  if (!tokens.length) return spec.base;
  return { base: spec.base, ...Object.fromEntries(tokens.map((token) => [token, spec.colors![token]!])) };
}

const roundPoint = (p: Point): Point => [round2(p[0]), round2(p[1])];
const endText = (end: LinkEnd): string =>
  'point' in end ? `[${round2(end.point[0])}, ${round2(end.point[1])}]` : end.side ? `${end.item}.${end.side}` : end.item;

/** A line's kind value: `a -> b` (ids, ids with sides, or [x, y] points), or [[x1, y1], [x2, y2]] when both ends are free. */
export function linkValue(link: Link): string | [Point, Point] {
  if ('point' in link.from && 'point' in link.to) return [roundPoint(link.from.point), roundPoint(link.to.point)];
  return `${endText(link.from)} -> ${endText(link.to)}`;
}

export function canvasSizeValue(project: Pick<Project, 'width' | 'height'>): string {
  const preset = Object.entries(CANVAS_PRESETS).find(([, [w, h]]) => w === project.width && h === project.height);
  return preset ? preset[0] : `${project.width}x${project.height}`;
}

const kindDefaults = new WeakMap<Theme, Map<string, Item>>();

/** A fresh item of this type in a theme and font: what scene code produces when a key is left out. */
export function defaultsFor(type: ItemType, theme: Theme = DARK_THEME, font: FontName = theme.font): Item {
  let byKind = kindDefaults.get(theme);
  if (!byKind) {
    byKind = new Map();
    kindDefaults.set(theme, byKind);
  }
  const key = `${type} ${font}`;
  let item = byKind.get(key);
  if (!item) {
    item = createItem(type, { theme, font, center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [], iconName: 'database', measure: () => 0 });
    byKind.set(key, item);
  }
  return item;
}

function styleValues(item: Item, d: Item, theme: Theme): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  const { style } = item;
  if (item.type === 'rect' || item.type === 'circle' || item.type === 'meter') {
    if (style.fill !== d.style.fill) value.fill = colorValue(style.fill);
    if (style.stroke !== d.style.stroke) value.border = colorValue(style.stroke);
    if (style.strokeWidth !== d.style.strokeWidth) value.borderWidth = round2(style.strokeWidth);
    if (item.type === 'rect' && style.cornerRadius !== d.style.cornerRadius) value.radius = round2(style.cornerRadius);
    if (item.type !== 'meter' && style.shadow) value.shadow = style.shadow;
    if (item.meter && item.meter.color !== theme.colors.accent) value.color = colorValue(item.meter.color);
  } else if (item.type === 'image') {
    if (style.fill !== d.style.fill) value.fill = colorValue(style.fill);
    if (style.stroke !== d.style.stroke) value.border = colorValue(style.stroke);
    if (style.strokeWidth !== d.style.strokeWidth) value.borderWidth = round2(style.strokeWidth);
    if (style.cornerRadius !== d.style.cornerRadius) value.radius = round2(style.cornerRadius);
    if (style.shadow) value.shadow = style.shadow;
  } else if (item.type !== 'text') {
    if (style.stroke !== d.style.stroke) value.color = colorValue(style.stroke);
    if (style.strokeWidth !== d.style.strokeWidth) value.thickness = round2(style.strokeWidth);
  }
  return value;
}

/** An image's fit, shape, zoom and pan, only where they aren't the defaults. */
export function imageValues(item: Item): Record<string, unknown> {
  const image = item.image;
  if (!image) return {};
  const value: Record<string, unknown> = {};
  if (image.fit !== 'cover') value.fit = image.fit;
  if (image.shape !== 'rect') value.shape = image.shape;
  if (image.zoom) {
    value.zoom = Math.abs(image.zoom.amount - DEFAULT_ZOOM) < 1e-9 ? image.zoom.direction : `${image.zoom.direction} ${round2(image.zoom.amount * 100)}%`;
  }
  if (image.pan) value.pan = image.pan;
  return value;
}

/** Text and box or circle labels: the look that differs from the theme's, and the font when it isn't the scene's. */
function textValues(item: Item, theme: Theme, font: FontName): Record<string, unknown> {
  const text = item.text;
  if (!text || item.link || item.meter || (item.type !== 'text' && !text.content)) return {};
  const base = item.type === 'text' ? defaultsFor('text', theme, font).text! : defaultLabel(theme, font);
  const value: Record<string, unknown> = {};
  if (text.color !== base.color) value.color = colorValue(text.color);
  if (textFont(text) !== font) value.font = textFont(text);
  if (text.fontSize !== base.fontSize) value.fontSize = round2(text.fontSize);
  if (text.fontWeight !== base.fontWeight) value.fontWeight = WEIGHT_NAMES[text.fontWeight];
  if (text.align !== base.align) value.align = text.align;
  if (item.type === 'text' && text.pill.enabled) {
    value.pill = pillValue(text.pill.color, theme);
    if (pillOutline(text) !== theme.pillBorder) value.pillBorder = colorValue(pillOutline(text));
    if (text.pill.padding !== base.pill.padding) value.pillPadding = round2(text.pill.padding);
  }
  return value;
}

/** A meter's label size, level and switches, only where they differ from the defaults (the level is always written). */
function meterValues(item: Item): Record<string, unknown> {
  const meter = item.meter;
  if (!meter) return {};
  const value: Record<string, unknown> = {};
  if (item.text?.content && item.text.fontSize !== METER_LABEL_SIZE) value.fontSize = round2(item.text.fontSize);
  value.level = levelText(meter.level);
  if (meter.warn) value.warn = true;
  if (!meter.percent) value.percent = false;
  return value;
}

const secondsText = (value: number) => `${round2(value)}s`;

/** A loop's keys, only where they differ from its type's defaults (the type is always written). */
export function loopValues(item: Item, theme: Theme = DARK_THEME): Record<string, unknown> {
  const loop = item.loop;
  if (!loop) return {};
  const value: Record<string, unknown> = {
    loop: loop.duration === LOOP_DEFAULTS[loop.type].duration ? loop.type : `${loop.type} ${secondsText(loop.duration)}`,
  };
  if (loop.on === 'rhythm' && Math.abs(loop.every - defaultEvery(loop.type, loop.duration)) > 0.005) value.every = secondsText(loop.every);
  if (loop.repeat !== null) value.repeat = loop.repeat;
  if (loop.start.item !== undefined) value.start = loop.start.delay ? `${loop.start.item} ${secondsText(loop.start.delay)}` : loop.start.item;
  else if (loop.start.delay) value.start = secondsText(loop.start.delay);
  if (loop.on === 'arrivals') value.on = 'arrivals';
  if (loop.strength !== 1) value.strength = round2(loop.strength);
  if (loop.color !== theme.colors.accent) value.loopColor = colorValue(loop.color);
  return value;
}

const windowText = (w: GlowWindow): string =>
  'item' in w ? w.item : w.to === null ? secondsText(w.from) : `${secondsText(w.from)} - ${secondsText(w.to)}`;

/** A glow's keys: its windows (true for the whole time on screen), and its look only where it isn't the default. */
export function glowValues(item: Item, theme: Theme = DARK_THEME): Record<string, unknown> {
  const glow = item.glow;
  if (!glow) return {};
  const [first] = glow.windows;
  const whole = glow.windows.length === 1 && !('item' in first) && first.from === 0 && first.to === null;
  const value: Record<string, unknown> = {
    glow: whole ? true : glow.windows.length === 1 ? windowText(first) : glow.windows.map(windowText),
  };
  if (glow.color !== theme.colors.accent) value.glowColor = colorValue(glow.color);
  if (glow.strength !== 1) value.glowStrength = round2(glow.strength);
  if (glow.breathe) value.breathe = true;
  if (glow.focus) value.focus = true;
  return value;
}

const percentText = (volume: number) => `${Math.round(volume * 100)}%`;

/** `whoosh`, or `whoosh 60%` when it isn't at full volume. */
export const itemSoundText = (sound: ItemSound): string =>
  sound.volume === 1 ? sourceName(sound.source) : `${sourceName(sound.source)} ${percentText(sound.volume)}`;

/** An item's sound keys. */
export function itemSoundValues(item: Item): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  for (const key of ITEM_SOUND_KEYS) {
    const sound = item.sounds?.[SOUND_KEY_MOMENT[key]];
    if (sound) value[key] = itemSoundText(sound);
  }
  return value;
}

/** A sound on the timeline as scene code: its id and source, and only the values that aren't its kind's defaults. */
export function clipValue(clip: SoundClip): Record<string, unknown> {
  const d = clipDefaults(clip.kind);
  const value: Record<string, unknown> = { id: clip.id, [KIND_KEY[clip.kind]]: sourceName(clip.source) };
  if (clip.at) value.at = round2(clip.at);
  if (clip.trim) value.trim = round2(clip.trim);
  if (clip.length !== null) value.length = round2(clip.length);
  if (clip.volume !== d.volume) value.volume = percentText(clip.volume);
  if (clip.fadeIn === clip.fadeOut && (clip.fadeIn !== d.fadeIn || clip.fadeOut !== d.fadeOut)) value.fade = round2(clip.fadeIn);
  else {
    if (clip.fadeIn !== d.fadeIn) value.fadeIn = round2(clip.fadeIn);
    if (clip.fadeOut !== d.fadeOut) value.fadeOut = round2(clip.fadeOut);
  }
  if (clip.kind === 'music' && clip.loop !== d.loop) value.loop = clip.loop;
  if (clip.kind === 'music' && clip.duck !== d.duck) value.duck = clip.duck;
  return value;
}

/** Look keys of a line or arrow, only where they differ from the defaults. */
function linkValues(item: Item, link: Link, theme: Theme): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  if (link.route !== defaultRoute(link.from, link.to)) value.route = link.route;
  if (link.dash) value.dash = true;
  if (link.heads !== defaultHeads(item.type)) value.heads = link.heads;
  if (link.flow) {
    value.flow = link.flow.dots;
    if (link.flow.speed !== FLOW_SPEED) value.flowSpeed = round2(link.flow.speed);
    if (link.flow.color !== theme.colors.accent) value.flowColor = colorValue(link.flow.color);
  }
  if (item.text?.content) {
    value.label = item.text.content;
    if (item.text.fontSize !== LINK_LABEL_SIZE) value.fontSize = round2(item.text.fontSize);
  }
  return value;
}

/** A move as scene code: its time, where it goes, and only the targets it sets (ease only when it isn't easeInOut). */
export function moveValue(move: Move): Record<string, unknown> {
  const value: Record<string, unknown> = { time: `${round2(move.start)} - ${round2(move.end)}` };
  if (move.to) value.to = [round2(move.to[0]), round2(move.to[1])];
  if (move.along) {
    value.along = move.along.reverse ? `${move.along.line} back` : move.along.line;
    if (move.along.turn) value.turn = true;
  }
  if (move.scale !== undefined) value.scale = round2(move.scale);
  if (move.rotation !== undefined) value.rotate = round2(move.rotation);
  if (move.opacity !== undefined) value.opacity = round2(move.opacity);
  if (move.fill !== undefined) value.fill = colorValue(move.fill);
  if (move.border !== undefined) value.border = colorValue(move.border);
  if (move.color !== undefined) value.color = colorValue(move.color);
  if (move.easing !== DEFAULT_MOVE_EASING) value.ease = move.easing;
  return value;
}

/** An item's moves key, when it has any. */
export const moveValues = (item: Item): { moves?: Record<string, unknown>[] } => (item.moves?.length ? { moves: item.moves.map(moveValue) } : {});

/** A step change as scene code: just its place when that's all it changes, else its move keys. */
export function changeValue(change: StepChange): unknown {
  const keys = Object.keys(change);
  if (keys.length === 1 && change.to) return [round2(change.to[0]), round2(change.to[1])];
  const { time: _time, ...rest } = moveValue({ ...change, start: 0, end: 1, easing: DEFAULT_MOVE_EASING });
  return rest;
}

/** A step as scene code: its id, then only the keys that differ from the defaults. */
export function stepValue(step: Step): Record<string, unknown> {
  const value: Record<string, unknown> = { id: step.id };
  if (step.say) value.say = step.say;
  if (step.hold !== DEFAULT_STEP_HOLD) value.hold = round2(step.hold);
  if (step.time !== undefined) value.time = round2(step.time);
  if (step.transition !== DEFAULT_STEP_TRANSITION) value.transition = round2(step.transition);
  if (step.easing !== DEFAULT_MOVE_EASING) value.ease = step.easing;
  if (step.add.length) value.add = step.add;
  if (step.remove.length) value.remove = step.remove;
  const ids = Object.keys(step.move);
  if (ids.length) value.move = Object.fromEntries(ids.map((id) => [id, changeValue(step.move[id])]));
  return value;
}

/** Caption style keys that differ from the defaults; undefined when none do. */
export function captionsValue(project: Project): Record<string, unknown> | undefined {
  if (!project.captions) return undefined;
  const d = defaultCaptions(project);
  const c = project.captions;
  const value: Record<string, unknown> = {};
  if (c.at[0] !== d.at[0] || c.at[1] !== d.at[1]) value.at = [round2(c.at[0]), round2(c.at[1])];
  if (c.fontSize !== d.fontSize) value.fontSize = round2(c.fontSize);
  if (c.color !== d.color) value.color = colorValue(c.color);
  if (c.pill !== d.pill) value.pill = c.pill;
  return Object.keys(value).length ? value : undefined;
}

/**
 * One item as scene code: explicit id, kind, geometry and timing (unless steps time it), and only the style that isn't
 * the default in the scene's theme and font.
 */
export function sceneItemValue(item: Item, controlled = false, theme: Theme = DARK_THEME, font: FontName = theme.font): Record<string, unknown> {
  const kind = TYPE_KIND[item.type];
  const d = defaultsFor(item.type, theme, font);
  const value: Record<string, unknown> = { id: item.id };
  if (item.name !== item.id) value.name = item.name;
  if (item.link) {
    value[kind] = linkValue(item.link);
    Object.assign(value, linkValues(item, item.link, theme));
  } else {
    value[kind] = item.type === 'icon' ? (item.icon?.name ?? 'database') : item.type === 'image' ? (item.image?.file ?? 'image.png') : (item.text?.content ?? '');
    value.at = centerOf(item);
    if (item.type === 'image' || (item.type !== 'text' && (item.width !== d.width || item.height !== d.height))) value.size = sizeValue(item);
    if (item.rotation) value.rotate = round2(item.rotation);
  }
  if (item.opacity !== 1) value.opacity = round2(item.opacity);
  Object.assign(
    value,
    styleValues(item, d, theme),
    imageValues(item),
    textValues(item, theme, font),
    meterValues(item),
    loopValues(item, theme),
    glowValues(item, theme),
    itemSoundValues(item),
  );
  if (!controlled) value.time = timeText(item);
  if (!sameAnim(item.animIn, d.animIn)) value.in = animText(item.animIn);
  if (!sameAnim(item.animOut, d.animOut)) value.out = animText(item.animOut);
  Object.assign(value, moveValues(item));
  return value;
}

/** Short lists of numbers (and lists of those) read best inline: `at: [540, 960]`. */
export function flowLeafArrays(node: unknown): void {
  if (isMap(node)) node.items.forEach((pair) => flowLeafArrays(pair.value));
  else if (isSeq(node)) {
    node.items.forEach(flowLeafArrays);
    node.flow = node.items.every((child) => isScalar(child) || (isSeq(child) && child.flow === true));
  }
}

/** Fresh, tidy scene code for a project. */
export function serializeProject(project: Project): string {
  const controlled = stepMembership(project.steps ?? []);
  const captions = captionsValue(project);
  const theme = themeOf(project);
  const font = projectFont(project);
  // Without a theme the background is always written (as it always was); with one, only when it isn't the theme's.
  const background = !project.theme || project.background !== theme.colors.background;
  const doc = new Document({
    version: 1,
    name: project.name,
    canvas: {
      size: canvasSizeValue(project),
      ...(project.theme && { theme: themeValue(project.theme) }),
      ...(project.font && { font: project.font }),
      ...(background && { background: project.background }),
      ...(project.pattern && { pattern: patternValue(project.pattern, theme) }),
      ...(captions && { captions }),
      length: round2(project.duration),
    },
    ...(project.sounds?.length ? { sounds: project.sounds.map(clipValue) } : {}),
    items: project.items.map((item) => sceneItemValue(item, controlled.has(item.id), theme, font)),
    ...(project.steps?.length ? { steps: project.steps.map(stepValue) } : {}),
  });
  flowLeafArrays(doc.contents);
  return doc.toString(STRINGIFY_OPTIONS);
}
