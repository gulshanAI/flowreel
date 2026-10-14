import { useState } from 'react';
import { EditorStage } from '../canvas/EditorStage';
import { LibraryPanel } from '../panels/LibraryPanel';
import { RightPanel, type RightTab } from '../panels/RightPanel';
import { TopBar } from '../panels/TopBar';
import { Timeline } from '../timeline/Timeline';
import { ExportDialog } from '../export/ExportDialog';
import { AiDrawer } from '../ai/AiDrawer';
import { RecordOverlay } from '../audio/RecordOverlay';
import { useEditor } from '../store/useEditor';
import { useLayout, type Layout } from '../ui/useMediaQuery';
import { PhoneShell } from './PhoneShell';
import { usePlayback } from './usePlayback';
import { usePasteImages } from '../images/paste';
import { NoticeBar } from '../ui/NoticeBar';
import { useShortcuts } from './useShortcuts';

export function App() {
  usePlayback();
  useShortcuts();
  usePasteImages();
  const layout = useLayout();
  const [exporting, setExporting] = useState(false);
  const openExport = () => setExporting(true);
  return (
    <>
      {layout === 'phone' ? <PhoneShell onExport={openExport} /> : <DesktopShell layout={layout} onExport={openExport} />}
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
      <AiDrawer />
      <RecordOverlay />
      <NoticeBar />
    </>
  );
}

/** Library, canvas and Properties/Code side by side, with the timeline below: desktop and compact. */
function DesktopShell({ layout, onExport }: { layout: Layout; onExport: () => void }) {
  const [rightTab, setRightTab] = useState<RightTab>('properties');
  return (
    <div className={`app${rightTab === 'code' ? ' code-open' : ''}`}>
      <TopBar
        layout={layout}
        onExport={onExport}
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
    </div>
  );
}
