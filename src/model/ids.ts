import type { ItemType, LinkEnd, Project } from './types';

export const ID_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BASES: Record<ItemType, string> = {
  rect: 'box',
  circle: 'circle',
  line: 'line',
  arrow: 'arrow',
  text: 'text',
  icon: 'icon',
  meter: 'meter',
  image: 'image',
};

/** Base for new ids: the scene-code kind name, or the icon's own name for icons. */
export function idBase(type: ItemType, iconName?: string): string {
  if (type === 'icon' && iconName && ID_PATTERN.test(iconName)) return iconName;
  return BASES[type];
}

/** First `${base}${n}` (n ≥ 1) not in `taken`. */
export function uniqueId(base: string, taken: ReadonlySet<string>): string {
  for (let n = 1; ; n++) {
    const id = `${base}${n}`;
    if (!taken.has(id)) return id;
  }
}

const needsNewId = (id: string) => UUID.test(id) || !ID_PATTERN.test(id);

/** Older saves used random UUIDs; give those items short readable ids, updating connections. */
export function migrateIds(project: Project): Project {
  if (!project.items.some((item) => needsNewId(item.id))) return project;
  const taken = new Set(project.items.filter((item) => !needsNewId(item.id)).map((item) => item.id));
  const renamed = new Map<string, string>();
  for (const item of project.items) {
    if (!needsNewId(item.id)) continue;
    const id = uniqueId(idBase(item.type, item.icon?.name), taken);
    taken.add(id);
    renamed.set(item.id, id);
  }
  const rename = (id: string) => renamed.get(id) ?? id;
  const renameEnd = (end: LinkEnd): LinkEnd => ('item' in end ? { ...end, item: rename(end.item) } : end);
  return {
    ...project,
    items: project.items.map((item) => ({
      ...item,
      id: rename(item.id),
      ...(item.link ? { link: { ...item.link, from: renameEnd(item.link.from), to: renameEnd(item.link.to) } } : {}),
    })),
  };
}
