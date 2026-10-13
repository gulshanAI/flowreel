import { useMemo, type ReactNode } from 'react';
import type { Easing, Item, Move, Point } from '../model/types';
import { DEFAULT_MOVE_EASING, EASING_LABELS, EASINGS, MIN_MOVE_LENGTH, MOVE_SCALE } from '../model/defaults';
import { round2 } from '../model/math';
import { linksTo } from '../model/links';
import { basePose, moveColorKeys, poseAt, restCenter, slotAt, type MoveColorKey, type MoveLookup } from '../engine/move';
import { drawContext } from '../render/describe';
import { dragBlock } from '../timeline/moveBlocks';
import { useEditor } from '../store/useEditor';
import { IconButton } from '../ui/IconButton';
import { ColorField, NumberField, Section, SelectField } from './fields';

type Goal = 'stay' | 'place' | 'along';
const EASING_OPTIONS = EASINGS.map((value) => ({ value, label: EASING_LABELS[value] }));
const roundPoint = ([x, y]: Point): Point => [round2(x), round2(y)];

/** How many things a move changes; where it goes counts as one. */
const changeCount = (m: Move) =>
  (m.to || m.along ? 1 : 0) + [m.scale, m.rotation, m.opacity, m.fill, m.border, m.color].filter((v) => v !== undefined).length;

function colorLabel(item: Item, key: MoveColorKey): string {
  if (key === 'fill') return 'Fill';
  if (key === 'border') return 'Border';
  return item.type === 'meter' ? 'Bar' : item.type === 'icon' ? 'Color' : 'Text color';
}

export function MovesSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const { setTime } = useEditor.getState();
  const ctx = useMemo(() => drawContext(project, () => undefined), [project]);
  const moves = item.moves ?? [];
  const lines = project.items.filter((other) => other.link && !linksTo(other, item.id));
  const slot = slotAt(item, time);
  const setMove = (index: number, next: Move) => update({ moves: moves.map((m, i) => (i === index ? next : m)) });
  const removeMove = (index: number) => update({ moves: moves.length > 1 ? moves.filter((_, i) => i !== index) : undefined });
  const addMove = () => {
    if (!slot) return;
    const center = poseAt(item, time, ctx)?.center ?? restCenter(item);
    update({ moves: [...moves, { ...slot, easing: DEFAULT_MOVE_EASING, to: roundPoint(center) }].sort((a, b) => a.start - b.start) });
    setTime(slot.end);
  };
  return (
    <Section
      title="Moves"
      actions={
        <button type="button" className="link-btn" disabled={!slot} title={slot ? 'Add a move ending at the playhead' : 'The playhead is inside a move'} onClick={addMove}>
          + Add move
        </button>
      }
    >
      {moves.map((move, index) => (
        <MoveRow
          key={index}
          item={item}
          move={move}
          index={index}
          moves={moves}
          lines={lines}
          lookup={ctx}
          duration={project.duration}
          onChange={(next) => setMove(index, next)}
          onRemove={() => removeMove(index)}
        />
      ))}
      <p className="hint">Drag the item on the canvas at the playhead to make a move, or to change where one ends.</p>
    </Section>
  );
}

interface MoveRowProps {
  item: Item;
  move: Move;
  index: number;
  moves: Move[];
  lines: Item[];
  lookup: MoveLookup;
  duration: number;
  onChange: (move: Move) => void;
  onRemove: () => void;
}

function MoveRow({ item, move, index, moves, lines, lookup, duration, onChange, onRemove }: MoveRowProps) {
  const goal: Goal = move.along ? 'along' : move.to ? 'place' : 'stay';
  const last = changeCount(move) === 1;
  const base = basePose(item);
  const allItems = useEditor((s) => s.project.items);
  /** The picker always lists the stored line, even if it is gone or now attached to this item. */
  const lineOptions = lines.map((line) => ({ value: line.id, label: line.name }));
  if (move.along && !lineOptions.some((o) => o.value === move.along!.line)) {
    const stored = allItems.find((other) => other.id === move.along!.line);
    lineOptions.unshift({ value: move.along.line, label: stored ? `${stored.name} (attached to this item)` : 'Missing line' });
  }
  const goalOptions: { value: Goal; label: string }[] = [
    ...(last && goal !== 'stay' ? [] : [{ value: 'stay' as Goal, label: 'Stays where it is' }]),
    { value: 'place', label: 'Goes to a place' },
    ...(lines.length || move.along ? [{ value: 'along' as Goal, label: 'Travels along a line' }] : []),
  ];
  const setGoal = (next: Goal) => {
    const { to: _to, along: _along, ...rest } = move;
    if (next === 'stay') onChange(rest);
    else if (next === 'place') onChange({ ...rest, to: roundPoint(poseAt(item, move.end, lookup)?.center ?? restCenter(item)) });
    else if (lines.length) {
      const { rotation: _rotation, ...still } = rest;
      onChange({ ...still, along: { line: lines[0].id, reverse: false, turn: false } });
    }
  };
  /** A target with an on/off box; the last thing a move changes can't be turned off. */
  const target = (key: 'scale' | 'rotation' | 'opacity' | MoveColorKey, label: string, start: number | string, field: ReactNode, disabled = false) => {
    const on = move[key] !== undefined;
    return (
      <div key={key} className="move-target">
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={on}
            disabled={disabled || (on && last)}
            onChange={(event) => {
              if (event.target.checked) onChange({ ...move, [key]: start } as Move);
              else {
                const next = { ...move };
                delete next[key];
                onChange(next);
              }
            }}
          />
          {label}
        </label>
        {on && field}
      </div>
    );
  };
  return (
    <div className="move-row">
      <div className="move-head">
        <span>
          Move {index + 1} · {move.start.toFixed(1)}–{move.end.toFixed(1)} s
        </span>
        <IconButton icon="x" title="Remove this move" onClick={onRemove} />
      </div>
      <div className="grid2">
        <NumberField label="Start" value={move.start} min={0} step={0.1} suffix="s" onChange={(start) => onChange(dragBlock(moves, index, 'move', start - move.start, duration)[index])} />
        <NumberField
          label="Length"
          value={round2(move.end - move.start)}
          min={MIN_MOVE_LENGTH}
          step={0.1}
          suffix="s"
          onChange={(length) => onChange(dragBlock(moves, index, 'end', length - (move.end - move.start), duration)[index])}
        />
      </div>
      <SelectField label="Easing" value={move.easing} options={EASING_OPTIONS} onChange={(easing: Easing) => onChange({ ...move, easing })} />
      <SelectField label="It" value={goal} options={goalOptions} onChange={setGoal} />
      {move.to && (
        <div className="grid2">
          <NumberField label="X" value={move.to[0]} onChange={(x) => onChange({ ...move, to: [x, move.to![1]] })} />
          <NumberField label="Y" value={move.to[1]} onChange={(y) => onChange({ ...move, to: [move.to![0], y] })} />
        </div>
      )}
      {move.along && (
        <>
          <SelectField
            label="Line"
            value={move.along.line}
            options={lineOptions}
            onChange={(line) => onChange({ ...move, along: { ...move.along!, line } })}
          />
          <label className="toggle-row">
            <input type="checkbox" checked={move.along.reverse} onChange={(e) => onChange({ ...move, along: { ...move.along!, reverse: e.target.checked } })} />
            Backwards (end to start)
          </label>
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={move.along.turn}
              disabled={move.along.turn === false && move.rotation !== undefined && last}
              onChange={(e) => {
                const { rotation: _rotation, ...rest } = move;
                onChange({ ...(e.target.checked ? rest : move), along: { ...move.along!, turn: e.target.checked } });
              }}
            />
            Turn to face the way it goes
          </label>
        </>
      )}
      {target('scale', 'Scale', 1.2, <NumberField label="Scale" value={move.scale ?? 1} min={MOVE_SCALE[0]} max={MOVE_SCALE[1]} step={0.1} onChange={(scale) => onChange({ ...move, scale })} />)}
      {target(
        'rotation',
        'Rotation',
        round2(item.rotation + 15),
        <NumberField label="Rotation" value={move.rotation ?? item.rotation} step={1} suffix="°" onChange={(rotation) => onChange({ ...move, rotation })} />,
        !!move.along?.turn,
      )}
      {target('opacity', 'Opacity', 0.5, <NumberField label="Opacity" value={move.opacity ?? item.opacity} min={0} max={1} step={0.1} onChange={(opacity) => onChange({ ...move, opacity })} />)}
      {moveColorKeys(item.type).map((key) =>
        target(key, colorLabel(item, key), base[key], <ColorField label={colorLabel(item, key)} value={move[key] ?? base[key]} allowNone={key === 'fill'} onChange={(color) => onChange({ ...move, [key]: color } as Move)} />),
      )}
    </div>
  );
}
