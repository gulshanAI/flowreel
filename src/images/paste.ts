import { useEffect } from 'react';
import { useFiles } from '../assets/files';
import { pasteName } from '../assets/names';
import { isImageMime } from '../model/image';
import { useNotice } from '../ui/notices';
import { addImageFiles } from './addImages';

type Target = { tagName?: string; isContentEditable?: boolean; closest?: (selector: string) => unknown } | null | undefined;

/** A text field, an input or editable text (the code editor): pastes there are text, not pictures. */
export function isEditable(target: unknown): boolean {
  const el = target as Target;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return !!el.closest?.('[contenteditable="true"], .cm-editor');
}

/** The pictures a paste adds: none when it lands in a text field. */
export function pastedImages(files: readonly File[], target: unknown): File[] {
  if (isEditable(target)) return [];
  return files.filter((file) => isImageMime(file.type));
}

/** Cmd/Ctrl+V outside a text field adds a pasted picture at the canvas centre, named paste-1.png, paste-2.png, … */
export function usePasteImages(): void {
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const files = pastedImages(Array.from(event.clipboardData?.files ?? []), event.target);
      if (!files.length) return;
      event.preventDefault();
      const { files: sounds, images } = useFiles.getState();
      const taken = new Set([...sounds, ...images].map((file) => file.name));
      const nameFor = (file: File) => {
        const name = pasteName(file.type, taken);
        taken.add(name);
        return name;
      };
      void addImageFiles(files, undefined, nameFor).then((problems) => {
        if (problems.length) useNotice.getState().show(problems.join(' · '));
      });
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);
}
