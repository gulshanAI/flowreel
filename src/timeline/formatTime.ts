const pad = (value: number) => String(value).padStart(2, '0');

export function formatTime(seconds: number): string {
  const hundredths = Math.round(Math.max(0, seconds) * 100);
  const minutes = Math.floor(hundredths / 6000);
  const secs = Math.floor((hundredths % 6000) / 100);
  return `${pad(minutes)}:${pad(secs)}.${pad(hundredths % 100)}`;
}

const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60];
const MIN_TICK_SPACING = 56;

/** Seconds between ruler ticks so labels stay at least MIN_TICK_SPACING px apart. */
export function tickStep(pixelsPerSecond: number): number {
  return STEPS.find((step) => step * pixelsPerSecond >= MIN_TICK_SPACING) ?? 120;
}
