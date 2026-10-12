import { useEffect } from 'react';
import { useEditor } from '../store/useEditor';
import { useRecorder } from '../audio/useRecorder';

const TEXT_FIELDS = 'textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"])';

export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const recorder = useRecorder.getState();
      // While recording or counting down, Space and Esc act for the recorder, even over a focused button or
      // checkbox; only text fields keep their keys.
      if (recorder.phase.kind === 'recording' || recorder.phase.kind === 'countdown') {
        const typing = target?.closest(TEXT_FIELDS);
        const wanted = event.key === ' ' || event.key === 'Escape';
        if (!typing && wanted) {
          event.preventDefault();
          // A focused button or checkbox would also act on keyup (and Stop is swapped for Record voice).
          if (target instanceof HTMLButtonElement || target instanceof HTMLInputElement) target.blur();
          if (recorder.phase.kind === 'recording') void recorder.stop();
          else if (event.key === 'Escape') recorder.cancel();
          return;
        }
      }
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
