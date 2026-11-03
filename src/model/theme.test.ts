import { describe, expect, it } from 'vitest';
import { DARK_THEME, buildTheme, projectFont, themeOf } from './theme';
import { fontFamily } from './fonts';

describe('themes', () => {
  it("dark preset equals today's palette", () => {
    const t = buildTheme();
    expect(t.colors).toEqual({ background: '#0b0b0c', text: '#f4f4f5', muted: '#8a8a90', card: '#161618', border: '#2c2c31', pill: '#2e2e33', accent: '#f5a524', success: '#4ade80', danger: '#ef4444', info: '#38bdf8' });
    expect(t.font).toBe('inter');
    expect(t.patternColor).toBe('#ffffff');
    expect(t.pillBorder).toBe('transparent');
    expect(t.captions).toEqual({ color: '#f4f4f5', pill: false, pillColor: '#2e2e33' });
    expect(t.shadows.soft).toEqual({ color: '#000000', opacity: 0.6, blur: 24, offset: [0, 10] });
    expect(t.shadows.hard).toEqual({ color: '#2c2c31', opacity: 1, blur: 0, offset: [8, 8] });
  });

  it('paper preset', () => {
    const t = buildTheme({ base: 'paper' });
    expect(t.colors).toEqual({ background: '#f7f3ea', text: '#1c2116', muted: '#6e6a5c', card: '#ffffff', border: '#1c2116', pill: '#d8f35c', accent: '#ff6b2c', success: '#2f9e44', danger: '#e03131', info: '#1c7ed6' });
    expect(t.font).toBe('jakarta');
    expect(t.patternColor).toBe('#1c2116');
    expect(t.pillBorder).toBe('#1c2116');
    expect(t.captions).toEqual({ color: '#f7f3ea', pill: true, pillColor: '#1c2116' });
    expect(t.shadows.soft).toEqual({ color: '#1c2116', opacity: 0.16, blur: 24, offset: [0, 10] });
    expect(t.shadows.hard).toEqual({ color: '#1c2116', opacity: 1, blur: 0, offset: [8, 8] });
  });

  it('overrides recolour derived looks', () => {
    const t = buildTheme({ base: 'paper', colors: { text: '#111111', pill: '#fde047' } });
    expect(t.colors.pill).toBe('#fde047');
    expect(t.patternColor).toBe('#111111');
    expect(t.pillBorder).toBe('#1c2116');
    expect(t.captions.pillColor).toBe('#111111');
  });

  it('themeOf and projectFont', () => {
    expect(themeOf({})).toBe(DARK_THEME);
    const spec = { base: 'paper' as const };
    expect(themeOf({ theme: spec })).toBe(themeOf({ theme: spec }));
    expect(projectFont({ theme: spec })).toBe('jakarta');
    expect(projectFont({ theme: spec, font: 'mono' })).toBe('mono');
    expect(projectFont({})).toBe('inter');
  });

  it('builds the dark theme for a base it does not know (a newer save)', () => {
    expect(buildTheme({ base: 'neon' } as never)).toEqual(DARK_THEME);
  });

  it('ignores colours that are absent, not text, or for tokens it does not know', () => {
    const colors = { accent: undefined, text: 7, glow: '#123456', danger: '#ff0000' };
    expect(buildTheme({ base: 'paper', colors } as never).colors).toEqual({ ...buildTheme({ base: 'paper' }).colors, danger: '#ff0000' });
  });

  it('themeOf gives the dark theme for a theme that is not a mapping, without throwing', () => {
    expect(themeOf({ theme: 'paper' } as never)).toBe(DARK_THEME);
    expect(projectFont({ theme: 'paper' } as never)).toBe('inter');
  });

  it('fontFamily maps names, absent is Inter', () => {
    expect(fontFamily()).toBe('Inter');
    expect(fontFamily('mono')).toBe('JetBrains Mono');
  });
});
