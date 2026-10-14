import type { FileMeta } from '../assets/store';
import type { ImageLookup, LoadedImage } from '../render/imageLayout';

export interface ImageCacheDeps {
  /** My images has been read (before that, every picture is still loading). */
  ready(): boolean;
  /** The picture's record; undefined when My images doesn't have it. */
  meta(file: string): FileMeta | undefined;
  read(file: string): Promise<Blob | undefined>;
  decode(blob: Blob, meta: FileMeta, size: number): Promise<LoadedImage>;
}

export interface ImageCache {
  get: ImageLookup;
  /** Loads (once) and resolves to the picture, or 'missing'. */
  load(file: string, size: number): Promise<LoadedImage | 'missing'>;
  subscribe(listener: () => void): () => void;
  version(): number;
}

/** Decoded pictures by name, per time they were added (and per size for SVGs, which are drawn at a size). */
export function createImageCache(deps: ImageCacheDeps): ImageCache {
  const done = new Map<string, LoadedImage | 'missing'>();
  const pending = new Map<string, Promise<LoadedImage | 'missing'>>();
  /** The last picture loaded for each file: an SVG shows it while a bigger drawing loads. */
  const latest = new Map<string, LoadedImage>();
  const listeners = new Set<() => void>();
  let version = 0;
  const fileKey = (meta: FileMeta) => `${meta.name}|${meta.added}`;
  const keyOf = (meta: FileMeta, size: number) => (meta.mime === 'image/svg+xml' ? `${fileKey(meta)}|${size}` : fileKey(meta));

  const load = (file: string, size: number): Promise<LoadedImage | 'missing'> => {
    const meta = deps.meta(file);
    if (!meta) return Promise.resolve('missing');
    const key = keyOf(meta, size);
    const known = done.get(key);
    if (known) return Promise.resolve(known);
    let request = pending.get(key);
    if (!request) {
      request = (async () => {
        let result: LoadedImage | 'missing' = 'missing';
        try {
          const blob = await deps.read(file);
          if (blob) result = await deps.decode(blob, meta, size);
        } catch {
          result = 'missing';
        }
        done.set(key, result);
        if (result !== 'missing') latest.set(fileKey(meta), result);
        pending.delete(key);
        version++;
        listeners.forEach((listener) => listener());
        return result;
      })();
      pending.set(key, request);
    }
    return request;
  };

  const get: ImageLookup = (file, size) => {
    if (!deps.ready()) return undefined;
    const meta = deps.meta(file);
    if (!meta) return 'missing';
    const known = done.get(keyOf(meta, size));
    if (known) return known;
    void load(file, size);
    return latest.get(fileKey(meta));
  };

  return {
    get,
    load,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
  };
}
