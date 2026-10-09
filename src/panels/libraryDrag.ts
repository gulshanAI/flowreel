import type { ItemType } from '../model/types';

const MIME = 'application/x-motion-item';

export interface LibraryDragData {
  type: ItemType;
  iconName?: string;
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
