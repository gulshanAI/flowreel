import type { Anim, Connection, Item, Project, TextProps } from '../model/types';

/** Scene code rounds to hundredths, so positions and sizes compare with a little slack. */
export const near = (a: number, b: number, tolerance = 0.05): boolean => Math.abs(a - b) <= tolerance;

export function sameAnim(a: Anim, b: Anim): boolean {
  if (a.type === 'none' && b.type === 'none') return true;
  return a.type === b.type && near(a.duration, b.duration, 0.005) && a.easing === b.easing;
}

export function sameConnect(a?: Connection, b?: Connection): boolean {
  if (!a || !b) return !a && !b;
  return a.from === b.from && a.to === b.to && a.route === b.route;
}

export function sameGeometry(a: Item, b: Item): boolean {
  return near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height) && near(a.rotation, b.rotation);
}

/** Text that scene code can tell apart: an empty label is no label, and pill details only count when it's on. */
export function sameText(a: TextProps | undefined, b: TextProps | undefined, isText: boolean): boolean {
  const shown = (t?: TextProps) => (t && (isText || t.content) ? t : undefined);
  const x = shown(a);
  const y = shown(b);
  if (!x || !y) return !x && !y;
  const pill =
    !isText ||
    (x.pill.enabled === y.pill.enabled && (!x.pill.enabled || (x.pill.color === y.pill.color && near(x.pill.padding, y.pill.padding))));
  return (
    x.content === y.content &&
    near(x.fontSize, y.fontSize) &&
    x.fontWeight === y.fontWeight &&
    x.color === y.color &&
    x.align === y.align &&
    pill
  );
}

export function sameItem(a: Item, b: Item): boolean {
  return (
    a.id === b.id &&
    a.type === b.type &&
    a.name === b.name &&
    (a.connect || b.connect ? sameConnect(a.connect, b.connect) : sameGeometry(a, b)) &&
    near(a.opacity, b.opacity, 0.005) &&
    a.style.fill === b.style.fill &&
    a.style.stroke === b.style.stroke &&
    near(a.style.strokeWidth, b.style.strokeWidth) &&
    near(a.style.cornerRadius, b.style.cornerRadius) &&
    sameText(a.text, b.text, a.type === 'text') &&
    a.icon?.name === b.icon?.name &&
    near(a.start, b.start, 0.005) &&
    near(a.end, b.end, 0.005) &&
    sameAnim(a.animIn, b.animIn) &&
    sameAnim(a.animOut, b.animOut)
  );
}

export function sameCanvas(a: Project, b: Project): boolean {
  return a.name === b.name && a.width === b.width && a.height === b.height && a.background === b.background && near(a.duration, b.duration, 0.005);
}

export function sameProject(a: Project, b: Project): boolean {
  return sameCanvas(a, b) && a.items.length === b.items.length && a.items.every((item, i) => sameItem(item, b.items[i]));
}
