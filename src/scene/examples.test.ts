import { describe, expect, it } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import { parse, stringify } from 'yaml';
import schema from '../../public/scene.schema.json';
import guide from '../../docs/scene-format.md?raw';
import skill from '../../skills/flowreel/SKILL.md?raw';
import agentsSkill from '../../.agents/skills/flowreel/SKILL.md?raw';
import claudeSkill from '../../.claude/skills/flowreel/SKILL.md?raw';
import soundGuide from '../../docs/sound.md?raw';
import { sceneToProject } from './index';
import { effectiveProject } from '../engine/steps';
import { drawContext, frameAt, linkPath } from '../render/describe';
import { getIconNode, ICON_NAMES } from '../icons/lucide';
import { BUILTIN_NAMES } from '../audio/builtins';
import { COLOR_TOKENS, THEME_NAMES, buildTheme, type ColorToken } from '../model/theme';
import { FONT_NAMES } from '../model/fonts';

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
    ['an image without an extension', { items: [{ image: 'logo' }] }],
    ['an image that is not a picture', { items: [{ image: 'song.mp3' }] }],
    ['an unknown fit', { items: [{ image: 'a.png', fit: 'stretch' }] }],
    ['an unknown pan', { items: [{ image: 'a.png', pan: 'diagonal' }] }],
    ['a zoom that is neither in nor out', { items: [{ image: 'a.png', zoom: 'sideways' }] }],
    ['a zoom over 100%', { items: [{ image: 'a.png', zoom: 'in 300%' }] }],
    ['a zoom of 0%', { items: [{ image: 'a.png', zoom: 'in 0%' }] }],
    ['a fit on a box', { items: [{ box: 'a', fit: 'cover' }] }],
    ['two kinds in one item', { items: [{ text: 'a', box: 'b' }] }],
    ['typewriter on a box', { items: [{ box: 'b', in: 'typewriter' }] }],
    ['a named color', { items: [{ box: 'b', fill: 'red' }] }],
    ['an unknown theme', { canvas: { theme: 'neon' } }],
    ['an unknown theme colour', { canvas: { theme: { base: 'paper', glow: '#ffffff' } } }],
    ['a colour name inside a theme', { canvas: { theme: { base: 'paper', accent: 'card' } } }],
    ['an unknown font', { items: [{ text: 'a', font: 'comic' }] }],
    ['a font on an icon', { items: [{ icon: 'database', font: 'mono' }] }],
    ['a shadow on text', { items: [{ text: 'a', shadow: true }] }],
    ['a pill border on a box', { items: [{ box: 'a', pillBorder: '#000000' }] }],
    ['an unknown colour name', { items: [{ box: 'a', fill: 'red' }] }],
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
    ['a glow colour without a glow', { items: [{ box: 'a', glowColor: '#ffffff' }] }],
    ['a spotlight without a glow', { items: [{ box: 'a', focus: true }] }],
    ['an empty glow list', { items: [{ box: 'a', glow: [] }] }],
    ['a glow strength above 5', { items: [{ box: 'a', glow: true, glowStrength: 9 }] }],
    ['a glow window that is neither a time nor an id', { items: [{ box: 'a', glow: 'soon!' }] }],
    ['steps that are not a list', { steps: { add: 'a' } }],
    ['a step with an unknown key', { steps: [{ wait: 2 }] }],
    ['a step hold of 0', { items: [{ id: 'a', box: 'a' }], steps: [{ add: 'a', hold: 0 }] }],
    ['a step change with a time', { items: [{ id: 'a', box: 'a' }], steps: [{ add: 'a' }, { move: { a: { time: 2, scale: 2 } } }] }],
    ['an unknown built-in sound', { sounds: [{ sound: 'whosh' }] }],
    ['a sound entry with two kinds', { sounds: [{ sound: 'ding', voice: 'a.webm' }] }],
    ['a sound entry with no kind', { sounds: [{ at: 2 }] }],
    ['loop on a voice', { sounds: [{ voice: 'a.webm', loop: true }] }],
    ['a volume of 30 (meaning 30%)', { sounds: [{ sound: 'ding', volume: 30 }] }],
    ['loopSound without a loop', { items: [{ box: 'a', loopSound: 'ding' }] }],
    ['a file name with capitals', { items: [{ box: 'a', sound: 'My Take.webm' }] }],
    ['moves on an arrow', { items: [{ arrow: 'a -> b', moves: [{ time: 1, scale: 2 }] }] }],
    ['a move going both to a place and along a line', { items: [{ box: 'a', moves: [{ time: 1, to: [1, 2], along: 'l' }] }] }],
    ['turn without along', { items: [{ box: 'a', moves: [{ time: 1, to: [1, 2], turn: true }] }] }],
    ['a move that changes nothing', { items: [{ box: 'a', moves: [{ time: 1 }] }] }],
    ['a move scale of 50', { items: [{ box: 'a', moves: [{ time: 1, scale: 50 }] }] }],
  ])('the schema rejects %s, like the editor does', (_name, scene) => {
    expect(validate(scene)).toBe(false);
    expect(sceneToProject(JSON.stringify(scene)).problems.length).toBeGreaterThan(0);
  });

  it('accepts the theme keys the editor reads', () => {
    const scene = {
      canvas: { theme: { base: 'paper', accent: '#7c3aed' }, font: 'jakarta' },
      items: [
        { id: 'a', text: 'a', font: 'mono', fontWeight: 'extrabold', pill: 'text', pillBorder: 'none', color: 'background' },
        { id: 'b', box: 'b', fill: 'card', shadow: 'soft' },
        { circle: 'c', shadow: true },
        { image: 'a.png', shadow: 'hard' },
        { arrow: 'a -> b', color: 'accent', flow: 2, flowColor: 'success' },
      ],
    };
    expect(validate(scene), JSON.stringify(validate.errors)).toBe(true);
    expect(sceneToProject(stringify(scene)).problems).toEqual([]);
  });

  it('accepts every image key in the schema', () => {
    const scene = { items: [{ id: 'a', image: 'a.png', size: [200, 100], fit: 'contain', shape: 'rect', radius: 8, fill: '#000000', border: '#ffffff', borderWidth: 2, zoom: 'in 30%', pan: 'up', glow: true, loop: 'pulse', in: 'pop', moves: [{ time: 1, border: '#ffffff' }] }] };
    expect(validate(scene), JSON.stringify(validate.errors)).toBe(true);
  });

  it('documents moves in the guide', () => {
    const section = guide.split('## Moves')[1]?.split('\n## ')[0] ?? '';
    for (const word of ['time', 'to', 'along', 'back', 'turn', 'scale', 'rotate', 'opacity', 'fill', 'border', 'color', 'ease', 'spring']) {
      expect(section).toContain(`\`${word}\``);
    }
    expect(section).toContain('### Choosing moves');
  });

  it('shows a packet hopping along arrows and a box sliding with its arrow attached in an example', () => {
    const text = Object.entries(examples).find(([path]) => path.endsWith('request-hops.scene.yaml'))?.[1] ?? '';
    const project = sceneToProject(text).project!;
    const ctx = drawContext(project, () => undefined);
    const packet = project.items.find((item) => item.id === 'packet')!;
    expect(packet.moves!.filter((m) => m.along).length).toBeGreaterThanOrEqual(4);
    expect(packet.moves!.some((m) => m.along?.reverse)).toBe(true);
    // Mid-hop the packet is on its arrow's path.
    const hop = packet.moves![0];
    const mid = frameAt(packet, (hop.start + hop.end) / 2, ctx).pose!.center;
    const path = ctx.path(hop.along!.line, (hop.start + hop.end) / 2, packet.id)!;
    expect(path.some(([x, y]) => Math.hypot(x - mid[0], y - mid[1]) < 200)).toBe(true);
    // The cache slides in, and the arrow to it follows.
    const cache = project.items.find((item) => item.id === 'cache')!;
    const slide = cache.moves!.find((m) => m.to)!;
    const arrow = project.items.find((item) => item.link && 'item' in item.link.to && item.link.to.item === 'cache')!;
    const end = linkPath(arrow, ctx, slide.end + 0.5).at(-1)!;
    const box = ctx.bounds('cache', slide.end + 0.5)!;
    expect(end[0]).toBeGreaterThanOrEqual(box.x - 1);
    expect(end[0]).toBeLessThanOrEqual(box.x + box.width + 1);
  });

  it('accepts every glow form the editor reads', () => {
    const scene = {
      items: [
        { id: 'cap', text: 'step', glow: true },
        { id: 'a', box: 'a', glow: '3s - 5s', glowColor: '#38bdf8', glowStrength: 1.5, breathe: true, focus: true },
        { circle: 'b', glow: ['2s', '500ms to 2s', 'cap', 4] },
        { arrow: 'cap -> a', glow: 'cap' },
        { meter: 'RAM', glow: 1.5 },
      ],
    };
    expect(validate(scene), JSON.stringify(validate.errors)).toBe(true);
    expect(sceneToProject(JSON.stringify(scene)).problems).toEqual([]);
  });

  it('documents glows that follow captions, with a spotlight, in an example', () => {
    const text = Object.entries(examples).find(([path]) => path.endsWith('cache-hit.scene.yaml'))?.[1] ?? '';
    const project = sceneToProject(text).project!;
    expect(project.items.filter((item) => item.glow?.windows.some((w) => 'item' in w)).length).toBeGreaterThanOrEqual(3);
    expect(project.items.some((item) => item.glow?.focus)).toBe(true);
    expect(project.items.some((item) => item.link && item.glow)).toBe(true);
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

  it('SKILL.md lists exactly the built-in sound names', () => {
    const section = skill.slice(skill.indexOf('## Sound names'), skill.indexOf('## Icon names'));
    const listed = [...section.matchAll(/`([a-z][a-z0-9-]*)` \(/g)].map((match) => match[1]);
    expect([...listed].sort()).toEqual([...BUILTIN_NAMES].sort());
  });

  it('docs/sound.md lists exactly the built-in sound names (npm run sync:skill writes its table)', () => {
    const table = soundGuide.slice(soundGuide.indexOf('<!-- sound-names:start -->'), soundGuide.indexOf('<!-- sound-names:end -->'));
    const listed = [...table.matchAll(/^\| `([a-z][a-z0-9-]*)` \|/gm)].map((match) => match[1]);
    expect([...listed].sort()).toEqual([...BUILTIN_NAMES].sort());
  });

  it('the schema lists exactly the built-in sound names', () => {
    expect([...(schema.$defs.builtinSound.enum as string[])].sort()).toEqual([...BUILTIN_NAMES].sort());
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
    const body = skill.slice(skill.indexOf('\n---\n\n', 4) + 6);
    expect(body.startsWith(guide)).toBe(true);
    expect(body.slice(guide.length).startsWith('\n## Sound names\n')).toBe(true);
    expect(body).toContain('\n## Icon names\n');
  });

  it('ships the same skill where every agent looks for it (run npm run sync:skill)', () => {
    // .agents/skills: Codex, Cursor, Gemini CLI, GitHub Copilot and VS Code. .claude/skills: Claude Code.
    expect(agentsSkill).toBe(skill);
    expect(claudeSkill).toBe(skill);
  });

  it('lists exactly the icons Flowreel has in the skill, no more and no less', () => {
    const section = skill.split('\n## Icon names\n')[1];
    const listed = [...section.matchAll(/^\*\*[a-z0-9]\*\*: (.+)$/gm)].flatMap((line) => line[1].split(', '));
    expect(listed).toHaveLength(ICON_NAMES.length);
    expect(new Set(listed)).toEqual(new Set(ICON_NAMES));
    expect(section).toContain(`all ${ICON_NAMES.length.toLocaleString('en-US')} icon names`);
  });

  it('never sends an AI to icons Flowreel does not have', () => {
    expect(guide).not.toContain('lucide.dev');
    expect(skill).not.toContain('lucide.dev');
    const named = [...guide.matchAll(/icon: ([a-z0-9-]+)/g)].map((m) => m[1]);
    const advice = guide.split('### Choosing icons')[1]?.split('\n## ')[0] ?? '';
    const recommended = [...advice.matchAll(/`([a-z0-9-]+)`/g)].map((m) => m[1]).filter((word) => !['box', 'text'].includes(word));
    expect(recommended.length).toBeGreaterThan(30);
    for (const name of [...named, ...recommended]) expect(getIconNode(name), name).toBeDefined();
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

  it('documents steps in the guide', () => {
    const section = guide.split('## Steps')[1]?.split('\n## ')[0] ?? '';
    for (const word of ['say', 'add', 'remove', 'move', 'hold', 'transition', 'ease', 'time', 'captions']) expect(section).toContain(`\`${word}\``);
  });

  it('tells a load-balancer story in steps in an example', () => {
    const text = Object.entries(examples).find(([path]) => path.endsWith('load-balancer-steps.scene.yaml'))?.[1] ?? '';
    const project = sceneToProject(text).project!;
    expect(project.steps!.length).toBeGreaterThanOrEqual(4);
    expect(project.steps!.every((s) => s.say)).toBe(true);
    expect(project.steps!.some((s) => Object.keys(s.move).length)).toBe(true);
    expect(project.steps!.some((s) => s.remove.length)).toBe(true);
    // An arrow no step mentions joins by itself.
    const shown = effectiveProject(project);
    const mentioned = new Set(project.steps!.flatMap((s) => [...s.add, ...s.remove, ...Object.keys(s.move)]));
    expect(shown.items.some((item) => item.link && !mentioned.has(item.id) && item.start > 0)).toBe(true);
  });

  it('shows a whole story in steps in a full example in the guide', () => {
    expect(guideScenes.some((scene) => scene.includes('steps:') && scene.includes('along:') && scene.includes('glow:') && scene.includes('version: 1'))).toBe(true);
  });

  it('keeps every caption in the examples and the guide to one short line', () => {
    for (const text of [...Object.values(examples), ...guideScenes]) {
      for (const step of (parse(text).steps ?? []) as { say?: string }[]) {
        if (step.say) expect(step.say.length, step.say).toBeLessThanOrEqual(40);
      }
    }
  });

  it('documents images in the guide', () => {
    const section = guide.split('## Images')[1]?.split('\n## ')[0] ?? '';
    for (const word of ['image', 'size', 'fit', 'cover', 'contain', 'shape', 'circle', 'radius', 'border', 'borderWidth', 'fill', 'zoom', 'pan']) {
      expect(section).toContain(`\`${word}`);
    }
    expect(guide).toContain('| `image` |');
  });

  it('documents themes, colour names and fonts in the guide', () => {
    const section = guide.split('## Themes, colours and fonts')[1]?.split('\n## ')[0] ?? '';
    for (const word of [...THEME_NAMES, ...COLOR_TOKENS, ...FONT_NAMES, 'extrabold']) expect(section).toContain(`\`${word}\``);
    for (const key of ['shadow', 'pillBorder', 'font']) expect(guide).toContain(`| \`${key}\` |`);
    expect(guide).toContain('| `canvas.theme` |');
    expect(guide).toContain('| `canvas.font` |');
  });

  it("gives each theme's colours in the guide exactly as the editor builds them", () => {
    const rows = [...guide.matchAll(/^\| `([a-z]+)` \| `(#[0-9a-f]{6})`[^|]* \| `(#[0-9a-f]{6})`/gm)];
    const dark = buildTheme({ base: 'dark' }).colors;
    const paper = buildTheme({ base: 'paper' }).colors;
    expect(rows.map((row) => row[1])).toEqual([...COLOR_TOKENS]);
    for (const [, token, darkHex, paperHex] of rows) {
      expect(darkHex, token).toBe(dark[token as ColorToken]);
      expect(paperHex, token).toBe(paper[token as ColorToken]);
    }
  });

  it('leaves the reply format and the look to the person, not the guide', () => {
    // The skill also runs inside general assistants (Claude skills, Claude Code), where it must not take over every reply.
    expect(guide).not.toMatch(/output only/i);
    expect(guide).not.toContain('Use the dark palette');
    expect(guide).toContain('do what they ask');
    expect(guide).toContain('### Check before you hand over a scene');
  });

  it('shows the paper theme and a scene timed to a voiceover in a full example in the guide', () => {
    const scene = guideScenes.find((text) => text.includes('theme: paper') && text.includes('voice:'));
    expect(scene).toBeDefined();
    const project = sceneToProject(scene!).project!;
    expect(project.theme?.base).toBe('paper');
    expect(project.steps ?? []).toHaveLength(0);
    expect(project.items.filter((item) => item.text && item.start > 0).length).toBeGreaterThanOrEqual(4);
  });

  it('ships an example built around a picture', () => {
    const text = Object.entries(examples).find(([path]) => path.endsWith('screenshot-tour.scene.yaml'))?.[1] ?? '';
    expect(sceneToProject(text).project!.items.some((item) => item.type === 'image')).toBe(true);
  });
});
