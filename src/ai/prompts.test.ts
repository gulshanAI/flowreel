import { describe, expect, it } from 'vitest';
import { DESCRIPTION_TEMPLATE, EXAMPLE_DESCRIPTION, EXAMPLE_SCENE, SKILL_FILE_NAME, SKILL_TEXT, SYSTEM_PROMPT } from './prompts';
import { sceneToProject } from '../scene';

describe('AI prompts', () => {
  it('ships the Flowreel skill as one self-contained SKILL.md', () => {
    expect(SKILL_FILE_NAME).toBe('SKILL.md');
    expect(SKILL_TEXT.startsWith('---\nname: flowreel\n')).toBe(true);
    expect(SKILL_TEXT).toContain('## Rules for writing good scenes');
  });

  it('tells any AI to follow the skill and answer with one YAML block', () => {
    expect(SYSTEM_PROMPT).toContain('SKILL.md');
    expect(SYSTEM_PROMPT).toContain('one ```yaml code block');
    expect(SYSTEM_PROMPT).toContain('complete updated scene');
    expect(SYSTEM_PROMPT).toContain('background patterns');
    expect(SYSTEM_PROMPT).toContain('Icon names list');
  });

  it('gives a fill-in template for describing an animation', () => {
    for (const part of ['Topic:', 'Audience:', 'Length:', 'Format:', 'Story beats:', 'Style:']) expect(DESCRIPTION_TEMPLATE).toContain(part);
  });

  it('pairs an example description with scene code that loads cleanly', () => {
    expect(EXAMPLE_DESCRIPTION).toContain('1,000 requests per second');
    expect(EXAMPLE_DESCRIPTION).toContain('drifting grid');
    const { project, problems } = sceneToProject(EXAMPLE_SCENE);
    expect(problems).toEqual([]);
    expect(project!.items.some((item) => item.id === 'lb')).toBe(true);
  });
});
