import { useMemo, useState } from 'react';
import { searchIcons } from '../icons/lucide';
import { Icon } from '../ui/Icon';
import { startLibraryDrag } from './libraryDrag';

interface IconPickerProps {
  onPick: (name: string) => void;
  /** Lets icons be dragged onto the canvas. */
  draggableIcons?: boolean;
  selected?: string;
}

export function IconPicker({ onPick, draggableIcons = false, selected }: IconPickerProps) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchIcons(query), [query]);
  return (
    <div className="icon-picker">
      <input
        className="search"
        placeholder="Search icons…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Search icons"
      />
      <div className="icon-grid">
        {results.map((name) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={name}
            className={`icon-btn${name === selected ? ' active' : ''}`}
            draggable={draggableIcons}
            onDragStart={draggableIcons ? (event) => startLibraryDrag(event.dataTransfer, { type: 'icon', iconName: name }) : undefined}
            onClick={() => onPick(name)}
          >
            <Icon name={name} size={20} strokeWidth={1.75} />
          </button>
        ))}
        {results.length === 0 && <p className="empty">No icons match “{query}”.</p>}
      </div>
    </div>
  );
}
