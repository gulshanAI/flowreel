import type { Pattern } from '../model/types';
import {
  defaultDirection,
  defaultEvery,
  newPattern,
  PATTERN_ANGLE,
  PATTERN_SPEED,
  usesAngle,
  usesDirection,
  usesEvery,
  usesMajor,
  usesSpeed,
  usesStrength,
} from '../model/pattern';
import { round2 } from '../model/math';
import { DARK_THEME, type Theme } from '../model/theme';

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** Whether a pattern key means anything for this type and motion (`type`, the look and `fade` always do). */
export function patternKeyApplies(key: string, p: Pattern): boolean {
  switch (key) {
    case 'major':
      return usesMajor(p);
    case 'angle':
      return usesAngle(p);
    case 'speed':
      return usesSpeed(p);
    case 'direction':
      return usesDirection(p);
    case 'every':
      return usesEvery(p);
    case 'strength':
      return usesStrength(p);
    default:
      return true;
  }
}

/** A pattern as scene code: its type plus each value that differs from its default (in the theme) and applies to it. */
export function patternFields(p: Pattern, theme: Theme = DARK_THEME): Record<string, unknown> {
  const d = newPattern(p.type);
  const value: Record<string, unknown> = { type: p.type };
  if (p.color !== theme.patternColor) value.color = p.color === 'transparent' ? 'none' : p.color;
  if (round3(p.opacity) !== d.opacity) value.opacity = round3(p.opacity);
  if (round2(p.spacing) !== d.spacing) value.spacing = round2(p.spacing);
  if (round2(p.size) !== d.size) value.size = round2(p.size);
  if (usesMajor(p) && p.major !== 0) value.major = p.major;
  if (usesAngle(p) && round2(p.angle) !== PATTERN_ANGLE) value.angle = round2(p.angle);
  if (p.fade !== 'none') value.fade = p.fade;
  if (p.motion !== 'none') value.motion = p.motion;
  if (usesDirection(p) && p.direction !== defaultDirection(p.motion)) value.direction = p.direction;
  if (usesSpeed(p) && round2(p.speed) !== PATTERN_SPEED) value.speed = round2(p.speed);
  if (usesEvery(p) && round2(p.every) !== defaultEvery(p.motion)) value.every = `${round2(p.every)}s`;
  if (usesStrength(p) && round2(p.strength) !== 1) value.strength = round2(p.strength);
  return value;
}

/** `pattern: dots` when nothing differs from the type's defaults, otherwise the mapping. */
export function patternValue(p: Pattern, theme: Theme = DARK_THEME): string | Record<string, unknown> {
  const fields = patternFields(p, theme);
  return Object.keys(fields).length === 1 ? p.type : fields;
}
