import { useCallback, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { Item, Move } from '../model/types';
import { MIN_ITEM_LENGTH } from '../model/defaults';
import { clamp } from '../model/math';
import { phaseDurations } from '../engine/resolveItem';
import { glowSpans, type GlowTiming } from '../engine/glow';
import { beginGesture, endGesture } from '../store/editorStore';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { TYPE_ICON } from '../ui/typeIcons';
import { useElementSize } from '../ui/useElementSize';
import { formatTime, tickStep } from './formatTime';
import { trackPointer } from './pointer';
import { barShift, dragBlock, type BlockMode } from './moveBlocks';
import { SoundLabels, SoundTracks } from './SoundRows';
import { soundMarks } from './soundTimeline';
import { drawContext } from '../render/describe';
import { effectiveProject, joinedLines, stepMembership, stepSpans } from '../engine/steps';
import { holdAfterDrag, stepBlocks } from './stepLane';

const NO_MARKS: number[] = [];
type BarMode = 'move' | 'start' | 'end';
/** Finger movement, in pixels, still counted as a tap on a timeline row. */
const ROW_TAP_SLOP = 6;

/** `toolbar` off on a phone, where the time strip under the canvas has play and the time. */
export function Timeline({ toolbar = true }: { toolbar?: boolean }) {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const playing = useEditor((s) => s.playing);
  const selectedId = useEditor((s) => s.selectedId);
  const { setTime, setPlaying, togglePlaying, select, updateItem, updateStep, addStep } = useEditor.getState();

  const tracksRef = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(tracksRef);
  const pps = width > 0 ? width / project.duration : 0;
  const rows = [...project.items].reverse(); // top row = topmost layer
  const shownById = useMemo(() => new Map(effectiveProject(project).items.map((item) => [item.id, item])), [project]);
  const spanOf = useMemo(() => {
    const spans = new Map([...shownById].map(([id, item]) => [id, { start: item.start, end: item.end }]));
    // Glows can follow a step, too.
    for (const s of stepSpans(project.steps ?? [], project.duration)) spans.set(s.id, { start: s.start, end: s.end });
    return (id: string) => spans.get(id);
  }, [shownById, project.steps, project.duration]);

  const controlled = useMemo(() => new Set(stepMembership(project.steps ?? []).keys()), [project.steps]);
  const joined = useMemo(() => joinedLines(project), [project]);
  /** Why a bar can't be dragged: steps time its item, or it's a line that shows while its ends are on screen. */
  const lockOf = (item: Item): string | undefined =>
    controlled.has(item.id) ? `${item.name} — timed by steps` : joined.has(item.id) ? `${item.name} — joins with its ends` : undefined;
  const blocks = useMemo(() => stepBlocks(project), [project]);

  const marksOf = useMemo(() => {
    const timing = drawContext(project, () => undefined);
    const marks = new Map([...shownById.values()].filter((item) => item.sounds).map((item) => [item.id, soundMarks(item, timing)]));
    return (id: string) => marks.get(id) ?? NO_MARKS;
  }, [project, shownById]);

  const duration = project.duration;
  const timeAt = useCallback(
    (clientX: number) => {
      const rect = tracksRef.current!.getBoundingClientRect();
      return clamp((clientX - rect.left) / pps, 0, duration);
    },
    [pps, duration],
  );

  const startScrub = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (pps <= 0) return;
    setPlaying(false);
    setTime(timeAt(event.clientX));
    trackPointer(event, (move) => setTime(timeAt(move.clientX)));
  }, [pps, timeAt, setPlaying, setTime]);

  /** Rows by touch: a vertical swipe scrolls the list, so the playhead only follows a sideways swipe, or jumps on a tap. */
  const startRowScrub = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'touch') {
      startScrub(event);
      return;
    }
    if (pps <= 0) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let decided = false;
    let scrubbing = false;
    trackPointer(
      event,
      (move) => {
        const dx = move.clientX - startX;
        const dy = move.clientY - startY;
        if (!decided && Math.hypot(dx, dy) > ROW_TAP_SLOP) {
          decided = true;
          scrubbing = Math.abs(dx) > Math.abs(dy);
          if (scrubbing) setPlaying(false);
        }
        if (scrubbing) setTime(timeAt(move.clientX));
      },
      (cancelled) => {
        if (decided || cancelled) return;
        setPlaying(false);
        setTime(timeAt(startX));
      },
    );
  }, [pps, timeAt, startScrub, setPlaying, setTime]);

  const startBarDrag = (event: ReactPointerEvent<HTMLElement>, item: Item, mode: BarMode) => {
    event.stopPropagation();
    if (pps <= 0) return;
    select(item.id);
    setPlaying(false);
    const originX = event.clientX;
    const { start, end } = item;
    beginGesture(useEditor);
    trackPointer(
      event,
      (move) => {
        const delta = (move.clientX - originX) / pps;
        if (mode === 'move') {
          updateItem(item.id, barShift(item, delta, project.duration));
        } else if (mode === 'start') {
          updateItem(item.id, { start: clamp(start + delta, 0, end - MIN_ITEM_LENGTH) });
        } else {
          updateItem(item.id, { end: clamp(end + delta, start + MIN_ITEM_LENGTH, project.duration) });
        }
      },
      () => endGesture(useEditor),
    );
  };

  const startMoveDrag = (event: ReactPointerEvent<HTMLElement>, item: Item, index: number, mode: BlockMode) => {
    event.stopPropagation();
    if (pps <= 0 || !item.moves) return;
    select(item.id);
    setPlaying(false);
    const originX = event.clientX;
    const moves = item.moves;
    let dragged = false;
    beginGesture(useEditor);
    trackPointer(
      event,
      (move) => {
        if (Math.abs(move.clientX - originX) > 3) dragged = true;
        if (dragged) updateItem(item.id, { moves: dragBlock(moves, index, mode, (move.clientX - originX) / pps, project.duration) });
      },
      (cancelled) => {
        endGesture(useEditor);
        // A click on a block (no drag) shows where that move ends.
        if (!dragged && !cancelled && mode === 'move') setTime(moves[index].end);
      },
    );
  };

  const startStepEdge = (event: ReactPointerEvent<HTMLElement>, id: string) => {
    event.stopPropagation();
    const target = (project.steps ?? []).find((s) => s.id === id);
    if (pps <= 0 || !target) return;
    select(id);
    setPlaying(false);
    const originX = event.clientX;
    beginGesture(useEditor);
    trackPointer(
      event,
      (move) => updateStep(id, { hold: holdAfterDrag(target, (move.clientX - originX) / pps) }),
      () => endGesture(useEditor),
    );
  };

  const step = tickStep(pps);
  const ticks: number[] = [];
  if (pps > 0) for (let s = 0; s <= project.duration + 1e-9; s += step) ticks.push(s);

  return (
    <section className="timeline">
      {toolbar && (
        <div className="tl-toolbar">
          <IconButton icon={playing ? 'pause' : 'play'} title={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={togglePlaying} />
          <span className="tl-time">
            {formatTime(time)} <span className="muted">/ {formatTime(project.duration)}</span>
          </span>
        </div>
      )}
      <div className="tl-body">
        <div className="tl-labels">
          <div className="tl-ruler-spacer" />
          <div className="tl-label tl-step-label">
            <span>Steps</span>
            <IconButton icon="plus" title="Add a step after the one at the playhead" onClick={() => addStep()} />
          </div>
          {rows.map((item) => (
            <div
              key={item.id}
              className={`tl-label${item.id === selectedId ? ' selected' : ''}`}
              onClick={() => select(item.id)}
            >
              <Icon name={TYPE_ICON[item.type]} size={13} />
              <span>{item.name}</span>
            </div>
          ))}
          {rows.length === 0 && <div className="tl-empty">No items yet</div>}
          <div className="tl-sounds">
            <SoundLabels />
          </div>
        </div>
        <div className="tl-tracks" ref={tracksRef}>
          <div className="tl-ruler" onPointerDown={startScrub}>
            {ticks.map((tick) => (
              <span key={tick} className="tl-tick" style={{ left: tick * pps }}>
                {Number.isInteger(tick) ? `${tick}s` : ''}
              </span>
            ))}
          </div>
          <div className="tl-step-lane" onPointerDown={startRowScrub}>
            {pps > 0 &&
              blocks.map((block) => (
                <div
                  key={block.id}
                  className={`tl-step${block.id === selectedId ? ' selected' : ''}`}
                  style={{ left: block.start * pps, width: Math.max(2, (block.end - block.start) * pps) }}
                  title={`${block.label}: ${block.start.toFixed(2)}s – ${block.end.toFixed(2)}s`}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => {
                    select(block.id);
                    setPlaying(false);
                    setTime(block.settled);
                  }}
                >
                  <span className="tl-step-text">{block.label}</span>
                  <div className="tl-step-edge" onPointerDown={(event) => startStepEdge(event, block.id)} onClick={(event) => event.stopPropagation()} />
                </div>
              ))}
          </div>
          {rows.map((item) => (
            <div key={item.id} className={`tl-row${item.id === selectedId ? ' selected' : ''}`} onPointerDown={startRowScrub}>
              <TrackBar item={shownById.get(item.id) ?? item} moves={item.moves} pps={pps} selected={item.id === selectedId} spanOf={spanOf} marks={marksOf(item.id)} locked={lockOf(item)} onPointerDown={startBarDrag} onMovePointerDown={startMoveDrag} />
            </div>
          ))}
          {rows.length === 0 && <div className="tl-empty">Each item you add gets a bar here.</div>}
          {pps > 0 && (
            <div className="tl-sounds">
              <SoundTracks pps={pps} timeAt={timeAt} onScrub={startRowScrub} />
            </div>
          )}
          {pps > 0 && <div className="tl-playhead" style={{ left: time * pps }} />}
        </div>
      </div>
    </section>
  );
}

interface TrackBarProps {
  /** The item as it plays (steps can time it). */
  item: Item;
  /** The item's own moves: the blocks drawn on its bar (step changes show in the Steps lane). */
  moves: Move[] | undefined;
  pps: number;
  selected: boolean;
  /** When other items are on screen, for glows that follow them. */
  spanOf: GlowTiming['spanOf'];
  /** When this item's sounds play, as video times. */
  marks: number[];
  /** Why steps decide when this item is on screen (its bar can't be dragged then); undefined when they don't. */
  locked: string | undefined;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>, item: Item, mode: BarMode) => void;
  onMovePointerDown: (event: ReactPointerEvent<HTMLElement>, item: Item, index: number, mode: BlockMode) => void;
}

function TrackBar({ item, moves, pps, selected, spanOf, marks, locked, onPointerDown, onMovePointerDown }: TrackBarProps) {
  const press = (event: ReactPointerEvent<HTMLElement>, mode: BarMode) => {
    if (locked) return; // the row's scrub takes over
    onPointerDown(event, item, mode);
  };
  const pressMove = (event: ReactPointerEvent<HTMLElement>, i: number, mode: BlockMode) => {
    if (locked) return;
    onMovePointerDown(event, item, i, mode);
  };
  const { inDur, outDur } = phaseDurations(item);
  return (
    <div
      className={`tl-bar${selected ? ' selected' : ''}${locked ? ' locked' : ''}`}
      style={{ left: item.start * pps, width: Math.max(2, (item.end - item.start) * pps) }}
      onPointerDown={(event) => press(event, 'move')}
      title={locked ?? `${item.name}: ${item.start.toFixed(2)}s – ${item.end.toFixed(2)}s`}
    >
      <div className="tl-bar-in" style={{ width: inDur * pps }} />
      <div className="tl-bar-out" style={{ width: outDur * pps }} />
      {item.glow &&
        glowSpans(item, item.glow, spanOf).map((span, i) => (
          <div
            key={i}
            className="tl-bar-glow"
            style={{ left: (span.start - item.start) * pps, width: (span.end - span.start) * pps, background: item.glow!.color }}
          />
        ))}
      {moves?.map((m, i) => (
        <div
          key={i}
          className="tl-bar-move"
          style={{ left: (m.start - item.start) * pps, width: Math.max(4, (m.end - m.start) * pps) }}
          title={`Move ${i + 1}: ${m.start.toFixed(2)}s – ${m.end.toFixed(2)}s`}
          onPointerDown={(event) => pressMove(event, i, 'move')}
        >
          <div className="tl-move-edge left" onPointerDown={(event) => pressMove(event, i, 'start')} />
          <div className="tl-move-edge right" onPointerDown={(event) => pressMove(event, i, 'end')} />
        </div>
      ))}
      {marks.map((t, i) => (
        <span key={i} className="tl-sound-mark" style={{ left: (t - item.start) * pps }} />
      ))}
      <span className="tl-bar-label">{item.name}</span>
      <div className="tl-edge left" onPointerDown={(event) => press(event, 'start')} />
      <div className="tl-edge right" onPointerDown={(event) => press(event, 'end')} />
    </div>
  );
}
