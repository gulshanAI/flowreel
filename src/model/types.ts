export type ItemType = 'rect' | 'circle' | 'line' | 'arrow' | 'text' | 'icon' | 'meter';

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

export type Easing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'back';

export type Point = [number, number];
export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Anim {
  type: AnimType;
  duration: number;
  easing: Easing;
}

export type FontWeight = 400 | 500 | 600 | 700;

export interface TextProps {
  content: string;
  fontSize: number;
  fontWeight: FontWeight;
  color: string;
  align: 'left' | 'center' | 'right';
  pill: { enabled: boolean; color: string; padding: number };
}

export interface ItemStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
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
  /** Required for 'meter'. */
  meter?: Meter;
  /** Placed items only. */
  loop?: Loop;
  /** Lines and arrows: their ends and look (their box fields are unused). */
  link?: Link;
  start: number;
  end: number;
  animIn: Anim;
  animOut: Anim;
}

export interface Project {
  name: string;
  width: number;
  height: number;
  background: string;
  duration: number;
  /** Paint order: last item is drawn on top. */
  items: Item[];
}
