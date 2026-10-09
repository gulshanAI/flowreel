import iconNodesJson from 'lucide-static/icon-nodes.json';
import iconTagsJson from 'lucide-static/tags.json';

export type IconNode = [tag: string, attrs: Record<string, string>][];

const NODES = iconNodesJson as unknown as Record<string, IconNode>;
const TAGS = iconTagsJson as unknown as Record<string, string[]>;

export const ICON_NAMES = Object.keys(NODES);

/** Shown first in the picker: the vocabulary of tech explainers. */
export const FEATURED_ICONS = [
  'database', 'server', 'cloud', 'cpu', 'hard-drive', 'network', 'code', 'braces', 'terminal',
  'table', 'file', 'folder', 'lock', 'key-round', 'user', 'users', 'globe', 'zap', 'git-branch',
  'layers', 'box', 'container', 'search', 'arrow-right', 'check', 'x', 'ban', 'cog', 'shield',
  'activity', 'clock', 'timer', 'gauge', 'link', 'workflow', 'list-checks', 'toggle-right',
  'message-square', 'mail', 'bell', 'chart-bar', 'smartphone', 'monitor', 'wifi', 'package',
  'rocket', 'bug', 'refresh-cw', 'shuffle', 'split', 'merge', 'scale', 'sparkles',
].filter((name) => name in NODES);

export function getIconNode(name: string): IconNode | undefined {
  return NODES[name];
}

const escapeAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function iconSvg(name: string, color: string, strokeWidth: number, size: number): string | null {
  const node = NODES[name];
  if (!node) return null;
  const body = node
    .map(([tag, attrs]) => {
      const attributes = Object.entries(attrs)
        .map(([key, value]) => `${key}="${escapeAttr(value === 'currentColor' ? color : value)}"`)
        .join(' ');
      return `<${tag} ${attributes}/>`;
    })
    .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" ` +
    `fill="none" stroke="${escapeAttr(color)}" stroke-width="${strokeWidth}" stroke-linecap="round" ` +
    `stroke-linejoin="round">${body}</svg>`
  );
}

export function searchIcons(query: string, limit = 150): string[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    const featured = new Set(FEATURED_ICONS);
    return [...FEATURED_ICONS, ...ICON_NAMES.filter((name) => !featured.has(name))].slice(0, limit);
  }
  const prefix: string[] = [];
  const contains: string[] = [];
  const tagged: string[] = [];
  for (const name of ICON_NAMES) {
    if (name.startsWith(q)) prefix.push(name);
    else if (name.includes(q)) contains.push(name);
    else if (TAGS[name]?.some((tag) => tag.includes(q))) tagged.push(name);
  }
  return [...prefix, ...contains, ...tagged].slice(0, limit);
}
