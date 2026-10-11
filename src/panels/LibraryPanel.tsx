import type { ItemType } from '../model/types';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { TYPE_ICON } from '../ui/typeIcons';
import { IconPicker } from './IconPicker';
import { startLibraryDrag } from './libraryDrag';

const SHAPES: { type: ItemType; label: string }[] = [
  { type: 'rect', label: 'Rectangle' },
  { type: 'circle', label: 'Circle' },
  { type: 'meter', label: 'Meter' },
  { type: 'line', label: 'Line' },
  { type: 'arrow', label: 'Arrow' },
  { type: 'text', label: 'Text' },
];

/** Shapes and icons to add. On a phone `onAdded` closes the sheet; touch screens don't drag them (iOS would on long-press). */
export function LibraryPanel({ draggable = true, onAdded }: { draggable?: boolean; onAdded?: () => void }) {
  const addItem = useEditor((s) => s.addItem);
  const add = (type: ItemType, options?: { iconName?: string }) => {
    addItem(type, options);
    onAdded?.();
  };
  return (
    <aside className="panel library">
      <h3 className="panel-title">Shapes</h3>
      <div className="shape-grid">
        {SHAPES.map((shape) => (
          <button
            key={shape.type}
            type="button"
            className="shape-btn"
            title={`Add ${shape.label.toLowerCase()} (click, or drag onto the canvas)`}
            draggable={draggable}
            onDragStart={draggable ? (event) => startLibraryDrag(event.dataTransfer, { type: shape.type }) : undefined}
            onClick={() => add(shape.type)}
          >
            <Icon name={TYPE_ICON[shape.type]} size={18} />
            <span>{shape.label}</span>
          </button>
        ))}
      </div>
      <h3 className="panel-title">Icons</h3>
      <IconPicker draggableIcons={draggable} onPick={(name) => add('icon', { iconName: name })} />
    </aside>
  );
}
