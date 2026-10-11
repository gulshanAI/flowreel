import { useSyncExternalStore } from 'react';

/** Widest screens, in CSS pixels, that get the phone and the compact layout. styles.css repeats these numbers. */
export const PHONE_MAX = 899;
export const COMPACT_MAX = 1279;

export type Layout = 'phone' | 'compact' | 'desktop';

/** Whether a CSS media query matches; re-renders when that changes. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

export function useLayout(): Layout {
  const phone = useMediaQuery(`(max-width: ${PHONE_MAX}px)`);
  const compact = useMediaQuery(`(max-width: ${COMPACT_MAX}px)`);
  return phone ? 'phone' : compact ? 'compact' : 'desktop';
}

/** The main pointer is a finger: there is no hover, and targets need to be bigger. */
export const useTouch = (): boolean => useMediaQuery('(pointer: coarse)');
