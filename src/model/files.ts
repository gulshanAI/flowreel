import type { Project } from './types';
import { usedSources } from './sound';
import { usedImages } from './image';

/** Every file of the device the project uses: its sound files, then its pictures, once each. */
export function usedFileNames(project: Pick<Project, 'items' | 'sounds'>): string[] {
  const sounds = usedSources(project).flatMap((source) => ('file' in source ? [source.file] : []));
  return [...new Set([...sounds, ...usedImages(project)])];
}
