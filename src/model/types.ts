import type { FontName } from './fonts';
import type { ThemeSpec } from './theme';

export type ItemType = 'rect' | 'circle' | 'line' | 'arrow' | 'text' | 'icon' | 'meter' | 'image';

export type AnimType =
  | 'none'
  | 'fade'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'slideRight'
  | 'pop'
  | 'typewriter'
  | 'draw';

export type Easing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'back' | 'spring';

export type Point = [number, number];
export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Anim {
  type: AnimType;
  duration: number;
  easing: Easing;
}

export type FontWeight = 400 | 500 | 600 | 700 | 800;

export interface TextProps {
  content: string;
  fontSize: number;
  fontWeight: FontWeight;
  color: string;
  align: 'left' | 'center' | 'right';
  /** Absent means Inter. */
  font?: FontName;
  pill: { enabled: boolean; color: string; padding: number; border?: string };
}

export interface ItemStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
  /** A drop shadow; none when absent. */
  shadow?: 'soft' | 'hard';
}

export type Route = 'elbow' | 'curve' | 'straight';
export type Heads = 'end' | 'start' | 'both' | 'none';

/** Dots travelling along a line from its start to its end, like traffic. */
export interface Flow {
  /** About how many dots are on the line at once (1–50). */
  dots: number;
  /** Canvas pixels per second. */
  speed: number;
  color: string;
}

/** One end of a line or arrow: attached to an item (to one side, or the best side when none is set) or a free point. */
export type LinkEnd = { item: string; side?: Side } | { point: Point };

/** How a line or arrow runs: its two ends and its look. */
export interface Link {
  from: LinkEnd;
  to: LinkEnd;
  route: Route;
  dash: boolean;
  heads: Heads;
  /** Dots travelling along it; none when absent. */
  flow?: Flow;
}

/** How full a meter is over time: smooth from one percentage to another, or steps that ease between values. */
export type MeterLevel = { from: number; to: number; over?: number } | { steps: [number, number][] };

/** A labelled bar that fills up: the level, warning colours, the live percentage and the bar colour. */
export interface Meter {
  level: MeterLevel;
  warn: boolean;
  percent: boolean;
  color: string;
}

export type LoopType = 'pulse' | 'ping' | 'shake' | 'blink' | 'bounce' | 'float' | 'spin';

/** A continuous animation that repeats while the item is on screen. */
export interface Loop {
  type: LoopType;
  /** Seconds one cycle takes. */
  duration: number;
  /** Seconds from one cycle's start to the next (rhythm only). */
  every: number;
  /** How many cycles; null = until the item leaves. */
  repeat: number | null;
  /** When it begins: `delay` seconds after the item appeared, or after `item` starts. */
  start: { item?: string; delay: number };
  /** Its own rhythm, or one cycle per flow dot that reaches the item. */
  on: 'rhythm' | 'arrivals';
  /** Scales the movement (1 = default). */
  strength: number;
  /** Ping ring colour. */
  color: string;
}

/** When a glow is on: between two video times (to: null = until the item leaves), or while another item is on screen. */
export type GlowWindow = { from: number; to: number | null } | { item: string };

/** A highlight: a soft halo in `color` during its windows, optionally breathing, optionally dimming everything else. */
export interface Glow {
  windows: GlowWindow[];
  color: string;
  /** How far the halo spreads (1 = default). */
  strength: number;
  /** Slowly brightens and dims. */
  breathe: boolean;
  /** Spotlight: everything else dims while it glows. */
  focus: boolean;
}

/** Travelling along a line or arrow: start to end, or end to start with `reverse`; `turn` faces the way it goes. */
export interface MoveAlong {
  line: string;
  reverse: boolean;
  turn: boolean;
}

/**
 * A change over time: where the item goes (`to` its new centre, or `along` a line) and what it becomes.
 * Every target holds after the move until a later move changes it. Times are video time.
 */
export interface Move {
  start: number;
  end: number;
  easing: Easing;
  to?: Point;
  along?: MoveAlong;
  /** 1 = the item's own size. */
  scale?: number;
  /** Degrees, absolute (like the item's rotation). */
  rotation?: number;
  /** 0–1, in place of the item's own opacity. */
  opacity?: number;
  /** Colours with the meaning their style keys have for the item's kind (see moveColorKeys). */
  fill?: string;
  border?: string;
  color?: string;
}

/** What a step changes on an item: a move's targets, without its times. */
export type StepChange = Omit<Move, 'start' | 'end' | 'easing'>;

/**
 * One beat of a story. It starts when the previous step's hold ends (or at its pinned `time`), shows its caption, and
 * adds, removes and changes items. Its changes take `transition` seconds.
 */
export interface Step {
  /** Shares the id space with items and sounds: step1, step2, … */
  id: string;
  /** The caption while the step is on; '' = none. */
  say: string;
  hold: number;
  time?: number;
  transition: number;
  easing: Easing;
  add: string[];
  remove: string[];
  /** Items that change at this step, by id. */
  move: Record<string, StepChange>;
}

/** How step captions look and where they sit. */
export interface CaptionStyle {
  at: Point;
  fontSize: number;
  color: string;
  pill: boolean;
}

export type SoundKind = 'voice' | 'music' | 'effect';
/** A file in My sounds, by its name ("intro-take-2.webm"), or a built-in sound ("whoosh"). */
export type SoundSource = { file: string } | { builtin: string };

/** A sound placed on the timeline. */
export interface SoundClip {
  /** Shares the id space with items: voice1, music1, sound1, … */
  id: string;
  kind: SoundKind;
  source: SoundSource;
  /** Video time it starts. */
  at: number;
  /** Seconds skipped at the start of the source. */
  trim: number;
  /** Seconds it plays; null = to the end of the source (music that loops: to the end of the video). */
  length: number | null;
  /** 0–2; 1 = 100 %. */
  volume: number;
  fadeIn: number;
  fadeOut: number;
  /** Music: repeat the source to fill its length (or the video). */
  loop: boolean;
  /** Music: play quieter while a voice clip plays. */
  duck: boolean;
}

export type ItemSoundMoment = 'in' | 'out' | 'loop';

/** A sound on one of an item's moments: when it starts to appear, when it starts to leave, or each loop cycle. */
export interface ItemSound {
  source: SoundSource;
  /** 0–2; 1 = 100 %. */
  volume: number;
}

export type ImageFit = 'cover' | 'contain';
export type ImageShape = 'rect' | 'circle';
export type PanDirection = 'left' | 'right' | 'up' | 'down';

/** A slow zoom over the item's time on screen: in grows by `amount` (0.01–1), out shrinks back to 1. */
export interface ImageZoom {
  direction: 'in' | 'out';
  amount: number;
}

/** A picture from My images in the item's frame. */
export interface ImageProps {
  /** Its name in My images ("dashboard.png"). */
  file: string;
  /** cover: fills the frame, cropping what overflows. contain: the whole picture, centred. */
  fit: ImageFit;
  /** circle: the frame is a square and the picture is cut to a circle in it. */
  shape: ImageShape;
  zoom?: ImageZoom;
  /** A slow pan over the item's time on screen, toward that edge of the picture. */
  pan?: PanDirection;
}

export interface Item {
  id: string;
  type: ItemType;
  name: string;
  /** Top-left of the item's box in project pixels, at rest (no animation applied). */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  style: ItemStyle;
  /** Required for 'text'; optional label for 'rect' and 'circle'. */
  text?: TextProps;
  /** Required for 'icon'. */
  icon?: { name: string };
  /** Required for 'image'. */
  image?: ImageProps;
  /** Required for 'meter'. */
  meter?: Meter;
  /** Placed items only. */
  loop?: Loop;
  /** Any item: a highlight during chosen moments. */
  glow?: Glow;
  /** Placed items: changes over time, sorted by start, never overlapping. */
  moves?: Move[];
  /** Sounds on its moments; `loop` only while it has a loop. */
  sounds?: Partial<Record<ItemSoundMoment, ItemSound>>;
  /** Lines and arrows: their ends and look (their box fields are unused). */
  link?: Link;
  start: number;
  end: number;
  animIn: Anim;
  animOut: Anim;
}

export type PatternType = 'grid' | 'dots' | 'lines' | 'plus' | 'isometric' | 'hexagons' | 'rings';
export type PatternMotion = 'none' | 'drift' | 'breathe' | 'wave' | 'sweep';
export type PatternFade = 'none' | 'center' | 'top' | 'bottom';
export type PatternDirection = 'up' | 'down' | 'left' | 'right' | 'up-left' | 'up-right' | 'down-left' | 'down-right';

/** A faint pattern drawn over the background colour, behind every item, optionally animated. */
export interface Pattern {
  type: PatternType;
  color: string;
  /** 0–1. */
  opacity: number;
  /** Pixels between lines, dots or marks. */
  spacing: number;
  /** Line width, or the dot radius for dots. */
  size: number;
  /** Grid: a brighter line every N cells; 0 = none. */
  major: number;
  /** Lines: degrees; 0 = horizontal, 45 = rising to the right, 90 = vertical. */
  angle: number;
  /** Where it fades out: keep the centre, the top or the bottom. */
  fade: PatternFade;
  motion: PatternMotion;
  /** Drift and sweep. */
  direction: PatternDirection;
  /** Drift: pixels per second. */
  speed: number;
  /** Breathe, wave and sweep: seconds per cycle. */
  every: number;
  /** Breathe, wave and sweep: how much brighter (1 = default). */
  strength: number;
}

export interface Project {
  name: string;
  width: number;
  height: number;
  background: string;
  /** The colour theme and its overrides; dark when absent. */
  theme?: ThemeSpec;
  /** The project's font; the theme's when absent. */
  font?: FontName;
  /** Drawn over the background colour; none when absent. */
  pattern?: Pattern;
  /** Sounds on the timeline; none when absent. */
  sounds?: SoundClip[];
  /** The story's steps, in order; none when absent. */
  steps?: Step[];
  /** How step captions look; the defaults when absent. */
  captions?: CaptionStyle;
  duration: number;
  /** Paint order: last item is drawn on top. */
  items: Item[];
}
