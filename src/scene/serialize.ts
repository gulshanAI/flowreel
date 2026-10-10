import { Document, isMap, isScalar, isSeq } from 'yaml';
import type { Anim, Item, ItemType, Project } from '../model/types';
import { PALETTE } from '../model/defaults';
import { createItem, defaultLabel } from '../model/createItem';
import { pointsFromBox } from '../model/lineGeometry';
import { round2 } from '../model/math';
import { CANVAS_PRESETS, DEFAULT_EASING, TYPE_KIND, WEIGHT_NAMES } from './format';
import { sameAnim } from './compare';

/** No line folding; `[540, 960]` rather than `[ 540, 960 ]`. */
export const STRINGIFY_OPTIONS = { lineWidth: 0, flowCollectionPadding: false };

export function animText(anim: Anim): string {
  if (anim.type === 'none') return 'none';
  return `${anim.type} ${round2(anim.duration)}s${anim.easing === DEFAULT_EASING ? '' : ` ${anim.easing}`}`;
}

export const timeText = (item: Pick<Item, 'start' | 'end'>): string => `${round2(item.start)} - ${round2(item.end)}`;

export const centerOf = (item: Pick<Item, 'x' | 'y' | 'width' | 'height'>): [number, number] => [
  round2(item.x + item.width / 2),
  round2(item.y + item.height / 2),
];

export function sizeValue(item: Pick<Item, 'width' | 'height'>): number | [number, number] {
  const width = round2(item.width);
  const height = round2(item.height);
  return width === height ? width : [width, height];
}

export const colorValue = (color: string): string => (color === 'transparent' ? 'none' : color);
export const pillValue = (color: string): string | true => (color === PALETTE.pill ? true : color);
export const connectionText = (item: Item): string => `${item.connect!.from} -> ${item.connect!.to}`;

export function canvasSizeValue(project: Pick<Project, 'width' | 'height'>): string {
  const preset = Object.entries(CANVAS_PRESETS).find(([, [w, h]]) => w === project.width && h === project.height);
  return preset ? preset[0] : `${project.width}x${project.height}`;
}

const kindDefaults = new Map<ItemType, Item>();

/** A fresh item of this type: what scene code produces when a key is left out. */
export function defaultsFor(type: ItemType): Item {
  let item = kindDefaults.get(type);
  if (!item) {
    item = createItem(type, { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [], iconName: 'database', measure: () => 0 });
    kindDefaults.set(type, item);
  }
  return item;
}

function styleValues(item: Item, d: Item): Record<string, unknown> {
  const value: Record<string, unknown> = {};
  const { style } = item;
  if (item.type === 'rect' || item.type === 'circle') {
    if (style.fill !== d.style.fill) value.fill = colorValue(style.fill);
    if (style.stroke !== d.style.stroke) value.border = colorValue(style.stroke);
    if (style.strokeWidth !== d.style.strokeWidth) value.borderWidth = round2(style.strokeWidth);
    if (item.type === 'rect' && style.cornerRadius !== d.style.cornerRadius) value.radius = round2(style.cornerRadius);
  } else if (item.type !== 'text') {
    if (style.stroke !== d.style.stroke) value.color = colorValue(style.stroke);
    if (style.strokeWidth !== d.style.strokeWidth) value.thickness = round2(style.strokeWidth);
  }
  return value;
}

function textValues(item: Item): Record<string, unknown> {
  const text = item.text;
  if (!text || (item.type !== 'text' && !text.content)) return {};
  const base = item.type === 'text' ? defaultsFor('text').text! : defaultLabel();
  const value: Record<string, unknown> = {};
  if (text.color !== base.color) value.color = colorValue(text.color);
  if (text.fontSize !== base.fontSize) value.fontSize = round2(text.fontSize);
  if (text.fontWeight !== base.fontWeight) value.fontWeight = WEIGHT_NAMES[text.fontWeight];
  if (text.align !== base.align) value.align = text.align;
  if (item.type === 'text' && text.pill.enabled) {
    value.pill = pillValue(text.pill.color);
    if (text.pill.padding !== base.pill.padding) value.pillPadding = round2(text.pill.padding);
  }
  return value;
}

/** One item as scene code: explicit id, kind, geometry and timing, and only the style that isn't default. */
export function sceneItemValue(item: Item): Record<string, unknown> {
  const kind = TYPE_KIND[item.type];
  const d = defaultsFor(item.type);
  const value: Record<string, unknown> = { id: item.id };
  if (item.name !== item.id) value.name = item.name;
  if (item.type === 'line' || item.type === 'arrow') {
    value[kind] = item.connect ? connectionText(item) : pointsFromBox(item);
    if (item.connect && item.connect.route !== 'straight') value.route = item.connect.route;
  } else {
    value[kind] = item.type === 'icon' ? (item.icon?.name ?? 'database') : (item.text?.content ?? '');
    value.at = centerOf(item);
    if (item.type !== 'text' && (item.width !== d.width || item.height !== d.height)) value.size = sizeValue(item);
    if (item.rotation) value.rotate = round2(item.rotation);
  }
  if (item.opacity !== 1) value.opacity = round2(item.opacity);
  Object.assign(value, styleValues(item, d), textValues(item));
  value.time = timeText(item);
  if (!sameAnim(item.animIn, d.animIn)) value.in = animText(item.animIn);
  if (!sameAnim(item.animOut, d.animOut)) value.out = animText(item.animOut);
  return value;
}

/** Short lists of numbers (and lists of those) read best inline: `at: [540, 960]`. */
export function flowLeafArrays(node: unknown): void {
  if (isMap(node)) node.items.forEach((pair) => flowLeafArrays(pair.value));
  else if (isSeq(node)) {
    node.items.forEach(flowLeafArrays);
    node.flow = node.items.every((child) => isScalar(child) || (isSeq(child) && child.flow === true));
  }
}

/** Fresh, tidy scene code for a project. */
export function serializeProject(project: Project): string {
  const doc = new Document({
    version: 1,
    name: project.name,
    canvas: { size: canvasSizeValue(project), background: project.background, length: round2(project.duration) },
    items: project.items.map(sceneItemValue),
  });
  flowLeafArrays(doc.contents);
  return doc.toString(STRINGIFY_OPTIONS);
}
