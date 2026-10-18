import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { trackPointer } from './pointer';
import { TIMELINE_HEIGHT, TIMELINE_MIN, clampTimelineHeight, saveTimelineHeight } from './timelineHeight';

/** Arrow-key change, in pixels. */
const KEY_STEP = 16;

/** The timeline's top edge: drag it (or focus it and use the arrow keys) to make the timeline taller; a double-click puts the default back. */
export function TimelineResizer({ height, onHeight }: { height: number; onHeight: (height: number) => void }) {
  const set = (next: number) => {
    const fitted = clampTimelineHeight(next, window.innerHeight);
    onHeight(fitted);
    return fitted;
  };

  const startDrag = (event: ReactPointerEvent<HTMLElement>) => {
    event.preventDefault(); // no text selection while dragging
    const startY = event.clientY;
    // What's on screen: a short window may show less than the remembered height.
    const from = clampTimelineHeight(height, window.innerHeight);
    let last = from;
    trackPointer(
      event,
      (move) => {
        last = set(from - (move.clientY - startY));
      },
      () => saveTimelineHeight(last),
    );
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const shown = clampTimelineHeight(height, window.innerHeight);
    const next = event.key === 'ArrowUp' ? shown + KEY_STEP : event.key === 'ArrowDown' ? shown - KEY_STEP : null;
    if (next === null) return;
    event.preventDefault();
    saveTimelineHeight(set(next));
  };

  return (
    <div
      className="tl-resizer"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Timeline height"
      aria-valuenow={clampTimelineHeight(height, window.innerHeight)}
      aria-valuemin={TIMELINE_MIN}
      tabIndex={0}
      title="Drag to resize the timeline (double-click to reset)"
      onPointerDown={startDrag}
      onKeyDown={onKeyDown}
      onDoubleClick={() => saveTimelineHeight(set(TIMELINE_HEIGHT))}
    />
  );
}
