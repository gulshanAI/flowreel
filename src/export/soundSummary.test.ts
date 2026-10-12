import { describe, expect, it } from 'vitest';
import { defaultProject } from '../model/defaults';
import { createItem } from '../model/createItem';
import { newClip } from '../model/sound';
import { soundSummary } from './soundSummary';

const withSound = (kinds: ('voice' | 'music' | 'effect')[], itemSounds = 0) => ({
  ...defaultProject(),
  sounds: kinds.map((kind, i) => newClip(`c${i}`, kind, { builtin: 'ding' })),
  items: Array.from({ length: itemSounds }, (_, i) => ({
    ...createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }),
    id: `b${i}`,
    sounds: { in: { source: { builtin: 'whoosh' }, volume: 1 } },
  })),
});

describe('the export dialog\'s sound line', () => {
  it.each([
    [[], 0, 'No sound'],
    [['voice', 'music'], 12, 'Voice, music and 12 effects'],
    [['voice', 'voice', 'effect'], 0, '2 voice clips and 1 effect'],
    [['music'], 0, 'Music'],
    [[], 3, '3 effects'],
  ] as const)('%j clips and %i item sounds: %s', (kinds, items, text) => {
    expect(soundSummary(withSound([...kinds], items))).toBe(text);
  });
});
