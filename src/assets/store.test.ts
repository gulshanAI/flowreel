import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES } from '../model/sound';
import { createFileStore, type FileBackend, memoryBackend, openFileBackend, type Analyze } from './store';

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
    await expect(store.add(audio('abc'), 'take.webm')).rejects.toThrow("There isn't enough space on this device for take.webm; remove some files from My sounds or save a project file.");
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
