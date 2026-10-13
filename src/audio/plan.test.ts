import { describe, expect, it } from 'vitest';
import type { Item, Project, SoundClip } from '../model/types';
import { defaultProject } from '../model/defaults';
import { createItem } from '../model/createItem';
import { newClip, sourceName } from '../model/sound';
import { newLoop } from '../engine/loop';
import { newStep } from '../engine/steps';
import { drawContext } from '../render/describe';
import { envelopeAt } from './envelope';
import { DECLICK, MAX_VOICES, MIN_GAP, soundPlan, TYPING_BURST, typingTicks, type PlanSources } from './plan';

const LENGTHS: Record<string, number> = { whoosh: 0.6, ding: 1.2, typing: 0.08, long: 2, pop: 0.3, tiny: 0.1, 'voice.webm': 2, 'song.mp3': 4 };
const sources = (missing: string[] = []): PlanSources => ({
  durationOf: (source) => (missing.includes(sourceName(source)) ? undefined : LENGTHS[sourceName(source)]),
  takes: (source) => (sourceName(source) === 'typing' ? 4 : 1),
});
const project = (patch: Partial<Project>): Project => ({ ...defaultProject(), ...patch });
const box = (id: string, patch: Partial<Item> = {}): Item => ({
  ...createItem('rect', { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [] }),
  id,
  name: id,
  start: 1,
  end: 5,
  animIn: { type: 'fade', duration: 0.5, easing: 'easeOut' },
  animOut: { type: 'fade', duration: 0.5, easing: 'easeOut' },
  ...patch,
});
const clip = (id: string, kind: SoundClip['kind'], name: string, patch: Partial<SoundClip> = {}): SoundClip => ({
  ...newClip(id, kind, name.includes('.') ? { file: name } : { builtin: name }),
  ...patch,
});
const times = (plan: ReturnType<typeof soundPlan>) => plan.events.map((event) => event.at);

describe('clips', () => {
  it('play their source from the trim point, at their time', () => {
    const plan = soundPlan(project({ sounds: [clip('sound1', 'effect', 'whoosh', { at: 2, trim: 0.1 })] }), sources());
    expect(plan.events).toEqual([expect.objectContaining({ at: 2, offset: 0.1, duration: 0.5, take: 0, clip: 'sound1' })]);
  });

  it('never play past the end of their source, even with a longer length', () => {
    const plan = soundPlan(project({ sounds: [clip('sound1', 'effect', 'whoosh', { at: 2, length: 5 })] }), sources());
    expect(plan.events[0].duration).toBeCloseTo(0.6);
  });

  it('make no sound when trimmed past their end (and are not missing)', () => {
    const plan = soundPlan(project({ sounds: [clip('sound1', 'effect', 'whoosh', { trim: 1 })] }), sources());
    expect(plan).toEqual({ events: [], missing: [] });
  });

  it('are cut at the end of the video', () => {
    const plan = soundPlan(project({ sounds: [clip('sound1', 'effect', 'whoosh', { at: 9.8 })] }), sources());
    expect(plan.events[0].duration).toBeCloseTo(0.2);
  });

  it('music loops back to back to the end of the video', () => {
    const plan = soundPlan(project({ sounds: [clip('music1', 'music', 'song.mp3')] }), sources());
    expect(plan.events.map((e) => [e.at, e.offset, e.duration])).toEqual([[0, 0, 4], [4, 0, 4], [8, 0, 2]]);
  });

  it('a source too short to loop plays once', () => {
    const plan = soundPlan(project({ sounds: [clip('music1', 'music', 'tiny')] }), sources());
    expect(plan.events).toHaveLength(1);
  });

  it('music that does not loop plays its source once', () => {
    const plan = soundPlan(project({ sounds: [clip('music1', 'music', 'song.mp3', { loop: false })] }), sources());
    expect(times(plan)).toEqual([0]);
  });

  it('fade in and out at their volume', () => {
    const plan = soundPlan(project({ sounds: [clip('music1', 'music', 'song.mp3')] }), sources());
    expect(plan.events[0].gain).toEqual([[0, 0], [1, 0.3], [8, 0.3], [10, 0]]);
  });

  it('ramp in and out over 10 ms even without fades, so cuts never click', () => {
    const plan = soundPlan(project({ sounds: [clip('sound1', 'effect', 'whoosh', { at: 2 })] }), sources());
    const [[t0, v0], [t1, v1], [t2, v2], [t3, v3]] = plan.events[0].gain;
    expect([t0, v0, v1, v2, v3]).toEqual([2, 0, 1, 1, 0]);
    expect(t1).toBeCloseTo(2 + DECLICK);
    expect(t2).toBeCloseTo(2.6 - DECLICK);
    expect(t3).toBeCloseTo(2.6);
  });

  it('music lowers to 30% while the voice speaks, from just before it to just after', () => {
    const plan = soundPlan(project({ sounds: [clip('music1', 'music', 'song.mp3'), clip('voice1', 'voice', 'voice.webm', { at: 3 })] }), sources());
    const music = plan.events.find((e) => e.clip === 'music1')!;
    expect(envelopeAt(music.gain, 1.5)).toBeCloseTo(0.3);
    expect(envelopeAt(music.gain, 2.6)).toBeCloseTo(0.3);
    expect(envelopeAt(music.gain, 2.85)).toBeCloseTo(0.09);
    expect(envelopeAt(music.gain, 4)).toBeCloseTo(0.09);
    expect(envelopeAt(music.gain, 5.3)).toBeCloseTo(0.09);
    expect(envelopeAt(music.gain, 5.55)).toBeCloseTo(0.3);
    expect(envelopeAt(music.gain, 9)).toBeCloseTo(0.15);
  });

  it('music set not to lower under the voice keeps its volume', () => {
    const plan = soundPlan(project({ sounds: [clip('music1', 'music', 'song.mp3', { duck: false }), clip('voice1', 'voice', 'voice.webm', { at: 3 })] }), sources());
    expect(envelopeAt(plan.events.find((e) => e.clip === 'music1')!.gain, 4)).toBeCloseTo(0.3);
  });
});

describe('item sounds', () => {
  it('play when the item starts to appear and when it starts to leave', () => {
    const item = box('a', { sounds: { in: { source: { builtin: 'whoosh' }, volume: 0.5 }, out: { source: { builtin: 'ding' }, volume: 1 } } });
    const plan = soundPlan(project({ items: [item] }), sources());
    expect(plan.events.map((e) => [e.at, sourceName(e.source)])).toEqual([[1, 'whoosh'], [4.5, 'ding']]);
    expect(envelopeAt(plan.events[0].gain, 1.3)).toBe(0.5);
  });

  it('play on each loop cycle', () => {
    const item = box('a', { loop: newLoop('pulse'), sounds: { loop: { source: { builtin: 'ding' }, volume: 1 } } });
    expect(times(soundPlan(project({ items: [item] }), sources()))).toEqual([1.5, 2.7, 3.9]);
  });

  it('play on each arriving dot, no closer together than MIN_GAP', () => {
    const server = box('server', { start: 0, end: 10, loop: { ...newLoop('pulse'), on: 'arrivals' }, sounds: { loop: { source: { builtin: 'ding' }, volume: 1 } } });
    const feed: Item = {
      ...createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }),
      id: 'feed',
      start: 0,
      end: 10,
      link: { from: { point: [100, 200] }, to: { item: 'server' }, route: 'straight', dash: false, heads: 'end', flow: { dots: 50, speed: 2000, color: '#ffffff' } },
    };
    const p = project({ items: [server, feed] });
    const arrivals = drawContext(p, () => undefined).arrivals('server');
    const at = times(soundPlan(p, sources()));
    expect(at.length).toBeGreaterThan(3);
    for (const t of at) expect(arrivals).toContain(t);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(MIN_GAP - 1e-9);
  });

  it('make no sound for cycles before the item appears (loop anchored to an earlier item)', () => {
    const early = box('early', { start: 0, end: 10 });
    const item = box('a', { start: 4, end: 8, loop: { ...newLoop('pulse'), start: { item: 'early', delay: 0 } }, sounds: { loop: { source: { builtin: 'ding' }, volume: 1 } } });
    const at = times(soundPlan(project({ items: [early, item] }), sources()));
    expect(at.length).toBeGreaterThan(0);
    for (const t of at) expect(t).toBeGreaterThanOrEqual(4);
  });

  it('an item without a loop has no loop sound', () => {
    const item = box('a', { sounds: { loop: { source: { builtin: 'ding' }, volume: 1 } } });
    expect(soundPlan(project({ items: [item] }), sources()).events).toEqual([]);
  });

  it('at most MAX_VOICES item sounds play at once; clips are never dropped', () => {
    const items = Array.from({ length: 30 }, (_, i) => box(`b${i}`, { sounds: { in: { source: { builtin: 'long' }, volume: 1 } } }));
    expect(soundPlan(project({ items }), sources()).events).toHaveLength(MAX_VOICES);
    const sounds = Array.from({ length: 30 }, (_, i) => clip(`sound${i}`, 'effect', 'long', { at: 1 }));
    expect(soundPlan(project({ sounds }), sources()).events).toHaveLength(30);
  });
});

describe('typing', () => {
  const typed = (content: string, patch: Partial<Item> = {}): Item => {
    const base = createItem('text', { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [], measure: () => 100 });
    return {
      ...base,
      id: 'title',
      name: 'title',
      start: 1,
      end: 6,
      text: { ...base.text!, content },
      animIn: { type: 'typewriter', duration: 1, easing: 'linear' },
      sounds: { in: { source: { builtin: 'typing' }, volume: 1 } },
      ...patch,
    };
  };

  it('ticks once per typed letter as typewriter text appears, skipping spaces', () => {
    const ticks = typingTicks(typed('hello world'));
    expect(ticks).toHaveLength(10);
    expect(ticks[0]).toBeGreaterThan(1);
    expect(ticks[9]).toBeLessThanOrEqual(2);
    expect([...ticks].sort((a, b) => a - b)).toEqual(ticks);
  });

  it('plays the typing takes in turn, never the same twice in a row', () => {
    const takes = soundPlan(project({ items: [typed('hello world')] }), sources()).events.map((e) => e.take);
    expect(takes).toHaveLength(10);
    for (let i = 1; i < takes.length; i++) expect(takes[i]).not.toBe(takes[i - 1]);
    expect(new Set(takes).size).toBe(4);
  });

  it('fast typing, thinned to every few letters, still cycles through the takes', () => {
    const item = typed('abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz'.slice(0, 52), { animIn: { type: 'typewriter', duration: 0.5, easing: 'linear' } });
    const takes = soundPlan(project({ items: [item] }), sources()).events.map((e) => e.take);
    expect(takes.length).toBeGreaterThan(8);
    for (let i = 1; i < takes.length; i++) expect(takes[i]).not.toBe(takes[i - 1]);
    expect(new Set(takes).size).toBe(4);
  });

  it('empty typewriter text makes no sound', () => {
    expect(soundPlan(project({ items: [typed('')] }), sources()).events).toEqual([]);
    expect(soundPlan(project({ items: [typed('   ')] }), sources()).events).toEqual([]);
  });

  it('typing on anything else is a short burst of ticks', () => {
    const item = box('a', { sounds: { in: { source: { builtin: 'typing' }, volume: 1 } } });
    const at = times(soundPlan(project({ items: [item] }), sources()));
    expect(at).toHaveLength(TYPING_BURST.ticks);
    expect(at[1] - at[0]).toBeCloseTo(TYPING_BURST.every);
  });
});

describe('missing sounds', () => {
  it('a missing loop sound does not suppress a playable sound right after it', () => {
    const item = box('a', { start: 1, end: 5, loop: newLoop('pulse'), sounds: { loop: { source: { file: 'voice.webm' }, volume: 1 } , out: { source: { builtin: 'ding' }, volume: 1 } } });
    const plan = soundPlan(project({ items: [{ ...item, loop: { ...newLoop('pulse'), start: { delay: 2.95 } } }] }), sources(['voice.webm']));
    expect(plan.missing).toEqual([{ file: 'voice.webm' }]);
    expect(plan.events.map((e) => [e.at, sourceName(e.source)])).toEqual([[4.5, 'ding']]);
  });

  it('a zero-length item sound makes no event', () => {
    const item = box('a', { sounds: { in: { source: { builtin: 'zero' }, volume: 1 } } });
    const zero: PlanSources = { durationOf: () => 0, takes: () => 1 };
    expect(soundPlan(project({ items: [item] }), zero).events).toEqual([]);
  });

  it('are listed once, and the rest still plays', () => {
    const item = box('a', { sounds: { in: { source: { file: 'voice.webm' }, volume: 1 } } });
    const plan = soundPlan(project({ items: [item], sounds: [clip('voice1', 'voice', 'voice.webm'), clip('sound1', 'effect', 'whoosh', { at: 2 })] }), sources(['voice.webm']));
    expect(plan.missing).toEqual([{ file: 'voice.webm' }]);
    expect(times(plan)).toEqual([2]);
  });
});

it('lists events in time order', () => {
  const item = box('a', { sounds: { in: { source: { builtin: 'ding' }, volume: 1 } } });
  const at = times(soundPlan(project({ items: [item], sounds: [clip('sound1', 'effect', 'whoosh', { at: 3 }), clip('sound2', 'effect', 'whoosh', { at: 0.5 })] }), sources()));
  expect(at).toEqual([0.5, 1, 3]);
});

it('plays an item sound when its step adds it, not at its own start', () => {
  const item = box('a', { start: 0, sounds: { in: { source: { builtin: 'pop' }, volume: 1 } } });
  const p = project({ duration: 10, items: [item], steps: [{ ...newStep('s1'), add: [] }, { ...newStep('s2'), add: ['a'] }] });
  expect(times(soundPlan(p, sources()))).toEqual([3]);
});
