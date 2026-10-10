import { useMemo } from 'react';
import type { Anim, AnimType, FontWeight, Heads, Item, ItemStyle, Link, LinkEnd, Route, Side, TextProps } from '../model/types';
import { ANIM_LABELS, COMMON_ANIMS, EASING_LABELS, EASINGS, inAnimsFor } from '../model/defaults';
import { defaultLabel, linkLabel } from '../model/createItem';
import { defaultRoute, endCenter, withEnd } from '../model/links';
import { drawContext, linkPath } from '../render/describe';
import { useEditor } from '../store/useEditor';
import { IconButton } from '../ui/IconButton';
import { ColorField, NumberField, Section, SelectField, useEditGesture } from './fields';
import { IconPicker } from './IconPicker';

const WEIGHTS: { value: FontWeight; label: string }[] = [
  { value: 400, label: 'Regular' },
  { value: 500, label: 'Medium' },
  { value: 600, label: 'Semibold' },
  { value: 700, label: 'Bold' },
];

const ALIGNS: { value: TextProps['align']; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
];

export function PropertiesPanel() {
  const item = useEditor((s) => s.project.items.find((i) => i.id === s.selectedId) ?? null);
  return (
    <div className="props">
      {item ? (
        <ItemProperties key={item.id} item={item} />
      ) : (
        <div className="empty-state">
          <p>Select an item on the canvas or in the timeline to edit it.</p>
          <p className="hint">
            Add shapes, text and icons from the left panel. Space plays, ⌫ deletes, ⌘D duplicates, ⌘Z undoes.
          </p>
        </div>
      )}
    </div>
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
              {item.type !== 'text' && <NumberField label="W" value={item.width} min={1} onChange={(width) => update({ width })} />}
              {item.type !== 'text' && !isLine && (
                <NumberField label="H" value={item.height} min={1} onChange={(height) => update({ height })} />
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
              <button type="button" className="link-btn" onClick={() => update({ text: defaultLabel() })}>
                Add
              </button>
            )
          }
        >
          {item.text && <TextFields text={item.text} onChange={setText} />}
        </Section>
      )}

      <Section title="Timing">
        <div className="grid2">
          <NumberField label="Start" value={item.start} step={0.1} min={0} suffix="s" onChange={(start) => update({ start })} />
          <NumberField label="End" value={item.end} step={0.1} min={0} suffix="s" onChange={(end) => update({ end })} />
        </div>
      </Section>

      <AnimSection title="Animation in" anim={item.animIn} types={inAnimsFor(item.type)} onChange={(animIn) => update({ animIn })} />
      <AnimSection title="Animation out" anim={item.animOut} types={COMMON_ANIMS} onChange={(animOut) => update({ animOut })} />
    </>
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
  const targets = project.items.filter((other) => other.id !== item.id && !other.link);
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
          onChange={(e) => update({ text: e.target.value ? { ...(label ?? linkLabel('')), content: e.target.value } : undefined })}
          {...gesture}
        />
      </label>
      {label && <NumberField label="Size" value={label.fontSize} min={8} max={400} onChange={(fontSize) => update({ text: { ...label, fontSize } })} />}
    </div>
  );
}
