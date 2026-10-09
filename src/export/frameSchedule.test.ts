import { describe, expect, it } from 'vitest';
import { exportFileName, frameCount } from './frameSchedule';

describe('frameCount', () => {
  it('covers the whole duration at the chosen fps', () => {
    expect(frameCount(10, 30)).toBe(300);
    expect(frameCount(10, 60)).toBe(600);
    expect(frameCount(2.5, 30)).toBe(75);
  });

  it('always renders at least one frame', () => {
    expect(frameCount(0.01, 30)).toBe(1);
  });

  it('keeps the last frame inside the duration', () => {
    const fps = 30;
    expect((frameCount(3, fps) - 1) / fps).toBeLessThan(3);
  });
});

describe('exportFileName', () => {
  it('slugifies the project name', () => {
    expect(exportFileName('How DB Indexing Works!')).toBe('how-db-indexing-works.mp4');
  });

  it('falls back when the name has no usable characters', () => {
    expect(exportFileName('  ✨ ')).toBe('motion.mp4');
  });
});
