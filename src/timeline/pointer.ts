import type { PointerEvent as ReactPointerEvent } from 'react';

/** Captures the pointer on the event's element and reports moves until release; `cancelled` when the browser took it over (to scroll). */
export function trackPointer(
  event: ReactPointerEvent<HTMLElement>,
  onMove: (event: PointerEvent) => void,
  onEnd?: (cancelled: boolean) => void,
): void {
  const element = event.currentTarget;
  element.setPointerCapture(event.pointerId);
  const end = (ended: PointerEvent) => {
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerup', end);
    element.removeEventListener('pointercancel', end);
    onEnd?.(ended.type === 'pointercancel');
  };
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', end);
  element.addEventListener('pointercancel', end);
}
