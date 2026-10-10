import type { Project } from '../model/types';

export const STORAGE_KEY = 'motion-poc:project';

const ITEM_TYPES = new Set(['rect', 'circle', 'line', 'arrow', 'text', 'icon']);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object';

const isString = (value: unknown): value is string => typeof value === 'string';

function isStyle(value: unknown): boolean {
  return isObject(value) && isString(value.fill) && isString(value.stroke) && isNumber(value.strokeWidth) && isNumber(value.cornerRadius);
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
    isNumber(value.pill.padding)
  );
}

function isConnection(value: unknown): boolean {
  return (
    isObject(value) &&
    isString(value.from) &&
    isString(value.to) &&
    (value.route === 'straight' || value.route === 'elbow')
  );
}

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
    (value.connect === undefined || isConnection(value.connect)) &&
    (value.text === undefined ? value.type !== 'text' : isTextProps(value.text)) &&
    (value.type !== 'icon' || (isObject(value.icon) && isString(value.icon.name)))
  );
}

export function isProject(value: unknown): value is Project {
  return (
    isObject(value) &&
    typeof value.name === 'string' &&
    typeof value.background === 'string' &&
    isNumber(value.width) &&
    isNumber(value.height) &&
    isNumber(value.duration) &&
    Array.isArray(value.items) &&
    value.items.every(isItemLike)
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
