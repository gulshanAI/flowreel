import { useEditor } from '../store/useEditor';
import { usedFileNames } from '../model/files';
import { sceneToProject } from '../scene';
import { patchScene } from '../scene/patch';
import { downloadBlob } from '../export/download';
import { exportFileName } from '../export/frameSchedule';
import { fileStore, useFiles } from './files';
import { MAX_PROJECT_BYTES, ProjectFileError, packProject, renameFiles, unpackProject, type PackedFile } from './projectFile';

/** Downloads the project as one .flowreel file: its scene code and its own sound files and pictures. */
/** Returns the names of files (sounds and pictures) the project uses that aren't on this device (so aren't in the file). */
export async function saveProjectFile(): Promise<string[]> {
  const { project, sceneText } = useEditor.getState();
  const files: PackedFile[] = [];
  const left: string[] = [];
  for (const name of usedFileNames(project)) {
    const record = await fileStore().get(name);
    if (!record) left.push(name);
    else files.push({ name: record.name, mime: record.mime, bytes: new Uint8Array(await record.blob.arrayBuffer()) });
  }
  const packed = packProject(sceneText, files);
  downloadBlob(new Blob([packed.slice()], { type: 'application/zip' }), exportFileName(project.name).replace(/\.mp4$/, '.flowreel'));
  return left;
}

/** Opens a .flowreel file: adds its sound files and pictures to My sounds and My images (renaming any whose name is taken), then loads its scene. */
/** Returns a note for each file that couldn't be added (its sounds will show as missing), and how many problems the scene code has (when any, the project isn't replaced). */
export async function openProjectFile(file: File): Promise<{ skipped: string[]; problems: number }> {
  if (file.size > MAX_PROJECT_BYTES) throw new ProjectFileError('This project file is too large');
  const { sceneText, files } = unpackProject(new Uint8Array(await file.arrayBuffer()));
  const renamed = new Map<string, string>();
  const skipped: string[] = [];
  for (const packed of files) {
    try {
      const blob = new Blob([packed.bytes.slice()], { type: packed.mime });
      const files = useFiles.getState();
      const name = packed.mime.startsWith('image/') ? await files.addImage(blob, packed.name) : await files.add(blob, packed.name);
      if (name !== packed.name) renamed.set(packed.name, name);
    } catch (error) {
      skipped.push(error instanceof Error ? error.message : `${packed.name} couldn't be added`);
    }
  }
  const { project, problems } = sceneToProject(sceneText);
  useEditor.getState().applySceneText(renamed.size && project ? patchScene(sceneText, renameFiles(project, renamed)) : sceneText);
  return { skipped, problems: problems.length };
}
