import type { Project } from '../model/types';

export const STORAGE_KEY = 'motion-poc:project';

const ITEM_TYPES = new Set(['rect', 'circle', 'line', 'arrow', 'text', 'icon']);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object';

function isItemLike(value: unknown): boolean {
  if (!isObject(value)) return false;
  return (
    typeof value.id === 'string' &&
    ITEM_TYPES.has(value.type as string) &&
    [value.x, value.y, value.width, value.height, value.rotation, value.opacity, value.start, value.end].every(isNumber) &&
    isObject(value.style) &&
    isObject(value.animIn) &&
    isObject(value.animOut) &&
    (value.type !== 'text' || isObject(value.text)) &&
    (value.type !== 'icon' || isObject(value.icon))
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
