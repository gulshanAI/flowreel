import { createEditorStore } from './editorStore';
import { loadProject } from './persistence';
import { migrateIds } from '../model/ids';

const saved = loadProject();
export const useEditor = createEditorStore(saved ? migrateIds(saved) : undefined);
