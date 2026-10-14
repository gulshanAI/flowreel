import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES } from '../model/sound';
import { MAX_IMAGE_BYTES } from '../model/image';
import { createFileStore, type FileBackend, memoryBackend, openFileBackend, type Analyze, type AnalyzeImage } from './store';

const analyze = (duration: number): Analyze => async () => ({ duration, peaks: [0.5, 0.25] });
const audio = (text: string) => new Blob([text], { type: 'audio/webm' });

describe('the file store', () => {
  it('adds a file under its name and lists it without its bytes', async () => {
    const store = createFileStore(memoryBackend(), analyze(2.5));
    expect(await store.add(audio('abc'), 'take.webm')).toBe('take.webm');
    expect(await store.list()).toEqual([{ name: 'take.webm', mime: 'audio/webm', size: 3, duration: 2.5, peaks: [0.5, 0.25], added: expect.any(Number) }]);
    expect(await (await store.get('take.webm'))!.blob.text()).toBe('abc');
  });

  it('gives a different file with a taken name the next free name', async () => {
    const store = createFileStore(memoryBackend(), analyze(1));
    await store.add(audio('abc'), 'take.webm');
    expect(await store.add(audio('xyz!'), 'take.webm')).toBe('take-2.webm');
  });

  it('reuses a file with the same name and bytes', async () => {
    const store = createFileStore(memoryBackend(), analyze(1));
    await store.add(audio('abc'), 'take.webm');
    expect(await store.add(audio('abc'), 'take.webm')).toBe('take.webm');
    expect(await store.list()).toHaveLength(1);
  });

  it('refuses files over 50 MB, sounds over 10 minutes and files that cannot be played', async () => {
    await expect(createFileStore(memoryBackend(), analyze(1)).add(new Blob([new Uint8Array(MAX_FILE_BYTES + 1)]), 'big.wav')).rejects.toThrow('larger than 50 MB');
    await expect(createFileStore(memoryBackend(), analyze(601)).add(audio('a'), 'long.mp3')).rejects.toThrow('longer than 10 minutes');
    const broken: Analyze = async () => {
      throw new Error('bad data');
    };
    await expect(createFileStore(memoryBackend(), broken).add(audio('a'), 'odd.xyz')).rejects.toThrow("can't play odd.xyz");
  });

  it('removes files', async () => {
    const store = createFileStore(memoryBackend(), analyze(1));
    await store.add(audio('abc'), 'take.webm');
    await store.remove('take.webm');
    expect(await store.list()).toEqual([]);
  });

  it('falls back to memory when IndexedDB is blocked', async () => {
    const { backend, fallback } = await openFileBackend(async () => {
      throw new Error('blocked');
    });
    expect(fallback).toBe(true);
    const store = createFileStore(backend, analyze(1));
    await store.add(audio('abc'), 'take.webm');
    expect((await store.list()).map((file) => file.name)).toEqual(['take.webm']);
  });

  it('keeps both files when two adds with the same name run at once', async () => {
    const store = createFileStore(memoryBackend(), analyze(1));
    const names = await Promise.all([store.add(audio('abc'), 'take.webm'), store.add(audio('xyz!'), 'take.webm')]);
    expect(names).toEqual(['take.webm', 'take-2.webm']);
    expect((await store.list()).map((file) => file.name).sort()).toEqual(['take-2.webm', 'take.webm']);
  });

  it('says so when the device is out of space, and stores nothing', async () => {
    const inner = memoryBackend();
    const full: FileBackend = {
      ...inner,
      put: async () => {
        throw { name: 'QuotaExceededError' };
      },
    };
    const store = createFileStore(full, analyze(1));
    await expect(store.add(audio('abc'), 'take.webm')).rejects.toThrow("There isn't enough space on this device for take.webm; remove some files from My sounds or My images, or save a project file.");
    expect(await store.list()).toEqual([]);
  });

  it('refuses a sound over 10 minutes from its probed length, without decoding it', async () => {
    let decoded = 0;
    const counting: Analyze = async () => {
      decoded++;
      return { duration: 1, peaks: [] };
    };
    const store = createFileStore(memoryBackend(), counting, async () => 601);
    await expect(store.add(audio('a'), 'long.mp3')).rejects.toThrow('longer than 10 minutes');
    expect(decoded).toBe(0);
  });

  it('decodes as before when the probe cannot tell the length, or fails', async () => {
    await expect(createFileStore(memoryBackend(), analyze(601), async () => null).add(audio('a'), 'long.mp3')).rejects.toThrow('longer than 10 minutes');
    const failing = createFileStore(memoryBackend(), analyze(2), async () => {
      throw new Error('no headers');
    });
    expect(await failing.add(audio('a'), 'ok.mp3')).toBe('ok.mp3');
  });
});

describe('My images in the file store', () => {
  const info = (over: Partial<Awaited<ReturnType<AnalyzeImage>>> = {}): AnalyzeImage => async (blob) => ({ width: 1200, height: 600, frames: 1, duration: 0, blob, ...over });
  const png = (text = 'png') => new Blob([text], { type: 'image/png' });

  it('adds a picture with its size, as an image, beside sounds in one name space', async () => {
    const store = createFileStore(memoryBackend(), analyze(1), undefined, info());
    await store.add(new Blob(['x'], { type: 'audio/webm' }), 'logo.webm');
    expect(await store.addImage(png(), 'logo.png')).toBe('logo.png');
    const listed = await store.list();
    expect(listed.find((f) => f.name === 'logo.png')).toMatchObject({ kind: 'image', mime: 'image/png', width: 1200, height: 600, frames: 1, duration: 0, peaks: [] });
    expect(listed.find((f) => f.name === 'logo.webm')?.kind).toBeUndefined();
  });

  it('takes the type from the name when the file has none (Photo.JPG)', async () => {
    let seen = '';
    const store = createFileStore(memoryBackend(), analyze(1), undefined, async (blob, mime) => {
      seen = mime;
      return { width: 1, height: 1, frames: 1, duration: 0, blob };
    });
    await store.addImage(new Blob(['x']), 'photo.jpg');
    expect(seen).toBe('image/jpeg');
    expect((await store.list())[0].mime).toBe('image/jpeg');
  });

  it.each([
    ['logo.jfif', 'image/jpeg', 'logo.jpg'],
    ['logo.pjpeg', 'image/jpeg', 'logo.jpg'],
    ['logo.jpe', 'image/jpeg', 'logo.jpg'],
    ['shot.txt', 'image/png', 'shot.png'],
  ])('names %s (%s) with its type’s extension, which scene code accepts', async (preferred, type, name) => {
    const store = createFileStore(memoryBackend(), analyze(1), undefined, info());
    expect(await store.addImage(new Blob(['x'], { type }), preferred)).toBe(name);
    expect(await store.addImage(new Blob(['x'], { type }), preferred)).toBe(name);
    expect((await store.list()).map((f) => [f.name, f.mime])).toEqual([[name, type]]);
  });

  it('keeps the scaled-down picture the analyser returns', async () => {
    const small = new Blob(['small'], { type: 'image/png' });
    const store = createFileStore(memoryBackend(), analyze(1), undefined, info({ blob: small, width: 4096, height: 2048 }));
    await store.addImage(png('a much bigger picture'), 'big.png');
    expect(await (await store.get('big.png'))!.blob.text()).toBe('small');
    expect((await store.list())[0]).toMatchObject({ width: 4096, height: 2048, size: 5 });
  });

  it('reuses the same name and bytes, and gives a different picture the next name', async () => {
    const store = createFileStore(memoryBackend(), analyze(1), undefined, info());
    await store.addImage(png('a'), 'a.png');
    expect(await store.addImage(png('a'), 'a.png')).toBe('a.png');
    expect(await store.addImage(png('b'), 'a.png')).toBe('a-2.png');
  });

  it.each([
    ['a type it cannot use', new Blob(['x'], { type: 'image/heic' }), 'a.heic', info(), "a.heic isn't a picture Flowreel can use; try a PNG, JPG, WebP, GIF or SVG file"],
    ['a picture over 20 MB', new Blob([new Uint8Array(MAX_IMAGE_BYTES + 1)], { type: 'image/png' }), 'a.png', info(), 'a.png is larger than 20 MB'],
    ['a picture it cannot read', png(), 'a.png', (async () => { throw new Error('bad'); }) as AnalyzeImage, "Flowreel can't read a.png; try a PNG, JPG, WebP, GIF or SVG file"],
    ['a GIF over 4096 px', new Blob(['g'], { type: 'image/gif' }), 'a.gif', info({ width: 5000, height: 10, frames: 2 }), 'a.gif is larger than 4096 px; try a smaller GIF'],
    ['a GIF with too many frames', new Blob(['g'], { type: 'image/gif' }), 'a.gif', info({ width: 10, height: 10, frames: 301 }), 'a.gif has too many frames; try a shorter or smaller GIF'],
    ['a GIF with too many pixels', new Blob(['g'], { type: 'image/gif' }), 'a.gif', info({ width: 1000, height: 1000, frames: 51 }), 'a.gif has too many frames; try a shorter or smaller GIF'],
  ])('refuses %s', async (_what, blob, name, analyzer, message) => {
    const store = createFileStore(memoryBackend(), analyze(1), undefined, analyzer);
    await expect(store.addImage(blob, name)).rejects.toThrow(message);
  });
});
