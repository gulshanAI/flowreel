import { describe, expect, it } from 'vitest';
import { svgSize } from './svg';

describe('svgSize', () => {
  it.each([
    ['<svg width="120" height="40"></svg>', { width: 120, height: 40 }],
    ['<svg width="120px" height="40px" viewBox="0 0 12 4"></svg>', { width: 120, height: 40 }],
    ['<svg viewBox="0 0 300 150"></svg>', { width: 300, height: 150 }],
    ['<svg width="200" viewBox="0 0 100 50"></svg>', { width: 200, height: 100 }],
    ['<svg width="100%" height="100%" viewBox="0,0,64,32"></svg>', { width: 64, height: 32 }],
    ['<svg stroke-width="3"><path/></svg>', { width: 512, height: 512 }],
    ['<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"\n  width="24" height="24"></svg>', { width: 24, height: 24 }],
  ])('%s', (text, size) => {
    expect(svgSize(text)).toEqual(size);
  });
});
