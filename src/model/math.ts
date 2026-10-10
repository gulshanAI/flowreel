export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

// + 0 turns -0 into 0, so rounded values never print as "-0".
export const round2 = (value: number): number => Math.round(value * 100) / 100 + 0;
