import type { Project } from '../model/types';
import type { MeasureText } from '../model/textFit';
import { locate, parseYaml, syntaxProblems, type Located } from './parse';
import { readScene } from './read';
import { resolveScene } from './resolve';

export type { Located } from './parse';

/** Scene code → project, or the problems (placed in the text) that stop it from being one. */
export function sceneToProject(text: string, measure?: MeasureText): { project: Project | null; problems: Located[] } {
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
  const { project, problems } = resolveScene(read.scene, measure);
  if (problems.length) return { project: null, problems: problems.map((p) => locate(parsed, p.path, p.message)) };
  return { project, problems: [] };
}
