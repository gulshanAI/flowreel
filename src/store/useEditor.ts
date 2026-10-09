import { createEditorStore } from './editorStore';
import { loadProject } from './persistence';

export const useEditor = createEditorStore(loadProject() ?? undefined);
