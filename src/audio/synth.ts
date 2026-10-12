/** Sounds made in code: the same samples every time (fixed seeds), with no files and no Web Audio, so they test in Node. */
export const SYNTH_RATE = 48000;

export interface Samples {
  sampleRate: number;
  /** One array per channel. */
  channels: Float32Array<ArrayBuffer>[];
}

/** Seeded random numbers from −1 to 1 (mulberry32). */
function noise(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  };
}

/** Noise through a band-pass filter whose centre is `centre(p)` Hz (p = 0…1 through the sound), at level `level(p)`. */
function filteredNoise(seconds: number, seed: number, centre: (p: number) => number, q: number, level: (p: number) => number): Float32Array<ArrayBuffer> {
  const n = Math.round(seconds * SYNTH_RATE);
  const out = new Float32Array(n);
  const random = noise(seed);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  let b0 = 0;
  let b2 = 0;
  let a1 = 0;
  let a2 = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    if (i % 32 === 0) {
      // A band-pass biquad (0 dB peak), recomputed every 32 samples as the centre moves.
      const w = (2 * Math.PI * Math.min(centre(p), SYNTH_RATE * 0.45)) / SYNTH_RATE;
      const alpha = Math.sin(w) / (2 * q);
      const a0 = 1 + alpha;
      b0 = alpha / a0;
      b2 = -alpha / a0;
      a1 = (-2 * Math.cos(w)) / a0;
      a2 = (1 - alpha) / a0;
    }
    const x = random();
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] = y * level(p);
  }
  return out;
}

/** Scales the loudest sample to `peak` and fades the first and last 4 ms, so it never clicks. */
function finish(samples: Float32Array<ArrayBuffer>, peak = 0.89): Samples {
  let max = 0;
  for (const s of samples) max = Math.max(max, Math.abs(s));
  const k = max > 0 ? peak / max : 0;
  const edge = Math.max(1, Math.min(Math.round(0.004 * SYNTH_RATE), Math.floor(samples.length / 2)));
  for (let i = 0; i < samples.length; i++) samples[i] *= k * Math.min(1, i / edge, (samples.length - 1 - i) / edge);
  return { sampleRate: SYNTH_RATE, channels: [samples] };
}

/** Rises (sine-shaped) until `top`, then falls to 0. */
const swell = (top: number) => (p: number) =>
  p < top ? Math.sin((p / top) * (Math.PI / 2)) ** 2 : Math.cos(((p - top) / (1 - top)) * (Math.PI / 2)) ** 2;
/** From `from` to `to` Hz, evenly in pitch. */
const sweep = (from: number, to: number) => (p: number) => from * (to / from) ** p;
/** Up from `low` to `high` until `top`, then back down. */
const arc = (low: number, high: number, top: number) => (p: number) => (p < top ? sweep(low, high)(p / top) : sweep(high, low)((p - top) / (1 - top)));

const whoosh = () => finish(filteredNoise(0.6, 11, arc(350, 2600, 0.45), 1.2, swell(0.45)));
const swoosh = () => finish(filteredNoise(0.35, 23, sweep(900, 5200), 1.6, swell(0.25)));

/** Air rising in pitch with a rising sawtooth under it, louder towards the end. */
function riser(seconds: number): Samples {
  const air = filteredNoise(seconds, 37, sweep(220, 6000), 2.2, (p) => p ** 2);
  let phase = 0;
  for (let i = 0; i < air.length; i++) {
    const p = i / air.length;
    phase = (phase + (110 * 8 ** p) / SYNTH_RATE) % 1;
    air[i] += 0.12 * (2 * phase - 1) * p ** 2;
  }
  return finish(air);
}

/** Bell-like notes: a sine with two overtones, a 5 ms attack and an exponential decay. */
function bell(notes: { hz: number; at: number }[], seconds: number, decay: number): Samples {
  const out = new Float32Array(Math.round(seconds * SYNTH_RATE));
  for (const { hz, at } of notes) {
    for (let i = Math.round(at * SYNTH_RATE); i < out.length; i++) {
      const t = i / SYNTH_RATE - at;
      const envelope = Math.min(1, t / 0.005) * Math.exp(-t / decay);
      const w = 2 * Math.PI * hz * t;
      out[i] += envelope * (Math.sin(w) + 0.3 * Math.sin(2 * w) + 0.1 * Math.sin(3 * w));
    }
  }
  return finish(out, 0.8);
}

export const SYNTHS: Record<string, () => Samples> = {
  whoosh,
  swoosh,
  riser: () => riser(2),
  'riser-long': () => riser(4),
  ding: () => bell([{ hz: 1318.5, at: 0 }], 1.2, 0.35),
  chime: () => bell([{ hz: 1046.5, at: 0 }, { hz: 1568, at: 0.12 }], 1.6, 0.5),
};

export function synthesize(name: string): Samples | undefined {
  return SYNTHS[name]?.();
}
