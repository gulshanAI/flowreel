import type { PointerEvent as ReactPointerEvent } from 'react';

/** Captures the pointer on the event's element and reports moves until release. */
export function trackPointer(
  event: ReactPointerEvent<HTMLElement>,
  onMove: (event: PointerEvent) => void,
  onEnd?: () => void,
): void {
  const element = event.currentTarget;
  element.setPointerCapture(event.pointerId);
  const end = () => {
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerup', end);
    element.removeEventListener('pointercancel', end);
    onEnd?.();
  };
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', end);
  element.addEventListener('pointercancel', end);
}
