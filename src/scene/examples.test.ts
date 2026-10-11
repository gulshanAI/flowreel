import { describe, expect, it } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import { parse } from 'yaml';
import schema from '../../public/scene.schema.json';
import guide from '../../docs/scene-format.md?raw';
import skill from '../../skills/flowreel/SKILL.md?raw';
import { sceneToProject } from './index';
import { drawContext, frameAt } from '../render/describe';

const examples = import.meta.glob('../../examples/*.scene.yaml', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const validate = new Ajv2020({ allErrors: true, allowUnionTypes: true }).compile(schema);
const guideScenes = [...guide.matchAll(/```yaml\n([\s\S]*?)```/g)].map((match) => match[1]).filter((block) => block.includes('items:'));

describe('examples, guide and schema agree', () => {
  it('ships example scenes and full scenes in the guide', () => {
    expect(Object.keys(examples).length).toBeGreaterThanOrEqual(2);
    expect(guideScenes.length).toBeGreaterThanOrEqual(2);
  });

  it.each(Object.entries(examples))('%s passes the JSON Schema and loads in the editor', (_path, text) => {
    expect(validate(parse(text)), JSON.stringify(validate.errors)).toBe(true);
    expect(sceneToProject(text).problems).toEqual([]);
  });

  it.each(guideScenes.map((text, i) => [i + 1, text]))('guide scene %i passes the JSON Schema and loads in the editor', (_i, text) => {
    expect(validate(parse(text as string)), JSON.stringify(validate.errors)).toBe(true);
    expect(sceneToProject(text as string).problems).toEqual([]);
  });

  it.each([
    ['a misspelt key', { items: [{ text: 'a', colour: '#ffffff' }] }],
    ['two kinds in one item', { items: [{ text: 'a', box: 'b' }] }],
    ['typewriter on a box', { items: [{ box: 'b', in: 'typewriter' }] }],
    ['a named color', { items: [{ box: 'b', fill: 'red' }] }],
    ['an unknown canvas size', { canvas: { size: 'big' } }],
    ['an unknown arrow side', { items: [{ arrow: 'a.middle -> b' }] }],
    ['a flow that is not a whole number', { items: [{ arrow: 'a -> b', flow: 2.5 }] }],
    ['a meter level above 100%', { items: [{ meter: 'RAM', level: '0% -> 120%' }] }],
    ['an unknown loop', { items: [{ box: 'a', loop: 'wobble' }] }],
    ['loop timing without a loop', { items: [{ box: 'a', every: '2s' }] }],
    ['a loop on an arrow', { items: [{ arrow: 'a -> b', loop: 'pulse' }] }],
    ['an unknown pattern', { canvas: { pattern: 'stars' } }],
    ['a pattern without a type', { canvas: { pattern: { opacity: 0.1 } } }],
    ['a pattern angle on a grid', { canvas: { pattern: { type: 'grid', angle: 30 } } }],
    ['major lines on dots', { canvas: { pattern: { type: 'dots', major: 4 } } }],
    ['a drift speed without drift', { canvas: { pattern: { type: 'dots', motion: 'wave', speed: 40 } } }],
    ['a cycle with drift', { canvas: { pattern: { type: 'dots', motion: 'drift', every: '3s' } } }],
    ['a direction for a wave', { canvas: { pattern: { type: 'dots', motion: 'wave', direction: 'up' } } }],
    ['a strength without motion', { canvas: { pattern: { type: 'dots', strength: 2 } } }],
  ])('the schema rejects %s, like the editor does', (_name, scene) => {
    expect(validate(scene)).toBe(false);
    expect(sceneToProject(JSON.stringify(scene)).problems.length).toBeGreaterThan(0);
  });

  it('documents connected arrows with labels in an example', () => {
    const flow = Object.entries(examples).find(([path]) => path.endsWith('request-flow.scene.yaml'))?.[1] ?? '';
    expect(flow).toContain('label:');
    expect(flow).toMatch(/arrow: \w+\.\w+ -> \w+\.\w+/);
    expect(sceneToProject(flow).project?.items.some((item) => item.link?.route === 'curve')).toBe(true);
  });

  it('shows traffic with flowing arrows and a warning meter in an example', () => {
    const traffic = Object.entries(examples).find(([path]) => path.endsWith('traffic.scene.yaml'))?.[1] ?? '';
    const project = sceneToProject(traffic).project!;
    expect(project.items.filter((item) => item.link?.flow).length).toBeGreaterThanOrEqual(3);
    expect(project.items.some((item) => item.type === 'meter' && item.meter!.warn)).toBe(true);
  });

  it('reacts to arriving requests in the traffic example', () => {
    const traffic = Object.entries(examples).find(([path]) => path.endsWith('traffic.scene.yaml'))?.[1] ?? '';
    const project = sceneToProject(traffic).project!;
    const server = project.items.find((item) => item.id === 'server')!;
    expect(server.loop).toMatchObject({ type: 'pulse', on: 'arrivals' });
    expect(project.items.some((item) => item.loop?.type === 'shake' && item.loop.start.item === 'overloaded')).toBe(true);
  });

  it('lets the traffic example show a pop per request and every shake before it ends', () => {
    const traffic = Object.entries(examples).find(([path]) => path.endsWith('traffic.scene.yaml'))?.[1] ?? '';
    const project = sceneToProject(traffic).project!;
    const ctx = drawContext(project, () => undefined);
    const server = project.items.find((item) => item.id === 'server')!;
    const scales = Array.from({ length: 200 }, (_, i) => frameAt(server, 4 + i * 0.02, ctx).scale);
    expect(Math.max(...scales)).toBeGreaterThan(1.08);
    expect(scales.filter((scale) => scale < 1.01).length).toBeGreaterThan(40);
    const shaker = project.items.find((item) => item.loop?.type === 'shake')!;
    const loop = shaker.loop!;
    const begin = ctx.startOf(loop.start.item!)! + loop.start.delay;
    expect(begin + ((loop.repeat ?? 1) - 1) * Math.max(loop.every, loop.duration) + loop.duration).toBeLessThanOrEqual(project.duration);
  });

  it('gives the Claude skill a valid YAML header', () => {
    const header = parse(skill.split('---\n')[1]);
    expect(header.name).toBe('flowreel');
    expect(header.description).toContain('Flowreel');
  });

  it('calls the product Flowreel in the guide and the schema', () => {
    expect(guide).toContain('Flowreel');
    expect(guide).not.toContain('Motion Graphic Editor');
    expect(schema.title).toBe('Flowreel scene');
  });

  it('shows flows, meters and loops in a full example in the guide', () => {
    expect(guideScenes.some((scene) => scene.includes('flow:') && scene.includes('meter:') && scene.includes('loop:'))).toBe(true);
  });

  it('keeps the Claude skill in sync with the guide (run npm run sync:skill)', () => {
    expect(skill.startsWith('---\nname: flowreel\n')).toBe(true);
    expect(skill.endsWith(guide)).toBe(true);
  });

  it('documents every background pattern and motion in the guide', () => {
    const section = guide.split('## Background patterns')[1]?.split('\n## ')[0] ?? '';
    for (const word of ['grid', 'dots', 'lines', 'plus', 'isometric', 'hexagons', 'rings', 'drift', 'breathe', 'wave', 'sweep', 'fade']) {
      expect(section).toContain(`\`${word}\``);
    }
    expect(schema.properties.canvas.properties.pattern).toBeDefined();
  });

  it('puts the load-balancing example on a faint drifting grid', () => {
    const lb = Object.entries(examples).find(([path]) => path.endsWith('load-balancing.scene.yaml'))?.[1] ?? '';
    expect(sceneToProject(lb).project!.pattern).toMatchObject({ type: 'grid', motion: 'drift', fade: 'center' });
  });
});

