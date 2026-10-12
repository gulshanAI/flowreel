import type { SoundEvent } from './plan';
import { envelopeAt } from './envelope';

/** What scheduling needs from an AudioContext or OfflineAudioContext (a small fake in tests). */
export type ScheduleContext = Pick<BaseAudioContext, 'createBufferSource' | 'createGain'>;

/** The chain every sound goes through, in the preview and the export: a gentle compressor so many sounds at once don't distort. */
export function masterChain(context: BaseAudioContext): AudioNode {
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.knee.value = 12;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.25;
  // The compressor's automatic makeup gain makes everything about 2.8 dB louder; take it back so 100 % is the source's level.
  const makeup = context.createGain();
  makeup.gain.value = 0.72;
  compressor.connect(makeup);
  makeup.connect(context.destination);
  return compressor;
}

/**
 * Starts every event still sounding at video time `from`, with `from` at context time `when`; one already under way
 * starts at once, part way through. Returns the started nodes, to stop them.
 */
export function scheduleInto(
  context: ScheduleContext,
  destination: AudioNode,
  events: readonly SoundEvent[],
  bufferOf: (event: SoundEvent) => AudioBuffer | undefined,
  from: number,
  when: number,
): AudioBufferSourceNode[] {
  const nodes: AudioBufferSourceNode[] = [];
  const clock = (t: number) => when + (t - from);
  for (const event of events) {
    const end = event.at + event.duration;
    if (end <= from) continue;
    const buffer = bufferOf(event);
    if (!buffer) continue;
    const start = Math.max(from, event.at);
    const node = context.createBufferSource();
    node.buffer = buffer;
    const gain = context.createGain();
    gain.gain.setValueAtTime(envelopeAt(event.gain, start), clock(start));
    for (const [t, value] of event.gain) if (t > start) gain.gain.linearRampToValueAtTime(value, clock(t));
    node.connect(gain);
    gain.connect(destination);
    node.start(clock(start), event.offset + (start - event.at), end - start);
    nodes.push(node);
  }
  return nodes;
}
