import { create } from 'zustand';
import { channelsOf, decodeAudio, probeDuration } from '../audio/decode';
import { analyzeImage } from '../images/analyze';
import { setImageSizeLookup } from '../model/imageSizes';
import { fileNameFor } from './names';
import { peaksOf } from './peaks';
import { createFileStore, memoryBackend, openFileBackend, type Analyze, type FileMeta, type FileStore } from './store';

const analyze: Analyze = async (blob) => {
  const buffer = await decodeAudio(blob);
  return { duration: buffer.duration, peaks: peaksOf(channelsOf(buffer), buffer.sampleRate) };
};

/** My sounds and My images: one store, two lists. */
const split = (all: FileMeta[]) => ({ files: all.filter((file) => file.kind !== 'image'), images: all.filter((file) => file.kind === 'image') });

let store: FileStore = createFileStore(memoryBackend(), analyze, probeDuration, analyzeImage);
/** The store My sounds lives in (memory until `init` opens IndexedDB). */
export const fileStore = (): FileStore => store;

interface FilesState {
  files: FileMeta[];
  images: FileMeta[];
  ready: boolean;
  /** IndexedDB is blocked: files last only until the page closes. */
  fallback: boolean;
  /** The browser said it may clear these files (it refused persistent storage). */
  mayClear: boolean;
  init(): Promise<void>;
  /** Adds a sound (any file name; it is made valid) and returns the name it got. Throws FileProblem. */
  add(blob: Blob, preferredName: string): Promise<string>;
  /** Adds a picture (any file name; it is made valid) and returns the name it got. Throws FileProblem. */
  addImage(blob: Blob, preferredName: string): Promise<string>;
  remove(name: string): Promise<void>;
}

let opening: Promise<void> | null = null;
/** Persistent storage is requested at most once per session (Firefox prompts each time). */
let asked = false;

export const useFiles = create<FilesState>()((set, get) => ({
  files: [],
  images: [],
  ready: false,
  fallback: false,
  mayClear: false,
  // Opens IndexedDB once; adding and removing wait for it, so nothing lands in the memory store and is lost.
  init: () =>
    (opening ??= (async () => {
      try {
        const { backend, fallback } = await openFileBackend();
        const opened = createFileStore(backend, analyze, probeDuration, analyzeImage);
        const all = await opened.list();
        store = opened;
        set({ ...split(all), ready: true, fallback });
      } catch {
        // The database opened but can't be read: keep this session's files in memory.
        store = createFileStore(memoryBackend(), analyze, probeDuration, analyzeImage);
        set({ files: [], images: [], ready: true, fallback: true });
      }
    })()),
  add: async (blob, preferredName) => {
    await get().init();
    const name = await store.add(blob, fileNameFor(preferredName, blob.type));
    set(split(await store.list()));
    if (!get().fallback && !asked) {
      asked = true;
      void keepFiles().then((kept) => set({ mayClear: !kept }));
    }
    return name;
  },
  addImage: async (blob, preferredName) => {
    await get().init();
    const name = await store.addImage(blob, fileNameFor(preferredName, blob.type));
    set(split(await store.list()));
    if (!get().fallback && !asked) {
      asked = true;
      void keepFiles().then((kept) => set({ mayClear: !kept }));
    }
    return name;
  },
  remove: async (name) => {
    await get().init();
    await store.remove(name);
    set(split(await store.list()));
  },
}));

// Scene code without `size:` gives an image its picture's shape (src/scene resolves through this).
setImageSizeLookup((file) => {
  const image = useFiles.getState().images.find((meta) => meta.name === file);
  return image?.width && image.height ? { width: image.width, height: image.height } : undefined;
});

/** Asks the browser to keep this site's files (no prompt in Chrome and Safari; Firefox asks). */
async function keepFiles(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return true;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return true;
  }
}
