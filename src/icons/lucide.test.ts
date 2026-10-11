import { describe, expect, it } from 'vitest';
import { FEATURED_ICONS, getIconNode, ICON_ALIASES, ICON_NAMES, iconName, iconSvg, searchIcons, suggestIcons } from './lucide';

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

describe('icon names', () => {
  it('reads older Lucide names as the icons they became', () => {
    expect(iconName('database')).toBe('database');
    expect(iconName('alert-triangle')).toBe('triangle-alert');
    expect(iconName('home')).toBe('house');
    expect(iconName('check-circle')).toBe('circle-check-big');
    expect(iconName('check-circle-2')).toBe('circle-check');
    expect(iconName('loader-2')).toBe('loader-circle');
    expect(iconName('trash-2')).toBe('trash');
    expect(iconName('load-balancer')).toBeUndefined();
    expect(iconName('constructor')).toBeUndefined();
  });

  it('knows exactly the old names the installed Lucide ships, each pointing at a real icon', () => {
    // Lists the files without loading them.
    const files = Object.keys(import.meta.glob('../../node_modules/lucide-static/icons/*.svg'));
    expect(files.length).toBeGreaterThan(ICON_NAMES.length);
    const shipped = files.map((file) => file.slice(file.lastIndexOf('/') + 1, -4)).filter((name) => !getIconNode(name));
    expect(Object.keys(ICON_ALIASES).sort()).toEqual(shipped.sort());
    for (const target of Object.values(ICON_ALIASES)) expect(getIconNode(target)).toBeDefined();
  });

  it('suggests real icons by spelling and by meaning', () => {
    expect(suggestIcons('servr')[0]).toBe('server');
    expect(suggestIcons('redis-cache')).toContain('database-zap');
    expect(suggestIcons('message-queue')).toContain('message-square');
    expect(suggestIcons('kafka')).toEqual([]);
    for (const name of ['servr', 'redis-cache', 'message-queue', 'api-gateway', 'load-balancer']) {
      const suggestions = suggestIcons(name);
      expect(suggestions.length).toBeLessThanOrEqual(4);
      for (const suggestion of suggestions) expect(getIconNode(suggestion)).toBeDefined();
    }
  });
});

