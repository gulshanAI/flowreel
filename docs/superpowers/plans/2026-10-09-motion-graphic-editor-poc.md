# Motion Graphic Editor POC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser editor where you place shapes, text and icons on a canvas, give each an in/out animation and a time range on a timeline, preview it, and export an MP4.

**Architecture:** One pure function `resolveItem(item, t)` decides how every item looks at time `t`; a second pure function `describeItem` turns that into Konva node descriptions. The editor renders those descriptions with react-konva, and the exporter builds the same nodes imperatively on an off-screen Konva stage, frame by frame, and encodes them to H.264 MP4 with Mediabunny (WebCodecs). Editor state lives in one Zustand store with zundo undo/redo and localStorage autosave.

**Tech Stack:** React 19, TypeScript, Vite, Konva + react-konva, Zustand + zundo, lucide-static, @fontsource/inter, Mediabunny, Vitest, Playwright (E2E against installed Google Chrome), ffprobe.

**Spec:** `docs/superpowers/specs/2026-10-09-motion-graphic-editor-poc-design.md`

## Global Constraints

- Browser only: no backend, no login. Project autosaves to `localStorage` key `motion-poc:project`.
- Default canvas 1080×1920; presets 9:16 1080×1920, 16:9 1920×1080, 1:1 1080×1080, 4:5 1080×1350; custom sizes rounded to even and clamped to 200–3840.
- Duration 1–120 s. Item min length 0.1 s. New items last 3 s.
- Slide offset 60 px; pop starts at scale 0.6.
- Easings: `linear`, `easeIn`, `easeOut` (default), `easeInOut`, `back`.
- Export: H.264 `.mp4`, 30 or 60 fps, exactly the project's width × height.
- Font: Inter (bundled), weights 400/500/600/700.
- Icons: Lucide via `lucide-static` data.
- Code blocks below carry `title="<path>"`; the code is the file's full content unless the step says "append".

## Review Focus

1. **Editing an item mid-animation** (playhead inside its slide/pop) — dragging or resizing must change its rest pose, not bake in the animation offset or scale. Pinned by `src/canvas/transformMath.test.ts` (Task 5).
2. **Partially typed numbers** (`""`, `"-"`, `"abc"`) in number fields — must not write NaN or jump values. Pinned by `src/panels/numberInput.test.ts` (Task 6).
3. **Corrupt or old saved project** in localStorage — app must start with defaults instead of crashing. Pinned by `src/store/persistence.test.ts` (Task 3).
4. **Timeline bar drag** — dozens of intermediate updates must be one undo step. Pinned by the gesture tests in `src/store/editorStore.test.ts` (Task 3).
5. **Export on a HiDPI screen with icons and custom fonts** — video must be exactly project size, icons present, text in Inter. Pinned by the E2E export check (Task 8: ffprobe dims + extracted frame).

---

### Task 1: Project scaffold and item model

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`
- Create: `src/model/types.ts`, `src/model/defaults.ts`, `src/model/math.ts`, `src/model/textFit.ts`, `src/model/createItem.ts`
- Test: `src/model/createItem.test.ts`

**Interfaces:**
- Produces: types `Item`, `ItemType`, `Project`, `Anim`, `AnimType`, `Easing`, `TextProps`, `ItemStyle`, `FontWeight`; `defaultProject(): Project`; constants `SLIDE_OFFSET`, `POP_FROM`, `MIN_ITEM_LENGTH`, `DEFAULT_ITEM_LENGTH`, `CANVAS_MIN`, `CANVAS_MAX`, `DURATION_MIN`, `DURATION_MAX`, `SIZE_PRESETS`, `PALETTE`, `COMMON_ANIMS`, `EASINGS`, `ANIM_LABELS`, `EASING_LABELS`; `inAnimsFor(type)`; `clamp`, `round2`; `MeasureText`, `measureTextWidth`, `fitTextBox(item, measure?)`, `pillPadding(item)`, `LINE_HEIGHT`, `FONT_FAMILY`; `createItem(type, opts)`, `itemTiming(time, duration)`, `defaultLabel()`.

- [ ] **Step 1: Scaffold the project**

```json title="package.json"
{
  "name": "motion-graphic-poc",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:e2e": "node e2e/export.e2e.mjs"
  }
}
```

```json title="tsconfig.json"
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vite/client"]
  },
  "include": ["src", "vite.config.ts"]
}
```

```ts title="vite.config.ts"
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
```

```html title="index.html"
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Motion Graphic Editor</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

```gitignore title=".gitignore"
node_modules
dist
e2e/output
```

Run:
```bash
npm i react react-dom konva react-konva zustand zundo lucide-static @fontsource/inter mediabunny
npm i -D vite @vitejs/plugin-react typescript vitest @types/react @types/react-dom playwright
```

- [ ] **Step 2: Write the model types, defaults and helpers**

```ts title="src/model/types.ts"
export type ItemType = 'rect' | 'circle' | 'line' | 'arrow' | 'text' | 'icon';

export type AnimType =
  | 'none'
  | 'fade'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'slideRight'
  | 'pop'
  | 'typewriter'
  | 'draw';

export type Easing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'back';

export interface Anim {
  type: AnimType;
  duration: number;
  easing: Easing;
}

export type FontWeight = 400 | 500 | 600 | 700;

export interface TextProps {
  content: string;
  fontSize: number;
  fontWeight: FontWeight;
  color: string;
  align: 'left' | 'center' | 'right';
  pill: { enabled: boolean; color: string; padding: number };
}

export interface ItemStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
}

export interface Item {
  id: string;
  type: ItemType;
  name: string;
  /** Top-left of the item's box in project pixels, at rest (no animation applied). */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  style: ItemStyle;
  /** Required for 'text'; optional label for 'rect' and 'circle'. */
  text?: TextProps;
  /** Required for 'icon'. */
  icon?: { name: string };
  start: number;
  end: number;
  animIn: Anim;
  animOut: Anim;
}

export interface Project {
  name: string;
  width: number;
  height: number;
  background: string;
  duration: number;
  /** Paint order: last item is drawn on top. */
  items: Item[];
}
```

```ts title="src/model/math.ts"
export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const round2 = (value: number): number => Math.round(value * 100) / 100;
```

```ts title="src/model/defaults.ts"
import type { AnimType, Easing, ItemType, Project } from './types';

export const SLIDE_OFFSET = 60;
export const POP_FROM = 0.6;
export const MIN_ITEM_LENGTH = 0.1;
export const DEFAULT_ITEM_LENGTH = 3;
export const CANVAS_MIN = 200;
export const CANVAS_MAX = 3840;
export const DURATION_MIN = 1;
export const DURATION_MAX = 120;

export const SIZE_PRESETS = [
  { label: '9:16 · 1080×1920', width: 1080, height: 1920 },
  { label: '16:9 · 1920×1080', width: 1920, height: 1080 },
  { label: '1:1 · 1080×1080', width: 1080, height: 1080 },
  { label: '4:5 · 1080×1350', width: 1080, height: 1350 },
];

export const PALETTE = {
  background: '#0b0b0c',
  card: '#161618',
  cardStroke: '#2c2c31',
  text: '#f4f4f5',
  pill: '#2e2e33',
};

export const COMMON_ANIMS: AnimType[] = [
  'none',
  'fade',
  'slideUp',
  'slideDown',
  'slideLeft',
  'slideRight',
  'pop',
];

export const EASINGS: Easing[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'back'];

export const ANIM_LABELS: Record<AnimType, string> = {
  none: 'None',
  fade: 'Fade',
  slideUp: 'Slide up',
  slideDown: 'Slide down',
  slideLeft: 'Slide left',
  slideRight: 'Slide right',
  pop: 'Pop',
  typewriter: 'Typewriter',
  draw: 'Draw',
};

export const EASING_LABELS: Record<Easing, string> = {
  linear: 'Linear',
  easeIn: 'Ease in',
  easeOut: 'Ease out',
  easeInOut: 'Ease in-out',
  back: 'Back (overshoot)',
};

export function inAnimsFor(type: ItemType): AnimType[] {
  if (type === 'text') return [...COMMON_ANIMS, 'typewriter'];
  if (type === 'line' || type === 'arrow') return [...COMMON_ANIMS, 'draw'];
  return COMMON_ANIMS;
}

export function defaultProject(): Project {
  return {
    name: 'Untitled',
    width: 1080,
    height: 1920,
    background: PALETTE.background,
    duration: 10,
    items: [],
  };
}
```

```ts title="src/model/textFit.ts"
import type { Item } from './types';

export type MeasureText = (text: string, fontSize: number, fontWeight: number) => number;

export const FONT_FAMILY = 'Inter';
export const LINE_HEIGHT = 1.2;

let context: CanvasRenderingContext2D | null | undefined;

export const measureTextWidth: MeasureText = (text, fontSize, fontWeight) => {
  if (context === undefined) {
    context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  if (!context) return text.length * fontSize * 0.55;
  context.font = `${fontWeight} ${fontSize}px ${FONT_FAMILY}`;
  return context.measureText(text).width;
};

export function pillPadding(item: Item): { x: number; y: number } {
  const pill = item.text?.pill;
  return pill?.enabled ? { x: pill.padding, y: pill.padding / 2 } : { x: 0, y: 0 };
}

/** Resizes a text item's box to fit its content (plus pill padding), keeping the box center fixed. */
export function fitTextBox(item: Item, measure: MeasureText = measureTextWidth): Item {
  if (item.type !== 'text' || !item.text) return item;
  const { content, fontSize, fontWeight } = item.text;
  const lines = content.split('\n');
  const textWidth = Math.max(fontSize * 0.5, ...lines.map((line) => measure(line, fontSize, fontWeight)));
  const pad = pillPadding(item);
  // +2 px slack so Konva never clips the last glyph because of sub-pixel measuring differences.
  const width = Math.ceil(textWidth + 2 * pad.x + 2);
  const height = Math.ceil(lines.length * fontSize * LINE_HEIGHT + 2 * pad.y);
  const cx = item.x + item.width / 2;
  const cy = item.y + item.height / 2;
  return { ...item, width, height, x: cx - width / 2, y: cy - height / 2 };
}
```

- [ ] **Step 3: Write the failing test for item creation**

```ts title="src/model/createItem.test.ts"
import { describe, expect, it } from 'vitest';
import { createItem, itemTiming } from './createItem';
import { fitTextBox } from './textFit';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const base = { center: { x: 540, y: 960 }, time: 0, projectDuration: 10, existing: [], measure };

describe('createItem', () => {
  it('centers a rectangle on the given point with default timing', () => {
    const item = createItem('rect', base);
    expect(item.x + item.width / 2).toBe(540);
    expect(item.y + item.height / 2).toBe(960);
    expect(item).toMatchObject({ type: 'rect', start: 0, end: 3, name: 'Rectangle 1' });
    expect(item.animIn.type).toBe('fade');
  });

  it('numbers names per type', () => {
    const first = createItem('circle', base);
    const second = createItem('circle', { ...base, existing: [first] });
    expect(second.name).toBe('Circle 2');
  });

  it('gives lines and arrows the draw animation by default', () => {
    expect(createItem('arrow', base).animIn.type).toBe('draw');
    expect(createItem('line', base).animIn.type).toBe('draw');
  });

  it('keeps the requested icon name', () => {
    const item = createItem('icon', { ...base, iconName: 'server' });
    expect(item.icon).toEqual({ name: 'server' });
    expect(item.name).toBe('server');
  });

  it('sizes text items to their content', () => {
    const item = createItem('text', base);
    // 'Your text' = 9 chars × 64 × 0.5 = 288, +2 slack; one line of 64 × 1.2 = 76.8
    expect(item.width).toBe(290);
    expect(item.height).toBe(77);
    expect(item.x + item.width / 2).toBeCloseTo(540);
  });
});

describe('itemTiming', () => {
  it('starts at the playhead', () => {
    expect(itemTiming(2, 10)).toEqual({ start: 2, end: 5 });
  });

  it('shifts back so an item added near the end still gets its full length', () => {
    expect(itemTiming(9.5, 10)).toEqual({ start: 7, end: 10 });
  });

  it('fits inside very short projects', () => {
    expect(itemTiming(0, 1)).toEqual({ start: 0, end: 1 });
  });
});

describe('fitTextBox', () => {
  it('keeps the center and adds pill padding', () => {
    const item = createItem('text', base);
    const withPill = fitTextBox(
      { ...item, text: { ...item.text!, pill: { ...item.text!.pill, enabled: true, padding: 10 } } },
      measure,
    );
    expect(withPill.width).toBe(item.width + 20);
    expect(withPill.height).toBe(item.height + 10);
    expect(withPill.x + withPill.width / 2).toBeCloseTo(540);
    expect(withPill.y + withPill.height / 2).toBeCloseTo(960);
  });

  it('sizes multi-line text by its longest line', () => {
    const item = createItem('text', base);
    const multi = fitTextBox({ ...item, text: { ...item.text!, content: 'ab\nabcd' } }, measure);
    expect(multi.width).toBe(4 * 64 * 0.5 + 2);
    expect(multi.height).toBe(Math.ceil(2 * 64 * 1.2));
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run src/model/createItem.test.ts`
Expected: FAIL — cannot resolve `./createItem`.

- [ ] **Step 5: Implement `createItem`**

```ts title="src/model/createItem.ts"
import type { Item, ItemType, TextProps } from './types';
import { DEFAULT_ITEM_LENGTH, MIN_ITEM_LENGTH, PALETTE } from './defaults';
import { fitTextBox, type MeasureText } from './textFit';
import { clamp, round2 } from './math';

const SIZES: Record<ItemType, [number, number]> = {
  rect: [360, 200],
  circle: [220, 220],
  line: [320, 24],
  arrow: [320, 24],
  text: [400, 80],
  icon: [160, 160],
};

const NAMES: Record<ItemType, string> = {
  rect: 'Rectangle',
  circle: 'Circle',
  line: 'Line',
  arrow: 'Arrow',
  text: 'Text',
  icon: 'Icon',
};

export interface CreateItemOptions {
  center: { x: number; y: number };
  time: number;
  projectDuration: number;
  existing: Item[];
  iconName?: string;
  measure?: MeasureText;
}

/** Starts at the playhead, shifted back if needed so the item gets its full default length. */
export function itemTiming(time: number, duration: number): { start: number; end: number } {
  const start = clamp(
    Math.min(time, duration - DEFAULT_ITEM_LENGTH),
    0,
    Math.max(0, duration - MIN_ITEM_LENGTH),
  );
  return { start: round2(start), end: round2(Math.min(duration, start + DEFAULT_ITEM_LENGTH)) };
}

export function defaultLabel(): TextProps {
  return {
    content: 'Label',
    fontSize: 36,
    fontWeight: 500,
    color: PALETTE.text,
    align: 'center',
    pill: { enabled: false, color: PALETTE.pill, padding: 12 },
  };
}

export function createItem(type: ItemType, opts: CreateItemOptions): Item {
  const [width, height] = SIZES[type];
  const count = opts.existing.filter((item) => item.type === type).length + 1;
  const isStroke = type === 'line' || type === 'arrow' || type === 'icon';
  const isShape = type === 'rect' || type === 'circle';
  const item: Item = {
    id: crypto.randomUUID(),
    type,
    name: type === 'icon' ? (opts.iconName ?? NAMES.icon) : `${NAMES[type]} ${count}`,
    x: opts.center.x - width / 2,
    y: opts.center.y - height / 2,
    width,
    height,
    rotation: 0,
    opacity: 1,
    style: {
      fill: isShape ? PALETTE.card : 'transparent',
      stroke: isStroke ? PALETTE.text : PALETTE.cardStroke,
      strokeWidth: type === 'icon' ? 1.5 : isStroke ? 4 : 2,
      cornerRadius: type === 'rect' ? 16 : 0,
    },
    ...itemTiming(opts.time, opts.projectDuration),
    animIn: { type: type === 'line' || type === 'arrow' ? 'draw' : 'fade', duration: 0.5, easing: 'easeOut' },
    animOut: { type: 'fade', duration: 0.5, easing: 'easeOut' },
  };
  if (type === 'text') {
    item.text = {
      content: 'Your text',
      fontSize: 64,
      fontWeight: 600,
      color: PALETTE.text,
      align: 'center',
      pill: { enabled: false, color: PALETTE.pill, padding: 16 },
    };
    return fitTextBox(item, opts.measure);
  }
  if (type === 'icon') item.icon = { name: opts.iconName ?? 'database' };
  return item;
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run src/model/createItem.test.ts`
Expected: PASS (10 tests).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json tsconfig.json vite.config.ts index.html .gitignore src/model
git commit -m "feat: scaffold project and item model"
```

---

### Task 2: Animation engine

**Files:**
- Create: `src/engine/easing.ts`, `src/engine/resolveItem.ts`
- Test: `src/engine/easing.test.ts`, `src/engine/resolveItem.test.ts`

**Interfaces:**
- Consumes: `Item`, `AnimType`, `Easing` (Task 1); `SLIDE_OFFSET`, `POP_FROM`; `clamp`.
- Produces: `ease(name: Easing, x: number): number`; `interface Resolved { visible; dx; dy; scale; opacity; textProgress; drawProgress }`; `HIDDEN`, `REST`; `phaseDurations(item): { inDur: number; outDur: number }`; `resolveItem(item: Item, t: number): Resolved`.

- [ ] **Step 1: Write the failing tests**

```ts title="src/engine/easing.test.ts"
import { describe, expect, it } from 'vitest';
import { ease } from './easing';
import type { Easing } from '../model/types';

const NAMES: Easing[] = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'back'];

describe('ease', () => {
  it.each(NAMES)('%s starts at 0 and ends at 1', (name) => {
    expect(ease(name, 0)).toBeCloseTo(0);
    expect(ease(name, 1)).toBeCloseTo(1);
  });

  it('clamps input outside 0..1', () => {
    expect(ease('linear', -1)).toBe(0);
    expect(ease('linear', 2)).toBe(1);
  });

  it('easeOut runs ahead of linear and easeIn behind it', () => {
    expect(ease('easeOut', 0.5)).toBeGreaterThan(0.5);
    expect(ease('easeIn', 0.5)).toBeLessThan(0.5);
  });

  it('easeInOut passes through the midpoint', () => {
    expect(ease('easeInOut', 0.5)).toBeCloseTo(0.5);
  });

  it('back overshoots past 1 before settling', () => {
    const peak = Math.max(...Array.from({ length: 101 }, (_, i) => ease('back', i / 100)));
    expect(peak).toBeGreaterThan(1);
  });
});
```

```ts title="src/engine/resolveItem.test.ts"
import { describe, expect, it } from 'vitest';
import { phaseDurations, resolveItem, REST } from './resolveItem';
import { createItem } from '../model/createItem';
import { POP_FROM, SLIDE_OFFSET } from '../model/defaults';
import type { Anim, AnimType, Item } from '../model/types';

const anim = (type: AnimType, duration = 1): Anim => ({ type, duration, easing: 'linear' });

const item = (over: Partial<Item> = {}): Item => ({
  ...createItem('rect', { center: { x: 100, y: 100 }, time: 0, projectDuration: 10, existing: [] }),
  start: 1,
  end: 5,
  animIn: anim('fade'),
  animOut: anim('fade'),
  ...over,
});

describe('visibility', () => {
  it('is hidden before start, at end and after end', () => {
    for (const t of [0, 0.99, 5, 6]) expect(resolveItem(item(), t).visible).toBe(false);
  });

  it('is visible from its start time', () => {
    expect(resolveItem(item(), 1).visible).toBe(true);
  });

  it('is at rest between the in and out phases', () => {
    expect(resolveItem(item(), 3)).toEqual(REST);
  });
});

describe('in animations', () => {
  it('fade goes from 0 to 1 opacity', () => {
    expect(resolveItem(item(), 1).opacity).toBe(0);
    expect(resolveItem(item(), 1.5).opacity).toBeCloseTo(0.5);
  });

  it('slideUp enters from below', () => {
    const r = resolveItem(item({ animIn: anim('slideUp') }), 1);
    expect(r.dy).toBeCloseTo(SLIDE_OFFSET);
    expect(r.dx).toBeCloseTo(0);
    expect(r.opacity).toBe(0);
  });

  it('slideDown enters from above', () => {
    expect(resolveItem(item({ animIn: anim('slideDown') }), 1).dy).toBeCloseTo(-SLIDE_OFFSET);
  });

  it('slideLeft enters from the right', () => {
    expect(resolveItem(item({ animIn: anim('slideLeft') }), 1).dx).toBeCloseTo(SLIDE_OFFSET);
  });

  it('slideRight enters from the left', () => {
    expect(resolveItem(item({ animIn: anim('slideRight') }), 1).dx).toBeCloseTo(-SLIDE_OFFSET);
  });

  it('pop scales up from POP_FROM', () => {
    expect(resolveItem(item({ animIn: anim('pop') }), 1).scale).toBeCloseTo(POP_FROM);
    expect(resolveItem(item({ animIn: anim('pop') }), 1.5).scale).toBeCloseTo((POP_FROM + 1) / 2);
  });

  it('typewriter reveals text at full opacity', () => {
    const r = resolveItem(item({ animIn: anim('typewriter') }), 1.5);
    expect(r.textProgress).toBeCloseTo(0.5);
    expect(r.opacity).toBe(1);
  });

  it('draw reveals the line length', () => {
    expect(resolveItem(item({ animIn: anim('draw') }), 1.25).drawProgress).toBeCloseTo(0.25);
  });

  it('none shows the item at rest immediately', () => {
    expect(resolveItem(item({ animIn: anim('none') }), 1)).toEqual(REST);
  });
});

describe('out animations', () => {
  it('fade goes from 1 to 0 opacity', () => {
    expect(resolveItem(item(), 4).opacity).toBeCloseTo(1);
    expect(resolveItem(item(), 4.5).opacity).toBeCloseTo(0.5);
  });

  it('slideUp leaves upwards', () => {
    expect(resolveItem(item({ animOut: anim('slideUp') }), 4.999).dy).toBeCloseTo(-SLIDE_OFFSET, 0);
  });

  it('slideLeft leaves to the left', () => {
    expect(resolveItem(item({ animOut: anim('slideLeft') }), 4.5).dx).toBeCloseTo(-SLIDE_OFFSET / 2);
  });

  it('pop shrinks', () => {
    expect(resolveItem(item({ animOut: anim('pop') }), 4.5).scale).toBeCloseTo((POP_FROM + 1) / 2);
  });
});

describe('easing and clamping', () => {
  it('never pushes opacity above 1 with back easing', () => {
    const bouncy = item({ animIn: { type: 'fade', duration: 1, easing: 'back' } });
    for (let t = 1; t < 2; t += 0.05) expect(resolveItem(bouncy, t).opacity).toBeLessThanOrEqual(1);
  });

  it('scales in/out durations down when they exceed the item length', () => {
    expect(phaseDurations(item({ start: 0, end: 1 }))).toEqual({ inDur: 0.5, outDur: 0.5 });
  });

  it('ignores the duration of a "none" animation', () => {
    expect(phaseDurations(item({ animIn: anim('none', 3) }))).toEqual({ inDur: 0, outDur: 1 });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/engine`
Expected: FAIL — cannot resolve `./easing` / `./resolveItem`.

- [ ] **Step 3: Implement easing and resolveItem**

```ts title="src/engine/easing.ts"
import type { Easing } from '../model/types';

export function ease(name: Easing, x: number): number {
  const t = Math.min(1, Math.max(0, x));
  switch (name) {
    case 'linear':
      return t;
    case 'easeIn':
      return t * t * t;
    case 'easeOut':
      return 1 - Math.pow(1 - t, 3);
    case 'easeInOut':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case 'back': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
  }
}
```

```ts title="src/engine/resolveItem.ts"
import type { AnimType, Item } from '../model/types';
import { POP_FROM, SLIDE_OFFSET } from '../model/defaults';
import { clamp } from '../model/math';
import { ease } from './easing';

/** How an item looks at one moment, relative to its rest pose. */
export interface Resolved {
  visible: boolean;
  dx: number;
  dy: number;
  /** Uniform scale about the item center. */
  scale: number;
  /** Multiplied with the item's own opacity. */
  opacity: number;
  /** 0..1 fraction of text characters shown. */
  textProgress: number;
  /** 0..1 fraction of a line's length drawn. */
  drawProgress: number;
}

export const HIDDEN: Resolved = { visible: false, dx: 0, dy: 0, scale: 1, opacity: 0, textProgress: 0, drawProgress: 0 };
export const REST: Resolved = { visible: true, dx: 0, dy: 0, scale: 1, opacity: 1, textProgress: 1, drawProgress: 1 };

/** Direction of travel for each slide. */
const SLIDE_DIRECTION: Partial<Record<AnimType, [number, number]>> = {
  slideUp: [0, -1],
  slideDown: [0, 1],
  slideLeft: [-1, 0],
  slideRight: [1, 0],
};

/** In/out durations, scaled down proportionally when together they exceed the item's length. */
export function phaseDurations(item: Item): { inDur: number; outDur: number } {
  const length = Math.max(0, item.end - item.start);
  let inDur = item.animIn.type === 'none' ? 0 : Math.max(0, item.animIn.duration);
  let outDur = item.animOut.type === 'none' ? 0 : Math.max(0, item.animOut.duration);
  const total = inDur + outDur;
  if (total > length && total > 0) {
    const k = length / total;
    inDur *= k;
    outDur *= k;
  }
  return { inDur, outDur };
}

/** presence: 0 = fully absent, 1 = at rest (may overshoot 1 with `back` easing). */
function applyPresence(type: AnimType, presence: number, phase: 'in' | 'out'): Resolved {
  const p01 = clamp(presence, 0, 1);
  const direction = SLIDE_DIRECTION[type];
  if (direction) {
    // Entering travels toward rest; leaving travels away from it, both along `direction`.
    const distance = (phase === 'in' ? -1 : 1) * (1 - presence) * SLIDE_OFFSET;
    return { ...REST, dx: direction[0] * distance + 0, dy: direction[1] * distance + 0, opacity: p01 };
  }
  switch (type) {
    case 'fade':
      return { ...REST, opacity: p01 };
    case 'pop':
      return { ...REST, scale: Math.max(0, POP_FROM + (1 - POP_FROM) * presence), opacity: p01 };
    case 'typewriter':
      return { ...REST, textProgress: p01 };
    case 'draw':
      return { ...REST, drawProgress: p01 };
    default:
      return REST;
  }
}

export function resolveItem(item: Item, t: number): Resolved {
  if (t < item.start || t >= item.end) return HIDDEN;
  const { inDur, outDur } = phaseDurations(item);
  if (inDur > 0 && t < item.start + inDur) {
    const progress = ease(item.animIn.easing, (t - item.start) / inDur);
    return applyPresence(item.animIn.type, progress, 'in');
  }
  if (outDur > 0 && t >= item.end - outDur) {
    const progress = ease(item.animOut.easing, (t - (item.end - outDur)) / outDur);
    return applyPresence(item.animOut.type, 1 - progress, 'out');
  }
  return REST;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/engine`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/engine
git commit -m "feat: add easing and resolveItem animation engine"
```

---

### Task 3: Editor store, undo/redo gestures, persistence

**Files:**
- Create: `src/store/editorStore.ts`, `src/store/persistence.ts`, `src/store/useEditor.ts`
- Test: `src/store/editorStore.test.ts`, `src/store/persistence.test.ts`

**Interfaces:**
- Consumes: `createItem`, `defaultProject`, `fitTextBox`, constants, `clamp`, `round2`.
- Produces:
  - `interface EditorState { project; selectedId: string | null; time: number; playing: boolean; addItem(type, opts?: { center?; iconName? }): string; updateItem(id, patch: Partial<Item>): void; removeItem(id): void; duplicateItem(id): string | null; moveLayer(id, dir: 'up' | 'down'): void; select(id | null): void; setTime(t): void; setPlaying(b): void; togglePlaying(): void; updateProject(patch: ProjectSettings): void; resetProject(): void }`
  - `type ProjectSettings = Partial<Pick<Project, 'name' | 'width' | 'height' | 'background' | 'duration'>>`
  - `createEditorStore(initial?: Project)`, `type EditorStore`, `beginGesture(store)`, `endGesture(store)`, `clampTiming(start, end, duration)`, `normalizeCanvasSide(value, fallback)`
  - `useEditor` singleton (store hook; `useEditor.temporal` holds undo/redo)
  - `STORAGE_KEY`, `isProject(value)`, `loadProject(storage?)`, `saveProject(project, storage?)`

- [ ] **Step 1: Write the failing store tests**

```ts title="src/store/editorStore.test.ts"
import { describe, expect, it } from 'vitest';
import { beginGesture, createEditorStore, endGesture } from './editorStore';
import { defaultProject } from '../model/defaults';

const fresh = () => createEditorStore(defaultProject());
const items = (store: ReturnType<typeof fresh>) => store.getState().project.items;

describe('items', () => {
  it('addItem appends, selects and centers the item on the canvas', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    expect(store.getState().selectedId).toBe(id);
    expect(items(store)).toHaveLength(1);
    const [item] = items(store);
    expect(item.x + item.width / 2).toBe(540);
    expect(item.y + item.height / 2).toBe(960);
  });

  it('addItem starts the item at the playhead', () => {
    const store = fresh();
    store.getState().setTime(4);
    store.getState().addItem('circle');
    expect(items(store)[0].start).toBe(4);
  });

  it('updateItem clamps timing into the project duration', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { start: -2, end: 50 });
    expect(items(store)[0]).toMatchObject({ start: 0, end: 10 });
  });

  it('updateItem keeps end at least 0.1 s after start', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { start: 6, end: 5 });
    expect(items(store)[0]).toMatchObject({ start: 6, end: 6.1 });
  });

  it('updateItem clamps opacity to 0..1', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().updateItem(id, { opacity: 3 });
    expect(items(store)[0].opacity).toBe(1);
  });

  it('re-fits text items when their text changes', () => {
    const store = fresh();
    const id = store.getState().addItem('text');
    const before = items(store)[0];
    store.getState().updateItem(id, { text: { ...before.text!, content: 'A much longer piece of text' } });
    expect(items(store)[0].width).toBeGreaterThan(before.width);
  });

  it('removeItem clears the selection of the removed item', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    store.getState().removeItem(id);
    expect(items(store)).toHaveLength(0);
    expect(store.getState().selectedId).toBeNull();
  });

  it('duplicateItem inserts an offset copy above the original and selects it', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    const copyId = store.getState().duplicateItem(id)!;
    const [original, copy] = items(store);
    expect(copy.id).toBe(copyId);
    expect(copy.id).not.toBe(original.id);
    expect(copy.x).toBe(original.x + 24);
    expect(store.getState().selectedId).toBe(copyId);
  });

  it('moveLayer swaps paint order and ignores moves past either end', () => {
    const store = fresh();
    const a = store.getState().addItem('rect');
    const b = store.getState().addItem('circle');
    store.getState().moveLayer(a, 'up');
    expect(items(store).map((i) => i.id)).toEqual([b, a]);
    store.getState().moveLayer(a, 'up');
    expect(items(store).map((i) => i.id)).toEqual([b, a]);
  });
});

describe('project settings', () => {
  it('rounds canvas size to even numbers and clamps it to 200..3840', () => {
    const store = fresh();
    store.getState().updateProject({ width: 1081, height: 99999 });
    expect(store.getState().project).toMatchObject({ width: 1082, height: 3840 });
    store.getState().updateProject({ width: 10 });
    expect(store.getState().project.width).toBe(200);
  });

  it('ignores non-numeric sizes', () => {
    const store = fresh();
    store.getState().updateProject({ width: Number.NaN });
    expect(store.getState().project.width).toBe(1080);
  });

  it('clamps duration to 1..120 seconds', () => {
    const store = fresh();
    store.getState().updateProject({ duration: 500 });
    expect(store.getState().project.duration).toBe(120);
    store.getState().updateProject({ duration: 0 });
    expect(store.getState().project.duration).toBe(1);
  });

  it('shrinking the duration clamps items and the playhead', () => {
    const store = fresh();
    store.getState().setTime(8);
    store.getState().addItem('rect');
    store.getState().updateProject({ duration: 5 });
    expect(items(store)[0]).toMatchObject({ start: 4.9, end: 5 });
    expect(store.getState().time).toBe(5);
  });
});

describe('playhead', () => {
  it('setTime clamps to the project duration', () => {
    const store = fresh();
    store.getState().setTime(-1);
    expect(store.getState().time).toBe(0);
    store.getState().setTime(99);
    expect(store.getState().time).toBe(10);
  });
});

describe('undo/redo', () => {
  it('undoes and redoes project edits', () => {
    const store = fresh();
    store.getState().addItem('rect');
    store.temporal.getState().undo();
    expect(items(store)).toHaveLength(0);
    store.temporal.getState().redo();
    expect(items(store)).toHaveLength(1);
  });

  it('does not record playhead, playback or selection changes', () => {
    const store = fresh();
    store.getState().setTime(3);
    store.getState().setPlaying(true);
    store.getState().select(null);
    expect(store.temporal.getState().pastStates).toHaveLength(0);
  });

  it('records a gesture of many updates as a single undo step', () => {
    const store = fresh();
    const id = store.getState().addItem('rect');
    const originalX = items(store)[0].x;
    const pastBefore = store.temporal.getState().pastStates.length;
    beginGesture(store);
    for (const x of [1, 2, 3]) store.getState().updateItem(id, { x });
    endGesture(store);
    expect(store.temporal.getState().pastStates).toHaveLength(pastBefore + 1);
    store.temporal.getState().undo();
    expect(items(store)[0].x).toBe(originalX);
  });

  it('records nothing for a gesture that changed nothing', () => {
    const store = fresh();
    store.getState().addItem('rect');
    const pastBefore = store.temporal.getState().pastStates.length;
    beginGesture(store);
    endGesture(store);
    expect(store.temporal.getState().pastStates).toHaveLength(pastBefore);
  });
});
```

- [ ] **Step 2: Write the failing persistence tests**

```ts title="src/store/persistence.test.ts"
import { describe, expect, it } from 'vitest';
import { loadProject, saveProject, STORAGE_KEY } from './persistence';
import { defaultProject } from '../model/defaults';
import { createItem } from '../model/createItem';

const memoryStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};

describe('persistence', () => {
  it('round-trips a project with items', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    project.items.push(createItem('text', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] }));
    saveProject(project, storage);
    expect(loadProject(storage)).toEqual(project);
  });

  it('returns null when nothing is saved', () => {
    expect(loadProject(memoryStorage())).toBeNull();
  });

  it('returns null for corrupt JSON', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, '{nope');
    expect(loadProject(storage)).toBeNull();
  });

  it('returns null for data that is not a project', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ name: 'x', items: [{ id: 1 }] }));
    expect(loadProject(storage)).toBeNull();
  });

  it('rejects text items without text properties', () => {
    const storage = memoryStorage();
    const project = defaultProject();
    const text = createItem('text', { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [] });
    delete text.text;
    project.items.push(text);
    storage.setItem(STORAGE_KEY, JSON.stringify(project));
    expect(loadProject(storage)).toBeNull();
  });

  it('returns null when storage is unavailable', () => {
    expect(loadProject(null)).toBeNull();
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/store`
Expected: FAIL — cannot resolve `./editorStore` / `./persistence`.

- [ ] **Step 4: Implement the store and persistence**

```ts title="src/store/editorStore.ts"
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
import { createItem } from '../model/createItem';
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
          const item = createItem(type, {
            center: opts.center ?? { x: project.width / 2, y: project.height / 2 },
            time,
            projectDuration: project.duration,
            existing: project.items,
            iconName: opts.iconName,
          });
          set({ project: { ...project, items: [...project.items, item] }, selectedId: item.id });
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

/** Starts a continuous edit (e.g. dragging a timeline bar); intermediate updates are not recorded. */
export function beginGesture(store: EditorStore): void {
  gestureStart = store.getState().project;
  store.temporal.getState().pause();
}

/** Ends a continuous edit, recording it as one undo step if it changed anything. */
export function endGesture(store: EditorStore): void {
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

```ts title="src/store/persistence.ts"
import type { Project } from '../model/types';

export const STORAGE_KEY = 'motion-poc:project';

const ITEM_TYPES = new Set(['rect', 'circle', 'line', 'arrow', 'text', 'icon']);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object';

function isItemLike(value: unknown): boolean {
  if (!isObject(value)) return false;
  return (
    typeof value.id === 'string' &&
    ITEM_TYPES.has(value.type as string) &&
    [value.x, value.y, value.width, value.height, value.rotation, value.opacity, value.start, value.end].every(isNumber) &&
    isObject(value.style) &&
    isObject(value.animIn) &&
    isObject(value.animOut) &&
    (value.type !== 'text' || isObject(value.text)) &&
    (value.type !== 'icon' || isObject(value.icon))
  );
}

export function isProject(value: unknown): value is Project {
  return (
    isObject(value) &&
    typeof value.name === 'string' &&
    typeof value.background === 'string' &&
    isNumber(value.width) &&
    isNumber(value.height) &&
    isNumber(value.duration) &&
    Array.isArray(value.items) &&
    value.items.every(isItemLike)
  );
}

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadProject(storage: Pick<Storage, 'getItem'> | null = browserStorage()): Project | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isProject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveProject(project: Project, storage: Pick<Storage, 'setItem'> | null = browserStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    // Storage full or blocked: autosave is best effort.
  }
}
```

```ts title="src/store/useEditor.ts"
import { createEditorStore } from './editorStore';
import { loadProject } from './persistence';

export const useEditor = createEditorStore(loadProject() ?? undefined);
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/store`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/store
git commit -m "feat: add editor store with undo gestures and autosave persistence"
```

---

### Task 4: Icons and scene description

**Files:**
- Create: `src/icons/lucide.ts`, `src/icons/iconImages.ts`, `src/render/describe.ts`
- Test: `src/icons/lucide.test.ts`, `src/render/describe.test.ts`

**Interfaces:**
- Consumes: `Item`, `TextProps`, `Resolved`, `REST`, `FONT_FAMILY`, `LINE_HEIGHT`, `pillPadding`, `clamp`.
- Produces:
  - `type IconNode = [string, Record<string, string>][]`, `ICON_NAMES: string[]`, `FEATURED_ICONS: string[]`, `getIconNode(name)`, `iconSvg(name, color, strokeWidth, size): string | null`, `searchIcons(query, limit?): string[]`
  - `loadIconImage(name, color, strokeWidth, size): Promise<HTMLImageElement | undefined>`, `getIconImage: IconLookup`, `subscribeIconImages(fn): () => void`, `iconImagesVersion(): number`
  - `type NodeKind = 'Rect' | 'Ellipse' | 'Line' | 'Arrow' | 'Text' | 'Image'`, `interface NodeDesc { kind; config: Record<string, unknown> }`, `interface GroupDesc { x; y; offsetX; offsetY; rotation; scaleX; scaleY; opacity }`, `interface ItemDesc { group; children }`, `type IconLookup = (name, color, strokeWidth, size) => CanvasImageSource | undefined`, `iconRenderSize(item): number`, `describeItem(item, resolved, getIcon): ItemDesc`

- [ ] **Step 1: Write the failing tests**

```ts title="src/icons/lucide.test.ts"
import { describe, expect, it } from 'vitest';
import { FEATURED_ICONS, getIconNode, ICON_NAMES, iconSvg, searchIcons } from './lucide';

describe('iconSvg', () => {
  it('builds a colored, sized SVG for a known icon', () => {
    const svg = iconSvg('database', '#ff0000', 2, 64)!;
    expect(svg).toContain('stroke="#ff0000"');
    expect(svg).toContain('width="64"');
    expect(svg).toContain('<ellipse');
  });

  it('returns null for unknown icons', () => {
    expect(iconSvg('not-a-real-icon', '#fff', 2, 24)).toBeNull();
  });

  it('replaces currentColor fills with the chosen color', () => {
    const name = ICON_NAMES.find((n) => getIconNode(n)!.some(([, attrs]) => attrs.fill === 'currentColor'))!;
    expect(iconSvg(name, '#00ff00', 2, 24)).not.toContain('currentColor');
  });
});

describe('searchIcons', () => {
  it('lists featured tech icons first when the query is empty', () => {
    expect(searchIcons('').slice(0, 3)).toEqual(FEATURED_ICONS.slice(0, 3));
  });

  it('ranks name prefix matches first', () => {
    expect(searchIcons('data')[0].startsWith('data')).toBe(true);
  });

  it('matches icon tags', () => {
    expect(searchIcons('storage')).toContain('database');
  });

  it('respects the limit', () => {
    expect(searchIcons('', 10)).toHaveLength(10);
  });
});
```

```ts title="src/render/describe.test.ts"
import { describe, expect, it } from 'vitest';
import { describeItem, iconRenderSize, type IconLookup } from './describe';
import { REST } from '../engine/resolveItem';
import { createItem, defaultLabel } from '../model/createItem';
import type { Item, ItemType } from '../model/types';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const noIcons: IconLookup = () => undefined;
const make = (type: ItemType, over: Partial<Item> = {}): Item => ({
  ...createItem(type, { center: { x: 200, y: 100 }, time: 0, projectDuration: 10, existing: [], measure }),
  ...over,
});
const kinds = (item: Item, resolved = REST, icons = noIcons) => describeItem(item, resolved, icons).children.map((c) => c.kind);

describe('describeItem group', () => {
  it('sits at the item center plus the animation offset', () => {
    const rect = make('rect', { x: 10, y: 20, width: 100, height: 50, rotation: 30, opacity: 0.5 });
    const { group } = describeItem(rect, { ...REST, dx: 5, dy: -5, scale: 0.8, opacity: 0.5 }, noIcons);
    expect(group).toEqual({ x: 65, y: 40, offsetX: 50, offsetY: 25, rotation: 30, scaleX: 0.8, scaleY: 0.8, opacity: 0.25 });
  });
});

describe('describeItem shapes', () => {
  it('draws a rect with a centered label', () => {
    const rect = make('rect', { text: defaultLabel() });
    const { children } = describeItem(rect, REST, noIcons);
    expect(children.map((c) => c.kind)).toEqual(['Rect', 'Text']);
    expect(children[1].config).toMatchObject({ text: 'Label', align: 'center', verticalAlign: 'middle', width: rect.width });
  });

  it('caps the corner radius at half the shortest side', () => {
    const rect = make('rect', { width: 100, height: 40, style: { ...make('rect').style, cornerRadius: 999 } });
    expect(describeItem(rect, REST, noIcons).children[0].config.cornerRadius).toBe(20);
  });

  it('draws circles as ellipses filling the box', () => {
    const circle = make('circle', { width: 200, height: 100 });
    expect(describeItem(circle, REST, noIcons).children[0]).toMatchObject({
      kind: 'Ellipse',
      config: { x: 100, y: 50, radiusX: 100, radiusY: 50 },
    });
  });

  it('draws lines only up to the draw progress', () => {
    const line = make('line', { width: 300, height: 24 });
    const { children } = describeItem(line, { ...REST, drawProgress: 0.5 }, noIcons);
    expect(children).toHaveLength(1);
    expect(children[0]).toMatchObject({ kind: 'Line', config: { points: [0, 12, 150, 12] } });
  });

  it('omits a line with no progress', () => {
    expect(kinds(make('line'), { ...REST, drawProgress: 0 })).toEqual([]);
  });

  it('gives arrows a pointer filled with the stroke color', () => {
    const arrow = make('arrow');
    const [node] = describeItem(arrow, REST, noIcons).children;
    expect(node.kind).toBe('Arrow');
    expect(node.config.fill).toBe(arrow.style.stroke);
  });
});

describe('describeItem text', () => {
  it('slices text for the typewriter and left-aligns while typing', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, content: 'Hello world' } });
    const [node] = describeItem(text, { ...REST, textProgress: 0.5 }, noIcons).children;
    expect(node.config).toMatchObject({ text: 'Hello ', align: 'left' });
  });

  it('draws a pill behind the text when enabled', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, pill: { enabled: true, color: '#333333', padding: 16 } } });
    const { children } = describeItem(text, REST, noIcons);
    expect(children.map((c) => c.kind)).toEqual(['Rect', 'Text']);
    expect(children[0].config.fill).toBe('#333333');
    expect(children[1].config.x).toBe(16);
  });
});

describe('describeItem icons', () => {
  it('draws the icon image looked up at the render size bucket', () => {
    const image = {} as CanvasImageSource;
    const calls: unknown[][] = [];
    const lookup: IconLookup = (...args) => {
      calls.push(args);
      return image;
    };
    const icon = make('icon', { width: 160, height: 160 });
    const [node] = describeItem(icon, REST, lookup).children;
    expect(calls).toEqual([['database', icon.style.stroke, icon.style.strokeWidth, 160]]);
    expect(node).toMatchObject({ kind: 'Image', config: { width: 160, height: 160, image } });
  });

  it('skips icons whose image is not loaded yet', () => {
    expect(kinds(make('icon'))).toEqual([]);
  });

  it('rounds the render size up to 32 px buckets', () => {
    expect(iconRenderSize({ width: 100, height: 60 })).toBe(128);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/icons src/render`
Expected: FAIL — cannot resolve `./lucide` / `./describe`.

- [ ] **Step 3: Implement icons and describeItem**

```ts title="src/icons/lucide.ts"
import iconNodesJson from 'lucide-static/icon-nodes.json';
import iconTagsJson from 'lucide-static/tags.json';

export type IconNode = [tag: string, attrs: Record<string, string>][];

const NODES = iconNodesJson as unknown as Record<string, IconNode>;
const TAGS = iconTagsJson as unknown as Record<string, string[]>;

export const ICON_NAMES = Object.keys(NODES);

/** Shown first in the picker: the vocabulary of tech explainers. */
export const FEATURED_ICONS = [
  'database', 'server', 'cloud', 'cpu', 'hard-drive', 'network', 'code', 'braces', 'terminal',
  'table', 'file', 'folder', 'lock', 'key-round', 'user', 'users', 'globe', 'zap', 'git-branch',
  'layers', 'box', 'container', 'search', 'arrow-right', 'check', 'x', 'ban', 'cog', 'shield',
  'activity', 'clock', 'timer', 'gauge', 'link', 'workflow', 'list-checks', 'toggle-right',
  'message-square', 'mail', 'bell', 'chart-bar', 'smartphone', 'monitor', 'wifi', 'package',
  'rocket', 'bug', 'refresh-cw', 'shuffle', 'split', 'merge', 'scale', 'sparkles',
].filter((name) => name in NODES);

export function getIconNode(name: string): IconNode | undefined {
  return NODES[name];
}

const escapeAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function iconSvg(name: string, color: string, strokeWidth: number, size: number): string | null {
  const node = NODES[name];
  if (!node) return null;
  const body = node
    .map(([tag, attrs]) => {
      const attributes = Object.entries(attrs)
        .map(([key, value]) => `${key}="${escapeAttr(value === 'currentColor' ? color : value)}"`)
        .join(' ');
      return `<${tag} ${attributes}/>`;
    })
    .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" ` +
    `fill="none" stroke="${escapeAttr(color)}" stroke-width="${strokeWidth}" stroke-linecap="round" ` +
    `stroke-linejoin="round">${body}</svg>`
  );
}

export function searchIcons(query: string, limit = 150): string[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    const featured = new Set(FEATURED_ICONS);
    return [...FEATURED_ICONS, ...ICON_NAMES.filter((name) => !featured.has(name))].slice(0, limit);
  }
  const prefix: string[] = [];
  const contains: string[] = [];
  const tagged: string[] = [];
  for (const name of ICON_NAMES) {
    if (name.startsWith(q)) prefix.push(name);
    else if (name.includes(q)) contains.push(name);
    else if (TAGS[name]?.some((tag) => tag.includes(q))) tagged.push(name);
  }
  return [...prefix, ...contains, ...tagged].slice(0, limit);
}
```

```ts title="src/icons/iconImages.ts"
import type { IconLookup } from '../render/describe';
import { iconSvg } from './lucide';

const cache = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<HTMLImageElement | undefined>>();
const listeners = new Set<() => void>();
let version = 0;

const keyOf = (name: string, color: string, strokeWidth: number, size: number) =>
  `${name}|${color}|${strokeWidth}|${size}`;

/** Rasterizes a Lucide icon at `size` px in the given color; cached per (name, color, stroke, size). */
export function loadIconImage(
  name: string,
  color: string,
  strokeWidth: number,
  size: number,
): Promise<HTMLImageElement | undefined> {
  const key = keyOf(name, color, strokeWidth, size);
  const cached = cache.get(key);
  if (cached) return Promise.resolve(cached);
  let request = pending.get(key);
  if (!request) {
    const svg = iconSvg(name, color, strokeWidth, size);
    request = !svg
      ? Promise.resolve(undefined)
      : new Promise((resolve) => {
          const image = new Image(size, size);
          image.onload = () => {
            cache.set(key, image);
            pending.delete(key);
            version++;
            listeners.forEach((listener) => listener());
            resolve(image);
          };
          image.onerror = () => {
            pending.delete(key);
            resolve(undefined);
          };
          image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        });
    pending.set(key, request);
  }
  return request;
}

/** Returns the cached image, starting a load (and notifying subscribers when done) if missing. */
export const getIconImage: IconLookup = (name, color, strokeWidth, size) => {
  const image = cache.get(keyOf(name, color, strokeWidth, size));
  if (!image) void loadIconImage(name, color, strokeWidth, size);
  return image;
};

export function subscribeIconImages(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function iconImagesVersion(): number {
  return version;
}
```

```ts title="src/render/describe.ts"
import type { Item, TextProps } from '../model/types';
import type { Resolved } from '../engine/resolveItem';
import { FONT_FAMILY, LINE_HEIGHT, pillPadding } from '../model/textFit';
import { clamp } from '../model/math';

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
}

export type IconLookup = (
  name: string,
  color: string,
  strokeWidth: number,
  size: number,
) => CanvasImageSource | undefined;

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

export function describeItem(item: Item, r: Resolved, getIcon: IconLookup): ItemDesc {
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
      if (length <= 0) break;
      const config: Record<string, unknown> = {
        points: [0, h / 2, length, h / 2],
        stroke,
        strokeWidth,
        lineCap: 'round',
        lineJoin: 'round',
      };
      if (item.type === 'arrow') {
        const head = strokeWidth * 3 + 6;
        Object.assign(config, { fill: stroke, pointerLength: head, pointerWidth: head });
      }
      children.push({ kind: item.type === 'arrow' ? 'Arrow' : 'Line', config });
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
  return { group, children };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/icons src/render`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/icons src/render
git commit -m "feat: add Lucide icon rendering and shared scene description"
```

---

### Task 5: App shell and interactive canvas

**Files:**
- Create: `src/main.tsx`, `src/styles.css`, `src/render/fonts.ts`, `src/app/App.tsx`, `src/app/usePlayback.ts`, `src/app/useShortcuts.ts`
- Create: `src/ui/Icon.tsx`, `src/ui/IconButton.tsx`, `src/ui/useElementSize.ts`, `src/ui/typeIcons.ts`
- Create: `src/canvas/NodeView.tsx`, `src/canvas/EditorStage.tsx`, `src/canvas/transformMath.ts`, `src/panels/libraryDrag.ts`
- Create (placeholders replaced in Tasks 6–8): `src/panels/LibraryPanel.tsx`, `src/panels/PropertiesPanel.tsx`, `src/panels/TopBar.tsx`, `src/timeline/Timeline.tsx`
- Test: `src/canvas/transformMath.test.ts`

**Interfaces:**
- Consumes: `useEditor`, `resolveItem`, `Resolved`, `describeItem`, `getIconImage`, `subscribeIconImages`, `iconImagesVersion`, `getIconNode`.
- Produces: `dragPatch(item, r, nodeX, nodeY): Partial<Item>`, `transformPatch(item, r, node: NodeTransform): Partial<Item>`, `interface NodeTransform { x; y; scaleX; scaleY; rotation }`; `<Icon name size? strokeWidth? />`, `<IconButton icon title onClick disabled? />`, `useElementSize(ref)`, `TYPE_ICON: Record<ItemType, string>`; `startLibraryDrag(dt, data)`, `hasLibraryDrag(dt)`, `readLibraryDrag(dt)`, `interface LibraryDragData { type: ItemType; iconName?: string }`; `ensureFonts(): Promise<void>`; components `App`, `EditorStage`; panel components with signatures `LibraryPanel()`, `PropertiesPanel()`, `TopBar({ onExport })`, `Timeline()`.

- [ ] **Step 1: Write the failing transform math test**

```ts title="src/canvas/transformMath.test.ts"
import { describe, expect, it } from 'vitest';
import { dragPatch, transformPatch } from './transformMath';
import { REST } from '../engine/resolveItem';
import { createItem } from '../model/createItem';
import type { Item, ItemType } from '../model/types';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;
const make = (type: ItemType, over: Partial<Item> = {}): Item => ({
  ...createItem(type, { center: { x: 0, y: 0 }, time: 0, projectDuration: 10, existing: [], measure }),
  ...over,
});

describe('dragPatch', () => {
  it('turns the dropped group center into the rest top-left', () => {
    const rect = make('rect', { width: 100, height: 50 });
    expect(dragPatch(rect, REST, 300, 200)).toEqual({ x: 250, y: 175 });
  });

  it('removes the animation offset when dragged mid-slide', () => {
    const rect = make('rect', { width: 100, height: 50 });
    expect(dragPatch(rect, { ...REST, dy: 30 }, 300, 230)).toEqual({ x: 250, y: 175 });
  });
});

describe('transformPatch', () => {
  it('resizes around the center', () => {
    const rect = make('rect', { width: 100, height: 50 });
    expect(transformPatch(rect, REST, { x: 300, y: 200, scaleX: 2, scaleY: 1, rotation: 0 })).toEqual({
      x: 200, y: 175, width: 200, height: 50, rotation: 0,
    });
  });

  it('divides out the animation scale when resized mid-pop', () => {
    const rect = make('rect', { width: 100, height: 50 });
    const patch = transformPatch(rect, { ...REST, scale: 0.5 }, { x: 300, y: 200, scaleX: 1, scaleY: 0.5, rotation: 0 });
    expect(patch).toMatchObject({ width: 200, height: 50 });
  });

  it('keeps line thickness box height', () => {
    const line = make('line', { width: 300, height: 24 });
    expect(transformPatch(line, REST, { x: 0, y: 0, scaleX: 1.5, scaleY: 3, rotation: 45.123 })).toMatchObject({
      width: 450, height: 24, rotation: 45.12,
    });
  });

  it('scales text font size and pill padding instead of the box', () => {
    const base = make('text');
    const text = make('text', { text: { ...base.text!, pill: { enabled: true, color: '#333333', padding: 16 } } });
    const patch = transformPatch(text, REST, { x: 500, y: 400, scaleX: 2, scaleY: 2, rotation: 0 });
    expect(patch.text).toMatchObject({ fontSize: 128, pill: { padding: 32 } });
    expect(patch.x! + text.width / 2).toBeCloseTo(500);
    expect(patch.y! + text.height / 2).toBeCloseTo(400);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/canvas`
Expected: FAIL — cannot resolve `./transformMath`.

- [ ] **Step 3: Implement transform math**

```ts title="src/canvas/transformMath.ts"
import type { Item } from '../model/types';
import type { Resolved } from '../engine/resolveItem';
import { round2 } from '../model/math';

export interface NodeTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

/**
 * The editor draws items with their animation applied (offset dx/dy, scale) and the Konva group
 * positioned at the item center. These helpers convert the dragged/transformed node back into the
 * item's rest pose, so editing mid-animation never bakes the animation into the item.
 */
export function dragPatch(item: Item, r: Resolved, nodeX: number, nodeY: number): Partial<Item> {
  return { x: round2(nodeX - r.dx - item.width / 2), y: round2(nodeY - r.dy - item.height / 2) };
}

export function transformPatch(item: Item, r: Resolved, node: NodeTransform): Partial<Item> {
  const sx = node.scaleX / r.scale;
  const sy = node.scaleY / r.scale;
  const cx = node.x - r.dx;
  const cy = node.y - r.dy;
  const rotation = round2(node.rotation);
  if (item.type === 'text' && item.text) {
    // Text boxes are sized by their content, so resizing scales the type instead; the store re-fits the box.
    const text = {
      ...item.text,
      fontSize: Math.max(8, Math.round(item.text.fontSize * sy)),
      pill: { ...item.text.pill, padding: Math.round(item.text.pill.padding * sy) },
    };
    return { text, rotation, x: round2(cx - item.width / 2), y: round2(cy - item.height / 2) };
  }
  const isLine = item.type === 'line' || item.type === 'arrow';
  const width = Math.max(4, item.width * sx);
  const height = isLine ? item.height : Math.max(4, item.height * sy);
  return { x: round2(cx - width / 2), y: round2(cy - height / 2), width: round2(width), height: round2(height), rotation };
}
```

Run: `npx vitest run src/canvas` — Expected: PASS.

- [ ] **Step 4: Add UI primitives, fonts and drag helpers**

```ts title="src/render/fonts.ts"
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import { FONT_FAMILY } from '../model/textFit';

/** Canvas text only uses a web font once it's loaded, so load every weight before drawing or measuring. */
export async function ensureFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all([400, 500, 600, 700].map((weight) => document.fonts.load(`${weight} 48px ${FONT_FAMILY}`)));
}
```

```tsx title="src/ui/Icon.tsx"
import { createElement } from 'react';
import { getIconNode } from '../icons/lucide';

interface IconProps {
  name: string;
  size?: number;
  strokeWidth?: number;
}

export function Icon({ name, size = 16, strokeWidth = 2 }: IconProps) {
  const node = getIconNode(name);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {node?.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </svg>
  );
}
```

```tsx title="src/ui/IconButton.tsx"
import { Icon } from './Icon';

interface IconButtonProps {
  icon: string;
  title: string;
  onClick: () => void;
  disabled?: boolean;
}

export function IconButton({ icon, title, onClick, disabled }: IconButtonProps) {
  return (
    <button type="button" className="icon-button" title={title} aria-label={title} onClick={onClick} disabled={disabled}>
      <Icon name={icon} size={16} />
    </button>
  );
}
```

```ts title="src/ui/useElementSize.ts"
import { useLayoutEffect, useState, type RefObject } from 'react';

export function useElementSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}
```

```ts title="src/ui/typeIcons.ts"
import type { ItemType } from '../model/types';

export const TYPE_ICON: Record<ItemType, string> = {
  rect: 'square',
  circle: 'circle',
  line: 'minus',
  arrow: 'move-right',
  text: 'type',
  icon: 'image',
};
```

```ts title="src/panels/libraryDrag.ts"
import type { ItemType } from '../model/types';

const MIME = 'application/x-motion-item';

export interface LibraryDragData {
  type: ItemType;
  iconName?: string;
}

export function startLibraryDrag(dataTransfer: DataTransfer, data: LibraryDragData): void {
  dataTransfer.setData(MIME, JSON.stringify(data));
  dataTransfer.effectAllowed = 'copy';
}

export function hasLibraryDrag(dataTransfer: DataTransfer): boolean {
  return dataTransfer.types.includes(MIME);
}

export function readLibraryDrag(dataTransfer: DataTransfer): LibraryDragData | null {
  try {
    const raw = dataTransfer.getData(MIME);
    return raw ? (JSON.parse(raw) as LibraryDragData) : null;
  } catch {
    return null;
  }
}
```

- [ ] **Step 5: Build the editor canvas**

```tsx title="src/canvas/NodeView.tsx"
import type { ComponentType } from 'react';
import { Arrow, Ellipse, Image, Line, Rect, Text } from 'react-konva';
import type { NodeDesc, NodeKind } from '../render/describe';

const COMPONENTS = { Rect, Ellipse, Line, Arrow, Text, Image } as unknown as Record<
  NodeKind,
  ComponentType<Record<string, unknown>>
>;

/** Draws one described node; hit-testing is done by the item's invisible hitbox instead. */
export function NodeView({ desc }: { desc: NodeDesc }) {
  const Component = COMPONENTS[desc.kind];
  return <Component {...desc.config} listening={false} />;
}
```

```tsx title="src/canvas/EditorStage.tsx"
import { useEffect, useRef, useSyncExternalStore, type DragEvent } from 'react';
import { Group, Layer, Rect, Stage, Transformer } from 'react-konva';
import type Konva from 'konva';
import { useEditor } from '../store/useEditor';
import { resolveItem } from '../engine/resolveItem';
import { describeItem } from '../render/describe';
import { getIconImage, iconImagesVersion, subscribeIconImages } from '../icons/iconImages';
import { hasLibraryDrag, readLibraryDrag } from '../panels/libraryDrag';
import { useElementSize } from '../ui/useElementSize';
import { NodeView } from './NodeView';
import { dragPatch, transformPatch } from './transformMath';
import type { Item } from '../model/types';

const PADDING = 32;
const ACCENT = '#f5a524';

function anchorsFor(item: Item): string[] {
  if (item.type === 'line' || item.type === 'arrow') return ['middle-left', 'middle-right'];
  if (item.type === 'text' || item.type === 'icon') return ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
  return ['top-left', 'top-center', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'];
}

export function EditorStage() {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const selectedId = useEditor((s) => s.selectedId);
  const { select, updateItem, addItem, setPlaying } = useEditor.getState();
  useSyncExternalStore(subscribeIconImages, iconImagesVersion);

  const wrapRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(wrapRef);
  const scale =
    size.width > 0 && size.height > 0
      ? Math.max(0.01, Math.min((size.width - PADDING * 2) / project.width, (size.height - PADDING * 2) / project.height))
      : 0;
  const originX = (size.width - project.width * scale) / 2;
  const originY = (size.height - project.height * scale) / 2;

  const groupRefs = useRef(new Map<string, Konva.Group>());
  const transformerRef = useRef<Konva.Transformer>(null);
  const selected = project.items.find((item) => item.id === selectedId) ?? null;

  // Item groups mount/unmount as the playhead moves, so re-attach the transformer after every render.
  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const node = selected ? groupRefs.current.get(selected.id) : undefined;
    transformer.nodes(node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  });

  const toProjectPoint = (clientX: number, clientY: number) => {
    const rect = wrapRef.current!.getBoundingClientRect();
    return { x: (clientX - rect.left - originX) / scale, y: (clientY - rect.top - originY) / scale };
  };

  const onDrop = (event: DragEvent) => {
    const data = readLibraryDrag(event.dataTransfer);
    if (!data || scale === 0) return;
    event.preventDefault();
    addItem(data.type, { center: toProjectPoint(event.clientX, event.clientY), iconName: data.iconName });
  };

  return (
    <div
      className="stage-wrap"
      ref={wrapRef}
      onDragOver={(event) => {
        if (hasLibraryDrag(event.dataTransfer)) event.preventDefault();
      }}
      onDrop={onDrop}
    >
      {scale > 0 && (
        <Stage
          width={size.width}
          height={size.height}
          onMouseDown={(event) => {
            if (event.target === event.target.getStage()) select(null);
          }}
        >
          <Layer>
            <Group x={originX} y={originY} scaleX={scale} scaleY={scale}>
              <Rect
                width={project.width}
                height={project.height}
                fill={project.background}
                shadowColor="black"
                shadowBlur={40}
                shadowOpacity={0.6}
                onMouseDown={() => select(null)}
              />
              <Group clipX={0} clipY={0} clipWidth={project.width} clipHeight={project.height}>
                {project.items.map((item) => {
                  const resolved = resolveItem(item, time);
                  if (!resolved.visible) return null;
                  const { group, children } = describeItem(item, resolved, getIconImage);
                  return (
                    <Group
                      key={item.id}
                      {...group}
                      ref={(node) => {
                        if (node) groupRefs.current.set(item.id, node);
                        else groupRefs.current.delete(item.id);
                      }}
                      draggable
                      onMouseDown={() => select(item.id)}
                      onDragStart={() => {
                        setPlaying(false);
                        select(item.id);
                      }}
                      onDragEnd={(event) => {
                        updateItem(item.id, dragPatch(item, resolved, event.target.x(), event.target.y()));
                      }}
                      onTransformEnd={(event) => {
                        const node = event.target;
                        const patch = transformPatch(item, resolved, {
                          x: node.x(),
                          y: node.y(),
                          scaleX: node.scaleX(),
                          scaleY: node.scaleY(),
                          rotation: node.rotation(),
                        });
                        // react-konva only re-applies props that changed; scale props didn't, so reset by hand.
                        node.scaleX(resolved.scale);
                        node.scaleY(resolved.scale);
                        updateItem(item.id, patch);
                      }}
                    >
                      <Rect width={item.width} height={item.height} fill="transparent" />
                      {children.map((child, index) => (
                        <NodeView key={index} desc={child} />
                      ))}
                    </Group>
                  );
                })}
              </Group>
            </Group>
            <Transformer
              ref={transformerRef}
              enabledAnchors={selected ? anchorsFor(selected) : []}
              keepRatio={selected?.type === 'text' || selected?.type === 'icon'}
              flipEnabled={false}
              rotateAnchorOffset={28}
              anchorSize={9}
              anchorStroke={ACCENT}
              anchorFill="#111111"
              borderStroke={ACCENT}
              boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 8 || Math.abs(newBox.height) < 8 ? oldBox : newBox)}
              onMouseDown={(event) => {
                event.cancelBubble = true;
              }}
            />
          </Layer>
        </Stage>
      )}
    </div>
  );
}
```

- [ ] **Step 6: Add playback, shortcuts, layout and entry point**

```ts title="src/app/usePlayback.ts"
import { useEffect } from 'react';
import { useEditor } from '../store/useEditor';

/** Advances the playhead in real time while `playing`, stopping at the end. */
export function usePlayback(): void {
  const playing = useEditor((s) => s.playing);
  useEffect(() => {
    if (!playing) return;
    const { project, time, setTime } = useEditor.getState();
    if (time >= project.duration) setTime(0);
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const { time: current, project: currentProject, setTime: set, setPlaying } = useEditor.getState();
      const next = current + (now - last) / 1000;
      last = now;
      if (next >= currentProject.duration) {
        set(currentProject.duration);
        setPlaying(false);
        return;
      }
      set(next);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
}
```

```ts title="src/app/useShortcuts.ts"
import { useEffect } from 'react';
import { useEditor } from '../store/useEditor';

export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const state = useEditor.getState();
      const history = useEditor.temporal.getState();
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (key === ' ') {
        event.preventDefault();
        // A focused button would also "click" on keyup; blur it so Space only toggles playback.
        if (target instanceof HTMLButtonElement) target.blur();
        state.togglePlaying();
      } else if ((key === 'delete' || key === 'backspace') && state.selectedId) {
        event.preventDefault();
        state.removeItem(state.selectedId);
      } else if (mod && key === 'd' && state.selectedId) {
        event.preventDefault();
        state.duplicateItem(state.selectedId);
      } else if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) history.redo();
        else history.undo();
      } else if (mod && key === 'y') {
        event.preventDefault();
        history.redo();
      } else if (key === 'escape') {
        state.select(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
```

Placeholders so the shell compiles (replaced in Tasks 6–8):

```tsx title="src/panels/LibraryPanel.tsx"
export function LibraryPanel() {
  return <aside className="panel library" />;
}
```

```tsx title="src/panels/PropertiesPanel.tsx"
export function PropertiesPanel() {
  return <aside className="panel props" />;
}
```

```tsx title="src/panels/TopBar.tsx"
export function TopBar(_props: { onExport: () => void }) {
  return <header className="topbar" />;
}
```

```tsx title="src/timeline/Timeline.tsx"
export function Timeline() {
  return <section className="timeline" />;
}
```

```tsx title="src/app/App.tsx"
import { useState } from 'react';
import { EditorStage } from '../canvas/EditorStage';
import { LibraryPanel } from '../panels/LibraryPanel';
import { PropertiesPanel } from '../panels/PropertiesPanel';
import { TopBar } from '../panels/TopBar';
import { Timeline } from '../timeline/Timeline';
import { usePlayback } from './usePlayback';
import { useShortcuts } from './useShortcuts';

export function App() {
  usePlayback();
  useShortcuts();
  const [exporting, setExporting] = useState(false);
  return (
    <div className="app">
      <TopBar onExport={() => setExporting(true)} />
      <LibraryPanel />
      <main className="canvas-area">
        <EditorStage />
      </main>
      <PropertiesPanel />
      <Timeline />
      {exporting && null}
    </div>
  );
}
```

```tsx title="src/main.tsx"
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './app/App';
import { ensureFonts } from './render/fonts';
import { useEditor } from './store/useEditor';
import { saveProject } from './store/persistence';

let saveTimer: number | undefined;
useEditor.subscribe((state, previous) => {
  if (state.project === previous.project) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => saveProject(state.project), 300);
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

```css title="src/styles.css"
:root {
  --bg: #09090b;
  --panel: #111113;
  --panel-2: #17171a;
  --panel-3: #1f1f23;
  --border: #26262b;
  --border-strong: #35353c;
  --row-line: #1a1a1d;
  --text: #e8e8ec;
  --muted: #8b8b95;
  --faint: #5d5d66;
  --accent: #f5a524;
  --accent-weak: rgba(245, 165, 36, 0.14);
  --danger: #f2555a;
  --radius: 8px;
  color-scheme: dark;
  font-family: 'Inter', system-ui, sans-serif;
  font-size: 13px;
  color: var(--text);
  background: var(--bg);
}

* { box-sizing: border-box; }
html, body, #root { height: 100%; margin: 0; }
body { background: var(--bg); overflow: hidden; }
button, input, select, textarea { font: inherit; color: inherit; }

.app {
  display: grid;
  height: 100vh;
  grid-template-columns: 248px minmax(0, 1fr) 288px;
  grid-template-rows: 52px minmax(0, 1fr) 232px;
  grid-template-areas: 'top top top' 'lib canvas props' 'time time time';
}

.topbar { grid-area: top; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 0 12px; background: var(--panel); border-bottom: 1px solid var(--border); }
.library { grid-area: lib; }
.canvas-area { grid-area: canvas; position: relative; min-width: 0; min-height: 0; background: radial-gradient(circle at 50% 40%, #151518, var(--bg) 70%); }
.props { grid-area: props; }
.timeline { grid-area: time; }
.stage-wrap { position: absolute; inset: 0; }

/* panels */
.panel { display: flex; flex-direction: column; min-height: 0; overflow: hidden; background: var(--panel); border-right: 1px solid var(--border); }
.props { overflow-y: auto; border-right: 0; border-left: 1px solid var(--border); }
.panel-title { margin: 0; padding: 14px 14px 8px; font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }

.shape-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; padding: 0 12px 8px; }
.shape-btn { display: flex; align-items: center; gap: 8px; padding: 9px 10px; text-align: left; background: var(--panel-2); border: 1px solid var(--border); border-radius: var(--radius); cursor: grab; }
.shape-btn:hover { background: var(--panel-3); border-color: var(--border-strong); }
.shape-btn:active { cursor: grabbing; }

.icon-picker { display: flex; flex: 1; flex-direction: column; gap: 8px; min-height: 0; padding: 0 12px 12px; }
.section .icon-picker { padding: 0; }
.search { width: 100%; padding: 8px 10px; background: var(--panel-2); border: 1px solid var(--border); border-radius: var(--radius); outline: none; }
.search:focus { border-color: var(--accent); }
.icon-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(36px, 1fr)); align-content: start; gap: 4px; min-height: 0; overflow-y: auto; }
.props .icon-grid { max-height: 200px; }
.icon-btn { display: grid; place-items: center; aspect-ratio: 1; color: var(--text); background: transparent; border: 1px solid transparent; border-radius: 6px; cursor: grab; }
.icon-btn:hover { background: var(--panel-3); border-color: var(--border); }
.icon-btn.active { background: var(--accent-weak); border-color: var(--accent); }
.empty { grid-column: 1 / -1; margin: 8px 0; color: var(--muted); }

/* fields */
.section { padding: 12px 14px; border-bottom: 1px solid var(--border); }
.section-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.section-head h4 { margin: 0; font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
.section-body { display: flex; flex-direction: column; gap: 6px; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.field { display: flex; align-items: center; gap: 6px; min-width: 0; height: 30px; padding: 0 8px; background: var(--panel-2); border: 1px solid var(--border); border-radius: 6px; }
.field:focus-within { border-color: var(--accent); }
.field-label { font-size: 11px; color: var(--muted); white-space: nowrap; }
.field input[type='number'], .field select { flex: 1; width: 100%; min-width: 0; text-align: right; background: transparent; border: 0; outline: none; }
.field select { text-align: left; cursor: pointer; }
.field select option { background: var(--panel-2); }
.field input[type='color'] { width: 28px; height: 20px; margin-left: auto; padding: 0; background: none; border: 1px solid var(--border-strong); border-radius: 4px; cursor: pointer; }
.field input[type='color']:disabled { opacity: 0.3; cursor: default; }
.field input[type='checkbox'] { margin: 0; accent-color: var(--accent); }
.field-suffix { font-size: 11px; color: var(--faint); }
.textarea { width: 100%; min-height: 64px; padding: 8px; resize: vertical; background: var(--panel-2); border: 1px solid var(--border); border-radius: 6px; outline: none; }
.textarea:focus { border-color: var(--accent); }
.toggle-row { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.toggle-row input { accent-color: var(--accent); }

.props-head { display: flex; align-items: center; gap: 6px; padding: 10px 10px 10px 8px; border-bottom: 1px solid var(--border); }
.name-input { flex: 1; min-width: 0; padding: 5px 8px; font-weight: 600; background: transparent; border: 1px solid transparent; border-radius: 6px; outline: none; }
.name-input:hover { border-color: var(--border); }
.name-input:focus { background: var(--panel-2); border-color: var(--accent); }
.icon-actions { display: flex; gap: 2px; }
.empty-state { padding: 24px 16px; line-height: 1.55; color: var(--muted); }
.hint { font-size: 12px; color: var(--faint); }
.link-btn { padding: 0; font-size: 12px; color: var(--accent); background: none; border: 0; cursor: pointer; }

/* buttons */
.btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; background: var(--panel-2); border: 1px solid var(--border); border-radius: var(--radius); cursor: pointer; }
.btn:hover { background: var(--panel-3); border-color: var(--border-strong); }
.btn.primary { font-weight: 600; color: #111111; background: var(--accent); border-color: var(--accent); }
.btn.primary:hover { filter: brightness(1.08); }
.btn:disabled { opacity: 0.5; cursor: default; }
.icon-button { display: grid; place-items: center; width: 30px; height: 30px; color: var(--text); background: transparent; border: 1px solid transparent; border-radius: 6px; cursor: pointer; }
.icon-button:hover:not(:disabled) { background: var(--panel-3); border-color: var(--border); }
.icon-button:disabled { opacity: 0.35; cursor: default; }

/* top bar */
.brand { display: flex; flex: 0 1 260px; align-items: center; gap: 8px; min-width: 0; color: var(--accent); }
.brand .name-input { color: var(--text); }
.topbar-group { display: flex; align-items: center; gap: 8px; }
.topbar-group .field { width: 104px; }
.topbar-group .field.color { width: 132px; }
.size-select { height: 30px; padding: 0 8px; background: var(--panel-2); border: 1px solid var(--border); border-radius: 6px; outline: none; cursor: pointer; }
.size-select:focus { border-color: var(--accent); }

/* timeline */
.timeline { display: flex; flex-direction: column; min-height: 0; background: var(--panel); border-top: 1px solid var(--border); }
.tl-toolbar { display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 10px; border-bottom: 1px solid var(--border); }
.tl-time { font-weight: 500; font-variant-numeric: tabular-nums; }
.muted { color: var(--muted); }
.tl-body { display: grid; flex: 1; grid-template-columns: 180px minmax(0, 1fr); align-items: start; min-height: 0; overflow-y: auto; }
.tl-labels { border-right: 1px solid var(--border); }
.tl-ruler-spacer, .tl-ruler { position: sticky; top: 0; z-index: 2; height: 26px; background: var(--panel); border-bottom: 1px solid var(--border); }
.tl-ruler { cursor: ew-resize; }
.tl-tick { position: absolute; top: 0; bottom: 0; padding: 6px 0 0 4px; font-size: 10px; color: var(--faint); border-left: 1px solid var(--border-strong); pointer-events: none; }
.tl-label { display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; overflow: hidden; color: var(--muted); white-space: nowrap; border-bottom: 1px solid var(--row-line); cursor: pointer; }
.tl-label span { overflow: hidden; text-overflow: ellipsis; }
.tl-label.selected, .tl-row.selected { color: var(--text); background: var(--accent-weak); }
.tl-tracks { position: relative; min-width: 0; min-height: 100%; }
.tl-row { position: relative; height: 30px; border-bottom: 1px solid var(--row-line); }
.tl-bar { position: absolute; top: 4px; bottom: 4px; display: flex; align-items: center; overflow: hidden; background: #2a2a30; border: 1px solid #3a3a42; border-radius: 5px; cursor: grab; touch-action: none; }
.tl-bar:active { cursor: grabbing; }
.tl-bar.selected { background: #3a3020; border-color: var(--accent); }
.tl-bar-in, .tl-bar-out { position: absolute; top: 0; bottom: 0; background: rgba(255, 255, 255, 0.08); pointer-events: none; }
.tl-bar-in { left: 0; }
.tl-bar-out { right: 0; }
.tl-bar.selected .tl-bar-in, .tl-bar.selected .tl-bar-out { background: rgba(245, 165, 36, 0.22); }
.tl-bar-label { position: relative; padding: 0 10px; overflow: hidden; font-size: 11px; white-space: nowrap; text-overflow: ellipsis; pointer-events: none; }
.tl-edge { position: absolute; top: 0; bottom: 0; z-index: 1; width: 7px; cursor: ew-resize; }
.tl-edge.left { left: 0; }
.tl-edge.right { right: 0; }
.tl-edge:hover { background: rgba(245, 165, 36, 0.4); }
.tl-playhead { position: absolute; top: 0; bottom: 0; z-index: 3; width: 2px; margin-left: -1px; background: var(--accent); pointer-events: none; }
.tl-playhead::before { content: ''; position: absolute; top: 0; left: -5px; border: 6px solid transparent; border-top: 8px solid var(--accent); }
.tl-empty { padding: 16px; color: var(--faint); }

/* export dialog */
.overlay { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; background: rgba(0, 0, 0, 0.6); }
.dialog { display: flex; flex-direction: column; gap: 14px; width: 380px; padding: 20px; background: var(--panel); border: 1px solid var(--border-strong); border-radius: 12px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
.dialog h2 { margin: 0; font-size: 16px; }
.dialog dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; }
.dialog dt { color: var(--muted); }
.dialog dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
.segmented { display: flex; padding: 2px; background: var(--panel-2); border: 1px solid var(--border); border-radius: 8px; }
.segmented button { flex: 1; height: 28px; color: var(--muted); background: transparent; border: 0; border-radius: 6px; cursor: pointer; }
.segmented button.active { color: var(--text); background: var(--panel-3); }
.progress { height: 6px; overflow: hidden; background: var(--panel-3); border-radius: 3px; }
.progress > div { height: 100%; background: var(--accent); transition: width 0.1s linear; }
.dialog-actions { display: flex; justify-content: flex-end; gap: 8px; }
.error { line-height: 1.4; color: var(--danger); }
```

- [ ] **Step 7: Verify it builds and the canvas renders**

Run: `npm test && npm run build`
Expected: all unit tests PASS; `tsc` reports no errors; Vite build succeeds.

Run `npm run dev`, open the URL; with a project in localStorage (or via the browser console: `localStorage.setItem('motion-poc:project', …)`) items appear on a dark 9:16 canvas; clicking selects with orange handles; dragging moves; resizing works.

- [ ] **Step 8: Commit**

```bash
git add src index.html
git commit -m "feat: add app shell with interactive Konva canvas"
```

---

### Task 6: Library, properties and top bar

**Files:**
- Create: `src/panels/numberInput.ts`, `src/panels/fields.tsx`, `src/panels/IconPicker.tsx`
- Modify (replace placeholder): `src/panels/LibraryPanel.tsx`, `src/panels/PropertiesPanel.tsx`, `src/panels/TopBar.tsx`
- Test: `src/panels/numberInput.test.ts`

**Interfaces:**
- Consumes: `useEditor`, `searchIcons`, `startLibraryDrag`, `Icon`, `IconButton`, `TYPE_ICON`, `inAnimsFor`, `COMMON_ANIMS`, `EASINGS`, `ANIM_LABELS`, `EASING_LABELS`, `SIZE_PRESETS`, `defaultLabel`, `round2`.
- Produces: `parseNumberInput(raw, min?, max?): number | null`; `NumberField`, `ColorField`, `SelectField`, `Section`; `IconPicker({ onPick, draggableIcons?, selected? })`; final `LibraryPanel`, `PropertiesPanel`, `TopBar({ onExport })`.

- [ ] **Step 1: Write the failing test**

```ts title="src/panels/numberInput.test.ts"
import { describe, expect, it } from 'vitest';
import { parseNumberInput } from './numberInput';

describe('parseNumberInput', () => {
  it.each(['', '  ', '-', '.', 'abc'])('treats %j as not-a-number-yet', (raw) => {
    expect(parseNumberInput(raw)).toBeNull();
  });

  it('parses decimals', () => {
    expect(parseNumberInput('12.5')).toBe(12.5);
  });

  it('clamps to the given range', () => {
    expect(parseNumberInput('500', 0, 100)).toBe(100);
    expect(parseNumberInput('-3', 0, 100)).toBe(0);
  });
});
```

Run: `npx vitest run src/panels` — Expected: FAIL (cannot resolve `./numberInput`).

- [ ] **Step 2: Implement number parsing and the field components**

```ts title="src/panels/numberInput.ts"
import { clamp } from '../model/math';

/** Parses a number field's raw text; null while the text isn't a number yet (e.g. "" or "-"). */
export function parseNumberInput(raw: string, min = -Infinity, max = Infinity): number | null {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '-' || trimmed === '.') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? clamp(value, min, max) : null;
}
```

```tsx title="src/panels/fields.tsx"
import { useState, type ReactNode } from 'react';
import { round2 } from '../model/math';
import { parseNumberInput } from './numberInput';

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  /** Apply only on blur/Enter (for values that are expensive or jarring to change per keystroke). */
  commitOnBlur?: boolean;
}

export function NumberField({ label, value, onChange, step = 1, min, max, suffix, commitOnBlur }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (raw: string) => {
    const parsed = parseNumberInput(raw, min, max);
    if (parsed !== null) onChange(parsed);
  };
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        type="number"
        value={draft ?? String(round2(value))}
        step={step}
        min={min}
        max={max}
        onChange={(event) => {
          setDraft(event.target.value);
          if (!commitOnBlur) commit(event.target.value);
        }}
        onBlur={(event) => {
          if (commitOnBlur) commit(event.target.value);
          setDraft(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      {suffix && <span className="field-suffix">{suffix}</span>}
    </label>
  );
}

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Adds a checkbox that switches the color to 'transparent'. */
  allowNone?: boolean;
  className?: string;
}

export function ColorField({ label, value, onChange, allowNone, className }: ColorFieldProps) {
  const isNone = value === 'transparent';
  return (
    <label className={`field${className ? ` ${className}` : ''}`}>
      <span className="field-label">{label}</span>
      {allowNone && (
        <input
          type="checkbox"
          checked={!isNone}
          title={isNone ? 'Enable' : 'Disable'}
          onChange={(event) => onChange(event.target.checked ? '#2c2c31' : 'transparent')}
        />
      )}
      <input type="color" value={isNone ? '#000000' : value} disabled={isNone} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

interface SelectFieldProps<T extends string | number> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

export function SelectField<T extends string | number>({ label, value, options, onChange }: SelectFieldProps<T>) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select
        value={String(value)}
        onChange={(event) => {
          const option = options.find((o) => String(o.value) === event.target.value);
          if (option) onChange(option.value);
        }}
      >
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Section({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <section className="section">
      <header className="section-head">
        <h4>{title}</h4>
        {actions}
      </header>
      {children && <div className="section-body">{children}</div>}
    </section>
  );
}
```

Run: `npx vitest run src/panels` — Expected: PASS.

- [ ] **Step 3: Implement the icon picker and library panel**

```tsx title="src/panels/IconPicker.tsx"
import { useMemo, useState } from 'react';
import { searchIcons } from '../icons/lucide';
import { Icon } from '../ui/Icon';
import { startLibraryDrag } from './libraryDrag';

interface IconPickerProps {
  onPick: (name: string) => void;
  /** Lets icons be dragged onto the canvas. */
  draggableIcons?: boolean;
  selected?: string;
}

export function IconPicker({ onPick, draggableIcons = false, selected }: IconPickerProps) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchIcons(query), [query]);
  return (
    <div className="icon-picker">
      <input
        className="search"
        placeholder="Search icons…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Search icons"
      />
      <div className="icon-grid">
        {results.map((name) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={name}
            className={`icon-btn${name === selected ? ' active' : ''}`}
            draggable={draggableIcons}
            onDragStart={draggableIcons ? (event) => startLibraryDrag(event.dataTransfer, { type: 'icon', iconName: name }) : undefined}
            onClick={() => onPick(name)}
          >
            <Icon name={name} size={20} strokeWidth={1.75} />
          </button>
        ))}
        {results.length === 0 && <p className="empty">No icons match “{query}”.</p>}
      </div>
    </div>
  );
}
```

```tsx title="src/panels/LibraryPanel.tsx"
import type { ItemType } from '../model/types';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { TYPE_ICON } from '../ui/typeIcons';
import { IconPicker } from './IconPicker';
import { startLibraryDrag } from './libraryDrag';

const SHAPES: { type: ItemType; label: string }[] = [
  { type: 'rect', label: 'Rectangle' },
  { type: 'circle', label: 'Circle' },
  { type: 'line', label: 'Line' },
  { type: 'arrow', label: 'Arrow' },
  { type: 'text', label: 'Text' },
];

export function LibraryPanel() {
  const addItem = useEditor((s) => s.addItem);
  return (
    <aside className="panel library">
      <h3 className="panel-title">Shapes</h3>
      <div className="shape-grid">
        {SHAPES.map((shape) => (
          <button
            key={shape.type}
            type="button"
            className="shape-btn"
            title={`Add ${shape.label.toLowerCase()} (click, or drag onto the canvas)`}
            draggable
            onDragStart={(event) => startLibraryDrag(event.dataTransfer, { type: shape.type })}
            onClick={() => addItem(shape.type)}
          >
            <Icon name={TYPE_ICON[shape.type]} size={18} />
            <span>{shape.label}</span>
          </button>
        ))}
      </div>
      <h3 className="panel-title">Icons</h3>
      <IconPicker draggableIcons onPick={(name) => addItem('icon', { iconName: name })} />
    </aside>
  );
}
```

- [ ] **Step 4: Implement the properties panel**

```tsx title="src/panels/PropertiesPanel.tsx"
import type { Anim, AnimType, FontWeight, Item, ItemStyle, TextProps } from '../model/types';
import { ANIM_LABELS, COMMON_ANIMS, EASING_LABELS, EASINGS, inAnimsFor } from '../model/defaults';
import { defaultLabel } from '../model/createItem';
import { useEditor } from '../store/useEditor';
import { IconButton } from '../ui/IconButton';
import { ColorField, NumberField, Section, SelectField } from './fields';
import { IconPicker } from './IconPicker';

const WEIGHTS: { value: FontWeight; label: string }[] = [
  { value: 400, label: 'Regular' },
  { value: 500, label: 'Medium' },
  { value: 600, label: 'Semibold' },
  { value: 700, label: 'Bold' },
];

const ALIGNS: { value: TextProps['align']; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
];

export function PropertiesPanel() {
  const item = useEditor((s) => s.project.items.find((i) => i.id === s.selectedId) ?? null);
  return (
    <aside className="panel props">
      {item ? (
        <ItemProperties key={item.id} item={item} />
      ) : (
        <div className="empty-state">
          <p>Select an item on the canvas or in the timeline to edit it.</p>
          <p className="hint">
            Add shapes, text and icons from the left panel. Space plays, ⌫ deletes, ⌘D duplicates, ⌘Z undoes.
          </p>
        </div>
      )}
    </aside>
  );
}

function ItemProperties({ item }: { item: Item }) {
  const { updateItem, removeItem, duplicateItem, moveLayer } = useEditor.getState();
  const update = (patch: Partial<Item>) => updateItem(item.id, patch);
  const setStyle = (patch: Partial<ItemStyle>) => update({ style: { ...item.style, ...patch } });
  const setText = (patch: Partial<TextProps>) => {
    if (item.text) update({ text: { ...item.text, ...patch } });
  };
  const isLine = item.type === 'line' || item.type === 'arrow';
  const isShape = item.type === 'rect' || item.type === 'circle';

  return (
    <>
      <div className="props-head">
        <input className="name-input" value={item.name} aria-label="Item name" onChange={(e) => update({ name: e.target.value })} />
        <div className="icon-actions">
          <IconButton icon="arrow-up" title="Bring forward" onClick={() => moveLayer(item.id, 'up')} />
          <IconButton icon="arrow-down" title="Send backward" onClick={() => moveLayer(item.id, 'down')} />
          <IconButton icon="copy" title="Duplicate (⌘D)" onClick={() => duplicateItem(item.id)} />
          <IconButton icon="trash" title="Delete (⌫)" onClick={() => removeItem(item.id)} />
        </div>
      </div>

      <Section title="Layout">
        <div className="grid2">
          <NumberField label="X" value={item.x} onChange={(x) => update({ x })} />
          <NumberField label="Y" value={item.y} onChange={(y) => update({ y })} />
          {item.type !== 'text' && <NumberField label="W" value={item.width} min={1} onChange={(width) => update({ width })} />}
          {item.type !== 'text' && !isLine && (
            <NumberField label="H" value={item.height} min={1} onChange={(height) => update({ height })} />
          )}
          <NumberField label="Rotate" value={item.rotation} suffix="°" onChange={(rotation) => update({ rotation })} />
          <NumberField
            label="Opacity"
            value={Math.round(item.opacity * 100)}
            min={0}
            max={100}
            suffix="%"
            onChange={(value) => update({ opacity: value / 100 })}
          />
        </div>
      </Section>

      {isShape && (
        <Section title="Style">
          <div className="grid2">
            <ColorField label="Fill" value={item.style.fill} allowNone onChange={(fill) => setStyle({ fill })} />
            <ColorField label="Border" value={item.style.stroke} allowNone onChange={(stroke) => setStyle({ stroke })} />
            <NumberField label="Border W" value={item.style.strokeWidth} min={0} onChange={(strokeWidth) => setStyle({ strokeWidth })} />
            {item.type === 'rect' && (
              <NumberField label="Radius" value={item.style.cornerRadius} min={0} onChange={(cornerRadius) => setStyle({ cornerRadius })} />
            )}
          </div>
        </Section>
      )}

      {(isLine || item.type === 'icon') && (
        <Section title="Style">
          <div className="grid2">
            <ColorField label="Color" value={item.style.stroke} onChange={(stroke) => setStyle({ stroke })} />
            <NumberField
              label="Thickness"
              value={item.style.strokeWidth}
              min={0.25}
              step={isLine ? 1 : 0.25}
              onChange={(strokeWidth) => setStyle({ strokeWidth })}
            />
          </div>
        </Section>
      )}

      {item.type === 'icon' && item.icon && (
        <Section title={`Icon · ${item.icon.name}`}>
          <IconPicker selected={item.icon.name} onPick={(name) => update({ icon: { name } })} />
        </Section>
      )}

      {item.type === 'text' && item.text && (
        <Section title="Text">
          <TextFields text={item.text} onChange={setText} withPill />
        </Section>
      )}

      {isShape && (
        <Section
          title="Label"
          actions={
            item.text ? (
              <button type="button" className="link-btn" onClick={() => update({ text: undefined })}>
                Remove
              </button>
            ) : (
              <button type="button" className="link-btn" onClick={() => update({ text: defaultLabel() })}>
                Add
              </button>
            )
          }
        >
          {item.text && <TextFields text={item.text} onChange={setText} />}
        </Section>
      )}

      <Section title="Timing">
        <div className="grid2">
          <NumberField label="Start" value={item.start} step={0.1} min={0} suffix="s" onChange={(start) => update({ start })} />
          <NumberField label="End" value={item.end} step={0.1} min={0} suffix="s" onChange={(end) => update({ end })} />
        </div>
      </Section>

      <AnimSection title="Animation in" anim={item.animIn} types={inAnimsFor(item.type)} onChange={(animIn) => update({ animIn })} />
      <AnimSection title="Animation out" anim={item.animOut} types={COMMON_ANIMS} onChange={(animOut) => update({ animOut })} />
    </>
  );
}

function TextFields({ text, onChange, withPill = false }: { text: TextProps; onChange: (patch: Partial<TextProps>) => void; withPill?: boolean }) {
  return (
    <>
      <textarea className="textarea" value={text.content} aria-label="Text content" onChange={(e) => onChange({ content: e.target.value })} />
      <div className="grid2">
        <NumberField label="Size" value={text.fontSize} min={8} max={400} onChange={(fontSize) => onChange({ fontSize })} />
        <SelectField label="Weight" value={text.fontWeight} options={WEIGHTS} onChange={(fontWeight) => onChange({ fontWeight })} />
        <ColorField label="Color" value={text.color} onChange={(color) => onChange({ color })} />
        <SelectField label="Align" value={text.align} options={ALIGNS} onChange={(align) => onChange({ align })} />
      </div>
      {withPill && (
        <>
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={text.pill.enabled}
              onChange={(e) => onChange({ pill: { ...text.pill, enabled: e.target.checked } })}
            />
            Highlight pill
          </label>
          {text.pill.enabled && (
            <div className="grid2">
              <ColorField label="Pill" value={text.pill.color} onChange={(color) => onChange({ pill: { ...text.pill, color } })} />
              <NumberField
                label="Padding"
                value={text.pill.padding}
                min={0}
                max={200}
                onChange={(padding) => onChange({ pill: { ...text.pill, padding } })}
              />
            </div>
          )}
        </>
      )}
    </>
  );
}

function AnimSection({ title, anim, types, onChange }: { title: string; anim: Anim; types: AnimType[]; onChange: (anim: Anim) => void }) {
  return (
    <Section title={title}>
      <SelectField
        label="Type"
        value={anim.type}
        options={types.map((type) => ({ value: type, label: ANIM_LABELS[type] }))}
        onChange={(type) => onChange({ ...anim, type })}
      />
      {anim.type !== 'none' && (
        <div className="grid2">
          <NumberField label="Duration" value={anim.duration} step={0.1} min={0} suffix="s" onChange={(duration) => onChange({ ...anim, duration })} />
          <SelectField
            label="Ease"
            value={anim.easing}
            options={EASINGS.map((easing) => ({ value: easing, label: EASING_LABELS[easing] }))}
            onChange={(easing) => onChange({ ...anim, easing })}
          />
        </div>
      )}
    </Section>
  );
}
```

- [ ] **Step 5: Implement the top bar**

```tsx title="src/panels/TopBar.tsx"
import { useState } from 'react';
import { useStore } from 'zustand';
import { SIZE_PRESETS } from '../model/defaults';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { ColorField, NumberField } from './fields';

export function TopBar({ onExport }: { onExport: () => void }) {
  const project = useEditor((s) => s.project);
  const { updateProject, resetProject } = useEditor.getState();
  const canUndo = useStore(useEditor.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useEditor.temporal, (s) => s.futureStates.length > 0);
  const presetIndex = SIZE_PRESETS.findIndex((p) => p.width === project.width && p.height === project.height);
  const [customChosen, setCustomChosen] = useState(false);
  const showCustom = customChosen || presetIndex < 0;

  return (
    <header className="topbar">
      <div className="brand">
        <Icon name="clapperboard" size={18} />
        <input
          className="name-input"
          value={project.name}
          aria-label="Project name"
          onChange={(e) => updateProject({ name: e.target.value })}
        />
      </div>
      <div className="topbar-group">
        <select
          className="size-select"
          aria-label="Canvas size"
          value={showCustom ? 'custom' : String(presetIndex)}
          onChange={(e) => {
            if (e.target.value === 'custom') {
              setCustomChosen(true);
              return;
            }
            setCustomChosen(false);
            const preset = SIZE_PRESETS[Number(e.target.value)];
            updateProject({ width: preset.width, height: preset.height });
          }}
        >
          {SIZE_PRESETS.map((preset, index) => (
            <option key={preset.label} value={index}>
              {preset.label}
            </option>
          ))}
          <option value="custom">Custom size…</option>
        </select>
        {showCustom && (
          <>
            <NumberField label="W" value={project.width} commitOnBlur onChange={(width) => updateProject({ width })} />
            <NumberField label="H" value={project.height} commitOnBlur onChange={(height) => updateProject({ height })} />
          </>
        )}
        <ColorField className="color" label="Background" value={project.background} onChange={(background) => updateProject({ background })} />
        <NumberField label="Length" value={project.duration} min={1} max={120} suffix="s" commitOnBlur onChange={(duration) => updateProject({ duration })} />
      </div>
      <div className="topbar-group">
        <IconButton icon="undo-2" title="Undo (⌘Z)" disabled={!canUndo} onClick={() => useEditor.temporal.getState().undo()} />
        <IconButton icon="redo-2" title="Redo (⇧⌘Z)" disabled={!canRedo} onClick={() => useEditor.temporal.getState().redo()} />
        <button
          type="button"
          className="btn"
          onClick={() => {
            if (window.confirm('Start a new project? You can undo this.')) resetProject();
          }}
        >
          New
        </button>
        <button type="button" className="btn primary" onClick={onExport}>
          <Icon name="download" size={16} />
          Export
        </button>
      </div>
    </header>
  );
}
```

- [ ] **Step 6: Verify**

Run: `npm test && npm run build`
Expected: PASS, no type errors.
Run `npm run dev`: clicking "Rectangle" adds a card at the canvas center; dragging "Circle" onto the canvas drops it at the pointer; icon search "data" shows database icons; properties edit position, colors, text, pill, timing and animations; size preset switches the canvas aspect; Custom shows W/H.

- [ ] **Step 7: Commit**

```bash
git add src/panels
git commit -m "feat: add shape/icon library, properties panel and top bar"
```

---

### Task 7: Timeline

**Files:**
- Create: `src/timeline/formatTime.ts`, `src/timeline/pointer.ts`
- Modify (replace placeholder): `src/timeline/Timeline.tsx`
- Test: `src/timeline/formatTime.test.ts`

**Interfaces:**
- Consumes: `useEditor`, `beginGesture`, `endGesture`, `phaseDurations`, `MIN_ITEM_LENGTH`, `clamp`, `Icon`, `IconButton`, `TYPE_ICON`, `useElementSize`.
- Produces: `formatTime(seconds): string` (`mm:ss.cc`), `tickStep(pixelsPerSecond): number`, `trackPointer(event, onMove, onEnd?)`, final `Timeline`.

- [ ] **Step 1: Write the failing test**

```ts title="src/timeline/formatTime.test.ts"
import { describe, expect, it } from 'vitest';
import { formatTime, tickStep } from './formatTime';

describe('formatTime', () => {
  it('formats as mm:ss.cc', () => {
    expect(formatTime(0)).toBe('00:00.00');
    expect(formatTime(3.2)).toBe('00:03.20');
    expect(formatTime(65.5)).toBe('01:05.50');
  });

  it('rounds to the nearest hundredth without showing 60 seconds', () => {
    expect(formatTime(59.999)).toBe('01:00.00');
  });
});

describe('tickStep', () => {
  it('picks the smallest step that leaves room for labels', () => {
    expect(tickStep(200)).toBe(0.5);
    expect(tickStep(60)).toBe(1);
    expect(tickStep(20)).toBe(5);
    expect(tickStep(0.5)).toBe(120);
  });
});
```

Run: `npx vitest run src/timeline` — Expected: FAIL (cannot resolve `./formatTime`).

- [ ] **Step 2: Implement helpers**

```ts title="src/timeline/formatTime.ts"
const pad = (value: number) => String(value).padStart(2, '0');

export function formatTime(seconds: number): string {
  const hundredths = Math.round(Math.max(0, seconds) * 100);
  const minutes = Math.floor(hundredths / 6000);
  const secs = Math.floor((hundredths % 6000) / 100);
  return `${pad(minutes)}:${pad(secs)}.${pad(hundredths % 100)}`;
}

const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60];
const MIN_TICK_SPACING = 56;

/** Seconds between ruler ticks so labels stay at least MIN_TICK_SPACING px apart. */
export function tickStep(pixelsPerSecond: number): number {
  return STEPS.find((step) => step * pixelsPerSecond >= MIN_TICK_SPACING) ?? 120;
}
```

```ts title="src/timeline/pointer.ts"
import type { PointerEvent as ReactPointerEvent } from 'react';

/** Captures the pointer on the event's element and reports moves until release. */
export function trackPointer(
  event: ReactPointerEvent<HTMLElement>,
  onMove: (event: PointerEvent) => void,
  onEnd?: () => void,
): void {
  const element = event.currentTarget;
  element.setPointerCapture(event.pointerId);
  const end = () => {
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerup', end);
    element.removeEventListener('pointercancel', end);
    onEnd?.();
  };
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', end);
  element.addEventListener('pointercancel', end);
}
```

Run: `npx vitest run src/timeline` — Expected: PASS.

- [ ] **Step 3: Implement the timeline**

```tsx title="src/timeline/Timeline.tsx"
import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { Item } from '../model/types';
import { MIN_ITEM_LENGTH } from '../model/defaults';
import { clamp } from '../model/math';
import { phaseDurations } from '../engine/resolveItem';
import { beginGesture, endGesture } from '../store/editorStore';
import { useEditor } from '../store/useEditor';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { TYPE_ICON } from '../ui/typeIcons';
import { useElementSize } from '../ui/useElementSize';
import { formatTime, tickStep } from './formatTime';
import { trackPointer } from './pointer';

type BarMode = 'move' | 'start' | 'end';

export function Timeline() {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const playing = useEditor((s) => s.playing);
  const selectedId = useEditor((s) => s.selectedId);
  const { setTime, setPlaying, togglePlaying, select, updateItem } = useEditor.getState();

  const tracksRef = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(tracksRef);
  const pps = width > 0 ? width / project.duration : 0;
  const rows = [...project.items].reverse(); // top row = topmost layer

  const timeAt = (clientX: number) => {
    const rect = tracksRef.current!.getBoundingClientRect();
    return clamp((clientX - rect.left) / pps, 0, project.duration);
  };

  const startScrub = (event: ReactPointerEvent<HTMLElement>) => {
    if (pps <= 0) return;
    setPlaying(false);
    setTime(timeAt(event.clientX));
    trackPointer(event, (move) => setTime(timeAt(move.clientX)));
  };

  const startBarDrag = (event: ReactPointerEvent<HTMLElement>, item: Item, mode: BarMode) => {
    event.stopPropagation();
    if (pps <= 0) return;
    select(item.id);
    setPlaying(false);
    const originX = event.clientX;
    const { start, end } = item;
    const length = end - start;
    beginGesture(useEditor);
    trackPointer(
      event,
      (move) => {
        const delta = (move.clientX - originX) / pps;
        if (mode === 'move') {
          const nextStart = clamp(start + delta, 0, project.duration - length);
          updateItem(item.id, { start: nextStart, end: nextStart + length });
        } else if (mode === 'start') {
          updateItem(item.id, { start: clamp(start + delta, 0, end - MIN_ITEM_LENGTH) });
        } else {
          updateItem(item.id, { end: clamp(end + delta, start + MIN_ITEM_LENGTH, project.duration) });
        }
      },
      () => endGesture(useEditor),
    );
  };

  const step = tickStep(pps);
  const ticks: number[] = [];
  if (pps > 0) for (let s = 0; s <= project.duration + 1e-9; s += step) ticks.push(s);

  return (
    <section className="timeline">
      <div className="tl-toolbar">
        <IconButton icon={playing ? 'pause' : 'play'} title={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={togglePlaying} />
        <span className="tl-time">
          {formatTime(time)} <span className="muted">/ {formatTime(project.duration)}</span>
        </span>
      </div>
      <div className="tl-body">
        <div className="tl-labels">
          <div className="tl-ruler-spacer" />
          {rows.map((item) => (
            <div
              key={item.id}
              className={`tl-label${item.id === selectedId ? ' selected' : ''}`}
              onClick={() => select(item.id)}
            >
              <Icon name={TYPE_ICON[item.type]} size={13} />
              <span>{item.name}</span>
            </div>
          ))}
          {rows.length === 0 && <div className="tl-empty">No items yet</div>}
        </div>
        <div className="tl-tracks" ref={tracksRef}>
          <div className="tl-ruler" onPointerDown={startScrub}>
            {ticks.map((tick) => (
              <span key={tick} className="tl-tick" style={{ left: tick * pps }}>
                {Number.isInteger(tick) ? `${tick}s` : ''}
              </span>
            ))}
          </div>
          {rows.map((item) => (
            <div key={item.id} className={`tl-row${item.id === selectedId ? ' selected' : ''}`} onPointerDown={startScrub}>
              <TrackBar item={item} pps={pps} selected={item.id === selectedId} onPointerDown={startBarDrag} />
            </div>
          ))}
          {rows.length === 0 && <div className="tl-empty">Add items from the left panel; each gets a bar here.</div>}
          {pps > 0 && <div className="tl-playhead" style={{ left: time * pps }} />}
        </div>
      </div>
    </section>
  );
}

interface TrackBarProps {
  item: Item;
  pps: number;
  selected: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>, item: Item, mode: BarMode) => void;
}

function TrackBar({ item, pps, selected, onPointerDown }: TrackBarProps) {
  const { inDur, outDur } = phaseDurations(item);
  return (
    <div
      className={`tl-bar${selected ? ' selected' : ''}`}
      style={{ left: item.start * pps, width: Math.max(2, (item.end - item.start) * pps) }}
      onPointerDown={(event) => onPointerDown(event, item, 'move')}
      title={`${item.name}: ${item.start.toFixed(2)}s – ${item.end.toFixed(2)}s`}
    >
      <div className="tl-bar-in" style={{ width: inDur * pps }} />
      <div className="tl-bar-out" style={{ width: outDur * pps }} />
      <span className="tl-bar-label">{item.name}</span>
      <div className="tl-edge left" onPointerDown={(event) => onPointerDown(event, item, 'start')} />
      <div className="tl-edge right" onPointerDown={(event) => onPointerDown(event, item, 'end')} />
    </div>
  );
}
```

- [ ] **Step 4: Verify**

Run: `npm test && npm run build` — Expected: PASS, no type errors.
Run `npm run dev`: add two items; bars appear; dragging a bar moves it in time; dragging edges changes start/end; one ⌘Z undoes a whole drag; clicking the ruler moves the playhead and the canvas updates; Space plays and stops at the end.

- [ ] **Step 5: Commit**

```bash
git add src/timeline
git commit -m "feat: add timeline with scrubbing, bar drag/resize and playback"
```

---

### Task 8: MP4 export and end-to-end check

**Files:**
- Create: `src/export/frameSchedule.ts`, `src/export/drawScene.ts`, `src/export/exportMp4.ts`, `src/export/ExportDialog.tsx`, `e2e/export.e2e.mjs`, `README.md`
- Modify: `src/app/App.tsx` (render the dialog)
- Test: `src/export/frameSchedule.test.ts`

**Interfaces:**
- Consumes: `Project`, `Item`, `resolveItem`, `describeItem`, `iconRenderSize`, `NodeDesc`, `NodeKind`, `IconLookup`, `getIconImage`, `loadIconImage`, `ensureFonts`, `useEditor`.
- Produces: `frameCount(duration, fps)`, `exportFileName(name)`; `drawSceneOnLayer(layer, project, t, getIcon)`; `exportMp4(project, { fps, onProgress?, signal? }): Promise<Blob>`, `class UnsupportedExportError`, `downloadBlob(blob, fileName)`; `ExportDialog({ onClose })`.

- [ ] **Step 1: Write the failing test**

```ts title="src/export/frameSchedule.test.ts"
import { describe, expect, it } from 'vitest';
import { exportFileName, frameCount } from './frameSchedule';

describe('frameCount', () => {
  it('covers the whole duration at the chosen fps', () => {
    expect(frameCount(10, 30)).toBe(300);
    expect(frameCount(10, 60)).toBe(600);
    expect(frameCount(2.5, 30)).toBe(75);
  });

  it('always renders at least one frame', () => {
    expect(frameCount(0.01, 30)).toBe(1);
  });

  it('keeps the last frame inside the duration', () => {
    const fps = 30;
    expect((frameCount(3, fps) - 1) / fps).toBeLessThan(3);
  });
});

describe('exportFileName', () => {
  it('slugifies the project name', () => {
    expect(exportFileName('How DB Indexing Works!')).toBe('how-db-indexing-works.mp4');
  });

  it('falls back when the name has no usable characters', () => {
    expect(exportFileName('  ✨ ')).toBe('motion.mp4');
  });
});
```

Run: `npx vitest run src/export` — Expected: FAIL (cannot resolve `./frameSchedule`).

- [ ] **Step 2: Implement the frame schedule**

```ts title="src/export/frameSchedule.ts"
export function frameCount(duration: number, fps: number): number {
  return Math.max(1, Math.round(duration * fps));
}

export function exportFileName(projectName: string): string {
  const slug = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'motion'}.mp4`;
}
```

Run: `npx vitest run src/export` — Expected: PASS.

- [ ] **Step 3: Implement scene drawing and the encoder**

```ts title="src/export/drawScene.ts"
import Konva from 'konva';
import type { Project } from '../model/types';
import { resolveItem } from '../engine/resolveItem';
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
  layer.destroyChildren();
  layer.add(new Konva.Rect({ x: 0, y: 0, width: project.width, height: project.height, fill: project.background }));
  for (const item of project.items) {
    const resolved = resolveItem(item, t);
    if (!resolved.visible) continue;
    const { group, children } = describeItem(item, resolved, getIcon);
    const node = new Konva.Group(group);
    for (const child of children) node.add(createNode(child));
    layer.add(node);
  }
  layer.draw();
}
```

```ts title="src/export/exportMp4.ts"
import Konva from 'konva';
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, canEncodeVideo } from 'mediabunny';
import type { Project } from '../model/types';
import { iconRenderSize } from '../render/describe';
import { ensureFonts } from '../render/fonts';
import { getIconImage, loadIconImage } from '../icons/iconImages';
import { drawSceneOnLayer } from './drawScene';
import { frameCount } from './frameSchedule';

export class UnsupportedExportError extends Error {}

export interface ExportOptions {
  fps: number;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

async function preloadIcons(project: Project): Promise<void> {
  await Promise.all(
    project.items
      .filter((item) => item.type === 'icon' && item.icon)
      .map((item) => loadIconImage(item.icon!.name, item.style.stroke, item.style.strokeWidth, iconRenderSize(item))),
  );
}

/** Renders every frame off-screen and encodes an H.264 MP4 exactly project.width × project.height. */
export async function exportMp4(project: Project, { fps, onProgress, signal }: ExportOptions): Promise<Blob> {
  const { width, height } = project;
  const supported =
    typeof VideoEncoder !== 'undefined' && (await canEncodeVideo('avc', { width, height, quality: QUALITY_HIGH }));
  if (!supported) {
    throw new UnsupportedExportError('This browser can’t encode MP4 (H.264) video. Please use Chrome, Edge or Safari.');
  }
  await ensureFonts();
  await preloadIcons(project);

  const stage = new Konva.Stage({ container: document.createElement('div'), width, height });
  const layer = new Konva.Layer({ listening: false });
  stage.add(layer);
  layer.getCanvas().setPixelRatio(1);
  // Copy each frame into a canvas of exact size, whatever pixel ratio Konva used.
  const frame = document.createElement('canvas');
  frame.width = width;
  frame.height = height;
  const context = frame.getContext('2d')!;

  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const source = new CanvasSource(frame, { codec: 'avc', quality: QUALITY_HIGH });
  output.addVideoTrack(source, { frameRate: fps });

  try {
    await output.start();
    const total = frameCount(project.duration, fps);
    for (let index = 0; index < total; index++) {
      if (signal?.aborted) {
        await output.cancel();
        throw new DOMException('Export cancelled', 'AbortError');
      }
      const t = index / fps;
      drawSceneOnLayer(layer, project, t, getIconImage);
      context.clearRect(0, 0, width, height);
      context.drawImage(layer.getNativeCanvasElement(), 0, 0, width, height);
      await source.add(t, 1 / fps);
      onProgress?.((index + 1) / total);
    }
    await output.finalize();
  } finally {
    stage.destroy();
  }
  return new Blob([output.target.buffer!], { type: 'video/mp4' });
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
```

- [ ] **Step 4: Implement the export dialog and wire it into the app**

```tsx title="src/export/ExportDialog.tsx"
import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store/useEditor';
import { downloadBlob, exportMp4 } from './exportMp4';
import { exportFileName, frameCount } from './frameSchedule';

type Phase =
  | { kind: 'idle' }
  | { kind: 'running'; progress: number }
  | { kind: 'done'; fileName: string; sizeMb: number }
  | { kind: 'error'; message: string };

const FPS_OPTIONS = [30, 60];

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const [fps, setFps] = useState(30);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const total = frameCount(project.duration, fps);

  const start = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    useEditor.getState().setPlaying(false);
    setPhase({ kind: 'running', progress: 0 });
    try {
      const blob = await exportMp4(project, {
        fps,
        signal: controller.signal,
        onProgress: (progress) => setPhase({ kind: 'running', progress }),
      });
      const fileName = exportFileName(project.name);
      downloadBlob(blob, fileName);
      setPhase({ kind: 'done', fileName, sizeMb: blob.size / 1_000_000 });
    } catch (error) {
      if (controller.signal.aborted) setPhase({ kind: 'idle' });
      else setPhase({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      abortRef.current = null;
    }
  };

  const running = phase.kind === 'running';

  return (
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && !running && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <h2 id="export-title">Export video</h2>
        <dl>
          <dt>Resolution</dt>
          <dd>
            {project.width} × {project.height}
          </dd>
          <dt>Duration</dt>
          <dd>{project.duration.toFixed(2)} s</dd>
          <dt>Frames</dt>
          <dd>{total}</dd>
          <dt>Format</dt>
          <dd>MP4 (H.264)</dd>
        </dl>
        <div className="segmented" role="radiogroup" aria-label="Frame rate">
          {FPS_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={fps === option}
              className={fps === option ? 'active' : ''}
              disabled={running}
              onClick={() => setFps(option)}
            >
              {option} fps
            </button>
          ))}
        </div>

        {running && (
          <>
            <div className="progress" aria-label="Export progress">
              <div style={{ width: `${Math.round(phase.progress * 100)}%` }} />
            </div>
            <p className="muted">
              Rendering frame {Math.min(total, Math.round(phase.progress * total))} of {total}…
            </p>
          </>
        )}
        {phase.kind === 'done' && (
          <p>
            Saved <strong>{phase.fileName}</strong> ({phase.sizeMb.toFixed(1)} MB).
          </p>
        )}
        {phase.kind === 'error' && <p className="error">{phase.message}</p>}

        <div className="dialog-actions">
          {running ? (
            <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
              Cancel
            </button>
          ) : (
            <>
              <button type="button" className="btn" onClick={onClose}>
                Close
              </button>
              <button type="button" className="btn primary" onClick={start}>
                {phase.kind === 'done' ? 'Export again' : 'Start export'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
```

In `src/app/App.tsx`, add `import { ExportDialog } from '../export/ExportDialog';` and replace `{exporting && null}` with:

```tsx
{exporting && <ExportDialog onClose={() => setExporting(false)} />}
```

- [ ] **Step 5: Write the end-to-end export check**

```js title="e2e/export.e2e.mjs"
// End-to-end check: loads a sample project into the real editor (Google Chrome, headless), scrubs the
// timeline, exports through the UI, and verifies the MP4 with ffprobe. Run: npm run test:e2e
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'e2e', 'output');
mkdirSync(outDir, { recursive: true });

const anim = (type, duration = 0.5, easing = 'easeOut') => ({ type, duration, easing });
const style = (overrides = {}) => ({ fill: 'transparent', stroke: '#f4f4f5', strokeWidth: 4, cornerRadius: 0, ...overrides });
const text = (content, overrides = {}) => ({
  content,
  fontSize: 72,
  fontWeight: 600,
  color: '#f4f4f5',
  align: 'center',
  pill: { enabled: false, color: '#2e2e33', padding: 16 },
  ...overrides,
});
const base = { rotation: 0, opacity: 1, end: 3, animOut: anim('fade') };

const project = {
  name: 'E2E Sample',
  width: 1080,
  height: 1920,
  background: '#0b0b0c',
  duration: 3,
  items: [
    { ...base, id: 't1', type: 'text', name: 'Title', x: 140, y: 300, width: 800, height: 87, style: style(), text: text('Relational means'), start: 0, animIn: anim('slideUp') },
    { ...base, id: 't2', type: 'text', name: 'SQL', x: 440, y: 420, width: 200, height: 107, style: style(), text: text('SQL', { pill: { enabled: true, color: '#2e2e33', padding: 20 } }), start: 0.4, animIn: anim('typewriter', 0.6, 'linear') },
    { ...base, id: 'r1', type: 'rect', name: 'users', x: 140, y: 800, width: 360, height: 200, style: style({ fill: '#161618', stroke: '#2c2c31', strokeWidth: 2, cornerRadius: 16 }), text: text('users', { fontSize: 40, fontWeight: 500 }), start: 0.8, animIn: anim('pop', 0.5, 'back') },
    { ...base, id: 'a1', type: 'arrow', name: 'arrow', x: 530, y: 888, width: 220, height: 24, style: style(), start: 1.2, animIn: anim('draw', 0.6) },
    { ...base, id: 'i1', type: 'icon', name: 'database', x: 790, y: 820, width: 160, height: 160, style: style({ strokeWidth: 1.5 }), icon: { name: 'database' }, start: 1.6, animIn: anim('pop', 0.5, 'back') },
  ],
};

const server = await createServer({ root, logLevel: 'error', server: { port: 5199, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await context.addInitScript((saved) => localStorage.setItem('motion-poc:project', JSON.stringify(saved)), project);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

  await page.goto('http://localhost:5199/');
  await page.locator('.tl-row').first().waitFor();

  // Scrub to 2.5 s (all items at rest) and screenshot the editor.
  const ruler = await page.locator('.tl-ruler').boundingBox();
  await page.mouse.click(ruler.x + ruler.width * (2.5 / 3), ruler.y + ruler.height / 2);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(outDir, 'editor.png') });

  await page.getByRole('button', { name: 'Export' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 120_000 }),
    page.getByRole('button', { name: 'Start export' }).click(),
  ]);
  const videoPath = join(outDir, 'e2e.mp4');
  await download.saveAs(videoPath);

  const probe = JSON.parse(
    execFileSync('ffprobe', [
      '-v', 'error', '-count_frames', '-select_streams', 'v:0',
      '-show_entries', 'stream=codec_name,width,height,avg_frame_rate,nb_read_frames:format=duration',
      '-of', 'json', videoPath,
    ]).toString(),
  );
  const [stream] = probe.streams;
  assert.equal(stream.codec_name, 'h264');
  assert.equal(stream.width, 1080);
  assert.equal(stream.height, 1920);
  assert.equal(Number(stream.nb_read_frames), 90);
  assert.ok(Math.abs(Number(probe.format.duration) - 3) < 0.1, `duration ${probe.format.duration}`);

  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '2.5', '-i', videoPath, '-frames:v', '1', join(outDir, 'frame-2.5s.png')]);
  assert.deepEqual(errors, []);
  console.log('E2E export OK:', JSON.stringify({ ...stream, duration: probe.format.duration }));
} finally {
  await browser.close();
  await server.close();
}
```

- [ ] **Step 6: Write the README**

```md title="README.md"
# Motion Graphic Editor (POC)

Browser editor for short motion-graphic videos that explain technical concepts.
Place shapes, text and icons on a canvas, give each an in/out animation and a time
range on the timeline, preview, and export an MP4, all in the browser.

## Run

    npm install
    npm run dev        # editor at http://localhost:5173
    npm test           # unit tests
    npm run test:e2e   # exports a sample project in headless Chrome and checks it with ffprobe

Export needs a browser with WebCodecs H.264 encoding (Chrome, Edge, Safari).
The E2E check needs Google Chrome and ffmpeg/ffprobe installed.

## How it works

- `src/engine/resolveItem.ts`: how an item looks at time t (pure).
- `src/render/describe.ts`: turns that into Konva node descriptions (pure).
- `src/canvas/`: the editor draws those descriptions with react-konva.
- `src/export/`: the exporter draws the same descriptions off-screen, frame by frame,
  and encodes them with Mediabunny.
- `src/store/`: Zustand store with undo/redo (zundo); autosaved to localStorage.

Design spec: `docs/superpowers/specs/2026-10-09-motion-graphic-editor-poc-design.md`.
```

- [ ] **Step 7: Verify everything**

Run: `npm test && npm run build && npm run test:e2e`
Expected: unit tests PASS; build OK; E2E prints `E2E export OK: {"codec_name":"h264","width":1080,"height":1920,...}`.
Open `e2e/output/editor.png` and `e2e/output/frame-2.5s.png`: the title, the "SQL" pill, the "users" card, the arrow and the database icon are all visible, in Inter, and match between editor and video.

- [ ] **Step 8: Commit**

```bash
git add src/export src/app/App.tsx e2e/export.e2e.mjs README.md
git commit -m "feat: add in-browser MP4 export with end-to-end check"
```
