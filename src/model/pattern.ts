import type { Pattern, PatternDirection, PatternFade, PatternMotion, PatternType } from './types';

export const PATTERN_TYPES: readonly PatternType[] = ['grid', 'dots', 'lines', 'plus', 'isometric', 'hexagons', 'rings'];
export const PATTERN_MOTIONS: readonly PatternMotion[] = ['none', 'drift', 'breathe', 'wave', 'sweep'];
export const PATTERN_FADES: readonly PatternFade[] = ['none', 'center', 'top', 'bottom'];
export const PATTERN_DIRECTIONS: readonly PatternDirection[] = ['up', 'down', 'left', 'right', 'up-left', 'up-right', 'down-left', 'down-right'];

/** The look each type starts with: pixels between marks, line width (dot radius for dots) and opacity. */
export const PATTERN_DEFAULTS: Record<PatternType, { spacing: number; size: number; opacity: number }> = {
  grid: { spacing: 64, size: 1.5, opacity: 0.08 },
  dots: { spacing: 32, size: 2.5, opacity: 0.18 },
  lines: { spacing: 24, size: 1.5, opacity: 0.06 },
  plus: { spacing: 64, size: 2, opacity: 0.18 },
  isometric: { spacing: 64, size: 1.5, opacity: 0.07 },
  hexagons: { spacing: 48, size: 1.5, opacity: 0.08 },
  rings: { spacing: 96, size: 1.5, opacity: 0.08 },
};

export const PATTERN_LIMITS = {
  opacity: [0, 1],
  spacing: [16, 400],
  size: [0.5, 20],
  major: [0, 20],
  angle: [0, 180],
  speed: [1, 500],
  every: [0.5, 60],
  strength: [0.1, 5],
} as const;

export const PATTERN_COLOR = '#ffffff';
export const PATTERN_ANGLE = 45;
export const PATTERN_SPEED = 24;
const EVERY: Record<PatternMotion, number> = { none: 4, drift: 4, breathe: 4, wave: 3, sweep: 4 };

/** Seconds per cycle a motion starts with. */
export const defaultEvery = (motion: PatternMotion): number => EVERY[motion];
/** The way a motion starts out moving: sweeps scan downward, everything else drifts up. */
export const defaultDirection = (motion: PatternMotion): PatternDirection => (motion === 'sweep' ? 'down' : 'up');

/** Which settings matter: angle for lines, major for grids, and each motion's own timing. */
export const usesAngle = (p: Pick<Pattern, 'type'>) => p.type === 'lines';
export const usesMajor = (p: Pick<Pattern, 'type'>) => p.type === 'grid';
export const usesSpeed = (p: Pick<Pattern, 'motion'>) => p.motion === 'drift';
export const usesDirection = (p: Pick<Pattern, 'motion'>) => p.motion === 'drift' || p.motion === 'sweep';
export const usesEvery = (p: Pick<Pattern, 'motion'>) => p.motion === 'breathe' || p.motion === 'wave' || p.motion === 'sweep';
export const usesStrength = usesEvery;

export function newPattern(type: PatternType): Pattern {
  return {
    type,
    color: PATTERN_COLOR,
    ...PATTERN_DEFAULTS[type],
    major: 0,
    angle: PATTERN_ANGLE,
    fade: 'none',
    motion: 'none',
    direction: defaultDirection('none'),
    speed: PATTERN_SPEED,
    every: defaultEvery('none'),
    strength: 1,
  };
}

/** A new motion brings its own cycle and direction; speed and strength carry over. */
export const withMotion = (p: Pattern, motion: PatternMotion): Pattern => ({
  ...p,
  motion,
  every: defaultEvery(motion),
  direction: defaultDirection(motion),
});

/** A new type brings its own look; the colour, fade and motion carry over. */
export const withType = (p: Pattern, type: PatternType): Pattern => ({
  ...newPattern(type),
  color: p.color,
  fade: p.fade,
  motion: p.motion,
  direction: p.direction,
  speed: p.speed,
  every: p.every,
  strength: p.strength,
});
