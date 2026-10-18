import { describe, expect, it } from 'vitest';
import { TIMELINE_HEIGHT, TIMELINE_MIN, clampTimelineHeight, loadTimelineHeight, saveTimelineHeight } from './timelineHeight';

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
}

describe('clampTimelineHeight', () => {
  it('keeps a height that fits', () => {
    expect(clampTimelineHeight(400, 900)).toBe(400);
  });

  it('never goes below the toolbar, ruler, Steps lane and one row', () => {
    expect(clampTimelineHeight(40, 900)).toBe(TIMELINE_MIN);
  });

  it('leaves the top bar and some canvas above', () => {
    expect(clampTimelineHeight(2000, 900)).toBe(688);
  });

  it('keeps the minimum on a window too short for both', () => {
    expect(clampTimelineHeight(300, 250)).toBe(TIMELINE_MIN);
  });

  it('rounds to whole pixels', () => {
    expect(clampTimelineHeight(300.6, 900)).toBe(301);
  });
});

describe('timeline height storage', () => {
  it('remembers the chosen height', () => {
    const storage = memoryStorage();
    saveTimelineHeight(420, storage);
    expect(loadTimelineHeight(storage)).toBe(420);
  });

  it('falls back to the default when nothing, or nothing usable, is stored', () => {
    const storage = memoryStorage();
    expect(loadTimelineHeight(storage)).toBe(TIMELINE_HEIGHT);
    storage.setItem('motion-poc:timeline-height', 'tall');
    expect(loadTimelineHeight(storage)).toBe(TIMELINE_HEIGHT);
    expect(loadTimelineHeight(null)).toBe(TIMELINE_HEIGHT);
  });

  it('survives storage that throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadTimelineHeight(broken)).toBe(TIMELINE_HEIGHT);
    expect(() => saveTimelineHeight(300, broken)).not.toThrow();
  });
});
