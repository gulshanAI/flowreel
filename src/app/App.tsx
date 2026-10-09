import { useState } from 'react';
import { EditorStage } from '../canvas/EditorStage';
import { LibraryPanel } from '../panels/LibraryPanel';
import { PropertiesPanel } from '../panels/PropertiesPanel';
import { TopBar } from '../panels/TopBar';
import { Timeline } from '../timeline/Timeline';
import { usePlayback } from './usePlayback';
import { useShortcuts } from './useShortcuts';
import { ExportDialog } from '../export/ExportDialog';

export function App() {
  usePlayback();
  useShortcuts();
  const [exporting, setExporting] = useState(false);
  return (
    <div className="app">
      <TopBar onExport={() => setExporting(true)} />
      <LibraryPanel />
      <main className="canvas-area">
        <EditorStage />
      </main>
      <PropertiesPanel />
      <Timeline />
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    </div>
  );
}
