# Scene Code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every scene also exists as editable YAML/JSON "scene code" that stays in two-way sync with the canvas, with connected arrows, a code panel, a JSON Schema and an AI guide.

**Architecture:** A pure `src/scene/` module reads YAML (via the `yaml` library, keeping comments and positions) into a checked `SceneDoc`, resolves it into the existing `Project` model, serializes projects into clean code, and patches existing code toward a changed project by re-resolving and setting explicit values only where the code and canvas differ. The store keeps `sceneText` next to `project`; every editor change patches it, and the CodeMirror panel applies valid code back. Connected lines/arrows (`Item.connect`) get their geometry from shared pure functions used by both the editor and the exporter.

**Tech Stack:** Existing stack plus `yaml` 2.x, CodeMirror 6 (`codemirror`, `@codemirror/lang-yaml`, `@codemirror/lint`, `@codemirror/state`, `@codemirror/view`, `@codemirror/theme-one-dark`), Ajv 8 (tests only).

**Spec:** `docs/superpowers/specs/2026-10-10-scene-code-design.md`

## Global Constraints

- Scene code keys and value syntax exactly as spec §2. Unknown keys are errors with "did you mean".
- `at` is the item **centre**. Default `gap` is 24. Default animation duration is 0.5 s; default easing is `easeOut`.
- Items without an `id` get `${base}${n}` in order. Base: `box`, `circle`, `line`, `arrow`, `text`, or the icon name.
- New editor items get readable ids. Their name is the id.
- Connector gap is 14 px. Elbow routes follow the dominant axis.
- The code is applied 400 ms after typing stops, and on blur. Invalid code never changes the project.
- Undo/redo covers `{ project, sceneText }`. The scene text is autosaved under `motion-poc:scene`.
- YAML output uses `lineWidth: 0, flowCollectionPadding: false`.
- Run unit tests with `node node_modules/vitest/vitest.mjs run …` (a local hook rewrites `npx vitest` output). Delete `.vitest/` after runs.
- Code blocks carry `title="<path>"` (4 backticks when the content has fences). Those blocks hold a file's full content.

## Review Focus

1. **Typing in the code editor passes through invalid states on every keystroke.** The project must never change and no text may be lost. Pinned by "keeps the project when the code is invalid" (Task 7) and the E2E typo step (Task 9).
2. **Canvas edits on code that uses comments, helpers and defaults** must keep the comments and still resolve to exactly the canvas. Pinned by `patch.test.ts` "resolves to the project" assertions (Task 6).
3. **Old saved projects** (UUID ids, no scene text) must load with readable ids and get code. Pinned by `ids.test.ts` migrateIds (Task 1) and the store test "starts with code describing the project" (Task 7).
4. **AI-written YAML with typical mistakes:** unquoted `#colors` (YAML reads them as comments, giving null), misspelt icons and keys, `typewriter` on a box. These need clear messages. Pinned by `read.test.ts` (Task 3).
5. **Connectors when items overlap or one end is deleted.** They must draw nothing, or be removed, and never crash. Pinned by `connectors.test.ts`, the describe tests (Task 2) and the cascade test (Task 1).

---

### Task 1: Model groundwork: readable ids, connections, line geometry

**Files:**
- Modify: `src/model/math.ts`, `src/model/types.ts`, `src/model/createItem.ts`, `src/store/persistence.ts`, `src/store/useEditor.ts`
- Create: `src/model/ids.ts`, `src/model/lineGeometry.ts`, `src/model/limits.ts`
- Replace: `src/store/editorStore.ts` (full content below)
- Test: `src/model/ids.test.ts`, `src/model/lineGeometry.test.ts`; update `src/model/createItem.test.ts`, `src/store/editorStore.test.ts`, `src/store/persistence.test.ts`

**Interfaces:**
- Produces:
  - `type Route = 'straight' | 'elbow'`, `interface Connection { from; to; route }`, `Item.connect?: Connection`
  - `ID_PATTERN`, `idBase(type, iconName?)`, `uniqueId(base, taken)`, `migrateIds(project)`
  - `type Point = [number, number]`, `LINE_BOX_HEIGHT = 24`, `boxFromPoints(a, b, height?) → { x, y, width, height, rotation }`, `pointsFromBox(item) → [Point, Point]`
  - `clampTiming(start, end, duration)`, `normalizeCanvasSide(value, fallback)` (moved to `model/limits.ts`)
  - `round2` now returns `0` instead of `-0`

- [ ] **Step 1: Write the failing tests**

```ts title="src/model/ids.test.ts"
import { describe, expect, it } from 'vitest';
import { idBase, migrateIds, uniqueId } from './ids';
import { createItem } from './createItem';
import { defaultProject } from './defaults';
import type { Item, ItemType } from './types';

const make = (type: ItemType): Item =>
  createItem(type, { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });

describe('uniqueId', () => {
  it('numbers from 1 and skips ids already taken', () => {
    expect(uniqueId('box', new Set())).toBe('box1');
    expect(uniqueId('box', new Set(['box1', 'box2']))).toBe('box3');
  });
});

describe('idBase', () => {
  it('uses scene-code kind names', () => {
    expect(idBase('rect')).toBe('box');
    expect(idBase('text')).toBe('text');
    expect(idBase('arrow')).toBe('arrow');
  });

  it('uses the icon name for icons', () => {
    expect(idBase('icon', 'database')).toBe('database');
    expect(idBase('icon')).toBe('icon');
  });
});

describe('migrateIds', () => {
  it('leaves projects with readable ids untouched', () => {
    const project = { ...defaultProject(), items: [make('rect')] };
    expect(migrateIds(project)).toBe(project);
  });

  it('gives uuid ids readable replacements and updates connections', () => {
    const box = { ...make('rect'), id: 'a1b2c3d4-0000-4000-8000-000000000000' };
    const other = { ...make('rect'), id: 'box1' };
    const arrow: Item = {
      ...make('arrow'),
      id: 'f0f0f0f0-1111-4111-8111-111111111111',
      connect: { from: box.id, to: 'box1', route: 'straight' },
    };
    const out = migrateIds({ ...defaultProject(), items: [box, other, arrow] });
    expect(out.items.map((item) => item.id)).toEqual(['box2', 'box1', 'arrow1']);
    expect(out.items[2].connect).toEqual({ from: 'box2', to: 'box1', route: 'straight' });
  });
});
```

```ts title="src/model/lineGeometry.test.ts"
import { describe, expect, it } from 'vitest';
import { boxFromPoints, pointsFromBox } from './lineGeometry';

describe('boxFromPoints', () => {
  it('turns a horizontal line into a centred box', () => {
    expect(boxFromPoints([100, 200], [400, 200])).toEqual({ x: 100, y: 188, width: 300, height: 24, rotation: 0 });
  });

  it('rotates the box to point down', () => {
    expect(boxFromPoints([0, 0], [0, 100])).toEqual({ x: -50, y: 38, width: 100, height: 24, rotation: 90 });
  });
});

describe('pointsFromBox', () => {
  it('recovers the end points of a free line', () => {
    const [a, b] = pointsFromBox(boxFromPoints([10, 20], [110, 120]));
    expect(a[0]).toBeCloseTo(10, 1);
    expect(a[1]).toBeCloseTo(20, 1);
    expect(b[0]).toBeCloseTo(110, 1);
    expect(b[1]).toBeCloseTo(120, 1);
  });
});
```

In `src/model/createItem.test.ts`, replace the three name expectations:

```ts
// in 'centers a rectangle on the given point with default timing'
expect(item).toMatchObject({ type: 'rect', start: 0, end: 3, id: 'box1', name: 'box1' });
```

```ts
it('gives readable ids, numbered per kind, and uses them as names', () => {
  const first = createItem('circle', base);
  const second = createItem('circle', { ...base, existing: [first] });
  expect([first.id, second.id]).toEqual(['circle1', 'circle2']);
  expect(second.name).toBe('circle2');
});
```

```ts
// in 'keeps the requested icon name'
expect(item.icon).toEqual({ name: 'server' });
expect(item).toMatchObject({ id: 'server1', name: 'server1' });
```

Append to the `items` describe block in `src/store/editorStore.test.ts`:

```ts
  it('removeItem also removes lines and arrows connected to it', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('circle');
    const arrow = store.getState().addItem('arrow');
    store.getState().updateItem(arrow, { connect: { from: a, to: b, route: 'straight' } });
    store.getState().select(arrow);
    store.getState().removeItem(b);
    expect(items(store).map((item) => item.id)).toEqual([a]);
    expect(store.getState().selectedId).toBeNull();
  });

  it('duplicateItem names the copy after its new readable id', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    expect(store.getState().duplicateItem(id)).toBe('box2');
    expect(items(store)[1].name).toBe('box2');
  });
```

Append to `src/store/persistence.test.ts` (inside the describe):

```ts
  it('rejects a connection without both ends', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    project.items.push({ ...arrow, connect: { from: 'a' } as never });
    storage.setItem(STORAGE_KEY, JSON.stringify(project));
    expect(loadProject(storage)).toBeNull();
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node node_modules/vitest/vitest.mjs run src/model src/store`
Expected: FAIL. `./ids` and `./lineGeometry` can't be resolved. The id/name expectations fail (`box1` vs a UUID). The cascade test fails (the arrow remains), and so does the connection test (it loads).

- [ ] **Step 3: Implement**

In `src/model/math.ts`, replace `round2`:

```ts
// + 0 turns -0 into 0, so rounded values never print as "-0".
export const round2 = (value: number): number => Math.round(value * 100) / 100 + 0;
```

In `src/model/types.ts`, add before `export interface Item`:

```ts
export type Route = 'straight' | 'elbow';

export interface Connection {
  from: string;
  to: string;
  route: Route;
}
```

and inside `Item`, after the `icon?` field:

```ts
  /** Lines and arrows only: drawn between two items and following them; the box fields are then unused. */
  connect?: Connection;
```

```ts title="src/model/ids.ts"
import type { ItemType, Project } from './types';

export const ID_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BASES: Record<ItemType, string> = {
  rect: 'box',
  circle: 'circle',
  line: 'line',
  arrow: 'arrow',
  text: 'text',
  icon: 'icon',
};

/** Base for new ids: the scene-code kind name, or the icon's own name for icons. */
export function idBase(type: ItemType, iconName?: string): string {
  if (type === 'icon' && iconName && ID_PATTERN.test(iconName)) return iconName;
  return BASES[type];
}

/** First `${base}${n}` (n ≥ 1) not in `taken`. */
export function uniqueId(base: string, taken: ReadonlySet<string>): string {
  for (let n = 1; ; n++) {
    const id = `${base}${n}`;
    if (!taken.has(id)) return id;
  }
}

const needsNewId = (id: string) => UUID.test(id) || !ID_PATTERN.test(id);

/** Older saves used random UUIDs; give those items short readable ids, updating connections. */
export function migrateIds(project: Project): Project {
  if (!project.items.some((item) => needsNewId(item.id))) return project;
  const taken = new Set(project.items.filter((item) => !needsNewId(item.id)).map((item) => item.id));
  const renamed = new Map<string, string>();
  for (const item of project.items) {
    if (!needsNewId(item.id)) continue;
    const id = uniqueId(idBase(item.type, item.icon?.name), taken);
    taken.add(id);
    renamed.set(item.id, id);
  }
  const rename = (id: string) => renamed.get(id) ?? id;
  return {
    ...project,
    items: project.items.map((item) => ({
      ...item,
      id: rename(item.id),
      ...(item.connect ? { connect: { ...item.connect, from: rename(item.connect.from), to: rename(item.connect.to) } } : {}),
    })),
  };
}
```

```ts title="src/model/lineGeometry.ts"
import type { Item } from './types';
import { round2 } from './math';

export type Point = [number, number];

/** Height of a free line's box: the line runs through its middle. */
export const LINE_BOX_HEIGHT = 24;

/** The rotated box the editor uses for a free line drawn from `a` to `b`. */
export function boxFromPoints(a: Point, b: Point, height = LINE_BOX_HEIGHT) {
  const width = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
  const cx = (a[0] + b[0]) / 2;
  const cy = (a[1] + b[1]) / 2;
  return {
    x: round2(cx - width / 2),
    y: round2(cy - height / 2),
    width: round2(width),
    height,
    rotation: round2((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI),
  };
}

/** End points of a free line's box (the line runs through the box centre along its rotation). */
export function pointsFromBox(item: Pick<Item, 'x' | 'y' | 'width' | 'height' | 'rotation'>): [Point, Point] {
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  const radians = (item.rotation * Math.PI) / 180;
  const dx = (Math.cos(radians) * item.width) / 2;
  const dy = (Math.sin(radians) * item.width) / 2;
  return [
    [round2(cx - dx), round2(cy - dy)],
    [round2(cx + dx), round2(cy + dy)],
  ];
}
```

```ts title="src/model/limits.ts"
import { CANVAS_MAX, CANVAS_MIN, MIN_ITEM_LENGTH } from './defaults';
import { clamp, round2 } from './math';

export function clampTiming(start: number, end: number, duration: number): { start: number; end: number } {
  const s = clamp(start, 0, Math.max(0, duration - MIN_ITEM_LENGTH));
  const e = clamp(end, s + MIN_ITEM_LENGTH, duration);
  return { start: round2(s), end: round2(e) };
}

export function normalizeCanvasSide(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return clamp(Math.round(value / 2) * 2, CANVAS_MIN, CANVAS_MAX);
}
```

In `src/model/createItem.ts`:
- delete the `NAMES` constant;
- add `import { idBase, uniqueId } from './ids';`
- replace `const count = opts.existing.filter((item) => item.type === type).length + 1;` with
  `const id = uniqueId(idBase(type, opts.iconName), new Set(opts.existing.map((item) => item.id)));`
- replace the `id: crypto.randomUUID(),` … `name: …,` lines of the item literal with `id,`, `type,` and `name: id,`.

In `src/store/persistence.ts`, add after `isTextProps`:

```ts
function isConnection(value: unknown): boolean {
  return (
    isObject(value) &&
    isString(value.from) &&
    isString(value.to) &&
    (value.route === 'straight' || value.route === 'elbow')
  );
}
```

and add `(value.connect === undefined || isConnection(value.connect)) &&` to the `isItemLike` conjunction (before the `text` check).

```ts title="src/store/useEditor.ts"
import { createEditorStore } from './editorStore';
import { loadProject } from './persistence';
import { migrateIds } from '../model/ids';

const saved = loadProject();
export const useEditor = createEditorStore(saved ? migrateIds(saved) : undefined);
```

```ts title="src/store/editorStore.ts"
import { create } from 'zustand';
import { temporal } from 'zundo';
import type { Item, ItemType, Project } from '../model/types';
import { DURATION_MAX, DURATION_MIN, defaultProject } from '../model/defaults';
import { createItem, itemTiming } from '../model/createItem';
import { phaseDurations } from '../engine/resolveItem';
import { fitTextBox } from '../model/textFit';
import { clamp, round2 } from '../model/math';
import { idBase, uniqueId } from '../model/ids';
import { clampTiming, normalizeCanvasSide } from '../model/limits';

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

const isAttachedTo = (id: string, item: Item) => item.connect?.from === id || item.connect?.to === id;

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
          set(({ project, selectedId }) => {
            // Lines and arrows connected to the removed item go with it.
            const items = project.items.filter((item) => item.id !== id && !isAttachedTo(id, item));
            return {
              project: { ...project, items },
              selectedId: items.some((item) => item.id === selectedId) ? selectedId : null,
            };
          }),

        duplicateItem: (id) => {
          const { project } = get();
          const index = project.items.findIndex((item) => item.id === id);
          if (index < 0) return null;
          const source = project.items[index];
          const copyId = uniqueId(idBase(source.type, source.icon?.name), new Set(project.items.map((item) => item.id)));
          const copy: Item = { ...structuredClone(source), id: copyId, name: copyId, x: source.x + 24, y: source.y + 24 };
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
```

- [ ] **Step 4: Run tests and type-check**

Run: `node node_modules/vitest/vitest.mjs run && ./node_modules/.bin/tsc --noEmit -p .`
Expected: all tests pass and tsc is clean.

- [ ] **Step 5: Commit**

```bash
git add src/model src/store
git commit -m "feat: readable item ids, connections and free line geometry"
```

---

### Task 2: Connected lines and arrows on the canvas and in export

**Files:**
- Create: `src/render/connectors.ts`
- Replace: `src/render/describe.ts`, `src/export/drawScene.ts`
- Modify: `src/canvas/EditorStage.tsx`
- Test: `src/render/connectors.test.ts`; append to `src/render/describe.test.ts`

**Interfaces:**
- Consumes: `Item.connect`, `Route`.
- Produces:
  - `interface Bounds { x; y; width; height; round: boolean }`, `boundsOf(item)`, `CONNECTOR_GAP = 14`
  - `connectorPoints(from, to, route, gap?) → number[]` (flat `[x1, y1, …]`, empty when nothing can be drawn)
  - `partialPolyline(points, progress)`, `polylineBox(points) → { x, y, width, height }`
  - `type BoundsLookup = (id) => Bounds | undefined`
  - `describeItem(item, resolved, getIcon, getBounds?)`, where `ItemDesc` gains `hitBox: { x; y; width; height }`

- [ ] **Step 1: Write the failing tests**

```ts title="src/render/connectors.test.ts"
import { describe, expect, it } from 'vitest';
import { connectorPoints, partialPolyline, polylineBox, type Bounds } from './connectors';

const rect = (x: number, y: number, width = 100, height = 50): Bounds => ({ x, y, width, height, round: false });

describe('connectorPoints', () => {
  it('runs a straight connector between facing edges, leaving a gap', () => {
    expect(connectorPoints(rect(0, 0), rect(300, 0), 'straight', 10)).toEqual([110, 25, 290, 25]);
  });

  it('stops at the edge of a circle along a diagonal', () => {
    const circle: Bounds = { x: 0, y: 0, width: 100, height: 100, round: true };
    const [sx, sy] = connectorPoints(circle, rect(400, 400, 100, 100), 'straight', 0);
    expect(sx).toBeCloseTo(50 + 50 / Math.SQRT2);
    expect(sy).toBeCloseTo(50 + 50 / Math.SQRT2);
  });

  it('draws nothing between overlapping items', () => {
    expect(connectorPoints(rect(0, 0), rect(40, 0), 'straight')).toEqual([]);
  });

  it('routes an elbow along the dominant horizontal axis', () => {
    expect(connectorPoints(rect(0, 0), rect(300, 200), 'elbow', 10)).toEqual([110, 25, 200, 25, 200, 225, 290, 225]);
  });

  it('routes an elbow vertically when the items are stacked', () => {
    expect(connectorPoints(rect(0, 0), rect(150, 300), 'elbow', 10)).toEqual([50, 60, 50, 175, 200, 175, 200, 290]);
  });
});

describe('partialPolyline', () => {
  it('cuts a polyline at a fraction of its length', () => {
    expect(partialPolyline([0, 0, 100, 0, 100, 100], 0.75)).toEqual([0, 0, 100, 0, 100, 50]);
  });

  it('returns nothing at zero and everything at one', () => {
    expect(partialPolyline([0, 0, 10, 0], 0)).toEqual([]);
    expect(partialPolyline([0, 0, 10, 0], 1)).toEqual([0, 0, 10, 0]);
  });
});

describe('polylineBox', () => {
  it('encloses every point', () => {
    expect(polylineBox([110, 25, 200, 25, 200, 225])).toEqual({ x: 110, y: 25, width: 90, height: 200 });
  });
});
```

Append to `src/render/describe.test.ts` (add `import type { Bounds } from './connectors';` and `type BoundsLookup` to the `./describe` import):

```ts
describe('describeItem connectors', () => {
  const boxes: Record<string, Bounds> = {
    a: { x: 0, y: 0, width: 100, height: 50, round: false },
    b: { x: 300, y: 0, width: 100, height: 50, round: false },
  };
  const lookup: BoundsLookup = (id) => boxes[id];
  const connector = (to = 'b') => make('arrow', { connect: { from: 'a', to, route: 'straight' } });

  it('draws from item to item', () => {
    expect(describeItem(connector(), REST, noIcons, lookup).children[0]).toMatchObject({
      kind: 'Arrow',
      config: { points: [114, 25, 286, 25] },
    });
  });

  it('pivots about the middle of its path', () => {
    const { group } = describeItem(connector(), { ...REST, dy: 10 }, noIcons, lookup);
    expect(group).toMatchObject({ x: 200, y: 35, offsetX: 200, offsetY: 25, rotation: 0 });
  });

  it('draws along the path with draw progress', () => {
    const { children } = describeItem(connector(), { ...REST, drawProgress: 0.5 }, noIcons, lookup);
    expect(children[0].config.points).toEqual([114, 25, 200, 25]);
  });

  it('draws nothing when an end is missing', () => {
    expect(describeItem(connector('gone'), REST, noIcons, lookup).children).toEqual([]);
  });

  it('pads its hit box around the path', () => {
    expect(describeItem(connector(), REST, noIcons, lookup).hitBox).toEqual({ x: 102, y: 13, width: 196, height: 24 });
  });
});

describe('describeItem hit box', () => {
  it('is the item box for placed items', () => {
    expect(describeItem(make('rect', { width: 100, height: 50 }), REST, noIcons).hitBox).toEqual({ x: 0, y: 0, width: 100, height: 50 });
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node node_modules/vitest/vitest.mjs run src/render`
Expected: FAIL. `./connectors` can't be resolved.

- [ ] **Step 3: Implement**

```ts title="src/render/connectors.ts"
import type { Item, Route } from '../model/types';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Ellipse instead of rectangle when working out where a connector leaves the item. */
  round: boolean;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Space between a connector's end and the item it touches. */
export const CONNECTOR_GAP = 14;

export function boundsOf(item: Item): Bounds {
  return { x: item.x, y: item.y, width: item.width, height: item.height, round: item.type === 'circle' };
}

/** Where a ray from the centre of `b` in direction (dx, dy) leaves its rectangle or ellipse. */
function exitPoint(b: Bounds, dx: number, dy: number): [number, number] {
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const hw = b.width / 2;
  const hh = b.height / 2;
  const scale = b.round
    ? 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2)
    : Math.min(dx === 0 ? Infinity : hw / Math.abs(dx), dy === 0 ? Infinity : hh / Math.abs(dy));
  return [cx + dx * scale, cy + dy * scale];
}

/** Flat point list for a connector between two items; empty when they overlap or touch. */
export function connectorPoints(from: Bounds, to: Bounds, route: Route, gap = CONNECTOR_GAP): number[] {
  const ax = from.x + from.width / 2;
  const ay = from.y + from.height / 2;
  const bx = to.x + to.width / 2;
  const by = to.y + to.height / 2;
  if (route === 'elbow') return elbowPoints(from, to, [ax, ay], [bx, by], gap);
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.hypot(dx, dy);
  if (length === 0) return [];
  const ux = dx / length;
  const uy = dy / length;
  const [sx, sy] = exitPoint(from, dx, dy);
  const [ex, ey] = exitPoint(to, -dx, -dy);
  const start = [sx + ux * gap, sy + uy * gap];
  const end = [ex - ux * gap, ey - uy * gap];
  if ((end[0] - start[0]) * ux + (end[1] - start[1]) * uy <= 0) return [];
  return [start[0], start[1], end[0], end[1]];
}

/** Right-angle path: out of one item along the dominant axis, across, and into the other. */
function elbowPoints(from: Bounds, to: Bounds, [ax, ay]: number[], [bx, by]: number[], gap: number): number[] {
  if (Math.abs(bx - ax) >= Math.abs(by - ay)) {
    const dir = Math.sign(bx - ax) || 1;
    const sx = ax + dir * (from.width / 2 + gap);
    const ex = bx - dir * (to.width / 2 + gap);
    if ((ex - sx) * dir <= 0) return [];
    const mid = (sx + ex) / 2;
    return [sx, ay, mid, ay, mid, by, ex, by];
  }
  const dir = Math.sign(by - ay) || 1;
  const sy = ay + dir * (from.height / 2 + gap);
  const ey = by - dir * (to.height / 2 + gap);
  if ((ey - sy) * dir <= 0) return [];
  const mid = (sy + ey) / 2;
  return [ax, sy, ax, mid, bx, mid, bx, ey];
}

/** The first `progress` (0..1) of a polyline's length. */
export function partialPolyline(points: number[], progress: number): number[] {
  if (points.length < 4 || progress >= 1) return points;
  if (progress <= 0) return [];
  const lengths: number[] = [];
  for (let i = 2; i < points.length; i += 2) lengths.push(Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]));
  let remaining = lengths.reduce((sum, length) => sum + length, 0) * progress;
  const out = [points[0], points[1]];
  for (let s = 0; s < lengths.length; s++) {
    const [x0, y0, x1, y1] = points.slice(2 * s, 2 * s + 4);
    if (remaining >= lengths[s]) {
      out.push(x1, y1);
      remaining -= lengths[s];
      continue;
    }
    const k = lengths[s] === 0 ? 0 : remaining / lengths[s];
    out.push(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
    break;
  }
  return out;
}

export function polylineBox(points: number[]): Box {
  if (points.length < 2) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
```

```ts title="src/render/describe.ts"
import type { Item, TextProps } from '../model/types';
import type { Resolved } from '../engine/resolveItem';
import { FONT_FAMILY, LINE_HEIGHT, pillPadding } from '../model/textFit';
import { clamp } from '../model/math';
import { connectorPoints, partialPolyline, polylineBox, type Bounds } from './connectors';

export type NodeKind = 'Rect' | 'Ellipse' | 'Line' | 'Arrow' | 'Text' | 'Image';

export interface NodeDesc {
  kind: NodeKind;
  config: Record<string, unknown>;
}

export interface GroupDesc {
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
}

/** Konva-agnostic drawing description shared by the editor (react-konva) and the exporter (Konva). */
export interface ItemDesc {
  group: GroupDesc;
  /** In the group's local coordinates: the item box spans 0..width, 0..height. */
  children: NodeDesc[];
  /** Hit area in the group's local coordinates; also the selection box in the editor. */
  hitBox: { x: number; y: number; width: number; height: number };
}

export type IconLookup = (
  name: string,
  color: string,
  strokeWidth: number,
  size: number,
) => CanvasImageSource | undefined;

/** Rest-pose bounds of other items, for connected lines and arrows. */
export type BoundsLookup = (id: string) => Bounds | undefined;

const CONNECTOR_HIT_PADDING = 12;

/** Icons are rasterized in 32 px steps so resizing doesn't re-render them on every pixel. */
export function iconRenderSize(item: Pick<Item, 'width' | 'height'>): number {
  return Math.min(2048, Math.ceil(Math.max(item.width, item.height, 1) / 32) * 32);
}

interface TextBox {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  wrap: 'word' | 'none';
  align?: TextProps['align'];
  padding?: number;
}

function textNode(text: TextProps, box: TextBox): NodeDesc {
  return {
    kind: 'Text',
    config: {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      text: box.text,
      fontSize: text.fontSize,
      fontFamily: FONT_FAMILY,
      fontStyle: String(text.fontWeight),
      fill: text.color,
      align: box.align ?? text.align,
      verticalAlign: 'middle',
      lineHeight: LINE_HEIGHT,
      wrap: box.wrap,
      padding: box.padding ?? 0,
    },
  };
}

function lineNode(item: Item, points: number[]): NodeDesc {
  const { stroke, strokeWidth } = item.style;
  const config: Record<string, unknown> = { points, stroke, strokeWidth, lineCap: 'round', lineJoin: 'round' };
  if (item.type === 'arrow') {
    const head = strokeWidth * 3 + 6;
    Object.assign(config, { fill: stroke, pointerLength: head, pointerWidth: head });
  }
  return { kind: item.type === 'arrow' ? 'Arrow' : 'Line', config };
}

/** Connected lines and arrows draw in canvas coordinates between their items. */
function describeConnector(item: Item, r: Resolved, getBounds: BoundsLookup): ItemDesc {
  const { from, to, route } = item.connect!;
  const fromBounds = getBounds(from);
  const toBounds = getBounds(to);
  const path = fromBounds && toBounds ? connectorPoints(fromBounds, toBounds, route) : [];
  const box = polylineBox(path);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const points = partialPolyline(path, clamp(r.drawProgress, 0, 1));
  const pad = CONNECTOR_HIT_PADDING;
  return {
    group: {
      x: cx + r.dx,
      y: cy + r.dy,
      offsetX: cx,
      offsetY: cy,
      rotation: 0,
      scaleX: r.scale,
      scaleY: r.scale,
      opacity: clamp(item.opacity * r.opacity, 0, 1),
    },
    children: points.length >= 4 ? [lineNode(item, points)] : [],
    hitBox: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad },
  };
}

export function describeItem(item: Item, r: Resolved, getIcon: IconLookup, getBounds: BoundsLookup = () => undefined): ItemDesc {
  if (item.connect) return describeConnector(item, r, getBounds);
  const { width: w, height: h } = item;
  const { fill, stroke, strokeWidth, cornerRadius } = item.style;
  const group: GroupDesc = {
    x: item.x + w / 2 + r.dx,
    y: item.y + h / 2 + r.dy,
    offsetX: w / 2,
    offsetY: h / 2,
    rotation: item.rotation,
    scaleX: r.scale,
    scaleY: r.scale,
    opacity: clamp(item.opacity * r.opacity, 0, 1),
  };
  const children: NodeDesc[] = [];
  const pushLabel = () => {
    if (item.text?.content) {
      children.push(textNode(item.text, { x: 0, y: 0, width: w, height: h, text: item.text.content, wrap: 'word', padding: 8 }));
    }
  };

  switch (item.type) {
    case 'rect':
      children.push({
        kind: 'Rect',
        config: { x: 0, y: 0, width: w, height: h, fill, stroke, strokeWidth, cornerRadius: Math.min(cornerRadius, w / 2, h / 2) },
      });
      pushLabel();
      break;
    case 'circle':
      children.push({
        kind: 'Ellipse',
        config: { x: w / 2, y: h / 2, radiusX: w / 2, radiusY: h / 2, fill, stroke, strokeWidth },
      });
      pushLabel();
      break;
    case 'line':
    case 'arrow': {
      const length = w * clamp(r.drawProgress, 0, 1);
      if (length > 0) children.push(lineNode(item, [0, h / 2, length, h / 2]));
      break;
    }
    case 'text': {
      if (!item.text) break;
      const pad = pillPadding(item);
      if (item.text.pill.enabled) {
        children.push({
          kind: 'Rect',
          config: { x: 0, y: 0, width: w, height: h, fill: item.text.pill.color, cornerRadius: Math.min(h / 2, 14) },
        });
      }
      const content = item.text.content;
      const typing = r.textProgress < 1;
      children.push(
        textNode(item.text, {
          x: pad.x,
          y: 0,
          width: Math.max(1, w - 2 * pad.x),
          height: h,
          text: typing ? content.slice(0, Math.round(r.textProgress * content.length)) : content,
          wrap: 'none',
          // Typed text grows from where the full text starts, not from the center.
          align: typing ? 'left' : item.text.align,
        }),
      );
      break;
    }
    case 'icon': {
      const image = item.icon ? getIcon(item.icon.name, stroke, strokeWidth, iconRenderSize(item)) : undefined;
      if (image) children.push({ kind: 'Image', config: { x: 0, y: 0, width: w, height: h, image } });
      break;
    }
  }
  return { group, children, hitBox: { x: 0, y: 0, width: w, height: h } };
}
```

```ts title="src/export/drawScene.ts"
import Konva from 'konva';
import type { Project } from '../model/types';
import { resolveItem } from '../engine/resolveItem';
import { boundsOf } from '../render/connectors';
import { describeItem, type IconLookup, type NodeDesc, type NodeKind } from '../render/describe';

const CONSTRUCTORS = {
  Rect: Konva.Rect,
  Ellipse: Konva.Ellipse,
  Line: Konva.Line,
  Arrow: Konva.Arrow,
  Text: Konva.Text,
  Image: Konva.Image,
} as unknown as Record<NodeKind, new (config: Record<string, unknown>) => Konva.Shape>;

const createNode = (desc: NodeDesc) => new CONSTRUCTORS[desc.kind](desc.config);

/** Rebuilds and draws the whole scene at time `t` using the same descriptions as the editor. */
export function drawSceneOnLayer(layer: Konva.Layer, project: Project, t: number, getIcon: IconLookup): void {
  const bounds = new Map(project.items.map((item) => [item.id, boundsOf(item)]));
  layer.destroyChildren();
  layer.add(new Konva.Rect({ x: 0, y: 0, width: project.width, height: project.height, fill: project.background }));
  for (const item of project.items) {
    const resolved = resolveItem(item, t);
    if (!resolved.visible) continue;
    const { group, children } = describeItem(item, resolved, getIcon, (id) => bounds.get(id));
    const node = new Konva.Group(group);
    for (const child of children) node.add(createNode(child));
    layer.add(node);
  }
  layer.draw();
}
```

In `src/canvas/EditorStage.tsx`:
- change the React import to `import { useEffect, useMemo, useRef, useSyncExternalStore, type DragEvent } from 'react';` and add `import { boundsOf } from '../render/connectors';`
- make `anchorsFor` start with `if (item.connect) return [];`
- after `const selected = …`, add:

```ts
  const boundsLookup = useMemo(() => {
    const bounds = new Map(project.items.map((item) => [item.id, boundsOf(item)]));
    return (id: string) => bounds.get(id);
  }, [project.items]);
```

- in the item map:
  - change `const { group, children } = describeItem(item, resolved, getIconImage);` to `const { group, children, hitBox } = describeItem(item, resolved, getIconImage, boundsLookup);`
  - change `draggable` to `draggable={!item.connect}`
  - change the hitbox `<Rect width={item.width} height={item.height} fill="transparent" />` to `<Rect {...hitBox} fill="transparent" />`
- on `<Transformer`, add `rotateEnabled={!selected?.connect}`.

- [ ] **Step 4: Run tests, type-check, and look at it**

Run: `node node_modules/vitest/vitest.mjs run && ./node_modules/.bin/tsc --noEmit -p .`
Expected: all pass, tsc clean.

In Chrome, load a project containing two boxes and an arrow with `connect: { from, to, route: 'straight' }`. Check that:
- the arrow is drawn edge to edge;
- dragging a box makes the arrow follow;
- selecting the arrow shows a box with no handles, and it can't be dragged.

- [ ] **Step 5: Commit**

```bash
git add src/render src/export/drawScene.ts src/canvas/EditorStage.tsx
git commit -m "feat: connected lines and arrows that follow their items"
```

---
### Task 3: Reading scene code (format, checks, locations)

**Files:**
- Create: `src/scene/format.ts`, `src/scene/suggest.ts`, `src/scene/read.ts`, `src/scene/parse.ts`
- Test: `src/scene/suggest.test.ts`, `src/scene/read.test.ts`, `src/scene/parse.test.ts`
- Install: `npm i yaml`

**Interfaces:**
- Consumes: `ID_PATTERN`, `Point`, `getIconNode`, `ICON_NAMES`, canvas/duration limits.
- Produces:
  - `KINDS`, `type Kind`, `KIND_TYPE`, `TYPE_KIND`, `PLACEMENTS`, `type Placement`, `DEFAULT_GAP`
  - `ANIM_TYPES`, `EASING_NAMES`, `DEFAULT_ANIM_DURATION`, `DEFAULT_EASING`, `CANVAS_PRESETS`, `DEFAULT_LENGTH`
  - `FONT_WEIGHTS`, `WEIGHT_NAMES`, `KEYS_FOR`, `ALL_ITEM_KEYS`
  - `interface SceneAnim`, `interface SceneItem`, `interface SceneDoc`, `type Path`, `interface Problem { path; message }`
  - `closest(word, candidates)`, `didYouMean(word, candidates)`
  - `readScene(value) → { scene: SceneDoc; problems: Problem[] }`
  - `interface Located { message; from; to; line; col }`, `interface ParsedYaml { doc; lineCounter }`, `parseYaml(text)`, `syntaxProblems(parsed)`, `locate(parsed, path, message)`

- [ ] **Step 1: Install and write the failing tests**

Run: `npm i --no-fund --no-audit yaml`

```ts title="src/scene/suggest.test.ts"
import { describe, expect, it } from 'vitest';
import { closest, didYouMean } from './suggest';

describe('closest', () => {
  it('finds a near spelling', () => {
    expect(closest('colour', ['color', 'fill'])).toBe('color');
  });

  it('ignores case', () => {
    expect(closest('rightof', ['rightOf', 'leftOf'])).toBe('rightOf');
  });

  it('gives up when nothing is close', () => {
    expect(closest('xyz', ['color', 'fill'])).toBeUndefined();
  });
});

describe('didYouMean', () => {
  it('formats a hint, or nothing', () => {
    expect(didYouMean('databse', ['database'])).toBe(' (did you mean "database"?)');
    expect(didYouMean('zzzzzz', ['database'])).toBe('');
  });
});
```

```ts title="src/scene/read.test.ts"
import { describe, expect, it } from 'vitest';
import { readScene } from './read';

const read = (value: unknown) => readScene(value);
const messages = (value: unknown) => read(value).problems.map((p) => p.message);
const item = (raw: Record<string, unknown>) => read({ items: [raw] }).scene.items[0];

describe('readScene: top level', () => {
  it('reads a minimal scene with defaults', () => {
    const { scene, problems } = read({ items: [{ text: 'Hi' }] });
    expect(problems).toEqual([]);
    expect(scene.canvas).toEqual({ width: 1080, height: 1920 });
    expect(scene.items[0]).toEqual({ kind: 'text', label: 'Hi' });
  });

  it('reads canvas presets, sizes and lengths', () => {
    expect(read({ canvas: { size: '16:9' } }).scene.canvas).toMatchObject({ width: 1920, height: 1080 });
    expect(read({ canvas: { size: '1200x800', length: 6 } }).scene.canvas).toMatchObject({ width: 1200, height: 800, length: 6 });
    expect(read({ canvas: { size: [1000, 1000] } }).scene.canvas).toMatchObject({ width: 1000, height: 1000 });
  });

  it('rejects impossible canvas sizes and lengths', () => {
    expect(read({ canvas: { size: 'big' } }).problems[0].path).toEqual(['canvas', 'size']);
    expect(messages({ canvas: { size: [10, 10] } })[0]).toContain('between 200 and 3840');
    expect(messages({ canvas: { length: 500 } })[0]).toContain('between 1 and 120');
  });

  it('explains an empty scene', () => {
    expect(messages(null)[0]).toContain('empty');
  });

  it('points at unknown top-level keys with a suggestion', () => {
    expect(read({ itmes: [] }).problems[0]).toEqual({ path: ['itmes'], message: 'unknown key "itmes" (did you mean "items"?)' });
  });
});

describe('readScene: items', () => {
  it('needs exactly one kind', () => {
    expect(messages({ items: [{ at: [0, 0] }] })[0]).toContain('needs one of');
    expect(messages({ items: [{ text: 'a', box: 'b' }] })[0]).toContain('can\'t be both "text" and "box"');
  });

  it('suggests a fix for misspelt keys', () => {
    expect(read({ items: [{ text: 'a', colour: '#fff' }] }).problems[0]).toEqual({
      path: ['items', 0, 'colour'],
      message: 'unknown key "colour" (did you mean "color"?)',
    });
  });

  it('says when a key belongs to another kind', () => {
    expect(messages({ items: [{ text: 'a', radius: 4 }] })[0]).toBe('"radius" doesn\'t apply to text items');
  });

  it('turns numbers into text', () => {
    expect(item({ text: 1970 }).label).toBe('1970');
  });

  it('treats an empty box value as "no label"', () => {
    expect(item({ box: '' }).label).toBeNull();
    expect(item({ box: null }).label).toBeNull();
  });

  it('checks icon names against Lucide', () => {
    expect(messages({ items: [{ icon: 'databse' }] })[0]).toContain('did you mean "database"');
  });

  it('reads connected and free lines', () => {
    expect(item({ arrow: 'users -> db' }).connect).toEqual({ from: 'users', to: 'db' });
    expect(item({ line: [[0, 0], [100, 50]] }).points).toEqual([[0, 0], [100, 50]]);
    expect(messages({ items: [{ arrow: 'a -> a' }] })[0]).toContain('itself');
    expect(messages({ items: [{ arrow: 'nonsense' }] })[0]).toContain('"a -> b"');
    expect(messages({ items: [{ line: [[0, 0], [1, 1]], route: 'elbow' }] })[0]).toContain('connected');
  });

  it('rejects duplicate ids', () => {
    expect(messages({ items: [{ id: 'a', text: 'x' }, { id: 'a', text: 'y' }] })[0]).toContain('already used by item 1');
  });
});

describe('readScene: placement', () => {
  it('reads a helper with the default gap', () => {
    expect(item({ text: 'a', below: 'title' }).place).toEqual({ dir: 'below', ref: 'title', gap: 24 });
  });

  it('allows only one way of placing an item', () => {
    expect(messages({ items: [{ text: 'a', below: 'x', rightOf: 'y' }] })[0]).toContain('only one of');
    expect(messages({ items: [{ text: 'a', at: [0, 0], below: 'x' }] })[0]).toContain('either "at" or "below"');
    expect(messages({ items: [{ text: 'a', gap: 10 }] })[0]).toContain('gap only works with');
  });

  it('reads sizes as pairs or squares', () => {
    expect(item({ box: 'a', size: 160 }).size).toEqual([160, 160]);
    expect(item({ box: 'a', size: [360, 200] }).size).toEqual([360, 200]);
  });
});

describe('readScene: timing and animation', () => {
  it('reads time ranges in several forms', () => {
    expect(item({ text: 'a', time: '0.4 - 3' }).time).toEqual({ start: 0.4, end: 3 });
    expect(item({ text: 'a', time: '2 -' }).time).toEqual({ start: 2 });
    expect(item({ text: 'a', time: 2 }).time).toEqual({ start: 2 });
    expect(item({ text: 'a', time: [1, 4] }).time).toEqual({ start: 1, end: 4 });
  });

  it('rejects backwards ranges and mixed timing', () => {
    expect(messages({ items: [{ text: 'a', time: '3 - 1' }] })[0]).toContain('after the start');
    expect(messages({ items: [{ text: 'a', time: 1, after: 'b' }] })[0]).toContain('either "time" or "after"');
    expect(messages({ items: [{ text: 'a', after: 'b', with: 'c' }] })[0]).toContain('either "after" or "with"');
  });

  it('reads animation strings and objects', () => {
    expect(item({ text: 'a', in: 'pop 0.5s back' }).in).toEqual({ type: 'pop', duration: 0.5, easing: 'back' });
    expect(item({ text: 'a', out: 'fade 300ms' }).out).toEqual({ type: 'fade', duration: 0.3 });
    expect(item({ text: 'a', in: { type: 'slideUp', duration: 0.6 } }).in).toEqual({ type: 'slideUp', duration: 0.6 });
  });

  it('rejects animations that do not fit', () => {
    expect(messages({ items: [{ text: 'a', in: 'fdae' }] })[0]).toContain('did you mean "fade"');
    expect(messages({ items: [{ box: 'a', in: 'typewriter' }] })[0]).toBe('typewriter only works on text');
    expect(messages({ items: [{ arrow: 'a -> b', out: 'draw' }] })[0]).toBe('draw only works as an "in" animation');
    expect(messages({ items: [{ text: 'a', in: 'fade slowly' }] })[0]).toContain('"slowly" is not a duration');
  });
});

describe('readScene: style', () => {
  it('normalizes colors', () => {
    expect(item({ box: 'a', fill: '#FFF' }).fill).toBe('#ffffff');
    expect(item({ box: 'a', fill: 'none' }).fill).toBe('transparent');
  });

  it('explains unquoted hex colors', () => {
    expect(messages({ items: [{ box: 'a', fill: null }] })[0]).toContain('quote hex colors');
    expect(messages({ items: [{ box: 'a', fill: 'red' }] })[0]).toContain('not a color');
  });

  it('reads font weights by name or number', () => {
    expect(item({ text: 'a', fontWeight: 'bold' }).fontWeight).toBe(700);
    expect(item({ text: 'a', fontWeight: 500 }).fontWeight).toBe(500);
  });

  it('reads pills as on/off or a color', () => {
    expect(item({ text: 'a', pill: true }).pill).toBe(true);
    expect(item({ text: 'a', pill: '#333' }).pill).toBe('#333333');
  });
});
```

```ts title="src/scene/parse.test.ts"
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
```

- [ ] **Step 2: Run to verify failure**

Run: `node node_modules/vitest/vitest.mjs run src/scene`
Expected: FAIL. `./suggest`, `./read` and `./parse` can't be resolved.

- [ ] **Step 3: Implement**

```ts title="src/scene/format.ts"
import type { AnimType, Easing, FontWeight, ItemType, Route, TextProps } from '../model/types';
import type { Point } from '../model/lineGeometry';

export const KINDS = ['text', 'box', 'circle', 'icon', 'line', 'arrow'] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_TYPE: Record<Kind, ItemType> = {
  text: 'text',
  box: 'rect',
  circle: 'circle',
  icon: 'icon',
  line: 'line',
  arrow: 'arrow',
};

export const TYPE_KIND: Record<ItemType, Kind> = {
  text: 'text',
  rect: 'box',
  circle: 'circle',
  icon: 'icon',
  line: 'line',
  arrow: 'arrow',
};

export const PLACEMENTS = ['below', 'above', 'leftOf', 'rightOf'] as const;
export type Placement = (typeof PLACEMENTS)[number];
export const DEFAULT_GAP = 24;

export const ANIM_TYPES: readonly AnimType[] = [
  'none',
  'fade',
  'slideUp',
  'slideDown',
  'slideLeft',
  'slideRight',
  'pop',
  'typewriter',
  'draw',
];
export const EASING_NAMES: readonly Easing[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'back'];
export const DEFAULT_ANIM_DURATION = 0.5;
export const DEFAULT_EASING: Easing = 'easeOut';

export const CANVAS_PRESETS: Record<string, [number, number]> = {
  '9:16': [1080, 1920],
  '16:9': [1920, 1080],
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
};
export const DEFAULT_LENGTH = 10;

export const FONT_WEIGHTS: Record<string, FontWeight> = { regular: 400, medium: 500, semibold: 600, bold: 700 };
export const WEIGHT_NAMES: Record<FontWeight, string> = { 400: 'regular', 500: 'medium', 600: 'semibold', 700: 'bold' };

export interface SceneAnim {
  type: AnimType;
  duration?: number;
  easing?: Easing;
}

/** One item as written in scene code, checked but not yet resolved into canvas coordinates. */
export interface SceneItem {
  kind: Kind;
  id?: string;
  name?: string;
  /** text: its content; box and circle: the label (null for none). */
  label?: string | null;
  icon?: string;
  connect?: { from: string; to: string };
  points?: [Point, Point];
  route?: Route;
  at?: Point;
  place?: { dir: Placement; ref: string; gap: number };
  size?: [number, number];
  rotate?: number;
  opacity?: number;
  time?: { start: number; end?: number };
  after?: string;
  with?: string;
  delay?: number;
  duration?: number;
  in?: SceneAnim;
  out?: SceneAnim;
  fill?: string;
  border?: string;
  borderWidth?: number;
  radius?: number;
  color?: string;
  thickness?: number;
  fontSize?: number;
  fontWeight?: FontWeight;
  align?: TextProps['align'];
  /** true for the default pill color, or a color. */
  pill?: boolean | string;
  pillPadding?: number;
}

export interface SceneDoc {
  name?: string;
  canvas: { width: number; height: number; background?: string; length?: number };
  defaults: { in?: SceneAnim; out?: SceneAnim };
  items: SceneItem[];
}

/** Where a problem is: keys and list indexes from the top of the scene. */
export type Path = (string | number)[];

export interface Problem {
  path: Path;
  message: string;
}

const COMMON = ['id', 'name', 'time', 'after', 'with', 'delay', 'duration', 'in', 'out', 'opacity'];
const PLACED = ['at', ...PLACEMENTS, 'gap', 'rotate'];
const LABEL = ['color', 'fontSize', 'fontWeight', 'align'];

/** Keys each kind accepts. */
export const KEYS_FOR: Record<Kind, readonly string[]> = {
  text: ['text', ...COMMON, ...PLACED, ...LABEL, 'pill', 'pillPadding'],
  box: ['box', ...COMMON, ...PLACED, 'size', 'fill', 'border', 'borderWidth', 'radius', ...LABEL],
  circle: ['circle', ...COMMON, ...PLACED, 'size', 'fill', 'border', 'borderWidth', ...LABEL],
  icon: ['icon', ...COMMON, ...PLACED, 'size', 'color', 'thickness'],
  line: ['line', ...COMMON, 'route', 'color', 'thickness'],
  arrow: ['arrow', ...COMMON, 'route', 'color', 'thickness'],
};

export const ALL_ITEM_KEYS: readonly string[] = [...new Set(Object.values(KEYS_FOR).flat())];
```

```ts title="src/scene/suggest.ts"
/** Optimal string alignment distance: insert, delete, substitute and swap two neighbours each cost 1. */
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The candidate closest to `word` (ignoring case), if it is close enough to be a likely typo. */
export function closest(word: string, candidates: Iterable<string>): string | undefined {
  const target = word.toLowerCase();
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const distance = editDistance(target, candidate.toLowerCase());
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return bestDistance <= Math.max(1, Math.floor(word.length / 3)) ? best : undefined;
}

export function didYouMean(word: string, candidates: Iterable<string>): string {
  const match = closest(word, candidates);
  return match ? ` (did you mean "${match}"?)` : '';
}
```

```ts title="src/scene/read.ts"
import type { Easing, FontWeight } from '../model/types';
import { CANVAS_MAX, CANVAS_MIN, DURATION_MAX, DURATION_MIN } from '../model/defaults';
import { ID_PATTERN } from '../model/ids';
import type { Point } from '../model/lineGeometry';
import { getIconNode, ICON_NAMES } from '../icons/lucide';
import {
  ALL_ITEM_KEYS,
  ANIM_TYPES,
  CANVAS_PRESETS,
  DEFAULT_GAP,
  EASING_NAMES,
  FONT_WEIGHTS,
  KEYS_FOR,
  KINDS,
  PLACEMENTS,
  type Kind,
  type Path,
  type Problem,
  type SceneAnim,
  type SceneDoc,
  type SceneItem,
} from './format';
import { didYouMean } from './suggest';

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value);
const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const show = (value: unknown) => (value === undefined ? 'nothing' : JSON.stringify(value));

const TOP_KEYS = ['version', 'name', 'canvas', 'defaults', 'items'];
const CANVAS_KEYS = ['size', 'background', 'length'];
const ID = '[A-Za-z_][A-Za-z0-9_-]*';
const CONNECTION = new RegExp(`^\\s*(${ID})\\s*->\\s*(${ID})\\s*$`);
const TIME_RANGE = /^\s*(\d*\.?\d+)\s*(?:-|–|to)\s*(\d*\.?\d+)?\s*$/;
const DURATION = /^(\d*\.?\d+)(s|ms)?$/;
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const CANVAS_SIZE = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/;
const ALIGNS = ['left', 'center', 'right'] as const;
const ROUTES = ['straight', 'elbow'] as const;
const LINE_SHAPE = 'expected "a -> b" or [[x1, y1], [x2, y2]]';

/** Collects problems (with their paths) while checking plain values read from YAML or JSON. */
class Reader {
  readonly problems: Problem[] = [];

  fail(path: Path, message: string): undefined {
    this.problems.push({ path, message });
    return undefined;
  }

  keys(obj: Obj, allowed: readonly string[], path: Path, context: string, known: readonly string[] = allowed): void {
    for (const key of Object.keys(obj)) {
      if (allowed.includes(key)) continue;
      if (known.includes(key)) this.fail([...path, key], `"${key}" doesn't apply to ${context}`);
      else this.fail([...path, key], `unknown key "${key}"${didYouMean(key, allowed)}`);
    }
  }

  number(value: unknown, path: Path, min = -Infinity, max = Infinity): number | undefined {
    if (!isNum(value)) return this.fail(path, `expected a number, got ${show(value)}`);
    if (value < min || value > max) return this.fail(path, `must be between ${min} and ${max}`);
    return value;
  }

  positive(value: unknown, path: Path): number | undefined {
    if (isNum(value) && value <= 0) return this.fail(path, 'must be greater than 0');
    return this.number(value, path);
  }

  text(value: unknown, path: Path): string | undefined {
    if (typeof value === 'string') return value;
    if (isNum(value)) return String(value);
    return this.fail(path, `expected text, got ${show(value)}`);
  }

  ref(value: unknown, path: Path): string | undefined {
    if (typeof value === 'string' && ID_PATTERN.test(value)) return value;
    return this.fail(path, `expected an item id (letters, digits, _ or -), got ${show(value)}`);
  }

  color(value: unknown, path: Path): string | undefined {
    if (typeof value === 'string') {
      const color = value.trim().toLowerCase();
      if (color === 'none' || color === 'transparent') return 'transparent';
      if (HEX.test(color)) {
        return color.length === 4 ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}` : color;
      }
    }
    if (value === null) {
      return this.fail(path, 'missing color: quote hex colors in YAML, like "#f5a524" (an unquoted # starts a comment)');
    }
    return this.fail(path, `${show(value)} is not a color; use a hex color like "#f5a524" or none`);
  }

  point(value: unknown, path: Path): Point | undefined {
    if (Array.isArray(value) && value.length === 2 && value.every(isNum)) return [value[0], value[1]];
    return this.fail(path, `expected [x, y], got ${show(value)}`);
  }

  size(value: unknown, path: Path): [number, number] | undefined {
    if (isNum(value) && value > 0) return [value, value];
    if (Array.isArray(value) && value.length === 2 && value.every((v) => isNum(v) && v > 0)) return [value[0], value[1]];
    return this.fail(path, `expected a size like [360, 200] or 160, got ${show(value)}`);
  }

  oneOf<T extends string>(value: unknown, options: readonly T[], path: Path, what: string): T | undefined {
    if (typeof value === 'string' && (options as readonly string[]).includes(value)) return value as T;
    const hint = typeof value === 'string' ? didYouMean(value, options) : '';
    return this.fail(path, `unknown ${what} ${show(value)}${hint}; use one of: ${options.join(', ')}`);
  }

  anim(value: unknown, path: Path, phase: 'in' | 'out', kind?: Kind): SceneAnim | undefined {
    const anim =
      typeof value === 'string'
        ? this.animText(value, path)
        : isObj(value)
          ? this.animObject(value, path)
          : this.fail(path, `expected an animation like "fade 0.5s", got ${show(value)}`);
    if (!anim) return undefined;
    if ((anim.type === 'typewriter' || anim.type === 'draw') && phase === 'out') {
      return this.fail(path, `${anim.type} only works as an "in" animation`);
    }
    if (kind && anim.type === 'typewriter' && kind !== 'text') return this.fail(path, 'typewriter only works on text');
    if (kind && anim.type === 'draw' && kind !== 'line' && kind !== 'arrow') {
      return this.fail(path, 'draw only works on lines and arrows');
    }
    return anim;
  }

  private animText(text: string, path: Path): SceneAnim | undefined {
    const [typeWord = '', ...rest] = text.trim().split(/\s+/);
    const type = this.oneOf(typeWord, ANIM_TYPES, path, 'animation');
    if (!type) return undefined;
    const anim: SceneAnim = { type };
    for (const token of rest) {
      const duration = DURATION.exec(token);
      if (duration) anim.duration = Number(duration[1]) / (duration[2] === 'ms' ? 1000 : 1);
      else if ((EASING_NAMES as readonly string[]).includes(token)) anim.easing = token as Easing;
      else return this.fail(path, `"${token}" is not a duration (like 0.5s) or an easing${didYouMean(token, EASING_NAMES)}`);
    }
    return anim;
  }

  private animObject(value: Obj, path: Path): SceneAnim | undefined {
    this.keys(value, ['type', 'duration', 'easing'], path, 'an animation');
    const type = this.oneOf(value.type, ANIM_TYPES, [...path, 'type'], 'animation');
    if (!type) return undefined;
    const anim: SceneAnim = { type };
    if (value.duration !== undefined) anim.duration = this.number(value.duration, [...path, 'duration'], 0, 60);
    if (value.easing !== undefined) anim.easing = this.oneOf(value.easing, EASING_NAMES, [...path, 'easing'], 'easing');
    return anim;
  }

  time(value: unknown, path: Path): { start: number; end?: number } | undefined {
    let start: number;
    let end: number | undefined;
    if (isNum(value)) start = value;
    else if (Array.isArray(value) && (value.length === 1 || value.length === 2) && value.every(isNum)) {
      [start, end] = value;
    } else {
      const match = typeof value === 'string' ? TIME_RANGE.exec(value) : null;
      if (!match) return this.fail(path, `expected a time like "0.5 - 3", got ${show(value)}`);
      start = Number(match[1]);
      end = match[2] === undefined ? undefined : Number(match[2]);
    }
    if (start < 0) return this.fail(path, "the start time can't be negative");
    if (end !== undefined && end <= start) return this.fail(path, 'the end time must be after the start time');
    return end === undefined ? { start } : { start, end };
  }

  fontWeight(value: unknown, path: Path): FontWeight | undefined {
    if (value === 400 || value === 500 || value === 600 || value === 700) return value;
    if (typeof value === 'string' && value.toLowerCase() in FONT_WEIGHTS) return FONT_WEIGHTS[value.toLowerCase()];
    return this.fail(path, `expected regular, medium, semibold, bold or 400–700, got ${show(value)}`);
  }
}

/** Checks a scene read from YAML/JSON. Every problem carries the path of the value it is about. */
export function readScene(value: unknown): { scene: SceneDoc; problems: Problem[] } {
  const r = new Reader();
  const scene: SceneDoc = { canvas: { width: 1080, height: 1920 }, defaults: {}, items: [] };
  if (!isObj(value)) {
    r.fail(
      [],
      value === null || value === undefined
        ? 'the scene is empty: start with "canvas:" and "items:"'
        : 'the scene must be a mapping with "canvas" and "items"',
    );
    return { scene, problems: r.problems };
  }
  r.keys(value, TOP_KEYS, [], 'a scene');
  if (value.version !== undefined && value.version !== 1) r.fail(['version'], 'only version 1 is supported');
  if (value.name !== undefined) scene.name = r.text(value.name, ['name']);
  if (value.canvas !== undefined) readCanvas(r, value.canvas, scene);
  if (value.defaults !== undefined) readDefaults(r, value.defaults, scene);
  if (value.items !== undefined && value.items !== null) {
    if (!Array.isArray(value.items)) r.fail(['items'], 'items must be a list (each item starts with "- ")');
    else {
      const firstUse = new Map<string, number>();
      value.items.forEach((raw, i) => {
        const item = readItem(r, raw, ['items', i]);
        if (!item) return;
        if (item.id !== undefined) {
          const first = firstUse.get(item.id);
          if (first !== undefined) r.fail(['items', i, 'id'], `id "${item.id}" is already used by item ${first + 1}`);
          else firstUse.set(item.id, i);
        }
        scene.items.push(item);
      });
    }
  }
  return { scene, problems: r.problems };
}

function readCanvas(r: Reader, value: unknown, scene: SceneDoc): void {
  if (!isObj(value)) {
    r.fail(['canvas'], 'canvas must be a mapping, like "size: 9:16"');
    return;
  }
  r.keys(value, CANVAS_KEYS, ['canvas'], 'the canvas');
  if (value.size !== undefined) {
    const size = canvasSize(r, value.size, ['canvas', 'size']);
    if (size) [scene.canvas.width, scene.canvas.height] = size;
  }
  if (value.background !== undefined) scene.canvas.background = r.color(value.background, ['canvas', 'background']);
  if (value.length !== undefined) scene.canvas.length = r.number(value.length, ['canvas', 'length'], DURATION_MIN, DURATION_MAX);
}

function canvasSize(r: Reader, value: unknown, path: Path): [number, number] | undefined {
  let size: [number, number] | undefined;
  if (typeof value === 'string') {
    const match = CANVAS_SIZE.exec(value);
    size = CANVAS_PRESETS[value.trim()] ?? (match ? [Number(match[1]), Number(match[2])] : undefined);
  } else if (Array.isArray(value) && value.length === 2 && value.every(isNum)) size = [value[0], value[1]];
  if (!size) return r.fail(path, `expected 9:16, 16:9, 1:1, 4:5, a size like 1080x1920, or [1080, 1920]; got ${show(value)}`);
  if (size.some((side) => side < CANVAS_MIN || side > CANVAS_MAX)) {
    return r.fail(path, `width and height must be between ${CANVAS_MIN} and ${CANVAS_MAX}`);
  }
  return size;
}

function readDefaults(r: Reader, value: unknown, scene: SceneDoc): void {
  if (!isObj(value)) {
    r.fail(['defaults'], 'defaults must be a mapping with "in" and/or "out"');
    return;
  }
  r.keys(value, ['in', 'out'], ['defaults'], 'defaults');
  if (value.in !== undefined) scene.defaults.in = r.anim(value.in, ['defaults', 'in'], 'in');
  if (value.out !== undefined) scene.defaults.out = r.anim(value.out, ['defaults', 'out'], 'out');
}

function readItem(r: Reader, raw: unknown, path: Path): SceneItem | undefined {
  if (!isObj(raw)) return r.fail(path, 'each item must be a mapping, like "- text: Hello"');
  const kinds = KINDS.filter((kind) => kind in raw);
  if (kinds.length === 0) return r.fail(path, `an item needs one of: ${KINDS.join(', ')}`);
  if (kinds.length > 1) return r.fail([...path, kinds[1]], `an item can't be both "${kinds[0]}" and "${kinds[1]}"`);
  const kind = kinds[0];
  const at = (key: string): Path => [...path, key];
  r.keys(raw, KEYS_FOR[kind], path, `${kind} items`, ALL_ITEM_KEYS);

  const item: SceneItem = { kind };
  readKindValue(r, raw[kind], at(kind), item);
  if (raw.id !== undefined) item.id = r.ref(raw.id, at('id'));
  if (raw.name !== undefined) item.name = r.text(raw.name, at('name'));

  // Placement: `at`, or one helper next to another item.
  if (raw.at !== undefined) item.at = r.point(raw.at, at('at'));
  const helpers = PLACEMENTS.filter((key) => raw[key] !== undefined);
  if (helpers.length > 1) r.fail(at(helpers[1]), `use only one of ${PLACEMENTS.join(', ')}`);
  else if (helpers.length === 1) {
    const dir = helpers[0];
    if (raw.at !== undefined) r.fail(at(dir), `use either "at" or "${dir}", not both`);
    const ref = r.ref(raw[dir], at(dir));
    const gap = raw.gap === undefined ? DEFAULT_GAP : r.number(raw.gap, at('gap'));
    if (ref !== undefined && gap !== undefined) item.place = { dir, ref, gap };
  } else if (raw.gap !== undefined) r.fail(at('gap'), 'gap only works with below, above, leftOf or rightOf');
  if (raw.size !== undefined) item.size = r.size(raw.size, at('size'));
  if (raw.rotate !== undefined) item.rotate = r.number(raw.rotate, at('rotate'));
  if (raw.opacity !== undefined) item.opacity = r.number(raw.opacity, at('opacity'), 0, 1);

  // Timing.
  if (raw.time !== undefined) {
    item.time = r.time(raw.time, at('time'));
    for (const key of ['after', 'with', 'delay'] as const) {
      if (raw[key] !== undefined) r.fail(at(key), `use either "time" or "${key}", not both`);
    }
    if (raw.duration !== undefined && item.time?.end !== undefined) {
      r.fail(at('duration'), 'use either an end time or "duration", not both');
    }
  }
  if (raw.after !== undefined && raw.with !== undefined) r.fail(at('with'), 'use either "after" or "with", not both');
  if (raw.after !== undefined) item.after = r.ref(raw.after, at('after'));
  if (raw.with !== undefined) item.with = r.ref(raw.with, at('with'));
  if (raw.delay !== undefined) item.delay = r.number(raw.delay, at('delay'), 0);
  if (raw.duration !== undefined) item.duration = r.positive(raw.duration, at('duration'));
  if (raw.in !== undefined) item.in = r.anim(raw.in, at('in'), 'in', kind);
  if (raw.out !== undefined) item.out = r.anim(raw.out, at('out'), 'out', kind);

  // Style.
  if (raw.fill !== undefined) item.fill = r.color(raw.fill, at('fill'));
  if (raw.border !== undefined) item.border = r.color(raw.border, at('border'));
  if (raw.borderWidth !== undefined) item.borderWidth = r.number(raw.borderWidth, at('borderWidth'), 0);
  if (raw.radius !== undefined) item.radius = r.number(raw.radius, at('radius'), 0);
  if (raw.color !== undefined) item.color = r.color(raw.color, at('color'));
  if (raw.thickness !== undefined) item.thickness = r.positive(raw.thickness, at('thickness'));
  if (raw.fontSize !== undefined) item.fontSize = r.number(raw.fontSize, at('fontSize'), 8, 400);
  if (raw.fontWeight !== undefined) item.fontWeight = r.fontWeight(raw.fontWeight, at('fontWeight'));
  if (raw.align !== undefined) item.align = r.oneOf(raw.align, ALIGNS, at('align'), 'alignment');
  if (raw.pill !== undefined) item.pill = typeof raw.pill === 'boolean' ? raw.pill : r.color(raw.pill, at('pill'));
  if (raw.pillPadding !== undefined) item.pillPadding = r.number(raw.pillPadding, at('pillPadding'), 0, 200);
  if (raw.route !== undefined) {
    item.route = r.oneOf(raw.route, ROUTES, at('route'), 'route');
    if (typeof raw[kind] !== 'string') r.fail(at('route'), 'route only applies to connected lines like "a -> b"');
  }
  return item;
}

function readKindValue(r: Reader, value: unknown, path: Path, item: SceneItem): void {
  switch (item.kind) {
    case 'text': {
      const content = r.text(value, path);
      if (content !== undefined && !content.trim()) r.fail(path, "text can't be empty");
      item.label = content;
      break;
    }
    case 'box':
    case 'circle':
      item.label = value === null || value === undefined || typeof value === 'boolean' || value === '' ? null : r.text(value, path);
      break;
    case 'icon': {
      const name = r.text(value, path);
      if (name !== undefined && !getIconNode(name)) {
        r.fail(path, `unknown icon "${name}"${didYouMean(name, ICON_NAMES)}; see lucide.dev/icons`);
      }
      item.icon = name;
      break;
    }
    case 'line':
    case 'arrow': {
      if (typeof value === 'string') {
        const match = CONNECTION.exec(value);
        if (!match) r.fail(path, `${LINE_SHAPE}, got ${show(value)}`);
        else if (match[1] === match[2]) r.fail(path, "a line can't connect an item to itself");
        else item.connect = { from: match[1], to: match[2] };
      } else if (Array.isArray(value) && value.length === 2) {
        const a = r.point(value[0], [...path, 0]);
        const b = r.point(value[1], [...path, 1]);
        if (a && b) item.points = [a, b];
      } else r.fail(path, `${LINE_SHAPE}, got ${show(value)}`);
      break;
    }
  }
}
```

```ts title="src/scene/parse.ts"
import { isNode, LineCounter, parseDocument, type Document } from 'yaml';
import type { Path } from './format';

/** A problem placed in the text: offsets for the editor, line/column for people. */
export interface Located {
  message: string;
  from: number;
  to: number;
  line: number;
  col: number;
}

export interface ParsedYaml {
  doc: Document;
  lineCounter: LineCounter;
}

export function parseYaml(text: string): ParsedYaml {
  const lineCounter = new LineCounter();
  return { doc: parseDocument(text, { lineCounter, prettyErrors: false }), lineCounter };
}

function located(lineCounter: LineCounter, from: number, to: number, message: string): Located {
  const { line, col } = lineCounter.linePos(from);
  return { message, from, to: Math.max(to, from), line: Math.max(1, line), col: Math.max(1, col) };
}

export function syntaxProblems({ doc, lineCounter }: ParsedYaml): Located[] {
  return doc.errors.map((error) => located(lineCounter, error.pos[0], error.pos[1], error.message.split('\n')[0]));
}

/** Places a problem at the node its path points to, or the nearest parent node that exists. */
export function locate({ doc, lineCounter }: ParsedYaml, path: Path, message: string): Located {
  for (let length = path.length; length >= 0; length--) {
    const node = length === 0 ? doc.contents : doc.getIn(path.slice(0, length), true);
    if (isNode(node) && node.range) return located(lineCounter, node.range[0], node.range[1], message);
  }
  return located(lineCounter, 0, 0, message);
}
```

- [ ] **Step 4: Run tests and type-check**

Run: `node node_modules/vitest/vitest.mjs run src/scene && ./node_modules/.bin/tsc --noEmit -p .`
Expected: PASS, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src/scene
git commit -m "feat: read and check scene code with located, friendly problems"
```

---

### Task 4: Resolving scene code into a project

**Files:**
- Create: `src/scene/resolve.ts`, `src/scene/index.ts`
- Test: `src/scene/resolve.test.ts`

**Interfaces:**
- Consumes: `readScene`, `parseYaml`, `syntaxProblems`, `locate`, `createItem`, `defaultLabel`, `fitTextBox`, `idBase`, `uniqueId`, `boxFromPoints`, `clampTiming`, `normalizeCanvasSide`, `phaseDurations`, `inAnimsFor`, `COMMON_ANIMS`, `PALETTE`.
- Produces:
  - `assignIds(items: readonly SceneItem[]) → string[]`
  - `resolveScene(scene, measure?) → { project: Project; problems: Problem[] }` (best-effort project even when there are problems)
  - `sceneToProject(text, measure?) → { project: Project | null; problems: Located[] }`, plus the re-exported `Located` type

- [ ] **Step 1: Write the failing tests**

```ts title="src/scene/resolve.test.ts"
import { describe, expect, it } from 'vitest';
import { sceneToProject } from './index';
import { assignIds } from './resolve';
import type { Project } from '../model/types';
import { PALETTE } from '../model/defaults';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const load = (yaml: string) => sceneToProject(yaml, measure);
const ok = (yaml: string): Project => {
  const { project, problems } = load(yaml);
  expect(problems).toEqual([]);
  return project!;
};
const byId = (project: Project, id: string) => project.items.find((item) => item.id === id)!;

describe('canvas', () => {
  it('fills in defaults', () => {
    expect(ok('items: []\n')).toMatchObject({ name: 'Untitled', width: 1080, height: 1920, background: '#0b0b0c', duration: 10, items: [] });
  });

  it('reads presets and rounds odd sizes to even', () => {
    expect(ok('canvas:\n  size: 16:9\n')).toMatchObject({ width: 1920, height: 1080 });
    expect(ok('canvas:\n  size: 1081x801\n')).toMatchObject({ width: 1082, height: 802 });
  });
});

describe('placement', () => {
  it('places an item by its centre', () => {
    const p = ok('items:\n  - id: a\n    box: A\n    size: [200, 100]\n    at: [540, 960]\n');
    expect(byId(p, 'a')).toMatchObject({ x: 440, y: 910, width: 200, height: 100 });
  });

  it('puts unplaced items in the canvas centre', () => {
    const p = ok('items:\n  - id: a\n    box: A\n    size: [200, 100]\n');
    expect(byId(p, 'a')).toMatchObject({ x: 440, y: 910 });
  });

  it('places items next to each other with gaps', () => {
    const p = ok(`items:
  - id: a
    box: A
    size: [200, 100]
    at: [500, 300]
  - id: b
    box: B
    size: [100, 50]
    below: a
  - id: c
    box: C
    size: [100, 50]
    rightOf: a
    gap: 10
  - id: d
    box: D
    size: [100, 50]
    above: a
    gap: 0
  - id: e
    box: E
    size: [100, 50]
    leftOf: a
    gap: 0
`);
    expect(byId(p, 'b')).toMatchObject({ x: 450, y: 374 });
    expect(byId(p, 'c')).toMatchObject({ x: 610, y: 275 });
    expect(byId(p, 'd')).toMatchObject({ x: 450, y: 200 });
    expect(byId(p, 'e')).toMatchObject({ x: 300, y: 275 });
  });

  it('reports placement loops at their line', () => {
    const { project, problems } = load('items:\n  - id: a\n    box: A\n    below: b\n  - id: b\n    box: B\n    below: a\n');
    expect(project).toBeNull();
    expect(problems[0].message).toContain('placement loop');
    expect(problems[0].line).toBeGreaterThan(1);
  });

  it('reports unknown ids with a suggestion', () => {
    const { problems } = load('items:\n  - id: title\n    text: Hi\n  - text: Sub\n    below: tilte\n');
    expect(problems[0]).toMatchObject({ line: 5, message: 'no item with id "tilte" (did you mean "title"?)' });
  });
});

describe('ids', () => {
  it('gives items without ids readable ones that avoid explicit ids', () => {
    expect(assignIds([{ kind: 'box' }, { kind: 'box', id: 'box1' }, { kind: 'icon', icon: 'database' }])).toEqual([
      'box2',
      'box1',
      'database1',
    ]);
  });

  it('uses ids as names unless a name is given', () => {
    const p = ok('items:\n  - box: A\n  - box: B\n    name: Second box\n');
    expect(p.items.map((item) => [item.id, item.name])).toEqual([
      ['box1', 'box1'],
      ['box2', 'Second box'],
    ]);
  });
});

describe('timing', () => {
  it('resolves time ranges, after, with, delay and duration', () => {
    const p = ok(`canvas:
  length: 8
items:
  - id: a
    box: A
    time: 1 - 4
  - id: b
    box: B
    after: a
  - id: c
    box: C
    with: a
    delay: 0.2
    duration: 2
  - id: d
    box: D
`);
    expect(byId(p, 'a')).toMatchObject({ start: 1, end: 4 });
    expect(byId(p, 'b')).toMatchObject({ start: 1.5, end: 8 });
    expect(byId(p, 'c')).toMatchObject({ start: 1.2, end: 3.2 });
    expect(byId(p, 'd')).toMatchObject({ start: 0, end: 8 });
  });

  it('reports timing loops', () => {
    expect(load('items:\n  - id: a\n    box: A\n    after: b\n  - id: b\n    box: B\n    after: a\n').problems[0].message).toContain(
      'timing loop',
    );
  });
});

describe('animation', () => {
  it('applies defaults where they fit the kind', () => {
    const p = ok(`defaults:
  in: typewriter
  out: pop 0.4s back
items:
  - id: a
    box: A
  - id: t
    text: Hi
  - id: l
    line: [[0, 0], [100, 0]]
`);
    expect(byId(p, 'a').animIn).toEqual({ type: 'fade', duration: 0.5, easing: 'easeOut' });
    expect(byId(p, 'a').animOut).toEqual({ type: 'pop', duration: 0.4, easing: 'back' });
    expect(byId(p, 't').animIn).toEqual({ type: 'typewriter', duration: 0.5, easing: 'easeOut' });
    expect(byId(p, 'l').animIn.type).toBe('draw');
  });

  it("uses the item's own animation over the defaults", () => {
    const p = ok('defaults:\n  in: pop\nitems:\n  - id: a\n    box: A\n    in: slideUp 0.6s linear\n');
    expect(byId(p, 'a').animIn).toEqual({ type: 'slideUp', duration: 0.6, easing: 'linear' });
  });
});

describe('kinds and style', () => {
  it('builds text with its font and pill', () => {
    const p = ok(`items:
  - id: t
    text: SQL
    fontSize: 72
    fontWeight: bold
    color: "#ffffff"
    pill: "#333333"
    pillPadding: 20
    at: [540, 400]
`);
    const t = byId(p, 't');
    expect(t.text).toEqual({
      content: 'SQL',
      fontSize: 72,
      fontWeight: 700,
      color: '#ffffff',
      align: 'center',
      pill: { enabled: true, color: '#333333', padding: 20 },
    });
    expect(t.width).toBe(150);
    expect(t.x + t.width / 2).toBe(540);
  });

  it('uses the default pill color for pill: true', () => {
    expect(byId(ok('items:\n  - id: t\n    text: a\n    pill: true\n'), 't').text!.pill).toMatchObject({ enabled: true, color: PALETTE.pill });
  });

  it('builds boxes with labels and style', () => {
    const p = ok(`items:
  - id: b
    box: users
    fill: "#111111"
    border: none
    borderWidth: 3
    radius: 8
    color: "#eeeeee"
    fontSize: 40
  - id: e
    box: ""
`);
    expect(byId(p, 'b').style).toEqual({ fill: '#111111', stroke: 'transparent', strokeWidth: 3, cornerRadius: 8 });
    expect(byId(p, 'b').text).toMatchObject({ content: 'users', color: '#eeeeee', fontSize: 40 });
    expect(byId(p, 'e').text).toBeUndefined();
  });

  it('builds icons with color and thickness', () => {
    const p = ok('items:\n  - icon: database\n    color: "#f5a524"\n    thickness: 2\n    size: 120\n');
    expect(byId(p, 'database1')).toMatchObject({
      icon: { name: 'database' },
      width: 120,
      height: 120,
      style: { stroke: '#f5a524', strokeWidth: 2 },
    });
  });

  it('turns free line points into a line box', () => {
    const p = ok('items:\n  - line: [[100, 200], [400, 200]]\n');
    expect(byId(p, 'line1')).toMatchObject({ x: 100, y: 188, width: 300, height: 24, rotation: 0 });
  });
});

describe('connectors', () => {
  it('connects two items', () => {
    const p = ok('items:\n  - id: a\n    box: A\n  - id: b\n    circle: B\n  - arrow: a -> b\n    route: elbow\n');
    expect(byId(p, 'arrow1').connect).toEqual({ from: 'a', to: 'b', route: 'elbow' });
  });

  it('rejects unknown ends and lines as ends', () => {
    expect(load('items:\n  - id: a\n    box: A\n  - arrow: a -> nope\n').problems[0].message).toContain('no item with id "nope"');
    expect(load('items:\n  - id: a\n    box: A\n  - id: l\n    line: [[0, 0], [1, 1]]\n  - arrow: a -> l\n').problems[0].message).toContain(
      "can't connect to the line",
    );
  });
});

describe('sceneToProject', () => {
  it('reports YAML syntax errors with a line number', () => {
    const { project, problems } = load('items:\n  - text: [oops\n');
    expect(project).toBeNull();
    expect(problems[0].line).toBeGreaterThanOrEqual(2);
  });

  it('locates check problems at their line', () => {
    expect(load('items:\n  - text: Hi\n    colour: "#fff"\n').problems[0]).toMatchObject({ line: 3 });
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node node_modules/vitest/vitest.mjs run src/scene/resolve.test.ts`
Expected: FAIL. `./index` and `./resolve` can't be resolved.

- [ ] **Step 3: Implement**

```ts title="src/scene/resolve.ts"
import type { Anim, AnimType, Item, Project, TextProps } from '../model/types';
import { COMMON_ANIMS, defaultProject, inAnimsFor } from '../model/defaults';
import { createItem, defaultLabel } from '../model/createItem';
import { fitTextBox, type MeasureText } from '../model/textFit';
import { idBase, uniqueId } from '../model/ids';
import { boxFromPoints } from '../model/lineGeometry';
import { clampTiming, normalizeCanvasSide } from '../model/limits';
import { phaseDurations } from '../engine/resolveItem';
import {
  DEFAULT_ANIM_DURATION,
  DEFAULT_EASING,
  DEFAULT_LENGTH,
  KIND_TYPE,
  type Path,
  type Problem,
  type SceneAnim,
  type SceneDoc,
  type SceneItem,
} from './format';
import { didYouMean } from './suggest';

/** Ids for every scene item: its own, or `${base}${n}` in order for items without one. */
export function assignIds(items: readonly SceneItem[]): string[] {
  const taken = new Set(items.flatMap((item) => (item.id ? [item.id] : [])));
  return items.map((item) => {
    if (item.id) return item.id;
    const id = uniqueId(idBase(KIND_TYPE[item.kind], item.icon), taken);
    taken.add(id);
    return id;
  });
}

const isLineKind = (item: SceneItem) => item.kind === 'line' || item.kind === 'arrow';

function sceneAnim(own: SceneAnim | undefined, fallback: SceneAnim | undefined, kindDefault: Anim, allowed: readonly AnimType[]): Anim {
  const pick = own ?? (fallback && allowed.includes(fallback.type) ? fallback : undefined);
  if (!pick) return kindDefault;
  return { type: pick.type, duration: pick.duration ?? DEFAULT_ANIM_DURATION, easing: pick.easing ?? DEFAULT_EASING };
}

function labelStyle(s: SceneItem): Partial<TextProps> {
  const style: Partial<TextProps> = {};
  if (s.fontSize !== undefined) style.fontSize = s.fontSize;
  if (s.fontWeight !== undefined) style.fontWeight = s.fontWeight;
  if (s.color !== undefined) style.color = s.color;
  if (s.align !== undefined) style.align = s.align;
  return style;
}

/** The item's kind, size, style, text and animations: everything except position and timing. */
function buildItem(s: SceneItem, id: string, scene: SceneDoc, length: number, measure?: MeasureText): Item {
  const type = KIND_TYPE[s.kind];
  const item = createItem(type, { center: { x: 0, y: 0 }, time: 0, projectDuration: length, existing: [], iconName: s.icon, measure });
  item.id = id;
  item.name = s.name ?? id;
  if (s.size) [item.width, item.height] = s.size;
  if (s.rotate !== undefined) item.rotation = s.rotate;
  if (s.opacity !== undefined) item.opacity = s.opacity;

  const stroked = type === 'icon' || type === 'line' || type === 'arrow';
  if (s.fill !== undefined) item.style.fill = s.fill;
  if (s.border !== undefined) item.style.stroke = s.border;
  if (s.borderWidth !== undefined) item.style.strokeWidth = s.borderWidth;
  if (s.radius !== undefined) item.style.cornerRadius = s.radius;
  if (stroked && s.color !== undefined) item.style.stroke = s.color;
  if (s.thickness !== undefined) item.style.strokeWidth = s.thickness;

  if (type === 'text') {
    const text: TextProps = { ...item.text!, ...labelStyle(s), content: s.label ?? '' };
    if (s.pill !== undefined) {
      text.pill = { ...text.pill, enabled: s.pill !== false, ...(typeof s.pill === 'string' ? { color: s.pill } : {}) };
    }
    if (s.pillPadding !== undefined) text.pill = { ...text.pill, padding: s.pillPadding };
    item.text = text;
  } else if (type === 'rect' || type === 'circle') {
    item.text = s.label ? { ...defaultLabel(), ...labelStyle(s), content: s.label } : undefined;
  }
  if (s.icon) item.icon = { name: s.icon };
  if (s.connect) item.connect = { from: s.connect.from, to: s.connect.to, route: s.route ?? 'straight' };
  if (s.points) Object.assign(item, boxFromPoints(s.points[0], s.points[1]));
  item.animIn = sceneAnim(s.in, scene.defaults.in, item.animIn, inAnimsFor(type));
  item.animOut = sceneAnim(s.out, scene.defaults.out, item.animOut, COMMON_ANIMS);
  return type === 'text' ? fitTextBox(item, measure) : item;
}

/**
 * Turns checked scene code into a project: ids, defaults, placement helpers (in dependency order),
 * relative timing and connections. Problems carry paths; the project is best effort when there are any.
 */
export function resolveScene(scene: SceneDoc, measure?: MeasureText): { project: Project; problems: Problem[] } {
  const problems: Problem[] = [];
  const fail = (path: Path, message: string) => problems.push({ path, message });
  const fallback = defaultProject();
  const length = scene.canvas.length ?? DEFAULT_LENGTH;
  const project: Project = {
    name: scene.name ?? fallback.name,
    width: normalizeCanvasSide(scene.canvas.width, fallback.width),
    height: normalizeCanvasSide(scene.canvas.height, fallback.height),
    background: scene.canvas.background ?? fallback.background,
    duration: length,
    items: [],
  };
  const ids = assignIds(scene.items);
  const index = new Map(ids.map((id, i) => [id, i]));
  const findRef = (ref: string, path: Path): number | undefined => {
    const i = index.get(ref);
    if (i === undefined) fail(path, `no item with id "${ref}"${didYouMean(ref, ids)}`);
    return i;
  };
  const items = scene.items.map((s, i) => buildItem(s, ids[i], scene, length, measure));

  // Placement, following helpers to the items they refer to.
  const centers: ([number, number] | undefined)[] = [];
  const placing = new Set<number>();
  const centerOf = (i: number): [number, number] => {
    const known = centers[i];
    if (known) return known;
    const s = scene.items[i];
    const me = items[i];
    let center: [number, number] = [project.width / 2, project.height / 2];
    if (s.points) center = [me.x + me.width / 2, me.y + me.height / 2];
    else if (s.at) center = s.at;
    else if (s.place) {
      const path = ['items', i, s.place.dir];
      const j = findRef(s.place.ref, path);
      if (j !== undefined && isLineKind(scene.items[j])) {
        fail(path, `can't place next to the ${scene.items[j].kind} "${ids[j]}"`);
      } else if (j !== undefined && (j === i || placing.has(j))) {
        fail(path, `placement loop: "${ids[i]}" and "${ids[j]}" depend on each other`);
      } else if (j !== undefined) {
        placing.add(i);
        const [rx, ry] = centerOf(j);
        placing.delete(i);
        const ref = items[j];
        const gap = s.place.gap;
        if (s.place.dir === 'below') center = [rx, ry + ref.height / 2 + gap + me.height / 2];
        if (s.place.dir === 'above') center = [rx, ry - ref.height / 2 - gap - me.height / 2];
        if (s.place.dir === 'rightOf') center = [rx + ref.width / 2 + gap + me.width / 2, ry];
        if (s.place.dir === 'leftOf') center = [rx - ref.width / 2 - gap - me.width / 2, ry];
      }
    }
    centers[i] = center;
    return center;
  };
  items.forEach((item, i) => {
    if (item.connect) return;
    const [cx, cy] = centerOf(i);
    item.x = cx - item.width / 2;
    item.y = cy - item.height / 2;
  });

  // Connections must join two placed items.
  scene.items.forEach((s, i) => {
    if (!s.connect) return;
    for (const ref of [s.connect.from, s.connect.to]) {
      const j = findRef(ref, ['items', i, s.kind]);
      if (j !== undefined && isLineKind(scene.items[j])) {
        fail(['items', i, s.kind], `can't connect to the ${scene.items[j].kind} "${ref}"; connect boxes, circles, text or icons`);
      }
    }
  });

  // Timing, following after/with to the items they refer to.
  const timings: ({ start: number; end: number } | undefined)[] = [];
  const timing = new Set<number>();
  const timingOf = (i: number): { start: number; end: number } => {
    const known = timings[i];
    if (known) return known;
    const s = scene.items[i];
    let start = s.time?.start ?? 0;
    const ref = s.after ?? s.with;
    if (!s.time && ref !== undefined) {
      const key = s.after !== undefined ? 'after' : 'with';
      const path = ['items', i, key];
      const j = findRef(ref, path);
      if (j !== undefined && (j === i || timing.has(j))) {
        fail(path, `timing loop: "${ids[i]}" and "${ids[j]}" depend on each other`);
      } else if (j !== undefined) {
        timing.add(i);
        const other = timingOf(j);
        timing.delete(i);
        start = other.start + (key === 'after' ? phaseDurations({ ...items[j], ...other }).inDur : 0);
      }
    }
    if (!s.time) start += s.delay ?? 0;
    const end = s.time?.end ?? (s.duration !== undefined ? start + s.duration : length);
    const result = clampTiming(start, end, length);
    timings[i] = result;
    return result;
  };
  items.forEach((item, i) => Object.assign(item, timingOf(i)));

  project.items = items;
  return { project, problems };
}
```

```ts title="src/scene/index.ts"
import type { Project } from '../model/types';
import type { MeasureText } from '../model/textFit';
import { locate, parseYaml, syntaxProblems, type Located } from './parse';
import { readScene } from './read';
import { resolveScene } from './resolve';

export type { Located } from './parse';

/** Scene code → project, or the problems (placed in the text) that stop it from being one. */
export function sceneToProject(text: string, measure?: MeasureText): { project: Project | null; problems: Located[] } {
  const parsed = parseYaml(text);
  const syntax = syntaxProblems(parsed);
  if (syntax.length) return { project: null, problems: syntax };
  let value: unknown;
  try {
    value = parsed.doc.toJS();
  } catch (error) {
    return { project: null, problems: [locate(parsed, [], error instanceof Error ? error.message : String(error))] };
  }
  const read = readScene(value);
  if (read.problems.length) return { project: null, problems: read.problems.map((p) => locate(parsed, p.path, p.message)) };
  const { project, problems } = resolveScene(read.scene, measure);
  if (problems.length) return { project: null, problems: problems.map((p) => locate(parsed, p.path, p.message)) };
  return { project, problems: [] };
}
```

- [ ] **Step 4: Run tests and type-check**

Run: `node node_modules/vitest/vitest.mjs run src/scene && ./node_modules/.bin/tsc --noEmit -p .`
Expected: PASS, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add src/scene
git commit -m "feat: resolve scene code into canvas projects"
```

---
### Task 5: Writing projects as scene code

**Files:**
- Create: `src/scene/compare.ts`, `src/scene/serialize.ts`
- Test: `src/scene/compare.test.ts`, `src/scene/serialize.test.ts`

**Interfaces:**
- Consumes: `createItem`, `defaultLabel`, `pointsFromBox`, `round2`, `PALETTE`, `CANVAS_PRESETS`, `DEFAULT_EASING`, `TYPE_KIND`, `WEIGHT_NAMES`.
- Produces:
  - `near(a, b, tolerance = 0.05)`, `sameAnim`, `sameConnect`, `sameGeometry`, `sameText`, `sameItem`, `sameCanvas`, `sameProject`
  - `STRINGIFY_OPTIONS`, `animText(anim)`, `timeText(item)`, `centerOf(item) → [x, y]` (rounded)
  - `sizeValue(item)`, `colorValue(color)`, `pillValue(color)`, `canvasSizeValue(project)`, `connectionText(item)`
  - `defaultsFor(type)`, `sceneItemValue(item)`, `serializeProject(project)`, `flowLeafArrays(node)`

- [ ] **Step 1: Write the failing tests**

```ts title="src/scene/compare.test.ts"
import { describe, expect, it } from 'vitest';
import { sameItem } from './compare';
import { createItem, defaultLabel } from '../model/createItem';
import type { Item, ItemType } from '../model/types';

const make = (type: ItemType): Item =>
  createItem(type, { center: { x: 100, y: 100 }, time: 0, projectDuration: 10, existing: [] });

describe('sameItem', () => {
  it('treats tiny float differences as equal', () => {
    const box = make('rect');
    expect(sameItem(box, { ...box, x: box.x + 0.01 })).toBe(true);
  });

  it('notices a moved item', () => {
    const box = make('rect');
    expect(sameItem(box, { ...box, x: box.x + 5 })).toBe(false);
  });

  it('ignores the duration of "none" animations', () => {
    const box = make('rect');
    expect(
      sameItem(
        { ...box, animOut: { type: 'none', duration: 0.5, easing: 'easeOut' } },
        { ...box, animOut: { type: 'none', duration: 2, easing: 'linear' } },
      ),
    ).toBe(true);
  });

  it('ignores the box of connected lines', () => {
    const arrow: Item = { ...make('arrow'), connect: { from: 'a', to: 'b', route: 'straight' } };
    expect(sameItem(arrow, { ...arrow, x: 999 })).toBe(true);
    expect(sameItem(arrow, { ...arrow, connect: { from: 'a', to: 'c', route: 'straight' } })).toBe(false);
  });

  it('ignores pill color while the pill is off', () => {
    const text = make('text');
    expect(sameItem(text, { ...text, text: { ...text.text!, pill: { enabled: false, color: '#123456', padding: 3 } } })).toBe(true);
  });

  it('treats an empty label as no label', () => {
    const box = make('rect');
    expect(sameItem(box, { ...box, text: { ...defaultLabel(), content: '' } })).toBe(true);
  });
});
```

```ts title="src/scene/serialize.test.ts"
import { describe, expect, it } from 'vitest';
import { serializeProject } from './serialize';
import { sceneToProject } from './index';
import { sameProject } from './compare';
import { createItem, defaultLabel } from '../model/createItem';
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
  add('arrow', { connect: { from: box.id, to: db.id, route: 'elbow' }, animIn: { type: 'draw', duration: 0.6, easing: 'easeOut' } });
  add('line', { x: 100, y: 188, width: 300, height: 24, rotation: 0 });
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
    expect(text).toContain('route: elbow');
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
```

- [ ] **Step 2: Run to verify failure**

Run: `node node_modules/vitest/vitest.mjs run src/scene/compare.test.ts src/scene/serialize.test.ts`
Expected: FAIL. `./compare` and `./serialize` can't be resolved.

- [ ] **Step 3: Implement**

```ts title="src/scene/compare.ts"
import type { Anim, Connection, Item, Project, TextProps } from '../model/types';

/** Scene code rounds to hundredths, so positions and sizes compare with a little slack. */
export const near = (a: number, b: number, tolerance = 0.05): boolean => Math.abs(a - b) <= tolerance;

export function sameAnim(a: Anim, b: Anim): boolean {
  if (a.type === 'none' && b.type === 'none') return true;
  return a.type === b.type && near(a.duration, b.duration, 0.005) && a.easing === b.easing;
}

export function sameConnect(a?: Connection, b?: Connection): boolean {
  if (!a || !b) return !a && !b;
  return a.from === b.from && a.to === b.to && a.route === b.route;
}

export function sameGeometry(a: Item, b: Item): boolean {
  return near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height) && near(a.rotation, b.rotation);
}

/** Text that scene code can tell apart: an empty label is no label, and pill details only count when it's on. */
export function sameText(a: TextProps | undefined, b: TextProps | undefined, isText: boolean): boolean {
  const shown = (t?: TextProps) => (t && (isText || t.content) ? t : undefined);
  const x = shown(a);
  const y = shown(b);
  if (!x || !y) return !x && !y;
  const pill =
    !isText ||
    (x.pill.enabled === y.pill.enabled && (!x.pill.enabled || (x.pill.color === y.pill.color && near(x.pill.padding, y.pill.padding))));
  return (
    x.content === y.content &&
    near(x.fontSize, y.fontSize) &&
    x.fontWeight === y.fontWeight &&
    x.color === y.color &&
    x.align === y.align &&
    pill
  );
}

export function sameItem(a: Item, b: Item): boolean {
  return (
    a.id === b.id &&
    a.type === b.type &&
    a.name === b.name &&
    (a.connect || b.connect ? sameConnect(a.connect, b.connect) : sameGeometry(a, b)) &&
    near(a.opacity, b.opacity, 0.005) &&
    a.style.fill === b.style.fill &&
    a.style.stroke === b.style.stroke &&
    near(a.style.strokeWidth, b.style.strokeWidth) &&
    near(a.style.cornerRadius, b.style.cornerRadius) &&
    sameText(a.text, b.text, a.type === 'text') &&
    a.icon?.name === b.icon?.name &&
    near(a.start, b.start, 0.005) &&
    near(a.end, b.end, 0.005) &&
    sameAnim(a.animIn, b.animIn) &&
    sameAnim(a.animOut, b.animOut)
  );
}

export function sameCanvas(a: Project, b: Project): boolean {
  return a.name === b.name && a.width === b.width && a.height === b.height && a.background === b.background && near(a.duration, b.duration, 0.005);
}

export function sameProject(a: Project, b: Project): boolean {
  return sameCanvas(a, b) && a.items.length === b.items.length && a.items.every((item, i) => sameItem(item, b.items[i]));
}
```

```ts title="src/scene/serialize.ts"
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
```

- [ ] **Step 4: Run tests and type-check**

Run: `node node_modules/vitest/vitest.mjs run src/scene && ./node_modules/.bin/tsc --noEmit -p .`
Expected: PASS, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add src/scene
git commit -m "feat: write projects as compact scene code"
```

---

### Task 6: Patching scene code toward a changed project

**Files:**
- Create: `src/scene/patch.ts`
- Test: `src/scene/patch.test.ts`

**Interfaces:**
- Consumes: `parseYaml`, `readScene`, `assignIds`, `resolveScene`, everything in `serialize.ts` and `compare.ts`, `defaultLabel`, `pointsFromBox`, `PLACEMENTS`, `TYPE_KIND`, `WEIGHT_NAMES`.
- Produces: `patchScene(text, project, measure?) → string`

- [ ] **Step 1: Write the failing test**

```ts title="src/scene/patch.test.ts"
import { describe, expect, it } from 'vitest';
import { patchScene } from './patch';
import { sceneToProject } from './index';
import { serializeProject } from './serialize';
import { sameProject } from './compare';
import { createItem } from '../model/createItem';
import { fitTextBox } from '../model/textFit';
import type { Item, Project } from '../model/types';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;

const SCENE = `# Index lookup
version: 1
canvas:
  size: 9:16
  length: 8
items:
  - id: title # the title
    text: Without an index
    at: [540, 360]
    in: slideUp
  - id: users
    box: users
    size: [360, 200]
    at: [320, 960]
  - id: db
    icon: database # main store
    rightOf: users
    gap: 220
  - arrow: users -> db
    after: db
`;

function load(text: string): Project {
  const { project, problems } = sceneToProject(text, measure);
  if (!project) throw new Error(JSON.stringify(problems));
  return project;
}

const edit = (project: Project, id: string, change: (item: Item) => Item): Project => ({
  ...project,
  items: project.items.map((item) => (item.id === id ? change(item) : item)),
});

const moved = (item: Item, dx: number, dy: number): Item => ({ ...item, x: item.x + dx, y: item.y + dy });

/** Patches `text` toward `want` and checks the result describes exactly `want`. */
function patched(want: Project, text = SCENE): string {
  const out = patchScene(text, want, measure);
  expect(sameProject(load(out), want)).toBe(true);
  return out;
}

describe('patchScene', () => {
  it('returns the text untouched when nothing differs', () => {
    expect(patchScene(SCENE, load(SCENE), measure)).toBe(SCENE);
  });

  it('writes a moved item as "at" and keeps comments', () => {
    const out = patched(edit(load(SCENE), 'title', (item) => moved(item, 100, 0)));
    expect(out).toContain('# Index lookup');
    expect(out).toContain('# the title');
    expect(out).toContain('at: [640, 360]');
  });

  it('turns the helper of a moved item into a fixed position', () => {
    const out = patched(edit(load(SCENE), 'db', (item) => moved(item, 0, 100)));
    expect(out).not.toContain('rightOf');
    expect(out).not.toContain('gap:');
    expect(out).toContain('at: [800, 1060]');
    expect(out).toContain('# main store');
  });

  it('pins items whose helper points at a moved item', () => {
    const out = patched(edit(load(SCENE), 'users', (item) => moved(item, 0, 140)));
    expect(out).toContain('at: [320, 1100]');
    expect(out).toContain('at: [800, 960]');
    expect(out).not.toContain('rightOf');
  });

  it('writes retimed items as "time"', () => {
    const out = patched(edit(load(SCENE), 'arrow1', (item) => ({ ...item, start: 2, end: 6 })));
    expect(out).not.toContain('after: db');
    expect(out).toContain('time: 2 - 6');
  });

  it('adds new items with explicit ids and pins generated ids', () => {
    const project = load(SCENE);
    const box = createItem('rect', { center: { x: 540, y: 1500 }, time: 0, projectDuration: 8, existing: project.items, measure });
    const out = patched({ ...project, items: [...project.items, box] });
    expect(out).toContain('- id: arrow1');
    expect(out).toContain('- id: box1');
    expect(out.indexOf('id: box1')).toBeGreaterThan(out.indexOf('id: arrow1'));
  });

  it('removes items and fixes helpers that pointed at them', () => {
    const project = load(SCENE);
    const out = patched({ ...project, items: project.items.filter((item) => item.id !== 'users' && item.id !== 'arrow1') });
    expect(out).not.toContain('id: users');
    expect(out).not.toContain('rightOf');
    expect(out).toContain('at: [800, 960]');
  });

  it('follows a new order', () => {
    const project = load(SCENE);
    const [title, ...rest] = project.items;
    const out = patched({ ...project, items: [...rest, title] });
    expect(out.indexOf('id: title')).toBeGreaterThan(out.indexOf('id: users'));
  });

  it('writes style, text and animation changes', () => {
    let project = edit(load(SCENE), 'users', (item) => ({ ...item, style: { ...item.style, fill: '#ff0000' } }));
    project = edit(project, 'title', (item) =>
      fitTextBox({ ...item, text: { ...item.text!, content: 'With an index' }, animIn: { type: 'pop', duration: 0.4, easing: 'back' } }, measure),
    );
    const out = patched(project);
    expect(out).toContain('fill: "#ff0000"');
    expect(out).toContain('text: With an index');
    expect(out).toContain('in: pop 0.4s back');
  });

  it('writes canvas changes', () => {
    const out = patched({ ...load(SCENE), background: '#101010', duration: 12 });
    expect(out).toContain('length: 12');
    expect(out).toContain('background: "#101010"');
  });

  it("writes explicit animations when the code's defaults would differ", () => {
    const text = SCENE.replace('items:\n', 'defaults:\n  in: pop\nitems:\n');
    const project = load(text);
    const box = createItem('rect', { center: { x: 540, y: 1500 }, time: 0, projectDuration: 8, existing: project.items, measure });
    const out = patched({ ...project, items: [...project.items, box] }, text);
    expect(out).toContain('in: fade 0.5s');
  });

  it('rewires connections', () => {
    const out = patched(edit(load(SCENE), 'arrow1', (item) => ({ ...item, connect: { from: 'title', to: 'db', route: 'elbow' } })));
    expect(out).toContain('arrow: title -> db');
    expect(out).toContain('route: elbow');
  });

  it('falls back to fresh code when the current code is invalid', () => {
    const project = load(SCENE);
    expect(patchScene('items: [', project, measure)).toBe(serializeProject(project));
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node node_modules/vitest/vitest.mjs run src/scene/patch.test.ts`
Expected: FAIL. `./patch` can't be resolved.

- [ ] **Step 3: Implement**

```ts title="src/scene/patch.ts"
import { isMap, isNode, isSeq, type Document, type YAMLMap, type YAMLSeq } from 'yaml';
import type { Item, Project } from '../model/types';
import type { MeasureText } from '../model/textFit';
import { pointsFromBox } from '../model/lineGeometry';
import { round2 } from '../model/math';
import { PLACEMENTS, TYPE_KIND, WEIGHT_NAMES } from './format';
import { parseYaml } from './parse';
import { readScene } from './read';
import { assignIds, resolveScene } from './resolve';
import { near, sameAnim, sameCanvas, sameGeometry, sameItem } from './compare';
import {
  animText,
  canvasSizeValue,
  centerOf,
  colorValue,
  connectionText,
  flowLeafArrays,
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
  const { doc } = parseYaml(text);
  if (doc.errors.length || !isMap(doc.contents)) return serializeProject(project);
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
  if (want.connect) {
    if (have.connect?.from !== want.connect.from || have.connect?.to !== want.connect.to) set(kind, connectionText(want));
    if (have.connect?.route !== want.connect.route) {
      if (want.connect.route === 'straight') remove(['route']);
      else set('route', want.connect.route);
    }
  } else if (have.connect || !sameGeometry(have, want)) {
    set(kind, pointsFromBox(want));
    remove(['route']);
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
```

- [ ] **Step 4: Run tests and type-check**

Run: `node node_modules/vitest/vitest.mjs run src/scene && ./node_modules/.bin/tsc --noEmit -p .`
Expected: PASS, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add src/scene
git commit -m "feat: patch scene code toward canvas changes, keeping comments"
```

---

### Task 7: Store integration: code and canvas always in step

**Files:**
- Replace: `src/store/editorStore.ts`, `src/store/useEditor.ts`, `src/main.tsx`
- Modify: `src/store/persistence.ts`
- Test: append to `src/store/editorStore.test.ts`, `src/store/persistence.test.ts`

**Interfaces:**
- Consumes: `patchScene`, `serializeProject`, `sceneToProject`.
- Produces:
  - `EditorState.sceneText: string`, `EditorState.applySceneText(text): void`
  - `createEditorStore(initial?, initialScene?)`
  - `SCENE_KEY`, `loadSceneText(storage?)`, `saveSceneText(text, storage?)`
  - Gestures and undo now cover `{ project, sceneText }`

- [ ] **Step 1: Write the failing tests**

Append to `src/store/editorStore.test.ts`:

```ts
describe('scene code', () => {
  const SCENE = '# my scene\nitems:\n  - id: a\n    box: A\n    at: [540, 960]\n';

  it('starts with code describing the project', () => {
    const text = fresh().getState().sceneText;
    expect(text).toContain('canvas:');
    expect(text).toContain('items: []');
  });

  it('patches the code when the canvas changes', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    expect(store.getState().sceneText).toContain(`id: ${id}`);
  });

  it('applies valid code to the project', () => {
    const store = fresh();
    store.getState().applySceneText(SCENE);
    expect(items(store).map((item) => item.id)).toEqual(['a']);
    expect(store.getState().sceneText).toBe(SCENE);
  });

  it('keeps the project when the code is invalid', () => {
    const store = fresh();
    store.getState().addItem('rect');
    const before = store.getState().project;
    store.getState().applySceneText('items:\n  - text: [oops');
    expect(store.getState().project).toBe(before);
    expect(store.getState().sceneText).toBe('items:\n  - text: [oops');
  });

  it('keeps comments in the code when the canvas changes', () => {
    const store = fresh();
    store.getState().applySceneText(SCENE);
    store.getState().updateItem('a', { x: 10 });
    expect(store.getState().sceneText).toContain('# my scene');
    expect(store.getState().sceneText).toContain('at: [190, 960]');
  });

  it('undo restores both the project and the exact code', () => {
    const store = fresh();
    store.getState().applySceneText(SCENE);
    store.getState().updateItem('a', { x: 10 });
    store.temporal.getState().undo();
    expect(store.getState().sceneText).toBe(SCENE);
    expect(items(store)[0].x).toBe(360);
  });

  it('keeps the selection when applied code still has the item', () => {
    const store = fresh();
    store.getState().applySceneText(SCENE);
    store.getState().select('a');
    store.getState().applySceneText(SCENE.replace('box: A', 'box: B'));
    expect(store.getState().selectedId).toBe('a');
  });

  it('records a whole typing session as one undo step', () => {
    const store = fresh();
    const original = store.getState().sceneText;
    beginGesture(store);
    store.getState().applySceneText('items:\n  - id: a\n    box: A\n');
    store.getState().applySceneText('items:\n  - id: a\n    box: AB\n');
    endGesture(store);
    store.temporal.getState().undo();
    expect(store.getState().sceneText).toBe(original);
  });
});
```

Append inside the describe of `src/store/persistence.test.ts` (and import `loadSceneText, saveSceneText`):

```ts
  it('round-trips the scene code', () => {
    const storage = memoryStorage();
    saveSceneText('items: []\n', storage);
    expect(loadSceneText(storage)).toBe('items: []\n');
    expect(loadSceneText(memoryStorage())).toBeNull();
  });
```

- [ ] **Step 2: Run to verify failure**

Run: `node node_modules/vitest/vitest.mjs run src/store`
Expected: FAIL. `sceneText` is undefined and `applySceneText` is not a function. `loadSceneText` isn't exported.

- [ ] **Step 3: Implement**

Append to `src/store/persistence.ts`:

```ts
export const SCENE_KEY = 'motion-poc:scene';

export function loadSceneText(storage: Pick<Storage, 'getItem'> | null = browserStorage()): string | null {
  try {
    return storage?.getItem(SCENE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function saveSceneText(text: string, storage: Pick<Storage, 'setItem'> | null = browserStorage()): void {
  try {
    storage?.setItem(SCENE_KEY, text);
  } catch {
    // Storage full or blocked: autosave is best effort.
  }
}
```

```ts title="src/store/editorStore.ts"
import { create } from 'zustand';
import { temporal } from 'zundo';
import type { Item, ItemType, Project } from '../model/types';
import { DURATION_MAX, DURATION_MIN, defaultProject } from '../model/defaults';
import { createItem, itemTiming } from '../model/createItem';
import { phaseDurations } from '../engine/resolveItem';
import { fitTextBox } from '../model/textFit';
import { clamp, round2 } from '../model/math';
import { idBase, uniqueId } from '../model/ids';
import { clampTiming, normalizeCanvasSide } from '../model/limits';
import { sceneToProject } from '../scene';
import { patchScene } from '../scene/patch';
import { serializeProject } from '../scene/serialize';

const HISTORY_LIMIT = 100;

export type ProjectSettings = Partial<Pick<Project, 'name' | 'width' | 'height' | 'background' | 'duration'>>;

export interface EditorState {
  project: Project;
  /** The project as scene code; kept in step with `project` both ways. */
  sceneText: string;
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
  /** Applies scene code: valid code replaces the project; invalid code is only kept as text. */
  applySceneText: (text: string) => void;
}

interface History {
  project: Project;
  sceneText: string;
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

const isAttachedTo = (id: string, item: Item) => item.connect?.from === id || item.connect?.to === id;

export function createEditorStore(initial: Project = defaultProject(), initialScene?: string) {
  return create<EditorState>()(
    temporal(
      (set, get) => {
        /** Every project change from the editor also patches the scene code. */
        const commit = (project: Project, extra: Partial<EditorState> = {}) => {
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
            commit({ ...project, items: [...project.items, item] }, { selectedId: item.id, time: atRest ? time : fullyIn });
            return item.id;
          },

          updateItem: (id, patch) => {
            const { project } = get();
            commit({
              ...project,
              items: project.items.map((item) => (item.id === id ? normalizeItem({ ...item, ...patch }, project.duration) : item)),
            });
          },

          removeItem: (id) => {
            const { project, selectedId } = get();
            // Lines and arrows connected to the removed item go with it.
            const items = project.items.filter((item) => item.id !== id && !isAttachedTo(id, item));
            commit({ ...project, items }, { selectedId: items.some((item) => item.id === selectedId) ? selectedId : null });
          },

          duplicateItem: (id) => {
            const { project } = get();
            const index = project.items.findIndex((item) => item.id === id);
            if (index < 0) return null;
            const source = project.items[index];
            const copyId = uniqueId(idBase(source.type, source.icon?.name), new Set(project.items.map((item) => item.id)));
            const copy: Item = { ...structuredClone(source), id: copyId, name: copyId, x: source.x + 24, y: source.y + 24 };
            const items = [...project.items];
            items.splice(index + 1, 0, copy);
            commit({ ...project, items }, { selectedId: copy.id });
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
            if (next.duration !== project.duration) next.items = project.items.map((item) => normalizeItem(item, next.duration));
            commit(next, { time: Math.min(time, next.duration) });
          },

          resetProject: () => {
            const project = defaultProject();
            set({ project, sceneText: serializeProject(project), selectedId: null, time: 0, playing: false });
          },

          applySceneText: (text) => {
            const { project } = sceneToProject(text);
            if (!project) {
              set({ sceneText: text });
              return;
            }
            const { selectedId, time } = get();
            set({
              project,
              sceneText: text,
              selectedId: project.items.some((item) => item.id === selectedId) ? selectedId : null,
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
```

```ts title="src/store/useEditor.ts"
import { createEditorStore } from './editorStore';
import { loadProject, loadSceneText } from './persistence';
import { migrateIds } from '../model/ids';

const saved = loadProject();
const project = saved ? migrateIds(saved) : undefined;
// Saved code belongs to the saved project, unless that project had to be migrated (older saves have no code).
const sceneText = saved && project === saved ? (loadSceneText() ?? undefined) : undefined;

export const useEditor = createEditorStore(project, sceneText);
```

```tsx title="src/main.tsx"
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './app/App';
import { ensureFonts } from './render/fonts';
import { useEditor } from './store/useEditor';
import { saveProject, saveSceneText } from './store/persistence';

let saveTimer: number | undefined;
useEditor.subscribe((state, previous) => {
  if (state.project === previous.project && state.sceneText === previous.sceneText) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const { project, sceneText } = useEditor.getState();
    saveProject(project);
    saveSceneText(sceneText);
  }, 300);
});

// Render only once Inter is loaded: canvas text and text-box measuring both depend on it.
void ensureFonts().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
```

- [ ] **Step 4: Run tests, type-check and build**

Run: `node node_modules/vitest/vitest.mjs run && ./node_modules/.bin/tsc --noEmit -p . && ./node_modules/.bin/vite build`
Expected: all pass. tsc is clean and the build succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/store src/main.tsx
git commit -m "feat: keep scene code and canvas in step through the store"
```

---
### Task 8: AI guide, JSON Schema, examples and Claude skill

**Files:**
- Create: `docs/scene-format.md`, `public/scene.schema.json`, `examples/index-lookup.scene.yaml`, `examples/relational-sql.scene.yaml`, `scripts/sync-skill.mjs`, `skills/motion-scene/SKILL.md` (generated)
- Modify: `package.json` (scripts)
- Test: `src/scene/examples.test.ts`
- Install: `npm i -D ajv`

**Interfaces:**
- Consumes: `sceneToProject`.
- Produces: the guide (single source; imported raw by the app in Task 9), the schema (imported raw in Task 9; served at `/scene.schema.json`), example files, and `npm run sync:skill`.

- [ ] **Step 1: Install and write the failing test**

Run: `npm i -D --no-fund --no-audit ajv`

```ts title="src/scene/examples.test.ts"
import { describe, expect, it } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import { parse } from 'yaml';
import schema from '../../public/scene.schema.json';
import guide from '../../docs/scene-format.md?raw';
import skill from '../../skills/motion-scene/SKILL.md?raw';
import { sceneToProject } from './index';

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
  ])('the schema rejects %s, like the editor does', (_name, scene) => {
    expect(validate(scene)).toBe(false);
    expect(sceneToProject(JSON.stringify(scene)).problems.length).toBeGreaterThan(0);
  });

  it('keeps the Claude skill in sync with the guide (run npm run sync:skill)', () => {
    expect(skill.startsWith('---\nname: motion-scene\n')).toBe(true);
    expect(skill.endsWith(guide)).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node node_modules/vitest/vitest.mjs run src/scene/examples.test.ts`
Expected: FAIL. The schema, the guide and the skill files can't be resolved.

- [ ] **Step 3: Write the guide, schema, examples and skill**

````md title="docs/scene-format.md"
# Scene code reference

Scene code describes one animated scene for the Motion Graphic Editor: what is on the canvas, where
it sits, and when it animates in and out. It is YAML (the same structure written as JSON works too).
The editor turns it into the canvas and the timeline, keeps it in sync while you edit, and exports
the scene as an MP4 video.

## A complete example

```yaml
# How an index speeds up a lookup
version: 1
name: Index lookup
canvas:
  size: 9:16
  background: "#0b0b0c"
  length: 8
defaults:
  in: fade 0.5s
  out: fade 0.4s
items:
  - id: title
    text: Without an index…
    fontSize: 72
    at: [540, 360]
    time: 0 - 8
    in: slideUp
  - id: scan
    text: full table scan
    pill: true
    below: title
    after: title
    in: typewriter 0.6s
  - id: users
    box: users
    size: [360, 200]
    at: [320, 960]
    after: scan
    in: pop 0.5s back
  - id: db
    icon: database
    size: 160
    rightOf: users
    gap: 220
    with: users
  - arrow: users -> db
    after: db
    in: draw 0.6s
```

## Canvas and coordinates

| Key | Value | Default |
|---|---|---|
| `canvas.size` | `9:16` (1080×1920), `16:9` (1920×1080), `1:1` (1080×1080), `4:5` (1080×1350), `WIDTHxHEIGHT`, or `[width, height]` | `9:16` |
| `canvas.background` | color | `"#0b0b0c"` |
| `canvas.length` | video length in seconds, 1–120 | `10` |
| `name` | project name | `Untitled` |
| `version` | always `1` | `1` |

Coordinates are canvas pixels. `[0, 0]` is the top-left corner, x grows to the right and y grows
downwards. The centre of a 9:16 canvas is `[540, 960]`.

## Items

Every entry under `items` has exactly one **kind** key:

| Kind | Example | Notes |
|---|---|---|
| `text` | `text: Relational means` | Sizes itself from its font. |
| `box` | `box: users table` | Rectangle with an optional centred label (`box: ""` for none). |
| `circle` | `circle: cache` | Circle or ellipse with an optional label. |
| `icon` | `icon: database` | Any icon name from lucide.dev/icons, such as `server`, `cpu`, `cloud`, `lock`. |
| `arrow` | `arrow: users -> db` | Connected: stays attached to both items. Or free: `[[x1, y1], [x2, y2]]`. |
| `line` | `line: a -> b` | Like `arrow`, without the head. |

- `id`: a name other items can refer to. Letters, digits, `_` and `-`; it must start with a letter
  or `_`. Give an id to every item that something else refers to. Items without one get `box1`,
  `text2`, `database1` and so on.
- `name`: the label shown in the editor's timeline (defaults to the id).

## Placing items

- `at: [x, y]` places the item's **centre**.
- Or place it next to another item with `below`, `above`, `leftOf` or `rightOf`, naming that item's
  id, plus `gap` (pixels between the two edges, default 24). The item is centred on the other axis.
- With neither, the item sits in the centre of the canvas.
- `size: [width, height]`, or one number for a square, works for box, circle and icon. The defaults
  are box 360×200, circle 220×220 and icon 160×160. Text sizes itself.
- `rotate` (degrees, clockwise) and `opacity` (0–1).
- Lines and arrows are placed by what they connect (or by their points), never with `at`.

## Style

| Key | Applies to | Meaning |
|---|---|---|
| `color` | text, box and circle labels, icon, line, arrow | text color, or stroke color for icons and lines |
| `fontSize` | text, labels | default 64 for text, 36 for labels |
| `fontWeight` | text, labels | `regular`, `medium`, `semibold`, `bold` (or 400–700); default semibold for text, medium for labels |
| `align` | text, labels | `left`, `center`, `right` |
| `pill` | text | `true` (default pill color) or a color: a rounded highlight behind the text |
| `pillPadding` | text | default 16 |
| `fill` | box, circle | fill color, `none` for transparent |
| `border`, `borderWidth` | box, circle | outline color and width |
| `radius` | box | corner radius (default 16; half the height makes a capsule) |
| `thickness` | icon, line, arrow | stroke width (icons 1.5, lines 4) |
| `route` | connected line or arrow | `straight` (default) or `elbow` (right angles) |

Colors are `"#rgb"`, `"#rrggbb"` or `none`. Always quote hex colors in YAML: an unquoted `#` starts
a comment.

## Timing

- `time: 0.5 - 3` means visible from 0.5 s until 3 s. `time: 0.5` (or `"0.5 -"`) means from 0.5 s
  until the end.
- `after: <id>` starts when that item has **finished appearing** (its start plus its in-animation).
- `with: <id>` starts at the same moment as that item.
- `delay: 0.3` adds seconds after `after`/`with` (or from 0 when neither is used).
- `duration: 2` keeps the item visible for 2 seconds (instead of giving an end time).
- With no end, an item stays until the end of the video.
- Don't combine `time` with `after`, `with` or `delay`, or an end time with `duration`.

## Animations

`in:` (entrance) and `out:` (exit) are written as `type [duration] [easing]`:

```yaml
in: fade              # 0.5 s, easeOut
in: slideUp 0.6s
in: pop 0.5s back     # overshoots, then settles
out: fade 300ms
```

| Type | in | out | Notes |
|---|---|---|---|
| `none` | ✓ | ✓ | appears or disappears instantly |
| `fade` | ✓ | ✓ | |
| `slideUp`, `slideDown`, `slideLeft`, `slideRight` | ✓ | ✓ | moves 60 px while fading |
| `pop` | ✓ | ✓ | scales from 0.6 while fading |
| `typewriter` | ✓ | | text only |
| `draw` | ✓ | | lines and arrows only |

Easings are `linear`, `easeIn`, `easeOut` (default), `easeInOut` and `back`. Every item fades in and
out by default; lines and arrows `draw` in. A top-level `defaults:` block with `in:` and/or `out:`
changes this for every item that doesn't set its own (where the type fits the item).

## Rules for writing good scenes

1. Output only the YAML scene, in one code block. Every id you refer to must exist.
2. Give short lowercase ids to items that `below`, `rightOf`, `after`, `with` or arrows refer to.
3. Keep text short: titles of 2–6 words at `fontSize` 64–80, labels of 1–3 words.
4. Tell the story in beats: chain items with `after:` so they appear one after another. In-animations
   of 0.4–0.8 s feel right.
5. Prefer `below`, `rightOf` and connected arrows over hand-computed coordinates. Keep everything
   inside the canvas with a 60 px margin (9:16 safe area: x 60–1020, y 120–1800).
6. Highlight one keyword per title: put it in its own `pill: true` text item `below` or `rightOf` the
   title.
7. Fit `canvas.length` to the story (6–12 s per scene). Items without an end stay to the end.
8. Use the dark palette: background `"#0b0b0c"`, cards `"#161618"` with border `"#2c2c31"`, text
   `"#f4f4f5"`, muted text `"#8a8a90"`, pill `"#2e2e33"`, accent `"#f5a524"`.

## A second example

```yaml
# "Relational means SQL", in the style of a dark tech reel
version: 1
name: Relational means SQL
canvas:
  size: 9:16
  length: 6
items:
  - id: title
    text: Relational means
    fontSize: 72
    at: [540, 420]
    in: slideUp 0.6s
  - id: sql
    text: SQL
    fontSize: 72
    pill: true
    below: title
    gap: 16
    after: title
    in: pop 0.4s back
  - id: year
    text: "1970"
    fontSize: 220
    fontWeight: regular
    at: [540, 900]
    after: sql
    delay: 0.3
    in: fade 0.8s
  - id: caption
    text: the relational idea · since 1970
    fontSize: 32
    fontWeight: regular
    color: "#8a8a90"
    below: year
    with: year
    delay: 0.4
  - id: relational
    box: relational
    size: [260, 90]
    radius: 45
    at: [380, 1300]
    after: caption
    in: slideRight
  - id: sqlTag
    box: SQL
    size: [180, 90]
    radius: 45
    rightOf: relational
    gap: 120
    with: relational
    in: slideLeft
  - arrow: relational -> sqlTag
    after: sqlTag
    in: draw 0.4s
```
````

```json title="public/scene.schema.json"
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://motion-graphic-editor.local/scene.schema.json",
  "title": "Motion Graphic Editor scene",
  "description": "One animated scene: items on a canvas with positions, styles, timing and in/out animations. Reference: docs/scene-format.md.",
  "type": "object",
  "additionalProperties": false,
  "properties": {
    "version": { "const": 1 },
    "name": { "type": "string" },
    "canvas": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "size": {
          "description": "A preset, WIDTHxHEIGHT, or [width, height]; each side 200–3840 px.",
          "oneOf": [
            { "enum": ["9:16", "16:9", "1:1", "4:5"] },
            { "type": "string", "pattern": "^\\s*\\d+\\s*[x×]\\s*\\d+\\s*$" },
            { "type": "array", "items": { "type": "number", "minimum": 200, "maximum": 3840 }, "minItems": 2, "maxItems": 2 }
          ]
        },
        "background": { "$ref": "#/$defs/color" },
        "length": { "type": "number", "minimum": 1, "maximum": 120 }
      }
    },
    "defaults": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "in": { "$ref": "#/$defs/animAny" },
        "out": { "$ref": "#/$defs/animCommon" }
      }
    },
    "items": { "type": "array", "items": { "$ref": "#/$defs/item" } }
  },
  "$defs": {
    "id": { "type": "string", "pattern": "^[A-Za-z_][A-Za-z0-9_-]*$" },
    "color": { "type": "string", "pattern": "^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|none|transparent)$" },
    "point": { "type": "array", "items": { "type": "number" }, "minItems": 2, "maxItems": 2 },
    "size": {
      "oneOf": [
        { "type": "number", "exclusiveMinimum": 0 },
        { "type": "array", "items": { "type": "number", "exclusiveMinimum": 0 }, "minItems": 2, "maxItems": 2 }
      ]
    },
    "time": {
      "oneOf": [
        { "type": "number", "minimum": 0 },
        { "type": "string", "pattern": "^\\s*\\d*\\.?\\d+\\s*(-|–|to)\\s*(\\d*\\.?\\d+)?\\s*$" },
        { "type": "array", "items": { "type": "number", "minimum": 0 }, "minItems": 1, "maxItems": 2 }
      ]
    },
    "easing": { "enum": ["linear", "easeIn", "easeOut", "easeInOut", "back"] },
    "fontWeight": { "enum": [400, 500, 600, 700, "regular", "medium", "semibold", "bold"] },
    "animCommon": {
      "oneOf": [
        { "type": "string", "pattern": "^\\s*(none|fade|slideUp|slideDown|slideLeft|slideRight|pop)(\\s+(\\d*\\.?\\d+(s|ms)?|linear|easeIn|easeOut|easeInOut|back))*\\s*$" },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["type"],
          "properties": {
            "type": { "enum": ["none", "fade", "slideUp", "slideDown", "slideLeft", "slideRight", "pop"] },
            "duration": { "type": "number", "minimum": 0, "maximum": 60 },
            "easing": { "$ref": "#/$defs/easing" }
          }
        }
      ]
    },
    "animTextIn": {
      "oneOf": [
        { "type": "string", "pattern": "^\\s*(none|fade|slideUp|slideDown|slideLeft|slideRight|pop|typewriter)(\\s+(\\d*\\.?\\d+(s|ms)?|linear|easeIn|easeOut|easeInOut|back))*\\s*$" },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["type"],
          "properties": {
            "type": { "enum": ["none", "fade", "slideUp", "slideDown", "slideLeft", "slideRight", "pop", "typewriter"] },
            "duration": { "type": "number", "minimum": 0, "maximum": 60 },
            "easing": { "$ref": "#/$defs/easing" }
          }
        }
      ]
    },
    "animLineIn": {
      "oneOf": [
        { "type": "string", "pattern": "^\\s*(none|fade|slideUp|slideDown|slideLeft|slideRight|pop|draw)(\\s+(\\d*\\.?\\d+(s|ms)?|linear|easeIn|easeOut|easeInOut|back))*\\s*$" },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["type"],
          "properties": {
            "type": { "enum": ["none", "fade", "slideUp", "slideDown", "slideLeft", "slideRight", "pop", "draw"] },
            "duration": { "type": "number", "minimum": 0, "maximum": 60 },
            "easing": { "$ref": "#/$defs/easing" }
          }
        }
      ]
    },
    "animAny": {
      "oneOf": [
        { "type": "string", "pattern": "^\\s*(none|fade|slideUp|slideDown|slideLeft|slideRight|pop|typewriter|draw)(\\s+(\\d*\\.?\\d+(s|ms)?|linear|easeIn|easeOut|easeInOut|back))*\\s*$" },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["type"],
          "properties": {
            "type": { "enum": ["none", "fade", "slideUp", "slideDown", "slideLeft", "slideRight", "pop", "typewriter", "draw"] },
            "duration": { "type": "number", "minimum": 0, "maximum": 60 },
            "easing": { "$ref": "#/$defs/easing" }
          }
        }
      ]
    },
    "common": {
      "properties": {
        "id": { "$ref": "#/$defs/id" },
        "name": { "type": "string" },
        "time": { "$ref": "#/$defs/time" },
        "after": { "$ref": "#/$defs/id" },
        "with": { "$ref": "#/$defs/id" },
        "delay": { "type": "number", "minimum": 0 },
        "duration": { "type": "number", "exclusiveMinimum": 0 },
        "opacity": { "type": "number", "minimum": 0, "maximum": 1 }
      }
    },
    "placed": {
      "properties": {
        "at": { "$ref": "#/$defs/point" },
        "below": { "$ref": "#/$defs/id" },
        "above": { "$ref": "#/$defs/id" },
        "leftOf": { "$ref": "#/$defs/id" },
        "rightOf": { "$ref": "#/$defs/id" },
        "gap": { "type": "number" },
        "rotate": { "type": "number" }
      }
    },
    "label": {
      "properties": {
        "color": { "$ref": "#/$defs/color" },
        "fontSize": { "type": "number", "minimum": 8, "maximum": 400 },
        "fontWeight": { "$ref": "#/$defs/fontWeight" },
        "align": { "enum": ["left", "center", "right"] }
      }
    },
    "textItem": {
      "type": "object",
      "required": ["text"],
      "allOf": [{ "$ref": "#/$defs/common" }, { "$ref": "#/$defs/placed" }, { "$ref": "#/$defs/label" }],
      "properties": {
        "text": { "type": ["string", "number"] },
        "pill": { "oneOf": [{ "type": "boolean" }, { "$ref": "#/$defs/color" }] },
        "pillPadding": { "type": "number", "minimum": 0, "maximum": 200 },
        "in": { "$ref": "#/$defs/animTextIn" },
        "out": { "$ref": "#/$defs/animCommon" }
      },
      "unevaluatedProperties": false
    },
    "boxItem": {
      "type": "object",
      "required": ["box"],
      "allOf": [{ "$ref": "#/$defs/common" }, { "$ref": "#/$defs/placed" }, { "$ref": "#/$defs/label" }],
      "properties": {
        "box": { "type": ["string", "number", "boolean", "null"] },
        "size": { "$ref": "#/$defs/size" },
        "fill": { "$ref": "#/$defs/color" },
        "border": { "$ref": "#/$defs/color" },
        "borderWidth": { "type": "number", "minimum": 0 },
        "radius": { "type": "number", "minimum": 0 },
        "in": { "$ref": "#/$defs/animCommon" },
        "out": { "$ref": "#/$defs/animCommon" }
      },
      "unevaluatedProperties": false
    },
    "circleItem": {
      "type": "object",
      "required": ["circle"],
      "allOf": [{ "$ref": "#/$defs/common" }, { "$ref": "#/$defs/placed" }, { "$ref": "#/$defs/label" }],
      "properties": {
        "circle": { "type": ["string", "number", "boolean", "null"] },
        "size": { "$ref": "#/$defs/size" },
        "fill": { "$ref": "#/$defs/color" },
        "border": { "$ref": "#/$defs/color" },
        "borderWidth": { "type": "number", "minimum": 0 },
        "in": { "$ref": "#/$defs/animCommon" },
        "out": { "$ref": "#/$defs/animCommon" }
      },
      "unevaluatedProperties": false
    },
    "iconItem": {
      "type": "object",
      "required": ["icon"],
      "allOf": [{ "$ref": "#/$defs/common" }, { "$ref": "#/$defs/placed" }],
      "properties": {
        "icon": { "type": "string", "description": "A Lucide icon name (lucide.dev/icons)." },
        "size": { "$ref": "#/$defs/size" },
        "color": { "$ref": "#/$defs/color" },
        "thickness": { "type": "number", "exclusiveMinimum": 0 },
        "in": { "$ref": "#/$defs/animCommon" },
        "out": { "$ref": "#/$defs/animCommon" }
      },
      "unevaluatedProperties": false
    },
    "lineValue": {
      "oneOf": [
        { "type": "string", "pattern": "^\\s*[A-Za-z_][A-Za-z0-9_-]*\\s*->\\s*[A-Za-z_][A-Za-z0-9_-]*\\s*$" },
        { "type": "array", "items": { "$ref": "#/$defs/point" }, "minItems": 2, "maxItems": 2 }
      ]
    },
    "lineItem": {
      "type": "object",
      "required": ["line"],
      "allOf": [{ "$ref": "#/$defs/common" }],
      "properties": {
        "line": { "$ref": "#/$defs/lineValue" },
        "route": { "enum": ["straight", "elbow"] },
        "color": { "$ref": "#/$defs/color" },
        "thickness": { "type": "number", "exclusiveMinimum": 0 },
        "in": { "$ref": "#/$defs/animLineIn" },
        "out": { "$ref": "#/$defs/animCommon" }
      },
      "unevaluatedProperties": false
    },
    "arrowItem": {
      "type": "object",
      "required": ["arrow"],
      "allOf": [{ "$ref": "#/$defs/common" }],
      "properties": {
        "arrow": { "$ref": "#/$defs/lineValue" },
        "route": { "enum": ["straight", "elbow"] },
        "color": { "$ref": "#/$defs/color" },
        "thickness": { "type": "number", "exclusiveMinimum": 0 },
        "in": { "$ref": "#/$defs/animLineIn" },
        "out": { "$ref": "#/$defs/animCommon" }
      },
      "unevaluatedProperties": false
    },
    "item": {
      "oneOf": [
        { "$ref": "#/$defs/textItem" },
        { "$ref": "#/$defs/boxItem" },
        { "$ref": "#/$defs/circleItem" },
        { "$ref": "#/$defs/iconItem" },
        { "$ref": "#/$defs/lineItem" },
        { "$ref": "#/$defs/arrowItem" }
      ]
    }
  }
}
```

```yaml title="examples/index-lookup.scene.yaml"
# How an index speeds up a lookup
version: 1
name: Index lookup
canvas:
  size: 9:16
  background: "#0b0b0c"
  length: 8
defaults:
  in: fade 0.5s
  out: fade 0.4s
items:
  - id: title
    text: Without an index…
    fontSize: 72
    at: [540, 360]
    time: 0 - 8
    in: slideUp
  - id: scan
    text: full table scan
    pill: true
    below: title
    after: title
    in: typewriter 0.6s
  - id: users
    box: users
    size: [360, 200]
    at: [320, 960]
    after: scan
    in: pop 0.5s back
  - id: db
    icon: database
    size: 160
    rightOf: users
    gap: 220
    with: users
  - arrow: users -> db
    after: db
    in: draw 0.6s
```

```yaml title="examples/relational-sql.scene.yaml"
# "Relational means SQL", in the style of a dark tech reel
version: 1
name: Relational means SQL
canvas:
  size: 9:16
  length: 6
items:
  - id: title
    text: Relational means
    fontSize: 72
    at: [540, 420]
    in: slideUp 0.6s
  - id: sql
    text: SQL
    fontSize: 72
    pill: true
    below: title
    gap: 16
    after: title
    in: pop 0.4s back
  - id: year
    text: "1970"
    fontSize: 220
    fontWeight: regular
    at: [540, 900]
    after: sql
    delay: 0.3
    in: fade 0.8s
  - id: caption
    text: the relational idea · since 1970
    fontSize: 32
    fontWeight: regular
    color: "#8a8a90"
    below: year
    with: year
    delay: 0.4
  - id: relational
    box: relational
    size: [260, 90]
    radius: 45
    at: [380, 1300]
    after: caption
    in: slideRight
  - id: sqlTag
    box: SQL
    size: [180, 90]
    radius: 45
    rightOf: relational
    gap: 120
    with: relational
    in: slideLeft
  - arrow: relational -> sqlTag
    after: sqlTag
    in: draw 0.4s
```

```js title="scripts/sync-skill.mjs"
// Regenerates the Claude skill from the scene code guide, so both stay identical. Run: npm run sync:skill
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const HEADER = `---
name: motion-scene
description: Write scene code (YAML) for the Motion Graphic Editor: animated, video-ready explainer scenes made of text, boxes, circles, Lucide icons and connected arrows, each with in/out animations on a timeline. Use when asked to create or edit a motion graphic, explainer animation or scene for this editor.
---

`;

const guide = readFileSync(new URL('../docs/scene-format.md', import.meta.url), 'utf8');
mkdirSync(new URL('../skills/motion-scene/', import.meta.url), { recursive: true });
writeFileSync(new URL('../skills/motion-scene/SKILL.md', import.meta.url), HEADER + guide);
console.log('skills/motion-scene/SKILL.md updated');
```

In `package.json` `scripts`, add `"sync:skill": "node scripts/sync-skill.mjs"`.

Run: `npm run sync:skill`
Expected: `skills/motion-scene/SKILL.md updated`

- [ ] **Step 4: Run tests and type-check**

Run: `node node_modules/vitest/vitest.mjs run && ./node_modules/.bin/tsc --noEmit -p .`
Expected: all pass, tsc clean.

- [ ] **Step 5: Commit**

```bash
git add docs/scene-format.md public examples scripts skills package.json package-lock.json src/scene/examples.test.ts
git commit -m "feat: scene code guide, JSON Schema, examples and Claude skill"
```

---

### Task 9: Code panel, Connect controls and end-to-end check

**Files:**
- Create: `src/code/minimalChange.ts`, `src/code/aiGuide.ts`, `src/code/CodePanel.tsx`, `src/panels/RightPanel.tsx`, `e2e/scene.e2e.mjs`
- Replace: `src/app/App.tsx`
- Modify: `src/panels/PropertiesPanel.tsx`, `src/styles.css`, `package.json`, `README.md`
- Test: `src/code/minimalChange.test.ts`
- Install: `npm i codemirror @codemirror/lang-yaml @codemirror/lint @codemirror/state @codemirror/view @codemirror/theme-one-dark`

**Interfaces:**
- Consumes: `useEditor` (`sceneText`, `applySceneText`), `beginGesture`/`endGesture`, `sceneToProject`, `Located`, `exportFileName`, `downloadBlob`, `connectorPoints`, `boundsOf`, `boxFromPoints`, the guide and the schema (raw).
- Produces: `minimalChange(before, after) → { from; to; insert }`, `aiGuideText()`, `CodePanel`, `RightPanel({ tab, onTab })`, `type RightTab = 'properties' | 'code'`.

- [ ] **Step 1: Install and write the failing test**

Run: `npm i --no-fund --no-audit codemirror @codemirror/lang-yaml @codemirror/lint @codemirror/state @codemirror/view @codemirror/theme-one-dark`

```ts title="src/code/minimalChange.test.ts"
import { describe, expect, it } from 'vitest';
import { minimalChange } from './minimalChange';

describe('minimalChange', () => {
  it('replaces only the part that differs', () => {
    expect(minimalChange('at: [1, 2]', 'at: [10, 2]')).toEqual({ from: 6, to: 6, insert: '0' });
  });

  it('handles insertions at the end and full replacements', () => {
    expect(minimalChange('abc', 'abcd')).toEqual({ from: 3, to: 3, insert: 'd' });
    expect(minimalChange('abc', 'xyz')).toEqual({ from: 0, to: 3, insert: 'xyz' });
  });

  it('is empty for identical text', () => {
    expect(minimalChange('same', 'same')).toEqual({ from: 4, to: 4, insert: '' });
  });
});
```

Run: `node node_modules/vitest/vitest.mjs run src/code`
Expected: FAIL. `./minimalChange` can't be resolved.

- [ ] **Step 2: Implement the helpers**

```ts title="src/code/minimalChange.ts"
/** The smallest single replacement that turns `before` into `after` (keeps the editor's cursor in place). */
export function minimalChange(before: string, after: string): { from: number; to: number; insert: string } {
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter && before[start] === after[start]) start++;
  let end = 0;
  while (end < shorter - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) };
}
```

```ts title="src/code/aiGuide.ts"
import guide from '../../docs/scene-format.md?raw';
import schema from '../../public/scene.schema.json?raw';

/** The format reference plus the JSON Schema: everything an AI needs to write a valid scene. */
export function aiGuideText(): string {
  return `${guide.trim()}\n\n## JSON Schema\n\n\`\`\`json\n${schema.trim()}\n\`\`\`\n`;
}
```

Run: `node node_modules/vitest/vitest.mjs run src/code`
Expected: PASS.

- [ ] **Step 3: Build the code panel and the right-hand tabs**

```tsx title="src/code/CodePanel.tsx"
import { useEffect, useMemo, useRef, useState } from 'react';
import { basicSetup, EditorView } from 'codemirror';
import { Annotation, EditorState } from '@codemirror/state';
import { yaml as yamlLanguage } from '@codemirror/lang-yaml';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import { oneDark } from '@codemirror/theme-one-dark';
import { parse as parseYamlValue } from 'yaml';
import { useEditor } from '../store/useEditor';
import { beginGesture, endGesture } from '../store/editorStore';
import { sceneToProject, type Located } from '../scene';
import { exportFileName } from '../export/frameSchedule';
import { downloadBlob } from '../export/exportMp4';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { aiGuideText } from './aiGuide';
import { minimalChange } from './minimalChange';

const APPLY_DELAY = 400;
/** Marks editor changes that came from the store, so they aren't applied back. */
const External = Annotation.define<boolean>();

const toDiagnostic = (problem: Located): Diagnostic => ({
  from: problem.from,
  to: problem.to,
  severity: 'error',
  message: problem.message,
});

const panelTheme = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: 'var(--panel)', fontSize: '12px' },
    '.cm-scroller': { fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace", lineHeight: '1.55' },
    '.cm-gutters': { backgroundColor: 'var(--panel)', borderRight: '1px solid var(--border)' },
    '&.cm-focused': { outline: 'none' },
  },
  { dark: true },
);

export function CodePanel() {
  const sceneText = useEditor((s) => s.sceneText);
  const projectName = useEditor((s) => s.project.name);
  const problems = useMemo(() => sceneToProject(sceneText).problems, [sceneText]);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const pendingRef = useRef<number | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let focused = false;
    const apply = () => {
      window.clearTimeout(pendingRef.current);
      pendingRef.current = undefined;
      const text = viewRef.current?.state.doc.toString();
      if (text !== undefined && text !== useEditor.getState().sceneText) useEditor.getState().applySceneText(text);
    };
    const view = new EditorView({
      parent: hostRef.current!,
      state: EditorState.create({
        doc: useEditor.getState().sceneText,
        extensions: [
          basicSetup,
          yamlLanguage(),
          oneDark,
          panelTheme,
          lintGutter(),
          linter((v) => sceneToProject(v.state.doc.toString()).problems.map(toDiagnostic), { delay: APPLY_DELAY }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged || update.transactions.some((tr) => tr.annotation(External))) return;
            window.clearTimeout(pendingRef.current);
            pendingRef.current = window.setTimeout(apply, APPLY_DELAY);
          }),
          // One focus session of the editor is one undo step.
          EditorView.domEventHandlers({
            focus: () => {
              if (focused) return;
              focused = true;
              beginGesture(useEditor);
            },
            blur: () => {
              apply();
              if (!focused) return;
              focused = false;
              endGesture(useEditor);
            },
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      apply();
      if (focused) endGesture(useEditor);
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Canvas edits (and undo) change the code in the store; show them without moving the cursor.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || pendingRef.current !== undefined) return;
    const current = view.state.doc.toString();
    if (current !== sceneText) view.dispatch({ changes: minimalChange(current, sceneText), annotations: External.of(true) });
  }, [sceneText]);

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 2500);
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(`${what} copied`);
    } catch {
      flash('Copy failed: the browser blocked the clipboard');
    }
  };

  const copyJson = () => {
    try {
      void copy(JSON.stringify(parseYamlValue(sceneText), null, 2), 'JSON');
    } catch {
      flash('Fix the problems first');
    }
  };

  const open = async (file: File) => {
    const text = await file.text();
    const view = viewRef.current;
    if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, annotations: External.of(true) });
    useEditor.getState().applySceneText(text);
  };

  const jump = (problem: Located) => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ selection: { anchor: Math.min(problem.from, view.state.doc.length) }, scrollIntoView: true });
    view.focus();
  };

  return (
    <div className="code-panel">
      <div className="code-toolbar">
        <span className={`code-status${problems.length ? ' bad' : ''}`}>
          {problems.length
            ? `⚠ ${problems.length} problem${problems.length > 1 ? 's' : ''}: canvas shows the last valid version`
            : '✓ In sync'}
        </span>
        <div className="code-actions">
          <IconButton icon="copy" title="Copy code" onClick={() => void copy(sceneText, 'Code')} />
          <IconButton icon="braces" title="Copy as JSON" onClick={copyJson} />
          <IconButton
            icon="download"
            title="Download .scene.yaml"
            onClick={() => downloadBlob(new Blob([sceneText], { type: 'text/yaml' }), exportFileName(projectName).replace(/\.mp4$/, '.scene.yaml'))}
          />
          <IconButton icon="folder-open" title="Open a .yaml or .json file" onClick={() => fileRef.current?.click()} />
          <input
            ref={fileRef}
            type="file"
            accept=".yaml,.yml,.json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void open(file);
              event.target.value = '';
            }}
          />
        </div>
      </div>
      <div className="code-editor" ref={hostRef} />
      {problems.length > 0 && (
        <ul className="code-problems">
          {problems.map((problem, i) => (
            <li key={i}>
              <button type="button" onClick={() => jump(problem)}>
                <span className="line">line {problem.line}</span>
                {problem.message}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="code-footer">
        <button type="button" className="btn" onClick={() => void copy(aiGuideText(), 'AI guide')}>
          <Icon name="sparkles" size={14} />
          AI guide
        </button>
        <span className="muted">{notice ?? 'Paste the guide into any AI, then paste its scene here.'}</span>
      </div>
    </div>
  );
}
```

```tsx title="src/panels/RightPanel.tsx"
import { CodePanel } from '../code/CodePanel';
import { PropertiesPanel } from './PropertiesPanel';

export type RightTab = 'properties' | 'code';

const TABS: { id: RightTab; label: string }[] = [
  { id: 'properties', label: 'Properties' },
  { id: 'code', label: 'Code' },
];

export function RightPanel({ tab, onTab }: { tab: RightTab; onTab: (tab: RightTab) => void }) {
  return (
    <aside className="panel right-panel">
      <div className="tabs" role="tablist">
        {TABS.map(({ id, label }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => onTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'properties' ? <PropertiesPanel /> : <CodePanel />}
    </aside>
  );
}
```

```tsx title="src/app/App.tsx"
import { useState } from 'react';
import { EditorStage } from '../canvas/EditorStage';
import { LibraryPanel } from '../panels/LibraryPanel';
import { RightPanel, type RightTab } from '../panels/RightPanel';
import { TopBar } from '../panels/TopBar';
import { Timeline } from '../timeline/Timeline';
import { ExportDialog } from '../export/ExportDialog';
import { usePlayback } from './usePlayback';
import { useShortcuts } from './useShortcuts';

export function App() {
  usePlayback();
  useShortcuts();
  const [exporting, setExporting] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>('properties');
  return (
    <div className={`app${rightTab === 'code' ? ' code-open' : ''}`}>
      <TopBar onExport={() => setExporting(true)} />
      <LibraryPanel />
      <main className="canvas-area">
        <EditorStage />
      </main>
      <RightPanel tab={rightTab} onTab={setRightTab} />
      <Timeline />
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    </div>
  );
}
```

In `src/panels/PropertiesPanel.tsx`:
- Change the outer `<aside className="panel props">` … `</aside>` of `PropertiesPanel` to `<div className="props">` … `</div>`.
- Add the imports `import { useEffect, useState } from 'react';`, `Route` (to the `../model/types` import), `import { boxFromPoints } from '../model/lineGeometry';` and `import { boundsOf, connectorPoints } from '../render/connectors';`.
- In `ItemProperties`, add `const isConnector = !!item.connect;` after `isShape`. In the Layout section, render the X, Y, W, H and Rotate fields only when `!isConnector` (Opacity always shows).
- After the `{(isLine || item.type === 'icon') && (…Style…)}` section, add `{isLine && <ConnectSection item={item} update={update} />}`.
- Add at the end of the file:

```tsx
const ROUTES: { value: Route; label: string }[] = [
  { value: 'straight', label: 'Straight' },
  { value: 'elbow', label: 'Elbow' },
];

function ConnectSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const items = useEditor((s) => s.project.items);
  const [ends, setEnds] = useState({ from: item.connect?.from ?? '', to: item.connect?.to ?? '' });
  useEffect(() => setEnds({ from: item.connect?.from ?? '', to: item.connect?.to ?? '' }), [item.connect?.from, item.connect?.to]);
  const targets = items.filter((other) => other.id !== item.id && other.type !== 'line' && other.type !== 'arrow');
  const options = [{ value: '', label: '—' }, ...targets.map((other) => ({ value: other.id, label: other.name }))];

  const choose = (end: 'from' | 'to', id: string) => {
    const next = { ...ends, [end]: id };
    setEnds(next);
    if (next.from && next.to && next.from !== next.to) {
      update({ connect: { from: next.from, to: next.to, route: item.connect?.route ?? 'straight' } });
    }
  };

  // Becomes a free line exactly where the connector was drawn.
  const disconnect = () => {
    const connect = item.connect!;
    const from = items.find((other) => other.id === connect.from);
    const to = items.find((other) => other.id === connect.to);
    const points = from && to ? connectorPoints(boundsOf(from), boundsOf(to), connect.route) : [];
    const box = points.length >= 4 ? boxFromPoints([points[0], points[1]], [points[points.length - 2], points[points.length - 1]]) : {};
    update({ ...box, connect: undefined });
  };

  return (
    <Section
      title="Connect"
      actions={
        item.connect ? (
          <button type="button" className="link-btn" onClick={disconnect}>
            Disconnect
          </button>
        ) : undefined
      }
    >
      <div className="grid2">
        <SelectField label="From" value={ends.from} options={options} onChange={(id) => choose('from', id)} />
        <SelectField label="To" value={ends.to} options={options} onChange={(id) => choose('to', id)} />
      </div>
      {item.connect && (
        <SelectField label="Route" value={item.connect.route} options={ROUTES} onChange={(route) => update({ connect: { ...item.connect!, route } })} />
      )}
    </Section>
  );
}
```

In `src/styles.css`:
- replace `.props { grid-area: props; }` with `.right-panel { grid-area: props; border-right: 0; border-left: 1px solid var(--border); }`
- replace `.props { overflow-y: auto; border-right: 0; border-left: 1px solid var(--border); }` with `.props { flex: 1; min-height: 0; overflow-y: auto; }`
- append:

```css
/* right panel tabs + code panel */
.app.code-open { grid-template-columns: 248px minmax(0, 1fr) 460px; }
.tabs { display: flex; gap: 2px; padding: 6px 10px 0; border-bottom: 1px solid var(--border); }
.tabs button { padding: 8px 12px; font-weight: 500; color: var(--muted); background: none; border: 0; border-bottom: 2px solid transparent; cursor: pointer; }
.tabs button.active { color: var(--text); border-bottom-color: var(--accent); }
.code-panel { display: flex; flex: 1; flex-direction: column; min-height: 0; }
.code-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px 6px 12px; border-bottom: 1px solid var(--border); }
.code-status { font-size: 12px; color: #4ade80; }
.code-status.bad { color: var(--accent); }
.code-actions { display: flex; gap: 2px; }
.code-editor { flex: 1; min-height: 0; overflow: hidden; }
.code-editor .cm-editor { height: 100%; }
.code-problems { max-height: 140px; margin: 0; padding: 6px 0; overflow-y: auto; list-style: none; border-top: 1px solid var(--border); }
.code-problems button { display: block; width: 100%; padding: 4px 12px; font-size: 12px; text-align: left; color: var(--text); background: none; border: 0; cursor: pointer; }
.code-problems button:hover { background: var(--panel-3); }
.code-problems .line { margin-right: 8px; color: var(--accent); font-variant-numeric: tabular-nums; }
.code-footer { display: flex; align-items: center; gap: 10px; padding: 8px 10px; font-size: 12px; border-top: 1px solid var(--border); }
```

- [ ] **Step 3b: Type-check, test and build**

Run: `node node_modules/vitest/vitest.mjs run && ./node_modules/.bin/tsc --noEmit -p . && ./node_modules/.bin/vite build`
Expected: all pass, tsc is clean, and the build succeeds.

- [ ] **Step 4: Write the end-to-end check**

```js title="e2e/scene.e2e.mjs"
// End-to-end check for scene code, in headless Google Chrome: paste an example into the Code tab,
// drag an item on the canvas and check the code keeps its comment, show a typo hint, export an MP4.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'e2e', 'output');
mkdirSync(outDir, { recursive: true });
const example = readFileSync(join(root, 'examples', 'index-lookup.scene.yaml'), 'utf8');

const server = await createServer({ root, logLevel: 'error', server: { port: 5198, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

  const replaceCode = async (text) => {
    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(text);
    await page.waitForTimeout(900);
  };
  const savedScene = async () => {
    await page.waitForTimeout(600);
    return page.evaluate(() => localStorage.getItem('motion-poc:scene'));
  };

  await page.goto('http://localhost:5198/');
  await page.getByRole('tab', { name: 'Code' }).click();
  await replaceCode(example);
  assert.equal(await page.locator('.tl-row').count(), 5, 'one timeline row per item in the example');
  assert.match(await page.locator('.code-status').textContent(), /In sync/);

  // Scrub to 7 s (everything on screen), then drag the "users" box 100 px down.
  const ruler = await page.locator('.tl-ruler').boundingBox();
  await page.mouse.click(ruler.x + ruler.width * (7 / 8), ruler.y + ruler.height / 2);
  const stage = await page.locator('.stage-wrap').boundingBox();
  const scale = Math.min((stage.width - 64) / 1080, (stage.height - 64) / 1920);
  const users = [stage.x + (stage.width - 1080 * scale) / 2 + 320 * scale, stage.y + (stage.height - 1920 * scale) / 2 + 960 * scale];
  await page.mouse.move(users[0], users[1]);
  await page.mouse.down();
  await page.mouse.move(users[0], users[1] + 100, { steps: 8 });
  await page.mouse.up();
  const afterDrag = await savedScene();
  assert.ok(afterDrag.includes('# How an index speeds up a lookup'), 'the comment is kept');
  assert.ok(!afterDrag.includes('at: [320, 960]'), 'users moved');
  assert.ok(!afterDrag.includes('rightOf: users'), 'db is pinned where it was');
  await page.screenshot({ path: join(outDir, 'scene-code.png') });

  // A typo shows a hint and leaves the canvas alone.
  await replaceCode(example.replace('icon: database', 'icon: databse'));
  assert.match(await page.locator('.code-problems').textContent(), /did you mean "database"/);
  assert.equal(await page.locator('.tl-row').count(), 5);
  await page.screenshot({ path: join(outDir, 'scene-code-problem.png') });
  await replaceCode(example);

  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 120_000 }),
    page.getByRole('button', { name: 'Start export' }).click(),
  ]);
  const videoPath = join(outDir, 'scene.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(
    execFileSync('ffprobe', [
      '-v', 'error', '-count_frames', '-select_streams', 'v:0',
      '-show_entries', 'stream=codec_name,width,height,nb_read_frames:format=duration',
      '-of', 'json', videoPath,
    ]).toString(),
  );
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 240);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '7', '-i', videoPath, '-frames:v', '1', join(outDir, 'scene-7s.png')]);
  assert.deepEqual(errors, []);
  console.log('E2E scene code OK:', JSON.stringify({ ...probe.streams[0], duration: probe.format.duration }));
} finally {
  await browser.close();
  await server.close();
}
```

In `package.json`, change `"test:e2e"` to `"node e2e/export.e2e.mjs && node e2e/scene.e2e.mjs"`.

Append to `README.md`:

```md
## Scene code

Every scene is also YAML "scene code" (the **Code** tab on the right). Edit the code and the canvas
follows. Edit the canvas and only the matching values in the code change; comments are kept.

- Format reference and AI guide: `docs/scene-format.md`. The **AI guide** button copies it, together
  with the schema, ready to paste into any AI.
- JSON Schema: `public/scene.schema.json` (also served at `/scene.schema.json`).
- Claude skill: `skills/motion-scene/SKILL.md`. Copy the folder into `~/.claude/skills/`, and
  regenerate it with `npm run sync:skill` after editing the guide.
- Examples: `examples/*.scene.yaml`.
```

- [ ] **Step 5: Verify everything**

Run: `node node_modules/vitest/vitest.mjs run && ./node_modules/.bin/tsc --noEmit -p . && ./node_modules/.bin/vite build && npm run test:e2e`
Expected:
- unit tests PASS, tsc clean, build OK;
- `E2E export OK` and `E2E scene code OK`;
- `e2e/output/scene-code.png` shows the Code tab next to the canvas;
- `scene-7s.png` shows the index-lookup scene with the connected arrow.

- [ ] **Step 6: Commit**

```bash
git add src e2e/scene.e2e.mjs package.json package-lock.json README.md
git commit -m "feat: code panel with live two-way sync, Connect controls and E2E check"
```
