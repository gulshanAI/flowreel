import { create } from 'zustand';
import { useEditor } from '../store/useEditor';
import { useFiles } from '../assets/files';
import { recordingName } from '../assets/names';
import { audioEngine } from './engine';
import { COUNTDOWN, openMicrophone, recordingStart, startRecording, type Recording } from './record';

export type RecorderPhase = { kind: 'idle' } | { kind: 'countdown'; left: number } | { kind: 'recording'; since: number } | { kind: 'saving' };

interface RecorderState {
  phase: RecorderPhase;
  error: string | null;
  noiseSuppression: boolean;
  setNoiseSuppression(on: boolean): void;
  /** Asks for the microphone, counts down, then records while the video plays from the playhead. */
  start(): Promise<void>;
  /** Stops recording, saves it to My sounds and puts it on the Voice row where it started. */
  stop(): Promise<void>;
  /** Cancels the countdown (nothing is recorded). */
  cancel(): void;
}

const NO_MICROPHONE = "Flowreel can't use the microphone. Allow it for this site in the browser's settings (the icon left of the address), then try again.";
const NOT_SECURE = 'Recording needs a secure (https) page.';

let session: { stream: MediaStream; from: number; recording: Recording | null; stopWatching?: () => void } | null = null;
/** True while the browser's microphone prompt is open, so a second click can't open a second stream. */
let asking = false;
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
const release = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

export const useRecorder = create<RecorderState>()((set, get) => ({
  phase: { kind: 'idle' },
  error: null,
  noiseSuppression: true,
  setNoiseSuppression: (noiseSuppression) => set({ noiseSuppression }),

  start: async () => {
    if (get().phase.kind !== 'idle' || asking) return;
    set({ error: null });
    if (!navigator.mediaDevices?.getUserMedia) {
      set({ error: NOT_SECURE });
      return;
    }
    let stream: MediaStream;
    asking = true;
    try {
      stream = await openMicrophone(get().noiseSuppression);
    } catch {
      set({ error: NO_MICROPHONE });
      return;
    } finally {
      asking = false;
    }
    const editor = useEditor.getState();
    editor.setPlaying(false);
    const from = recordingStart(editor.time, editor.project.duration);
    editor.setTime(from);
    const mine: NonNullable<typeof session> = { stream, from, recording: null };
    session = mine;
    for (let left = COUNTDOWN; left > 0; left--) {
      set({ phase: { kind: 'countdown', left } });
      await wait(1000);
      if (session !== mine) return;
    }
    try {
      mine.recording = startRecording(stream);
    } catch (error) {
      release(stream);
      session = null;
      set({ phase: { kind: 'idle' }, error: error instanceof Error ? error.message : String(error) });
      return;
    }
    audioEngine.muted = true;
    set({ phase: { kind: 'recording', since: performance.now() } });
    useEditor.getState().setPlaying(true);
    // Playback stops by itself at the end of the video; the recording stops with it.
    mine.stopWatching = useEditor.subscribe((state, previous) => {
      if (previous.playing && !state.playing) void get().stop();
    });
  },

  stop: async () => {
    const current = session;
    if (!current?.recording || get().phase.kind !== 'recording') return;
    session = null;
    current.stopWatching?.();
    set({ phase: { kind: 'saving' } });
    useEditor.getState().setPlaying(false);
    audioEngine.muted = false;
    try {
      const blob = await current.recording.stop();
      const taken = new Set(useFiles.getState().files.map((file) => file.name));
      const name = await useFiles.getState().add(blob, recordingName(blob.type, taken));
      useEditor.getState().addClip('voice', { file: name }, current.from);
      set({ phase: { kind: 'idle' } });
    } catch (error) {
      release(current.stream);
      set({ phase: { kind: 'idle' }, error: error instanceof Error ? error.message : String(error) });
    }
  },

  cancel: () => {
    if (get().phase.kind !== 'countdown' || !session) return;
    release(session.stream);
    session = null;
    set({ phase: { kind: 'idle' } });
  },
}));
