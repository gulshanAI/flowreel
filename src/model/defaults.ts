import { themeOf } from './theme';
import type { AnimType, CaptionStyle, Easing, ItemType, Project } from './types';

export const SLIDE_OFFSET = 60;
export const POP_FROM = 0.6;
export const MIN_ITEM_LENGTH = 0.1;
export const DEFAULT_ITEM_LENGTH = 3;
/** Moves: the length a new move gets, the shortest one, how many an item takes, and the scale range. */
export const DEFAULT_MOVE_LENGTH = 0.6;
export const MIN_MOVE_LENGTH = 0.1;
export const MAX_MOVES = 50;
export const MOVE_SCALE: readonly [number, number] = [0.05, 20];
export const DEFAULT_MOVE_EASING: Easing = 'easeInOut';
/** Steps: how long one lasts by default, the shortest, how long its changes take by default, how many a story takes. */
export const DEFAULT_STEP_HOLD = 3;
export const MIN_STEP_HOLD = 0.2;
export const DEFAULT_STEP_TRANSITION = 0.8;
export const MAX_STEPS = 60;
/** Seconds a step caption takes to fade in and out. */
export const CAPTION_FADE = 0.3;

export const defaultCaptions = (project: Pick<Project, 'width' | 'height' | 'theme'>): CaptionStyle => {
  const { color, pill } = themeOf(project).captions;
  return { at: [project.width / 2, project.height - 200], fontSize: 40, color, pill };
};
export const CANVAS_MIN = 200;
export const CANVAS_MAX = 3840;
export const DURATION_MIN = 1;
export const DURATION_MAX = 120;

export const SIZE_PRESETS = [
  { label: '9:16 · 1080×1920', width: 1080, height: 1920 },
  { label: '16:9 · 1920×1080', width: 1920, height: 1080 },
  { label: '1:1 · 1080×1080', width: 1080, height: 1080 },
  { label: '4:5 · 1080×1350', width: 1080, height: 1350 },
];

export const PALETTE = {
  background: '#0b0b0c',
  card: '#161618',
  cardStroke: '#2c2c31',
  text: '#f4f4f5',
  pill: '#2e2e33',
  accent: '#f5a524',
};

/** Warning colours of a meter: fine, high (from 70 %), full (from 90 %). */
export const WARN_COLORS = { ok: '#22c55e', high: '#f5a524', full: '#ef4444' };

export const COMMON_ANIMS: AnimType[] = [
  'none',
  'fade',
  'slideUp',
  'slideDown',
  'slideLeft',
  'slideRight',
  'pop',
];

export const EASINGS: Easing[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'back', 'spring'];

export const ANIM_LABELS: Record<AnimType, string> = {
  none: 'None',
  fade: 'Fade',
  slideUp: 'Slide up',
  slideDown: 'Slide down',
  slideLeft: 'Slide left',
  slideRight: 'Slide right',
  pop: 'Pop',
  typewriter: 'Typewriter',
  draw: 'Draw',
};

export const EASING_LABELS: Record<Easing, string> = {
  linear: 'Linear',
  easeIn: 'Ease in',
  easeOut: 'Ease out',
  easeInOut: 'Ease in-out',
  back: 'Back (overshoot)',
  spring: 'Spring',
};

export function inAnimsFor(type: ItemType): AnimType[] {
  if (type === 'text') return [...COMMON_ANIMS, 'typewriter'];
  if (type === 'line' || type === 'arrow') return [...COMMON_ANIMS, 'draw'];
  return COMMON_ANIMS;
}

export function defaultProject(): Project {
  return {
    name: 'Untitled',
    width: 1080,
    height: 1920,
    background: PALETTE.background,
    duration: 10,
    items: [],
  };
}
