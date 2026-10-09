import { useEffect } from 'react';
import { useEditor } from '../store/useEditor';

export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const state = useEditor.getState();
      const history = useEditor.temporal.getState();
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (key === ' ') {
        event.preventDefault();
        // A focused button would also "click" on keyup; blur it so Space only toggles playback.
        if (target instanceof HTMLButtonElement) target.blur();
        state.togglePlaying();
      } else if ((key === 'delete' || key === 'backspace') && state.selectedId) {
        event.preventDefault();
        state.removeItem(state.selectedId);
      } else if (mod && key === 'd' && state.selectedId) {
        event.preventDefault();
        state.duplicateItem(state.selectedId);
      } else if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) history.redo();
        else history.undo();
      } else if (mod && key === 'y') {
        event.preventDefault();
        history.redo();
      } else if (key === 'escape') {
        state.select(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
