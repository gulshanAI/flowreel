import type { Project } from '../model/types';
import { round2 } from '../model/math';
import { sceneToProject } from '../scene';
import { useEditor } from '../store/useEditor';

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

/** The project with each image sized as its scene code now resolves (a picture that arrived gives a size-less image its shape), keeping its centre; null when nothing changes. */
export function sizedImages(project: Project, sceneText: string): Project | null {
  const fresh = sceneToProject(sceneText).project;
  if (!fresh) return null;
  let changed = false;
  const items = project.items.map((item) => {
    if (item.type !== 'image') return item;
    const next = fresh.items.find((other) => other.id === item.id);
    if (!next || (near(next.width, item.width) && near(next.height, item.height))) return item;
    changed = true;
    const cx = item.x + item.width / 2;
    const cy = item.y + item.height / 2;
    return { ...item, width: next.width, height: next.height, x: round2(cx - next.width / 2), y: round2(cy - next.height / 2) };
  });
  return changed ? { ...project, items } : null;
}

/** Re-sizes images when My images changes, without an undo step (nothing the person did changed). */
export function syncImageSizes(): void {
  const { project, sceneText } = useEditor.getState();
  const next = sizedImages(project, sceneText);
  if (!next) return;
  const history = useEditor.temporal.getState();
  history.pause();
  useEditor.setState({ project: next });
  history.resume();
}
