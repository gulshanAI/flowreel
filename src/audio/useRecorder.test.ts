import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const engine = vi.hoisted(() => ({ muted: false }));
vi.mock('./engine', () => ({ audioEngine: engine }));
const files = vi.hoisted(() => ({ fail: false }));
vi.mock('../assets/files', () => ({
  useFiles: {
    getState: () => ({
      files: [],
      add: async () => {
        if (files.fail) throw new Error('disk full');
        return 'voice-1.webm';
      },
    }),
  },
}));
const download = vi.hoisted(() => vi.fn());
vi.mock('../export/download', () => ({ downloadBlob: download }));

import { useEditor } from '../store/useEditor';
import { useRecorder } from './useRecorder';

const track = { stop: vi.fn() };
const stream = { getTracks: () => [track] };

class FakeRecorder {
  static isTypeSupported = () => true;
  state = 'recording';
  mimeType = 'audio/webm';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {}
  stop() {
    this.state = 'inactive';
    this.onstop?.();
  }
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const voices = () => (useEditor.getState().project.sounds ?? []).filter((clip) => clip.kind === 'voice');

describe('useRecorder', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => stream) } });
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    track.stop.mockClear();
    engine.muted = false;
    files.fail = false;
    download.mockClear();
    useEditor.getState().resetProject();
    useEditor.getState().setTime(2);
    useRecorder.setState({ phase: { kind: 'idle' }, error: null, notice: null, unsaved: null });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('mutes during the countdown and puts playing or scrubbing back, then records from the start point', async () => {
    const started = useRecorder.getState().start();
    await tick(10);
    expect(useRecorder.getState().phase.kind).toBe('countdown');
    expect(engine.muted).toBe(true);
    useEditor.getState().setPlaying(true);
    expect(useEditor.getState().playing).toBe(false);
    useEditor.getState().setTime(5);
    expect(useEditor.getState().time).toBe(2);
    await tick(3000);
    await started;
    expect(useRecorder.getState().phase.kind).toBe('recording');
    expect(useEditor.getState().playing).toBe(true);
    expect(useEditor.getState().time).toBe(2);
    expect(engine.muted).toBe(true);
    await useRecorder.getState().stop();
    expect(engine.muted).toBe(false);
    expect(track.stop).toHaveBeenCalled();
    expect(voices().map((clip) => clip.at)).toEqual([2]);
  });

  it('cancels the countdown when the project is replaced, releasing the microphone and the mute', async () => {
    void useRecorder.getState().start();
    await tick(10);
    useEditor.getState().resetProject();
    expect(useRecorder.getState().phase.kind).toBe('idle');
    expect(track.stop).toHaveBeenCalled();
    expect(engine.muted).toBe(false);
    await tick(4000);
    expect(useRecorder.getState().phase.kind).toBe('idle');
    expect(voices()).toEqual([]);
  });

  it('saves a recording to My sounds without adding it when the project changed while recording', async () => {
    useEditor.getState().applySceneText('name: One\nitems:\n  - id: a\n    box: A\n');
    void useRecorder.getState().start();
    await tick(3010);
    expect(useRecorder.getState().phase.kind).toBe('recording');
    useEditor.getState().applySceneText('name: Two\nitems:\n  - id: b\n    box: B\n');
    await useRecorder.getState().stop();
    expect(useRecorder.getState().phase.kind).toBe('idle');
    expect(useRecorder.getState().notice).toContain('Saved voice-1.webm to My sounds');
    expect(voices()).toEqual([]);
    expect(engine.muted).toBe(false);
  });

  it('keeps an error visible in the store when the microphone is blocked', async () => {
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('denied'));
    await useRecorder.getState().start();
    expect(useRecorder.getState().error).toContain("can't use the microphone");
    expect(useRecorder.getState().phase.kind).toBe('idle');
    useRecorder.getState().dismissMessage();
    expect(useRecorder.getState().error).toBeNull();
  });

  it('keeps a recording that could not be saved and offers it as a download', async () => {
    files.fail = true;
    void useRecorder.getState().start();
    await tick(3010);
    await useRecorder.getState().stop();
    const state = useRecorder.getState();
    expect(state.phase.kind).toBe('idle');
    expect(state.error).toContain("couldn't be saved: disk full");
    expect(state.unsaved?.name).toMatch(/^voice-1\./);
    state.downloadUnsaved();
    expect(download).toHaveBeenCalledWith(state.unsaved!.blob, state.unsaved!.name);
    state.dismissMessage();
    expect(useRecorder.getState().unsaved).toBeNull();
  });
});
