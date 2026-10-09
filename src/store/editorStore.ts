import { create } from 'zustand';
import { temporal } from 'zundo';
import type { Item, ItemType, Project } from '../model/types';
import {
  CANVAS_MAX,
  CANVAS_MIN,
  DURATION_MAX,
  DURATION_MIN,
  MIN_ITEM_LENGTH,
  defaultProject,
} from '../model/defaults';
import { createItem, itemTiming } from '../model/createItem';
import { phaseDurations } from '../engine/resolveItem';
import { fitTextBox } from '../model/textFit';
import { clamp, round2 } from '../model/math';

const HISTORY_LIMIT = 100;

export type ProjectSettings = Partial<Pick<Project, 'name' | 'width' | 'height' | 'background' | 'duration'>>;

export interface EditorState {
  project: Project;
  selectedId: string | null;
  time: number;
  playing: boolean;
  addItem: (type: ItemType, opts?: { center?: { x: number; y: number }; iconName?: string }) => string;
  updateItem: (id: string, patch: Partial<Item>) => void;
  removeItem: (id: string) => void;
  duplicateItem: (id: string) => string | null;
  moveLayer: (id: string, direction: 'up' | 'down') => void;
  select: (id: string | null) => void;
  setTime: (time: number) => void;
  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  updateProject: (patch: ProjectSettings) => void;
  resetProject: () => void;
}

export function clampTiming(start: number, end: number, duration: number): { start: number; end: number } {
  const s = clamp(start, 0, Math.max(0, duration - MIN_ITEM_LENGTH));
  const e = clamp(end, s + MIN_ITEM_LENGTH, duration);
  return { start: round2(s), end: round2(e) };
}

export function normalizeCanvasSide(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return clamp(Math.round(value / 2) * 2, CANVAS_MIN, CANVAS_MAX);
}

function normalizeItem(item: Item, duration: number): Item {
  const next: Item = {
    ...item,
    ...clampTiming(item.start, item.end, duration),
    width: Math.max(1, item.width),
    height: Math.max(1, item.height),
    opacity: clamp(item.opacity, 0, 1),
    animIn: { ...item.animIn, duration: Math.max(0, item.animIn.duration) },
    animOut: { ...item.animOut, duration: Math.max(0, item.animOut.duration) },
  };
  return next.type === 'text' ? fitTextBox(next) : next;
}

export function createEditorStore(initial: Project = defaultProject()) {
  return create<EditorState>()(
    temporal(
      (set, get) => ({
        project: initial,
        selectedId: null,
        time: 0,
        playing: false,

        addItem: (type, opts = {}) => {
          const { project, time } = get();
          const draft = createItem(type, {
            center: opts.center ?? { x: project.width / 2, y: project.height / 2 },
            time,
            projectDuration: project.duration,
            existing: project.items,
            iconName: opts.iconName,
          });
          // Start one in-animation early so the new item is fully in (visible and editable) at the playhead.
          // Where that can't hold (very start or end of the timeline), move the playhead to where it is fully in.
          const item = { ...draft, ...itemTiming(Math.max(0, time - draft.animIn.duration), project.duration) };
          const { inDur, outDur } = phaseDurations(item);
          const fullyIn = item.start + inDur;
          const atRest = time >= fullyIn && time < item.end - outDur;
          set({
            project: { ...project, items: [...project.items, item] },
            selectedId: item.id,
            time: atRest ? time : fullyIn,
          });
          return item.id;
        },

        updateItem: (id, patch) =>
          set(({ project }) => ({
            project: {
              ...project,
              items: project.items.map((item) =>
                item.id === id ? normalizeItem({ ...item, ...patch }, project.duration) : item,
              ),
            },
          })),

        removeItem: (id) =>
          set(({ project, selectedId }) => ({
            project: { ...project, items: project.items.filter((item) => item.id !== id) },
            selectedId: selectedId === id ? null : selectedId,
          })),

        duplicateItem: (id) => {
          const { project } = get();
          const index = project.items.findIndex((item) => item.id === id);
          if (index < 0) return null;
          const source = project.items[index];
          const copy: Item = {
            ...structuredClone(source),
            id: crypto.randomUUID(),
            name: `${source.name} copy`,
            x: source.x + 24,
            y: source.y + 24,
          };
          const items = [...project.items];
          items.splice(index + 1, 0, copy);
          set({ project: { ...project, items }, selectedId: copy.id });
          return copy.id;
        },

        moveLayer: (id, direction) =>
          set(({ project }) => {
            const items = [...project.items];
            const from = items.findIndex((item) => item.id === id);
            const to = direction === 'up' ? from + 1 : from - 1;
            if (from < 0 || to < 0 || to >= items.length) return {};
            [items[from], items[to]] = [items[to], items[from]];
            return { project: { ...project, items } };
          }),

        select: (id) => set({ selectedId: id }),
        setTime: (time) => set(({ project }) => ({ time: clamp(time, 0, project.duration) })),
        setPlaying: (playing) => set({ playing }),
        togglePlaying: () => set(({ playing }) => ({ playing: !playing })),

        updateProject: (patch) =>
          set(({ project, time }) => {
            const next: Project = { ...project, ...patch };
            next.width = normalizeCanvasSide(next.width, project.width);
            next.height = normalizeCanvasSide(next.height, project.height);
            next.duration = Number.isFinite(next.duration)
              ? round2(clamp(next.duration, DURATION_MIN, DURATION_MAX))
              : project.duration;
            if (next.duration !== project.duration) {
              next.items = project.items.map((item) => normalizeItem(item, next.duration));
            }
            return { project: next, time: Math.min(time, next.duration) };
          }),

        resetProject: () => set({ project: defaultProject(), selectedId: null, time: 0, playing: false }),
      }),
      {
        partialize: (state) => ({ project: state.project }),
        equality: (past, current) => past.project === current.project,
        limit: HISTORY_LIMIT,
      },
    ),
  );
}

export type EditorStore = ReturnType<typeof createEditorStore>;

let gestureStart: Project | null = null;
let gestureDepth = 0;

/**
 * Starts a continuous edit (a timeline drag, typing in a focused field); intermediate updates are not
 * recorded. Gestures nest (a field can still be focused when a drag starts), and only the outermost
 * one records.
 */
export function beginGesture(store: EditorStore): void {
  if (gestureDepth++ > 0) return;
  gestureStart = store.getState().project;
  store.temporal.getState().pause();
}

/** Ends a continuous edit; the outermost end records it as one undo step if it changed anything. */
export function endGesture(store: EditorStore): void {
  if (gestureDepth === 0 || --gestureDepth > 0) return;
  store.temporal.getState().resume();
  const before = gestureStart;
  gestureStart = null;
  if (!before || before === store.getState().project) return;
  store.temporal.setState((history) => ({
    pastStates: [...history.pastStates, { project: before }].slice(-HISTORY_LIMIT),
    futureStates: [],
  }));
}
