import { isMap, isNode, isScalar, isSeq, type Document, type YAMLMap, type YAMLSeq } from 'yaml';
import type { Item, Pattern, Project, SoundClip, Step } from '../model/types';
import type { MeasureText } from '../model/textFit';
import { defaultHeads, defaultRoute, FLOW_SPEED } from '../model/links';
import { LINK_LABEL_SIZE, METER_LABEL_SIZE } from '../model/createItem';
import { levelText, sameLevel } from '../model/meter';
import { round2 } from '../model/math';
import { CLIP_KEYS, IMAGE_KEYS, GLOW_KEYS, ITEM_SOUND_KEYS, LOOP_KEYS, MOVE_KEYS, PATTERN_KEYS, PLACEMENTS, STEP_CHANGE_KEYS, STEP_KEYS, TYPE_KIND, WEIGHT_NAMES } from './format';
import { patternFields, patternKeyApplies, patternValue } from './patternFields';
import { knownImageSize, type ImageSizeLookup } from '../model/imageSizes';
import { parseYaml } from './parse';
import { readMoveValue, readScene } from './read';
import { buildTheme, COLOR_TOKENS, projectFont, themeOf, type Theme, type ThemeSpec } from '../model/theme';
import type { FontName } from '../model/fonts';
import { KIND_KEY } from '../model/sound';
import { resolveScene, sceneIds, sceneMove } from './resolve';
import { near, sameAnim, sameCanvas, sameClip, sameEnd, sameFlow, sameGlow, sameImage, sameItem, sameItemSounds, sameLoop, sameMoves, samePattern, sameSteps, sameCaptions, sameTheme, pillOutline, textFont } from './compare';
import { stepMembership } from '../engine/steps';
import { ID_PATTERN } from '../model/ids';
import {
  animText,
  canvasSizeValue,
  captionsValue,
  changeValue,
  centerOf,
  colorValue,
  flowLeafArrays,
  clipValue,
  glowValues,
  imageValues,
  itemSoundValues,
  linkValue,
  loopValues,
  moveValue,
  moveValues,
  pillValue,
  sceneItemValue,
  serializeProject,
  sizeValue,
  STRINGIFY_OPTIONS,
  stepValue,
  themeValue,
  timeText,
} from './serialize';

const FADE_KEYS = ['fade', 'fadeIn', 'fadeOut'];
const PLACEMENT_KEYS = [...PLACEMENTS, 'gap'];
const TIMING_KEYS = ['time', 'after', 'with', 'delay', 'duration'];
const LABEL_KEYS = ['color', 'fontSize', 'fontWeight', 'align', 'font'];
/** Canvas keys in the order fresh code writes them. */
const CANVAS_ORDER = ['size', 'theme', 'font', 'background', 'pattern', 'captions', 'length'];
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
export function patchScene(text: string, project: Project, measure?: MeasureText, imageSize: ImageSizeLookup = knownImageSize): string {
  try {
    return patch(text, project, measure, imageSize);
  } catch {
    // Documents the patcher can't edit safely (e.g. YAML anchors and aliases) get fresh code.
    return serializeProject(project);
  }
}

function patch(text: string, project: Project, measure?: MeasureText, imageSize: ImageSizeLookup = knownImageSize): string {
  const { doc } = parseYaml(text);
  if (doc.errors.length || !isMap(doc.contents)) return serializeProject(project);
  if (doc.contents.flow) toBlockStyle(doc.contents);
  const current = readScene(doc.toJS());
  if (current.problems.length) return serializeProject(project);
  const ids = sceneIds(current.scene);
  const sameIds = (have: string[], want: string[]) => have.length === want.length && want.every((id, i) => id === have[i]);
  const wantSteps = project.steps ?? [];
  if (
    !sameIds(ids.items, project.items.map((item) => item.id)) ||
    !sameIds(ids.sounds, (project.sounds ?? []).map((clip) => clip.id)) ||
    !sameIds(ids.steps, wantSteps.map((step) => step.id))
  ) {
    // Any list changing frees ids the others' id-less entries would take, so pin all before anything moves.
    pinIds(doc, 'items', ids.items);
    pinIds(doc, 'sounds', ids.sounds);
    pinIds(doc, 'steps', ids.steps);
  }
  const controlled = stepMembership(wantSteps);
  // Defaults are the wanted theme's and font's: the code ends up saying them.
  const theme = themeOf(project);
  const font = projectFont(project);
  let touched = restructure(doc, ids.items, project);
  touched = restructureSounds(doc, ids.sounds, project) || touched;
  touched = restructureSteps(doc, ids.steps, project) || touched;
  touched = pruneSteps(doc, project) || touched;
  // An item steps now control is timed by them: its own time keys go.
  const itemNodes = doc.get('items', true);
  if (isSeq(itemNodes)) {
    project.items.forEach((item, i) => {
      const node = (itemNodes.items as YAMLMap[])[i];
      if (controlled.has(item.id) && isMap(node) && TIMING_KEYS.some((key) => node.has(key))) {
        TIMING_KEYS.forEach((key) => node.delete(key));
        touched = true;
      }
    });
  }
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const read = readScene(doc.toJS());
    if (read.problems.length) break;
    const { project: have, problems } = resolveScene(read.scene, measure, imageSize);
    const haveSounds = have.sounds ?? [];
    const wantSounds = project.sounds ?? [];
    if (problems.length || have.items.length !== project.items.length || haveSounds.length !== wantSounds.length || (have.steps ?? []).length !== wantSteps.length) break;
    let changed = false;
    if (!sameCanvas(have, project)) {
      patchCanvas(doc, have, project, theme);
      changed = true;
    }
    const seq = doc.get('items', true);
    const nodes = isSeq(seq) ? (seq.items as YAMLMap[]) : [];
    for (const [i, want] of project.items.entries()) {
      const got = have.items[i];
      if (got.id !== want.id || got.type !== want.type) return serializeProject(project);
      // Steps time the items they control, so their own start and end never make the code differ.
      const isControlled = controlled.has(want.id);
      const wanted = isControlled ? { ...want, start: got.start, end: got.end } : want;
      if (!sameItem(got, wanted)) {
        patchItem(doc, nodes[i], got, wanted, isControlled, theme, font);
        changed = true;
      }
    }
    if (!sameSteps(have.steps, project.steps)) {
      const stepSeq = doc.get('steps', true);
      const stepNodes = isSeq(stepSeq) ? (stepSeq.items as YAMLMap[]) : [];
      for (const [i, want] of wantSteps.entries()) {
        const got = have.steps![i];
        if (got.id !== want.id) return serializeProject(project);
        if (!sameSteps([got], [want])) {
          patchStep(doc, stepNodes[i], got, want);
          changed = true;
        }
      }
    }
    const soundSeq = doc.get('sounds', true);
    const soundNodes = isSeq(soundSeq) ? (soundSeq.items as YAMLMap[]) : [];
    for (const [i, want] of wantSounds.entries()) {
      const got = haveSounds[i];
      if (got.id !== want.id) return serializeProject(project);
      if (!sameClip(got, want)) {
        const node = soundNodes[i];
        // A clip that changes kind keeps its id (voice1 stays voice1), which its new key wouldn't generate: write it.
        if (got.kind !== want.kind && !node.has('id')) node.items.unshift(doc.createPair('id', want.id));
        // The kind key is renamed in place, so its position and comment stay.
        if (got.kind !== want.kind) {
          const pair = node.items.find((entry) => isScalar(entry.key) && entry.key.value === KIND_KEY[got.kind]);
          if (pair && isScalar(pair.key)) pair.key.value = KIND_KEY[want.kind];
        }
        const written = clipValue(want);
        // Fades are one group: whichever of fade, fadeIn and fadeOut the code has that the new form lacks goes.
        for (const key of FADE_KEYS) if (!(key in written)) node.delete(key);
        for (const key of FADE_KEYS) if (key in written) setValue(doc, node, key, written[key]);
        patchKeys((key, value) => setValue(doc, node, key, value), (keys) => keys.forEach((key) => node.delete(key)), CLIP_KEYS, clipValue(got), clipValue(want));
        changed = true;
      }
    }
    if (!changed) return touched ? doc.toString(STRINGIFY_OPTIONS) : text;
    touched = true;
  }
  return serializeProject(project);
}

/** JSON input is all flow collections and quoted strings; turn it into block YAML before patching re-prints it. */
export function toBlockStyle(node: unknown): void {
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
export function setValue(doc: Document, map: YAMLMap, key: string, value: unknown): void {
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
  const keep = new Set([...wanted, ...(project.steps ?? []).map((step) => step.id)]);
  const theme = themeOf(project);
  const font = projectFont(project);
  list.items = project.items.map((item) => byId.get(item.id) ?? itemNode(doc, item, theme, font));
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
    // A loop that started with a removed item now starts on its own; the next pass writes its delay.
    const start = node.get('start');
    const ref = typeof start === 'string' ? start.trim().split(/\s+/)[0] : '';
    if (ref && ID_PATTERN.test(ref) && !keep.has(ref)) node.delete('start');
    // Glow windows that followed a removed item go; with none left, so does the glow.
    const glow = node.get('glow', true);
    const gone = (value: unknown) => typeof value === 'string' && ID_PATTERN.test(value.trim()) && !keep.has(value.trim());
    if (isScalar(glow) && gone(glow.value)) GLOW_KEYS.forEach((key) => node.delete(key));
    else if (isSeq(glow)) {
      glow.items = glow.items.filter((w) => !(isScalar(w) && gone(w.value)));
      if (!glow.items.length) GLOW_KEYS.forEach((key) => node.delete(key));
      else if (glow.items.length === 1) node.set('glow', glow.items[0]);
    }
    // Moves along a removed line have become moves to where it ended in the project: write them as it has them.
    const moves = node.get('moves', true);
    const alongRemoved = (entry: unknown) => {
      const along = isMap(entry) ? entry.get('along') : undefined;
      return typeof along === 'string' && !keep.has(along.trim().split(/\s+/)[0]);
    };
    if (isSeq(moves) && moves.items.some(alongRemoved)) {
      const written = moveValues(item).moves;
      if (written) setValue(doc, node, 'moves', written);
      else node.delete('moves');
    }
  });
  return true;
}

/** Writes the generated ids of a list's id-less entries into the code. */
function pinIds(doc: Document, key: string, ids: string[]): void {
  const seq = doc.get(key, true);
  if (!isSeq(seq)) return;
  (seq.items as YAMLMap[]).forEach((node, i) => {
    if (!node.has('id')) node.items.unshift(doc.createPair('id', ids[i]));
  });
}

/** Adds, removes and reorders sound nodes to match the project; drops `sounds:` with the last one. Returns whether anything moved. */
function restructureSounds(doc: Document, ids: string[], project: Project): boolean {
  const wanted = (project.sounds ?? []).map((clip) => clip.id);
  if (wanted.length === ids.length && wanted.every((id, i) => id === ids[i])) return false;
  if (!wanted.length) {
    doc.delete('sounds');
    return true;
  }
  let seq: unknown = doc.get('sounds', true);
  if (!isSeq(seq)) {
    seq = doc.createNode([]);
    if (doc.has('sounds')) doc.set('sounds', seq);
    else insertBefore(doc, 'sounds', seq, 'items');
  }
  const list = seq as YAMLSeq;
  const nodes = list.items as YAMLMap[];
  // Pin generated ids first, so removing or reordering sounds can't renumber the others.
  nodes.forEach((node, i) => {
    if (!node.has('id')) node.items.unshift(doc.createPair('id', ids[i]));
  });
  const byId = new Map(ids.map((id, i) => [id, nodes[i]]));
  list.items = project.sounds!.map((clip) => byId.get(clip.id) ?? clipNode(doc, clip));
  list.flow = false;
  return true;
}

/** Adds, removes and reorders step nodes to match the project; drops `steps:` with the last one. Returns whether anything moved. */
function restructureSteps(doc: Document, ids: string[], project: Project): boolean {
  const wanted = (project.steps ?? []).map((step) => step.id);
  if (wanted.length === ids.length && wanted.every((id, i) => id === ids[i])) return false;
  if (!wanted.length) {
    doc.delete('steps');
    return true;
  }
  let seq: unknown = doc.get('steps', true);
  if (!isSeq(seq)) {
    seq = doc.createNode([]);
    if (doc.has('steps')) doc.set('steps', seq);
    else (doc.contents as YAMLMap).items.push(doc.createPair('steps', seq));
  }
  const list = seq as YAMLSeq;
  const nodes = list.items as YAMLMap[];
  nodes.forEach((node, i) => {
    if (!node.has('id')) node.items.unshift(doc.createPair('id', ids[i]));
  });
  const byId = new Map(ids.map((id, i) => [id, nodes[i]]));
  list.items = project.steps!.map((step) => byId.get(step.id) ?? stepNode(doc, step));
  list.flow = false;
  return true;
}

/**
 * Drops what a step's code names that the project's step no longer has (a change, or an item added or removed),
 * so the code reads again before the differences are patched.
 */
function pruneSteps(doc: Document, project: Project): boolean {
  const seq = doc.get('steps', true);
  if (!isSeq(seq)) return false;
  let touched = false;
  (project.steps ?? []).forEach((want, i) => {
    const node = seq.items[i];
    if (!isMap(node)) return;
    const moves = node.get('move', true);
    if (isMap(moves)) {
      for (const pair of [...moves.items]) {
        if (isScalar(pair.key) && !Object.hasOwn(want.move, String(pair.key.value))) {
          moves.delete(pair.key.value);
          touched = true;
        }
      }
      if (!moves.items.length) node.delete('move');
    }
    for (const key of ['add', 'remove'] as const) {
      const written = node.get(key, true);
      const ids = isSeq(written) ? written.items.map((entry) => (isScalar(entry) ? entry.value : entry)) : isScalar(written) && typeof written.value === 'string' ? [written.value] : [];
      if (ids.some((id) => !want[key].includes(String(id)))) {
        if (want[key].length) setValue(doc, node, key, want[key]);
        else node.delete(key);
        touched = true;
      }
    }
  });
  return touched;
}

/** Adds a top-level key just before `before` (or at the end when there is no `before`). */
export function insertBefore(doc: Document, key: string, value: unknown, before: string): void {
  const map = doc.contents as YAMLMap;
  const index = map.items.findIndex((pair) => isScalar(pair.key) && pair.key.value === before);
  const pair = doc.createPair(key, value);
  if (index < 0) map.items.push(pair);
  else map.items.splice(index, 0, pair);
}

function clipNode(doc: Document, clip: SoundClip) {
  const node = doc.createNode(clipValue(clip));
  flowLeafArrays(node);
  return node;
}

function stepNode(doc: Document, step: Step) {
  const node = doc.createNode(stepValue(step));
  flowLeafArrays(node);
  return node;
}

/** A step change as written keys (just a place is written `[x, y]`). */
const changeKeys = (change: unknown): Record<string, unknown> => (Array.isArray(change) ? { to: change } : (change as Record<string, unknown>));

/** Edits a step key by key, and its changes id by id, so comments on what didn't change stay. */
function patchStep(doc: Document, node: YAMLMap, have: Step, want: Step): void {
  const before = stepValue(have);
  const after = stepValue(want);
  patchKeys((key, value) => setValue(doc, node, key, value), (keys) => keys.forEach((key) => node.delete(key)), STEP_KEYS.filter((key) => key !== 'move'), before, after);
  const wantIds = Object.keys(want.move);
  if (!wantIds.length) {
    node.delete('move');
    return;
  }
  const moves = node.get('move', true);
  if (!isMap(moves)) {
    setValue(doc, node, 'move', after.move);
    return;
  }
  for (const pair of [...moves.items]) {
    if (isScalar(pair.key) && !wantIds.includes(String(pair.key.value))) moves.delete(pair.key.value);
  }
  for (const id of wantIds) {
    const next = changeValue(want.move[id]);
    const previous = have.move[id] && changeValue(have.move[id]);
    const written = moves.get(id, true);
    if (previous !== undefined && moves.has(id) && JSON.stringify(previous) === JSON.stringify(next)) continue;
    // A change that stays a mapping is edited key by key, so the keys that still say the same keep their colour names and comments.
    if (previous !== undefined && isMap(written) && !Array.isArray(next)) patchEntry(doc, written, STEP_CHANGE_KEYS, changeKeys(previous), changeKeys(next));
    else setValue(doc, moves, id, next);
  }
  const rank = (key: unknown) => wantIds.indexOf(String(isScalar(key) ? key.value : key));
  moves.items.sort((a, b) => rank(a.key) - rank(b.key));
}

function itemNode(doc: Document, item: Item, theme: Theme, font: FontName) {
  const node = doc.createNode(sceneItemValue(item, false, theme, font));
  flowLeafArrays(node);
  return node;
}

/** Sets a canvas key; a new one goes where fresh code would put it, after the keys that come before it. */
export function setCanvasKey(doc: Document, canvas: YAMLMap, key: string, value: unknown): void {
  if (canvas.has(key)) {
    setValue(doc, canvas, key, value);
    return;
  }
  const earlier = CANVAS_ORDER.slice(0, Math.max(0, CANVAS_ORDER.indexOf(key)));
  let index = -1;
  canvas.items.forEach((pair, i) => {
    if (isScalar(pair.key) && earlier.includes(String(pair.key.value))) index = i;
  });
  const node = doc.createNode(value);
  flowLeafArrays(node);
  canvas.items.splice(index + 1, 0, doc.createPair(key, node));
}

/** Sets, changes or removes the theme; a theme mapping is edited key by key so its comments survive. */
export function patchTheme(doc: Document, canvas: YAMLMap, have: ThemeSpec | undefined, want: ThemeSpec | undefined): void {
  if (!want) {
    canvas.delete('theme');
    return;
  }
  const node = canvas.get('theme', true);
  if (!isMap(node)) {
    setCanvasKey(doc, canvas, 'theme', themeValue(want));
    return;
  }
  const before: Record<string, string | undefined> = have ? { base: have.base, ...have.colors } : {};
  const after: Record<string, string | undefined> = { base: want.base, ...want.colors };
  for (const key of ['base', ...COLOR_TOKENS]) {
    if (after[key] === undefined) node.delete(key);
    else if (before[key] === after[key]) continue;
    // A mapping without a base (dark) gets one first, where it reads best.
    else if (key === 'base' && !node.has('base')) node.items.unshift(doc.createPair('base', after.base));
    else setValue(doc, node, key, after[key]);
  }
}

function patchCanvas(doc: Document, have: Project, want: Project, theme: Theme): void {
  if (have.name !== want.name) doc.set('name', want.name);
  let canvas: unknown = doc.get('canvas', true);
  if (!isMap(canvas)) {
    canvas = doc.createNode({});
    doc.set('canvas', canvas);
  }
  const map = canvas as YAMLMap;
  if (have.width !== want.width || have.height !== want.height) setValue(doc, map, 'size', canvasSizeValue(want));
  const themeChanged = !sameTheme(have.theme, want.theme);
  if (themeChanged) patchTheme(doc, map, have.theme, want.theme);
  if (have.font !== want.font) {
    if (want.font) setCanvasKey(doc, map, 'font', want.font);
    else map.delete('font');
  }
  if (themeChanged || have.background !== want.background) {
    // A themed scene leaves out the theme's background; an unwritten one that the new theme would change is written.
    const fallback = theme.colors.background;
    if (want.theme && want.background === fallback) map.delete('background');
    else if (have.background !== want.background || (!map.has('background') && want.background !== fallback)) setValue(doc, map, 'background', want.background);
  }
  if (!samePattern(have.pattern, want.pattern)) patchPattern(doc, map, have.pattern, want.pattern, theme);
  if (!sameCaptions(have, want)) {
    const captions = captionsValue(want);
    if (captions) setValue(doc, map, 'captions', captions);
    else map.delete('captions');
  }
  if (!near(have.duration, want.duration, 0.005)) setValue(doc, map, 'length', round2(want.duration));
}

/** Sets, changes or removes the pattern; a pattern mapping is edited key by key so its comments survive. */
function patchPattern(doc: Document, canvas: YAMLMap, have: Pattern | undefined, want: Pattern | undefined, theme: Theme): void {
  if (!want) {
    canvas.delete('pattern');
    return;
  }
  const node = canvas.get('pattern', true);
  if (!isMap(node)) {
    setValue(doc, canvas, 'pattern', patternValue(want, theme));
    return;
  }
  const before = have ? patternFields(have, theme) : {};
  const after = patternFields(want, theme);
  for (const key of PATTERN_KEYS) {
    if (after[key] === undefined && !patternKeyApplies(key, want)) node.delete(key);
    else if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    else if (after[key] === undefined) node.delete(key);
    else setValue(doc, node, key, after[key]);
  }
}

/**
 * Writes the wanted moves. Each code entry that already says exactly what a wanted move says is kept as it is (with
 * its comments); the other wanted moves take the remaining entries in order, edited key by key; the rest are new.
 */
function patchMoves(doc: Document, node: YAMLMap, want: Item): void {
  const wanted = (want.moves ?? []).map(moveValue);
  if (!wanted.length) {
    node.delete('moves');
    return;
  }
  const seq = node.get('moves', true);
  if (!isSeq(seq)) {
    setValue(doc, node, 'moves', wanted);
    return;
  }
  const kind = TYPE_KIND[want.type];
  const entries = seq.items as unknown[];
  const theme = buildTheme(readScene(doc.toJS()).scene.canvas.theme);
  const written = (entry: unknown) => {
    if (!isMap(entry)) return undefined;
    const move = readMoveValue(entry.toJSON(), kind, theme);
    return move && JSON.stringify(moveValue(sceneMove(move)));
  };
  const used = new Set<number>();
  const exact = wanted.map((w) => {
    const k = entries.findIndex((entry, i) => !used.has(i) && written(entry) === JSON.stringify(w));
    if (k >= 0) used.add(k);
    return k;
  });
  const free = entries.map((_, i) => i).filter((i) => !used.has(i) && isMap(entries[i]));
  seq.items = wanted.map((w, j) => {
    if (exact[j] >= 0) return entries[exact[j]];
    const k = free.shift();
    if (k === undefined) {
      const fresh = doc.createNode(w);
      flowLeafArrays(fresh);
      return fresh;
    }
    const entry = entries[k] as YAMLMap;
    // Compared as the code reads (colour names as the theme's colours), so a key that still says the same stays as written.
    const move = readMoveValue(entry.toJSON(), kind, theme);
    patchEntry(doc, entry, MOVE_KEYS, move ? moveValue(sceneMove(move)) : (entry.toJSON() as Record<string, unknown>), w);
    return entry;
  }) as typeof seq.items;
}

/** Edits a move or a step change key by key: a key that goes is removed, and only a key whose value differs is set. */
function patchEntry(doc: Document, node: YAMLMap, keys: readonly string[], before: Record<string, unknown>, after: Record<string, unknown>): void {
  for (const key of keys) {
    if (after[key] === undefined) node.delete(key);
    else if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) setValue(doc, node, key, after[key]);
  }
}

function patchItem(doc: Document, node: YAMLMap, have: Item, want: Item, controlled: boolean, theme: Theme, font: FontName): void {
  const set: Setter = (key, value) => setValue(doc, node, key, value);
  const remove: Remover = (keys) => keys.forEach((key) => node.delete(key));
  const kind = TYPE_KIND[want.type];
  if (have.name !== want.name) {
    if (want.name === want.id) remove(['name']);
    else set('name', want.name);
  }
  if (want.type === 'line' || want.type === 'arrow') patchLine(set, remove, kind, have, want, theme);
  else patchPlacement(set, remove, have, want);
  if (!near(have.opacity, want.opacity, 0.005)) {
    if (want.opacity === 1) remove(['opacity']);
    else set('opacity', round2(want.opacity));
  }
  patchStyle(set, remove, have, want);
  patchText(set, remove, kind, have, want, theme, font);
  if (want.type === 'meter') patchMeter(set, remove, have, want, theme);
  if (!sameLoop(have.loop, want.loop)) patchKeys(set, remove, LOOP_KEYS, loopValues(have, theme), loopValues(want, theme));
  if (!sameGlow(have.glow, want.glow)) patchKeys(set, remove, GLOW_KEYS, glowValues(have, theme), glowValues(want, theme));
  if (!sameItemSounds(have.sounds, want.sounds)) patchKeys(set, remove, ITEM_SOUND_KEYS, itemSoundValues(have), itemSoundValues(want));
  if (!sameMoves(have.moves, want.moves)) patchMoves(doc, node, want);
  if (want.icon && have.icon?.name !== want.icon.name) set('icon', want.icon.name);
  if (want.image && have.image?.file !== want.image.file) set('image', want.image.file);
  if (want.type === 'image' && !sameImage(have.image, want.image)) patchKeys(set, remove, IMAGE_KEYS, imageValues(have), imageValues(want));
  if (controlled) remove(TIMING_KEYS);
  else if (!near(have.start, want.start, 0.005) || !near(have.end, want.end, 0.005)) {
    remove(TIMING_KEYS);
    set('time', timeText(want));
  }
  if (!sameAnim(have.animIn, want.animIn)) set('in', animText(want.animIn));
  if (!sameAnim(have.animOut, want.animOut)) set('out', animText(want.animOut));
}

/**
 * Sets or removes a loop's or glow's keys where their written values differ. When it goes altogether, all its keys
 * go, including defaults written out (like `breathe: false`), which would otherwise be left without their main key.
 */
function patchKeys(set: Setter, remove: Remover, keys: readonly string[], before: Record<string, unknown>, after: Record<string, unknown>): void {
  if (!Object.keys(after).length) {
    remove(keys);
    return;
  }
  for (const key of keys) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    if (after[key] === undefined) remove([key]);
    else set(key, after[key]);
  }
}

function patchLine(set: Setter, remove: Remover, kind: string, have: Item, want: Item, theme: Theme): void {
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
  if (!sameFlow(a?.flow, b.flow)) {
    const f = b.flow;
    if (!f) remove(['flow', 'flowSpeed', 'flowColor']);
    else {
      if (a?.flow?.dots !== f.dots) set('flow', f.dots);
      if ((a?.flow?.speed ?? FLOW_SPEED) !== f.speed) {
        if (f.speed === FLOW_SPEED) remove(['flowSpeed']);
        else set('flowSpeed', round2(f.speed));
      }
      if ((a?.flow?.color ?? theme.colors.accent) !== f.color) {
        if (f.color === theme.colors.accent) remove(['flowColor']);
        else set('flowColor', colorValue(f.color));
      }
    }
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

function patchStyle(set: Setter, remove: Remover, have: Item, want: Item): void {
  const a = have.style;
  const b = want.style;
  if ((want.type === 'rect' || want.type === 'circle' || want.type === 'image') && a.shadow !== b.shadow) {
    if (b.shadow) set('shadow', b.shadow);
    else remove(['shadow']);
  }
  if (want.type === 'rect' || want.type === 'circle' || want.type === 'meter') {
    if (a.fill !== b.fill) set('fill', colorValue(b.fill));
    if (a.stroke !== b.stroke) set('border', colorValue(b.stroke));
    if (!near(a.strokeWidth, b.strokeWidth)) set('borderWidth', round2(b.strokeWidth));
    if (want.type === 'rect' && !near(a.cornerRadius, b.cornerRadius)) set('radius', round2(b.cornerRadius));
  } else if (want.type === 'image') {
    if (a.fill !== b.fill) set('fill', colorValue(b.fill));
    if (a.stroke !== b.stroke) set('border', colorValue(b.stroke));
    if (!near(a.strokeWidth, b.strokeWidth)) set('borderWidth', round2(b.strokeWidth));
    if (!near(a.cornerRadius, b.cornerRadius)) set('radius', round2(b.cornerRadius));
  } else if (want.type !== 'text') {
    if (a.stroke !== b.stroke) set('color', colorValue(b.stroke));
    if (!near(a.strokeWidth, b.strokeWidth)) set('thickness', round2(b.strokeWidth));
  }
}

/** A meter's level, switches and bar colour; defaults are removed rather than written. */
function patchMeter(set: Setter, remove: Remover, have: Item, want: Item, theme: Theme): void {
  const a = have.meter;
  const b = want.meter;
  if (!b) return;
  if (!a || !sameLevel(a.level, b.level)) set('level', levelText(b.level));
  if (a?.warn !== b.warn) {
    if (b.warn) set('warn', true);
    else remove(['warn']);
  }
  if (a?.percent !== b.percent) {
    if (b.percent) remove(['percent']);
    else set('percent', false);
  }
  if (a?.color !== b.color) {
    if (b.color === theme.colors.accent) remove(['color']);
    else set('color', colorValue(b.color));
  }
}

function patchText(set: Setter, remove: Remover, kind: string, have: Item, want: Item, theme: Theme, font: FontName): void {
  if (want.type === 'image') return;
  if (want.type === 'line' || want.type === 'arrow') return;
  if (want.type === 'meter') {
    // A meter's label only has text and a size (its `color` is the bar).
    const before = have.text?.content ? have.text : undefined;
    const after = want.text?.content ? want.text : undefined;
    if (before?.content !== after?.content) set(kind, after?.content ?? '');
    if (!after) remove(['fontSize']);
    else if ((before?.fontSize ?? METER_LABEL_SIZE) !== after.fontSize) {
      if (after.fontSize === METER_LABEL_SIZE) remove(['fontSize']);
      else set('fontSize', round2(after.fontSize));
    }
    return;
  }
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
  // No font is Inter; the scene's font is left out.
  const wantFont = textFont(b);
  if (textFont(a) !== wantFont) {
    if (wantFont === font) remove(['font']);
    else set('font', wantFont);
  }
  if (!near(a.fontSize, b.fontSize)) set('fontSize', round2(b.fontSize));
  if (a.fontWeight !== b.fontWeight) set('fontWeight', WEIGHT_NAMES[b.fontWeight]);
  if (a.color !== b.color) set('color', colorValue(b.color));
  if (a.align !== b.align) set('align', b.align);
  if (!isText) return;
  if (a.pill.enabled !== b.pill.enabled || (b.pill.enabled && a.pill.color !== b.pill.color)) {
    if (b.pill.enabled) set('pill', pillValue(b.pill.color, theme));
    else remove(['pill', 'pillPadding', 'pillBorder']);
  }
  // No outline is none; the theme's outline is left out.
  const outline = pillOutline(b);
  if (b.pill.enabled && pillOutline(a) !== outline) {
    if (outline === theme.pillBorder) remove(['pillBorder']);
    else set('pillBorder', colorValue(outline));
  }
  if (b.pill.enabled && !near(a.pill.padding, b.pill.padding)) set('pillPadding', round2(b.pill.padding));
}
