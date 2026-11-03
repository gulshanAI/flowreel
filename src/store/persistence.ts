import type { Project } from '../model/types';
import { PATTERN_DIRECTIONS, PATTERN_FADES, PATTERN_MOTIONS, PATTERN_TYPES } from '../model/pattern';
import { COLOR_TOKENS, THEME_NAMES } from '../model/theme';
import { FONT_NAMES } from '../model/fonts';

export const STORAGE_KEY = 'motion-poc:project';

const ITEM_TYPES = new Set(['rect', 'circle', 'line', 'arrow', 'text', 'icon', 'meter', 'image']);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object';

const isImageProps = (value: unknown): boolean =>
  isObject(value) &&
  isString(value.file) &&
  (value.fit === 'cover' || value.fit === 'contain') &&
  (value.shape === 'rect' || value.shape === 'circle') &&
  (value.zoom === undefined || (isObject(value.zoom) && (value.zoom.direction === 'in' || value.zoom.direction === 'out') && isNumber(value.zoom.amount))) &&
  (value.pan === undefined || ['left', 'right', 'up', 'down'].includes(value.pan as string));
const isString = (value: unknown): value is string => typeof value === 'string';

const isFontName = (value: unknown) => FONT_NAMES.includes(value as never);

function isStyle(value: unknown): boolean {
  return (
    isObject(value) &&
    isString(value.fill) &&
    isString(value.stroke) &&
    isNumber(value.strokeWidth) &&
    isNumber(value.cornerRadius) &&
    (value.shadow === undefined || value.shadow === 'soft' || value.shadow === 'hard')
  );
}

function isAnim(value: unknown): boolean {
  return isObject(value) && isString(value.type) && isNumber(value.duration) && isString(value.easing);
}

function isTextProps(value: unknown): boolean {
  return (
    isObject(value) &&
    isString(value.content) &&
    isNumber(value.fontSize) &&
    isNumber(value.fontWeight) &&
    isString(value.color) &&
    isString(value.align) &&
    isObject(value.pill) &&
    typeof value.pill.enabled === 'boolean' &&
    isString(value.pill.color) &&
    isNumber(value.pill.padding) &&
    (value.pill.border === undefined || isString(value.pill.border)) &&
    (value.font === undefined || isFontName(value.font))
  );
}

const SIDE_NAMES = new Set(['top', 'right', 'bottom', 'left']);
const ROUTE_NAMES = new Set(['elbow', 'curve', 'straight']);
const HEAD_NAMES = new Set(['end', 'start', 'both', 'none']);
const isPoint = (value: unknown) => Array.isArray(value) && value.length === 2 && value.every(isNumber);

const isPair = (value: unknown) => Array.isArray(value) && value.length === 2 && value.every(isNumber);

function isMeterLevel(value: unknown): boolean {
  if (!isObject(value)) return false;
  if ('steps' in value) return Array.isArray(value.steps) && value.steps.length > 0 && value.steps.every(isPair);
  return isNumber(value.from) && isNumber(value.to) && (value.over === undefined || isNumber(value.over));
}

const isMeter = (value: unknown) =>
  isObject(value) && isMeterLevel(value.level) && typeof value.warn === 'boolean' && typeof value.percent === 'boolean' && isString(value.color);

const LOOP_TYPES = new Set(['pulse', 'ping', 'shake', 'blink', 'bounce', 'float', 'spin']);

const isLoop = (value: unknown) =>
  isObject(value) &&
  LOOP_TYPES.has(value.type as string) &&
  [value.duration, value.every, value.strength].every(isNumber) &&
  (value.repeat === null || isNumber(value.repeat)) &&
  isObject(value.start) &&
  isNumber(value.start.delay) &&
  (value.start.item === undefined || isString(value.start.item)) &&
  (value.on === 'rhythm' || value.on === 'arrivals') &&
  isString(value.color);

const isGlowWindow = (value: unknown) =>
  isObject(value) && (isString(value.item) || (isNumber(value.from) && (value.to === null || isNumber(value.to))));

const isGlow = (value: unknown) =>
  isObject(value) &&
  Array.isArray(value.windows) &&
  value.windows.length > 0 &&
  value.windows.every(isGlowWindow) &&
  isString(value.color) &&
  isNumber(value.strength) &&
  typeof value.breathe === 'boolean' &&
  typeof value.focus === 'boolean';

const isPattern = (value: unknown) =>
  isObject(value) &&
  PATTERN_TYPES.includes(value.type as never) &&
  PATTERN_FADES.includes(value.fade as never) &&
  PATTERN_MOTIONS.includes(value.motion as never) &&
  PATTERN_DIRECTIONS.includes(value.direction as never) &&
  isString(value.color) &&
  [value.opacity, value.spacing, value.size, value.major, value.angle, value.speed, value.every, value.strength].every(isNumber) &&
  (value.spacing as number) > 0 &&
  (value.every as number) > 0;

const isFlow = (value: unknown) => isObject(value) && isNumber(value.dots) && isNumber(value.speed) && isString(value.color);

const SOUND_KIND_NAMES = new Set(['voice', 'music', 'effect']);
const MOMENTS = new Set(['in', 'out', 'loop']);
const isSource = (value: unknown) => isObject(value) && (isString(value.file) || isString(value.builtin));

const isClip = (value: unknown) =>
  isObject(value) &&
  isString(value.id) &&
  SOUND_KIND_NAMES.has(value.kind as string) &&
  isSource(value.source) &&
  [value.at, value.trim, value.volume, value.fadeIn, value.fadeOut].every(isNumber) &&
  (value.length === null || isNumber(value.length)) &&
  typeof value.loop === 'boolean' &&
  typeof value.duck === 'boolean';

const isItemSound = (value: unknown) => isObject(value) && isSource(value.source) && isNumber(value.volume);

const isItemSounds = (value: unknown) =>
  isObject(value) && Object.entries(value).every(([moment, sound]) => MOMENTS.has(moment) && (sound === undefined || isItemSound(sound)));

/** `connect` from saves made before links (converted on load). */
function isLegacyConnection(value: unknown): boolean {
  return (
    isObject(value) &&
    isString(value.from) &&
    isString(value.to) &&
    (value.route === undefined || value.route === 'straight' || value.route === 'elbow')
  );
}

function isLinkEnd(value: unknown): boolean {
  if (!isObject(value)) return false;
  if (isString(value.item)) return value.side === undefined || SIDE_NAMES.has(value.side as string);
  return isPoint(value.point);
}

function isLink(value: unknown): boolean {
  return (
    isObject(value) &&
    isLinkEnd(value.from) &&
    isLinkEnd(value.to) &&
    ROUTE_NAMES.has(value.route as string) &&
    typeof value.dash === 'boolean' &&
    HEAD_NAMES.has(value.heads as string) &&
    (value.flow === undefined || isFlow(value.flow))
  );
}

const EASING_NAMES = new Set(['linear', 'easeIn', 'easeOut', 'easeInOut', 'back', 'spring']);
const isOptional = (value: unknown, check: (v: unknown) => boolean) => value === undefined || check(value);

const isMove = (value: unknown) =>
  isObject(value) &&
  isNumber(value.start) &&
  isNumber(value.end) &&
  EASING_NAMES.has(value.easing as string) &&
  isOptional(value.to, isPoint) &&
  isOptional(
    value.along,
    (along) => isObject(along) && isString(along.line) && typeof along.reverse === 'boolean' && typeof along.turn === 'boolean',
  ) &&
  [value.scale, value.rotation, value.opacity].every((v) => isOptional(v, isNumber)) &&
  [value.fill, value.border, value.color].every((v) => isOptional(v, isString));

const isChange = (value: unknown) => isMove({ ...(isObject(value) ? value : {}), start: 0, end: 1, easing: 'linear' }) && isObject(value);

const isStep = (value: unknown) =>
  isObject(value) &&
  isString(value.id) &&
  isString(value.say) &&
  isNumber(value.hold) &&
  isNumber(value.transition) &&
  (value.time === undefined || isNumber(value.time)) &&
  EASING_NAMES.has(value.easing as string) &&
  Array.isArray(value.add) &&
  value.add.every(isString) &&
  Array.isArray(value.remove) &&
  value.remove.every(isString) &&
  isObject(value.move) &&
  Object.values(value.move).every(isChange);

/** A theme: a base this version knows, and colour overrides as text (only known tokens are read). */
const isThemeSpec = (value: unknown) =>
  isObject(value) &&
  THEME_NAMES.includes(value.base as never) &&
  (value.colors === undefined ||
    (isObject(value.colors) && !Array.isArray(value.colors) && COLOR_TOKENS.every((token) => isOptional((value.colors as Record<string, unknown>)[token], isString))));

const isCaptionStyle = (value: unknown) =>
  isObject(value) && isPoint(value.at) && isNumber(value.fontSize) && isString(value.color) && typeof value.pill === 'boolean';

/** Deep enough that rendering a loaded item can't hit a missing nested field (e.g. from an older save). */
function isItemLike(value: unknown): boolean {
  if (!isObject(value)) return false;
  return (
    typeof value.id === 'string' &&
    ITEM_TYPES.has(value.type as string) &&
    [value.x, value.y, value.width, value.height, value.rotation, value.opacity, value.start, value.end].every(isNumber) &&
    isStyle(value.style) &&
    isAnim(value.animIn) &&
    isAnim(value.animOut) &&
    (value.connect === undefined || isLegacyConnection(value.connect)) &&
    (value.link === undefined || isLink(value.link)) &&
    (value.moves === undefined || (Array.isArray(value.moves) && value.moves.every(isMove))) &&
    (value.text === undefined ? value.type !== 'text' : isTextProps(value.text)) &&
    (value.type !== 'icon' || (isObject(value.icon) && isString(value.icon.name))) &&
    (value.type !== 'image' || isImageProps(value.image)) &&
    (value.type !== 'meter' || isMeter(value.meter)) &&
    (value.loop === undefined || isLoop(value.loop)) &&
    (value.glow === undefined || isGlow(value.glow)) &&
    (value.sounds === undefined || isItemSounds(value.sounds))
  );
}

export function isProject(value: unknown): value is Project {
  return (
    isObject(value) &&
    typeof value.name === 'string' &&
    typeof value.background === 'string' &&
    (value.theme === undefined || isThemeSpec(value.theme)) &&
    (value.font === undefined || isFontName(value.font)) &&
    (value.pattern === undefined || isPattern(value.pattern)) &&
    isNumber(value.width) &&
    isNumber(value.height) &&
    isNumber(value.duration) &&
    Array.isArray(value.items) &&
    value.items.every(isItemLike) &&
    (value.sounds === undefined || (Array.isArray(value.sounds) && value.sounds.every(isClip))) &&
    (value.steps === undefined || (Array.isArray(value.steps) && value.steps.every(isStep))) &&
    (value.captions === undefined || isCaptionStyle(value.captions))
  );
}

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadProject(storage: Pick<Storage, 'getItem'> | null = browserStorage()): Project | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isProject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveProject(project: Project, storage: Pick<Storage, 'setItem'> | null = browserStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    // Storage full or blocked: autosave is best effort.
  }
}

export const SCENE_KEY = 'motion-poc:scene';

export function loadSceneText(storage: Pick<Storage, 'getItem'> | null = browserStorage()): string | null {
  try {
    return storage?.getItem(SCENE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function saveSceneText(text: string, storage: Pick<Storage, 'setItem'> | null = browserStorage()): void {
  try {
    storage?.setItem(SCENE_KEY, text);
  } catch {
    // Storage full or blocked: autosave is best effort.
  }
}
