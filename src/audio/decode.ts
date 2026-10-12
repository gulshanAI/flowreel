/** Every sound is decoded to, mixed at and exported at this rate. */
export const SAMPLE_RATE = 48000;

/** Mediabunny's demuxers are only fetched when needed (a file the browser can't decode, or a length check). */
const mediabunny = () => import('mediabunny');

let decoder: OfflineAudioContext | undefined;

export const channelsOf = (buffer: AudioBuffer): Float32Array[] =>
  Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));

/** Decodes a sound file to 48 kHz: the browser's decoder first, then Mediabunny's (e.g. a Chrome WebM recording in Safari). */
export async function decodeAudio(blob: Blob): Promise<AudioBuffer> {
  decoder ??= new OfflineAudioContext(2, 1, SAMPLE_RATE);
  try {
    return await decoder.decodeAudioData(await blob.arrayBuffer());
  } catch {
    return decodeWithMediabunny(blob);
  }
}

/** The sound's length in seconds from its headers, without decoding it; null when that can't be told. */
export async function probeDuration(blob: Blob): Promise<number | null> {
  try {
    const { ALL_FORMATS, BlobSource, Input } = await mediabunny();
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    try {
      const seconds = await input.computeDuration();
      return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
    } finally {
      input.dispose();
    }
  } catch {
    return null;
  }
}

async function decodeWithMediabunny(blob: Blob): Promise<AudioBuffer> {
  const { ALL_FORMATS, AudioBufferSink, BlobSource, Input } = await mediabunny();
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error('no audio');
    const pieces: AudioBuffer[] = [];
    for await (const { buffer } of new AudioBufferSink(track).buffers()) pieces.push(buffer);
    if (!pieces.length) throw new Error('no audio');
    const channels = pieces[0].numberOfChannels;
    const joined = new AudioBuffer({ numberOfChannels: channels, length: pieces.reduce((sum, piece) => sum + piece.length, 0), sampleRate: pieces[0].sampleRate });
    let offset = 0;
    for (const piece of pieces) {
      for (let c = 0; c < channels; c++) joined.copyToChannel(piece.getChannelData(Math.min(c, piece.numberOfChannels - 1)), c, offset);
      offset += piece.length;
    }
    return joined.sampleRate === SAMPLE_RATE ? joined : resample(joined);
  } finally {
    input.dispose();
  }
}

async function resample(buffer: AudioBuffer): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(buffer.numberOfChannels, Math.ceil(buffer.duration * SAMPLE_RATE), SAMPLE_RATE);
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.connect(context.destination);
  node.start();
  return context.startRendering();
}
