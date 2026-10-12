import { describe, expect, it } from 'vitest';
import type { Pattern, PatternType } from '../model/types';
import { newPattern, PATTERN_TYPES, withMotion } from '../model/pattern';
import { fadeAt, motionAt, paintPattern, patternMarks, patternShapeConfig, type Mark, type PatternPainter } from './pattern';

const W = 1080;
const H = 1920;
type Line = Extract<Mark, { kind: 'line' }>;
type Dot = Extract<Mark, { kind: 'dot' }>;
type Arc = Extract<Mark, { kind: 'arc' }>;
const lines = (marks: Mark[]) => marks.filter((m): m is Line => m.kind === 'line');
const dots = (marks: Mark[]) => marks.filter((m): m is Dot => m.kind === 'dot');
const arcs = (marks: Mark[]) => marks.filter((m): m is Arc => m.kind === 'arc');
const isHorizontal = (l: Line) => Math.abs(l.y1 - l.y2) < 1e-6;
const isVertical = (l: Line) => Math.abs(l.x1 - l.x2) < 1e-6;
const length = (l: Line) => Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
const unique = (values: number[]) => [...new Set(values.map((v) => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);
const pattern = (type: PatternType, over: Partial<Pattern> = {}): Pattern => ({ ...newPattern(type), ...over });
const mod = (v: number, m: number) => ((v % m) + m) % m;

describe('patternMarks', () => {
  it('draws a grid of whole lines one spacing apart, with brighter major lines', () => {
    const marks = lines(patternMarks(pattern('grid'), W, H, 0));
    expect(unique(marks.filter(isVertical).map((l) => l.x1))).toEqual(Array.from({ length: 17 }, (_, i) => i * 64));
    expect(unique(marks.filter(isHorizontal).map((l) => l.y1))).toEqual(Array.from({ length: 31 }, (_, i) => i * 64));
    expect(marks.every((l) => l.alpha === 0.08)).toBe(true);
    const vertical = marks.find((l) => isVertical(l) && l.x1 === 128)!;
    expect(length(vertical)).toBeGreaterThan(H);

    const major = lines(patternMarks(pattern('grid', { major: 4 }), W, H, 0));
    expect(major.find((l) => isVertical(l) && l.x1 === 256)!.alpha).toBeCloseTo(0.176);
    expect(major.find((l) => isVertical(l) && l.x1 === 192)!.alpha).toBeCloseTo(0.08);
    expect(major.find((l) => isHorizontal(l) && l.y1 === 0)!.alpha).toBeCloseTo(0.176);
  });

  it('places dots on a lattice around the canvas', () => {
    const marks = dots(patternMarks(pattern('dots'), W, H, 0));
    const at = (x: number, y: number) => marks.some((d) => Math.abs(d.x - x) < 1e-6 && Math.abs(d.y - y) < 1e-6);
    expect(at(0, 0) && at(32, 0) && at(32, 32) && at(1056, 1888)).toBe(true);
    expect(at(16, 16)).toBe(false);
    expect(marks.every((d) => d.r === 2.5 && d.x >= -32 && d.x <= W + 32 && d.y >= -32 && d.y <= H + 32)).toBe(true);
  });

  it('turns lines to their angle', () => {
    const flat = lines(patternMarks(pattern('lines', { angle: 0 }), W, H, 0));
    expect(flat.every(isHorizontal)).toBe(true);
    const ys = unique(flat.map((l) => l.y1));
    expect(ys[1] - ys[0]).toBeCloseTo(24);
    expect(lines(patternMarks(pattern('lines', { angle: 90 }), W, H, 0)).every(isVertical)).toBe(true);
    const diagonal = lines(patternMarks(pattern('lines'), W, H, 0));
    for (const l of diagonal) {
      const [dx, dy] = [(l.x2 - l.x1) / length(l), (l.y2 - l.y1) / length(l)];
      expect(Math.abs(dx * -Math.SQRT1_2 + dy * -Math.SQRT1_2)).toBeLessThan(1e-9);
    }
  });

  it('meets three families of isometric lines at the lattice points', () => {
    const marks = lines(patternMarks(pattern('isometric'), W, H, 0));
    const angleOf = (l: Line) => Math.round(mod((Math.atan2(l.y2 - l.y1, l.x2 - l.x1) * 180) / Math.PI, 180));
    expect(unique(marks.map(angleOf))).toEqual([0, 60, 120]);
    const point: [number, number] = [32, (64 * Math.sqrt(3)) / 2];
    const through = (l: Line) => Math.abs((l.x2 - l.x1) * (point[1] - l.y1) - (l.y2 - l.y1) * (point[0] - l.x1)) / length(l) < 1e-6;
    for (const family of [0, 60, 120]) expect(marks.some((l) => angleOf(l) === family && through(l))).toBe(true);
  });

  it('draws each hexagon edge once', () => {
    const marks = lines(patternMarks(pattern('hexagons'), W, H, 0));
    const key = (l: Line) => {
      const a = `${Math.round(l.x1)},${Math.round(l.y1)}`;
      const b = `${Math.round(l.x2)},${Math.round(l.y2)}`;
      return a < b ? `${a}|${b}` : `${b}|${a}`;
    };
    expect(marks.length).toBeGreaterThan(300);
    expect(new Set(marks.map(key)).size).toBe(marks.length);
    expect(marks.every((l) => Math.abs(length(l) - 48) < 1e-6)).toBe(true);
  });

  it('draws rings around the centre one spacing apart, drifting outward', () => {
    const still = arcs(patternMarks(pattern('rings'), W, H, 0));
    expect(still.every((a) => a.x === W / 2 && a.y === H / 2 && a.to - a.from === 2 * Math.PI)).toBe(true);
    const radii = unique(still.map((a) => a.r));
    expect(radii.slice(0, 3)).toEqual([96, 192, 288]);
    expect(radii.at(-1)).toBeGreaterThan(Math.hypot(W, H) / 2);
    const drifting = arcs(patternMarks(withMotion(pattern('rings'), 'drift'), W, H, 1));
    expect(Math.min(...drifting.map((a) => a.r))).toBeCloseTo(24);
  });

  it('drifts smoothly in its direction and lines up again after one spacing', () => {
    const drift = withMotion(pattern('grid'), 'drift');
    const ys = (t: number) => unique(lines(patternMarks(drift, W, H, t)).filter(isHorizontal).map((l) => l.y1));
    for (const y of ys(0.1)) expect(Math.min(mod(y + 2.4, 64), 64 - mod(y + 2.4, 64))).toBeLessThan(1e-6);
    const aligned = ys(64 / 24).filter((y) => y >= 0 && y <= H);
    expect(aligned).toEqual(ys(0).filter((y) => y >= 0 && y <= H));

    const left = { ...drift, direction: 'left' as const };
    const xs = unique(lines(patternMarks(left, W, H, 0.5)).filter(isVertical).map((l) => l.x1));
    expect(Math.min(mod(xs[0] + 12, 64), 64 - mod(xs[0] + 12, 64))).toBeLessThan(1e-6);

    const fast = { ...drift, speed: 500 };
    const late = unique(lines(patternMarks(fast, W, H, 120)).filter(isHorizontal).map((l) => l.y1));
    expect(late[0]).toBeLessThanOrEqual(64);
    expect(late.at(-1)).toBeGreaterThanOrEqual(H - 64);
    for (let i = 1; i < late.length; i++) expect(late[i] - late[i - 1]).toBeCloseTo(64);
  });

  it('splits lines into short pieces only when brightness varies across the canvas', () => {
    const faded = lines(patternMarks(pattern('grid', { fade: 'center' }), W, H, 0));
    expect(Math.max(...faded.map(length))).toBeLessThanOrEqual(32 + 1e-6);
    const waved = lines(patternMarks(withMotion(pattern('grid'), 'wave'), W, H, 1));
    expect(Math.max(...waved.map(length))).toBeLessThanOrEqual(32 + 1e-6);
    const ringPieces = arcs(patternMarks(pattern('rings', { fade: 'top' }), W, H, 0));
    expect(ringPieces.every((a) => (a.to - a.from) * a.r <= 32 + 1e-6)).toBe(true);
  });

  it('clamps brightness to 1 and drops marks too faint to see', () => {
    const loud = patternMarks({ ...withMotion(pattern('dots', { opacity: 0.9 }), 'wave'), strength: 5 }, W, H, 1);
    expect(Math.max(...loud.map((m) => m.alpha))).toBe(1);
    const faint = patternMarks(pattern('dots', { opacity: 0.01, fade: 'center' }), W, H, 0);
    expect(faint.every((m) => m.alpha >= 0.004)).toBe(true);
    expect(faint.length).toBeLessThan(patternMarks(pattern('dots', { opacity: 0.01 }), W, H, 0).length);
  });

  it('grows dots as the wave passes them', () => {
    const wave = withMotion(pattern('dots'), 'wave');
    const marks = dots(patternMarks(wave, W, H, 1.5));
    const biggest = marks.reduce((a, b) => (b.r > a.r ? b : a));
    expect(biggest.r).toBeGreaterThan(2.5 * 1.4);
    const R = Math.hypot(W, H) / 4;
    expect(Math.abs(Math.hypot(biggest.x - W / 2, biggest.y - H / 2) - R)).toBeLessThan(40);
  });

  it.each(PATTERN_TYPES)('keeps %s marks near the canvas', (type) => {
    for (const m of patternMarks(pattern(type), W, H, 0)) {
      if (m.kind === 'line') expect(Math.min(m.x1, m.x2) >= -500 && Math.max(m.x1, m.x2) <= W + 500 && Math.min(m.y1, m.y2) >= -500 && Math.max(m.y1, m.y2) <= H + 500).toBe(true);
      else expect(Math.abs(m.x - W / 2) <= W / 2 + 500 && Math.abs(m.y - H / 2) <= H / 2 + 500).toBe(true);
    }
  });
});

describe('brightness', () => {
  it('fades out from the centre, the top or the bottom', () => {
    const center = pattern('grid', { fade: 'center' });
    expect(fadeAt(center, W / 2, H / 2, W, H)).toBe(1);
    expect(fadeAt(center, 0, 0, W, H)).toBeLessThan(0.05);
    const top = pattern('grid', { fade: 'top' });
    expect(fadeAt(top, 500, 0, W, H)).toBe(1);
    expect(fadeAt(top, 500, H, W, H)).toBe(0);
    const bottom = pattern('grid', { fade: 'bottom' });
    expect(fadeAt(bottom, 500, H, W, H)).toBe(1);
    expect(fadeAt(bottom, 500, H * 0.3, W, H)).toBeCloseTo(fadeAt(top, 500, H * 0.7, W, H));
    expect(fadeAt(pattern('grid'), 0, 0, W, H)).toBe(1);
  });

  it('breathes brighter and back once per cycle', () => {
    const breathe = withMotion(pattern('grid'), 'breathe');
    expect(motionAt(breathe, 0, 0, W, H, 0).alpha).toBeCloseTo(1);
    expect(motionAt(breathe, 0, 0, W, H, 2).alpha).toBeCloseTo(1.8);
    expect(motionAt(breathe, 0, 0, W, H, 4).alpha).toBeCloseTo(1);
    expect(motionAt({ ...breathe, strength: 2 }, 0, 0, W, H, 2).alpha).toBeCloseTo(2.6);
  });

  it('brightens a ring that spreads from the centre in a wave', () => {
    const wave = withMotion(pattern('dots'), 'wave');
    const R = Math.hypot(W, H) / 4;
    const front = motionAt(wave, W / 2 + R, H / 2, W, H, 1.5);
    const behind = motionAt(wave, W / 2 + R - 3 * 90, H / 2, W, H, 1.5);
    expect(front.alpha).toBeCloseTo(3.5);
    expect(front.grow).toBeCloseTo(1.5);
    expect(behind.alpha).toBeLessThan(1.01);
  });

  it.each(['wave', 'sweep'] as const)('starts each %s cycle off the canvas, so the brightness never jumps when it repeats', (motion) => {
    const p = { ...withMotion(pattern('grid'), motion), strength: 5 };
    const points: [number, number][] = [[W / 2, H / 2], [0, 0], [W, H], [0, H / 2], [W / 2, 0], [W / 2, H], [W, 0]];
    for (const [x, y] of points) {
      const end = motionAt(p, x, y, W, H, p.every - 1e-6).alpha;
      const start = motionAt(p, x, y, W, H, 0).alpha;
      expect(Math.abs(end - start)).toBeLessThan(0.01);
      expect(start).toBeLessThan(1.01);
    }
  });

  it('sweeps a bright band across in its direction', () => {
    const sweep = withMotion(pattern('grid'), 'sweep');
    expect(motionAt(sweep, 300, H / 2, W, H, 2).alpha).toBeCloseTo(3.5);
    expect(motionAt(sweep, 300, 100, W, H, 2).alpha).toBeLessThan(1.01);
    const right = { ...sweep, direction: 'right' as const };
    expect(motionAt(right, W / 2, 50, W, H, 2).alpha).toBeCloseTo(3.5);
  });
});

describe('paintPattern', () => {
  const fakeContext = () => {
    const calls = { stroke: 0, fill: 0, alphas: [] as number[], caps: [] as string[] };
    const ctx = {
      globalAlpha: 1,
      strokeStyle: '',
      fillStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      save() {},
      restore() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      stroke() {
        calls.stroke++;
        calls.alphas.push(ctx.globalAlpha);
        calls.caps.push(ctx.lineCap);
      },
      fill() {
        calls.fill++;
      },
    };
    return { ctx: ctx as unknown as PatternPainter, calls, raw: ctx };
  };

  it('draws a pattern of one brightness in a single stroke', () => {
    const { ctx, calls, raw } = fakeContext();
    const grid = pattern('grid', { color: '#38bdf8' });
    paintPattern(ctx, grid, patternMarks(grid, W, H, 0));
    expect(calls).toMatchObject({ stroke: 1, fill: 0 });
    expect(raw.strokeStyle).toBe('#38bdf8');
    expect(raw.lineWidth).toBe(1.5);
    expect(calls.alphas[0]).toBeCloseTo(0.08, 2);
  });

  it('rounds line ends, except on pieces of split lines, whose round ends would overlap and paint beads at each joint', () => {
    const paint = (p: Pattern, t = 0) => {
      const { ctx, calls } = fakeContext();
      paintPattern(ctx, p, patternMarks(p, W, H, t));
      return [...new Set(calls.caps)];
    };
    expect(paint(pattern('grid'))).toEqual(['round']);
    expect(paint(pattern('plus'))).toEqual(['round']);
    expect(paint(pattern('grid', { fade: 'center' }))).toEqual(['butt']);
    expect(paint(withMotion(pattern('rings'), 'wave'), 1)).toEqual(['butt']);
    expect(paint(withMotion(pattern('lines'), 'sweep'), 2)).toEqual(['butt']);
  });

  it('groups marks by brightness', () => {
    const { ctx, calls } = fakeContext();
    const faded = pattern('dots', { fade: 'center' });
    const marks = patternMarks(faded, W, H, 0);
    paintPattern(ctx, faded, marks);
    expect(calls.fill).toBe(new Set(marks.map((m) => Math.round(m.alpha * 256))).size);
    expect(calls.stroke).toBe(0);
  });
});

describe('patternShapeConfig', () => {
  it('dims the whole pattern through its opacity', () => {
    const project = { width: 400, height: 400, pattern: newPattern('dots') };
    expect(patternShapeConfig(project, 0).opacity).toBe(1);
    expect(patternShapeConfig(project, 0, 0.3).opacity).toBe(0.3);
  });
});
