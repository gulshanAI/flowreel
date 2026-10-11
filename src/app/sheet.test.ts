import { describe, expect, it } from 'vitest';
import { CLOSED_SHEET, sheetReducer, type SheetState } from './sheet';

const half: SheetState = { tab: 'edit', size: 'half' };
const full: SheetState = { tab: 'edit', size: 'full' };

describe('sheetReducer', () => {
  it('opens a closed sheet at half height on the tapped tab', () => {
    expect(sheetReducer(CLOSED_SHEET, { type: 'tap', tab: 'code' })).toEqual({ tab: 'code', size: 'half' });
  });

  it('switches tabs at the same size', () => {
    expect(sheetReducer(full, { type: 'tap', tab: 'add' })).toEqual({ tab: 'add', size: 'full' });
  });

  it('closes when the open tab is tapped again', () => {
    expect(sheetReducer(half, { type: 'tap', tab: 'edit' }).size).toBe('closed');
  });

  it('closes on request', () => {
    expect(sheetReducer(full, { type: 'close' }).size).toBe('closed');
  });

  it('toggles half and full when the handle is tapped', () => {
    expect(sheetReducer(half, { type: 'handle', dy: 2 }).size).toBe('full');
    expect(sheetReducer(full, { type: 'handle', dy: -3 }).size).toBe('half');
  });

  it('grows on a long drag up, and shrinks a step on a long drag down', () => {
    expect(sheetReducer(half, { type: 'handle', dy: -60 }).size).toBe('full');
    expect(sheetReducer(full, { type: 'handle', dy: 80 }).size).toBe('half');
    expect(sheetReducer(half, { type: 'handle', dy: 60 }).size).toBe('closed');
  });

  it('snaps back after a short drag', () => {
    expect(sheetReducer(half, { type: 'handle', dy: 40 })).toBe(half);
    expect(sheetReducer(full, { type: 'handle', dy: -100 })).toEqual(full);
  });
});
