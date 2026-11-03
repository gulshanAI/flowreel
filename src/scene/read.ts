import type { Easing, FontWeight, ImageZoom, LinkEnd } from '../model/types';
import { COLOR_TOKENS, THEME_NAMES, buildTheme, type ColorToken, type Theme, type ThemeSpec } from '../model/theme';
import { FONT_NAMES } from '../model/fonts';
import { DEFAULT_ZOOM, IMAGE_FITS, IMAGE_SHAPES, PAN_DIRECTIONS, ZOOM_RANGE, isImageFileName } from '../model/image';
import { CANVAS_MAX, CANVAS_MIN, DEFAULT_MOVE_LENGTH, DURATION_MAX, DURATION_MIN, DEFAULT_STEP_HOLD, MAX_MOVES, MAX_STEPS, MIN_MOVE_LENGTH, MIN_STEP_HOLD, MOVE_SCALE } from '../model/defaults';
import { moveColorKeys } from '../engine/move';
import { ID_PATTERN } from '../model/ids';
import type { Point } from '../model/lineGeometry';
import { iconName, suggestIcons } from '../icons/lucide';
import {
  ALL_ITEM_KEYS,
  CAPTION_KEYS,
  STEP_KEYS,
  ANIM_TYPES,
  CANVAS_PRESETS,
  DEFAULT_GAP,
  EASING_NAMES,
  FONT_WEIGHTS,
  GLOW_KEYS,
  HEAD_NAMES,
  CLIP_KEYS,
  CLIP_KIND_KEYS,
  ITEM_SOUND_KEYS,
  KEY_KIND,
  KEYS_FOR,
  KIND_TYPE,
  KINDS,
  MOVE_CHANGE_KEYS,
  MOVE_KEYS,
  LOOP_KEYS,
  MUSIC_ONLY_KEYS,
  PATTERN_KEYS,
  SOUND_KEY_MOMENT,
  TRIGGERS,
  PLACEMENTS,
  ROUTE_NAMES,
  SIDE_NAMES,
  type Kind,
  type Path,
  type Problem,
  type SceneAnim,
  type SceneClip,
  type SceneDoc,
  type SceneItem,
  type SceneChange,
  type SceneMove,
  type SceneStep,
  type ScenePattern,
} from './format';
import type { CaptionStyle, GlowWindow, Loop, LoopType, SoundSource } from '../model/types';
import { FADE_MAX, FILE_NAME, isFileName, MIN_CLIP_LENGTH, VOLUME_MAX } from '../model/sound';
import { BUILTIN_NAMES, builtinSound } from '../audio/builtins';
import { didYouMean } from './suggest';
import { parseLevel } from '../model/meter';
import { round2 } from '../model/math';
import { LOOP_DEFAULTS, LOOP_TYPES } from '../engine/loop';
import { MAX_GLOW_WINDOWS } from '../engine/glow';
import {
  PATTERN_DIRECTIONS,
  PATTERN_FADES,
  PATTERN_LIMITS,
  PATTERN_MOTIONS,
  PATTERN_TYPES,
  usesAngle,
  usesDirection,
  usesEvery,
  usesMajor,
  usesSpeed,
  usesStrength,
} from '../model/pattern';

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value);
const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const show = (value: unknown) => (value === undefined ? 'nothing' : JSON.stringify(value));

const TOP_KEYS = ['version', 'name', 'canvas', 'defaults', 'sounds', 'items', 'steps'];
const PERCENT = /^\s*(\d*\.?\d+)\s*%\s*$/;
const CANVAS_KEYS = ['size', 'theme', 'font', 'background', 'pattern', 'length', 'captions'];
const SHADOWS = ['soft', 'hard', 'true', 'false', 'none'];
const ID = '[A-Za-z_][A-Za-z0-9_-]*';
const TIME_RANGE = /^\s*(\d*\.?\d+)\s*(?:-|–|to)\s*(\d*\.?\d+)?\s*$/;
const DURATION = /^(\d*\.?\d+)(s|ms)?$/;
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const CANVAS_SIZE = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/;
const ALIGNS = ['left', 'center', 'right'] as const;
const LINE_SHAPE = 'expected "a -> b" (ids, like users or users.right, or [x, y] points) or [[x1, y1], [x2, y2]]';
const POINT_TEXT = /^\[\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*\]$/;
const END_TEXT = new RegExp(`^(${ID})(?:\\.(\\w+))?$`);
const SECONDS = /^\s*(\d*\.?\d+)\s*(s|ms)?\s*$/;
/** A glow window as times: `3s - 5s`, `3 to 5`, `500ms - 2s`, or `3s` (from then on). */
const GLOW_TIME = /^\s*(\d*\.?\d+)\s*(s|ms)?\s*(?:(?:-|–|to)\s*(?:(\d*\.?\d+)\s*(s|ms)?)?)?\s*$/;
const START_ITEM = new RegExp(`^\\s*(${ID})(?:\\s+(\\d*\\.?\\d+)\\s*(s|ms)?)?\\s*$`);
const toSeconds = (amount: string, unit?: string) => Number(amount) / (unit === 'ms' ? 1000 : 1);

/** Collects problems (with their paths) while checking plain values read from YAML or JSON. */
class Reader {
  readonly problems: Problem[] = [];
  /** The theme colour names resolve against; the dark preset until the canvas says otherwise. */
  theme: Theme = buildTheme();

  fail(path: Path, message: string): undefined {
    this.problems.push({ path, message });
    return undefined;
  }

  keys(obj: Obj, allowed: readonly string[], path: Path, context: string, known: readonly string[] = allowed): void {
    for (const key of Object.keys(obj)) {
      if (allowed.includes(key)) continue;
      if (known.includes(key)) this.fail([...path, key], `"${key}" doesn't apply to ${context}`);
      else this.fail([...path, key], `unknown key "${key}"${didYouMean(key, allowed)}`);
    }
  }

  number(value: unknown, path: Path, min = -Infinity, max = Infinity): number | undefined {
    if (!isNum(value)) return this.fail(path, `expected a number, got ${show(value)}`);
    if (value < min || value > max) return this.fail(path, `must be between ${min} and ${max}`);
    return value;
  }

  positive(value: unknown, path: Path): number | undefined {
    if (isNum(value) && value <= 0) return this.fail(path, 'must be greater than 0');
    return this.number(value, path);
  }

  text(value: unknown, path: Path): string | undefined {
    if (typeof value === 'string') return value;
    if (isNum(value)) return String(value);
    return this.fail(path, `expected text, got ${show(value)}`);
  }

  ref(value: unknown, path: Path): string | undefined {
    if (typeof value === 'string' && ID_PATTERN.test(value)) return value;
    return this.fail(path, `expected an item id (letters, digits, _ or -), got ${show(value)}`);
  }

  /** A colour: hex, none, or (unless `names` is false) a theme colour name. */
  color(value: unknown, path: Path, names = true): string | undefined {
    if (typeof value === 'string') {
      const color = value.trim().toLowerCase();
      if (names && (COLOR_TOKENS as readonly string[]).includes(color)) return this.theme.colors[color as ColorToken];
      if (!names && (COLOR_TOKENS as readonly string[]).includes(color)) {
        return this.fail(path, `a theme colour must be a hex color like "#f5a524", not the name "${color}"`);
      }
      if (color === 'none' || color === 'transparent') return 'transparent';
      if (HEX.test(color)) {
        return color.length === 4 ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}` : color;
      }
    }
    if (value === null) {
      return this.fail(path, 'missing color: quote hex colors in YAML, like "#f5a524" (an unquoted # starts a comment)');
    }
    return this.fail(
      path,
      names
        ? `${show(value)} is not a color; use a hex color like "#f5a524", none, or a theme colour name: ${COLOR_TOKENS.join(', ')}`
        : `${show(value)} is not a color; use a hex color like "#f5a524"`,
    );
  }

  point(value: unknown, path: Path): Point | undefined {
    if (Array.isArray(value) && value.length === 2 && value.every(isNum)) return [value[0], value[1]];
    return this.fail(path, `expected [x, y], got ${show(value)}`);
  }

  size(value: unknown, path: Path): [number, number] | undefined {
    if (isNum(value) && value > 0) return [value, value];
    if (Array.isArray(value) && value.length === 2 && value.every((v) => isNum(v) && v > 0)) return [value[0], value[1]];
    return this.fail(path, `expected a size like [360, 200] or 160, got ${show(value)}`);
  }

  oneOf<T extends string>(value: unknown, options: readonly T[], path: Path, what: string): T | undefined {
    if (typeof value === 'string' && (options as readonly string[]).includes(value)) return value as T;
    const hint = typeof value === 'string' ? didYouMean(value, options) : '';
    return this.fail(path, `unknown ${what} ${show(value)}${hint}; use one of: ${options.join(', ')}`);
  }

  anim(value: unknown, path: Path, phase: 'in' | 'out', kind?: Kind): SceneAnim | undefined {
    const anim =
      typeof value === 'string'
        ? this.animText(value, path)
        : isObj(value)
          ? this.animObject(value, path)
          : this.fail(path, `expected an animation like "fade 0.5s", got ${show(value)}`);
    if (!anim) return undefined;
    if ((anim.type === 'typewriter' || anim.type === 'draw') && phase === 'out') {
      return this.fail(path, `${anim.type} only works as an "in" animation`);
    }
    if (kind && anim.type === 'typewriter' && kind !== 'text') return this.fail(path, 'typewriter only works on text');
    if (kind && anim.type === 'draw' && kind !== 'line' && kind !== 'arrow') {
      return this.fail(path, 'draw only works on lines and arrows');
    }
    return anim;
  }

  private animText(text: string, path: Path): SceneAnim | undefined {
    const [typeWord = '', ...rest] = text.trim().split(/\s+/);
    const type = this.oneOf(typeWord, ANIM_TYPES, path, 'animation');
    if (!type) return undefined;
    const anim: SceneAnim = { type };
    for (const token of rest) {
      const duration = DURATION.exec(token);
      if (duration) anim.duration = Number(duration[1]) / (duration[2] === 'ms' ? 1000 : 1);
      else if ((EASING_NAMES as readonly string[]).includes(token)) anim.easing = token as Easing;
      else return this.fail(path, `"${token}" is not a duration (like 0.5s) or an easing${didYouMean(token, EASING_NAMES)}`);
    }
    return anim;
  }

  private animObject(value: Obj, path: Path): SceneAnim | undefined {
    this.keys(value, ['type', 'duration', 'easing'], path, 'an animation');
    const type = this.oneOf(value.type, ANIM_TYPES, [...path, 'type'], 'animation');
    if (!type) return undefined;
    const anim: SceneAnim = { type };
    if (value.duration !== undefined) anim.duration = this.number(value.duration, [...path, 'duration'], 0, 60);
    if (value.easing !== undefined) anim.easing = this.oneOf(value.easing, EASING_NAMES, [...path, 'easing'], 'easing');
    return anim;
  }

  time(value: unknown, path: Path): { start: number; end?: number } | undefined {
    let start: number;
    let end: number | undefined;
    if (isNum(value)) start = value;
    else if (Array.isArray(value) && (value.length === 1 || value.length === 2) && value.every(isNum)) {
      [start, end] = value;
    } else {
      const match = typeof value === 'string' ? TIME_RANGE.exec(value) : null;
      if (!match) return this.fail(path, `expected a time like "0.5 - 3", got ${show(value)}`);
      start = Number(match[1]);
      end = match[2] === undefined ? undefined : Number(match[2]);
    }
    if (start < 0) return this.fail(path, "the start time can't be negative");
    if (end !== undefined && end <= start) return this.fail(path, 'the end time must be after the start time');
    return end === undefined ? { start } : { start, end };
  }

  /** `a -> b` with ids, ids with a side (`users.right`) or points (`[600, 900]`) at either end. */
  connection(text: string, path: Path): { from: LinkEnd; to: LinkEnd } | undefined {
    const parts = text.split('->');
    if (parts.length !== 2) return this.fail(path, `${LINE_SHAPE}, got ${show(text)}`);
    const from = this.end(parts[0], path);
    const to = this.end(parts[1], path);
    if (!from || !to) return undefined;
    if ('item' in from && 'item' in to && from.item === to.item) return this.fail(path, "a line can't connect an item to itself");
    return { from, to };
  }

  private end(text: string, path: Path): LinkEnd | undefined {
    const trimmed = text.trim();
    const point = POINT_TEXT.exec(trimmed);
    if (point) return { point: [Number(point[1]), Number(point[2])] };
    const match = END_TEXT.exec(trimmed);
    if (!match) return this.fail(path, `"${trimmed}" is not an item id (like users or users.right) or a point (like [600, 900])`);
    if (match[2] === undefined) return { item: match[1] };
    const side = this.oneOf(match[2], SIDE_NAMES, path, 'side');
    return side ? { item: match[1], side } : undefined;
  }

  /** A time in seconds: a number, or text like 1.2s, 500ms or 2. */
  seconds(value: unknown, path: Path): number | undefined {
    if (isNum(value) && value >= 0) return value;
    const match = typeof value === 'string' ? SECONDS.exec(value) : null;
    if (match) return toSeconds(match[1], match[2]);
    return this.fail(path, `expected a time like 1.2s, got ${show(value)}`);
  }

  /** `pulse` or `pulse 0.4s`. */
  loopValue(value: unknown, path: Path): { type: LoopType; duration?: number } | undefined {
    if (typeof value !== 'string') return this.fail(path, `expected a loop like "pulse" or "pulse 0.4s", got ${show(value)}`);
    const [word = '', time, ...rest] = value.trim().split(/\s+/);
    const type = this.oneOf(word, LOOP_TYPES, path, 'loop');
    if (!type) return undefined;
    if (rest.length) return this.fail(path, `expected a loop like "pulse" or "pulse 0.4s", got ${show(value)}`);
    if (time === undefined) return { type };
    const match = SECONDS.exec(time);
    const duration = match ? toSeconds(match[1], match[2]) : 0;
    if (!match || duration <= 0) return this.fail(path, `"${time}" is not a duration like 0.5s`);
    return { type, duration };
  }

  /** `2s` (after the item appears) or an item id, optionally with a delay: `alarm 0.5s`. */
  loopStart(value: unknown, path: Path): Loop['start'] | undefined {
    if (isNum(value) && value >= 0) return { delay: value };
    if (typeof value === 'string') {
      const time = SECONDS.exec(value);
      if (time) return { delay: toSeconds(time[1], time[2]) };
      const ref = START_ITEM.exec(value);
      if (ref) return { item: ref[1], delay: ref[2] === undefined ? 0 : toSeconds(ref[2], ref[3]) };
    }
    return this.fail(path, `start is a time like 2s or an item id (like alarm, or "alarm 0.5s"), got ${show(value)}`);
  }

  /** A time (on from then), a range like 3s - 5s, or an item id (while that item is on screen). */
  glowWindow(value: unknown, path: Path): GlowWindow | undefined {
    if (isNum(value) && value >= 0) return { from: value, to: null };
    if (typeof value === 'string') {
      const time = GLOW_TIME.exec(value);
      if (time) {
        const from = toSeconds(time[1], time[2]);
        const to = time[3] === undefined ? null : toSeconds(time[3], time[4]);
        if (to !== null && to <= from) return this.fail(path, 'the glow must end after it starts');
        return { from, to };
      }
      if (ID_PATTERN.test(value.trim())) return { item: value.trim() };
    }
    return this.fail(path, `expected a time (3s), a range (3s - 5s) or an item id, got ${show(value)}`);
  }

  bool(value: unknown, path: Path): boolean | undefined {
    return typeof value === 'boolean' ? value : this.fail(path, `expected true or false, got ${show(value)}`);
  }

  /** A picture in My images: a file name with an image extension. */
  imageFile(value: unknown, path: Path): string | undefined {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name || !isFileName(name)) return this.fail(path, `an image is a file name with its extension, like logo.png, got ${show(value)}`);
    if (!isImageFileName(name)) return this.fail(path, `"${name}": images are png, jpg, jpeg, webp, gif or svg files`);
    if (!FILE_NAME.test(name)) return this.fail(path, `"${name}": file names use lowercase letters, digits, - and _, with an extension, like team-photo.png`);
    return name;
  }

  /** `in` or `out`, with an optional amount: `in 30%`. */
  zoom(value: unknown, path: Path): ImageZoom | undefined {
    const match = typeof value === 'string' ? /^\s*(in|out)(?:\s+(\d+(?:\.\d+)?)\s*%)?\s*$/.exec(value) : null;
    if (!match) return this.fail(path, `zoom is in or out, optionally with an amount like "in 30%", got ${show(value)}`);
    const amount = match[2] === undefined ? DEFAULT_ZOOM : Number(match[2]) / 100;
    if (amount < ZOOM_RANGE[0] || amount > ZOOM_RANGE[1]) return this.fail(path, 'a zoom amount is from 1% to 100%');
    return { direction: match[1] as ImageZoom['direction'], amount };
  }

  /** A built-in sound name (`whoosh`) or a file in My sounds (`intro.webm`). */
  soundSource(value: unknown, path: Path): SoundSource | undefined {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name) return this.fail(path, `expected a sound name like whoosh, or a file name like intro.webm, got ${show(value)}`);
    if (isFileName(name)) {
      if (FILE_NAME.test(name)) return { file: name };
      return this.fail(path, `"${name}": file names use lowercase letters, digits, - and _, with an extension, like intro-take-2.webm`);
    }
    if (builtinSound(name)) return { builtin: name };
    return this.fail(path, `unknown sound "${name}"${didYouMean(name, BUILTIN_NAMES)}; use a name from the Sound names list in the Flowreel skill (SKILL.md)`);
  }

  /** `30%`, or a number from 0 to 2 (1 = 100%). */
  volume(value: unknown, path: Path): number | undefined {
    if (isNum(value)) {
      if (value >= 0 && value <= VOLUME_MAX) return value;
      return this.fail(
        path,
        value > VOLUME_MAX ? `volume is a percentage like 30%, or a number from 0 to 2; write ${value}% for ${value} percent` : 'volume must be between 0% and 200%',
      );
    }
    const match = typeof value === 'string' ? PERCENT.exec(value) : null;
    if (!match) return this.fail(path, `expected a volume like 30%, got ${show(value)}`);
    const share = Number(match[1]) / 100;
    return share > VOLUME_MAX ? this.fail(path, 'volume must be between 0% and 200%') : share;
  }

  /** A sound on an item's moment: `whoosh` or `whoosh 60%`. */
  itemSound(value: unknown, path: Path): { source: SoundSource; volume?: number } | undefined {
    const shape = `expected a sound like "whoosh" or "whoosh 60%", got ${show(value)}`;
    if (typeof value !== 'string') return this.fail(path, shape);
    const [name = '', level, ...rest] = value.trim().split(/\s+/);
    if (rest.length) return this.fail(path, shape);
    const source = this.soundSource(name, path);
    if (!source) return undefined;
    if (level === undefined) return { source };
    const volume = this.volume(level, path);
    return volume === undefined ? undefined : { source, volume };
  }

  shadow(value: unknown, path: Path): 'soft' | 'hard' | 'none' | undefined {
    if (value === true) return 'soft';
    if (value === false) return 'none';
    if (value === 'soft' || value === 'hard' || value === 'none') return value;
    return this.fail(path, `unknown shadow ${show(value)}${typeof value === 'string' ? didYouMean(value, SHADOWS) : ''}; use one of: ${SHADOWS.join(', ')}`);
  }

  fontWeight(value: unknown, path: Path): FontWeight | undefined {
    if (value === 400 || value === 500 || value === 600 || value === 700 || value === 800) return value;
    if (typeof value === 'string' && value.toLowerCase() in FONT_WEIGHTS) return FONT_WEIGHTS[value.toLowerCase()];
    return this.fail(path, `expected regular, medium, semibold, bold, extrabold or 400–800, got ${show(value)}`);
  }
}

/** Checks a scene read from YAML/JSON. Every problem carries the path of the value it is about. */
export function readScene(value: unknown): { scene: SceneDoc; problems: Problem[] } {
  const r = new Reader();
  const scene: SceneDoc = { canvas: { width: 1080, height: 1920 }, defaults: {}, sounds: [], items: [], steps: [] };
  if (!isObj(value)) {
    r.fail(
      [],
      value === null || value === undefined
        ? 'the scene is empty: start with "canvas:" and "items:"'
        : 'the scene must be a mapping with "canvas" and "items"',
    );
    return { scene, problems: r.problems };
  }
  r.keys(value, TOP_KEYS, [], 'a scene');
  if (value.version !== undefined && value.version !== 1) r.fail(['version'], 'only version 1 is supported');
  if (value.name !== undefined) scene.name = r.text(value.name, ['name']);
  if (value.canvas !== undefined) readCanvas(r, value.canvas, scene);
  if (value.defaults !== undefined) readDefaults(r, value.defaults, scene);
  if (value.sounds !== undefined && value.sounds !== null) readSounds(r, value.sounds, scene);
  if (value.items !== undefined && value.items !== null) {
    if (!Array.isArray(value.items)) r.fail(['items'], 'items must be a list (each item starts with "- ")');
    else {
      const firstUse = new Map<string, number>();
      value.items.forEach((raw, i) => {
        const item = readItem(r, raw, ['items', i]);
        if (!item) return;
        if (item.id !== undefined) {
          const first = firstUse.get(item.id);
          if (first !== undefined) r.fail(['items', i, 'id'], `id "${item.id}" is already used by item ${first + 1}`);
          else firstUse.set(item.id, i);
        }
        scene.items.push(item);
      });
    }
  }
  if (value.steps !== undefined && value.steps !== null) readSteps(r, value.steps, scene, value.items);
  return { scene, problems: r.problems };
}

function readCanvas(r: Reader, value: unknown, scene: SceneDoc): void {
  if (!isObj(value)) {
    r.fail(['canvas'], 'canvas must be a mapping, like "size: 9:16"');
    return;
  }
  r.keys(value, CANVAS_KEYS, ['canvas'], 'the canvas');
  if (value.size !== undefined) {
    const size = canvasSize(r, value.size, ['canvas', 'size']);
    if (size) [scene.canvas.width, scene.canvas.height] = size;
  }
  if (value.theme !== undefined) readTheme(r, value.theme, scene);
  if (value.font !== undefined) scene.canvas.font = r.oneOf(value.font, FONT_NAMES, ['canvas', 'font'], 'font');
  if (value.background !== undefined) scene.canvas.background = r.color(value.background, ['canvas', 'background']);
  if (value.pattern !== undefined) scene.canvas.pattern = readPattern(r, value.pattern, ['canvas', 'pattern']);
  if (value.length !== undefined) scene.canvas.length = r.number(value.length, ['canvas', 'length'], DURATION_MIN, DURATION_MAX);
  if (value.captions !== undefined) readCaptions(r, value.captions, scene);
}

/** `paper`, or a mapping with a base and token colours (hex only). Sets the theme colour names resolve against. */
function readTheme(r: Reader, value: unknown, scene: SceneDoc): void {
  const path: Path = ['canvas', 'theme'];
  let spec: ThemeSpec | undefined;
  if (typeof value === 'string') {
    const base = r.oneOf(value.trim().toLowerCase(), THEME_NAMES, path, 'theme');
    spec = base && { base };
  } else if (isObj(value)) {
    r.keys(value, ['base', ...COLOR_TOKENS], path, 'a theme');
    const base = value.base === undefined ? 'dark' : r.oneOf(value.base, THEME_NAMES, [...path, 'base'], 'theme');
    spec = { base: base ?? 'dark' };
    const colors: Partial<Record<ColorToken, string>> = {};
    for (const token of COLOR_TOKENS) {
      if (value[token] === undefined) continue;
      const color = r.color(value[token], [...path, token], false);
      if (color !== undefined) colors[token] = color;
    }
    if (Object.keys(colors).length > 0) spec.colors = colors;
  } else {
    r.fail(path, `expected a theme like "paper" or a mapping with a base, got ${show(value)}`);
  }
  if (!spec) return;
  scene.canvas.theme = spec;
  r.theme = buildTheme(spec);
}

function readCaptions(r: Reader, value: unknown, scene: SceneDoc): void {
  const path: Path = ['canvas', 'captions'];
  if (!isObj(value)) {
    r.fail(path, 'captions must be a mapping, like "fontSize: 40"');
    return;
  }
  r.keys(value, CAPTION_KEYS, path, 'captions');
  const at = (key: string): Path => [...path, key];
  const captions: Partial<CaptionStyle> = {};
  if (value.at !== undefined) captions.at = r.point(value.at, at('at'));
  if (value.fontSize !== undefined) captions.fontSize = r.number(value.fontSize, at('fontSize'), 8, 400);
  if (value.color !== undefined) captions.color = r.color(value.color, at('color'));
  if (value.pill !== undefined) captions.pill = r.bool(value.pill, at('pill'));
  scene.canvas.captions = captions;
}

/** `dots`, `none`, or a mapping with a type and the settings that type and its motion use. */
function readPattern(r: Reader, value: unknown, path: Path): ScenePattern | null | undefined {
  if (value === 'none') return null;
  if (typeof value === 'string') {
    const type = r.oneOf(value, PATTERN_TYPES, path, 'pattern');
    return type && { type };
  }
  if (!isObj(value)) return r.fail(path, `expected a pattern like "dots" or a mapping with a type, got ${show(value)}`);
  r.keys(value, PATTERN_KEYS, path, 'a pattern');
  if (value.type === undefined) return r.fail(path, `a pattern needs a type: ${PATTERN_TYPES.join(', ')}`);
  const type = r.oneOf(value.type, PATTERN_TYPES, [...path, 'type'], 'pattern');
  if (!type) return undefined;
  const pattern: ScenePattern = { type };
  const at = (key: string): Path => [...path, key];
  const ranged = (key: keyof typeof PATTERN_LIMITS) => r.number(value[key], at(key), ...PATTERN_LIMITS[key]);
  /** A setting only some types or motions use: refused elsewhere, with what it works with. */
  const only = (key: string, applies: boolean, worksWith: string) => {
    if (value[key] === undefined) return false;
    if (!applies) r.fail(at(key), `${key} only works with ${worksWith}`);
    return applies;
  };
  if (value.color !== undefined) pattern.color = r.color(value.color, at('color'));
  if (value.opacity !== undefined) pattern.opacity = ranged('opacity');
  if (value.spacing !== undefined) pattern.spacing = ranged('spacing');
  if (value.size !== undefined) pattern.size = ranged('size');
  if (only('major', usesMajor(pattern), 'type: grid')) {
    const major = value.major;
    if (isNum(major) && Number.isInteger(major) && major >= 0 && major <= PATTERN_LIMITS.major[1]) pattern.major = major;
    else r.fail(at('major'), `major is a whole number of cells from 0 to ${PATTERN_LIMITS.major[1]}, got ${show(major)}`);
  }
  if (only('angle', usesAngle(pattern), 'type: lines')) pattern.angle = ranged('angle');
  if (value.fade !== undefined) pattern.fade = r.oneOf(value.fade, PATTERN_FADES, at('fade'), 'fade');
  if (value.motion !== undefined) pattern.motion = r.oneOf(value.motion, PATTERN_MOTIONS, at('motion'), 'motion');
  const motion = { motion: pattern.motion ?? 'none' };
  if (only('direction', usesDirection(motion), 'motion: drift or sweep')) {
    pattern.direction = r.oneOf(value.direction, PATTERN_DIRECTIONS, at('direction'), 'direction');
  }
  if (only('speed', usesSpeed(motion), 'motion: drift')) pattern.speed = ranged('speed');
  if (only('every', usesEvery(motion), 'motion: breathe, wave or sweep')) {
    const every = r.seconds(value.every, at('every'));
    const [min, max] = PATTERN_LIMITS.every;
    if (every !== undefined && (every < min || every > max)) r.fail(at('every'), `must be between ${min} and ${max}`);
    else pattern.every = every;
  }
  if (only('strength', usesStrength(motion), 'motion: breathe, wave or sweep')) pattern.strength = ranged('strength');
  return pattern;
}

function canvasSize(r: Reader, value: unknown, path: Path): [number, number] | undefined {
  let size: [number, number] | undefined;
  if (typeof value === 'string') {
    const match = CANVAS_SIZE.exec(value);
    size = CANVAS_PRESETS[value.trim()] ?? (match ? [Number(match[1]), Number(match[2])] : undefined);
  } else if (Array.isArray(value) && value.length === 2 && value.every(isNum)) size = [value[0], value[1]];
  if (!size) return r.fail(path, `expected 9:16, 16:9, 1:1, 4:5, a size like 1080x1920, or [1080, 1920]; got ${show(value)}`);
  if (size.some((side) => side < CANVAS_MIN || side > CANVAS_MAX)) {
    return r.fail(path, `width and height must be between ${CANVAS_MIN} and ${CANVAS_MAX}`);
  }
  return size;
}

function readDefaults(r: Reader, value: unknown, scene: SceneDoc): void {
  if (!isObj(value)) {
    r.fail(['defaults'], 'defaults must be a mapping with "in" and/or "out"');
    return;
  }
  r.keys(value, ['in', 'out'], ['defaults'], 'defaults');
  if (value.in !== undefined) scene.defaults.in = r.anim(value.in, ['defaults', 'in'], 'in');
  if (value.out !== undefined) scene.defaults.out = r.anim(value.out, ['defaults', 'out'], 'out');
}

function readSounds(r: Reader, value: unknown, scene: SceneDoc): void {
  if (!Array.isArray(value)) {
    r.fail(['sounds'], 'sounds must be a list (each sound starts with "- ")');
    return;
  }
  const firstUse = new Map<string, number>();
  value.forEach((raw, i) => {
    const clip = readClip(r, raw, ['sounds', i]);
    if (!clip) return;
    if (clip.id !== undefined) {
      const first = firstUse.get(clip.id);
      if (first !== undefined) r.fail(['sounds', i, 'id'], `id "${clip.id}" is already used by sound ${first + 1}`);
      else firstUse.set(clip.id, i);
    }
    scene.sounds.push(clip);
  });
}

function readClip(r: Reader, raw: unknown, path: Path): SceneClip | undefined {
  if (!isObj(raw)) return r.fail(path, 'each sound must be a mapping, like "- sound: whoosh"');
  const keys = CLIP_KIND_KEYS.filter((key) => key in raw);
  if (keys.length === 0) return r.fail(path, `a sound needs one of: ${CLIP_KIND_KEYS.join(', ')}`);
  if (keys.length > 1) return r.fail([...path, keys[1]], `a sound can't be both "${keys[0]}" and "${keys[1]}"`);
  const key = keys[0];
  const kind = KEY_KIND[key];
  const at = (k: string): Path => [...path, k];
  const allowed = kind === 'music' ? CLIP_KEYS : CLIP_KEYS.filter((k) => !(MUSIC_ONLY_KEYS as readonly string[]).includes(k));
  r.keys(raw, allowed, path, key === 'sound' ? 'sound effects' : `${key} sounds`, CLIP_KEYS);
  const source = r.soundSource(raw[key], at(key));
  if (!source) return undefined;
  const clip: SceneClip = { kind, source };
  if (raw.id !== undefined) clip.id = r.ref(raw.id, at('id'));
  if (raw.at !== undefined) clip.at = r.seconds(raw.at, at('at'));
  if (raw.trim !== undefined) clip.trim = r.seconds(raw.trim, at('trim'));
  if (raw.length !== undefined) {
    const length = r.seconds(raw.length, at('length'));
    if (length !== undefined && length < MIN_CLIP_LENGTH) r.fail(at('length'), `must be at least ${MIN_CLIP_LENGTH}s`);
    else clip.length = length;
  }
  if (raw.volume !== undefined) clip.volume = r.volume(raw.volume, at('volume'));
  const fade = (k: string): number | undefined => {
    const seconds = r.seconds(raw[k], at(k));
    return seconds !== undefined && seconds > FADE_MAX ? r.fail(at(k), `must be between 0 and ${FADE_MAX}s`) : seconds;
  };
  if (raw.fade !== undefined) {
    if (raw.fadeIn !== undefined || raw.fadeOut !== undefined) r.fail(at('fade'), 'use either "fade" or "fadeIn"/"fadeOut", not both');
    else clip.fadeIn = clip.fadeOut = fade('fade');
  }
  if (raw.fadeIn !== undefined) clip.fadeIn = fade('fadeIn');
  if (raw.fadeOut !== undefined) clip.fadeOut = fade('fadeOut');
  if (kind === 'music' && raw.loop !== undefined) clip.loop = r.bool(raw.loop, at('loop'));
  if (kind === 'music' && raw.duck !== undefined) clip.duck = r.bool(raw.duck, at('duck'));
  return clip;
}

function readItemSounds(r: Reader, raw: Obj, at: (key: string) => Path, item: SceneItem): void {
  for (const key of ITEM_SOUND_KEYS) {
    // Keys the kind doesn't take were reported already (e.g. loopSound on an arrow).
    if (raw[key] === undefined || !KEYS_FOR[item.kind].includes(key)) continue;
    if (key === 'loopSound') {
      if (raw.loop === undefined) {
        r.fail(at(key), 'loopSound only works with loop');
        continue;
      }
      // A loop that failed to read is reported already.
      if (!item.loop) continue;
    }
    const sound = r.itemSound(raw[key], at(key));
    if (sound) item.sounds = { ...item.sounds, [SOUND_KEY_MOMENT[key]]: sound };
  }
}

function readItem(r: Reader, raw: unknown, path: Path): SceneItem | undefined {
  if (!isObj(raw)) return r.fail(path, 'each item must be a mapping, like "- text: Hello"');
  const kinds = KINDS.filter((kind) => kind in raw);
  if (kinds.length === 0) return r.fail(path, `an item needs one of: ${KINDS.join(', ')}`);
  if (kinds.length > 1) return r.fail([...path, kinds[1]], `an item can't be both "${kinds[0]}" and "${kinds[1]}"`);
  const kind = kinds[0];
  const at = (key: string): Path => [...path, key];
  r.keys(raw, kind === 'line' || kind === 'arrow' ? [...KEYS_FOR[kind], 'moves'] : KEYS_FOR[kind], path, `${kind} items`, ALL_ITEM_KEYS);

  const item: SceneItem = { kind };
  readKindValue(r, raw[kind], at(kind), item);
  if (raw.id !== undefined) item.id = r.ref(raw.id, at('id'));
  if (raw.name !== undefined) item.name = r.text(raw.name, at('name'));

  // Placement: `at`, or one helper next to another item.
  if (raw.at !== undefined) item.at = r.point(raw.at, at('at'));
  const helpers = PLACEMENTS.filter((key) => raw[key] !== undefined);
  if (helpers.length > 1) r.fail(at(helpers[1]), `use only one of ${PLACEMENTS.join(', ')}`);
  else if (helpers.length === 1) {
    const dir = helpers[0];
    if (raw.at !== undefined) r.fail(at(dir), `use either "at" or "${dir}", not both`);
    const ref = r.ref(raw[dir], at(dir));
    const gap = raw.gap === undefined ? DEFAULT_GAP : r.number(raw.gap, at('gap'));
    if (ref !== undefined && gap !== undefined) item.place = { dir, ref, gap };
  } else if (raw.gap !== undefined) r.fail(at('gap'), 'gap only works with below, above, leftOf or rightOf');
  if (raw.size !== undefined) item.size = r.size(raw.size, at('size'));
  if (raw.rotate !== undefined) item.rotate = r.number(raw.rotate, at('rotate'));
  if (raw.opacity !== undefined) item.opacity = r.number(raw.opacity, at('opacity'), 0, 1);

  // Timing.
  if (raw.time !== undefined) {
    item.time = r.time(raw.time, at('time'));
    for (const key of ['after', 'with', 'delay'] as const) {
      if (raw[key] !== undefined) r.fail(at(key), `use either "time" or "${key}", not both`);
    }
    if (raw.duration !== undefined && item.time?.end !== undefined) {
      r.fail(at('duration'), 'use either an end time or "duration", not both');
    }
  }
  if (raw.after !== undefined && raw.with !== undefined) r.fail(at('with'), 'use either "after" or "with", not both');
  if (raw.after !== undefined) item.after = r.ref(raw.after, at('after'));
  if (raw.with !== undefined) item.with = r.ref(raw.with, at('with'));
  if (raw.delay !== undefined) item.delay = r.number(raw.delay, at('delay'), 0);
  if (raw.duration !== undefined) item.duration = r.positive(raw.duration, at('duration'));
  if (raw.in !== undefined) item.in = r.anim(raw.in, at('in'), 'in', kind);
  if (raw.out !== undefined) item.out = r.anim(raw.out, at('out'), 'out', kind);

  // Style.
  if (raw.fill !== undefined) item.fill = r.color(raw.fill, at('fill'));
  if (raw.border !== undefined) item.border = r.color(raw.border, at('border'));
  if (raw.borderWidth !== undefined) item.borderWidth = r.number(raw.borderWidth, at('borderWidth'), 0);
  if (raw.radius !== undefined) item.radius = r.number(raw.radius, at('radius'), 0);
  if (raw.color !== undefined) item.color = r.color(raw.color, at('color'));
  if (raw.thickness !== undefined) item.thickness = r.positive(raw.thickness, at('thickness'));
  if (raw.fontSize !== undefined) item.fontSize = r.number(raw.fontSize, at('fontSize'), 8, 400);
  if (raw.fontWeight !== undefined) item.fontWeight = r.fontWeight(raw.fontWeight, at('fontWeight'));
  if (raw.align !== undefined) item.align = r.oneOf(raw.align, ALIGNS, at('align'), 'alignment');
  if (raw.pill !== undefined) item.pill = typeof raw.pill === 'boolean' ? raw.pill : r.color(raw.pill, at('pill'));
  if (raw.pillBorder !== undefined) item.pillBorder = r.color(raw.pillBorder, at('pillBorder'));
  if (raw.font !== undefined) item.font = r.oneOf(raw.font, FONT_NAMES, at('font'), 'font');
  if (raw.shadow !== undefined) item.shadow = r.shadow(raw.shadow, at('shadow'));
  if (raw.pillPadding !== undefined) item.pillPadding = r.number(raw.pillPadding, at('pillPadding'), 0, 200);
  if (raw.route !== undefined) item.route = r.oneOf(raw.route, ROUTE_NAMES, at('route'), 'route');
  if (raw.dash !== undefined) item.dash = r.bool(raw.dash, at('dash'));
  if (raw.heads !== undefined) item.heads = r.oneOf(raw.heads, HEAD_NAMES, at('heads'), 'heads');
  if (raw.fit !== undefined) item.fit = r.oneOf(raw.fit, IMAGE_FITS, at('fit'), 'fit');
  if (raw.shape !== undefined) item.shape = r.oneOf(raw.shape, IMAGE_SHAPES, at('shape'), 'shape');
  if (raw.zoom !== undefined) item.zoom = r.zoom(raw.zoom, at('zoom'));
  if (raw.pan !== undefined) item.pan = r.oneOf(raw.pan, PAN_DIRECTIONS, at('pan'), 'pan');
  if (item.shape === 'circle' && item.size && item.size[0] !== item.size[1]) {
    r.fail(at('size'), `a circle image takes one size, like size: ${item.size[0]}`);
  }
  if ((kind === 'line' || kind === 'arrow') && raw.label !== undefined) item.label = r.text(raw.label, at('label'));
  if (raw.flow !== undefined) {
    const dots = r.number(raw.flow, at('flow'), 0, 50);
    if (dots !== undefined && !Number.isInteger(dots)) r.fail(at('flow'), 'flow is a whole number of dots, 0–50');
    else item.flow = dots;
  }
  for (const key of ['flowSpeed', 'flowColor'] as const) {
    if (raw[key] !== undefined && raw.flow === undefined) r.fail(at(key), `${key} only works with flow`);
  }
  if (raw.flowSpeed !== undefined && raw.flow !== undefined) item.flowSpeed = r.number(raw.flowSpeed, at('flowSpeed'), 40, 2000);
  if (raw.flowColor !== undefined && raw.flow !== undefined) item.flowColor = r.color(raw.flowColor, at('flowColor'));
  if (raw.level !== undefined) {
    const level = parseLevel(raw.level);
    if ('error' in level) r.fail(at('level'), level.error);
    else item.level = level;
  }
  if (raw.warn !== undefined) item.warn = r.bool(raw.warn, at('warn'));
  if (KEYS_FOR[kind].includes('loop')) readLoop(r, raw, at, item);
  if (raw.percent !== undefined) item.percent = r.bool(raw.percent, at('percent'));
  readGlow(r, raw, at, item);
  readMoves(r, raw, at, item);
  readItemSounds(r, raw, at, item);
  return item;
}

function readKindValue(r: Reader, value: unknown, path: Path, item: SceneItem): void {
  switch (item.kind) {
    case 'text': {
      // Empty text is allowed: the editor creates it whenever a text field is cleared.
      item.label = r.text(value, path);
      break;
    }
    case 'box':
    case 'circle':
    case 'meter':
      item.label = value === null || value === undefined || typeof value === 'boolean' || value === '' ? null : r.text(value, path);
      break;
    case 'image': {
      const file = r.imageFile(value, path);
      if (file) item.image = file;
      break;
    }
    case 'icon': {
      const name = r.text(value, path);
      if (name === undefined) break;
      const icon = iconName(name);
      if (icon) item.icon = icon;
      else {
        const [best, ...others] = suggestIcons(name);
        const hint = best ? ` (did you mean "${best}"?${others.length ? ` or ${others.map((o) => `"${o}"`).join(', ')}` : ''})` : '';
        r.fail(path, `unknown icon "${name}"${hint}; use a name from the Icon names list in the Flowreel guide`);
      }
      break;
    }
    case 'line':
    case 'arrow': {
      if (typeof value === 'string') {
        const link = r.connection(value, path);
        if (link) item.link = link;
      } else if (Array.isArray(value) && value.length === 2) {
        const a = r.point(value[0], [...path, 0]);
        const b = r.point(value[1], [...path, 1]);
        if (a && b) item.link = { from: { point: a }, to: { point: b } };
      } else r.fail(path, `${LINE_SHAPE}, got ${show(value)}`);
      break;
    }
  }
}

function readLoop(r: Reader, raw: Obj, at: (key: string) => Path, item: SceneItem): void {
  if (raw.loop === undefined) {
    for (const key of LOOP_KEYS) if (key !== 'loop' && raw[key] !== undefined) r.fail(at(key), `${key} only works with loop`);
    return;
  }
  const loop = r.loopValue(raw.loop, at('loop'));
  if (!loop) return;
  item.loop = loop;
  const length = loop.duration ?? LOOP_DEFAULTS[loop.type].duration;
  if (raw.on !== undefined) item.on = r.oneOf(raw.on, TRIGGERS, at('on'), 'trigger');
  if (raw.every !== undefined) {
    if (item.on === 'arrivals') r.fail(at('every'), "every doesn't apply with on: arrivals");
    else {
      const every = r.seconds(raw.every, at('every'));
      if (every !== undefined && every < length) r.fail(at('every'), `every must be at least the loop's length (${round2(length)}s)`);
      else item.every = every;
    }
  }
  if (raw.repeat !== undefined) {
    if (raw.repeat === 'forever') item.repeat = null;
    else if (isNum(raw.repeat) && Number.isInteger(raw.repeat) && raw.repeat >= 1) item.repeat = raw.repeat;
    else r.fail(at('repeat'), `repeat is a whole number of times (1 or more) or forever, got ${show(raw.repeat)}`);
  }
  if (raw.start !== undefined) item.start = r.loopStart(raw.start, at('start'));
  if (raw.strength !== undefined) item.strength = r.number(raw.strength, at('strength'), 0.1, 5);
  if (raw.loopColor !== undefined) item.loopColor = r.color(raw.loopColor, at('loopColor'));
}

function readGlow(r: Reader, raw: Obj, at: (key: string) => Path, item: SceneItem): void {
  if (raw.glow === undefined || raw.glow === false) {
    for (const key of GLOW_KEYS) if (key !== 'glow' && raw[key] !== undefined) r.fail(at(key), `${key} only works with glow`);
    if (raw.glow === false) item.glow = null;
    return;
  }
  const value = raw.glow;
  if (value === true) item.glow = [{ from: 0, to: null }];
  else if (Array.isArray(value)) {
    if (value.length === 0 || value.length > MAX_GLOW_WINDOWS) r.fail(at('glow'), `glow takes 1 to ${MAX_GLOW_WINDOWS} windows, got ${value.length}`);
    else {
      const windows = value.map((w, i) => r.glowWindow(w, [...at('glow'), i]));
      if (windows.every((w) => w !== undefined)) item.glow = windows;
    }
  } else {
    const window = r.glowWindow(value, at('glow'));
    if (window) item.glow = [window];
  }
  if (raw.glowColor !== undefined) item.glowColor = r.color(raw.glowColor, at('glowColor'));
  if (raw.glowStrength !== undefined) item.glowStrength = r.number(raw.glowStrength, at('glowStrength'), 0.1, 5);
  if (raw.breathe !== undefined) item.breathe = r.bool(raw.breathe, at('breathe'));
  if (raw.focus !== undefined) item.focus = r.bool(raw.focus, at('focus'));
}

const MOVE_ALONG = new RegExp(`^\\s*(${ID})(?:\\s+(back))?\\s*$`);

function readMove(r: Reader, value: unknown, path: Path, kind: Kind): SceneMove | undefined {
  if (!isObj(value)) return r.fail(path, 'each move must be a mapping, like "- time: 2 - 3" with "to: [600, 900]"');
  r.keys(value, MOVE_KEYS, path, 'a move');
  const at = (key: string): Path => [...path, key];
  if (value.time === undefined) return r.fail(path, 'a move needs a time, like "time: 2 - 3"');
  const time = r.time(value.time, at('time'));
  if (!time) return undefined;
  if (time.end !== undefined && time.end - time.start < MIN_MOVE_LENGTH - 1e-9) return r.fail(at('time'), `a move lasts at least ${MIN_MOVE_LENGTH}s`);
  if (!MOVE_CHANGE_KEYS.some((key) => value[key] !== undefined)) return r.fail(path, `a move needs at least one of: ${MOVE_CHANGE_KEYS.join(', ')}`);
  const move: SceneMove = { time };
  readChange(r, value, path, kind, move);
  if (value.ease !== undefined) move.ease = r.oneOf(value.ease, EASING_NAMES, at('ease'), 'easing');
  return move;
}

/** The change keys a move and a step change share (to, along, turn, rotate, scale, opacity, colours). */
function readChange(r: Reader, value: Obj, path: Path, kind: Kind | undefined, into: SceneChange): void {
  const at = (key: string): Path => [...path, key];
  if (value.to !== undefined && value.along !== undefined) r.fail(at('along'), 'use either "to" or "along", not both');
  else if (value.to !== undefined) into.to = r.point(value.to, at('to'));
  else if (value.along !== undefined) {
    const match = typeof value.along === 'string' ? MOVE_ALONG.exec(value.along) : null;
    if (match) into.along = { line: match[1], reverse: match[2] === 'back' };
    else r.fail(at('along'), `along is a line or arrow id, optionally followed by back (like "req1 back"), got ${show(value.along)}`);
  }
  if (value.turn !== undefined) {
    if (value.along === undefined) r.fail(at('turn'), 'turn only works with along');
    else into.turn = r.bool(value.turn, at('turn'));
  }
  if (value.rotate !== undefined) {
    if (value.turn === true) r.fail(at('rotate'), "rotate doesn't work with turn: true (turning follows the path)");
    else into.rotate = r.number(value.rotate, at('rotate'));
  }
  if (value.scale !== undefined) into.scale = r.number(value.scale, at('scale'), MOVE_SCALE[0], MOVE_SCALE[1]);
  if (value.opacity !== undefined) into.opacity = r.number(value.opacity, at('opacity'), 0, 1);
  const colors = kind ? moveColorKeys(KIND_TYPE[kind]) : (['fill', 'border', 'color'] as const);
  for (const key of ['fill', 'border', 'color'] as const) {
    if (value[key] === undefined) continue;
    if (!colors.includes(key)) r.fail(at(key), `${key} doesn't apply to ${kind} moves`);
    else into[key] = r.color(value[key], at(key));
  }
}

/** One move read on its own, without reporting problems: undefined when it has any. */
export function readMoveValue(value: unknown, kind: Kind): SceneMove | undefined {
  const r = new Reader();
  const move = readMove(r, value, [], kind);
  return r.problems.length ? undefined : move;
}

const moveEnd = (m: SceneMove) => m.time.end ?? m.time.start + DEFAULT_MOVE_LENGTH;

function readMoves(r: Reader, raw: Obj, at: (key: string) => Path, item: SceneItem): void {
  const value = raw.moves;
  if (value === undefined) return;
  if (item.kind === 'line' || item.kind === 'arrow') {
    r.fail(at('moves'), "lines and arrows don't move; move the items they connect");
    return;
  }
  if (!Array.isArray(value)) {
    r.fail(at('moves'), 'moves must be a list (each move starts with "- ")');
    return;
  }
  if (value.length > MAX_MOVES) {
    r.fail(at('moves'), `an item takes up to ${MAX_MOVES} moves, got ${value.length}`);
    return;
  }
  const read = value.map((m, i) => ({ move: readMove(r, m, [...at('moves'), i], item.kind), index: i }));
  const ok = read.filter((x): x is { move: SceneMove; index: number } => x.move !== undefined);
  const sorted = [...ok].sort((a, b) => a.move.time.start - b.move.time.start);
  for (let k = 1; k < sorted.length; k++) {
    const before = sorted[k - 1].move;
    const after = sorted[k].move;
    if (after.time.start < moveEnd(before) - 1e-9) {
      r.fail([...at('moves'), sorted[k].index, 'time'], `this move starts at ${round2(after.time.start)}s, before the previous one ends at ${round2(moveEnd(before))}s`);
    }
  }
  item.moves = ok.map((x) => x.move);
}

const SECONDS_MIN = (min: number) => `must be at least ${min}s`;

/** One id or a list of ids. Errors for a bad id point at it; the caller reports the rest at the key. */
function idList(r: Reader, value: unknown, path: Path): string[] {
  const list = Array.isArray(value) ? value : [value];
  return list.flatMap((id, i) => {
    const ref = r.ref(id, Array.isArray(value) ? [...path, i] : path);
    return ref === undefined ? [] : [ref];
  });
}

const STEP_CHANGE_KEYS = ['to', 'along', 'turn', 'scale', 'rotate', 'opacity', 'fill', 'border', 'color'] as const;

/** A step change: a place `[x, y]`, or a mapping of move keys without time and ease. */
function readStepChange(r: Reader, value: unknown, path: Path, kind?: Kind): SceneChange | undefined {
  if (Array.isArray(value)) {
    const to = r.point(value, path);
    return to && { to };
  }
  if (!isObj(value)) return r.fail(path, `expected a place like [300, 1200] or a mapping of move keys, got ${show(value)}`);
  for (const key of ['time', 'ease']) {
    if (value[key] !== undefined) r.fail([...path, key], `"${key}" doesn't apply to a step change (the step times it)`);
  }
  const { time: _time, ease: _ease, ...rest } = value;
  r.keys(rest, STEP_CHANGE_KEYS, path, 'a step change');
  if (!MOVE_CHANGE_KEYS.some((key) => value[key] !== undefined)) return r.fail(path, `a change needs at least one of: ${MOVE_CHANGE_KEYS.join(', ')}`);
  const change: SceneChange = {};
  readChange(r, value, path, kind, change);
  return change;
}

function readSteps(r: Reader, value: unknown, scene: SceneDoc, rawItems: unknown): void {
  if (!Array.isArray(value)) {
    r.fail(['steps'], 'steps must be a list (each step starts with "- ")');
    return;
  }
  if (value.length > MAX_STEPS) {
    r.fail(['steps'], `a scene takes up to ${MAX_STEPS} steps, got ${value.length}`);
    return;
  }
  const kindOf = new Map(scene.items.flatMap((item) => (item.id ? [[item.id, item.kind] as const] : [])));
  const addedAt = new Map<string, number>();
  const removedAt = new Map<string, number>();
  const stepIds = new Map<string, number>();
  let previousStart = -Infinity;
  let next = 0;
  const onScreen = (id: string, k: number) => addedAt.has(id) && addedAt.get(id)! <= k && !(removedAt.has(id) && removedAt.get(id)! <= k);
  const notOnScreen = (id: string, k: number) => `"${id}" isn't on screen at step ${k + 1} (add it in an earlier step)`;
  value.forEach((raw, k) => {
    const path: Path = ['steps', k];
    const at = (key: string): Path => [...path, key];
    if (!isObj(raw)) {
      r.fail(path, 'each step must be a mapping, like "- say: One server" with "add: [client, server]"');
      return;
    }
    r.keys(raw, STEP_KEYS, path, 'a step');
    const step: SceneStep = { add: [], remove: [], move: {} };
    if (raw.id !== undefined) {
      step.id = r.ref(raw.id, at('id'));
      if (step.id !== undefined) {
        const first = stepIds.get(step.id);
        if (first !== undefined) r.fail(at('id'), `id "${step.id}" is already used by step ${first + 1}`);
        else stepIds.set(step.id, k);
      }
    }
    if (raw.say !== undefined) step.say = r.text(raw.say, at('say'));
    const seconds = (key: 'hold' | 'transition' | 'time', min: number) => {
      const s = r.seconds(raw[key], at(key));
      if (s !== undefined && s < min) return r.fail(at(key), SECONDS_MIN(min));
      return s;
    };
    if (raw.hold !== undefined) step.hold = seconds('hold', MIN_STEP_HOLD);
    if (raw.transition !== undefined) step.transition = seconds('transition', MIN_MOVE_LENGTH);
    if (raw.time !== undefined) step.time = seconds('time', 0);
    if (raw.ease !== undefined) step.ease = r.oneOf(raw.ease, EASING_NAMES, at('ease'), 'easing');
    const start = step.time ?? next;
    if (step.time !== undefined && step.time < previousStart) {
      r.fail(at('time'), `this step can't start before step ${k} (at ${round2(previousStart)}s)`);
    }
    previousStart = start;
    next = start + (step.hold ?? DEFAULT_STEP_HOLD);
    if (raw.add !== undefined) {
      for (const id of idList(r, raw.add, at('add'))) {
        if (addedAt.has(id)) r.fail(at('add'), `"${id}" is already added at step ${addedAt.get(id)! + 1}`);
        else {
          addedAt.set(id, k);
          step.add.push(id);
        }
      }
    }
    if (raw.move !== undefined) {
      if (!isObj(raw.move)) r.fail(at('move'), 'move is a mapping from item ids to a place [x, y] or to move keys');
      else {
        for (const [id, change] of Object.entries(raw.move)) {
          const cpath = [...at('move'), id];
          if (!onScreen(id, k)) {
            r.fail(cpath, notOnScreen(id, k));
            continue;
          }
          const read = readStepChange(r, change, cpath, kindOf.get(id));
          if (read) step.move[id] = read;
        }
      }
    }
    if (raw.remove !== undefined) {
      for (const id of idList(r, raw.remove, at('remove'))) {
        if (!onScreen(id, k) || addedAt.get(id) === k) r.fail(at('remove'), notOnScreen(id, k));
        else {
          removedAt.set(id, k);
          step.remove.push(id);
          if (id in step.move) r.fail([...at('move'), id], `"${id}" leaves at this step, so it can't change`);
        }
      }
    }
    scene.steps.push(step);
  });
  if (next > DURATION_MAX) r.fail(['steps'], `the steps run to ${round2(next)}s, past the ${DURATION_MAX}s maximum; shorten some holds`);
  // Items steps add take their timing from them.
  if (Array.isArray(rawItems)) {
    rawItems.forEach((raw, i) => {
      if (!isObj(raw) || typeof raw.id !== 'string' || !addedAt.has(raw.id)) return;
      for (const key of ['time', 'after', 'with', 'delay', 'duration']) {
        if (raw[key] !== undefined) r.fail(['items', i, key], `steps time this item (step ${addedAt.get(raw.id)! + 1} adds it); remove ${key}`);
      }
    });
  }
}
