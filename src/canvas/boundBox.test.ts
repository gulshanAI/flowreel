import { describe, expect, it } from 'vitest';
import { acceptBox } from './boundBox';

const box = (width: number, height: number, rotation = 0) => ({ x: 0, y: 0, width, height, rotation });

describe('acceptBox', () => {
  it('lets a thin line box rotate (Konva routes rotation through the bound box check)', () => {
    const next = box(93, 6.9, 1.2);
    expect(acceptBox(box(93, 6.9), next)).toBe(next);
  });

  it('tolerates floating-point noise while rotating a thin box', () => {
    const next = box(93.0001, 6.89999, 0.5);
    expect(acceptBox(box(93, 6.9), next)).toBe(next);
  });

  it('lets a thin line box get longer', () => {
    const next = box(150, 6.9);
    expect(acceptBox(box(93, 6.9), next)).toBe(next);
  });

  it('refuses to shrink a box below the minimum size', () => {
    const old = box(40, 40);
    expect(acceptBox(old, box(5, 40))).toBe(old);
  });

  it('refuses to shrink an already-thin side further', () => {
    const old = box(93, 6.9);
    expect(acceptBox(old, box(93, 4))).toBe(old);
  });
});
