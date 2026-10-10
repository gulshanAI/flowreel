export type ItemType = 'rect' | 'circle' | 'line' | 'arrow' | 'text' | 'icon';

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

export interface Connection {
  from: string;
  to: string;
  route: Route;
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
  /** Lines and arrows only: drawn between two items and following them; the box fields are then unused. */
  connect?: Connection;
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
