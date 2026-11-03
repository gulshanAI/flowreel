import { MovesSection } from './MovesSection';
import { useEffect, useMemo, useState } from 'react';
import type { Anim, AnimType, FontWeight, Glow, GlowWindow, Heads, Item, ItemStyle, Link, LinkEnd, Loop, LoopType, Meter, Route, Side, TextProps } from '../model/types';
import { ANIM_LABELS, COMMON_ANIMS, EASING_LABELS, EASINGS, inAnimsFor } from '../model/defaults';
import { defaultLabel, linkLabel, meterLabel } from '../model/createItem';
import { defaultRoute, endCenter, newFlow, withEnd } from '../model/links';
import { levelText, parseLevel, smoothLevel, toSmooth, toSteps } from '../model/meter';
import { settledLength } from '../engine/resolveItem';
import { ridersOf } from '../engine/move';
import { LOOP_TYPES, newLoop } from '../engine/loop';
import { GLOW_FADE, MAX_GLOW_WINDOWS, MIN_GLOW_WINDOW, newGlow } from '../engine/glow';
import { drawContext, linkPath } from '../render/describe';
import { joinedLines, stepMembership } from '../engine/steps';
import { useEditor } from '../store/useEditor';
import { projectLook } from '../model/theme';
import { IconButton } from '../ui/IconButton';
import { ColorField, NumberField, Section, SelectField, useEditGesture } from './fields';
import { CanvasSizeField } from './CanvasSizeField';
import { ImageSection } from './ImageSection';
import { IconPicker } from './IconPicker';
import { BackgroundSection } from './BackgroundSection';
import { ClipProperties } from './ClipProperties';
import { SoundSection } from './SoundSection';
import { StepsSection } from './StepsSection';
import { CaptionStyleSection, StepProperties } from './StepProperties';

const WEIGHTS: { value: FontWeight; label: string }[] = [
  { value: 400, label: 'Regular' },
  { value: 500, label: 'Medium' },
  { value: 600, label: 'Semibold' },
  { value: 700, label: 'Bold' },
  { value: 800, label: 'ExtraBold' },
];

/** The project's theme and font, read when a new label, flow, loop or glow is made so it takes the scene's look. */
const currentLook = () => projectLook(useEditor.getState().project);

const ALIGNS: { value: TextProps['align']; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
];

/** On a phone (`phone`), nothing selected also shows the canvas size and length, which its top bar has no room for. */
export function PropertiesPanel({ phone = false }: { phone?: boolean }) {
  const item = useEditor((s) => s.project.items.find((i) => i.id === s.selectedId) ?? null);
  const clip = useEditor((s) => s.project.sounds?.find((c) => c.id === s.selectedId) ?? null);
  const step = useEditor((s) => s.project.steps?.find((st) => st.id === s.selectedId) ?? null);
  return (
    <div className="props">
      {item ? (
        <ItemProperties key={item.id} item={item} />
      ) : clip ? (
        <ClipProperties key={clip.id} clip={clip} />
      ) : step ? (
        <StepProperties key={step.id} step={step} />
      ) : (
        <>
          {phone && <CanvasSection />}
          <BackgroundSection />
          <CaptionStyleSection />
          <div className="empty-state">
            <p>Select an item on the canvas or in the timeline to edit it.</p>
            <p className="hint">
              {phone
                ? 'Tap Add to place shapes, text and icons. Tap an item to edit it, drag to move it, and use two fingers to zoom the canvas.'
                : 'Add shapes, text and icons from the left panel. Space plays, ⌫ deletes, ⌘D duplicates, ⌘Z undoes.'}
            </p>
          </div>
        </>
      )}
    </div>
  );
}

/** Canvas size and length. */
function CanvasSection() {
  const duration = useEditor((s) => s.project.duration);
  const { updateProject } = useEditor.getState();
  return (
    <Section title="Canvas">
      <div className="canvas-size">
        <CanvasSizeField />
      </div>
      <NumberField label="Length" value={duration} min={1} max={120} suffix="s" commitOnBlur onChange={(value) => updateProject({ duration: value })} />
    </Section>
  );
}

function ItemProperties({ item }: { item: Item }) {
  const { updateItem, removeItem, duplicateItem, moveLayer } = useEditor.getState();
  const update = (patch: Partial<Item>) => updateItem(item.id, patch);
  const setStyle = (patch: Partial<ItemStyle>) => update({ style: { ...item.style, ...patch } });
  const setText = (patch: Partial<TextProps>) => {
    if (item.text) update({ text: { ...item.text, ...patch } });
  };
  const isLine = item.type === 'line' || item.type === 'arrow';
  const isShape = item.type === 'rect' || item.type === 'circle';
  const isMeter = item.type === 'meter';
  const isConnector = !!item.link;
  const nameGesture = useEditGesture();

  return (
    <>
      <div className="props-head">
        <input
          className="name-input"
          value={item.name}
          aria-label="Item name"
          onChange={(e) => update({ name: e.target.value })}
          {...nameGesture}
        />
        <div className="icon-actions">
          <IconButton icon="arrow-up" title="Bring forward" onClick={() => moveLayer(item.id, 'up')} />
          <IconButton icon="arrow-down" title="Send backward" onClick={() => moveLayer(item.id, 'down')} />
          <IconButton icon="copy" title="Duplicate (⌘D)" onClick={() => duplicateItem(item.id)} />
          <IconButton icon="trash" title="Delete (⌫)" onClick={() => removeItem(item.id)} />
        </div>
      </div>

      <Section title="Layout">
        <div className="grid2">
          {!isConnector && (
            <>
              <NumberField label="X" value={item.x} onChange={(x) => update({ x })} />
              <NumberField label="Y" value={item.y} onChange={(y) => update({ y })} />
              {item.type !== 'text' && <NumberField label="W" value={item.width} min={1} onChange={(width) => update(item.image?.shape === 'circle' ? { width, height: width } : { width })} />}
              {item.type !== 'text' && !isLine && (
                <NumberField label="H" value={item.height} min={1} onChange={(height) => update(item.image?.shape === 'circle' ? { width: height, height } : { height })} />
              )}
              <NumberField label="Rotate" value={item.rotation} suffix="°" onChange={(rotation) => update({ rotation })} />
            </>
          )}
          <NumberField
            label="Opacity"
            value={Math.round(item.opacity * 100)}
            min={0}
            max={100}
            suffix="%"
            onChange={(value) => update({ opacity: value / 100 })}
          />
        </div>
      </Section>

      {item.type === 'image' && item.image && <ImageSection item={item} update={update} />}

      {isShape && (
        <Section title="Style">
          <div className="grid2">
            <ColorField label="Fill" value={item.style.fill} allowNone onChange={(fill) => setStyle({ fill })} />
            <ColorField label="Border" value={item.style.stroke} allowNone onChange={(stroke) => setStyle({ stroke })} />
            <NumberField label="Border W" value={item.style.strokeWidth} min={0} onChange={(strokeWidth) => setStyle({ strokeWidth })} />
            {item.type === 'rect' && (
              <NumberField label="Radius" value={item.style.cornerRadius} min={0} onChange={(cornerRadius) => setStyle({ cornerRadius })} />
            )}
          </div>
        </Section>
      )}

      {(isLine || item.type === 'icon') && (
        <Section title="Style">
          <div className="grid2">
            <ColorField label="Color" value={item.style.stroke} onChange={(stroke) => setStyle({ stroke })} />
            <NumberField
              label="Thickness"
              value={item.style.strokeWidth}
              min={0.25}
              step={isLine ? 1 : 0.25}
              onChange={(strokeWidth) => setStyle({ strokeWidth })}
            />
          </div>
        </Section>
      )}

      {isMeter && item.meter && (
        <Section title="Style">
          <div className="grid2">
            <ColorField label="Track" value={item.style.fill} allowNone onChange={(fill) => setStyle({ fill })} />
            <ColorField label="Border" value={item.style.stroke} allowNone onChange={(stroke) => setStyle({ stroke })} />
            <NumberField label="Border W" value={item.style.strokeWidth} min={0} onChange={(strokeWidth) => setStyle({ strokeWidth })} />
            <ColorField label="Bar" value={item.meter.color} onChange={(color) => update({ meter: { ...item.meter!, color } })} />
          </div>
        </Section>
      )}

      {isMeter && item.meter && <MeterSection item={item} update={update} />}

      {isLine && item.link && <ArrowSection item={item} update={update} />}

      {item.type === 'icon' && item.icon && (
        <Section title={`Icon · ${item.icon.name}`}>
          <IconPicker selected={item.icon.name} onPick={(name) => update({ icon: { name } })} />
        </Section>
      )}

      {item.type === 'text' && item.text && (
        <Section title="Text">
          <TextFields text={item.text} onChange={setText} withPill />
        </Section>
      )}

      {isShape && (
        <Section
          title="Label"
          actions={
            item.text ? (
              <button type="button" className="link-btn" onClick={() => update({ text: undefined })}>
                Remove
              </button>
            ) : (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  const { theme, font } = currentLook();
                  update({ text: defaultLabel(theme, font) });
                }}
              >
                Add
              </button>
            )
          }
        >
          {item.text && <TextFields text={item.text} onChange={setText} />}
        </Section>
      )}

      {!isLine && <LoopSection item={item} update={update} />}
      {!isLine && <MovesSection item={item} update={update} />}
      <StepsSection item={item} />

      <GlowSection item={item} update={update} />

      <SoundSection item={item} update={update} />

      <TimingSection item={item} update={update} />

      <AnimSection title="Animation in" anim={item.animIn} types={inAnimsFor(item.type)} onChange={(animIn) => update({ animIn })} />
      <AnimSection title="Animation out" anim={item.animOut} types={COMMON_ANIMS} onChange={(animOut) => update({ animOut })} />
    </>
  );
}

/** Start and end, or why they don't apply: steps time the item, or it's a line that shows while its ends are on screen. */
function TimingSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const project = useEditor((s) => s.project);
  const hint = stepMembership(project.steps ?? []).has(item.id)
    ? 'Timed by steps'
    : joinedLines(project).has(item.id)
      ? 'Shows while both of its ends are on screen'
      : undefined;
  return (
    <Section title="Timing">
      {hint ? (
        <p className="hint">{hint}</p>
      ) : (
        <div className="grid2">
          <NumberField label="Start" value={item.start} step={0.1} min={0} suffix="s" onChange={(start) => update({ start })} />
          <NumberField label="End" value={item.end} step={0.1} min={0} suffix="s" onChange={(end) => update({ end })} />
        </div>
      )}
    </Section>
  );
}

function TextFields({ text, onChange, withPill = false }: { text: TextProps; onChange: (patch: Partial<TextProps>) => void; withPill?: boolean }) {
  const contentGesture = useEditGesture();
  return (
    <>
      <textarea
        className="textarea"
        value={text.content}
        aria-label="Text content"
        onChange={(e) => onChange({ content: e.target.value })}
        {...contentGesture}
      />
      <div className="grid2">
        <NumberField label="Size" value={text.fontSize} min={8} max={400} onChange={(fontSize) => onChange({ fontSize })} />
        <SelectField label="Weight" value={text.fontWeight} options={WEIGHTS} onChange={(fontWeight) => onChange({ fontWeight })} />
        <ColorField label="Color" value={text.color} onChange={(color) => onChange({ color })} />
        <SelectField label="Align" value={text.align} options={ALIGNS} onChange={(align) => onChange({ align })} />
      </div>
      {withPill && (
        <>
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={text.pill.enabled}
              onChange={(e) => onChange({ pill: { ...text.pill, enabled: e.target.checked } })}
            />
            Highlight pill
          </label>
          {text.pill.enabled && (
            <div className="grid2">
              <ColorField label="Pill" value={text.pill.color} onChange={(color) => onChange({ pill: { ...text.pill, color } })} />
              <NumberField
                label="Padding"
                value={text.pill.padding}
                min={0}
                max={200}
                onChange={(padding) => onChange({ pill: { ...text.pill, padding } })}
              />
            </div>
          )}
        </>
      )}
    </>
  );
}

function AnimSection({ title, anim, types, onChange }: { title: string; anim: Anim; types: AnimType[]; onChange: (anim: Anim) => void }) {
  return (
    <Section title={title}>
      <SelectField
        label="Type"
        value={anim.type}
        options={types.map((type) => ({ value: type, label: ANIM_LABELS[type] }))}
        onChange={(type) => onChange({ ...anim, type })}
      />
      {anim.type !== 'none' && (
        <div className="grid2">
          <NumberField label="Duration" value={anim.duration} step={0.1} min={0} suffix="s" onChange={(duration) => onChange({ ...anim, duration })} />
          <SelectField
            label="Ease"
            value={anim.easing}
            options={EASINGS.map((easing) => ({ value: easing, label: EASING_LABELS[easing] }))}
            onChange={(easing) => onChange({ ...anim, easing })}
          />
        </div>
      )}
    </Section>
  );
}

const SIDE_OPTIONS: { value: Side | ''; label: string }[] = [
  { value: '', label: 'Auto' },
  { value: 'top', label: 'Top' },
  { value: 'right', label: 'Right' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'left', label: 'Left' },
];

const ROUTE_OPTIONS: { value: Route; label: string }[] = [
  { value: 'elbow', label: 'Elbow' },
  { value: 'curve', label: 'Curve' },
  { value: 'straight', label: 'Straight' },
];

const HEAD_OPTIONS: { value: Heads; label: string }[] = [
  { value: 'end', label: 'End' },
  { value: 'start', label: 'Start' },
  { value: 'both', label: 'Both' },
  { value: 'none', label: 'None' },
];

const LINE_OPTIONS: { value: 'solid' | 'dashed'; label: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
];

function ArrowSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const link = item.link!;
  const project = useEditor((s) => s.project);
  const path = useMemo(() => linkPath(item, drawContext(project, () => undefined)), [item, project]);
  const riders = ridersOf(project.items, item.id);
  const targets = project.items.filter((other) => other.id !== item.id && !other.link && !riders.has(other.id));
  const itemOptions = [{ value: '', label: 'Free point' }, ...targets.map((other) => ({ value: other.id, label: other.name }))];
  const setLink = (patch: Partial<Link>) => update({ link: { ...link, ...patch } });

  const setEnd = (which: 'from' | 'to', id: string) => {
    const other = which === 'from' ? link.to : link.from;
    if (id && 'item' in other && other.item === id) return; // the same item at both ends
    const here = which === 'from' ? path[0] : path[path.length - 1];
    const end: LinkEnd = id ? { item: id } : { point: here ?? endCenter(link[which], project.items, [project.width / 2, project.height / 2]) };
    const next = withEnd(link, which, end);
    // A route still at its default follows the default for the new ends.
    const route = link.route === defaultRoute(link.from, link.to) ? defaultRoute(next.from, next.to) : link.route;
    update({ link: { ...next, route } });
  };

  const setSide = (which: 'from' | 'to', side: Side | '') => {
    const end = link[which];
    if ('item' in end) update({ link: withEnd(link, which, side ? { item: end.item, side } : { item: end.item }) });
  };

  return (
    <Section title={item.type === 'arrow' ? 'Arrow' : 'Line'}>
      {(['from', 'to'] as const).map((which) => {
        const end = link[which];
        return (
          <div key={which} className="grid2">
            <SelectField
              label={which === 'from' ? 'From' : 'To'}
              value={'item' in end ? end.item : ''}
              options={itemOptions}
              onChange={(id) => setEnd(which, id)}
            />
            {'item' in end ? (
              <SelectField label="Side" value={end.side ?? ''} options={SIDE_OPTIONS} onChange={(side) => setSide(which, side)} />
            ) : (
              <span className="field muted">free point</span>
            )}
          </div>
        );
      })}
      <div className="grid2">
        <SelectField label="Route" value={link.route} options={ROUTE_OPTIONS} onChange={(route) => setLink({ route })} />
        <SelectField label="Line" value={link.dash ? 'dashed' : 'solid'} options={LINE_OPTIONS} onChange={(style) => setLink({ dash: style === 'dashed' })} />
        {item.type === 'arrow' && <SelectField label="Heads" value={link.heads} options={HEAD_OPTIONS} onChange={(heads) => setLink({ heads })} />}
      </div>
      <div className="grid2">
        <NumberField
          label="Flow"
          value={link.flow?.dots ?? 0}
          min={0}
          max={50}
          onChange={(dots) => setLink({ flow: dots >= 1 ? { ...(link.flow ?? { ...newFlow(dots), color: currentLook().theme.colors.accent }), dots: Math.round(dots) } : undefined })}
        />
        {link.flow && <NumberField label="Speed" value={link.flow.speed} min={40} max={2000} step={20} onChange={(speed) => setLink({ flow: { ...link.flow!, speed } })} />}
        {link.flow && <ColorField label="Dots" value={link.flow.color} onChange={(color) => setLink({ flow: { ...link.flow!, color } })} />}
      </div>
      <LabelField item={item} update={update} />
    </Section>
  );
}

function LabelField({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const gesture = useEditGesture();
  const label = item.text;
  return (
    <div className="grid2">
      <label className="field">
        <span className="field-label">Label</span>
        <input
          className="field-text"
          value={label?.content ?? ''}
          placeholder="none"
          aria-label="Label"
          onChange={(e) => {
            const { theme, font } = currentLook();
            update({ text: e.target.value ? { ...(label ?? linkLabel('', undefined, theme, font)), content: e.target.value } : undefined });
          }}
          {...gesture}
        />
      </label>
      {label && <NumberField label="Size" value={label.fontSize} min={8} max={400} onChange={(fontSize) => update({ text: { ...label, fontSize } })} />}
    </div>
  );
}

const LEVEL_MODES: { value: 'smooth' | 'steps'; label: string }[] = [
  { value: 'smooth', label: 'Smooth' },
  { value: 'steps', label: 'Steps' },
];

function MeterSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const meter = item.meter!;
  const level = meter.level;
  const setMeter = (patch: Partial<Meter>) => update({ meter: { ...meter, ...patch } });
  const stepsText = 'steps' in level ? (levelText(level) as string[]).join(', ') : '';
  const [draft, setDraft] = useState(stepsText);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(stepsText), [stepsText]);
  const gesture = useEditGesture();
  const label = item.text;
  const commitSteps = () => {
    const parsed = parseLevel(draft);
    if ('error' in parsed) setError(parsed.error);
    else {
      setError(null);
      setMeter({ level: parsed });
    }
  };
  return (
    <Section title="Meter">
      <div className="grid2">
        <label className="field">
          <span className="field-label">Label</span>
          <input
            className="field-text"
            value={label?.content ?? ''}
            placeholder="none"
            aria-label="Meter label"
            onChange={(e) => {
              const { theme, font } = currentLook();
              update({ text: e.target.value ? { ...(label ?? meterLabel('', undefined, theme, font)), content: e.target.value } : undefined });
            }}
            {...gesture}
          />
        </label>
        {label && <NumberField label="Size" value={label.fontSize} min={8} max={400} onChange={(fontSize) => update({ text: { ...label, fontSize } })} />}
      </div>
      <SelectField
        label="Level"
        value={'steps' in level ? 'steps' : 'smooth'}
        options={LEVEL_MODES}
        onChange={(mode) => {
          setError(null);
          setMeter({ level: mode === 'steps' ? toSteps(level, settledLength(item)) : toSmooth(level, settledLength(item)) });
        }}
      />
      {'steps' in level ? (
        <label className="field">
          <span className="field-label">Steps</span>
          <input
            className="field-text"
            value={draft}
            aria-label="Steps"
            placeholder="1s 20%, 3s 55%"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitSteps}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitSteps();
            }}
          />
        </label>
      ) : (
        <div className="grid2">
          <NumberField label="From" value={level.from} min={0} max={100} suffix="%" onChange={(from) => setMeter({ level: smoothLevel(from, level.to, level.over) })} />
          <NumberField label="To" value={level.to} min={0} max={100} suffix="%" onChange={(to) => setMeter({ level: smoothLevel(level.from, to, level.over) })} />
          <NumberField
            label="Over"
            value={level.over ?? 0}
            min={0}
            step={0.1}
            suffix="s"
            onChange={(over) => setMeter({ level: smoothLevel(level.from, level.to, over) })}
          />
        </div>
      )}
      {error && <p className="field-error">{error}</p>}
      <label className="toggle-row">
        <input type="checkbox" checked={meter.warn} onChange={(e) => setMeter({ warn: e.target.checked })} />
        Warning colours
      </label>
      <label className="toggle-row">
        <input type="checkbox" checked={meter.percent} onChange={(e) => setMeter({ percent: e.target.checked })} />
        Show %
      </label>
    </Section>
  );
}

const LOOP_OPTIONS: { value: LoopType | ''; label: string }[] = [
  { value: '', label: 'None' },
  ...LOOP_TYPES.map((type) => ({ value: type, label: type[0].toUpperCase() + type.slice(1) })),
];

const TRIGGER_OPTIONS: { value: Loop['on']; label: string }[] = [
  { value: 'rhythm', label: 'Rhythm' },
  { value: 'arrivals', label: 'Arriving dots' },
];

function LoopSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const project = useEditor((s) => s.project);
  const loop = item.loop;
  const setLoop = (patch: Partial<Loop>) => update({ loop: { ...loop!, ...patch } });
  const startOptions = [
    { value: '', label: 'When it appears' },
    ...project.items.filter((other) => other.id !== item.id).map((other) => ({ value: other.id, label: `When ${other.name} appears` })),
    ...(project.steps ?? []).map((step, k) => ({ value: step.id, label: `When step ${k + 1} starts` })),
  ];
  // A new type brings its own length and spacing; the rest of the settings carry over.
  const setType = (type: LoopType | '') => {
    if (!type) update({ loop: undefined });
    else update({ loop: { ...newLoop(type), color: currentLook().theme.colors.accent, ...(loop && { repeat: loop.repeat, start: loop.start, on: loop.on, strength: loop.strength, color: loop.color }) } });
  };
  return (
    <Section title="Loop">
      <SelectField label="Loop" value={loop?.type ?? ''} options={LOOP_OPTIONS} onChange={setType} />
      {loop && (
        <>
          <div className="grid2">
            <NumberField
              label="Length"
              value={loop.duration}
              min={0.05}
              step={0.1}
              suffix="s"
              onChange={(duration) => setLoop({ duration, every: Math.max(loop.every, duration) })}
            />
            {loop.on === 'rhythm' && (
              <NumberField label="Every" value={loop.every} min={loop.duration} step={0.1} suffix="s" onChange={(every) => setLoop({ every: Math.max(every, loop.duration) })} />
            )}
            <NumberField label="Repeat" value={loop.repeat ?? 0} min={0} onChange={(n) => setLoop({ repeat: n >= 1 ? Math.round(n) : null })} />
            <SelectField label="Trigger" value={loop.on} options={TRIGGER_OPTIONS} onChange={(on) => setLoop({ on })} />
          </div>
          <SelectField
            label="Start"
            value={loop.start.item ?? ''}
            options={startOptions}
            onChange={(id) => setLoop({ start: id ? { item: id, delay: loop.start.delay } : { delay: loop.start.delay } })}
          />
          <div className="grid2">
            <NumberField label="Delay" value={loop.start.delay} min={0} step={0.1} suffix="s" onChange={(delay) => setLoop({ start: { ...loop.start, delay } })} />
            <NumberField label="Strength" value={loop.strength} min={0.1} max={5} step={0.1} onChange={(strength) => setLoop({ strength })} />
            {loop.type === 'ping' && <ColorField label="Ring" value={loop.color} onChange={(color) => setLoop({ color })} />}
          </div>
          <p className="hint">Repeat 0 = forever. Arriving dots: one cycle per flow dot that reaches this item.</p>
        </>
      )}
    </Section>
  );
}

/** A 2 s window, fully lit at the playhead (it starts one fade earlier), kept inside the item's time on screen. */
function windowAt(item: Item, time: number): GlowWindow {
  const from = Math.min(Math.max(time - GLOW_FADE, item.start), Math.max(item.start, item.end - MIN_GLOW_WINDOW));
  return { from, to: Math.min(item.end, from + 2) };
}

function GlowSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const glow = item.glow;
  const setGlow = (patch: Partial<Glow>) => update({ glow: { ...glow!, ...patch } });
  const setWindow = (index: number, next: GlowWindow) => setGlow({ windows: glow!.windows.map((w, i) => (i === index ? next : w)) });
  const removeWindow = (index: number) => {
    const windows = glow!.windows.filter((_, i) => i !== index);
    update({ glow: windows.length ? { ...glow!, windows } : undefined });
  };
  const whenOptions = [
    { value: '', label: 'Time' },
    ...project.items.filter((other) => other.id !== item.id).map((other) => ({ value: other.id, label: `While ${other.name} is on screen` })),
    ...(project.steps ?? []).map((step, k) => ({ value: step.id, label: `While step ${k + 1}${step.say ? ` · ${step.say}` : ''} is on` })),
  ];
  return (
    <Section
      title="Glow"
      actions={
        <button type="button" className="link-btn" onClick={() => update({ glow: glow ? undefined : { ...newGlow([windowAt(item, time)]), color: currentLook().theme.colors.accent } })}>
          {glow ? 'Remove' : 'Add'}
        </button>
      }
    >
      {glow && (
        <>
          {glow.windows.map((w, index) => (
            <div key={index} className="glow-window">
              <SelectField
                label="When"
                value={'item' in w ? w.item : ''}
                options={whenOptions}
                onChange={(id) => setWindow(index, id ? { item: id } : windowAt(item, time))}
              />
              <IconButton icon="x" title="Remove this window" onClick={() => removeWindow(index)} />
              {!('item' in w) && (
                <div className="grid2">
                  <NumberField label="From" value={w.from} min={0} step={0.1} suffix="s" onChange={(from) => setWindow(index, { ...w, from })} />
                  <NumberField label="To" value={w.to ?? item.end} min={0} step={0.1} suffix="s" onChange={(to) => setWindow(index, { ...w, to })} />
                </div>
              )}
            </div>
          ))}
          {glow.windows.length < MAX_GLOW_WINDOWS && (
            <button type="button" className="link-btn glow-add" onClick={() => setGlow({ windows: [...glow.windows, windowAt(item, time)] })}>
              + Glow here
            </button>
          )}
          <div className="grid2">
            <ColorField label="Color" value={glow.color} onChange={(color) => setGlow({ color })} />
            <NumberField label="Strength" value={glow.strength} min={0.1} max={5} step={0.1} onChange={(strength) => setGlow({ strength })} />
          </div>
          <label className="toggle-row">
            <input type="checkbox" checked={glow.breathe} onChange={(e) => setGlow({ breathe: e.target.checked })} />
            Breathe
          </label>
          <label className="toggle-row">
            <input type="checkbox" checked={glow.focus} onChange={(e) => setGlow({ focus: e.target.checked })} />
            Spotlight (dim everything else)
          </label>
          <p className="hint">Times are video time. &ldquo;While … is on screen&rdquo; follows a caption, so the glow matches the explanation.</p>
        </>
      )}
    </Section>
  );
}
