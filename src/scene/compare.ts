import type { Anim, Flow, Glow, GlowWindow, Item, ItemSound, ItemType, Link, LinkEnd, Loop, Meter, Move, Pattern, Point, Project, SoundClip, Step, StepChange, TextProps } from '../model/types';
import { defaultCaptions } from '../model/defaults';
import { COLOR_TOKENS, type ThemeSpec } from '../model/theme';
import type { FontName } from '../model/fonts';
import { sameLevel } from '../model/meter';
import { ITEM_SOUND_MOMENTS, sameSource } from '../model/sound';
import { patternFields } from './patternFields';
import { KEYS_FOR, TYPE_KIND } from './format';

/** Scene code rounds to hundredths, so positions and sizes compare with a little slack. */
export const near = (a: number, b: number, tolerance = 0.05): boolean => Math.abs(a - b) <= tolerance;

export function sameImage(a: Item['image'], b: Item['image']): boolean {
  if (!a || !b) return a === b;
  return (
    a.file === b.file &&
    a.fit === b.fit &&
    a.shape === b.shape &&
    a.pan === b.pan &&
    a.zoom?.direction === b.zoom?.direction &&
    near(a.zoom?.amount ?? 0, b.zoom?.amount ?? 0, 0.0005)
  );
}

export function sameAnim(a: Anim, b: Anim): boolean {
  if (a.type === 'none' && b.type === 'none') return true;
  return a.type === b.type && near(a.duration, b.duration, 0.005) && a.easing === b.easing;
}

export function sameEnd(a: LinkEnd, b: LinkEnd): boolean {
  if ('item' in a) return 'item' in b && a.item === b.item && a.side === b.side;
  return 'point' in b && near(a.point[0], b.point[0]) && near(a.point[1], b.point[1]);
}

export function sameFlow(a?: Flow, b?: Flow): boolean {
  if (!a || !b) return !a && !b;
  return a.dots === b.dots && near(a.speed, b.speed) && a.color === b.color;
}

export function sameLink(a?: Link, b?: Link): boolean {
  if (!a || !b) return !a && !b;
  return (
    sameEnd(a.from, b.from) &&
    sameEnd(a.to, b.to) &&
    a.route === b.route &&
    a.dash === b.dash &&
    a.heads === b.heads &&
    sameFlow(a.flow, b.flow)
  );
}

export function sameLoop(a?: Loop, b?: Loop): boolean {
  if (!a || !b) return !a && !b;
  return (
    a.type === b.type &&
    near(a.duration, b.duration, 0.005) &&
    // Loops that react to arriving dots don't use (or write) their spacing.
    (a.on === 'arrivals' && b.on === 'arrivals' ? true : near(a.every, b.every, 0.005)) &&
    a.repeat === b.repeat &&
    a.start.item === b.start.item &&
    near(a.start.delay, b.start.delay, 0.005) &&
    a.on === b.on &&
    near(a.strength, b.strength, 0.005) &&
    a.color === b.color
  );
}

const sameWindow = (a: GlowWindow, b: GlowWindow): boolean =>
  'item' in a
    ? 'item' in b && a.item === b.item
    : !('item' in b) && near(a.from, b.from, 0.005) && (a.to === null ? b.to === null : b.to !== null && near(a.to, b.to, 0.005));

export function sameGlow(a?: Glow, b?: Glow): boolean {
  if (!a || !b) return !a && !b;
  return (
    a.windows.length === b.windows.length &&
    a.windows.every((w, i) => sameWindow(w, b.windows[i])) &&
    a.color === b.color &&
    near(a.strength, b.strength, 0.005) &&
    a.breathe === b.breathe &&
    a.focus === b.focus
  );
}

export function sameMeter(a?: Meter, b?: Meter): boolean {
  if (!a || !b) return !a && !b;
  return sameLevel(a.level, b.level) && a.warn === b.warn && a.percent === b.percent && a.color === b.color;
}

export function sameGeometry(a: Item, b: Item): boolean {
  return near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height) && near(a.rotation, b.rotation);
}

/** A text's font as scene code compares it: none is Inter. */
export const textFont = (text: TextProps): FontName => text.font ?? 'inter';
/** A pill's outline as scene code compares it: none and transparent are both no outline. */
export const pillOutline = (text: TextProps): string => text.pill.border ?? 'transparent';

/**
 * Text of an item of this type that scene code can tell apart: an empty label is no label, pill details only count when
 * it's on, no font is Inter, no pill outline is none, and the font only counts for kinds that take a `font` key (line,
 * arrow and meter labels always take the canvas font).
 */
export function sameText(a: TextProps | undefined, b: TextProps | undefined, type: ItemType): boolean {
  const isText = type === 'text';
  const ownFont = KEYS_FOR[TYPE_KIND[type]].includes('font');
  const shown = (t?: TextProps) => (t && (isText || t.content) ? t : undefined);
  const x = shown(a);
  const y = shown(b);
  if (!x || !y) return !x && !y;
  const pill =
    !isText ||
    (x.pill.enabled === y.pill.enabled &&
      (!x.pill.enabled || (x.pill.color === y.pill.color && near(x.pill.padding, y.pill.padding) && pillOutline(x) === pillOutline(y))));
  return (
    x.content === y.content &&
    near(x.fontSize, y.fontSize) &&
    x.fontWeight === y.fontWeight &&
    (!ownFont || textFont(x) === textFont(y)) &&
    x.color === y.color &&
    x.align === y.align &&
    pill
  );
}

const sameItemSound = (a?: ItemSound, b?: ItemSound): boolean =>
  !a || !b ? !a && !b : sameSource(a.source, b.source) && near(a.volume, b.volume, 0.005);

export const sameItemSounds = (a?: Item['sounds'], b?: Item['sounds']): boolean =>
  ITEM_SOUND_MOMENTS.every((moment) => sameItemSound(a?.[moment], b?.[moment]));

export function sameClip(a: SoundClip, b: SoundClip): boolean {
  return (
    a.id === b.id &&
    a.kind === b.kind &&
    sameSource(a.source, b.source) &&
    near(a.at, b.at, 0.005) &&
    near(a.trim, b.trim, 0.005) &&
    (a.length === null ? b.length === null : b.length !== null && near(a.length, b.length, 0.005)) &&
    near(a.volume, b.volume, 0.005) &&
    near(a.fadeIn, b.fadeIn, 0.005) &&
    near(a.fadeOut, b.fadeOut, 0.005) &&
    a.loop === b.loop &&
    a.duck === b.duck
  );
}

export function sameClips(a?: SoundClip[], b?: SoundClip[]): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((clip, i) => sameClip(clip, y[i]));
}

const samePoint = (a?: Point, b?: Point) => (!a || !b ? !a && !b : near(a[0], b[0]) && near(a[1], b[1]));
const sameNumber = (a?: number, b?: number) => (a === undefined || b === undefined ? a === b : near(a, b, 0.005));

export function sameMove(a: Move, b: Move): boolean {
  const x = a.along;
  const y = b.along;
  return (
    near(a.start, b.start, 0.005) &&
    near(a.end, b.end, 0.005) &&
    a.easing === b.easing &&
    samePoint(a.to, b.to) &&
    (!x || !y ? !x && !y : x.line === y.line && x.reverse === y.reverse && x.turn === y.turn) &&
    sameNumber(a.scale, b.scale) &&
    sameNumber(a.rotation, b.rotation) &&
    sameNumber(a.opacity, b.opacity) &&
    a.fill === b.fill &&
    a.border === b.border &&
    a.color === b.color
  );
}

export function sameMoves(a?: Move[], b?: Move[]): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((m, i) => sameMove(m, y[i]));
}

export function sameStep(a: Step, b: Step): boolean {
  const ids = [...new Set([...Object.keys(a.move), ...Object.keys(b.move)])];
  const asMove = (c?: StepChange): Move | undefined => c && { ...c, start: 0, end: 1, easing: 'linear' };
  return (
    a.id === b.id &&
    a.say === b.say &&
    near(a.hold, b.hold, 0.005) &&
    (a.time === undefined ? b.time === undefined : b.time !== undefined && near(a.time, b.time, 0.005)) &&
    near(a.transition, b.transition, 0.005) &&
    a.easing === b.easing &&
    JSON.stringify(a.add) === JSON.stringify(b.add) &&
    JSON.stringify(a.remove) === JSON.stringify(b.remove) &&
    JSON.stringify(Object.keys(a.move)) === JSON.stringify(Object.keys(b.move)) &&
    ids.every((id) => {
      const x = asMove(a.move[id]);
      const y = asMove(b.move[id]);
      return !x || !y ? !x && !y : sameMove(x, y);
    })
  );
}

export const sameSteps = (a?: Step[], b?: Step[]): boolean => {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((s, i) => sameStep(s, y[i]));
};

/** Caption styles compare as scene code would write them: an unset style is the defaults. */
export function sameCaptions(a: Project, b: Project): boolean {
  const x = a.captions ?? defaultCaptions(a);
  const y = b.captions ?? defaultCaptions(b);
  return near(x.at[0], y.at[0], 0.005) && near(x.at[1], y.at[1], 0.005) && near(x.fontSize, y.fontSize, 0.005) && x.color === y.color && x.pill === y.pill;
}

export function sameItem(a: Item, b: Item): boolean {
  return (
    a.id === b.id &&
    a.type === b.type &&
    a.name === b.name &&
    (a.link || b.link ? sameLink(a.link, b.link) : sameGeometry(a, b)) &&
    near(a.opacity, b.opacity, 0.005) &&
    a.style.fill === b.style.fill &&
    a.style.stroke === b.style.stroke &&
    near(a.style.strokeWidth, b.style.strokeWidth) &&
    near(a.style.cornerRadius, b.style.cornerRadius) &&
    a.style.shadow === b.style.shadow &&
    sameText(a.text, b.text, a.type) &&
    a.icon?.name === b.icon?.name &&
    sameImage(a.image, b.image) &&
    sameMeter(a.meter, b.meter) &&
    sameLoop(a.loop, b.loop) &&
    sameGlow(a.glow, b.glow) &&
    sameMoves(a.moves, b.moves) &&
    sameItemSounds(a.sounds, b.sounds) &&
    near(a.start, b.start, 0.005) &&
    near(a.end, b.end, 0.005) &&
    sameAnim(a.animIn, b.animIn) &&
    sameAnim(a.animOut, b.animOut)
  );
}

/** Patterns are the same when their scene code would be: settings that don't apply are ignored. */
export const samePattern = (a: Pattern | undefined, b: Pattern | undefined): boolean =>
  JSON.stringify(a && patternFields(a)) === JSON.stringify(b && patternFields(b));

/** Themes are the same when they name the same base and override the same colours. */
export function sameTheme(a: ThemeSpec | undefined, b: ThemeSpec | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.base === b.base && COLOR_TOKENS.every((token) => a.colors?.[token] === b.colors?.[token]);
}

export function sameCanvas(a: Project, b: Project): boolean {
  return (
    a.name === b.name &&
    a.width === b.width &&
    a.height === b.height &&
    sameTheme(a.theme, b.theme) &&
    a.font === b.font &&
    a.background === b.background &&
    samePattern(a.pattern, b.pattern) &&
    sameCaptions(a, b) &&
    near(a.duration, b.duration, 0.005)
  );
}

export function sameProject(a: Project, b: Project): boolean {
  return sameCanvas(a, b) && sameClips(a.sounds, b.sounds) && sameSteps(a.steps, b.steps) && a.items.length === b.items.length && a.items.every((item, i) => sameItem(item, b.items[i]));
}
