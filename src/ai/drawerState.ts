import { create } from 'zustand';
import { downloadBlob } from '../export/exportMp4';
import { SKILL_FILE_NAME, SKILL_TEXT } from './prompts';

/** Whether the "Make animations with any AI" drawer is open. */
export const useAiDrawer = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

export const downloadSkill = (): void => downloadBlob(new Blob([SKILL_TEXT], { type: 'text/markdown' }), SKILL_FILE_NAME);
