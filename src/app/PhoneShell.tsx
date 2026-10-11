import { useReducer } from 'react';
import { EditorStage } from '../canvas/EditorStage';
import { CodePanel } from '../code/CodePanel';
import { LibraryPanel } from '../panels/LibraryPanel';
import { PropertiesPanel } from '../panels/PropertiesPanel';
import { TopBar } from '../panels/TopBar';
import { Timeline } from '../timeline/Timeline';
import { TimeStrip } from '../timeline/TimeStrip';
import { useAiDrawer } from '../ai/drawerState';
import { Icon } from '../ui/Icon';
import { useTouch } from '../ui/useMediaQuery';
import { BottomSheet } from './BottomSheet';
import { CLOSED_SHEET, sheetReducer, type SheetTab } from './sheet';

const TABS: { id: SheetTab; label: string; icon: string }[] = [
  { id: 'add', label: 'Add', icon: 'plus' },
  { id: 'edit', label: 'Edit', icon: 'sliders-horizontal' },
  { id: 'timeline', label: 'Timeline', icon: 'chart-gantt' },
  { id: 'code', label: 'Code', icon: 'code' },
];

/** Phones: the canvas fills the screen, and panels open in a sheet over the lower half from the tab bar. */
export function PhoneShell({ onExport }: { onExport: () => void }) {
  const [sheet, dispatch] = useReducer(sheetReducer, CLOSED_SHEET);
  const touch = useTouch();
  const open = sheet.size !== 'closed';
  return (
    <div className={`app phone sheet-${sheet.size}`}>
      <TopBar layout="phone" onExport={onExport} />
      <main className="canvas-area">
        <EditorStage />
      </main>
      <TimeStrip />
      {open && (
        <BottomSheet size={sheet.size} onHandle={(dy) => dispatch({ type: 'handle', dy })}>
          {/* Adding closes the sheet, so the new item can be dragged straight away. */}
          {sheet.tab === 'add' && <LibraryPanel draggable={!touch} onAdded={() => dispatch({ type: 'close' })} />}
          {sheet.tab === 'edit' && (
            <div className="panel">
              <PropertiesPanel phone />
            </div>
          )}
          {sheet.tab === 'timeline' && <Timeline toolbar={false} />}
          {sheet.tab === 'code' && (
            <div className="panel">
              <CodePanel />
            </div>
          )}
        </BottomSheet>
      )}
      <nav className="tabbar" aria-label="Panels">
        {TABS.map((tab) => {
          const active = open && sheet.tab === tab.id;
          return (
            <button key={tab.id} type="button" className={active ? 'active' : ''} aria-pressed={active} onClick={() => dispatch({ type: 'tap', tab: tab.id })}>
              <Icon name={tab.icon} size={20} />
              <span>{tab.label}</span>
            </button>
          );
        })}
        <button type="button" className="ai-tab" onClick={() => useAiDrawer.getState().setOpen(true)}>
          <Icon name="sparkles" size={20} />
          <span>AI</span>
        </button>
      </nav>
    </div>
  );
}
