import { describe, expect, it } from 'vitest';
import {
  clipDefaults,
  defaultKindFor,
  FILE_NAME,
  newClip,
  normalizeClip,
  sameSource,
  sourceFromName,
  sourceName,
  takenIds,
  usedSources,
} from './sound';
import { defaultProject } from './defaults';
import { createItem } from './createItem';
import type { Item } from './types';

const box = (id: string, sounds?: Item['sounds']): Item => ({
  ...createItem('rect', { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [] }),
  id,
  name: id,
  ...(sounds && { sounds }),
});

describe('clips', () => {
  it('music loops, fades and lowers under the voice by default; voice and effects play once at full volume', () => {
    expect(clipDefaults('music')).toEqual({ volume: 0.3, fadeIn: 1, fadeOut: 2, loop: true, duck: true });
    expect(clipDefaults('voice')).toEqual({ volume: 1, fadeIn: 0, fadeOut: 0, loop: false, duck: false });
    expect(clipDefaults('effect')).toEqual(clipDefaults('voice'));
  });

  it('newClip starts at the given time with no trim and plays to the end of its source', () => {
    expect(newClip('sound1', 'effect', { builtin: 'whoosh' }, 2.345)).toEqual({
      id: 'sound1',
      kind: 'effect',
      source: { builtin: 'whoosh' },
      at: 2.35,
      trim: 0,
      length: null,
      volume: 1,
      fadeIn: 0,
      fadeOut: 0,
      loop: false,
      duck: false,
    });
  });

  it('normalizeClip keeps a clip inside the video and its values inside their limits', () => {
    const clip = { ...newClip('music1', 'music', { builtin: 'riser' }), at: 12, trim: -1, length: 0.01, volume: 3, fadeIn: -2, fadeOut: 40 };
    expect(normalizeClip(clip, 10)).toMatchObject({ at: 9.95, trim: 0, length: 0.05, volume: 2, fadeIn: 0, fadeOut: 10 });
  });

  it('only music loops or lowers under the voice', () => {
    const clip = { ...newClip('sound1', 'effect', { builtin: 'whoosh' }), loop: true, duck: true };
    expect(normalizeClip(clip, 10)).toMatchObject({ loop: false, duck: false });
  });
});

describe('sources', () => {
  it('a name with an extension is a file in My sounds; anything else is built in', () => {
    expect(sourceFromName('intro-take-2.webm')).toEqual({ file: 'intro-take-2.webm' });
    expect(sourceFromName('whoosh')).toEqual({ builtin: 'whoosh' });
    expect(sourceFromName('riser-long')).toEqual({ builtin: 'riser-long' });
  });

  it('names and compares sources', () => {
    expect(sourceName({ file: 'a.mp3' })).toBe('a.mp3');
    expect(sourceName({ builtin: 'ding' })).toBe('ding');
    expect(sameSource({ builtin: 'ding' }, { builtin: 'ding' })).toBe(true);
    expect(sameSource({ builtin: 'ding' }, { file: 'ding' })).toBe(false);
  });

  it('file names are lowercase letters, digits, - and _ with an extension', () => {
    expect(FILE_NAME.test('voice-1.webm')).toBe(true);
    expect(FILE_NAME.test('my_take.m4a')).toBe(true);
    expect(FILE_NAME.test('My Voice.webm')).toBe(false);
    expect(FILE_NAME.test('voice')).toBe(false);
  });

  it('a recording is a voice, built-in music is music, long uploads are music and the rest are effects', () => {
    expect(defaultKindFor({ file: 'voice-3.webm' }, {})).toBe('voice');
    expect(defaultKindFor({ builtin: 'music-calm' }, { category: 'music' })).toBe('music');
    expect(defaultKindFor({ builtin: 'whoosh' }, { category: 'whoosh' })).toBe('effect');
    expect(defaultKindFor({ file: 'song.mp3' }, { duration: 95 })).toBe('music');
    expect(defaultKindFor({ file: 'click.wav' }, { duration: 0.4 })).toBe('effect');
  });
});

describe('ids and uses', () => {
  it('items and clips share one id space', () => {
    const project = { ...defaultProject(), items: [box('box1')], sounds: [newClip('music1', 'music', { builtin: 'riser' })] };
    expect([...takenIds(project)].sort()).toEqual(['box1', 'music1']);
  });

  it('usedSources lists each sound once, from clips and item moments', () => {
    const project = {
      ...defaultProject(),
      items: [box('a', { in: { source: { builtin: 'whoosh' }, volume: 1 }, out: { source: { file: 'x.mp3' }, volume: 1 } })],
      sounds: [newClip('sound1', 'effect', { builtin: 'whoosh' }), newClip('voice1', 'voice', { file: 'x.mp3' })],
    };
    expect(usedSources(project)).toEqual([{ builtin: 'whoosh' }, { file: 'x.mp3' }]);
  });
});
