import { createEditorStore } from './editorStore';
import { loadProject, loadSceneText } from './persistence';
import { migrateProject } from '../model/migrate';

const saved = loadProject();
const project = saved ? migrateProject(saved) : undefined;
// Saved code belongs to the saved project, unless that project had to be migrated (older saves have no code).
const sceneText = saved && project === saved ? (loadSceneText() ?? undefined) : undefined;

export const useEditor = createEditorStore(project, sceneText);
