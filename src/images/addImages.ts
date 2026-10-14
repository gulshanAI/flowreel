import { useFiles } from '../assets/files';
import { isImageFileName, isImageMime } from '../model/image';
import { useEditor } from '../store/useEditor';

/** Adds picture files to My images and puts each on the canvas, from `center` (default the canvas centre), 40 px apart. Returns the problems, one per file that couldn't be added. */
export async function addImageFiles(files: readonly File[], center?: { x: number; y: number }, nameFor: (file: File) => string = (file) => file.name): Promise<string[]> {
  const problems: string[] = [];
  let placed = 0;
  for (const file of files) {
    if (!isImageMime(file.type) && !isImageFileName(file.name)) {
      problems.push(`${file.name || 'That file'} isn't a picture; try a PNG, JPG, WebP, GIF or SVG file`);
      continue;
    }
    try {
      const name = await useFiles.getState().addImage(file, nameFor(file));
      const { project, addItem } = useEditor.getState();
      const base = center ?? { x: project.width / 2, y: project.height / 2 };
      addItem('image', { center: { x: base.x + 40 * placed, y: base.y + 40 * placed }, imageFile: name });
      placed++;
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }
  return problems;
}
