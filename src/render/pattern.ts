import type { Pattern, PatternDirection, Point } from '../model/types';

/** One piece of a background pattern, with its own brightness (0–1). */
export type Mark =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; alpha: number }
  | { kind: 'dot'; x: number; y: number; r: number; alpha: number }
  | { kind: 'arc'; x: number; y: number; r: number; from: number; to: number; alpha: number };

/** What painting needs from a 2D canvas context (Konva hands its native one to a shape's sceneFunc). */
export type PatternPainter = Pick<CanvasRenderingContext2D, 'save' | 'restore' | 'beginPath' | 'moveTo' | 'lineTo' | 'arc' | 'stroke' | 'fill'> & {
  globalAlpha: number;
  strokeStyle: CanvasRenderingContext2D['strokeStyle'];
  fillStyle: CanvasRenderingContext2D['fillStyle'];
  lineWidth: number;
  lineCap: CanvasLineCap;
};

const S = Math.SQRT1_2;
const DIRECTIONS: Record<PatternDirection, Point> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
  'up-left': [-S, -S],
  'up-right': [S, -S],
  'down-left': [-S, S],
  'down-right': [S, S],
};
/** The longest piece a line or ring is split into when its brightness varies along it. */
const PIECE = 32;
const MAJOR_BOOST = 2.2;
const MIN_ALPHA = 0.004;
/** How many band widths off the canvas a wave or sweep starts and ends (its boost there is exp(−9)). */
const EDGE = 3;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smoothstep = (a: number, b: number, v: number) => {
  const x = clamp01((v - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const mod = (v: number, m: number) => ((v % m) + m) % m;
/** Cosine and sine without the 6e-17 leftovers, so 90° lines are exactly vertical. */
const snap = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v);

/** Whether brightness varies across the canvas, so lines and rings are split into short pieces. */
const splitsAcross = (p: Pattern) => p.fade !== 'none' || p.motion === 'wave' || p.motion === 'sweep';

/** How much of the pattern shows at (x, y): 1 everywhere, or fading away from the centre, the top or the bottom. */
export function fadeAt(p: Pattern, x: number, y: number, w: number, h: number): number {
  switch (p.fade) {
    case 'center':
      return 1 - smoothstep(0.3, 1.05, Math.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2)));
    case 'top':
      return 1 - smoothstep(0.05, 0.85, y / h);
    case 'bottom':
      return 1 - smoothstep(0.05, 0.85, 1 - y / h);
    default:
      return 1;
  }
}

/** The motion's brightness factor at (x, y) and time t, and how much dots and plus marks grow there. */
export function motionAt(p: Pattern, x: number, y: number, w: number, h: number, t: number): { alpha: number; grow: number } {
  const k = p.strength;
  const phase = mod(t, p.every) / p.every;
  let boost: number;
  if (p.motion === 'breathe') return { alpha: 1 + 0.8 * k * Math.sin(Math.PI * phase) ** 2, grow: 1 };
  // Each cycle's band starts and ends EDGE band-widths away from the canvas, so a new cycle begins without a jump.
  if (p.motion === 'wave') {
    const band = Math.max(90, 1.5 * p.spacing);
    const front = -EDGE * band + phase * (Math.hypot(w, h) / 2 + 2 * EDGE * band);
    boost = Math.exp(-(((Math.hypot(x - w / 2, y - h / 2) - front) / band) ** 2));
  } else if (p.motion === 'sweep') {
    const [ux, uy] = DIRECTIONS[p.direction];
    const band = Math.max(120, 2 * p.spacing);
    const corners = [0, w * ux, h * uy, w * ux + h * uy];
    const lo = Math.min(...corners);
    const hi = Math.max(...corners);
    const at = lo - EDGE * band + phase * (hi - lo + 2 * EDGE * band);
    boost = Math.exp(-(((x * ux + y * uy - at) / band) ** 2));
  } else return { alpha: 1, grow: 1 };
  return { alpha: 1 + 2.5 * k * boost, grow: 1 + 0.5 * k * boost };
}

/** Parallel lines with direction angle `deg` (screen degrees, y down), `gap` apart, shifted by `offset`, clipped to the box. */
function family(deg: number, gap: number, offset: Point, box: [number, number, number, number]): { a: Point; b: Point; k: number }[] {
  const rad = (deg * Math.PI) / 180;
  const dir: Point = [snap(Math.cos(rad)), snap(Math.sin(rad))];
  const normal: Point = [-dir[1], dir[0]];
  const [x0, y0, x1, y1] = box;
  const along = [x0 * normal[0] + y0 * normal[1], x1 * normal[0] + y0 * normal[1], x0 * normal[0] + y1 * normal[1], x1 * normal[0] + y1 * normal[1]];
  const base = offset[0] * normal[0] + offset[1] * normal[1];
  const out: { a: Point; b: Point; k: number }[] = [];
  for (let k = Math.ceil((Math.min(...along) - base) / gap); k <= Math.floor((Math.max(...along) - base) / gap); k++) {
    const c = base + k * gap;
    const origin: Point = [c * normal[0], c * normal[1]];
    // Where the line enters and leaves the box, as distances along its direction.
    let lo = -Infinity;
    let hi = Infinity;
    for (const [o, d, min, max] of [
      [origin[0], dir[0], x0, x1],
      [origin[1], dir[1], y0, y1],
    ]) {
      if (d === 0) {
        if (o < min || o > max) lo = Infinity;
        continue;
      }
      const s0 = (min - o) / d;
      const s1 = (max - o) / d;
      lo = Math.max(lo, Math.min(s0, s1));
      hi = Math.min(hi, Math.max(s0, s1));
    }
    if (hi - lo < 1e-9) continue;
    out.push({ a: [origin[0] + lo * dir[0], origin[1] + lo * dir[1]], b: [origin[0] + hi * dir[0], origin[1] + hi * dir[1]], k });
  }
  return out;
}

/** Integer steps i with start + i·step inside [min, max]. */
function steps(min: number, max: number, start: number, step: number): number[] {
  const out: number[] = [];
  for (let i = Math.ceil((min - start) / step); i <= Math.floor((max - start) / step); i++) out.push(i);
  return out;
}

/**
 * The pieces of a background pattern at time `t` on a `width` × `height` canvas: whole lines (or short pieces when
 * the brightness varies across the canvas), dots and ring arcs, each with its brightness. Drift moves the lattice
 * continuously (it is never wrapped), so lines keep their index and the motion has no jumps.
 */
export function patternMarks(p: Pattern, width: number, height: number, t: number): Mark[] {
  const marks: Mark[] = [];
  const s = p.spacing;
  const varies = splitsAcross(p);
  const [ux, uy] = DIRECTIONS[p.direction];
  const travel = p.motion === 'drift' ? p.speed * t : 0;
  const offset: Point = p.type === 'rings' ? [0, 0] : [ux * travel, uy * travel];
  const brightness = (x: number, y: number, major = false) => {
    const motion = motionAt(p, x, y, width, height, t);
    return { alpha: clamp01(p.opacity * fadeAt(p, x, y, width, height) * motion.alpha * (major ? MAJOR_BOOST : 1)), grow: motion.grow };
  };
  const addLine = (a: Point, b: Point, major = false) => {
    const pieces = varies ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / PIECE)) : 1;
    for (let i = 0; i < pieces; i++) {
      const x1 = a[0] + ((b[0] - a[0]) * i) / pieces;
      const y1 = a[1] + ((b[1] - a[1]) * i) / pieces;
      const x2 = a[0] + ((b[0] - a[0]) * (i + 1)) / pieces;
      const y2 = a[1] + ((b[1] - a[1]) * (i + 1)) / pieces;
      const { alpha } = brightness((x1 + x2) / 2, (y1 + y2) / 2, major);
      if (alpha >= MIN_ALPHA) marks.push({ kind: 'line', x1, y1, x2, y2, alpha });
    }
  };
  const pad = p.size;
  const box: [number, number, number, number] = [-pad, -pad, width + pad, height + pad];
  const lineFamilies = (angles: number[], gap: number, majorEvery = 0) => {
    for (const deg of angles) {
      for (const { a, b, k } of family(deg, gap, offset, box)) addLine(a, b, majorEvery > 0 && mod(k, majorEvery) === 0);
    }
  };

  switch (p.type) {
    case 'grid':
      lineFamilies([0, 90], s, p.major);
      break;
    case 'lines':
      lineFamilies([-p.angle], s);
      break;
    case 'isometric':
      lineFamilies([0, 60, 120], (s * Math.sqrt(3)) / 2);
      break;
    case 'dots':
    case 'plus': {
      const arm = Math.max(4, 3 * p.size);
      for (const i of steps(-s, width + s, offset[0], s)) {
        for (const j of steps(-s, height + s, offset[1], s)) {
          const x = offset[0] + i * s;
          const y = offset[1] + j * s;
          const { alpha, grow } = brightness(x, y);
          if (alpha < MIN_ALPHA) continue;
          if (p.type === 'dots') marks.push({ kind: 'dot', x, y, r: p.size * grow, alpha });
          else {
            const reach = arm * grow;
            marks.push({ kind: 'line', x1: x - reach, y1: y, x2: x + reach, y2: y, alpha });
            marks.push({ kind: 'line', x1: x, y1: y - reach, x2: x, y2: y + reach, alpha });
          }
        }
      }
      break;
    }
    case 'hexagons': {
      // Pointy-top hexagons with side r. Each draws its upper-left, upper-right and right edges, so shared edges appear once.
      const r = s;
      const across = Math.sqrt(3) * r;
      const rowGap = 1.5 * r;
      for (const j of steps(-r - rowGap, height + r + rowGap, offset[1], rowGap)) {
        const shift = mod(j, 2) === 1 ? across / 2 : 0;
        for (const i of steps(-across, width + across, offset[0] + shift, across)) {
          const cx = offset[0] + shift + i * across;
          const cy = offset[1] + j * rowGap;
          const top: Point = [cx, cy - r];
          const upperLeft: Point = [cx - across / 2, cy - r / 2];
          const upperRight: Point = [cx + across / 2, cy - r / 2];
          const lowerRight: Point = [cx + across / 2, cy + r / 2];
          addLine(upperLeft, top);
          addLine(top, upperRight);
          addLine(upperRight, lowerRight);
        }
      }
      break;
    }
    case 'rings': {
      // Circles around the centre; drift makes them spread outward, whatever the direction.
      const cx = width / 2;
      const cy = height / 2;
      const reach = Math.hypot(width, height) / 2 + s;
      for (let radius = mod(travel, s); radius <= reach; radius += s) {
        if (radius < 1) continue;
        const pieces = varies ? Math.max(8, Math.ceil((2 * Math.PI * radius) / PIECE)) : 1;
        for (let i = 0; i < pieces; i++) {
          const from = (2 * Math.PI * i) / pieces;
          const to = (2 * Math.PI * (i + 1)) / pieces;
          const mid = (from + to) / 2;
          const { alpha } = brightness(cx + radius * Math.cos(mid), cy + radius * Math.sin(mid));
          if (alpha >= MIN_ALPHA) marks.push({ kind: 'arc', x: cx, y: cy, r: radius, from, to, alpha });
        }
      }
      break;
    }
  }
  return marks;
}

/** Draws marks in the pattern's colour: one path per brightness, stroked for lines and arcs and filled for dots. */
export function paintPattern(ctx: PatternPainter, p: Pattern, marks: Mark[]): void {
  const groups = new Map<number, Mark[]>();
  for (const mark of marks) {
    const key = Math.round(mark.alpha * 256);
    const group = groups.get(key);
    if (group) group.push(mark);
    else groups.set(key, [mark]);
  }
  ctx.save();
  ctx.strokeStyle = p.color;
  ctx.fillStyle = p.color;
  ctx.lineWidth = p.size;
  // Neighbouring pieces of a split line can differ in brightness and are stroked separately: round ends would
  // overlap at each joint and paint a bright bead there, so pieces meet with flat ends.
  ctx.lineCap = splitsAcross(p) ? 'butt' : 'round';
  for (const group of groups.values()) {
    ctx.globalAlpha = group[0].alpha;
    let strokes = false;
    let fills = false;
    ctx.beginPath();
    for (const m of group) {
      if (m.kind === 'line') {
        ctx.moveTo(m.x1, m.y1);
        ctx.lineTo(m.x2, m.y2);
        strokes = true;
      } else if (m.kind === 'arc') {
        ctx.moveTo(m.x + m.r * Math.cos(m.from), m.y + m.r * Math.sin(m.from));
        ctx.arc(m.x, m.y, m.r, m.from, m.to);
        strokes = true;
      }
    }
    if (strokes) ctx.stroke();
    ctx.beginPath();
    for (const m of group) {
      if (m.kind !== 'dot') continue;
      ctx.moveTo(m.x + m.r, m.y);
      ctx.arc(m.x, m.y, m.r, 0, 2 * Math.PI);
      fills = true;
    }
    if (fills) ctx.fill();
  }
  ctx.restore();
}

/**
 * A Konva shape config that paints the project's pattern at time `t` on the native canvas context.
 * The editor and the exporter both use it, so the video matches the editor. It never takes clicks.
 * `opacity` dims it under a spotlight.
 */
export function patternShapeConfig(project: { width: number; height: number; pattern?: Pattern }, t: number, opacity = 1) {
  const { pattern, width, height } = project;
  return {
    listening: false,
    opacity,
    sceneFunc: (context: { _context: PatternPainter }) => {
      if (pattern) paintPattern(context._context, pattern, patternMarks(pattern, width, height, t));
    },
  };
}
