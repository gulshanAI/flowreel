import { create } from 'zustand';
import { useEditor } from '../store/useEditor';
import { useFiles } from '../assets/files';
import { recordingName } from '../assets/names';
import { downloadBlob } from '../export/download';
import { audioEngine } from './engine';
import type { Project } from '../model/types';
import { COUNTDOWN, openMicrophone, recordingStart, startRecording, type Recording } from './record';

export type RecorderPhase = { kind: 'idle' } | { kind: 'countdown'; left: number } | { kind: 'recording'; since: number } | { kind: 'saving' };

interface RecorderState {
  phase: RecorderPhase;
  error: string | null;
  /** A plain-language result worth telling the creator (for example, the recording was saved but not added). */
  notice: string | null;
  /** A take that couldn't be saved to My sounds, kept so it can be downloaded. */
  unsaved: { blob: Blob; name: string } | null;
  /** Downloads the unsaved take. */
  downloadUnsaved(): void;
  noiseSuppression: boolean;
  setNoiseSuppression(on: boolean): void;
  /** Hides the error or notice. */
  dismissMessage(): void;
  /** Asks for the microphone, counts down, then records while the video plays from the playhead. */
  start(): Promise<void>;
  /** Stops recording, saves it to My sounds and puts it on the Voice row where it started. */
  stop(): Promise<void>;
  /** Cancels the countdown (nothing is recorded). */
  cancel(): void;
}

const NO_MICROPHONE = "Flowreel can't use the microphone. Allow it for this site in the browser's settings (the icon left of the address), then try again.";
const NOT_SECURE = 'Recording needs a secure (https) page.';

interface Session {
  stream: MediaStream;
  from: number;
  recording: Recording | null;
  /** The project's name and the ids in it when the countdown began: what "the same project" means. */
  name: string;
  ids: string[];
  stopWatching?: () => void;
}
let session: Session | null = null;

const idsOf = (project: Project) => [...project.items.map((item) => item.id), ...(project.sounds ?? []).map((clip) => clip.id)];
/** The same project, possibly edited: same name and none of the original items or clips gone (New or Open fail this). */
const sameProject = (mine: Session, project: Project) => {
  const now = new Set(idsOf(project));
  return project.name === mine.name && mine.ids.every((id) => now.has(id));
};
/** True while the browser's microphone prompt is open, so a second click can't open a second stream. */
let asking = false;
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
const release = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

export const useRecorder = create<RecorderState>()((set, get) => ({
  phase: { kind: 'idle' },
  error: null,
  notice: null,
  unsaved: null,
  downloadUnsaved: () => {
    const { unsaved } = get();
    if (unsaved) downloadBlob(unsaved.blob, unsaved.name);
  },
  noiseSuppression: true,
  setNoiseSuppression: (noiseSuppression) => set({ noiseSuppression }),
  dismissMessage: () => set({ error: null, notice: null, unsaved: null }),

  start: async () => {
    if (get().phase.kind !== 'idle' || asking) return;
    set({ error: null, notice: null, unsaved: null });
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
    const mine: Session = { stream, from, recording: null, name: editor.project.name, ids: idsOf(editor.project) };
    session = mine;
    // Nothing plays during the countdown, and nothing may start: a different project cancels it, and playing
    // or scrubbing is put back at the start, so the recording and the sounds stay lined up.
    audioEngine.muted = true;
    mine.stopWatching = useEditor.subscribe((state, previous) => {
      if (state.project !== previous.project) {
        get().cancel();
      } else if (state.playing && !previous.playing) {
        useEditor.getState().setPlaying(false);
      } else if (state.time !== mine.from) {
        useEditor.getState().setTime(mine.from);
      }
    });
    for (let left = COUNTDOWN; left > 0; left--) {
      set({ phase: { kind: 'countdown', left } });
      await wait(1000);
      if (session !== mine) return;
    }
    mine.stopWatching();
    try {
      mine.recording = startRecording(stream);
    } catch (error) {
      release(stream);
      session = null;
      audioEngine.muted = false;
      set({ phase: { kind: 'idle' }, error: error instanceof Error ? error.message : String(error) });
      return;
    }
    // Restart playback from where the recording starts, muted, whatever happened during the countdown.
    const now = useEditor.getState();
    now.setPlaying(false);
    now.setTime(from);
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
    let take: { blob: Blob; name: string } | null = null;
    try {
      const blob = await current.recording.stop();
      const taken = new Set(useFiles.getState().files.map((file) => file.name));
      take = { blob, name: recordingName(blob.type, taken) };
      const name = await useFiles.getState().add(blob, take.name);
      if (sameProject(current, useEditor.getState().project)) {
        useEditor.getState().addClip('voice', { file: name }, current.from);
        set({ phase: { kind: 'idle' } });
      } else {
        set({ phase: { kind: 'idle' }, notice: `Saved ${name} to My sounds. The project changed, so it wasn't added to the video.` });
      }
    } catch (error) {
      release(current.stream);
      const reason = error instanceof Error ? error.message : String(error);
      set({ phase: { kind: 'idle' }, error: take ? `The recording couldn't be saved: ${reason}` : reason, unsaved: take });
    }
  },

  cancel: () => {
    if (get().phase.kind !== 'countdown' || !session) return;
    session.stopWatching?.();
    release(session.stream);
    session = null;
    audioEngine.muted = false;
    set({ phase: { kind: 'idle' } });
  },
}));
