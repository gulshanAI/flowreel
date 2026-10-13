import { describe, expect, it } from 'vitest';
import { defaultProject } from '../model/defaults';
import { createItem } from '../model/createItem';
import { newClip } from '../model/sound';
import { newLoop } from '../engine/loop';
import { effectiveProject, newStep } from '../engine/steps';
import { dragClip, shownLength, soundMarks, voiceEnd } from './soundTimeline';

const effect = (patch = {}) => ({ ...newClip('sound1', 'effect', { builtin: 'whoosh' }, 2), ...patch });
const music = (patch = {}) => ({ ...newClip('music1', 'music', { builtin: 'music-calm' }, 0), ...patch });

describe('clip bars', () => {
  it('are as long as the sound plays; a missing file shows its own length or 1 s', () => {
    expect(shownLength(effect(), 0.6, 10)).toBeCloseTo(0.6);
    expect(shownLength(music(), 4, 10)).toBe(10);
    expect(shownLength(effect({ length: 3 }), undefined, 10)).toBe(3);
    expect(shownLength(effect(), undefined, 10)).toBe(1);
  });

  it('move inside the video', () => {
    expect(dragClip(effect(), 'move', 1.234, 0.6, 10)).toEqual({ at: 3.23 });
    expect(dragClip(effect(), 'move', -5, 0.6, 10)).toEqual({ at: 0 });
    expect(dragClip(effect(), 'move', 20, 0.6, 10)).toEqual({ at: 9.4 });
  });

  it('keep the whole bar inside the video when moved, and let a bar that fills to the end move both ways', () => {
    expect(dragClip(music({ length: 5 }), 'move', 20, 4, 10)).toEqual({ at: 5 });
    expect(dragClip(music(), 'move', 3, 4, 10)).toEqual({ at: 3 });
    expect(dragClip(music(), 'move', 20, 4, 10)).toEqual({ at: 9.95 });
    expect(dragClip(music({ at: 6 }), 'move', -2, 4, 10)).toEqual({ at: 4 });
  });

  it('trim at the start by moving `at` and `trim` together, never before the source starts', () => {
    expect(dragClip(effect(), 'start', 0.2, 0.6, 10)).toEqual({ at: 2.2, trim: 0.2, length: 0.4 });
    expect(dragClip(effect({ trim: 0.1 }), 'start', -1, 0.6, 10)).toEqual({ at: 1.9, trim: 0, length: 0.6 });
    expect(dragClip(effect(), 'start', 5, 0.6, 10)).toEqual({ at: 2.55, trim: 0.55, length: 0.05 });
  });

  it('stretch at the end only to the end of the source, except looping music', () => {
    expect(dragClip(effect(), 'end', 2, 0.6, 10)).toEqual({ length: 0.6 });
    expect(dragClip(effect(), 'end', -0.3, 0.6, 10)).toEqual({ length: 0.3 });
    expect(dragClip(music({ length: 5 }), 'end', 2, 4, 10)).toEqual({ length: 7 });
  });
});

describe('voice past the end', () => {
  it('is where the last voice clip ends, or 0 without voice', () => {
    const project = { ...defaultProject(), sounds: [newClip('voice1', 'voice', { file: 'a.webm' }, 8), newClip('voice2', 'voice', { file: 'b.webm' }, 1)] };
    expect(voiceEnd(project, (source) => ('file' in source && source.file === 'a.webm' ? 5 : 2))).toBe(13);
    expect(voiceEnd(defaultProject(), () => 1)).toBe(0);
  });
});

describe('sound marks on item bars', () => {
  it('mark appearing, leaving and each loop cycle', () => {
    const item = {
      ...createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }),
      start: 1,
      end: 5,
      animIn: { type: 'fade' as const, duration: 0.5, easing: 'easeOut' as const },
      animOut: { type: 'fade' as const, duration: 0.5, easing: 'easeOut' as const },
      loop: newLoop('pulse'),
      sounds: { in: { source: { builtin: 'whoosh' }, volume: 1 }, out: { source: { builtin: 'ding' }, volume: 1 }, loop: { source: { builtin: 'ding' }, volume: 1 } },
    };
    expect(soundMarks(item, { startOf: () => undefined, arrivals: () => [] })).toEqual([1, 1.5, 2.7, 3.9, 4.5]);
  });

  it('of an item the steps time start at its step time', () => {
    const item = { ...createItem('rect', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }), id: 'a', start: 0, end: 10, sounds: { in: { source: { builtin: 'whoosh' }, volume: 1 } } };
    const p = { ...defaultProject(), duration: 10, items: [item], steps: [{ ...newStep('s1'), add: [] }, { ...newStep('s2'), add: ['a'] }] };
    const shown = effectiveProject(p).items[0];
    expect(soundMarks(shown, { startOf: () => undefined, arrivals: () => [] })[0]).toBe(3);
    expect(soundMarks(item, { startOf: () => undefined, arrivals: () => [] })[0]).toBe(0);
  });
});
