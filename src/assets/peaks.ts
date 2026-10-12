export const PEAKS_PER_SECOND = 50;

/** The waveform: the loudest sample in each 1/perSecond of a second, across channels, 0–1 in hundredths. */
export function peaksOf(channels: readonly Float32Array[], sampleRate: number, perSecond = PEAKS_PER_SECOND): number[] {
  const length = channels[0]?.length ?? 0;
  const window = Math.max(1, Math.round(sampleRate / perSecond));
  const peaks: number[] = [];
  for (let start = 0; start < length; start += window) {
    let max = 0;
    const end = Math.min(length, start + window);
    for (const channel of channels) for (let i = start; i < end; i++) max = Math.max(max, Math.abs(channel[i]));
    peaks.push(Math.round(Math.min(1, max) * 100) / 100);
  }
  return peaks;
}
