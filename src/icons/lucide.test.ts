import { describe, expect, it } from 'vitest';
import { FEATURED_ICONS, getIconNode, ICON_NAMES, iconSvg, searchIcons } from './lucide';

describe('iconSvg', () => {
  it('builds a colored, sized SVG for a known icon', () => {
    const svg = iconSvg('database', '#ff0000', 2, 64)!;
    expect(svg).toContain('stroke="#ff0000"');
    expect(svg).toContain('width="64"');
    expect(svg).toContain('<ellipse');
  });

  it('returns null for unknown icons', () => {
    expect(iconSvg('not-a-real-icon', '#fff', 2, 24)).toBeNull();
  });

  it('replaces currentColor fills with the chosen color', () => {
    const name = ICON_NAMES.find((n) => getIconNode(n)!.some(([, attrs]) => attrs.fill === 'currentColor'))!;
    expect(iconSvg(name, '#00ff00', 2, 24)).not.toContain('currentColor');
  });
});

describe('searchIcons', () => {
  it('lists featured tech icons first when the query is empty', () => {
    expect(searchIcons('').slice(0, 3)).toEqual(FEATURED_ICONS.slice(0, 3));
  });

  it('ranks name prefix matches first', () => {
    expect(searchIcons('data')[0].startsWith('data')).toBe(true);
  });

  it('matches icon tags', () => {
    expect(searchIcons('storage')).toContain('database');
  });

  it('respects the limit', () => {
    expect(searchIcons('', 10)).toHaveLength(10);
  });
});
