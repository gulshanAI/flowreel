import { sceneToProject } from '../scene';
import { sameProject } from '../scene/compare';
import { holdsId, type EditorStore } from '../store/editorStore';
import { useEditor } from '../store/useEditor';

/**
 * Resolves the scene code again when My images changes, as applying the code would: a picture that arrived gives
 * images without a written size its shape, and items placed from them (`below: logo`) move with them. The code is
 * unchanged and there is no undo step (nothing the person did changed); invalid code waits for its next valid edit.
 */
export function syncImageSizes(store: EditorStore = useEditor): void {
  const { project, sceneText, selectedId, time } = store.getState();
  const fresh = sceneToProject(sceneText).project;
  if (!fresh || sameProject(fresh, project)) return;
  const history = store.temporal.getState();
  // A drag or typing may be under way: its gesture keeps history paused.
  const tracking = history.isTracking;
  history.pause();
  store.setState({ project: fresh, selectedId: holdsId(fresh, selectedId) ? selectedId : null, time: Math.min(time, fresh.duration) });
  if (tracking) history.resume();
}
