import { describe, expect, it } from 'vitest';
import { locate, parseYaml, syntaxProblems } from './parse';

const SOURCE = 'items:\n  - text: Hi\n    colour: red\n';

describe('locate', () => {
  it('finds the line and column of a path', () => {
    expect(locate(parseYaml(SOURCE), ['items', 0, 'colour'], 'x')).toMatchObject({ line: 3, col: 13, message: 'x' });
  });

  it('falls back to the nearest parent that exists', () => {
    expect(locate(parseYaml(SOURCE), ['items', 0, 'missing'], 'x')).toMatchObject({ line: 2, col: 5 });
  });
});

describe('syntaxProblems', () => {
  it('reports YAML syntax errors with positions', () => {
    const [problem] = syntaxProblems(parseYaml('items:\n  - text: [oops\n'));
    expect(problem.line).toBeGreaterThanOrEqual(2);
    expect(problem.message.length).toBeGreaterThan(0);
  });

  it('finds nothing wrong with valid YAML', () => {
    expect(syntaxProblems(parseYaml(SOURCE))).toEqual([]);
  });
});
