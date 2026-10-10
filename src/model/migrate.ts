import type { Item, Link, Project } from './types';
import { migrateIds } from './ids';
import { pointsFromBox } from './lineGeometry';
import { defaultHeads } from './links';

/** How saves before `link` stored a connected line. */
interface LegacyConnection {
  from: string;
  to: string;
  route?: 'straight' | 'elbow';
}

type LegacyItem = Item & { connect?: LegacyConnection };

/** A line or arrow from an older save: `connect` (both ends attached) or a rotated box (both ends free). */
function migrateLink(item: LegacyItem): Item {
  if ((item.type !== 'line' && item.type !== 'arrow') || item.link) return item;
  const { connect, ...rest } = item;
  const heads = defaultHeads(item.type);
  if (connect) {
    return { ...rest, link: { from: { item: connect.from }, to: { item: connect.to }, route: connect.route ?? 'straight', dash: false, heads } };
  }
  const [a, b] = pointsFromBox(item);
  const link: Link = { from: { point: a }, to: { point: b }, route: 'straight', dash: false, heads };
  return { ...rest, link };
}

/** Brings a saved project up to date; returns the same object when nothing needed changing. */
export function migrateProject(project: Project): Project {
  const items = project.items.map((item) => migrateLink(item as LegacyItem));
  const linked = items.every((item, i) => item === project.items[i]) ? project : { ...project, items };
  return migrateIds(linked);
}
