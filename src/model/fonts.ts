export type FontName = 'inter' | 'jakarta' | 'mono';

export const FONT_NAMES: readonly FontName[] = ['inter', 'jakarta', 'mono'];

export const FONT_FAMILIES: Record<FontName, string> = {
  inter: 'Inter',
  jakarta: 'Plus Jakarta Sans',
  mono: 'JetBrains Mono',
};

export const FONT_LABELS: Record<FontName, string> = {
  inter: 'Inter',
  jakarta: 'Plus Jakarta Sans',
  mono: 'JetBrains Mono',
};

/** The CSS family of a font; absent means Inter. */
export const fontFamily = (font?: FontName): string => FONT_FAMILIES[font ?? 'inter'];
