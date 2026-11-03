import { isMap, type YAMLMap } from 'yaml';
import { buildTheme, type ThemeName } from '../model/theme';
import type { FontName } from '../model/fonts';
import { parseYaml } from './parse';
import { readScene } from './read';
import { insertBefore, patchTheme, setCanvasKey, toBlockStyle } from './patch';
import { STRINGIFY_OPTIONS } from './serialize';

/** A theme or font picked in the editor; `font: null` goes back to the theme's font. */
export interface LookChange {
  theme?: ThemeName;
  font?: FontName | null;
}

/** Top-level keys that come after the canvas. */
const AFTER_CANVAS = ['defaults', 'sounds', 'items', 'steps'];

/**
 * Changes only the canvas `theme` (its base, so a mapping keeps its colours) and `font` in scene code, keeping
 * comments, and drops a `background` that reads as the old theme's so it follows the new one. Items are left as they
 * are: what they leave unset, or name by colour, follows the theme when the code is read again. Returns the text
 * unchanged when it already says this, and null when it can't be parsed or read without problems.
 */
export function patchLook(text: string, look: LookChange): string | null {
  try {
    const { doc } = parseYaml(text);
    if (doc.errors.length || !isMap(doc.contents)) return null;
    const { scene, problems } = readScene(doc.toJS());
    if (problems.length) return null;
    const have = scene.canvas.theme;
    const themeChanges = look.theme !== undefined && look.theme !== (have?.base ?? 'dark');
    const fontChanges = look.font !== undefined && (look.font ?? undefined) !== scene.canvas.font;
    if (!themeChanges && !fontChanges) return text;
    if (doc.contents.flow) toBlockStyle(doc.contents);
    let canvas: unknown = doc.get('canvas', true);
    if (!isMap(canvas)) {
      canvas = doc.createNode({});
      if (doc.has('canvas')) doc.set('canvas', canvas);
      else insertBefore(doc, 'canvas', canvas, AFTER_CANVAS.find((key) => doc.has(key)) ?? '');
    }
    const map = canvas as YAMLMap;
    if (themeChanges) {
      patchTheme(doc, map, have, { ...have, base: look.theme! });
      if (scene.canvas.background === buildTheme(have).colors.background) map.delete('background');
    }
    if (fontChanges) {
      if (look.font) setCanvasKey(doc, map, 'font', look.font);
      else map.delete('font');
    }
    return doc.toString(STRINGIFY_OPTIONS);
  } catch {
    return null;
  }
}
