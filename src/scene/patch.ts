import { isMap, isNode, isScalar, isSeq, type Document, type YAMLMap, type YAMLSeq } from 'yaml';
import type { Item, Project } from '../model/types';
import type { MeasureText } from '../model/textFit';
import { defaultHeads, defaultRoute } from '../model/links';
import { LINK_LABEL_SIZE } from '../model/createItem';
import { round2 } from '../model/math';
import { PLACEMENTS, TYPE_KIND, WEIGHT_NAMES } from './format';
import { parseYaml } from './parse';
import { readScene } from './read';
import { assignIds, resolveScene } from './resolve';
import { near, sameAnim, sameCanvas, sameEnd, sameItem } from './compare';
import {
  animText,
  canvasSizeValue,
  centerOf,
  colorValue,
  flowLeafArrays,
  linkValue,
  pillValue,
  sceneItemValue,
  serializeProject,
  sizeValue,
  STRINGIFY_OPTIONS,
  timeText,
} from './serialize';

const PLACEMENT_KEYS = [...PLACEMENTS, 'gap'];
const TIMING_KEYS = ['time', 'after', 'with', 'delay', 'duration'];
const LABEL_KEYS = ['color', 'fontSize', 'fontWeight', 'align'];
/** One pass fixes the edited items, a second the items whose helpers depended on them, a third confirms. */
const MAX_PASSES = 3;

type Setter = (key: string, value: unknown) => void;
type Remover = (keys: readonly string[]) => void;

/**
 * Updates scene code so it describes `project`, touching only what differs: the comments, order and
 * formatting of everything else are kept. The code is re-resolved and compared with the project, and
 * each differing aspect gets an explicit value (so helpers that no longer hold become fixed values).
 * Falls back to freshly generated code when the current code is invalid or can't be made to match.
 */
export function patchScene(text: string, project: Project, measure?: MeasureText): string {
  try {
    return patch(text, project, measure);
  } catch {
    // Documents the patcher can't edit safely (e.g. YAML anchors and aliases) get fresh code.
    return serializeProject(project);
  }
}

function patch(text: string, project: Project, measure?: MeasureText): string {
  const { doc } = parseYaml(text);
  if (doc.errors.length || !isMap(doc.contents)) return serializeProject(project);
  if (doc.contents.flow) toBlockStyle(doc.contents);
  const current = readScene(doc.toJS());
  if (current.problems.length) return serializeProject(project);
  let touched = restructure(doc, assignIds(current.scene.items), project);
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const read = readScene(doc.toJS());
    if (read.problems.length) break;
    const { project: have, problems } = resolveScene(read.scene, measure);
    if (problems.length || have.items.length !== project.items.length) break;
    let changed = false;
    if (!sameCanvas(have, project)) {
      patchCanvas(doc, have, project);
      changed = true;
    }
    const seq = doc.get('items', true);
    const nodes = isSeq(seq) ? (seq.items as YAMLMap[]) : [];
    for (const [i, want] of project.items.entries()) {
      const got = have.items[i];
      if (got.id !== want.id || got.type !== want.type) return serializeProject(project);
      if (!sameItem(got, want)) {
        patchItem(doc, nodes[i], got, want);
        changed = true;
      }
    }
    if (!changed) return touched ? doc.toString(STRINGIFY_OPTIONS) : text;
    touched = true;
  }
  return serializeProject(project);
}

/** JSON input is all flow collections and quoted strings; turn it into block YAML before patching re-prints it. */
function toBlockStyle(node: unknown): void {
  if (isScalar(node)) {
    if (node.type === 'QUOTE_DOUBLE') node.type = undefined;
  } else if (isMap(node)) {
    node.flow = false;
    node.items.forEach((pair) => {
      toBlockStyle(pair.key);
      toBlockStyle(pair.value);
    });
  } else if (isSeq(node)) {
    node.items.forEach(toBlockStyle);
    node.flow = node.items.every((child) => isScalar(child) || (isSeq(child) && child.flow === true));
  }
}

/** Sets a value, keeping a comment that followed the old value on its line. */
function setValue(doc: Document, map: YAMLMap, key: string, value: unknown): void {
  const previous = map.get(key, true);
  const node = doc.createNode(value);
  flowLeafArrays(node);
  if (isNode(previous) && previous.comment) node.comment = previous.comment;
  map.set(key, node);
}

/** Adds, removes and reorders item nodes to match the project. Returns whether anything moved. */
function restructure(doc: Document, ids: string[], project: Project): boolean {
  const wanted = project.items.map((item) => item.id);
  if (wanted.length === ids.length && wanted.every((id, i) => id === ids[i])) return false;
  let seq: unknown = doc.get('items', true);
  if (!isSeq(seq)) {
    seq = doc.createNode([]);
    doc.set('items', seq);
  }
  const list = seq as YAMLSeq;
  const nodes = list.items as YAMLMap[];
  // Pin generated ids first, so removing or reordering items can't renumber the others.
  nodes.forEach((node, i) => {
    if (!node.has('id')) node.items.unshift(doc.createPair('id', ids[i]));
  });
  const byId = new Map(ids.map((id, i) => [id, nodes[i]]));
  const keep = new Set(wanted);
  list.items = project.items.map((item) => byId.get(item.id) ?? itemNode(doc, item));
  list.flow = false;
  // Helpers that point at removed items become fixed values.
  project.items.forEach((item, i) => {
    const node = list.items[i] as YAMLMap;
    const pointsAtRemoved = (key: string) => {
      const ref = node.get(key);
      return typeof ref === 'string' && !keep.has(ref);
    };
    if (PLACEMENTS.some(pointsAtRemoved)) {
      PLACEMENT_KEYS.forEach((key) => node.delete(key));
      setValue(doc, node, 'at', centerOf(item));
    }
    if (['after', 'with'].some(pointsAtRemoved)) {
      TIMING_KEYS.forEach((key) => node.delete(key));
      setValue(doc, node, 'time', timeText(item));
    }
  });
  return true;
}

function itemNode(doc: Document, item: Item) {
  const node = doc.createNode(sceneItemValue(item));
  flowLeafArrays(node);
  return node;
}

function patchCanvas(doc: Document, have: Project, want: Project): void {
  if (have.name !== want.name) doc.set('name', want.name);
  let canvas: unknown = doc.get('canvas', true);
  if (!isMap(canvas)) {
    canvas = doc.createNode({});
    doc.set('canvas', canvas);
  }
  const map = canvas as YAMLMap;
  if (have.width !== want.width || have.height !== want.height) setValue(doc, map, 'size', canvasSizeValue(want));
  if (have.background !== want.background) setValue(doc, map, 'background', want.background);
  if (!near(have.duration, want.duration, 0.005)) setValue(doc, map, 'length', round2(want.duration));
}

function patchItem(doc: Document, node: YAMLMap, have: Item, want: Item): void {
  const set: Setter = (key, value) => setValue(doc, node, key, value);
  const remove: Remover = (keys) => keys.forEach((key) => node.delete(key));
  const kind = TYPE_KIND[want.type];
  if (have.name !== want.name) {
    if (want.name === want.id) remove(['name']);
    else set('name', want.name);
  }
  if (want.type === 'line' || want.type === 'arrow') patchLine(set, remove, kind, have, want);
  else patchPlacement(set, remove, have, want);
  if (!near(have.opacity, want.opacity, 0.005)) {
    if (want.opacity === 1) remove(['opacity']);
    else set('opacity', round2(want.opacity));
  }
  patchStyle(set, have, want);
  patchText(set, remove, kind, have, want);
  if (want.icon && have.icon?.name !== want.icon.name) set('icon', want.icon.name);
  if (!near(have.start, want.start, 0.005) || !near(have.end, want.end, 0.005)) {
    remove(TIMING_KEYS);
    set('time', timeText(want));
  }
  if (!sameAnim(have.animIn, want.animIn)) set('in', animText(want.animIn));
  if (!sameAnim(have.animOut, want.animOut)) set('out', animText(want.animOut));
}

function patchLine(set: Setter, remove: Remover, kind: string, have: Item, want: Item): void {
  const a = have.link;
  const b = want.link;
  if (!b) return;
  if (!a || !sameEnd(a.from, b.from) || !sameEnd(a.to, b.to)) set(kind, linkValue(b));
  if (a?.route !== b.route) {
    if (b.route === defaultRoute(b.from, b.to)) remove(['route']);
    else set('route', b.route);
  }
  if (a?.dash !== b.dash) {
    if (b.dash) set('dash', true);
    else remove(['dash']);
  }
  if (a?.heads !== b.heads) {
    if (b.heads === defaultHeads(want.type)) remove(['heads']);
    else set('heads', b.heads);
  }
  const before = have.text?.content ? have.text : undefined;
  const after = want.text?.content ? want.text : undefined;
  if (before?.content !== after?.content) {
    if (after) set('label', after.content);
    else remove(['label', 'fontSize']);
  }
  if (after && (before?.fontSize ?? LINK_LABEL_SIZE) !== after.fontSize) {
    if (after.fontSize === LINK_LABEL_SIZE) remove(['fontSize']);
    else set('fontSize', round2(after.fontSize));
  }
}

function patchPlacement(set: Setter, remove: Remover, have: Item, want: Item): void {
  const [hx, hy] = centerOf(have);
  const [wx, wy] = centerOf(want);
  if (!near(hx, wx) || !near(hy, wy)) {
    remove(PLACEMENT_KEYS);
    set('at', [wx, wy]);
  }
  if (want.type !== 'text' && (!near(have.width, want.width) || !near(have.height, want.height))) set('size', sizeValue(want));
  if (!near(have.rotation, want.rotation)) {
    if (want.rotation) set('rotate', round2(want.rotation));
    else remove(['rotate']);
  }
}

function patchStyle(set: Setter, have: Item, want: Item): void {
  const a = have.style;
  const b = want.style;
  if (want.type === 'rect' || want.type === 'circle') {
    if (a.fill !== b.fill) set('fill', colorValue(b.fill));
    if (a.stroke !== b.stroke) set('border', colorValue(b.stroke));
    if (!near(a.strokeWidth, b.strokeWidth)) set('borderWidth', round2(b.strokeWidth));
    if (want.type === 'rect' && !near(a.cornerRadius, b.cornerRadius)) set('radius', round2(b.cornerRadius));
  } else if (want.type !== 'text') {
    if (a.stroke !== b.stroke) set('color', colorValue(b.stroke));
    if (!near(a.strokeWidth, b.strokeWidth)) set('thickness', round2(b.strokeWidth));
  }
}

function patchText(set: Setter, remove: Remover, kind: string, have: Item, want: Item): void {
  if (want.type === 'line' || want.type === 'arrow') return;
  const isText = want.type === 'text';
  const a = have.text && (isText || have.text.content) ? have.text : undefined;
  const b = want.text && (isText || want.text.content) ? want.text : undefined;
  if (!b) {
    if (a) {
      set(kind, '');
      remove(LABEL_KEYS);
    }
    return;
  }
  if (!a) {
    // A new label: write its text; the next pass adds any style that differs from the defaults.
    set(kind, b.content);
    return;
  }
  if (a.content !== b.content) set(kind, b.content);
  if (!near(a.fontSize, b.fontSize)) set('fontSize', round2(b.fontSize));
  if (a.fontWeight !== b.fontWeight) set('fontWeight', WEIGHT_NAMES[b.fontWeight]);
  if (a.color !== b.color) set('color', colorValue(b.color));
  if (a.align !== b.align) set('align', b.align);
  if (!isText) return;
  if (a.pill.enabled !== b.pill.enabled || (b.pill.enabled && a.pill.color !== b.pill.color)) {
    if (b.pill.enabled) set('pill', pillValue(b.pill.color));
    else remove(['pill', 'pillPadding']);
  }
  if (b.pill.enabled && !near(a.pill.padding, b.pill.padding)) set('pillPadding', round2(b.pill.padding));
}
