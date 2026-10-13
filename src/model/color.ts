/** Channels 0–255 and alpha 0–1. */
export type Rgba = [number, number, number, number];

const HEX6 = /^#([0-9a-f]{6})$/i;
const HEX3 = /^#([0-9a-f]{3})$/i;
const RGBA = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i;

/** Reads "#rrggbb", "#rgb", "rgb(…)", "rgba(…)" or "transparent" (black at alpha 0); anything else is undefined. */
export function parseColor(color: string): Rgba | undefined {
  const text = color.trim();
  if (text === 'transparent' || text === 'none') return [0, 0, 0, 0];
  const six = HEX6.exec(text);
  if (six) {
    const n = parseInt(six[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const three = HEX3.exec(text);
  if (three) {
    const [r, g, b] = [...three[1]].map((c) => parseInt(c + c, 16));
    return [r, g, b, 1];
  }
  const rgba = RGBA.exec(text);
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), rgba[4] === undefined ? 1 : Number(rgba[4])];
  return undefined;
}

const hex2 = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0');

/**
 * The colour `p` (0–1) of the way from `a` to `b`: "#rrggbb" while opaque, "rgba(…)" while partly see-through.
 * Transparent takes the other colour's hue at alpha 0, so fading in or out doesn't pass through black.
 */
export function mixColor(a: string, b: string, p: number): string {
  if (p <= 0) return a;
  if (p >= 1) return b;
  const from = parseColor(a);
  const to = parseColor(b);
  if (!from || !to) return p < 0.5 ? a : b;
  const x: Rgba = from[3] === 0 ? [to[0], to[1], to[2], 0] : from;
  const y: Rgba = to[3] === 0 ? [x[0], x[1], x[2], 0] : to;
  const mix = (i: number) => x[i] + (y[i] - x[i]) * p;
  const alpha = Math.round(mix(3) * 1000) / 1000;
  if (alpha >= 1) return `#${hex2(mix(0))}${hex2(mix(1))}${hex2(mix(2))}`;
  return `rgba(${Math.round(mix(0))}, ${Math.round(mix(1))}, ${Math.round(mix(2))}, ${alpha})`;
}
