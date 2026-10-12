import { MAX_FILE_BYTES, MAX_FILE_SECONDS } from '../model/sound';
import { uniqueFileName } from './names';

/** A sound in My sounds, without its bytes. */
export interface FileMeta {
  name: string;
  mime: string;
  size: number;
  /** Seconds. */
  duration: number;
  /** The waveform (see peaksOf). */
  peaks: number[];
  added: number;
}

export interface FileRecord extends FileMeta {
  blob: Blob;
}

/** Where files are kept: IndexedDB, or memory. */
export interface FileBackend {
  list(): Promise<FileMeta[]>;
  get(name: string): Promise<FileRecord | undefined>;
  put(record: FileRecord): Promise<void>;
  remove(name: string): Promise<void>;
}

/** Reads a sound's length and waveform; throws when it can't be decoded. */
export type Analyze = (blob: Blob) => Promise<{ duration: number; peaks: number[] }>;

/** A file that can't be added, with a message for the person adding it. */
export class FileProblem extends Error {}

/** Reads a sound's length cheaply, before it is decoded; null when that can't be told. */
export type ProbeDuration = (blob: Blob) => Promise<number | null>;

export interface FileStore {
  list(): Promise<FileMeta[]>;
  get(name: string): Promise<FileRecord | undefined>;
  /** Adds a sound under a free name based on `preferred` (a valid file name) and returns that name; the same name and bytes is reused. */
  add(blob: Blob, preferred: string): Promise<string>;
  remove(name: string): Promise<void>;
}

const meta = (record: FileRecord): FileMeta => ({
  name: record.name,
  mime: record.mime,
  size: record.size,
  duration: record.duration,
  peaks: record.peaks,
  added: record.added,
});

export function memoryBackend(): FileBackend {
  const records = new Map<string, FileRecord>();
  return {
    list: async () => [...records.values()].map(meta),
    get: async (name) => records.get(name),
    put: async (record) => {
      records.set(record.name, record);
    },
    remove: async (name) => {
      records.delete(name);
    },
  };
}

const DATABASE = 'flowreel';
const FILES = 'files';

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Runs a write and resolves only when its transaction has committed (quota failures surface there, not on the request). */
const committed = (db: IDBDatabase, write: (store: IDBObjectStore) => void): Promise<void> =>
  new Promise((resolve, reject) => {
    const tx = db.transaction(FILES, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('The write was aborted'));
    tx.onerror = () => reject(tx.error ?? new Error('The write failed'));
    write(tx.objectStore(FILES));
  });

/** The browser's IndexedDB: database "flowreel", store "files" keyed by name. Throws when the browser blocks it. */
export async function idbBackend(): Promise<FileBackend> {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB is not available');
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(FILES, { keyPath: 'name' });
  const db = await done(opening);
  db.onversionchange = () => db.close();
  const store = (mode: IDBTransactionMode) => db.transaction(FILES, mode).objectStore(FILES);
  return {
    list: async () => ((await done(store('readonly').getAll())) as FileRecord[]).map(meta),
    get: async (name) => (await done(store('readonly').get(name))) as FileRecord | undefined,
    put: (record) => committed(db, (files) => void files.put(record)),
    remove: (name) => committed(db, (files) => void files.delete(name)),
  };
}

/** IndexedDB, or (when the browser blocks it, as some private windows do) memory for this session. */
export async function openFileBackend(open: () => Promise<FileBackend> = idbBackend): Promise<{ backend: FileBackend; fallback: boolean }> {
  try {
    return { backend: await open(), fallback: false };
  } catch {
    return { backend: memoryBackend(), fallback: true };
  }
}

async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false;
  const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  const p = new Uint8Array(x);
  const q = new Uint8Array(y);
  for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false;
  return true;
}

export function createFileStore(backend: FileBackend, analyze: Analyze, probeDuration?: ProbeDuration): FileStore {
  // Name picking and writing happen one add (or remove) at a time, so simultaneous adds never pick the same name.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };
  return {
    list: () => backend.list(),
    get: (name) => backend.get(name),
    add: (blob, preferred) =>
      serial(async () => {
        if (blob.size > MAX_FILE_BYTES) throw new FileProblem(`${preferred} is larger than 50 MB`);
        const existing = await backend.get(preferred);
        if (existing && (await sameBytes(existing.blob, blob))) return preferred;
        const tooLong = () => new FileProblem(`${preferred} is longer than 10 minutes`);
        // A long file is refused from its headers, before the memory a full decode would take.
        const probed = await probeDuration?.(blob).catch(() => null);
        if (probed != null && probed > MAX_FILE_SECONDS) throw tooLong();
        let info: { duration: number; peaks: number[] };
        try {
          info = await analyze(blob);
        } catch {
          throw new FileProblem(`Flowreel can't play ${preferred}; try an MP3, WAV or M4A file`);
        }
        if (info.duration > MAX_FILE_SECONDS) throw tooLong();
        const name = uniqueFileName(preferred, new Set((await backend.list()).map((file) => file.name)));
        try {
          await backend.put({ name, mime: blob.type, size: blob.size, duration: info.duration, peaks: info.peaks, added: Date.now(), blob });
        } catch (error) {
          if ((error as { name?: string } | null)?.name === 'QuotaExceededError')
            throw new FileProblem(`There isn't enough space on this device for ${preferred}; remove some files from My sounds or save a project file.`);
          throw error;
        }
        return name;
      }),
    remove: (name) => serial(() => backend.remove(name)),
  };
}
