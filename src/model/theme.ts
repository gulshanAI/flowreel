import type { Project } from './types';
import { type FontName } from './fonts';

export type ThemeName = 'dark' | 'paper';
export const THEME_NAMES: readonly ThemeName[] = ['dark', 'paper'];

export const COLOR_TOKENS = [
  'background',
  'text',
  'muted',
  'card',
  'border',
  'pill',
  'accent',
  'success',
  'danger',
  'info',
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];
export type ThemeColors = Record<ColorToken, string>;

export interface ShadowLook {
  color: string;
  opacity: number;
  blur: number;
  offset: [number, number];
}

export interface Theme {
  name: ThemeName;
  colors: ThemeColors;
  font: FontName;
  patternColor: string;
  /** 'transparent' means no outline. */
  pillBorder: string;
  captions: { color: string; pill: boolean; pillColor: string };
  shadows: { soft: ShadowLook; hard: ShadowLook };
}

export interface ThemeSpec {
  base: ThemeName;
  colors?: Partial<ThemeColors>;
}

const BASE_COLORS: Record<ThemeName, ThemeColors> = {
  dark: {
    background: '#0b0b0c',
    text: '#f4f4f5',
    muted: '#8a8a90',
    card: '#161618',
    border: '#2c2c31',
    pill: '#2e2e33',
    accent: '#f5a524',
    success: '#4ade80',
    danger: '#ef4444',
    info: '#38bdf8',
  },
  paper: {
    background: '#f7f3ea',
    text: '#1c2116',
    muted: '#6e6a5c',
    card: '#ffffff',
    border: '#1c2116',
    pill: '#d8f35c',
    accent: '#ff6b2c',
    success: '#2f9e44',
    danger: '#e03131',
    info: '#1c7ed6',
  },
};

export function buildTheme(spec: ThemeSpec = { base: 'dark' }): Theme {
  // A base this version doesn't know (from a newer save) is dark; only text colours for known tokens override it.
  const base: ThemeName = spec.base === 'paper' ? 'paper' : 'dark';
  const colors: ThemeColors = { ...BASE_COLORS[base] };
  const overrides: Record<string, unknown> = spec.colors ?? {};
  for (const token of COLOR_TOKENS) {
    const color = overrides[token];
    if (typeof color === 'string') colors[token] = color;
  }
  if (base === 'paper') {
    return {
      name: 'paper',
      colors,
      font: 'jakarta',
      patternColor: colors.text,
      pillBorder: colors.border,
      captions: { color: colors.background, pill: true, pillColor: colors.text },
      shadows: {
        soft: { color: colors.text, opacity: 0.16, blur: 24, offset: [0, 10] },
        hard: { color: colors.text, opacity: 1, blur: 0, offset: [8, 8] },
      },
    };
  }
  return {
    name: 'dark',
    colors,
    font: 'inter',
    patternColor: '#ffffff',
    pillBorder: 'transparent',
    captions: { color: colors.text, pill: false, pillColor: colors.pill },
    shadows: {
      soft: { color: '#000000', opacity: 0.6, blur: 24, offset: [0, 10] },
      hard: { color: colors.border, opacity: 1, blur: 0, offset: [8, 8] },
    },
  };
}

export const DARK_THEME: Theme = buildTheme();

const cache = new WeakMap<ThemeSpec, Theme>();

/** The project's theme (dark when it has none), built once per spec object. */
export function themeOf(project: Pick<Project, 'theme'>): Theme {
  const spec = project.theme;
  // Anything but a mapping (a malformed save) is no theme.
  if (!spec || typeof spec !== 'object') return DARK_THEME;
  let theme = cache.get(spec);
  if (!theme) {
    theme = buildTheme(spec);
    cache.set(spec, theme);
  }
  return theme;
}

export const projectFont = (project: Pick<Project, 'theme' | 'font'>): FontName =>
  project.font ?? themeOf(project).font;

/** The theme and font new items and labels take in this project. */
export const projectLook = (project: Pick<Project, 'theme' | 'font'>): { theme: Theme; font: FontName } => ({
  theme: themeOf(project),
  font: projectFont(project),
});
