import { CodePanel } from '../code/CodePanel';
import { PropertiesPanel } from './PropertiesPanel';

export type RightTab = 'properties' | 'code';

const TABS: { id: RightTab; label: string }[] = [
  { id: 'properties', label: 'Properties' },
  { id: 'code', label: 'Code' },
];

export function RightPanel({ tab, onTab }: { tab: RightTab; onTab: (tab: RightTab) => void }) {
  return (
    <aside className="panel right-panel">
      <div className="tabs" role="tablist">
        {TABS.map(({ id, label }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => onTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'properties' ? <PropertiesPanel /> : <CodePanel />}
    </aside>
  );
}
