import { describe, expect, it } from 'vitest';
import { pickRecordingType, recordingStart } from './record';

describe('recording', () => {
  it('records WebM/Opus where supported, else MP4, else Ogg, else what the browser picks', () => {
    expect(pickRecordingType(() => true)).toBe('audio/webm;codecs=opus');
    expect(pickRecordingType((type) => type === 'audio/mp4')).toBe('audio/mp4');
    expect(pickRecordingType((type) => type.startsWith('audio/ogg'))).toBe('audio/ogg;codecs=opus');
    expect(pickRecordingType(() => false)).toBe('');
  });

  it('starts at the playhead, or from the beginning when the playhead is at or near the end', () => {
    expect(recordingStart(3, 10)).toBe(3);
    expect(recordingStart(9.6, 10)).toBe(0);
    expect(recordingStart(10, 10)).toBe(0);
  });
});
