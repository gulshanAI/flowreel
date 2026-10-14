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

/** How big a drawing is: an SVG's is the size it was drawn at. */
const longest = (image: LoadedImage) => Math.max(image.width, image.height);

/** Frees an SVG drawing's canvas: browsers keep a canvas's memory until it is sized 0 (iOS caps the total). */
const release = (image: LoadedImage) => Object.assign(image.source, { width: 0, height: 0 });

/**
 * Decoded pictures by name, per time they were added. An SVG is drawn at a size and has one drawing: it serves any
 * size up to its own, and a bigger size draws it again, freeing the old drawing.
 */
export function createImageCache(deps: ImageCacheDeps): ImageCache {
  const done = new Map<string, LoadedImage | 'missing'>();
  /** The load under way for each picture (and for an SVG, the size it draws). */
  const pending = new Map<string, { size: number; request: Promise<LoadedImage | 'missing'> }>();
  const listeners = new Set<() => void>();
  let version = 0;
  const keyOf = (meta: FileMeta) => `${meta.name}|${meta.added}`;
  /** Pictures other than SVGs are decoded at their own size, which serves every size. */
  const sizeFor = (meta: FileMeta, size: number) => (meta.mime === 'image/svg+xml' ? size : 0);
  const serves = (known: LoadedImage | 'missing' | undefined, size: number) => known === 'missing' || (!!known && longest(known) >= size);

  /**
   * Keeps the newest result, unless it is a smaller drawing than the one there; the drawing not kept is freed. Only
   * SVGs are ever loaded again (for a bigger size), so only their canvases are freed.
   */
  const keep = (key: string, result: LoadedImage | 'missing'): LoadedImage | 'missing' => {
    const known = done.get(key);
    if (known === result) return result;
    if (known && known !== 'missing' && result !== 'missing' && longest(known) >= longest(result)) {
      release(result);
      return known;
    }
    if (known && known !== 'missing') release(known);
    done.set(key, result);
    return result;
  };

  const load = (file: string, size: number): Promise<LoadedImage | 'missing'> => {
    const meta = deps.meta(file);
    if (!meta) return Promise.resolve('missing');
    const key = keyOf(meta);
    const need = sizeFor(meta, size);
    const known = done.get(key);
    if (known && serves(known, need)) return Promise.resolve(known);
    const under = pending.get(key);
    if (under && under.size >= need) return under.request;
    const entry = { size: need } as { size: number; request: Promise<LoadedImage | 'missing'> };
    entry.request = (async () => {
      let result: LoadedImage | 'missing' = 'missing';
      try {
        const blob = await deps.read(file);
        if (blob) result = await deps.decode(blob, meta, size);
      } catch {
        result = 'missing';
      }
      const kept = keep(key, result);
      if (pending.get(key) === entry) pending.delete(key);
      version++;
      listeners.forEach((listener) => listener());
      return kept;
    })();
    pending.set(key, entry);
    return entry.request;
  };

  const get: ImageLookup = (file, size) => {
    if (!deps.ready()) return undefined;
    const meta = deps.meta(file);
    if (!meta) return 'missing';
    const known = done.get(keyOf(meta));
    if (serves(known, sizeFor(meta, size))) return known;
    void load(file, size);
    // An SVG shows its smaller drawing while the bigger one is drawn.
    return known;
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
