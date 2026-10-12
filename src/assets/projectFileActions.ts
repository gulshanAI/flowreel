import { useEditor } from '../store/useEditor';
import { usedSources } from '../model/sound';
import { sceneToProject } from '../scene';
import { patchScene } from '../scene/patch';
import { downloadBlob } from '../export/exportMp4';
import { exportFileName } from '../export/frameSchedule';
import { fileStore, useFiles } from './files';
import { packProject, renameFiles, unpackProject, type PackedFile } from './projectFile';

/** Downloads the project as one .flowreel file: its scene code and its own sound files. */
export async function saveProjectFile(): Promise<void> {
  const { project, sceneText } = useEditor.getState();
  const files: PackedFile[] = [];
  for (const source of usedSources(project)) {
    if (!('file' in source)) continue;
    const record = await fileStore().get(source.file);
    if (record) files.push({ name: record.name, mime: record.mime, bytes: new Uint8Array(await record.blob.arrayBuffer()) });
  }
  const packed = packProject(sceneText, files);
  downloadBlob(new Blob([packed.slice()], { type: 'application/zip' }), exportFileName(project.name).replace(/\.mp4$/, '.flowreel'));
}

/** Opens a .flowreel file: adds its sound files to My sounds (renaming any whose name is taken), then loads its scene. */
export async function openProjectFile(file: File): Promise<void> {
  const { sceneText, files } = unpackProject(new Uint8Array(await file.arrayBuffer()));
  const renamed = new Map<string, string>();
  for (const packed of files) {
    const name = await useFiles.getState().add(new Blob([packed.bytes.slice()], { type: packed.mime }), packed.name);
    if (name !== packed.name) renamed.set(packed.name, name);
  }
  const { project } = sceneToProject(sceneText);
  useEditor.getState().applySceneText(renamed.size && project ? patchScene(sceneText, renameFiles(project, renamed)) : sceneText);
}
