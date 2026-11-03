import type { FontName } from '../model/fonts';
import type { ThemeSpec } from '../model/theme';
import type { AnimType, CaptionStyle, Easing, FontWeight, GlowWindow, Heads, ImageFit, ImageShape, ImageZoom, ItemSoundMoment, ItemType, LinkEnd, Loop, LoopType, MeterLevel, PanDirection, Pattern, PatternType, Point, Route, Side, SoundKind, SoundSource, TextProps } from '../model/types';

export const KINDS = ['text', 'box', 'circle', 'icon', 'line', 'arrow', 'meter', 'image'] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_TYPE: Record<Kind, ItemType> = {
  text: 'text',
  box: 'rect',
  circle: 'circle',
  icon: 'icon',
  line: 'line',
  arrow: 'arrow',
  meter: 'meter',
  image: 'image',
};

export const TYPE_KIND: Record<ItemType, Kind> = {
  text: 'text',
  rect: 'box',
  circle: 'circle',
  icon: 'icon',
  line: 'line',
  arrow: 'arrow',
  meter: 'meter',
  image: 'image',
};

export const PLACEMENTS = ['below', 'above', 'leftOf', 'rightOf'] as const;
export type Placement = (typeof PLACEMENTS)[number];
export const DEFAULT_GAP = 24;

export const SIDE_NAMES: readonly Side[] = ['top', 'right', 'bottom', 'left'];
export const ROUTE_NAMES: readonly Route[] = ['elbow', 'curve', 'straight'];
export const HEAD_NAMES: readonly Heads[] = ['end', 'start', 'both', 'none'];

export const ANIM_TYPES: readonly AnimType[] = [
  'none',
  'fade',
  'slideUp',
  'slideDown',
  'slideLeft',
  'slideRight',
  'pop',
  'typewriter',
  'draw',
];
export const EASING_NAMES: readonly Easing[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'back', 'spring'];
export const DEFAULT_ANIM_DURATION = 0.5;
export const DEFAULT_EASING: Easing = 'easeOut';

export const CANVAS_PRESETS: Record<string, [number, number]> = {
  '9:16': [1080, 1920],
  '16:9': [1920, 1080],
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
};
export const DEFAULT_LENGTH = 10;

export const FONT_WEIGHTS: Record<string, FontWeight> = { regular: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800 };
export const WEIGHT_NAMES: Record<FontWeight, string> = { 400: 'regular', 500: 'medium', 600: 'semibold', 700: 'bold', 800: 'extrabold' };

export interface SceneAnim {
  type: AnimType;
  duration?: number;
  easing?: Easing;
}

/** One item as written in scene code, checked but not yet resolved into canvas coordinates. */
export interface SceneItem {
  kind: Kind;
  id?: string;
  name?: string;
  /** text: its content; box and circle: the label (null for none); line and arrow: the `label` key. */
  label?: string | null;
  icon?: string;
  /** Images: the picture's name in My images, and how it sits in its frame. */
  image?: string;
  fit?: ImageFit;
  shape?: ImageShape;
  zoom?: ImageZoom;
  pan?: PanDirection;
  link?: { from: LinkEnd; to: LinkEnd };
  route?: Route;
  dash?: boolean;
  heads?: Heads;
  /** Lines and arrows: dots on the line at once (0 = none), their speed and colour. */
  flow?: number;
  flowSpeed?: number;
  flowColor?: string;
  /** Meters. */
  level?: MeterLevel;
  warn?: boolean;
  percent?: boolean;
  /** Placed items: a continuous animation and its timing. */
  loop?: { type: LoopType; duration?: number };
  every?: number;
  /** null = forever. */
  repeat?: number | null;
  start?: Loop['start'];
  on?: Loop['on'];
  strength?: number;
  loopColor?: string;
  /** Any item: when it glows (null = `glow: false`), its colour, spread, breathing and spotlight. */
  glow?: GlowWindow[] | null;
  glowColor?: string;
  glowStrength?: number;
  breathe?: boolean;
  focus?: boolean;
  /** Placed items: changes over time. */
  moves?: SceneMove[];
  at?: Point;
  place?: { dir: Placement; ref: string; gap: number };
  size?: [number, number];
  rotate?: number;
  opacity?: number;
  time?: { start: number; end?: number };
  after?: string;
  with?: string;
  delay?: number;
  duration?: number;
  in?: SceneAnim;
  out?: SceneAnim;
  fill?: string;
  border?: string;
  borderWidth?: number;
  radius?: number;
  color?: string;
  thickness?: number;
  fontSize?: number;
  fontWeight?: FontWeight;
  font?: FontName;
  /** Box, circle and image: a drop shadow (`none` = switched off). */
  shadow?: 'soft' | 'hard' | 'none';
  align?: TextProps['align'];
  /** true for the default pill color, or a color. */
  pill?: boolean | string;
  /** The pill's outline colour (`transparent` = none). */
  pillBorder?: string;
  pillPadding?: number;
  /** Sounds on its moments: when it appears, when it leaves, each loop cycle. */
  sounds?: Partial<Record<ItemSoundMoment, { source: SoundSource; volume?: number }>>;
}

/** A background pattern as written: its type and the values given (null = `pattern: none`). */
export type ScenePattern = { type: PatternType } & Partial<Omit<Pattern, 'type'>>;
export const PATTERN_KEYS = ['type', 'color', 'opacity', 'spacing', 'size', 'major', 'angle', 'fade', 'motion', 'direction', 'speed', 'every', 'strength'] as const;

/** A sound on the timeline as written: its kind (from its key: voice, music or sound) and the values given. */
export interface SceneClip {
  kind: SoundKind;
  source: SoundSource;
  id?: string;
  at?: number;
  trim?: number;
  length?: number;
  volume?: number;
  fadeIn?: number;
  fadeOut?: number;
  loop?: boolean;
  duck?: boolean;
}

/** A sound entry's kind key, and the kind it means. */
export const CLIP_KIND_KEYS = ['voice', 'music', 'sound'] as const;
export type ClipKindKey = (typeof CLIP_KIND_KEYS)[number];
export const KEY_KIND: Record<ClipKindKey, SoundKind> = { voice: 'voice', music: 'music', sound: 'effect' };
export const CLIP_KEYS = ['id', ...CLIP_KIND_KEYS, 'at', 'trim', 'length', 'volume', 'fade', 'fadeIn', 'fadeOut', 'loop', 'duck'] as const;
/** Clip keys only music takes. */
export const MUSIC_ONLY_KEYS = ['loop', 'duck'] as const;

/** Item keys for sounds, and the moment each one is for. */
export const ITEM_SOUND_KEYS = ['sound', 'soundOut', 'loopSound'] as const;
export type ItemSoundKey = (typeof ITEM_SOUND_KEYS)[number];
export const SOUND_KEY_MOMENT: Record<ItemSoundKey, ItemSoundMoment> = { sound: 'in', soundOut: 'out', loopSound: 'loop' };

export interface SceneDoc {
  name?: string;
  canvas: { width: number; height: number; theme?: ThemeSpec; font?: FontName; background?: string; pattern?: ScenePattern | null; length?: number; captions?: Partial<CaptionStyle> };
  defaults: { in?: SceneAnim; out?: SceneAnim };
  sounds: SceneClip[];
  items: SceneItem[];
  steps: SceneStep[];
}

/** Where a problem is: keys and list indexes from the top of the scene. */
export type Path = (string | number)[];

export interface Problem {
  path: Path;
  message: string;
}

const COMMON = ['id', 'name', 'time', 'after', 'with', 'delay', 'duration', 'in', 'out', 'opacity', 'sound', 'soundOut'];
const PLACED = ['at', ...PLACEMENTS, 'gap', 'rotate', 'moves'];
const LABEL = ['color', 'fontSize', 'fontWeight', 'align'];
const FLOW = ['flow', 'flowSpeed', 'flowColor'];
export const LOOP_KEYS = ['loop', 'every', 'repeat', 'start', 'on', 'strength', 'loopColor'] as const;
const LOOPING = [...LOOP_KEYS, 'loopSound'];
/** A move as written: its time (no end = the default length) and what it changes. */
export interface SceneMove {
  time: { start: number; end?: number };
  to?: Point;
  along?: { line: string; reverse: boolean };
  turn?: boolean;
  scale?: number;
  rotate?: number;
  opacity?: number;
  fill?: string;
  border?: string;
  color?: string;
  ease?: Easing;
}

/** A step change as written: a move's keys, without its time and easing (the step sets those). */
export type SceneChange = Omit<SceneMove, 'time' | 'ease'>;

/** A step as written: its keys, and what it adds, removes and changes. */
export interface SceneStep {
  id?: string;
  say?: string;
  hold?: number;
  time?: number;
  transition?: number;
  ease?: Easing;
  add: string[];
  remove: string[];
  move: Record<string, SceneChange>;
}

export const STEP_KEYS = ['id', 'say', 'hold', 'time', 'transition', 'ease', 'add', 'remove', 'move'] as const;
export const CAPTION_KEYS = ['at', 'fontSize', 'color', 'pill'] as const;

export const MOVE_KEYS = ['time', 'to', 'along', 'turn', 'scale', 'rotate', 'opacity', 'fill', 'border', 'color', 'ease'] as const;
/** A move changes at least one of these. */
export const MOVE_CHANGE_KEYS = ['to', 'along', 'scale', 'rotate', 'opacity', 'fill', 'border', 'color'] as const;
/** A step change's keys: a move's without time and ease (the step times it). */
export const STEP_CHANGE_KEYS = ['to', 'along', 'turn', 'scale', 'rotate', 'opacity', 'fill', 'border', 'color'] as const;

export const GLOW_KEYS = ['glow', 'glowColor', 'glowStrength', 'breathe', 'focus'] as const;
export const IMAGE_KEYS = ['fit', 'shape', 'zoom', 'pan'] as const;
export const TRIGGERS: readonly Loop['on'][] = ['rhythm', 'arrivals'];

/** Keys each kind accepts. */
export const KEYS_FOR: Record<Kind, readonly string[]> = {
  text: ['text', ...COMMON, ...PLACED, ...LABEL, 'pill', 'pillBorder', 'font', 'pillPadding', ...LOOPING, ...GLOW_KEYS],
  box: ['box', ...COMMON, ...PLACED, 'size', 'fill', 'border', 'borderWidth', 'radius', 'shadow', 'font', ...LABEL, ...LOOPING, ...GLOW_KEYS],
  circle: ['circle', ...COMMON, ...PLACED, 'size', 'fill', 'border', 'borderWidth', 'shadow', 'font', ...LABEL, ...LOOPING, ...GLOW_KEYS],
  icon: ['icon', ...COMMON, ...PLACED, 'size', 'color', 'thickness', ...LOOPING, ...GLOW_KEYS],
  line: ['line', ...COMMON, 'route', 'color', 'thickness', 'label', 'fontSize', 'dash', 'heads', ...FLOW, ...GLOW_KEYS],
  arrow: ['arrow', ...COMMON, 'route', 'color', 'thickness', 'label', 'fontSize', 'dash', 'heads', ...FLOW, ...GLOW_KEYS],
  image: ['image', ...COMMON, ...PLACED, 'size', 'fill', 'border', 'borderWidth', 'radius', 'shadow', ...IMAGE_KEYS, ...LOOPING, ...GLOW_KEYS],
  meter: ['meter', ...COMMON, ...PLACED, 'size', 'fill', 'border', 'borderWidth', 'color', 'fontSize', 'level', 'warn', 'percent', ...LOOPING, ...GLOW_KEYS],
};

export const ALL_ITEM_KEYS: readonly string[] = [...new Set(Object.values(KEYS_FOR).flat())];
