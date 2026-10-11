import { useState } from 'react';
import { SIZE_PRESETS } from '../model/defaults';
import { useEditor } from '../store/useEditor';
import { NumberField } from './fields';

/** The canvas size: a preset, or a custom width and height. */
export function CanvasSizeField() {
  const width = useEditor((s) => s.project.width);
  const height = useEditor((s) => s.project.height);
  const { updateProject } = useEditor.getState();
  const presetIndex = SIZE_PRESETS.findIndex((p) => p.width === width && p.height === height);
  const [customChosen, setCustomChosen] = useState(false);
  const showCustom = customChosen || presetIndex < 0;

  return (
    <>
      <select
        className="size-select"
        aria-label="Canvas size"
        value={showCustom ? 'custom' : String(presetIndex)}
        onChange={(e) => {
          if (e.target.value === 'custom') {
            setCustomChosen(true);
            return;
          }
          setCustomChosen(false);
          const preset = SIZE_PRESETS[Number(e.target.value)];
          updateProject({ width: preset.width, height: preset.height });
        }}
      >
        {SIZE_PRESETS.map((preset, index) => (
          <option key={preset.label} value={index}>
            {preset.label}
          </option>
        ))}
        <option value="custom">Custom size…</option>
      </select>
      {showCustom && (
        <>
          <NumberField label="W" value={width} commitOnBlur onChange={(value) => updateProject({ width: value })} />
          <NumberField label="H" value={height} commitOnBlur onChange={(value) => updateProject({ height: value })} />
        </>
      )}
    </>
  );
}
