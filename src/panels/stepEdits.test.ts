import { describe, expect, it } from 'vitest';
import { newStep } from '../engine/steps';
import { changeSummary, pinnedTime, placeId, startOf, withoutChange, withoutTime } from './stepEdits';

describe('step edits', () => {
  it('summarises a change', () => {
    expect(changeSummary({ to: [10, 20.456] })).toBe('place (10, 20.46)');
    expect(changeSummary({ scale: 1.1, fill: '#ff0000' })).toBe('scale 1.1, fill');
  });
  it('moves an id between add lists', () => {
    const steps = [{ ...newStep('step1'), add: ['a'] }, newStep('step2')];
    const next = placeId(steps, 'add', 'a', 'step2');
    expect(next[0].add).toEqual([]);
    expect(next[1].add).toEqual(['a']);
    expect(placeId(next, 'add', 'a', null).every((s) => s.add.length === 0)).toBe(true);
  });
  it('drops time and changes', () => {
    expect('time' in withoutTime({ ...newStep('step1'), time: 4 })).toBe(false);
    expect(withoutChange({ ...newStep('step1'), move: { a: { scale: 2 }, b: { scale: 3 } } }, 'a').move).toEqual({ b: { scale: 3 } });
  });
  it("pins a step at its current start, not at the playhead", () => {
    const steps = [newStep('step1'), { ...newStep('step2'), hold: 2 }, newStep('step3')];
    expect(startOf(steps, 20, 'step2')).toBe(3);
    expect(startOf(steps, 20, 'step3')).toBe(5);
  });
  it("keeps an edited pin no earlier than the previous step's start", () => {
    const steps = [{ ...newStep('step1'), time: 4 }, newStep('step2'), newStep('step3')];
    expect(pinnedTime(steps, 20, 'step2', 1)).toBe(4);
    expect(pinnedTime(steps, 20, 'step2', 9.5)).toBe(9.5);
    expect(pinnedTime(steps, 20, 'step1', -2)).toBe(0);
  });
});
