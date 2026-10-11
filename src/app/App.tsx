import { useState } from 'react';
import { EditorStage } from '../canvas/EditorStage';
import { LibraryPanel } from '../panels/LibraryPanel';
import { RightPanel, type RightTab } from '../panels/RightPanel';
import { TopBar } from '../panels/TopBar';
import { Timeline } from '../timeline/Timeline';
import { ExportDialog } from '../export/ExportDialog';
import { AiDrawer } from '../ai/AiDrawer';
import { useEditor } from '../store/useEditor';
import { usePlayback } from './usePlayback';
import { useShortcuts } from './useShortcuts';
import { useLayout } from '../ui/useMediaQuery';

export function App() {
  usePlayback();
  useShortcuts();
  const [exporting, setExporting] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>('properties');
  const layout = useLayout();
  return (
    <div className={`app${rightTab === 'code' ? ' code-open' : ''}`}>
      <TopBar
        layout={layout}
        onExport={() => setExporting(true)}
        onPattern={() => {
          useEditor.getState().select(null);
          setRightTab('properties');
        }}
      />
      <LibraryPanel />
      <main className="canvas-area">
        <EditorStage />
      </main>
      <RightPanel tab={rightTab} onTab={setRightTab} />
      <Timeline />
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
      <AiDrawer />
    </div>
  );
}
