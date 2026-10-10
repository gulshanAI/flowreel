# Flowing Arrows and Meters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Arrows and lines can carry bursty, repeatable dots from start to end (`flow: 8`), and a new `meter` item shows a labelled bar whose level fills over time (smooth or in steps), with optional warning colours.

**Architecture:**
- Two pure modules:
  - `src/render/flow.ts`: where the dots are at a given time on the settled clock;
  - `src/model/meter.ts`: the level curve, the warning colours, and parsing and printing levels.
- `resolveItem` gains `age`, so `describeItem` stays a pure function shared by the editor and the exporter. It draws the dots on links and a new meter layout.
- Scene code (read, resolve, serialize, compare, patch), the Properties and Shapes panels, the docs, the schema and an example follow the existing patterns.

**Tech Stack:**
- React 19, TypeScript 7 (native `tsc`), Konva 10 + react-konva, Zustand;
- `yaml` (Document API);
- Vitest (run as `node node_modules/vitest/vitest.mjs run`, then `rm -rf .vitest`);
- Playwright with installed Chrome, plus ffmpeg/ffprobe.

**Spec:** `docs/superpowers/specs/2026-10-10-flow-and-meter-design.md`

## Global Constraints

- **`describeItem`:** stays a pure function of (item, resolved, context), shared by the editor and the exporter. The exporter needs no changes.
- **The settled clock:** `τ = resolved.age − inDur`. Flows and meter levels both run on it.
- **Flow values:**
  - `dots` 1–50; scene code and the panel use 0 for off, which stores `flow` as undefined;
  - `speed` 40–2000, default 360 (`FLOW_SPEED`);
  - colour default `#f5a524` (`PALETTE.accent`).
- **Flow maths:**
  - `minGap = 2.5·radius/speed`;
  - `gap = max(minGap, min(−ln(1−u)·mean, 3·mean))` with `mean = (L/speed)/dots`;
  - fade length `F = min(40, 0.15·L)`;
  - dot radius `max(4, 1.5·strokeWidth)`, glow `shadowBlur = 2.5·radius`, `shadowOpacity 0.9`;
  - seed `"${item.id}:${dots}"` (FNV-1a hash → mulberry32).
- **Meter defaults:**
  - size 560×96; label "Memory" from the editor, size 28 (`METER_LABEL_SIZE`), weight 500;
  - level `{ from: 0, to: 100 }`, warn false, percent true, colour `#f5a524`.
- **Warning colours:** green `#22c55e` below 70, amber `#f5a524` below 90, red `#ef4444` from 90.
- **Meter layout:**
  - header row `1.25·fontSize`, a 12 px gap, the bar inset 4 px, track at least 8 tall;
  - a meter taller than it is wide (h > w) is vertical and fills from the bottom.
- **Level help text** (exact): `use a level like 0% -> 90%, 0% -> 90% 4s, 72%, or steps like [1s 20%, 3s 55%]`
- **Level limits:** levels 0–100; `over` > 0; 1–20 steps, with times ≥ 0 and strictly increasing.
- **Scene keys:**
  - line/arrow add `flow`, `flowSpeed`, `flowColor`;
  - `meter` accepts `meter`, the COMMON keys, the PLACED keys, `size`, `fill`, `border`, `borderWidth`, `color`, `fontSize`, `level`, `warn`, `percent`;
  - `color` on a meter is the bar colour.
- **Commits:** end every message with the attribution lines from the session:
  - `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  - `Claude-Session: https://claude.ai/code/session_014iKJyDfNMH7s5bqSDytTKj`

## Review Focus

1. **Dense flows on long videos, and very short paths.** Examples: 50 dots on a 4 px arrow at the default gap, or a 120 s video. Expect no freeze, no NaN, no overlapping dots, and nothing drawn on a path under 1 px. Pinned by the flow tests "never lets dots overlap", "draws nothing before it starts or on a tiny path" and "stays fast on a long, dense flow" (Task 1).
2. **Meter timing edits.** Changing start, end or the in-animation duration, or a settled length ≤ 0 (in + out longer than the item), must give a sensible level, never NaN. Pinned by the `levelAt` tests "fills at once when there is no time to fill" and "holds the start value while appearing" (Task 2).
3. **Meter extremes.** Tiny or very wide or tall sizes, level 0 and 100, a vertical meter with no header. Expect no negative sizes or radii, and a bar that never spills out of its track. Pinned by the meter drawing tests (Task 3).
4. **Canvas edits of flows and meters reaching scene code.** Only the changed keys are written, comments survive, and defaults are removed instead of written. Pinned by the patch tests (Task 4).
5. **Steps typed in the Properties panel.** Invalid text keeps the old level and shows the message. Switching between smooth and steps keeps sensible values. Pinned by the `toSteps` / `toSmooth` / `parseLevel` tests (Task 2) and the E2E (Task 5).

---

### Task 1: Settled clock and the flow engine

**Files:**
- Modify: `src/engine/resolveItem.ts`, `src/engine/resolveItem.test.ts`
- Modify: `src/model/types.ts` (add `Flow`, `Link.flow`)
- Modify: `src/model/defaults.ts` (`PALETTE.accent`)
- Modify: `src/model/links.ts` (`FLOW_SPEED`, `newFlow`)
- Create: `src/render/flow.ts`, `src/render/flow.test.ts`

**Interfaces:**
- **Produces:**
  - `Resolved.age: number`;
  - `settledTime(item: Item, r: Resolved): number`;
  - `settledLength(item: Item): number`;
  - `interface Flow { dots: number; speed: number; color: string }`, and `Link.flow?: Flow`;
  - `PALETTE.accent = '#f5a524'`;
  - `FLOW_SPEED = 360` and `newFlow(dots: number): Flow`;
  - `flowDots(path: Point[], flow: Flow, time: number, seed: string, radius: number): FlowDot[]` with `FlowDot = { point: Point; opacity: number }`.

- [ ] **Step 1: Write the failing tests**

In `src/engine/resolveItem.test.ts`, change the two `toEqual(REST)` assertions to include the age:

```ts
  it('is at rest between the in and out phases', () => {
    expect(resolveItem(item(), 3)).toEqual({ ...REST, age: 2 });
  });
```
```ts
  it('none shows the item at rest immediately', () => {
    expect(resolveItem(item({ animIn: anim('none') }), 1)).toEqual({ ...REST, age: 0 });
  });
```
Then append:
```ts
describe('age and the settled clock', () => {
  it('reports how long the item has been on', () => {
    expect(resolveItem(item(), 2.5).age).toBe(1.5);
    expect(resolveItem(item(), 0.5).age).toBe(0);
  });

  it('counts settled time from the end of the in-animation', () => {
    const it1 = item();
    expect(settledTime(it1, resolveItem(it1, 1.5))).toBeCloseTo(-0.5);
    expect(settledTime(it1, resolveItem(it1, 3))).toBeCloseTo(1);
  });

  it('measures the settled length between the in and out animations', () => {
    expect(settledLength(item())).toBeCloseTo(2);
    expect(settledLength(item({ start: 1, end: 2 }))).toBe(0);
  });
});
```
Update the import to `import { phaseDurations, resolveItem, REST, settledLength, settledTime } from './resolveItem';`.

Create `src/render/flow.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { flowDots } from './flow';
import type { Flow, Point } from '../model/types';

const line: Point[] = [
  [0, 0],
  [1000, 0],
];
const flow = (dots: number, speed = 100): Flow => ({ dots, speed, color: '#f5a524' });
const xs = (time: number, f = flow(8)) => flowDots(line, f, time, 'a:8', 6).map((d) => d.point[0]);

describe('flowDots', () => {
  it('is repeatable for the same seed and changes with the seed', () => {
    expect(flowDots(line, flow(8), 7, 'a:8', 6)).toEqual(flowDots(line, flow(8), 7, 'a:8', 6));
    expect(flowDots(line, flow(8), 7, 'b:8', 6)).not.toEqual(flowDots(line, flow(8), 7, 'a:8', 6));
  });

  it('lets the first dot leave the start at time 0 and travel at the flow speed', () => {
    expect(xs(0)).toEqual([0]);
    expect(Math.max(...xs(2.5))).toBeCloseTo(250);
  });

  it('keeps about `dots` on the path once running', () => {
    let total = 0;
    const samples = 200;
    for (let i = 0; i < samples; i++) total += xs(20 + i * 0.37).length;
    const average = total / samples;
    expect(average).toBeGreaterThan(8 * 0.7);
    expect(average).toBeLessThan(8 * 1.3);
  });

  it('spaces dots unevenly, like real traffic', () => {
    const sorted = xs(30, flow(12)).sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((x, i) => x - sorted[i]);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const spread = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
    expect(spread / mean).toBeGreaterThan(0.3);
  });

  it('never lets dots overlap', () => {
    const short: Point[] = [
      [0, 0],
      [200, 0],
    ];
    for (const time of [5, 9.3, 14.7]) {
      const sorted = flowDots(short, flow(50, 300), time, 'dense', 6)
        .map((d) => d.point[0])
        .sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(15 - 1e-6);
    }
  });

  it('fades dots in at the start and out at the end', () => {
    const single = (time: number) => flowDots(line, flow(1, 100), time, 'one', 6).find((d) => Math.abs(d.point[0] - time * 100) < 1e-6)!;
    expect(single(0.1).opacity).toBeCloseTo(0.25);
    expect(single(5).opacity).toBe(1);
    expect(single(9.9).opacity).toBeCloseTo(0.25);
  });

  it('follows bends in the path', () => {
    const bend: Point[] = [
      [0, 0],
      [100, 0],
      [100, 100],
    ];
    const [dot] = flowDots(bend, flow(1, 100), 1.5, 'one', 6);
    expect(dot.point[0]).toBeCloseTo(100);
    expect(dot.point[1]).toBeCloseTo(50);
  });

  it('draws nothing before it starts or on a tiny path', () => {
    expect(flowDots(line, flow(8), -0.1, 'a', 6)).toEqual([]);
    expect(
      flowDots(
        [
          [0, 0],
          [0.5, 0],
        ],
        flow(8),
        3,
        'a',
        6,
      ),
    ).toEqual([]);
    expect(flowDots([[0, 0]], flow(8), 3, 'a', 6)).toEqual([]);
  });

  it('stays fast on a long, dense flow', () => {
    const begin = performance.now();
    for (let frame = 0; frame < 30; frame++) flowDots(line, flow(50, 2000), 120 - frame / 30, 'busy', 6);
    expect(performance.now() - begin).toBeLessThan(200);
  });
});
```

- [ ] **Step 2: Run the tests to make sure they fail**

Run: `node node_modules/vitest/vitest.mjs run src/engine src/render/flow.test.ts; rm -rf .vitest`
Expected: FAIL. `settledTime`/`settledLength` are not exported, `flow.ts` doesn't exist, and the two REST assertions fail on the missing `age`.

- [ ] **Step 3: Implement**

`src/model/types.ts`: add these after `Heads`:
```ts
/** Dots travelling along a line from its start to its end, like traffic. */
export interface Flow {
  /** About how many dots are on the line at once (1–50). */
  dots: number;
  /** Canvas pixels per second. */
  speed: number;
  color: string;
}
```
and add `flow?: Flow;` to `Link`, documented as `/** Dots travelling along it; none when absent. */`.

`src/model/defaults.ts`: add `accent: '#f5a524',` to `PALETTE`.

`src/model/links.ts`:
```ts
import { PALETTE } from './defaults';
/** Default speed of flow dots, in canvas pixels per second. */
export const FLOW_SPEED = 360;
export const newFlow = (dots: number): Flow => ({ dots, speed: FLOW_SPEED, color: PALETTE.accent });
```
Add `Flow` to the type import.

`src/engine/resolveItem.ts`:
- Add to `Resolved`: `/** Seconds since the item started (0 while hidden). */ age: number;`.
- Add `age: 0` to `HIDDEN` and `REST`.
- Rename the current `resolveItem` body to a private `presence(item, t)` that keeps the existing logic, starting from the `phaseDurations` line.
- Then add:
```ts
export function resolveItem(item: Item, t: number): Resolved {
  if (t < item.start || t >= item.end) return HIDDEN;
  return { ...presence(item, t), age: t - item.start };
}

/** Seconds since the item finished appearing (negative while it is still coming in). */
export const settledTime = (item: Item, r: Resolved): number => r.age - phaseDurations(item).inDur;

/** How long the item stays fully on screen, between its in and out animations. */
export function settledLength(item: Item): number {
  const { inDur, outDur } = phaseDurations(item);
  return Math.max(0, item.end - item.start - inDur - outDur);
}
```

Create `src/render/flow.ts`:
```ts
import type { Flow, Point } from '../model/types';
import { clamp } from '../model/math';
import { pathLength, pointAlong } from './paths';

export interface FlowDot {
  point: Point;
  opacity: number;
}

/** FNV-1a: a 32-bit hash of a string, as a seed. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small, repeatable random generator returning numbers in [0, 1). */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The dots of a flow `time` seconds after it started, along `path`: uneven but repeatable traffic.
 * Gaps between dots are exponential (clusters and lulls) around the mean that keeps about `flow.dots`
 * on the path, never shorter than it takes a dot to clear the one ahead, never longer than 3× the mean.
 */
export function flowDots(path: Point[], flow: Flow, time: number, seed: string, radius: number): FlowDot[] {
  if (time < 0 || path.length < 2 || flow.dots <= 0 || flow.speed <= 0) return [];
  const length = pathLength(path);
  if (length < 1) return [];
  const mean = length / flow.speed / flow.dots;
  const minGap = (2.5 * radius) / flow.speed;
  const fade = Math.min(40, length * 0.15);
  const next = random(hash(seed));
  const dots: FlowDot[] = [];
  for (let left = 0; left <= time; left += Math.max(minGap, Math.min(-Math.log(1 - next()) * mean, 3 * mean))) {
    const distance = (time - left) * flow.speed;
    if (distance > length) continue;
    const opacity = clamp(distance / fade, 0, 1) * clamp((length - distance) / fade, 0, 1);
    dots.push({ point: pointAlong(path, distance / length), opacity });
  }
  return dots;
}
```

- [ ] **Step 4: Run the tests to make sure they pass**

Run: `node node_modules/vitest/vitest.mjs run src/engine src/render/flow.test.ts; rm -rf .vitest`
Expected: PASS. Then run the whole suite and `node_modules/.bin/tsc --noEmit -p .`. Expected: all green. Other tests build `Resolved` from `REST`, so they pick up `age: 0`.

- [ ] **Step 5: Commit**

```bash
git add src/engine src/model/types.ts src/model/defaults.ts src/model/links.ts src/render/flow.ts src/render/flow.test.ts
git commit -m "feat: settled clock and a repeatable, bursty flow of dots along a path"
```

---

### Task 2: The meter model

**Files:**
- Modify: `src/model/types.ts` (add `'meter'` to `ItemType`; add `MeterLevel`, `Meter`, `Item.meter`)
- Create: `src/model/meter.ts`, `src/model/meter.test.ts`
- Modify: `src/model/createItem.ts`, `src/model/createItem.test.ts`, `src/model/ids.ts`, `src/model/defaults.ts`, `src/ui/typeIcons.ts`
- Modify: `src/store/persistence.ts`, `src/store/persistence.test.ts`
- Modify: `src/scene/format.ts` (only `TYPE_KIND`/`KIND_TYPE`/`KINDS`, to keep `Record<ItemType, …>` complete; the full scene work is in Task 4)

**Interfaces:**
- **Consumes:** `PALETTE.accent` (Task 1).
- **Produces:**
  - Types:
    - `type MeterLevel = { from: number; to: number; over?: number } | { steps: [number, number][] }`;
    - `interface Meter { level: MeterLevel; warn: boolean; percent: boolean; color: string }`;
    - `Item.meter?: Meter`.
  - Constants: `METER_LABEL_SIZE = 28`; `LEVEL_HELP`; `WARN = { ok, high, full }`.
  - Functions:
    - `defaultMeter(): Meter`;
    - `meterLabel(content: string, fontSize?: number): TextProps`;
    - `levelAt(level, time, length): number`;
    - `warnColor(value): string`;
    - `parseLevel(value: unknown): MeterLevel | { error: string }`;
    - `levelText(level): string | string[]`;
    - `sameLevel(a, b): boolean`;
    - `toSteps(level): MeterLevel`;
    - `toSmooth(level): MeterLevel`.
  - `createItem('meter', …)`.

- [ ] **Step 1: Write the failing tests**

Create `src/model/meter.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { LEVEL_HELP, levelAt, levelText, parseLevel, sameLevel, toSmooth, toSteps, warnColor } from './meter';

describe('levelAt', () => {
  it('fills smoothly over the settled length', () => {
    const level = { from: 0, to: 90 };
    expect(levelAt(level, 0, 4)).toBe(0);
    expect(levelAt(level, 2, 4)).toBeCloseTo(45);
    expect(levelAt(level, 4, 4)).toBe(90);
    expect(levelAt(level, 9, 4)).toBe(90);
  });

  it('fills over its own time when given one', () => {
    expect(levelAt({ from: 20, to: 60, over: 2 }, 1, 10)).toBeCloseTo(40);
    expect(levelAt({ from: 20, to: 60, over: 2 }, 3, 10)).toBe(60);
  });

  it('holds the start value while appearing', () => {
    expect(levelAt({ from: 30, to: 90 }, -0.4, 4)).toBe(30);
    expect(levelAt({ steps: [[0, 10], [2, 50]] }, -1, 4)).toBe(10);
  });

  it('fills at once when there is no time to fill', () => {
    expect(levelAt({ from: 0, to: 80 }, 0, 0)).toBe(80);
    expect(levelAt({ from: 0, to: 80 }, 0, -1)).toBe(80);
  });

  it('eases between steps from an implicit empty start and holds the last', () => {
    const level = { steps: [[2, 40], [4, 100]] as [number, number][] };
    expect(levelAt(level, 0, 9)).toBe(0);
    expect(levelAt(level, 1, 9)).toBeCloseTo(20);
    expect(levelAt(level, 2, 9)).toBe(40);
    expect(levelAt(level, 3, 9)).toBeCloseTo(70);
    expect(levelAt(level, 8, 9)).toBe(100);
  });
});

describe('warnColor', () => {
  it('goes green, amber at 70, red at 90', () => {
    expect(warnColor(0)).toBe('#22c55e');
    expect(warnColor(69.9)).toBe('#22c55e');
    expect(warnColor(70)).toBe('#f5a524');
    expect(warnColor(89.9)).toBe('#f5a524');
    expect(warnColor(90)).toBe('#ef4444');
  });
});

describe('parseLevel and levelText', () => {
  it.each([
    [72, { from: 72, to: 72 }],
    ['72%', { from: 72, to: 72 }],
    ['0% -> 90%', { from: 0, to: 90 }],
    ['0 -> 90', { from: 0, to: 90 }],
    ['10% -> 95% 4s', { from: 10, to: 95, over: 4 }],
    [['1s 20%', '3s 55%'], { steps: [[1, 20], [3, 55]] }],
    [[[1, 20], [3, 55]], { steps: [[1, 20], [3, 55]] }],
    ['1s 20%, 3.5s 55%', { steps: [[1, 20], [3.5, 55]] }],
  ])('reads %j', (value, level) => {
    expect(parseLevel(value)).toEqual(level);
  });

  it.each([
    [{ from: 72, to: 72 }, '72%'],
    [{ from: 0, to: 90 }, '0% -> 90%'],
    [{ from: 10, to: 95, over: 4 }, '10% -> 95% 4s'],
    [{ steps: [[1, 20], [3, 55]] as [number, number][] }, ['1s 20%', '3s 55%']],
  ])('writes %j back as %j', (level, text) => {
    expect(levelText(level)).toEqual(text);
    expect(parseLevel(text)).toEqual(level);
  });

  it('explains what it expects', () => {
    expect(parseLevel('lots')).toEqual({ error: `${LEVEL_HELP}, got "lots"` });
    expect(parseLevel('0% -> 120%')).toEqual({ error: 'levels must be between 0% and 100%' });
    expect(parseLevel('0% -> 90% 0s')).toEqual({ error: 'the fill time must be more than 0s' });
    expect(parseLevel(['3s 20%', '1s 50%'])).toEqual({ error: 'step times must increase' });
    expect(parseLevel([])).toEqual({ error: 'use 1 to 20 steps' });
    expect(parseLevel(['1s 20%', 'soon'])).toEqual({ error: `${LEVEL_HELP}, got "soon"` });
  });
});

describe('sameLevel, toSteps and toSmooth', () => {
  it('compares levels with a little slack', () => {
    expect(sameLevel({ from: 0, to: 90 }, { from: 0, to: 90.001 })).toBe(true);
    expect(sameLevel({ from: 0, to: 90 }, { from: 0, to: 90, over: 2 })).toBe(false);
    expect(sameLevel({ steps: [[1, 20]] }, { steps: [[1, 20]] })).toBe(true);
    expect(sameLevel({ steps: [[1, 20]] }, { from: 0, to: 20 })).toBe(false);
  });

  it('switches between smooth and steps keeping the values', () => {
    expect(toSteps({ from: 10, to: 90, over: 4 })).toEqual({ steps: [[0, 10], [4, 90]] });
    expect(toSteps({ from: 10, to: 90 })).toEqual({ steps: [[0, 10], [3, 90]] });
    expect(toSmooth({ steps: [[1, 20], [5, 95]] })).toEqual({ from: 0, to: 95, over: 5 });
    expect(toSmooth({ steps: [[0, 30], [2, 60]] })).toEqual({ from: 30, to: 60, over: 2 });
    expect(toSteps({ steps: [[1, 20]] })).toEqual({ steps: [[1, 20]] });
    expect(toSmooth({ from: 1, to: 2 })).toEqual({ from: 1, to: 2 });
  });
});
```

Append to `src/model/createItem.test.ts`, matching its existing `create` helper (read the file first and adapt the call):
```ts
  it('creates a meter with a label, a level and the accent bar', () => {
    const meter = createItem('meter', { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [] });
    expect(meter).toMatchObject({ id: 'meter1', type: 'meter', width: 560, height: 96, x: 260, y: 912 });
    expect(meter.text).toMatchObject({ content: 'Memory', fontSize: 28, fontWeight: 500 });
    expect(meter.meter).toEqual({ level: { from: 0, to: 100 }, warn: false, percent: true, color: '#f5a524' });
    expect(meter.style).toMatchObject({ fill: '#161618', stroke: '#2c2c31', strokeWidth: 2 });
  });
```

Append to `src/store/persistence.test.ts`:
```ts
  it('round-trips meters and flowing arrows', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    const meter = createItem('meter', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [meter] });
    project.items.push(
      { ...meter, meter: { ...meter.meter!, level: { steps: [[1, 20], [3, 80]] } } },
      { ...arrow, link: { ...arrow.link!, flow: { dots: 8, speed: 360, color: '#f5a524' } } },
    );
    saveProject(project, storage);
    expect(loadProject(storage)).toEqual(project);
  });

  it('rejects a meter without its level, and a broken flow', () => {
    const storage = memoryStorage();
    const meter = createItem('meter', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...defaultProject(), items: [{ ...meter, meter: { ...meter.meter, level: 'full' } }] }));
    expect(loadProject(storage)).toBeNull();
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...defaultProject(), items: [{ ...arrow, link: { ...arrow.link, flow: { dots: 'many' } } }] }));
    expect(loadProject(storage)).toBeNull();
  });
```

- [ ] **Step 2: Run the tests to make sure they fail**

Run: `node node_modules/vitest/vitest.mjs run src/model src/store/persistence.test.ts; rm -rf .vitest`
Expected: FAIL. `./meter` is missing, and `createItem('meter')` and the persistence checks fail.

- [ ] **Step 3: Implement**

`src/model/types.ts`:
- `export type ItemType = 'rect' | 'circle' | 'line' | 'arrow' | 'text' | 'icon' | 'meter';`
- Add:
```ts
/** How full a meter is over time: smooth from one percentage to another, or steps that ease between values. */
export type MeterLevel = { from: number; to: number; over?: number } | { steps: [number, number][] };

/** A labelled bar that fills up: the level, warning colours, the live percentage and the bar colour. */
export interface Meter {
  level: MeterLevel;
  warn: boolean;
  percent: boolean;
  color: string;
}
```
- Add `/** Required for 'meter'. */ meter?: Meter;` to `Item`, after `icon`.

`src/model/defaults.ts`:
- `inAnimsFor` is unchanged, since meters use `COMMON_ANIMS`.
- Add `export const WARN_COLORS = { ok: '#22c55e', high: '#f5a524', full: '#ef4444' };`.

Create `src/model/meter.ts`:
```ts
import type { Meter, MeterLevel, TextProps } from './types';
import { PALETTE, WARN_COLORS } from './defaults';
import { clamp, round2 } from './math';
import { ease } from '../engine/easing';
import { defaultLabel } from './createItem';

export const METER_LABEL_SIZE = 28;
export const MAX_STEPS = 20;
export const LEVEL_HELP = 'use a level like 0% -> 90%, 0% -> 90% 4s, 72%, or steps like [1s 20%, 3s 55%]';

export const defaultMeter = (): Meter => ({ level: { from: 0, to: 100 }, warn: false, percent: true, color: PALETTE.accent });

export const meterLabel = (content: string, fontSize = METER_LABEL_SIZE): TextProps => ({ ...defaultLabel(), content, fontSize });

/** Green, then amber from 70 %, then red from 90 %. */
export const warnColor = (value: number): string => (value >= 90 ? WARN_COLORS.full : value >= 70 ? WARN_COLORS.high : WARN_COLORS.ok);

/** How full (0–100) `time` seconds after the meter finished appearing; `length` is how long it then stays fully on screen. */
export function levelAt(level: MeterLevel, time: number, length: number): number {
  const t = Math.max(0, time);
  if ('steps' in level) {
    const steps: [number, number][] = level.steps.length && level.steps[0][0] > 0 ? [[0, 0], ...level.steps] : level.steps;
    if (!steps.length) return 0;
    if (t <= steps[0][0]) return steps[0][1];
    for (let i = 1; i < steps.length; i++) {
      const [t0, v0] = steps[i - 1];
      const [t1, v1] = steps[i];
      if (t <= t1) return v0 + (v1 - v0) * ease('easeInOut', (t - t0) / (t1 - t0));
    }
    return steps[steps.length - 1][1];
  }
  const span = level.over ?? length;
  if (span <= 0) return level.to;
  return level.from + (level.to - level.from) * ease('easeInOut', clamp(t / span, 0, 1));
}

const NUMBER = String.raw`(\d*\.?\d+)`;
const SMOOTH = new RegExp(String.raw`^\s*${NUMBER}\s*%?\s*(?:->|→)\s*${NUMBER}\s*%?(?:\s+${NUMBER}\s*s)?\s*$`);
const CONSTANT = new RegExp(String.raw`^\s*${NUMBER}\s*%?\s*$`);
const STEP = new RegExp(String.raw`^\s*${NUMBER}\s*s\s+${NUMBER}\s*%?\s*$`);

const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const shape = (value: unknown) => ({ error: `${LEVEL_HELP}, got ${JSON.stringify(value)}` });
const outOfRange = (...values: number[]) => values.some((v) => v < 0 || v > 100);
const RANGE = { error: 'levels must be between 0% and 100%' };

function smooth(from: number, to: number, over?: number): MeterLevel | { error: string } {
  if (outOfRange(from, to)) return RANGE;
  if (over !== undefined && over <= 0) return { error: 'the fill time must be more than 0s' };
  return over === undefined ? { from, to } : { from, to, over };
}

function steps(items: unknown[]): MeterLevel | { error: string } {
  if (items.length < 1 || items.length > MAX_STEPS) return { error: `use 1 to ${MAX_STEPS} steps` };
  const out: [number, number][] = [];
  for (const item of items) {
    let step: [number, number] | undefined;
    if (Array.isArray(item) && item.length === 2 && item.every(isNum)) step = [item[0], item[1]];
    const match = typeof item === 'string' ? STEP.exec(item) : null;
    if (match) step = [Number(match[1]), Number(match[2])];
    if (!step) return shape(typeof item === 'string' ? item.trim() : item);
    if (outOfRange(step[1])) return RANGE;
    if (out.length && step[0] <= out[out.length - 1][0]) return { error: 'step times must increase' };
    out.push(step);
  }
  return { steps: out };
}

/** Reads a level from scene code or the Properties panel. */
export function parseLevel(value: unknown): MeterLevel | { error: string } {
  if (isNum(value)) return smooth(value, value);
  if (Array.isArray(value)) return steps(value);
  if (typeof value !== 'string') return shape(value);
  const match = SMOOTH.exec(value);
  if (match) return smooth(Number(match[1]), Number(match[2]), match[3] === undefined ? undefined : Number(match[3]));
  const constant = CONSTANT.exec(value);
  if (constant) return smooth(Number(constant[1]), Number(constant[1]));
  if (/\ds\s/.test(value)) return steps(value.split(','));
  return shape(value);
}

/** A level as scene code writes it. */
export function levelText(level: MeterLevel): string | string[] {
  if ('steps' in level) return level.steps.map(([t, v]) => `${round2(t)}s ${round2(v)}%`);
  if (level.from === level.to && level.over === undefined) return `${round2(level.to)}%`;
  return `${round2(level.from)}% -> ${round2(level.to)}%${level.over === undefined ? '' : ` ${round2(level.over)}s`}`;
}

const near = (a: number, b: number) => Math.abs(a - b) <= 0.005;

export function sameLevel(a: MeterLevel, b: MeterLevel): boolean {
  if ('steps' in a || 'steps' in b) {
    if (!('steps' in a) || !('steps' in b) || a.steps.length !== b.steps.length) return false;
    return a.steps.every(([t, v], i) => near(t, b.steps[i][0]) && near(v, b.steps[i][1]));
  }
  if ((a.over === undefined) !== (b.over === undefined)) return false;
  return near(a.from, b.from) && near(a.to, b.to) && (a.over === undefined || near(a.over, b.over!));
}

/** The same fill as steps (a smooth level without its own time spans 3 s). */
export function toSteps(level: MeterLevel): MeterLevel {
  if ('steps' in level) return level;
  return { steps: [[0, level.from], [level.over ?? 3, level.to]] };
}

/** The same fill as a smooth level, from the first value (or empty) to the last, over the steps' time. */
export function toSmooth(level: MeterLevel): MeterLevel {
  if (!('steps' in level)) return level;
  const first = level.steps[0];
  const last = level.steps[level.steps.length - 1];
  return { from: first[0] === 0 ? first[1] : 0, to: last[1], over: last[0] };
}
```

If importing `defaultLabel` from `createItem` creates an import cycle (`createItem` → `meter` → `createItem`), move `meterLabel` and `defaultMeter` into `createItem.ts` and re-export them from `meter.ts`. Either way, both modules must export the names listed under Interfaces.

`src/model/createItem.ts`:
- `SIZES.meter = [560, 96]`.
- Meters get the shape style: `const isShape = type === 'rect' || type === 'circle' || type === 'meter';` (fill card, stroke cardStroke, width 2). The corner radius stays 0 for meters.
- After the icon branch, add:
```ts
if (type === 'meter') {
  item.text = meterLabel('Memory');
  item.meter = defaultMeter();
}
```
- `src/model/ids.ts`: `BASES.meter = 'meter'`.
- `src/ui/typeIcons.ts`: `meter: 'gauge'`.
- `src/scene/format.ts`:
  - `KINDS` adds `'meter'`;
  - `KIND_TYPE.meter = 'meter'` and `TYPE_KIND.meter = 'meter'`;
  - `KEYS_FOR.meter = ['meter', ...COMMON, ...PLACED, 'size', 'fill', 'border', 'borderWidth', 'color', 'fontSize', 'level', 'warn', 'percent']`.
  - The reader needs a `readKindValue` case so a meter item doesn't crash the switch. Add `case 'meter':` to the `box`/`circle` label case now; Task 4 finishes the rest.

`src/store/persistence.ts`:
- `ITEM_TYPES` adds `'meter'`.
- Add:
```ts
const isPair = (value: unknown) => Array.isArray(value) && value.length === 2 && value.every(isNumber);
function isMeterLevel(value: unknown): boolean {
  if (!isObject(value)) return false;
  if ('steps' in value) return Array.isArray(value.steps) && value.steps.length > 0 && value.steps.every(isPair);
  return isNumber(value.from) && isNumber(value.to) && (value.over === undefined || isNumber(value.over));
}
const isMeter = (value: unknown) =>
  isObject(value) && isMeterLevel(value.level) && typeof value.warn === 'boolean' && typeof value.percent === 'boolean' && isString(value.color);
const isFlow = (value: unknown) => isObject(value) && isNumber(value.dots) && isNumber(value.speed) && isString(value.color);
```
- `isLink` adds `&& (value.flow === undefined || isFlow(value.flow))`.
- `isItemLike` adds `&& (value.type !== 'meter' || isMeter(value.meter))`.

- [ ] **Step 4: Run the tests to make sure they pass**

Run: `node node_modules/vitest/vitest.mjs run; rm -rf .vitest` and `node_modules/.bin/tsc --noEmit -p .`
Expected: all green. If `tsc` reports non-exhaustive `switch`es over `ItemType` or `Kind`, add the `meter` case next to `rect`, or ruling-wise leave a `default` with no output. Ledger any such ruling.

- [ ] **Step 5: Commit**

```bash
git add src/model src/ui/typeIcons.ts src/store/persistence.ts src/store/persistence.test.ts src/scene/format.ts src/scene/read.ts
git commit -m "feat: meter model: levels over time, warning colours, parsing and saving"
```

---

### Task 3: Drawing flows and meters

**Files:**
- Modify: `src/render/describe.ts`, `src/render/describe.test.ts`

**Interfaces:**
- **Consumes:**
  - from Task 1: `flowDots`, `settledTime`, `settledLength`, `Link.flow`, `newFlow`;
  - from Task 2: `levelAt`, `warnColor`, `METER_LABEL_SIZE`, `createItem('meter')`.
- **Produces:**
  - `describeItem` draws flow dots (`Ellipse` nodes) between the line and its label chip;
  - meters draw as `[label Text?, percent Text?, track Rect, bar Rect?]`.

- [ ] **Step 1: Write the failing tests**

Append inside `describe('describeItem lines and arrows', …)` in `src/render/describe.test.ts`:
```ts
  it('draws glowing flow dots along the path once it has drawn in, under the label', () => {
    const flowing = arrow({ flow: { dots: 4, speed: 100, color: '#22c55e' } }, { text: linkLabel('HTTPS'), start: 0, animIn: { type: 'draw', duration: 0.5, easing: 'easeOut' } });
    const settled = describeItem(flowing, { ...REST, age: 1.5 }, linked).children;
    const dots = settled.filter((n) => n.kind === 'Ellipse');
    expect(dots.length).toBeGreaterThan(0);
    expect(settled[0].kind).toBe('Arrow');
    expect(settled.slice(-2).map((n) => n.kind)).toEqual(['Rect', 'Text']);
    expect(dots[0].config).toMatchObject({ fill: '#22c55e', radiusX: 6, radiusY: 6, shadowColor: '#22c55e', shadowBlur: 15, shadowOpacity: 0.9 });
    for (const dot of dots) expect(dot.config.y).toBeCloseTo(25);
    expect(describeItem(flowing, { ...REST, age: 0.3, drawProgress: 0.6 }, linked).children.some((n) => n.kind === 'Ellipse')).toBe(false);
  });
```

Add a new block:
```ts
describe('describeItem meters', () => {
  const meter = (over: Partial<Item> = {}) => make('meter', { start: 0, end: 10, animIn: { type: 'none', duration: 0, easing: 'easeOut' }, animOut: { type: 'none', duration: 0, easing: 'easeOut' }, ...over });
  const at = (item: Item, age: number) => describeItem(item, { ...REST, age }, ctx()).children;

  it('shows the label, the live percentage, the track and the bar', () => {
    const nodes = at(meter(), 5);
    expect(nodes.map((n) => n.kind)).toEqual(['Text', 'Text', 'Rect', 'Rect']);
    expect(nodes[0].config).toMatchObject({ text: 'Memory', align: 'left', x: 0, y: 0, width: 560, height: 35 });
    expect(nodes[1].config).toMatchObject({ text: '50%', align: 'right', fontStyle: '600' });
    expect(nodes[2].config).toMatchObject({ x: 0, y: 47, width: 560, height: 49, fill: '#161618', stroke: '#2c2c31', cornerRadius: 24.5 });
    expect(nodes[3].config).toMatchObject({ x: 4, y: 51, height: 41, fill: '#f5a524' });
    expect(nodes[3].config.width).toBeCloseTo(276);
  });

  it('draws no bar when empty and a full bar inside the track at 100%', () => {
    expect(at(meter(), 0).map((n) => n.kind)).toEqual(['Text', 'Text', 'Rect']);
    const full = at(meter(), 10)[3].config;
    expect(full).toMatchObject({ x: 4, width: 552 });
  });

  it('keeps the bar a capsule when it is short', () => {
    const bar = at(meter({ meter: { level: { from: 2, to: 2 }, warn: false, percent: true, color: '#f5a524' } }), 1)[3].config;
    expect(bar.cornerRadius).toBeCloseTo((bar.width as number) / 2);
  });

  it('uses warning colours when asked', () => {
    const warned = meter({ meter: { level: { from: 0, to: 100 }, warn: true, percent: true, color: '#38bdf8' } });
    expect(at(warned, 2)[3].config.fill).toBe('#22c55e');
    expect(at(warned, 6.5)[3].config.fill).toBe('#f5a524');
    expect(at(warned, 9.6)[3].config.fill).toBe('#ef4444');
  });

  it('fills a tall meter from the bottom, with the label and percentage stacked on top', () => {
    const tall = meter({ width: 80, height: 400 });
    const nodes = at(tall, 5);
    expect(nodes.map((n) => n.kind)).toEqual(['Text', 'Text', 'Rect', 'Rect']);
    expect(nodes[0].config).toMatchObject({ align: 'center', y: 0 });
    expect(nodes[1].config).toMatchObject({ align: 'center', y: 35 });
    const track = nodes[2].config;
    const bar = nodes[3].config;
    expect(track).toMatchObject({ y: 82, height: 318, cornerRadius: 40 });
    expect((bar.y as number) + (bar.height as number)).toBeCloseTo(396);
    expect(bar.height).toBeCloseTo(155);
  });

  it('drops the header when there is no label and no percentage', () => {
    const bare = meter({ text: undefined, meter: { level: { from: 50, to: 50 }, warn: false, percent: false, color: '#f5a524' } });
    const nodes = at(bare, 1);
    expect(nodes.map((n) => n.kind)).toEqual(['Rect', 'Rect']);
    expect(nodes[0].config).toMatchObject({ y: 0, height: 96 });
  });

  it('never draws outside a tiny meter', () => {
    for (const node of at(meter({ width: 6, height: 4 }), 10)) {
      expect(node.config.width as number).toBeGreaterThanOrEqual(0);
      expect(node.config.height as number).toBeGreaterThanOrEqual(0);
      if (node.config.cornerRadius !== undefined) expect(node.config.cornerRadius as number).toBeGreaterThanOrEqual(0);
    }
  });
});
```

These expectations follow the spec's numbers: header row 35 = 28 × 1.25; track y = 35 + 12 = 47, height 96 − 47 = 49; inset 4. At age 5 of a 10 s settled meter, the eased level is 50 %.

For the tall meter: two rows give 70 + 12 = 82, so the track is 400 − 82 = 318 tall and the bar area is 310. Half of that is 155, with the bottom at 82 + 4 + 310 = 396.

`Text` nodes must carry `height: 35`. The second expectation for a tiny meter is that the track is at least 8 tall even past the box. The spec allows that, so the test only checks for non-negative values.

- [ ] **Step 2: Run the tests to make sure they fail**

Run: `node node_modules/vitest/vitest.mjs run src/render/describe.test.ts; rm -rf .vitest`
Expected: FAIL. There are no Ellipse dots, and meters produce no children.

- [ ] **Step 3: Implement** in `src/render/describe.ts`

- Imports: `flowDots` from `./flow`; `phaseDurations`, `settledLength`, `settledTime` from `../engine/resolveItem` (`Resolved` is already imported as a type); `levelAt`, `warnColor`, `METER_LABEL_SIZE` from `../model/meter`; `PALETTE` from `../model/defaults`.
- In `describeLink`, after pushing the line node and before the label:
```ts
  if (link.flow) {
    const radius = Math.max(4, item.style.strokeWidth * 1.5);
    for (const dot of flowDots(path, link.flow, settledTime(item, r), `${item.id}:${link.flow.dots}`, radius)) {
      children.push({
        kind: 'Ellipse',
        config: { x: dot.point[0], y: dot.point[1], radiusX: radius, radiusY: radius, fill: link.flow.color, opacity: dot.opacity, shadowColor: link.flow.color, shadowBlur: radius * 2.5, shadowOpacity: 0.9 },
      });
    }
  }
```
- Add the meter layout:
```ts
const METER_GAP = 12;
const METER_INSET = 4;

/** Label and live percentage on top, then a capsule track with the bar filling it (from the bottom when tall). */
function meterNodes(item: Item, r: Resolved): NodeDesc[] {
  const meter = item.meter;
  if (!meter) return [];
  const w = Math.max(0, item.width);
  const h = Math.max(0, item.height);
  const value = clamp(levelAt(meter.level, settledTime(item, r), settledLength(item)), 0, 100);
  const label = item.text?.content ? item.text : undefined;
  const fontSize = item.text?.fontSize ?? METER_LABEL_SIZE;
  const color = item.text?.color ?? PALETTE.text;
  const row = fontSize * 1.25;
  const vertical = h > w;
  const text = (content: string, y: number, align: 'left' | 'right' | 'center', weight: number): NodeDesc => ({
    kind: 'Text',
    config: { x: 0, y, width: w, height: row, text: content, fontSize, fontFamily: FONT_FAMILY, fontStyle: String(weight), fill: color, align, verticalAlign: 'middle', wrap: 'none' },
  });
  const nodes: NodeDesc[] = [];
  let rows = 0;
  if (vertical) {
    if (label) nodes.push(text(label.content, row * rows++, 'center', label.fontWeight));
    if (meter.percent) nodes.push(text(`${Math.round(value)}%`, row * rows++, 'center', 600));
  } else {
    if (label) nodes.push(text(label.content, 0, 'left', label.fontWeight));
    if (meter.percent) nodes.push(text(`${Math.round(value)}%`, 0, 'right', 600));
    rows = label || meter.percent ? 1 : 0;
  }
  const trackY = rows ? rows * row + METER_GAP : 0;
  const trackH = Math.max(8, h - trackY);
  const { fill, stroke, strokeWidth } = item.style;
  nodes.push({ kind: 'Rect', config: { x: 0, y: trackY, width: w, height: trackH, fill, stroke, strokeWidth, cornerRadius: Math.min(w, trackH) / 2 } });
  const innerW = Math.max(0, w - 2 * METER_INSET);
  const innerH = Math.max(0, trackH - 2 * METER_INSET);
  const barColor = meter.warn ? warnColor(value) : meter.color;
  const length = ((vertical ? innerH : innerW) * value) / 100;
  if (length >= 0.5) {
    const bar = vertical
      ? { x: METER_INSET, y: trackY + METER_INSET + innerH - length, width: innerW, height: length }
      : { x: METER_INSET, y: trackY + METER_INSET, width: length, height: innerH };
    nodes.push({ kind: 'Rect', config: { ...bar, fill: barColor, cornerRadius: Math.min(bar.width, bar.height) / 2 } });
  }
  return nodes;
}
```
- In `describeItem`'s switch, add `case 'meter': children.push(...meterNodes(item, r)); break;`.

- [ ] **Step 4: Run the tests to make sure they pass**

Run: `node node_modules/vitest/vitest.mjs run; rm -rf .vitest` and `node_modules/.bin/tsc --noEmit -p .`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add src/render/describe.ts src/render/describe.test.ts
git commit -m "feat: draw glowing flow dots on lines and arrows, and the meter bar"
```

---

### Task 4: Scene code for flows and meters

**Files:**
- Modify: `src/scene/format.ts`, `src/scene/read.ts`, `src/scene/resolve.ts`, `src/scene/serialize.ts`, `src/scene/compare.ts`, `src/scene/patch.ts`
- Test: `src/scene/read.test.ts`, `src/scene/resolve.test.ts`, `src/scene/serialize.test.ts`, `src/scene/compare.test.ts`, `src/scene/patch.test.ts`

**Interfaces:**
- **Consumes:** `parseLevel`, `levelText`, `sameLevel`, `METER_LABEL_SIZE`, `meterLabel`, `defaultMeter` (Task 2); `FLOW_SPEED`, `newFlow`, `PALETTE.accent` (Task 1).
- **Produces:** `SceneItem.flow/flowSpeed/flowColor/level/warn/percent`, plus scene round trips for both features.

- [ ] **Step 1: Write the failing tests**

`src/scene/read.test.ts` (append):
```ts
describe('readScene: flows and meters', () => {
  it('reads a flowing arrow', () => {
    expect(item({ arrow: 'a -> b', flow: 8, flowSpeed: 300, flowColor: '#38BDF8' })).toMatchObject({ flow: 8, flowSpeed: 300, flowColor: '#38bdf8' });
  });

  it('rejects odd flows', () => {
    expect(messages({ items: [{ arrow: 'a -> b', flow: 2.5 }] })[0]).toContain('whole number');
    expect(messages({ items: [{ arrow: 'a -> b', flow: 80 }] })[0]).toContain('between 0 and 50');
    expect(messages({ items: [{ arrow: 'a -> b', flowSpeed: 300 }] })[0]).toBe('flowSpeed only works with flow');
    expect(messages({ items: [{ box: 'a', flow: 3 }] })[0]).toContain(`doesn't apply to box items`);
  });

  it('reads a meter with its level and switches', () => {
    expect(item({ meter: 'RAM', level: '0% -> 90% 4s', warn: true, percent: false, color: '#38bdf8' })).toMatchObject({
      kind: 'meter',
      label: 'RAM',
      level: { from: 0, to: 90, over: 4 },
      warn: true,
      percent: false,
      color: '#38bdf8',
    });
    expect(item({ meter: '' }).label).toBeNull();
    expect(item({ meter: 'RAM', level: ['1s 20%', '3s 55%'] }).level).toEqual({ steps: [[1, 20], [3, 55]] });
  });

  it('explains a bad level or switch', () => {
    expect(messages({ items: [{ meter: 'RAM', level: 'lots' }] })[0]).toContain('use a level like 0% -> 90%');
    expect(messages({ items: [{ meter: 'RAM', warn: 'yes' }] })[0]).toContain('expected true or false');
    expect(messages({ items: [{ meter: 'RAM', level: 50, radius: 4 }] })[0]).toContain(`doesn't apply to meter items`);
  });
});
```

`src/scene/resolve.test.ts` (append, reusing its `load` helper):
```ts
describe('resolveScene: flows and meters', () => {
  it('builds flows with defaults', () => {
    const { project } = load('items:\n  - id: a\n    box: a\n  - id: b\n    box: b\n    at: [540, 1500]\n  - arrow: a -> b\n    flow: 6\n');
    expect(project!.items[2].link!.flow).toEqual({ dots: 6, speed: 360, color: '#f5a524' });
    const off = load('items:\n  - id: a\n    box: a\n  - id: b\n    box: b\n    at: [540, 1500]\n  - arrow: a -> b\n    flow: 0\n');
    expect(off.project!.items[2].link!.flow).toBeUndefined();
  });

  it('builds a meter: label, level, bar colour, track style', () => {
    const { project, problems } = load('items:\n  - id: ram\n    meter: RAM\n    level: 72%\n    color: "#38bdf8"\n    fill: "#000000"\n    fontSize: 32\n');
    expect(problems).toEqual([]);
    const ram = project!.items[0];
    expect(ram).toMatchObject({ type: 'meter', width: 560, height: 96, x: 260, y: 912 });
    expect(ram.text).toMatchObject({ content: 'RAM', fontSize: 32, color: '#f4f4f5' });
    expect(ram.meter).toEqual({ level: { from: 72, to: 72 }, warn: false, percent: true, color: '#38bdf8' });
    expect(ram.style.fill).toBe('#000000');
    expect(load('items:\n  - meter: ""\n').project!.items[0].text).toBeUndefined();
  });

  it('places items next to a meter and connects arrows to it', () => {
    const { problems } = load('items:\n  - id: ram\n    meter: RAM\n  - id: note\n    text: full\n    below: ram\n  - arrow: note -> ram\n');
    expect(problems).toEqual([]);
  });
});
```
If `resolve.test.ts`'s `load` takes different arguments, adapt the calls; the assertions stay.

`src/scene/serialize.test.ts`: in `richProject()`, before `return project;`, add
```ts
  add('meter', { meter: { level: { steps: [[1, 20], [3, 80]] }, warn: true, percent: false, color: '#38bdf8' }, text: { ...defaultLabel(), content: 'RAM', fontSize: 32 } });
  add('arrow', { link: { from: { item: box.id }, to: { point: [900, 1500] }, route: 'elbow', dash: false, heads: 'end', flow: { dots: 12, speed: 500, color: '#22c55e' } } });
```
Use `meterLabel('RAM', 32)` instead of `{ ...defaultLabel(), content: 'RAM', fontSize: 32 }` if the label defaults differ. Then add to `writes compact, readable code`:
```ts
    expect(text).toContain('meter: RAM');
    expect(text).toContain('level: ["1s 20%", "3s 80%"]');
    expect(text).toContain('warn: true');
    expect(text).toContain('percent: false');
    expect(text).toContain('color: "#38bdf8"');
    expect(text).toContain('flow: 12');
    expect(text).toContain('flowSpeed: 500');
    expect(text).toContain('flowColor: "#22c55e"');
```
And add:
```ts
  it('writes a default meter and flow briefly', () => {
    const meter = createItem('meter', { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [] });
    const arrow = createItem('arrow', { center: { x: 540, y: 1400 }, time: 0, projectDuration: 10, existing: [meter] });
    const text = serializeProject({ ...defaultProject(), items: [meter, { ...arrow, link: { ...arrow.link!, flow: { dots: 5, speed: 360, color: '#f5a524' } } }] });
    expect(text).toContain('meter: Memory');
    expect(text).toContain('level: 0% -> 100%');
    expect(text).not.toMatch(/warn|percent|flowSpeed|flowColor|size: \[|fontSize/);
    expect(text).toContain('flow: 5');
  });
```
If YAML prints the steps unquoted (`[1s 20%, 3s 80%]`), assert that form instead. Either reads back the same. Ledger which one it was.

`src/scene/compare.test.ts` (append, adapting to its helpers):
```ts
  it('notices flow and meter changes', () => {
    const arrow = createItem('arrow', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    const flowing = { ...arrow, link: { ...arrow.link!, flow: { dots: 4, speed: 360, color: '#f5a524' } } };
    expect(sameItem(arrow, flowing)).toBe(false);
    expect(sameItem(flowing, { ...flowing, link: { ...flowing.link, flow: { dots: 5, speed: 360, color: '#f5a524' } } })).toBe(false);
    const meter = createItem('meter', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    expect(sameItem(meter, { ...meter, meter: { ...meter.meter!, warn: true } })).toBe(false);
    expect(sameItem(meter, { ...meter, meter: { ...meter.meter!, level: { from: 0, to: 100.001 } } })).toBe(true);
  });
```

`src/scene/patch.test.ts` (append inside `describe('patchScene', …)`):
```ts
  it('writes flow changes and removes them again', () => {
    const on = patched(edit(load(SCENE), 'arrow1', (item) => ({ ...item, link: { ...item.link!, flow: { dots: 8, speed: 360, color: '#f5a524' } } })));
    expect(on).toContain('flow: 8');
    expect(on).not.toContain('flowSpeed');
    expect(on).toContain('# main store');
    const faster = patched(edit(load(on), 'arrow1', (item) => ({ ...item, link: { ...item.link!, flow: { ...item.link!.flow!, speed: 600, color: '#22c55e' } } })), on);
    expect(faster).toContain('flowSpeed: 600');
    expect(faster).toContain('flowColor: "#22c55e"');
    const off = patched(edit(load(faster), 'arrow1', (item) => ({ ...item, link: { ...item.link!, flow: undefined } })), faster);
    expect(off).not.toMatch(/flow/);
  });

  it('writes meter changes and keeps comments', () => {
    const text = 'items:\n  - id: ram # memory\n    meter: RAM\n    level: 0% -> 90% # fills up\n';
    const out = patched(
      edit(load(text), 'ram', (item) => ({ ...item, meter: { ...item.meter!, level: { from: 0, to: 95, over: 4 }, warn: true, percent: false, color: '#38bdf8' }, text: { ...item.text!, content: 'Heap', fontSize: 34 } })),
      text,
    );
    expect(out).toContain('level: 0% -> 95% 4s # fills up');
    expect(out).toContain('id: ram # memory');
    expect(out).toContain('meter: Heap');
    expect(out).toContain('warn: true');
    expect(out).toContain('percent: false');
    expect(out).toContain('color: "#38bdf8"');
    expect(out).toContain('fontSize: 34');
    const back = patched(edit(load(out), 'ram', (item) => ({ ...item, meter: { ...item.meter!, warn: false, percent: true, color: '#f5a524' } })), out);
    expect(back).not.toMatch(/warn|percent|color/);
  });
```

- [ ] **Step 2: Run the tests to make sure they fail**

Run: `node node_modules/vitest/vitest.mjs run src/scene; rm -rf .vitest`
Expected: FAIL. The keys are unknown, there's no meter build or serialize, and patch writes nothing.

- [ ] **Step 3: Implement**

`format.ts`:
- `SceneItem` adds `flow?: number; flowSpeed?: number; flowColor?: string; level?: MeterLevel; warn?: boolean; percent?: boolean;`, importing `MeterLevel`.
- The line and arrow `KEYS_FOR` add `'flow', 'flowSpeed', 'flowColor'`.

`read.ts`:
- Add to `Reader`:
```ts
  bool(value: unknown, path: Path): boolean | undefined {
    return typeof value === 'boolean' ? value : this.fail(path, `expected true or false, got ${show(value)}`);
  }
```
- In `readItem`, after the line keys:
```ts
  if (raw.flow !== undefined) {
    const dots = r.number(raw.flow, at('flow'), 0, 50);
    if (dots !== undefined && !Number.isInteger(dots)) r.fail(at('flow'), 'flow is a whole number of dots, 0–50');
    else item.flow = dots;
  }
  for (const key of ['flowSpeed', 'flowColor'] as const) {
    if (raw[key] !== undefined && raw.flow === undefined) r.fail(at(key), `${key} only works with flow`);
  }
  if (raw.flowSpeed !== undefined && raw.flow !== undefined) item.flowSpeed = r.number(raw.flowSpeed, at('flowSpeed'), 40, 2000);
  if (raw.flowColor !== undefined && raw.flow !== undefined) item.flowColor = r.color(raw.flowColor, at('flowColor'));
  if (raw.level !== undefined) {
    const level = parseLevel(raw.level);
    if ('error' in level) r.fail(at('level'), level.error);
    else item.level = level;
  }
  if (raw.warn !== undefined) item.warn = r.bool(raw.warn, at('warn'));
  if (raw.percent !== undefined) item.percent = r.bool(raw.percent, at('percent'));
```
- Replace the inline `dash` check with `r.bool`.
- `readKindValue`: the `meter` case shares the box/circle label reading (already added in Task 2).

`resolve.ts`, in `buildItem`:
- Meters take only `fontSize` from `labelStyle`, because `color` is the bar colour:
```ts
  } else if (type === 'meter') {
    item.text = s.label ? meterLabel(s.label, s.fontSize) : undefined;
    item.meter = {
      ...item.meter!,
      ...(s.level && { level: s.level }),
      ...(s.warn !== undefined && { warn: s.warn }),
      ...(s.percent !== undefined && { percent: s.percent }),
      ...(s.color !== undefined && { color: s.color }),
    };
  }
```
- In the link block, add `...(s.flow ? { flow: { dots: s.flow, speed: s.flowSpeed ?? FLOW_SPEED, color: s.flowColor ?? PALETTE.accent } } : {})`.

`serialize.ts`:
- `styleValues`: treat `meter` like `rect`/`circle` for fill/border/borderWidth, without radius. Add `if (item.type === 'meter' && item.meter && item.meter.color !== PALETTE.accent) value.color = colorValue(item.meter.color);`.
- `textValues`: return `{}` for meters.
- Add `meterValues`:
```ts
function meterValues(item: Item): Record<string, unknown> {
  const meter = item.meter;
  if (!meter) return {};
  const value: Record<string, unknown> = {};
  if (item.text?.content && item.text.fontSize !== METER_LABEL_SIZE) value.fontSize = round2(item.text.fontSize);
  value.level = levelText(meter.level);
  if (meter.warn) value.warn = true;
  if (!meter.percent) value.percent = false;
  return value;
}
```
Merge it in `sceneItemValue` after `styleValues`/`textValues`.
- `linkValues` adds:
```ts
  if (link.flow) {
    value.flow = link.flow.dots;
    if (link.flow.speed !== FLOW_SPEED) value.flowSpeed = round2(link.flow.speed);
    if (link.flow.color !== PALETTE.accent) value.flowColor = colorValue(link.flow.color);
  }
```

`compare.ts`:
- `sameFlow(a?: Flow, b?: Flow)`: both missing, or both present with equal `dots`, near `speed` and equal `color`.
- `sameLink` adds `&& sameFlow(a.flow, b.flow)`.
- `sameMeter(a?: Meter, b?: Meter)`: both missing, or `sameLevel` with equal warn/percent/color.
- `sameItem` adds `&& sameMeter(a.meter, b.meter)`.

`patch.ts`:
- `patchStyle`: meters get the rect/circle branch without radius. Bar colour is handled in `patchMeter`.
- `patchText`: at the top:
```ts
  if (want.type === 'meter') {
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
```
- Add `patchMeter`, called from `patchItem` when `want.type === 'meter'`:
```ts
function patchMeter(set: Setter, remove: Remover, have: Item, want: Item): void {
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
    if (b.color === PALETTE.accent) remove(['color']);
    else set('color', colorValue(b.color));
  }
}
```
- `patchLine`, after `heads`:
```ts
  if (!sameFlow(a?.flow, b.flow)) {
    const f = b.flow;
    if (!f) remove(['flow', 'flowSpeed', 'flowColor']);
    else {
      if (a?.flow?.dots !== f.dots) set('flow', f.dots);
      if ((a?.flow?.speed ?? FLOW_SPEED) !== f.speed) {
        if (f.speed === FLOW_SPEED) remove(['flowSpeed']);
        else set('flowSpeed', round2(f.speed));
      }
      if ((a?.flow?.color ?? PALETTE.accent) !== f.color) {
        if (f.color === PALETTE.accent) remove(['flowColor']);
        else set('flowColor', colorValue(f.color));
      }
    }
  }
```
Export `sameFlow` and `sameMeter` from `compare.ts`.

- [ ] **Step 4: Run the tests to make sure they pass**

Run: `node node_modules/vitest/vitest.mjs run; rm -rf .vitest` and `node_modules/.bin/tsc --noEmit -p .`
Expected: all green.

- [ ] **Step 5: Commit**

```bash
git add src/scene
git commit -m "feat: scene code for flowing arrows and meters, with round trips that keep comments"
```

---

### Task 5: Editor panels and an end-to-end check

**Files:**
- Modify: `src/panels/LibraryPanel.tsx`, `src/panels/PropertiesPanel.tsx`, `src/styles.css`
- Create: `e2e/flow.e2e.mjs`
- Modify: `package.json` (`test:e2e` adds `node e2e/flow.e2e.mjs`)

**Interfaces:**
- **Consumes:**
  - `newFlow`, `FLOW_SPEED` (Task 1);
  - `parseLevel`, `levelText`, `toSteps`, `toSmooth`, `meterLabel` (Task 2);
  - the drawing (Task 3) and the scene code (Task 4).
- **Produces:**
  - a "Meter" shape button;
  - Meter and flow controls with these accessible names: `Flow`, `Speed`, `Dots`, `Meter label`, `Level`, `From`, `To`, `Over`, `Steps`, `Warning colours`, `Show %`, `Bar`.

- [ ] **Step 1: Write the failing E2E**

`e2e/flow.e2e.mjs`. It follows `e2e/arrows.e2e.mjs` (port 5198; same `screen`, `savedScene` and `brightness`-style helpers):
```js
// End-to-end check for flowing arrows and meters, in headless Google Chrome: dots travel along a flowing
// arrow, a warning meter fills green → red, Flow is set from the Properties panel, and the MP4 shows the dots.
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

const scene = `version: 1
name: Flow E2E
canvas:
  size: 9:16
  length: 8
items:
  - id: user
    box: user
    at: [540, 300]
    time: 0
    in: none
  - id: server
    box: server
    at: [540, 1300]
    time: 0
    in: none
  - id: req
    arrow: user -> server
    flow: 10
    time: 0
    in: none
  - id: ram
    meter: RAM
    at: [540, 1650]
    level: 0% -> 100%
    warn: true
    time: 0
    in: none
    out: none
`;

const isAmber = ([r, g, b]) => r > 200 && g > 120 && g < 200 && b < 90;
const isGreen = ([r, g, b]) => g > 150 && r < 120 && b < 140;
const isRed = ([r, g, b]) => r > 200 && g < 110 && b < 110;

const server = await createServer({ root, logLevel: 'error', server: { port: 5198, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await (await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  const savedScene = async () => {
    await page.waitForTimeout(600);
    return page.evaluate(() => localStorage.getItem('motion-poc:scene'));
  };

  await page.goto('http://localhost:5198/');
  await page.getByRole('tab', { name: 'Code' }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(scene);
  await page.waitForTimeout(900);
  await page.getByRole('tab', { name: 'Properties' }).click();

  const ruler = await page.locator('.tl-ruler').boundingBox();
  const scrub = async (seconds) => {
    await page.mouse.click(ruler.x + (ruler.width * seconds) / 8, ruler.y + ruler.height / 2);
    await page.waitForTimeout(150);
  };
  const stage = await page.locator('.stage-wrap').boundingBox();
  const scale = Math.min((stage.width - 64) / 1080, (stage.height - 64) / 1920);
  const screen = ([x, y]) => [stage.x + (stage.width - 1080 * scale) / 2 + x * scale, stage.y + (stage.height - 1920 * scale) / 2 + y * scale];
  // Pixels in a canvas rectangle [x0, y0, x1, y1], as [r, g, b] triples.
  const pixels = (x0, y0, x1, y1) =>
    page.evaluate(
      ([a, b]) => {
        const canvas = document.querySelector('.stage-wrap canvas');
        const rect = canvas.getBoundingClientRect();
        const k = canvas.width / rect.width;
        const data = canvas.getContext('2d').getImageData(Math.round((a[0] - rect.left) * k), Math.round((a[1] - rect.top) * k), Math.max(1, Math.round((b[0] - a[0]) * k)), Math.max(1, Math.round((b[1] - a[1]) * k))).data;
        const out = [];
        for (let i = 0; i < data.length; i += 4) out.push([data[i], data[i + 1], data[i + 2]]);
        return out;
      },
      [screen([x0, y0]), screen([x1, y1])],
    );

  // 1. Dots travel along the arrow (between the boxes, x ≈ 540).
  let amber = 0;
  for (const t of [2, 3, 4, 5]) {
    await scrub(t);
    amber += (await pixels(520, 420, 560, 1180)).filter(isAmber).length;
  }
  assert.ok(amber > 0, 'amber flow dots appear along the arrow');

  // 2. The meter fills green early and red late (warning colours).
  await scrub(3);
  assert.ok((await pixels(270, 1660, 330, 1690)).some(isGreen), 'the meter starts green');
  await scrub(7.8);
  assert.ok((await pixels(270, 1660, 330, 1690)).some(isRed), 'and ends red');
  await page.screenshot({ path: join(outDir, 'flow-meter.png') });

  // 3. Raise the flow from the Properties panel.
  await page.getByText('req', { exact: true }).first().click();
  const flowField = page.getByLabel('Flow', { exact: true });
  await flowField.fill('20');
  await flowField.press('Enter');
  let code = await savedScene();
  assert.match(code, /flow: 20/, 'Flow in Properties writes the code');

  // 4. Switch the meter to steps from the Properties panel.
  await page.getByText('ram', { exact: true }).first().click();
  await page.getByLabel('Level', { exact: true }).selectOption('steps');
  const steps = page.getByLabel('Steps', { exact: true });
  await steps.fill('1s 30%, 4s 95%');
  await steps.press('Enter');
  code = await savedScene();
  assert.match(code, /level: \[?"?1s 30%"?, "?4s 95%"?\]?/, 'Steps typed in Properties are written as the level');
  await steps.fill('later');
  await steps.press('Enter');
  assert.ok(await page.getByText('use a level like').isVisible(), 'a bad step list shows the message');
  code = await savedScene();
  assert.match(code, /4s 95%/, 'and keeps the old level');

  // 5. Export: the frames show the dots too.
  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByRole('button', { name: 'Start export' }).click()]);
  const videoPath = join(outDir, 'flow.mp4');
  await download.saveAs(videoPath);
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'json', videoPath]).toString());
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(Number(probe.streams[0].nb_read_frames), 240);
  let videoAmber = 0;
  for (const t of ['3', '4', '5']) {
    const raw = join(outDir, `flow-${t}.rgb`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', t, '-i', videoPath, '-frames:v', '1', '-vf', 'crop=60:760:510:420', '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw]);
    const bytes = readFileSync(raw);
    for (let i = 0; i < bytes.length; i += 3) if (isAmber([bytes[i], bytes[i + 1], bytes[i + 2]])) videoAmber++;
  }
  assert.ok(videoAmber > 0, 'the exported video shows the flow dots');
  assert.deepEqual(errors, []);
  console.log('E2E flow OK');
} finally {
  await browser.close();
  await server.close();
}
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `node e2e/flow.e2e.mjs`
Expected: FAIL at step 3 (no `Flow` field). Steps 1 and 2 already pass, because Tasks 3 and 4 draw scene code.

- [ ] **Step 3: Implement the panels**

`LibraryPanel.tsx`: add `{ type: 'meter', label: 'Meter' }` to `SHAPES`, after `'circle'`.

`PropertiesPanel.tsx`:
- `const isMeter = item.type === 'meter';`.
- The Layout section already shows W/H for non-text, non-line items, which covers meters.
- Add a Style section for meters:
```tsx
      {isMeter && item.meter && (
        <Section title="Style">
          <div className="grid2">
            <ColorField label="Track" value={item.style.fill} allowNone onChange={(fill) => setStyle({ fill })} />
            <ColorField label="Border" value={item.style.stroke} allowNone onChange={(stroke) => setStyle({ stroke })} />
            <NumberField label="Border W" value={item.style.strokeWidth} min={0} onChange={(strokeWidth) => setStyle({ strokeWidth })} />
            <ColorField label="Bar" value={item.meter.color} onChange={(color) => update({ meter: { ...item.meter!, color } })} />
          </div>
        </Section>
      )}
      {isMeter && item.meter && <MeterSection item={item} update={update} />}
```
- Add `MeterSection`:
```tsx
const LEVEL_MODES: { value: 'smooth' | 'steps'; label: string }[] = [
  { value: 'smooth', label: 'Smooth' },
  { value: 'steps', label: 'Steps' },
];

function MeterSection({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const meter = item.meter!;
  const level = meter.level;
  const setMeter = (patch: Partial<Meter>) => update({ meter: { ...meter, ...patch } });
  const stepsText = 'steps' in level ? (levelText(level) as string[]).join(', ') : '';
  const [draft, setDraft] = useState(stepsText);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(stepsText), [stepsText]);
  const gesture = useEditGesture();
  const label = item.text;
  const commitSteps = () => {
    const parsed = parseLevel(draft);
    if ('error' in parsed) setError(parsed.error);
    else {
      setError(null);
      setMeter({ level: parsed });
    }
  };
  return (
    <Section title="Meter">
      <div className="grid2">
        <label className="field">
          <span className="field-label">Label</span>
          <input
            className="field-text"
            value={label?.content ?? ''}
            placeholder="none"
            aria-label="Meter label"
            onChange={(e) => update({ text: e.target.value ? { ...(label ?? meterLabel('')), content: e.target.value } : undefined })}
            {...gesture}
          />
        </label>
        {label && <NumberField label="Size" value={label.fontSize} min={8} max={400} onChange={(fontSize) => update({ text: { ...label, fontSize } })} />}
      </div>
      <SelectField
        label="Level"
        value={'steps' in level ? 'steps' : 'smooth'}
        options={LEVEL_MODES}
        onChange={(mode) => setMeter({ level: mode === 'steps' ? toSteps(level) : toSmooth(level) })}
      />
      {'steps' in level ? (
        <label className="field">
          <span className="field-label">Steps</span>
          <input
            className="field-text"
            value={draft}
            aria-label="Steps"
            placeholder="1s 20%, 3s 55%"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitSteps}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitSteps();
            }}
          />
        </label>
      ) : (
        <div className="grid2">
          <NumberField label="From" value={level.from} min={0} max={100} suffix="%" onChange={(from) => setMeter({ level: { ...level, from } })} />
          <NumberField label="To" value={level.to} min={0} max={100} suffix="%" onChange={(to) => setMeter({ level: { ...level, to } })} />
          <NumberField
            label="Over"
            value={level.over ?? 0}
            min={0}
            step={0.1}
            suffix="s"
            onChange={(over) => setMeter({ level: over > 0 ? { from: level.from, to: level.to, over } : { from: level.from, to: level.to } })}
          />
        </div>
      )}
      {error && <p className="field-error">{error}</p>}
      <label className="toggle-row">
        <input type="checkbox" checked={meter.warn} aria-label="Warning colours" onChange={(e) => setMeter({ warn: e.target.checked })} />
        Warning colours
      </label>
      <label className="toggle-row">
        <input type="checkbox" checked={meter.percent} aria-label="Show %" onChange={(e) => setMeter({ percent: e.target.checked })} />
        Show %
      </label>
    </Section>
  );
}
```
- In `ArrowSection`, after the Route/Line/Heads grid:
```tsx
      <div className="grid2">
        <NumberField label="Flow" value={link.flow?.dots ?? 0} min={0} max={50} onChange={(dots) => setLink({ flow: dots > 0 ? { ...(link.flow ?? newFlow(dots)), dots: Math.round(dots) } : undefined })} />
        {link.flow && <NumberField label="Speed" value={link.flow.speed} min={40} max={2000} step={20} onChange={(speed) => setLink({ flow: { ...link.flow!, speed } })} />}
        {link.flow && <ColorField label="Dots" value={link.flow.color} onChange={(color) => setLink({ flow: { ...link.flow!, color } })} />}
      </div>
```
- Imports: `useEffect`, `useState`; `Meter` type; `newFlow`; `levelText`, `meterLabel`, `parseLevel`, `toSmooth`, `toSteps`.
- Check that `NumberField` exposes its label as the input's accessible name (it does for `X`/`Y` in the existing E2E). If it doesn't, add `aria-label={label}` to its input, and ledger that.

`styles.css`: `.field-error { color: #ef4444; font-size: 12px; margin: 4px 0 0; }`

`package.json`: `"test:e2e": "node e2e/export.e2e.mjs && node e2e/scene.e2e.mjs && node e2e/arrows.e2e.mjs && node e2e/flow.e2e.mjs"`.

- [ ] **Step 4: Run it to make sure it passes**

Run: `node e2e/flow.e2e.mjs`
Expected: `E2E flow OK`. Then check in the browser: open http://localhost:5173, click Meter in Shapes, change its level and switches, and set Flow on an arrow. Look at `e2e/output/flow-meter.png`. Then run the unit suite, `tsc` and `npm run build`.

- [ ] **Step 5: Commit**

```bash
git add src/panels src/styles.css e2e/flow.e2e.mjs package.json
git commit -m "feat: Meter shape and Properties controls for meters and flows, with an end-to-end check"
```

---

### Task 6: Guide, schema, skill and the traffic example

**Files:**
- Modify: `docs/scene-format.md`, `public/scene.schema.json`, `skills/motion-scene/SKILL.md` (regenerated), `README.md`
- Create: `examples/traffic.scene.yaml`
- Modify: `src/scene/examples.test.ts`

**Interfaces:**
- **Consumes:** all the scene keys from Task 4.
- **Produces:** the documentation that agents read, and an example that every check validates.

- [ ] **Step 1: Write the failing tests**

In `src/scene/examples.test.ts`, add two cases to the negative list:
```ts
    ['a flow that is not a whole number', { items: [{ arrow: 'a -> b', flow: 2.5 }] }],
    ['a meter level above 100%', { items: [{ meter: 'RAM', level: '0% -> 120%' }] }],
```
and add:
```ts
  it('shows traffic with flowing arrows and a warning meter in an example', () => {
    const traffic = Object.entries(examples).find(([path]) => path.endsWith('traffic.scene.yaml'))?.[1] ?? '';
    const project = sceneToProject(traffic).project!;
    expect(project.items.filter((item) => item.link?.flow).length).toBeGreaterThanOrEqual(3);
    expect(project.items.some((item) => item.type === 'meter' && item.meter!.warn)).toBe(true);
  });
```
For the flow case, the editor's check must fail too; Task 4 already makes the reader reject `2.5`.

- [ ] **Step 2: Run the tests to make sure they fail**

Run: `node node_modules/vitest/vitest.mjs run src/scene/examples.test.ts; rm -rf .vitest`
Expected: FAIL. The schema accepts these (no `flow`/`meter` definitions, so they fail with "additional property" in the editor, but the schema case fails differently). The traffic example is missing.

- [ ] **Step 3: Implement**

`public/scene.schema.json`:
- `lineLook` gets these properties:
  - `"flow": { "type": "integer", "minimum": 0, "maximum": 50, "description": "About how many dots travel along it at once, arriving unevenly like real traffic; 0 for none." }`;
  - `"flowSpeed": { "type": "number", "minimum": 40, "maximum": 2000, "description": "Dot speed in pixels per second (default 360); needs flow." }`;
  - `"flowColor": { "$ref": "#/$defs/color" }`.
- Add a `level` def:
```json
"level": {
  "description": "How full a meter is over time: 72%, 0% -> 90% (over the time it is on screen), 0% -> 90% 4s, or steps like [1s 20%, 3s 55%] that ease from one value to the next (starting empty unless the first step is at 0s).",
  "oneOf": [
    { "type": "number", "minimum": 0, "maximum": 100 },
    { "type": "string", "pattern": "^\\s*(100(\\.0+)?|\\d{1,2}(\\.\\d+)?)\\s*%?\\s*((->|→)\\s*(100(\\.0+)?|\\d{1,2}(\\.\\d+)?)\\s*%?(\\s+\\d*\\.?\\d+\\s*s)?)?\\s*$" },
    {
      "type": "array", "minItems": 1, "maxItems": 20,
      "items": {
        "oneOf": [
          { "type": "string", "pattern": "^\\s*\\d*\\.?\\d+\\s*s\\s+(100(\\.0+)?|\\d{1,2}(\\.\\d+)?)\\s*%?\\s*$" },
          { "type": "array", "items": { "type": "number", "minimum": 0 }, "minItems": 2, "maxItems": 2 }
        ]
      }
    }
  ]
}
```
- Add a `meter` item to the item `oneOf`, following how the `box` item is defined (read the schema first). Required `meter` (string). Properties are the common, placed and timing defs, plus `size`, `fill`, `border`, `borderWidth`, `color`, `fontSize`, `level` (`$ref`), `warn` (boolean) and `percent` (boolean). Set `additionalProperties: false` like the others.

`docs/scene-format.md`:
- Items table: add `| \`meter\` | \`meter: RAM\` | A labelled bar that fills up over time (see "Meters"). |`.
- Style table:
  - the `color` row gains "meter bar";
  - `fill`/`border`/`borderWidth` rows apply to "box, circle, meter".
- Under "## Lines and arrows", add:
````markdown
### Flowing arrows

```yaml
- arrow: user1 -> server
  flow: 8               # about 8 dots on the arrow at once, arriving unevenly like real requests
  flowSpeed: 300        # pixels per second (default 360)
  flowColor: "#f5a524"  # default the accent
```

- Dots travel from the arrow's start to its end once it has drawn in, and fade in and out at the ends.
- More dots means busier traffic; several flowing arrows into one item read as many users.
- The pattern is fixed per arrow: the editor and the video always match.
````
- Add `## Meters` before `## Timing`:
````markdown
## Meters

```yaml
- id: ram
  meter: RAM            # the label ("" for none)
  size: [560, 96]       # wider than tall fills left to right; taller than wide fills from the bottom
  below: server
  level: 0% -> 90%      # smooth, while it is on screen
  warn: true            # green, then amber from 70%, then red from 90%
```

- `level`:
  - `72%` stays put;
  - `0% -> 90%` fills while the meter is on screen;
  - `0% -> 90% 4s` fills over 4 s once it has appeared;
  - `[1s 20%, 3s 55%, 5s 95%]` reaches each value at that time, easing between them. Times count from when the meter has appeared, and it starts empty unless a step is at `0s`.
- `percent: false` hides the live percentage.
- `color` sets the bar colour (`warn` overrides it). `fill` and `border` style the track. `fontSize` sizes the label.
````
- Rules: add `10. Show traffic with \`flow\` on arrows (more dots = busier), and resources filling up with a \`meter\`; use \`warn: true\` when it should look like pressure.`
- Then run `npm run sync:skill`.

Create `examples/traffic.scene.yaml`:
```yaml
# Many users hit one server: requests flow in and its memory fills until it is overloaded
version: 1
name: Server traffic
canvas:
  size: 9:16
  length: 10
defaults:
  out: fade 0.4s
items:
  - id: title
    text: Why servers run out of memory
    fontSize: 56
    at: [540, 190]
    in: slideUp
  - id: u1
    icon: user
    size: 110
    at: [220, 480]
    after: title
    in: pop 0.4s back
  - id: u2
    icon: user
    size: 110
    at: [540, 480]
    with: u1
    delay: 0.15
    in: pop 0.4s back
  - id: u3
    icon: user
    size: 110
    at: [860, 480]
    with: u1
    delay: 0.3
    in: pop 0.4s back
  - id: server
    box: Server
    size: [380, 150]
    at: [540, 1000]
    after: u3
    in: pop 0.5s back
  - arrow: u1 -> server
    flow: 5
    with: server
    in: draw 0.6s
  - arrow: u2 -> server
    flow: 8
    label: requests
    with: server
    in: draw 0.6s
  - arrow: u3 -> server
    flow: 5
    with: server
    in: draw 0.6s
  - id: ram
    meter: RAM
    size: [560, 96]
    below: server
    gap: 90
    level: [1s 25%, 3s 55%, 5s 80%, 6.5s 98%]
    warn: true
    with: server
    delay: 0.4
  - id: overloaded
    text: overloaded
    fontSize: 44
    color: "#0b0b0c"
    pill: "#ef4444"
    below: ram
    gap: 80
    after: ram
    delay: 6.5
    in: pop 0.4s back
```
Adjust the timings if the example test or a visual check shows the pill appearing before the meter turns red. Ledger any change.

`README.md`: add a bullet: "Flowing arrows (`flow: 8`) and meters (`meter: RAM`, `level: 0% -> 90%`, `warn: true`)".

- [ ] **Step 4: Run the tests to make sure they pass**

Run:
- the unit suite;
- `node_modules/.bin/tsc --noEmit -p .`;
- `npm run build`;
- `npm run test:e2e` (all 4 scripts).

Expected: everything green. Then render `examples/traffic.scene.yaml` through the editor and the exporter, and look at frames at 3 s, 6 s and 9 s.

- [ ] **Step 5: Commit**

```bash
git add docs/scene-format.md public/scene.schema.json skills examples src/scene/examples.test.ts README.md
git commit -m "feat: document flowing arrows and meters, with a traffic example"
```
