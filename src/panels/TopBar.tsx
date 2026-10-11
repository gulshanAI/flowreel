import { useState } from 'react';
import { useStore } from 'zustand';
import { SIZE_PRESETS } from '../model/defaults';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { ColorField, NumberField, useEditGesture } from './fields';
import { downloadSkill, useAiDrawer } from '../ai/drawerState';

export function TopBar({ onExport, onPattern }: { onExport: () => void; onPattern: () => void }) {
  const project = useEditor((s) => s.project);
  const { updateProject, resetProject } = useEditor.getState();
  const canUndo = useStore(useEditor.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useEditor.temporal, (s) => s.futureStates.length > 0);
  const presetIndex = SIZE_PRESETS.findIndex((p) => p.width === project.width && p.height === project.height);
  const [customChosen, setCustomChosen] = useState(false);
  const showCustom = customChosen || presetIndex < 0;
  const nameGesture = useEditGesture();

  return (
    <header className="topbar">
      <div className="brand">
        <Icon name="clapperboard" size={18} />
        <span className="wordmark">Flowreel</span>
        <span className="brand-divider" aria-hidden="true">/</span>
        <input
          className="name-input"
          value={project.name}
          aria-label="Project name"
          onChange={(e) => updateProject({ name: e.target.value })}
          {...nameGesture}
        />
      </div>
      <div className="topbar-group">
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
            <NumberField label="W" value={project.width} commitOnBlur onChange={(width) => updateProject({ width })} />
            <NumberField label="H" value={project.height} commitOnBlur onChange={(height) => updateProject({ height })} />
          </>
        )}
        <ColorField className="color" label="Background" value={project.background} onChange={(background) => updateProject({ background })} />
        <button type="button" className={`btn${project.pattern ? ' on' : ''}`} aria-label="Background pattern" title="Background pattern (grid, dots, lines…) and its motion" onClick={onPattern}>
          <Icon name="grid-3x3" size={14} />
          Pattern
        </button>
        <NumberField label="Length" value={project.duration} min={1} max={120} suffix="s" commitOnBlur onChange={(duration) => updateProject({ duration })} />
      </div>
      <div className="topbar-group">
        <button type="button" className="btn" title="Download the Flowreel skill (SKILL.md) for any AI" onClick={downloadSkill}>
          <Icon name="download" size={14} />
          Download skill
        </button>
        <button type="button" className="btn ai-btn" aria-label="Use with AI" title="Make animations with any AI" onClick={() => useAiDrawer.getState().setOpen(true)}>
          <Icon name="sparkles" size={14} />
          AI
        </button>
        <IconButton icon="undo-2" title="Undo (⌘Z)" disabled={!canUndo} onClick={() => useEditor.temporal.getState().undo()} />
        <IconButton icon="redo-2" title="Redo (⇧⌘Z)" disabled={!canRedo} onClick={() => useEditor.temporal.getState().redo()} />
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (window.confirm('Start a new project? You can undo this.')) resetProject();
          }}
        >
          New
        </button>
        <button type="button" className="btn primary" onClick={onExport}>
          <Icon name="download" size={16} />
          Export
        </button>
      </div>
    </header>
  );
}
