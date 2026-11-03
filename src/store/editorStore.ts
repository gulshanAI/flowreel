import { create } from 'zustand';
import { temporal } from 'zundo';
import type { Item, ItemType, Move, Link, LinkEnd, Point, Project, Side, SoundClip, Step, SoundKind, SoundSource } from '../model/types';
import { DURATION_MAX, DURATION_MIN, defaultCaptions, defaultProject } from '../model/defaults';
import { createItem, itemTiming } from '../model/createItem';
import { projectLook } from '../model/theme';
import { clipDefaults, ITEM_SOUND_MOMENTS, KIND_KEY, newClip, normalizeClip, normalizeItemSound, takenIds } from '../model/sound';
import { phaseDurations } from '../engine/resolveItem';
import { normalizeGlow } from '../engine/glow';
import { normalizeMoves, offsetMoves, poseAt, type MoveLookup } from '../engine/move';
import { newStep, normalizeSteps, stepIndexAt, stepSpans } from '../engine/steps';
import { drawContext } from '../render/describe';
import { knownImageSize } from '../model/imageSizes';
import { fitTextBox } from '../model/textFit';
import { clamp, round2 } from '../model/math';
import { idBase, uniqueId } from '../model/ids';
import { clampTiming, normalizeCanvasSide } from '../model/limits';
import { defaultRoute, linksTo } from '../model/links';
import { boundsOf, center, contains, inflate, overlaps, type Box } from '../render/geometry';
import { sceneToProject, stripCodeFence } from '../scene';
import { patchScene } from '../scene/patch';
import { serializeProject } from '../scene/serialize';

const HISTORY_LIMIT = 100;

/** A clip added this close to the end (its length unknown) starts from the beginning instead, like a recording. */
const ADD_NEAR_END = 0.5;

export type ProjectSettings = Partial<Pick<Project, 'name' | 'width' | 'height' | 'background' | 'pattern' | 'duration' | 'steps' | 'captions'>>;

export interface EditorState {
  project: Project;
  /** The project as scene code; kept in step with `project` both ways. */
  sceneText: string;
  selectedId: string | null;
  time: number;
  playing: boolean;
  addItem: (type: ItemType, opts?: { center?: { x: number; y: number }; iconName?: string; imageFile?: string }) => string;
  /** Adds an arrow between two ends (items or points) and selects it; returns its id. */
  connect: (from: LinkEnd, to: LinkEnd) => string;
  /** Adds a box (a circle for circles, copying size and style) at `at`, connected from `from`; returns its id. */
  connectToNew: (from: { item: string; side?: Side }, at: Point) => string | null;
  updateItem: (id: string, patch: Partial<Item>) => void;
  addStep: (afterId?: string) => string;
  updateStep: (id: string, patch: Partial<Omit<Step, 'id'>>) => void;
  setSteps: (steps: Step[]) => void;
  removeStep: (id: string) => void;
  moveStep: (id: string, direction: 'earlier' | 'later') => void;
  removeItem: (id: string) => void;
  duplicateItem: (id: string) => string | null;
  moveLayer: (id: string, direction: 'up' | 'down') => void;
  /** Adds a clip (at the playhead unless `at` is given) and selects it; returns its id. */
  /** Without `at` the clip goes at the playhead, moved earlier when it wouldn't fit before the video's end (`sourceDuration`, seconds, when known) and to 0 within 0.5 s of the end when not. */
  addClip: (kind: SoundKind, source: SoundSource, at?: number, sourceDuration?: number) => string;
  updateClip: (id: string, patch: Partial<Omit<SoundClip, 'id'>>) => void;
  removeClip: (id: string) => void;
  duplicateClip: (id: string) => string | null;
  select: (id: string | null) => void;
  setTime: (time: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  updateProject: (patch: ProjectSettings) => void;
  resetProject: () => void;
  /** Applies scene code: valid code replaces the project; invalid code is only kept as text. */
  applySceneText: (text: string) => void;
}

interface History {
  project: Project;
  sceneText: string;
}

/** Rounds item sound volumes, and drops the loop sound of an item without a loop; none left = no sounds. */
function normalizeSounds(item: Item): Item['sounds'] {
  const sounds: NonNullable<Item['sounds']> = {};
  for (const moment of ITEM_SOUND_MOMENTS) {
    const sound = item.sounds?.[moment];
    if (sound && (moment !== 'loop' || (item.loop && !item.link))) sounds[moment] = normalizeItemSound(sound);
  }
  return Object.keys(sounds).length ? sounds : undefined;
}

/** Everything that holds an id: new items and clips must not reuse one. */
const idHolders = (project: Project) => [...project.items, ...(project.sounds ?? []), ...(project.steps ?? [])];

/** Whether an item, clip or step in the project has this id (a selection that survives a new project). */
export const holdsId = (project: Project, id: string | null): boolean => id !== null && idHolders(project).some((holder) => holder.id === id);

function normalizeItem(item: Item, duration: number): Item {
  const next: Item = {
    ...item,
    ...clampTiming(item.start, item.end, duration),
    width: Math.max(1, item.width),
    height: Math.max(1, item.height),
    opacity: clamp(item.opacity, 0, 1),
    animIn: { ...item.animIn, duration: Math.max(0, item.animIn.duration) },
    animOut: { ...item.animOut, duration: Math.max(0, item.animOut.duration) },
    // Loop times in hundredths, like everything scene code writes.
    ...(item.loop && {
      loop: {
        ...item.loop,
        duration: round2(item.loop.duration),
        every: round2(item.loop.every),
        strength: round2(item.loop.strength),
        start: { ...item.loop.start, delay: round2(item.loop.start.delay) },
      },
    }),
    ...(item.glow && { glow: normalizeGlow(item.glow) }),
    ...(item.moves && { moves: item.link ? undefined : normalizeMoves(item.moves) }),
    ...(item.sounds && { sounds: normalizeSounds(item) }),
  };
  return next.type === 'text' ? fitTextBox(next) : next;
}

/**
 * Loops that started with a removed item start on their own; glow windows that followed one go, and the glow with them
 * when none are left; moves along a removed line become moves to where it ended (facing the way it went, with turn).
 */
function forgetRemoved(item: Item, removed: ReadonlySet<string>, lookup: MoveLookup): Item {
  let next = item;
  if (item.loop?.start.item !== undefined && removed.has(item.loop.start.item)) {
    next = { ...next, loop: { ...item.loop, start: { delay: item.loop.start.delay } } };
  }
  if (item.glow?.windows.some((w) => 'item' in w && removed.has(w.item))) {
    const windows = item.glow.windows.filter((w) => !('item' in w && removed.has(w.item)));
    next = { ...next, glow: windows.length ? { ...item.glow, windows } : undefined };
  }
  if (item.moves?.some((m) => m.along && removed.has(m.along.line))) {
    const moves = item.moves.map((m): Move => {
      if (!m.along || !removed.has(m.along.line)) return m;
      const pose = poseAt(item, m.end, lookup);
      const { along, ...rest } = m;
      if (!pose) return rest;
      return { ...rest, to: [round2(pose.center[0]), round2(pose.center[1])], ...(along.turn && { rotation: round2(pose.rotation) }) };
    });
    next = { ...next, moves };
  }
  return next;
}

/** The project lengthened to `duration`: items and clips that ran to its old end run to the new one. */
function toNewEnd(project: Project, duration: number): Project {
  const old = project.duration;
  const atEnd = (end: number) => Math.abs(end - old) < 0.005;
  return {
    ...project,
    duration,
    items: project.items.map((item) => (atEnd(item.end) ? { ...item, end: duration } : item)),
    ...(project.sounds && {
      sounds: project.sounds.map((clip) => (clip.length !== null && atEnd(clip.at + clip.length) ? { ...clip, length: round2(duration - clip.at) } : clip)),
    }),
  };
}

/** Space kept between a source and the box dropped next to it, so the arrow between them shows. */
const NEW_ITEM_GAP = 60;

/** A dropped box moved (if needed) to sit NEW_ITEM_GAP away from its source, on the side the drop point lies. */
function clearOf(source: Box, box: Box): Box {
  const half = NEW_ITEM_GAP / 2;
  if (!overlaps(inflate(box, half), inflate(source, half))) return box;
  const [sx, sy] = center(source);
  const [bx, by] = center(box);
  if (Math.abs(bx - sx) / source.width >= Math.abs(by - sy) / source.height) {
    return { ...box, x: bx >= sx ? source.x + source.width + NEW_ITEM_GAP : source.x - NEW_ITEM_GAP - box.width };
  }
  return { ...box, y: by >= sy ? source.y + source.height + NEW_ITEM_GAP : source.y - NEW_ITEM_GAP - box.height };
}

/**
 * New items start one in-animation before the playhead, so they're fully in (visible and editable) there;
 * where that can't hold (very start or end of the timeline) the playhead moves to where they are.
 */
function placeInTime(draft: Item, project: Project, time: number): { item: Item; time: number } {
  const item = { ...draft, ...itemTiming(Math.max(0, time - draft.animIn.duration), project.duration) };
  const { inDur, outDur } = phaseDurations(item);
  const fullyIn = item.start + inDur;
  const atRest = time >= fullyIn && time < item.end - outDur;
  return { item, time: atRest ? time : fullyIn };
}

export function createEditorStore(initial: Project = defaultProject(), initialScene?: string) {
  return create<EditorState>()(
    temporal(
      (set, get) => {
        /** Every project change from the editor also patches the scene code. */
        const commit = (next: Project, extra: Partial<EditorState> = {}) => {
          let project = normalizeSteps(next);
          // Steps never run past the video: it grows to fit them (and is never shortened).
          const spans = stepSpans(project.steps ?? [], project.duration);
          const last = (project.steps ?? [])[spans.length - 1];
          const end = last ? spans[spans.length - 1].start + last.hold : 0;
          if (end > project.duration) project = toNewEnd(project, Math.min(DURATION_MAX, round2(end)));
          const current = get();
          const sceneText = project === current.project ? current.sceneText : patchScene(current.sceneText, project);
          set({ ...extra, project, sceneText });
        };

        return {
          project: initial,
          sceneText: initialScene ?? serializeProject(initial),
          selectedId: null,
          time: 0,
          playing: false,

          addItem: (type, opts = {}) => {
            const { project, time } = get();
            const draft = createItem(type, {
              ...projectLook(project),
              center: opts.center ?? { x: project.width / 2, y: project.height / 2 },
              time,
              projectDuration: project.duration,
              existing: idHolders(project),
              iconName: opts.iconName,
              imageFile: opts.imageFile,
              imageSize: opts.imageFile ? knownImageSize(opts.imageFile) : undefined,
            });
            const placed = placeInTime(draft, project, time);
            commit({ ...project, items: [...project.items, placed.item] }, { selectedId: placed.item.id, time: placed.time });
            return placed.item.id;
          },

          connect: (from, to) => {
            const { project, time } = get();
            const draft = createItem('arrow', { ...projectLook(project), center: { x: 0, y: 0 }, time, projectDuration: project.duration, existing: idHolders(project) });
            const link: Link = { from, to, route: defaultRoute(from, to), dash: false, heads: 'end' };
            const placed = placeInTime({ ...draft, link }, project, time);
            commit({ ...project, items: [...project.items, placed.item] }, { selectedId: placed.item.id, time: placed.time });
            return placed.item.id;
          },

          connectToNew: (from, at) => {
            const { project, time } = get();
            const source = project.items.find((item) => item.id === from.item);
            if (!source || contains(boundsOf(source), at)) return null;
            const type: ItemType = source.type === 'circle' ? 'circle' : 'rect';
            const look = projectLook(project);
            let shape = createItem(type, { ...look, center: { x: at[0], y: at[1] }, time, projectDuration: project.duration, existing: idHolders(project) });
            if (source.type === type) {
              shape = { ...shape, width: source.width, height: source.height, x: at[0] - source.width / 2, y: at[1] - source.height / 2, style: { ...source.style } };
            }
            const { x, y } = clearOf(boundsOf(source), shape);
            shape = { ...shape, x: round2(x), y: round2(y) };
            const placedShape = placeInTime(shape, project, time);
            const items = [...project.items, placedShape.item];
            const arrow = createItem('arrow', { ...look, center: { x: 0, y: 0 }, time, projectDuration: project.duration, existing: [...items, ...(project.sounds ?? []), ...(project.steps ?? [])] });
            const link: Link = { from, to: { item: placedShape.item.id }, route: 'elbow', dash: false, heads: 'end' };
            const placedArrow = placeInTime({ ...arrow, link }, project, time);
            commit({ ...project, items: [...items, placedArrow.item] }, { selectedId: placedShape.item.id, time: placedShape.time });
            return placedShape.item.id;
          },

          updateItem: (id, patch) => {
            const { project } = get();
            commit({
              ...project,
              items: project.items.map((item) => (item.id === id ? normalizeItem({ ...item, ...patch }, project.duration) : item)),
            });
          },

          addStep: (afterId) => {
            const { project, time } = get();
            const steps = project.steps ?? [];
            const spans = stepSpans(steps, project.duration);
            const after = afterId !== undefined ? steps.findIndex((s) => s.id === afterId) : (stepIndexAt(spans, time) ?? -1);
            const step = newStep(uniqueId('step', takenIds(project)));
            const next = [...steps];
            next.splice(after + 1, 0, step);
            // commit lengthens the video when the steps no longer fit.
            commit({ ...project, steps: next }, { selectedId: step.id, time: stepSpans(next, project.duration)[after + 1].start });
            return step.id;
          },

          updateStep: (id, patch) => {
            const { project } = get();
            commit({ ...project, steps: (project.steps ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)) });
          },

          setSteps: (steps) => {
            const { project } = get();
            commit({ ...project, steps });
          },

          removeStep: (id) => {
            const { project, selectedId } = get();
            const steps = [...(project.steps ?? [])];
            const k = steps.findIndex((s) => s.id === id);
            if (k < 0) return;
            const gone = steps[k];
            const before = steps[k - 1];
            const after = steps[k + 1];
            if (before) steps[k - 1] = { ...before, add: [...before.add, ...gone.add] };
            else if (after) steps[k + 1] = { ...after, add: [...gone.add, ...after.add] };
            if (after) steps[k + 1] = { ...steps[k + 1], remove: [...gone.remove, ...steps[k + 1].remove] };
            steps.splice(k, 1);
            const lookup = drawContext(project, () => undefined);
            const items = project.items.map((item) => forgetRemoved(item, new Set([id]), lookup));
            commit({ ...project, items, steps }, { selectedId: selectedId === id ? null : selectedId });
          },

          moveStep: (id, direction) => {
            const { project } = get();
            const steps = [...(project.steps ?? [])];
            const k = steps.findIndex((s) => s.id === id);
            const j = direction === 'earlier' ? k - 1 : k + 1;
            if (k < 0 || j < 0 || j >= steps.length) return;
            [steps[k], steps[j]] = [steps[j], steps[k]];
            commit({ ...project, steps });
          },

          removeItem: (id) => {
            const { project, selectedId } = get();
            if (project.steps?.some((s) => s.id === id)) return get().removeStep(id);
            if (project.sounds?.some((clip) => clip.id === id)) return get().removeClip(id);
            // Lines and arrows connected to the removed item go with it; loops and glows that referred to any of them let go.
            const removed = new Set(project.items.filter((item) => item.id === id || linksTo(item, id)).map((item) => item.id));
            const lookup = drawContext(project, () => undefined);
            const items = project.items.filter((item) => !removed.has(item.id)).map((item) => forgetRemoved(item, removed, lookup));
            commit({ ...project, items }, { selectedId: items.some((item) => item.id === selectedId) ? selectedId : null });
          },

          duplicateItem: (id) => {
            const { project } = get();
            if (project.sounds?.some((clip) => clip.id === id)) return get().duplicateClip(id);
            const index = project.items.findIndex((item) => item.id === id);
            if (index < 0) return null;
            const source = project.items[index];
            const copyId = uniqueId(idBase(source.type, source.icon?.name), takenIds(project));
            const copy: Item = { ...structuredClone(source), id: copyId, name: copyId, x: source.x + 24, y: source.y + 24, ...(source.moves && { moves: offsetMoves(source.moves, 24, 24) }) };
            const items = [...project.items];
            items.splice(index + 1, 0, copy);
            const swap = (ids: string[]) => ids.flatMap((x) => (x === id ? [x, copy.id] : [x]));
            const steps = project.steps?.map((s) => ({ ...s, add: swap(s.add), remove: swap(s.remove) }));
            commit({ ...project, items, ...(steps && { steps }) }, { selectedId: copy.id });
            return copy.id;
          },

          moveLayer: (id, direction) => {
            const { project } = get();
            const items = [...project.items];
            const from = items.findIndex((item) => item.id === id);
            const to = direction === 'up' ? from + 1 : from - 1;
            if (from < 0 || to < 0 || to >= items.length) return;
            [items[from], items[to]] = [items[to], items[from]];
            commit({ ...project, items });
          },

          addClip: (kind, source, at, sourceDuration) => {
            const { project, time } = get();
            const id = uniqueId(KIND_KEY[kind], takenIds(project));
            let start = at ?? time;
            if (at === undefined) {
              if (sourceDuration !== undefined && sourceDuration > 0) {
                if (start + sourceDuration > project.duration) start = Math.max(0, project.duration - sourceDuration);
              } else if (start >= project.duration - ADD_NEAR_END) start = 0;
            }
            const clip = normalizeClip(newClip(id, kind, source, start), project.duration);
            commit({ ...project, sounds: [...(project.sounds ?? []), clip] }, { selectedId: id });
            return id;
          },

          updateClip: (id, patch) => {
            const { project } = get();
            commit({
              ...project,
              sounds: project.sounds?.map((clip) => {
                if (clip.id !== id) return clip;
                const next = { ...clip, ...patch };
                // A clip moved to another row takes that row's looping and lowering.
                if (patch.kind && patch.kind !== clip.kind) {
                  const { loop, duck } = clipDefaults(patch.kind);
                  Object.assign(next, { loop, duck });
                }
                return normalizeClip(next, project.duration);
              }),
            });
          },

          removeClip: (id) => {
            const { project, selectedId } = get();
            const sounds = (project.sounds ?? []).filter((clip) => clip.id !== id);
            commit({ ...project, sounds: sounds.length ? sounds : undefined }, { selectedId: selectedId === id ? null : selectedId });
          },

          duplicateClip: (id) => {
            const { project } = get();
            const sounds = [...(project.sounds ?? [])];
            const index = sounds.findIndex((clip) => clip.id === id);
            if (index < 0) return null;
            const source = sounds[index];
            const copy = normalizeClip({ ...source, id: uniqueId(KIND_KEY[source.kind], takenIds(project)), at: source.at + 0.5 }, project.duration);
            sounds.splice(index + 1, 0, copy);
            commit({ ...project, sounds }, { selectedId: copy.id });
            return copy.id;
          },

          select: (id) => set({ selectedId: id }),
          setTime: (time) => set(({ project }) => ({ time: clamp(time, 0, project.duration) })),
          setPlaying: (playing) => set({ playing }),
          togglePlaying: () => set(({ playing }) => ({ playing: !playing })),

          updateProject: (patch) => {
            const { project, time } = get();
            const next: Project = { ...project, ...patch };
            next.width = normalizeCanvasSide(next.width, project.width);
            next.height = normalizeCanvasSide(next.height, project.height);
            next.duration = Number.isFinite(next.duration) ? round2(clamp(next.duration, DURATION_MIN, DURATION_MAX)) : project.duration;
            // Captions left at the default place stay at the default place for the new size.
            if ((next.width !== project.width || next.height !== project.height) && next.captions) {
              const [x, y] = defaultCaptions(project).at;
              if (next.captions.at[0] === x && next.captions.at[1] === y) next.captions = { ...next.captions, at: defaultCaptions(next).at };
            }
            if (next.duration !== project.duration) {
              next.items = project.items.map((item) => normalizeItem(item, next.duration));
              if (next.sounds) next.sounds = next.sounds.map((clip) => normalizeClip(clip, next.duration));
            }
            commit(next, { time: Math.min(time, next.duration) });
          },

          resetProject: () => {
            const project = defaultProject();
            set({ project, sceneText: serializeProject(project), selectedId: null, time: 0, playing: false });
          },

          applySceneText: (raw) => {
            const text = stripCodeFence(raw);
            const { project } = sceneToProject(text);
            if (!project) {
              set({ sceneText: text });
              return;
            }
            const { selectedId, time } = get();
            set({
              project,
              sceneText: text,
              selectedId: holdsId(project, selectedId) ? selectedId : null,
              time: Math.min(time, project.duration),
            });
          },
        };
      },
      {
        partialize: (state): History => ({ project: state.project, sceneText: state.sceneText }),
        equality: (past, current) => past.project === current.project && past.sceneText === current.sceneText,
        limit: HISTORY_LIMIT,
      },
    ),
  );
}

export type EditorStore = ReturnType<typeof createEditorStore>;

let gestureStart: History | null = null;
let gestureDepth = 0;

/**
 * Starts a continuous edit (a timeline drag, typing in a focused field or the code editor); intermediate
 * updates are not recorded. Gestures nest (a field can still be focused when a drag starts), and only the
 * outermost one records.
 */
export function beginGesture(store: EditorStore): void {
  if (gestureDepth++ > 0) return;
  const { project, sceneText } = store.getState();
  gestureStart = { project, sceneText };
  store.temporal.getState().pause();
}

/** Ends a continuous edit; the outermost end records it as one undo step if it changed anything. */
export function endGesture(store: EditorStore): void {
  if (gestureDepth === 0 || --gestureDepth > 0) return;
  store.temporal.getState().resume();
  const before = gestureStart;
  gestureStart = null;
  const { project, sceneText } = store.getState();
  if (!before || (before.project === project && before.sceneText === sceneText)) return;
  store.temporal.setState((history) => ({
    pastStates: [...history.pastStates, before].slice(-HISTORY_LIMIT),
    futureStates: [],
  }));
}
