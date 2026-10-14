import { useRef, useState } from 'react';
import type { Item, ItemStyle, PanDirection } from '../model/types';
import { useFiles } from '../assets/files';
import { DEFAULT_ZOOM, IMAGE_ACCEPT } from '../model/image';
import { clamp } from '../model/math';
import { Icon } from '../ui/Icon';
import { ColorField, NumberField, Section, SelectField } from './fields';
import { withImage } from './imageEdits';

type ZoomChoice = 'none' | 'in' | 'out';
type PanChoice = 'none' | PanDirection;

/** The picture, how it sits in its frame, the frame's look, and the slow zoom or pan. */
export function ImageSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const images = useFiles((s) => s.images);
  const replaceRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const image = item.image!;
  const setStyle = (patch: Partial<ItemStyle>) => update({ style: { ...item.style, ...patch } });
  const names = images.some((meta) => meta.name === image.file) ? images.map((meta) => meta.name) : [image.file, ...images.map((meta) => meta.name)];

  const replace = async (file: File) => {
    setProblem(null);
    try {
      const name = await useFiles.getState().addImage(file, file.name);
      update(withImage(item, { file: name }));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Section title="Image">
      <div className="grid2">
        <SelectField label="Picture" value={image.file} options={names.map((name) => ({ value: name, label: name }))} onChange={(file) => update(withImage(item, { file }))} />
        <button type="button" className="btn" onClick={() => replaceRef.current?.click()}>
          <Icon name="upload" size={14} />
          Replace…
        </button>
        <input
          ref={replaceRef}
          type="file"
          accept={IMAGE_ACCEPT}
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void replace(file);
            event.target.value = '';
          }}
        />
        <SelectField
          label="Fit"
          value={image.fit}
          options={[
            { value: 'cover', label: 'Fill (crop)' },
            { value: 'contain', label: 'Whole picture' },
          ]}
          onChange={(fit) => update(withImage(item, { fit }))}
        />
        <SelectField
          label="Shape"
          value={image.shape}
          options={[
            { value: 'rect', label: 'Rectangle' },
            { value: 'circle', label: 'Circle' },
          ]}
          onChange={(shape) => update(withImage(item, { shape }))}
        />
        {image.shape === 'rect' && <NumberField label="Corners" value={item.style.cornerRadius} min={0} onChange={(cornerRadius) => setStyle({ cornerRadius })} />}
        <ColorField label="Border" value={item.style.stroke} allowNone onChange={(stroke) => setStyle({ stroke })} />
        <NumberField label="Border W" value={item.style.strokeWidth} min={0} onChange={(strokeWidth) => setStyle({ strokeWidth })} />
        <ColorField label="Fill" value={item.style.fill} allowNone onChange={(fill) => setStyle({ fill })} />
        <SelectField<ZoomChoice>
          label="Zoom"
          value={image.zoom?.direction ?? 'none'}
          options={[
            { value: 'none', label: 'None' },
            { value: 'in', label: 'Slow zoom in' },
            { value: 'out', label: 'Slow zoom out' },
          ]}
          onChange={(choice) => update(withImage(item, { zoom: choice === 'none' ? undefined : { direction: choice, amount: image.zoom?.amount ?? DEFAULT_ZOOM } }))}
        />
        {image.zoom && (
          <NumberField
            label="Amount"
            value={Math.round(image.zoom.amount * 100)}
            min={1}
            max={100}
            suffix="%"
            onChange={(value) => update(withImage(item, { zoom: { ...image.zoom!, amount: clamp(value, 1, 100) / 100 } }))}
          />
        )}
        <SelectField<PanChoice>
          label="Pan"
          value={image.pan ?? 'none'}
          options={[
            { value: 'none', label: 'None' },
            { value: 'left', label: 'Left' },
            { value: 'right', label: 'Right' },
            { value: 'up', label: 'Up' },
            { value: 'down', label: 'Down' },
          ]}
          onChange={(choice) => update(withImage(item, { pan: choice === 'none' ? undefined : choice }))}
        />
      </div>
      {problem && <p className="hint error">{problem}</p>}
    </Section>
  );
}
