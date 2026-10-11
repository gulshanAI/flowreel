import { useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { trackPointer } from '../timeline/pointer';
import type { SheetSize } from './sheet';

/** A panel over the lower part of the screen. Its handle is dragged or tapped to resize or close it. */
export function BottomSheet({ size, onHandle, children }: { size: SheetSize; onHandle: (dy: number) => void; children: ReactNode }) {
  const [drag, setDrag] = useState(0);
  const startDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const startY = event.clientY;
    let dy = 0;
    trackPointer(
      event,
      (move) => {
        dy = move.clientY - startY;
        setDrag(dy);
      },
      () => {
        setDrag(0);
        onHandle(dy);
      },
    );
  };
  return (
    <section className={`sheet ${size}`} style={drag > 0 ? { transform: `translateY(${drag}px)` } : undefined}>
      <div
        className="sheet-handle"
        role="button"
        tabIndex={0}
        aria-label={size === 'full' ? 'Shrink the panel' : 'Expand the panel'}
        onPointerDown={startDrag}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onHandle(0);
          }
        }}
      >
        <span />
      </div>
      <div className="sheet-body">{children}</div>
    </section>
  );
}
