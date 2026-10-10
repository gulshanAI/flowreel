import type { MeterLevel } from './types';
import { WARN_COLORS } from './defaults';
import { clamp, round2 } from './math';
import { ease } from '../engine/easing';

export { defaultMeter, METER_LABEL_SIZE, meterLabel } from './createItem';

export const MAX_STEPS = 20;
export const LEVEL_HELP = 'use a level like 0% -> 90%, 0% -> 90% 4s, 72%, or steps like [1s 20%, 3s 55%]';

/** Green, then amber from 70 %, then red from 90 %. */
export const warnColor = (value: number): string => (value >= 90 ? WARN_COLORS.full : value >= 70 ? WARN_COLORS.high : WARN_COLORS.ok);

/** How full (0–100) `time` seconds after the meter finished appearing; `length` is how long it then stays fully on screen. */
export function levelAt(level: MeterLevel, time: number, length: number): number {
  const t = Math.max(0, time);
  if ('steps' in level) {
    const steps: [number, number][] = level.steps.length && level.steps[0][0] > 0 ? [[0, 0], ...level.steps] : level.steps;
    if (!steps.length) return 0;
    if (t <= steps[0][0]) return steps[0][1];
    for (let i = 1; i < steps.length; i++) {
      const [t0, v0] = steps[i - 1];
      const [t1, v1] = steps[i];
      if (t <= t1) return v0 + (v1 - v0) * ease('easeInOut', (t - t0) / (t1 - t0));
    }
    return steps[steps.length - 1][1];
  }
  const span = level.over ?? length;
  if (span <= 0) return level.to;
  return level.from + (level.to - level.from) * ease('easeInOut', clamp(t / span, 0, 1));
}

const NUMBER = String.raw`(\d*\.?\d+)`;
const SMOOTH = new RegExp(String.raw`^\s*${NUMBER}\s*%?\s*(?:->|→)\s*${NUMBER}\s*%?(?:\s+${NUMBER}\s*s)?\s*$`);
const CONSTANT = new RegExp(String.raw`^\s*${NUMBER}\s*%?\s*$`);
const STEP = new RegExp(String.raw`^\s*${NUMBER}\s*s\s+${NUMBER}\s*%?\s*$`);

type Parsed = MeterLevel | { error: string };

const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const shape = (value: unknown): Parsed => ({ error: `${LEVEL_HELP}, got ${JSON.stringify(value)}` });
const outOfRange = (...values: number[]) => values.some((v) => v < 0 || v > 100);
const RANGE = { error: 'levels must be between 0% and 100%' };

function smooth(from: number, to: number, over?: number): Parsed {
  if (outOfRange(from, to)) return RANGE;
  if (over !== undefined && round2(over) <= 0) return { error: 'the fill time must be more than 0s' };
  return smoothLevel(from, to, over);
}

/** A smooth level as scene code can hold it: hundredths, and no fill time that rounds to nothing. */
export function smoothLevel(from: number, to: number, over?: number): MeterLevel {
  const time = over === undefined ? 0 : round2(over);
  return time > 0 ? { from: round2(from), to: round2(to), over: time } : { from: round2(from), to: round2(to) };
}

function steps(items: unknown[]): Parsed {
  if (items.length < 1 || items.length > MAX_STEPS) return { error: `use 1 to ${MAX_STEPS} steps` };
  const out: [number, number][] = [];
  for (const item of items) {
    let step: [number, number] | undefined;
    if (Array.isArray(item) && item.length === 2 && item.every(isNum)) step = [item[0], item[1]];
    const match = typeof item === 'string' ? STEP.exec(item) : null;
    if (match) step = [Number(match[1]), Number(match[2])];
    if (!step) return shape(typeof item === 'string' ? item.trim() : item);
    step = [round2(step[0]), round2(step[1])];
    if (step[0] < 0) return { error: "step times can't be negative" };
    if (outOfRange(step[1])) return RANGE;
    if (out.length && step[0] <= out[out.length - 1][0]) return { error: 'step times must increase' };
    out.push(step);
  }
  return { steps: out };
}

/** Reads a level from scene code or the Properties panel. */
export function parseLevel(value: unknown): Parsed {
  if (isNum(value)) return smooth(value, value);
  if (Array.isArray(value)) return steps(value);
  if (typeof value !== 'string') return shape(value);
  const match = SMOOTH.exec(value);
  if (match) return smooth(Number(match[1]), Number(match[2]), match[3] === undefined ? undefined : Number(match[3]));
  const constant = CONSTANT.exec(value);
  if (constant) return smooth(Number(constant[1]), Number(constant[1]));
  if (/\ds\s/.test(value)) return steps(value.split(','));
  return shape(value);
}

/** A level as scene code writes it. */
export function levelText(level: MeterLevel): string | string[] {
  if ('steps' in level) return level.steps.map(([t, v]) => `${round2(t)}s ${round2(v)}%`);
  if (level.from === level.to && level.over === undefined) return `${round2(level.to)}%`;
  return `${round2(level.from)}% -> ${round2(level.to)}%${level.over === undefined ? '' : ` ${round2(level.over)}s`}`;
}

const near = (a: number, b: number) => Math.abs(a - b) <= 0.005;

export function sameLevel(a: MeterLevel, b: MeterLevel): boolean {
  if ('steps' in a || 'steps' in b) {
    if (!('steps' in a) || !('steps' in b) || a.steps.length !== b.steps.length) return false;
    return a.steps.every(([t, v], i) => near(t, b.steps[i][0]) && near(v, b.steps[i][1]));
  }
  if ((a.over === undefined) !== (b.over === undefined)) return false;
  return near(a.from, b.from) && near(a.to, b.to) && (a.over === undefined || near(a.over, b.over!));
}

/** Steps rounded to hundredths, keeping only times that still increase. */
function cleanSteps(steps: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [t, v] of steps) {
    const step: [number, number] = [Math.max(0, round2(t)), round2(v)];
    if (!out.length || step[0] > out[out.length - 1][0]) out.push(step);
  }
  return out;
}

/**
 * The same fill as steps. A smooth level without its own time fills over `length`, the time the meter
 * is fully on screen, so switching back with the same length restores it.
 */
export function toSteps(level: MeterLevel, length: number): MeterLevel {
  if ('steps' in level) return { steps: cleanSteps(level.steps) };
  const end = round2(level.over ?? length);
  return { steps: cleanSteps([[0, level.from], [end > 0 ? end : 1, level.to]]) };
}

/** The same fill as a smooth level, from the first value (or empty) to the last, over the steps' time. */
export function toSmooth(level: MeterLevel, length: number): MeterLevel {
  if (!('steps' in level)) return smoothLevel(level.from, level.to, level.over);
  const steps = cleanSteps(level.steps);
  const first = steps[0];
  const last = steps[steps.length - 1];
  const over = Math.abs(last[0] - round2(length)) < 0.005 ? undefined : last[0];
  return smoothLevel(first[0] === 0 ? first[1] : 0, last[1], over);
}
