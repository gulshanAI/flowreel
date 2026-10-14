import type { ItemType } from '../model/types';

const MIME = 'application/x-motion-item';

export interface LibraryDragData {
  type: ItemType;
  iconName?: string;
  imageFile?: string;
}

export function startLibraryDrag(dataTransfer: DataTransfer, data: LibraryDragData): void {
  dataTransfer.setData(MIME, JSON.stringify(data));
  dataTransfer.effectAllowed = 'copy';
}

export function hasLibraryDrag(dataTransfer: DataTransfer): boolean {
  return dataTransfer.types.includes(MIME);
}

export function readLibraryDrag(dataTransfer: DataTransfer): LibraryDragData | null {
  try {
    const raw = dataTransfer.getData(MIME);
    return raw ? (JSON.parse(raw) as LibraryDragData) : null;
  } catch {
    return null;
  }
}

const SOUND_MIME = 'application/x-flowreel-sound';

/** Drags a sound by name (a built-in name or a file in My sounds) onto the timeline or an item. */
export function startSoundDrag(dataTransfer: DataTransfer, name: string): void {
  dataTransfer.setData(SOUND_MIME, name);
  dataTransfer.effectAllowed = 'copy';
}

export const hasSoundDrag = (dataTransfer: DataTransfer): boolean => dataTransfer.types.includes(SOUND_MIME);

export const readSoundDrag = (dataTransfer: DataTransfer): string | null => dataTransfer.getData(SOUND_MIME) || null;
