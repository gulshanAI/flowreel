import { isNode, LineCounter, parseDocument, type Document } from 'yaml';
import type { Path } from './format';

/** A problem placed in the text: offsets for the editor, line/column for people. */
export interface Located {
  message: string;
  from: number;
  to: number;
  line: number;
  col: number;
}

export interface ParsedYaml {
  doc: Document;
  lineCounter: LineCounter;
  text: string;
}

export function parseYaml(text: string): ParsedYaml {
  const lineCounter = new LineCounter();
  return { doc: parseDocument(text, { lineCounter, prettyErrors: false }), lineCounter, text };
}

function located(lineCounter: LineCounter, from: number, to: number, message: string): Located {
  const { line, col } = lineCounter.linePos(from);
  return { message, from, to: Math.max(to, from), line: Math.max(1, line), col: Math.max(1, col) };
}

const UNQUOTED_COLON = /Nested mappings are not allowed in compact mappings|Implicit map keys need to be followed by map values/;
/** `arrow: [600, 900] -> db`: YAML reads the point as a list and chokes on the rest of the line. */
const UNQUOTED_POINT_END = /^\s*(?:-\s*)?(arrow|line):\s*(\[.*->.*?)\s*$/;

const lineAt = (text: string, offset: number) => text.slice(text.lastIndexOf('\n', offset - 1) + 1, (text.indexOf('\n', offset) + 1 || text.length + 1) - 1);

export function syntaxProblems({ doc, lineCounter, text }: ParsedYaml): Located[] {
  return doc.errors.map((error) => {
    const message = error.message.split('\n')[0];
    const point = UNQUOTED_POINT_END.exec(lineAt(text, error.pos[0]));
    const hint = point
      ? `; quote a value that starts with [, like ${point[1]}: "${point[2]}"`
      : UNQUOTED_COLON.test(message)
        ? '; put text that contains ": " in quotes, like text: "Step 1: hash the key"'
        : '';
    return located(lineCounter, error.pos[0], error.pos[1], message + hint);
  });
}

/** Places a problem at the node its path points to, or the nearest parent node that exists. */
export function locate({ doc, lineCounter }: ParsedYaml, path: Path, message: string): Located {
  for (let length = path.length; length >= 0; length--) {
    const node = length === 0 ? doc.contents : doc.getIn(path.slice(0, length), true);
    if (isNode(node) && node.range) return located(lineCounter, node.range[0], node.range[1], message);
  }
  return located(lineCounter, 0, 0, message);
}
