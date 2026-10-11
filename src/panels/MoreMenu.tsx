import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui/Icon';

export interface MoreAction {
  label: string;
  icon: string;
  onSelect: () => void;
}

/** A ⋯ button opening a small menu of less-used actions, for top bars without room for them. */
export function MoreMenu({ actions }: { actions: MoreAction[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="more" ref={ref}>
      <button type="button" className="icon-button" title="More" aria-label="More" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="ellipsis" size={16} />
      </button>
      {open && (
        <div className="more-menu" role="menu">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                action.onSelect();
              }}
            >
              <Icon name={action.icon} size={14} />
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
