import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { patchLook } from './look';
import { sceneToProject } from './index';

const SCENE = `# Index lookup
version: 1
canvas:
  size: 9:16 # tall
  length: 8
items:
  - id: title # the title
    text: Without an index
    color: "#f4f4f5"
  - id: users
    box: users
    fill: "#161618" # old card colour
`;

const OLD = SCENE.replace('  length: 8\n', '  background: "#0b0b0c" # what the old serializer wrote\n  length: 8\n');

describe('patchLook', () => {
  it('adds the theme under the canvas, right after the size, and changes nothing else', () => {
    expect(patchLook(SCENE, { theme: 'paper' })).toBe(SCENE.replace('  size: 9:16 # tall\n', '  size: 9:16 # tall\n  theme: paper\n'));
  });

  it("drops a background that is the old theme's, so it follows the new theme", () => {
    const out = patchLook(OLD, { theme: 'paper' })!;
    expect(out).not.toContain('background');
    expect(out).toContain('theme: paper');
    expect(out).toContain('# the title');
    expect(sceneToProject(out).project!.background).toBe('#f7f3ea');
  });

  it('keeps a background of its own', () => {
    const out = patchLook(OLD.replace('"#0b0b0c"', '"#123456"'), { theme: 'paper' })!;
    expect(out).toContain('background: "#123456"');
    expect(sceneToProject(out).project!.background).toBe('#123456');
  });

  it('changes only the base of a theme mapping', () => {
    const text = 'canvas:\n  theme:\n    base: paper # light\n    accent: "#7c3aed" # brand\nitems: []\n';
    const out = patchLook(text, { theme: 'dark' })!;
    expect(out).toContain('base: dark # light');
    expect(out).toContain('accent: "#7c3aed" # brand');
    expect(parse(out).canvas.theme).toEqual({ base: 'dark', accent: '#7c3aed' });
  });

  it('switches a named theme', () => {
    const out = patchLook('canvas:\n  theme: paper # the look\nitems: []\n', { theme: 'dark' })!;
    expect(out).toContain('theme: dark # the look');
  });

  it('leaves the text alone when the theme is already the one asked for', () => {
    expect(patchLook(SCENE, { theme: 'dark' })).toBe(SCENE);
    const paper = 'canvas:\n  theme: paper\nitems: []\n';
    expect(patchLook(paper, { theme: 'paper' })).toBe(paper);
  });

  it('sets and removes the canvas font', () => {
    const mono = patchLook(SCENE, { font: 'mono' })!;
    expect(parse(mono).canvas.font).toBe('mono');
    expect(mono).toContain('  size: 9:16 # tall\n  font: mono\n');
    expect(patchLook(mono, { font: null })).not.toContain('font:');
    expect(patchLook(SCENE, { font: null })).toBe(SCENE);
  });

  it('puts the font after the theme', () => {
    const out = patchLook(SCENE, { theme: 'paper', font: 'jakarta' })!;
    expect(out).toContain('  size: 9:16 # tall\n  theme: paper\n  font: jakarta\n');
  });

  it('adds a canvas to a scene without one', () => {
    const out = patchLook('name: Bare\nitems:\n  - { id: a, text: A }\n', { theme: 'paper' })!;
    expect(parse(out).canvas).toEqual({ theme: 'paper' });
    expect(out.indexOf('canvas:')).toBeLessThan(out.indexOf('items:'));
  });

  it("returns null for text that can't be parsed or read", () => {
    expect(patchLook('canvas: [', { theme: 'paper' })).toBeNull();
    expect(patchLook('items:\n  - box: a\n    colour: red\n', { theme: 'paper' })).toBeNull();
  });

  it('writes the base first in a theme mapping without one', () => {
    const out = patchLook('canvas:\n  theme:\n    accent: "#7c3aed"\nitems: []\n', { theme: 'paper' })!;
    expect(out).toContain('  theme:\n    base: paper\n    accent: "#7c3aed"\n');
  });
});
