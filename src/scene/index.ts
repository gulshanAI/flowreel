import type { Project } from '../model/types';
import type { MeasureText } from '../model/textFit';
import { locate, parseYaml, syntaxProblems, type Located } from './parse';
import { knownImageSize, type ImageSizeLookup } from '../model/imageSizes';
import { readScene } from './read';
import { resolveScene } from './resolve';

export type { Located } from './parse';

const FENCED = /^\s*```[\w-]*[ \t]*\n([\s\S]*?)\n?```\s*$/;

/** AI answers wrap scenes in a Markdown code block; accept the block when it is pasted whole. */
export function stripCodeFence(text: string): string {
  const match = FENCED.exec(text);
  return match ? `${match[1]}\n` : text;
}

/** Scene code → project, or the problems (placed in the text) that stop it from being one. */
export function sceneToProject(text: string, measure?: MeasureText, imageSize: ImageSizeLookup = knownImageSize): { project: Project | null; problems: Located[] } {
  const parsed = parseYaml(text);
  const syntax = syntaxProblems(parsed);
  if (syntax.length) return { project: null, problems: syntax };
  let value: unknown;
  try {
    value = parsed.doc.toJS();
  } catch (error) {
    return { project: null, problems: [locate(parsed, [], error instanceof Error ? error.message : String(error))] };
  }
  const read = readScene(value);
  if (read.problems.length) return { project: null, problems: read.problems.map((p) => locate(parsed, p.path, p.message)) };
  const { project, problems } = resolveScene(read.scene, measure, imageSize);
  if (problems.length) return { project: null, problems: problems.map((p) => locate(parsed, p.path, p.message)) };
  return { project, problems: [] };
}
