import { describe, expect, it } from 'vitest';
import { serializeProject } from './serialize';
import { sceneToProject } from './index';
import { sameProject } from './compare';
import { createItem, defaultLabel, linkLabel } from '../model/createItem';
import { defaultProject } from '../model/defaults';
import { fitTextBox } from '../model/textFit';
import type { Item, ItemType, Project } from '../model/types';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;

function richProject(): Project {
  const project: Project = { ...defaultProject(), name: 'Index lookup', duration: 8 };
  const add = (type: ItemType, over: Partial<Item> = {}, iconName?: string): Item => {
    const created = createItem(type, { center: { x: 300, y: 400 }, time: 1, projectDuration: 8, existing: project.items, iconName, measure });
    const draft = { ...created, ...over };
    const item = type === 'text' ? fitTextBox(draft, measure) : draft;
    project.items.push(item);
    return item;
  };
  add('text', {
    text: { content: 'SQL', fontSize: 72, fontWeight: 700, color: '#ffffff', align: 'center', pill: { enabled: true, color: '#333333', padding: 20 } },
    animIn: { type: 'typewriter', duration: 0.6, easing: 'linear' },
  });
  const box = add('rect', {
    text: { ...defaultLabel(), content: 'users', fontSize: 40 },
    style: { fill: '#111111', stroke: 'transparent', strokeWidth: 3, cornerRadius: 8 },
    rotation: 15,
    opacity: 0.8,
  });
  const db = add('icon', { x: 700, y: 900, width: 120, height: 120, style: { fill: 'transparent', stroke: '#f5a524', strokeWidth: 2, cornerRadius: 0 } }, 'database');
  add('arrow', {
    link: { from: { item: box.id }, to: { item: db.id }, route: 'curve', dash: true, heads: 'both' },
    text: linkLabel('lookup'),
    animIn: { type: 'draw', duration: 0.6, easing: 'easeOut' },
  });
  add('line', { link: { from: { point: [100, 200] }, to: { point: [400, 200] }, route: 'straight', dash: false, heads: 'none' } });
  add('circle', { width: 180, height: 180, animOut: { type: 'none', duration: 0.5, easing: 'easeOut' } });
  return project;
}

describe('serializeProject', () => {
  it('round-trips a project through scene code', () => {
    const project = richProject();
    const back = sceneToProject(serializeProject(project), measure);
    expect(back.problems).toEqual([]);
    expect(sameProject(back.project!, project)).toBe(true);
  });

  it('writes compact, readable code', () => {
    const text = serializeProject(richProject());
    expect(text).toContain('size: 9:16');
    expect(text).toContain('length: 8');
    expect(text).toContain('- id: text1\n    text: SQL');
    expect(text).toContain('pill: "#333333"');
    expect(text).toContain('in: typewriter 0.6s linear');
    expect(text).toContain('arrow: box1 -> database1');
    expect(text).toContain('route: curve');
    expect(text).toContain('dash: true');
    expect(text).toContain('heads: both');
    expect(text).toContain('label: lookup');
    expect(text).toContain('line: [[100, 200], [400, 200]]');
    expect(text).toContain('border: none');
    expect(text).toContain('out: none');
  });

  it('leaves out values that match the defaults', () => {
    const box = createItem('rect', { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [] });
    const text = serializeProject({ ...defaultProject(), items: [box] });
    expect(text).not.toContain('fill');
    expect(text).not.toContain('in:');
    expect(text).toContain('box: ""');
    expect(text).toContain('at: [540, 960]');
    expect(text).toContain('time: 0 - 3');
  });
});
