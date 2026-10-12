/** Gain over video time: [time, gain] points in time order, linear between them, held before the first and after the last. */
export type Envelope = [number, number][];

export function envelopeAt(envelope: Envelope, t: number): number {
  if (!envelope.length) return 1;
  if (t <= envelope[0][0]) return envelope[0][1];
  for (let i = 1; i < envelope.length; i++) {
    const [t1, v1] = envelope[i];
    if (t <= t1) {
      const [t0, v0] = envelope[i - 1];
      return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return envelope[envelope.length - 1][1];
}

/** The product of two envelopes, taken at the points of both. */
export function multiplyEnvelopes(a: Envelope, b: Envelope): Envelope {
  const times = [...new Set([...a, ...b].map(([t]) => t))].sort((x, y) => x - y);
  return times.map((t) => [t, envelopeAt(a, t) * envelopeAt(b, t)]);
}
