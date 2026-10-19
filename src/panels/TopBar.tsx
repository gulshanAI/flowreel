import { useRef } from 'react';
import { useStore } from 'zustand';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import type { Layout } from '../ui/useMediaQuery';
import { ColorField, NumberField, useEditGesture } from './fields';
import { CanvasSizeField } from './CanvasSizeField';
import { MoreMenu } from './MoreMenu';
import { downloadSkill, useAiDrawer } from '../ai/drawerState';
import { openProjectFile, saveProjectFile } from '../assets/projectFileActions';

/**
 * Desktop shows everything. Compact drops the wordmark and the background colour (Properties → Background has it) and
 * moves Download skill and New into a ⋯ menu. The phone keeps only the project, undo/redo, ⋯ and Export; its canvas
 * settings are in the Edit sheet and AI is in the tab bar.
 */
export function TopBar({ layout, onExport, onPattern }: { layout: Layout; onExport: () => void; onPattern?: () => void }) {
  const project = useEditor((s) => s.project);
  const { updateProject, resetProject } = useEditor.getState();
  const canUndo = useStore(useEditor.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useEditor.temporal, (s) => s.futureStates.length > 0);
  const nameGesture = useEditGesture();
  const desktop = layout === 'desktop';
  const startNew = () => {
    if (window.confirm('Start a new project? You can undo this.')) resetProject();
  };

  const openRef = useRef<HTMLInputElement>(null);
  const report = (error: unknown) => window.alert(error instanceof Error ? error.message : String(error));
  const fileActions = [
    { label: 'Save project file', icon: 'save', onSelect: () =>
        void saveProjectFile()
          .then((left) => left.length && window.alert(`Saved. Not included (not on this device): ${left.join(', ')}`))
          .catch(report) },
    {
      label: 'Open project file',
      icon: 'folder-open',
      onSelect: () => {
        if (window.confirm('Open a project file? This replaces the current project; you can undo it.')) openRef.current?.click();
      },
    },
    { label: 'About Flowreel', icon: 'info', onSelect: () => window.open('/about/', '_blank', 'noopener') },
  ];

  return (
    <header className="topbar">
      <input
        ref={openRef}
        type="file"
        accept=".flowreel"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void openProjectFile(file)
              .then(({ skipped, problems }) => {
                if (problems) window.alert(`Opened, but its scene code has ${problems} problem${problems === 1 ? '' : 's'}; see the Code tab.`);
                if (skipped.length) window.alert(`Opened, but some sound files were skipped: ${skipped.join('; ')}. Their sounds show as missing.`);
              })
              .catch(report);
          }
          event.target.value = '';
        }}
      />
      <div className="brand">
        <Icon name="clapperboard" size={18} />
        {desktop && (
          <>
            <span className="wordmark">Flowreel</span>
            <span className="brand-divider" aria-hidden="true">/</span>
          </>
        )}
        <input
          className="name-input"
          value={project.name}
          aria-label="Project name"
          onChange={(e) => updateProject({ name: e.target.value })}
          {...nameGesture}
        />
      </div>
      {layout !== 'phone' && (
        <div className="topbar-group">
          <CanvasSizeField />
          {desktop && <ColorField className="color" label="Background" value={project.background} onChange={(background) => updateProject({ background })} />}
          <button type="button" className={`btn${project.pattern ? ' on' : ''}`} aria-label="Background pattern" title="Background pattern (grid, dots, lines…) and its motion" onClick={onPattern}>
            <Icon name="grid-3x3" size={14} />
            Pattern
          </button>
          <NumberField label="Length" value={project.duration} min={1} max={120} suffix="s" commitOnBlur onChange={(duration) => updateProject({ duration })} />
        </div>
      )}
      <div className="topbar-group">
        {desktop && (
          <button type="button" className="btn" title="Download the Flowreel skill (SKILL.md) for any AI" onClick={downloadSkill}>
            <Icon name="download" size={14} />
            Download skill
          </button>
        )}
        {layout !== 'phone' && (
          <button type="button" className="btn ai-btn" aria-label="Use with AI" title="Make animations with any AI" onClick={() => useAiDrawer.getState().setOpen(true)}>
            <Icon name="sparkles" size={14} />
            AI
          </button>
        )}
        <IconButton icon="undo-2" title="Undo (⌘Z)" disabled={!canUndo} onClick={() => useEditor.temporal.getState().undo()} />
        <IconButton icon="redo-2" title="Redo (⇧⌘Z)" disabled={!canRedo} onClick={() => useEditor.temporal.getState().redo()} />
        {desktop ? (
          <>
            <button type="button" className="btn" onClick={startNew}>
              New
            </button>
            <MoreMenu actions={fileActions} />
          </>
        ) : (
          <MoreMenu
            actions={[
              { label: 'Download skill', icon: 'download', onSelect: downloadSkill },
              { label: 'New project', icon: 'file-plus', onSelect: startNew },
              ...fileActions,
            ]}
          />
        )}
        <button type="button" className="btn primary" aria-label="Export" onClick={onExport}>
          <Icon name="download" size={16} />
          <span className="export-label">Export</span>
        </button>
      </div>
    </header>
  );
}
