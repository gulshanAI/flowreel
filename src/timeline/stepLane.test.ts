import { describe, expect, it } from 'vitest';
import { defaultProject } from '../model/defaults';
import { newStep } from '../engine/steps';
import { holdAfterDrag, stepBlocks } from './stepLane';

describe('stepBlocks', () => {
  it('labels each step by number and caption, with its span', () => {
    const p = { ...defaultProject(), duration: 10, steps: [{ ...newStep('s1'), say: 'One server' }, { ...newStep('s2') }] };
    expect(stepBlocks(p)).toEqual([
      { id: 's1', index: 0, label: '1 · One server', start: 0, settled: 0.8, end: 3 },
      { id: 's2', index: 1, label: 'Step 2', start: 3, settled: 3.8, end: 10 },
    ]);
  });
});

describe('holdAfterDrag', () => {
  it('stretches the hold, rounded, never under the minimum', () => {
    expect(holdAfterDrag(newStep('s'), 1.234)).toBe(4.23);
    expect(holdAfterDrag(newStep('s'), -9)).toBe(0.2);
  });
});
