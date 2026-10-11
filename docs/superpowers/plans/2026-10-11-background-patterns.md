# Background Patterns Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a project-wide background pattern with seven types, settings, an edge fade and four animations. It can be set from Properties and scene code, and matches in the editor and the MP4.

**Architecture:**
- A pure `patternMarks(pattern, w, h, t)` returns line pieces, dots and arcs with per-mark alpha. `paintPattern` draws them on any 2D context, grouped by alpha.
- One Konva `Shape` (`listening: false`) paints them in the editor and the exporter, after the background rect and before the items.
- Scene code gets `canvas.pattern`, as a shorthand name or a mapping, with read, resolve, serialize, compare and patch following the loop pattern.

**Tech Stack:** TypeScript 7, React 19, Konva 10 / react-konva, Zustand + zundo, `yaml` Document API, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-10-11-background-patterns-design.md`

## Global Constraints

- Pattern types: `grid`, `dots`, `lines`, `plus`, `isometric`, `hexagons`, `rings`. Motions: `none`, `drift`, `breathe`, `wave`, `sweep`. Fades: `none`, `center`, `top`, `bottom`. Directions: `up`, `down`, `left`, `right`, `up-left`, `up-right`, `down-left`, `down-right`.
- Ranges:
  - opacity 0–1;
  - spacing 16–400;
  - size 0.5–20;
  - major: whole number 0–20;
  - angle 0–180;
  - speed 1–500;
  - every 0.5–60 s;
  - strength 0.1–5.
- Defaults (spacing / size / opacity):
  - grid 64 / 1.5 / 0.08; dots 32 / 2.5 / 0.18; lines 24 / 1.5 / 0.06; plus 64 / 2 / 0.18;
  - isometric 64 / 1.5 / 0.07; hexagons 48 / 1.5 / 0.08; rings 96 / 1.5 / 0.08;
  - colour #ffffff, major 0, angle 45, fade none, motion none, direction up, speed 24, every 4, strength 1;
  - every per motion: breathe 4, wave 3, sweep 4. Direction per motion: drift up, sweep down.
- No pattern = the plain background colour, exactly as before. Old saves and old scene code are unchanged.
- The editor and the exporter use the same `patternMarks`.

## Review Focus

- **A 4K canvas with spacing 16 (about 57k dots)** should still draw, if slowly, without crashing. The painter groups by alpha, so a uniform pattern is a single fill.
- **Drift over a long video** (120 s × 500 px/s) keeps the lattice continuous with no float drift glitches. The lattice index range is computed from the offset; it's checked at t = 120.
- **Switching the type in Properties** after setting `major` or `angle` must not leave values the scene code can't express (which would break patching and lose comments). The type change resets them.
- **Scene code with `pattern: none`** and code without `pattern` both mean no pattern. Patching a project that removes the pattern deletes the key.
- **Clicking the canvas background with a pattern on** still deselects, because the pattern shape doesn't listen.

---

### Task 1: Pattern model

**Files:**
- Modify: `src/model/types.ts` (Pattern types, `Project.pattern?`)
- Create: `src/model/pattern.ts`, `src/model/pattern.test.ts`

**Interfaces:**
- **Produces:**
  - `PATTERN_TYPES`, `PATTERN_MOTIONS`, `PATTERN_FADES`, `PATTERN_DIRECTIONS` (readonly arrays);
  - `PATTERN_DEFAULTS: Record<PatternType, { spacing; size; opacity }>`;
  - `MOTION_EVERY: Record<'breathe'|'wave'|'sweep', number>`;
  - `PATTERN_LIMITS`;
  - `newPattern(type): Pattern`, `withMotion(p, motion): Pattern`, `withType(p, type): Pattern` (the editor's type change rule);
  - `defaultDirection(motion)`, `defaultEvery(motion)`.

- [ ] Write tests:
  - `newPattern('dots')` has spacing 32, size 2.5, opacity 0.18, colour #ffffff, motion none;
  - `withMotion(p, 'sweep')` gives every 4 and direction down, and `withMotion(p, 'wave')` gives every 3 and direction up;
  - `withType(gridWithMajorAndDrift, 'dots')` resets spacing, size, opacity, major and angle and keeps colour, fade, motion, direction, speed, every and strength.
- [ ] Run `npx vitest run src/model/pattern.test.ts`: it fails (module missing).
- [ ] Implement the types and `src/model/pattern.ts`.
- [ ] Run it: it passes. Commit "feat: the background pattern model".

### Task 2: Marks and painter

**Files:**
- Create: `src/render/pattern.ts`, `src/render/pattern.test.ts`

**Interfaces:**
- **Consumes:** Task 1's `Pattern` and `newPattern`.
- **Produces:**
  - `type Mark`;
  - `patternMarks(p: Pattern, width: number, height: number, t: number): Mark[]`;
  - `paintPattern(ctx: PatternPainter, p: Pattern, marks: Mark[]): void`, where `PatternPainter` is `Pick<CanvasRenderingContext2D, 'beginPath'|'moveTo'|'lineTo'|'arc'|'stroke'|'fill'|'save'|'restore'> & { globalAlpha; strokeStyle; fillStyle; lineWidth; lineCap }`;
  - `fadeAt(p, x, y, w, h)`, `motionAt(p, x, y, w, h, t) → { alpha: number; grow: number }` (exported for tests).

- [ ] **Write tests:**
  - **grid:** 1080×1920 at spacing 64 gives vertical lines at x = 0, 64, …, 1024 (17 lines) and horizontal lines at y = 0 … 1920 (31 lines). With major 4, lines at k ≡ 0 (mod 4) have alpha 0.176 and the others 0.08.
  - **dots:** the dots include (0,0), (32,0) and (32,32), with r 2.5, and every dot centre is within the padded canvas.
  - **lines:** at angle 0, every line is horizontal (y1 == y2) and 24 apart. At 90, every line is vertical. At 45, the line direction is (1, −1)/√2.
  - **isometric:** has three directions (0°, 60°, 120°), and the point (32, 64·√3/2) lies on lines of all three families.
  - **hexagons:** no line segment appears twice (the set of rounded endpoints is unique).
  - **rings:** arcs are centred at (w/2, h/2), with radii 96k (k ≥ 1) and no drift.
  - **drift:**
    - drift up at speed 24 moves every horizontal grid line up by 24·dt between t and t + dt (dt = 0.1);
    - at t = spacing/speed, the set of horizontal line positions equals the set at t = 0;
    - at t = 120 with speed 500, lines still cover the canvas, with no gaps larger than the spacing.
  - **rings drift:** at t = 1 with speed 24, the smallest radius is 24.
  - **fade:** `center` is 1 at the centre and below 0.05 at a corner. `top` is 1 at y = 0 and 0 at y = h. `bottom` is the mirror of top.
  - **breathe:** the factor is 1 at t = 0 and 1.8 at t = every/2 with strength 1.
  - **wave:** at t = every/2, a dot at distance R from the centre is brighter than one at distance R + 3B. Growth makes r bigger near the front.
  - **sweep down:** at mid-cycle, the brightest marks are near y = h/2.
  - **alpha:** clamped to at most 1 (opacity 0.9, wave strength 5), and marks below 0.004 are dropped (fade center with tiny opacity drops the corners).
  - **pieces:** with fade, no line piece is longer than 32 px. Without fade, a vertical grid line is one piece.
  - **painter:** a fake context records `stroke`/`fill` calls. A uniform grid uses exactly one stroke, and a faded grid uses one stroke per distinct alpha.
- [ ] Run `npx vitest run src/render/pattern.test.ts`: it fails.
- [ ] Implement it, using family, lattice, hexagons and rings generators, `brightness()`, `split()` and the painter grouped with a Map of `Math.round(alpha*256)`.
- [ ] Run it: it passes. Commit "feat: background pattern marks for seven patterns, fades and motions".

### Task 3: Draw it in the editor and the MP4; save it

**Files:**
- Modify: `src/canvas/EditorStage.tsx`, `src/export/drawScene.ts`, `src/store/persistence.ts`, `src/store/persistence.test.ts`, `src/store/editorStore.ts` (`ProjectSettings` gains `'pattern'`), `src/store/editorStore.test.ts`

**Interfaces:**
- **Consumes:** `patternMarks`, `paintPattern`.
- **Produces:** `patternShapeConfig(project, t)`, a `{ listening: false, sceneFunc }` object exported from `src/render/pattern.ts`. Both renderers use it.

- [ ] **Write tests:**
  - persistence round-trips a project with `pattern: { ...newPattern('grid'), motion: 'drift' }`;
  - it rejects a project whose pattern has an unknown type, or is missing `spacing`;
  - the store's `updateProject({ pattern })` sets it and undo removes it.
- [ ] Run: these fail.
- [ ] Implement:
  - `isPattern` in persistence;
  - `ProjectSettings`;
  - the shape in EditorStage, inside the clip group before the items;
  - the shape in drawScene, after the background rect.
- [ ] Run the tests: they pass. Run `npm run build`: the type check is clean. Commit "feat: draw the background pattern in the editor and the video, and save it".

### Task 4: Read and resolve `canvas.pattern`

**Files:**
- Modify: `src/scene/format.ts` (`SceneDoc.canvas.pattern?: ScenePattern | null`), `src/scene/read.ts`, `src/scene/resolve.ts`
- Test: `src/scene/read.test.ts`, `src/scene/resolve.test.ts`

**Interfaces:**
- **Produces:** `ScenePattern = { type: PatternType } & Partial<Omit<Pattern, 'type'>>`, and `resolvePattern(s: ScenePattern | null | undefined): Pattern | undefined`.

- [ ] **Write tests:**
  - **Shorthand and mapping:**
    - `pattern: dots` gives `{ type: 'dots' }`, and `pattern: none` gives null;
    - a full mapping is read with `every: 4s` → 4;
    - `pattern: dotz` gives "unknown pattern "dotz"; did you mean dots?";
    - a mapping without type gives "a pattern needs a type".
  - **Problems:**
    - `angle` with grid gives "angle only works with type: lines";
    - `major` with dots gives "major only works with type: grid";
    - `speed` with breathe gives "speed only works with motion: drift";
    - `direction` with wave gives "direction only works with motion: drift or sweep";
    - `every` with drift and `strength` with none each give their message;
    - spacing 8 gives "must be between 16 and 400";
    - major 2.5 gives "major is a whole number of cells from 0 to 20";
    - an unknown key gives a did-you-mean suggestion.
  - **Resolving:**
    - `motion: sweep` gives direction down and every 4;
    - given values win;
    - no pattern gives `project.pattern` undefined.
- [ ] Run: these fail. Implement `readPattern` and `resolvePattern`. Run: they pass. Commit "feat: scene code reads background patterns".

### Task 5: Serialize, compare and patch

**Files:**
- Modify: `src/scene/serialize.ts` (`patternFields`, `patternValue`, canvas), `src/scene/compare.ts` (`samePattern` in `sameCanvas`), `src/scene/patch.ts` (`patchCanvas`)
- Test: `src/scene/serialize.test.ts`, `src/scene/compare.test.ts`, `src/scene/patch.test.ts`

- [ ] **Write tests:**
  - **Serializing:**
    - the default dots pattern serializes as `pattern: dots`;
    - grid with opacity 0.1, major 4 and drift at speed 30 serializes as a mapping with exactly type, opacity, major, motion and speed;
    - lines with angle 45 doesn't write angle;
    - sweep with direction down doesn't write direction;
    - a round trip (serialize, then `sceneToProject`) gives `sameProject` for every type and motion.
  - **Comparing:** `samePattern` ignores keys that don't apply.
  - **Patching:**
    - adding a pattern to code with comments keeps the comments;
    - changing the opacity in a pattern mapping that has a comment on `type` keeps the comment and changes only `opacity`;
    - removing the pattern deletes the key;
    - changing a shorthand `pattern: dots` to grid gives `pattern: grid`.
- [ ] Run: these fail. Implement. Run the scene tests: they pass. Commit "feat: scene code writes background patterns and keeps comments".

### Task 6: Background section and the top-bar Pattern button

**Files:**
- Create: `src/panels/BackgroundSection.tsx`, `src/panels/PatternTile.tsx`
- Modify: `src/panels/PropertiesPanel.tsx` (empty state), `src/panels/TopBar.tsx` (`onPattern` prop), `src/app/App.tsx`, `src/styles.css`

- [ ] **Implement:**
  - **Tiles:** a `<canvas width=56 height=40>` per type, painted with `paintPattern` and a preview pattern (spacing × 0.3, at least 6; size × 0.6, at least 0.75; opacity × 2.5, at most 1) on the background.
  - **Fields** follow section 4 of the spec, with Opacity as a % NumberField (1–100).
  - **The top bar's Pattern button** (`aria-label` "Background pattern") calls `onPattern`. App deselects and shows the Properties tab.
- [ ] Verify through the end-to-end run in Task 8. The type check and build are clean. Commit "feat: a Background section with pattern tiles, and a Pattern button".

### Task 7: Docs, schema, skill, example and AI prompts

**Files:**
- Modify:
  - `docs/scene-format.md` ("## Background patterns" after "Canvas and coordinates", plus a rule);
  - `public/scene.schema.json` (`canvas.pattern`);
  - `skills/flowreel/SKILL.md` (via `npm run sync:skill`);
  - `examples/load-balancing.scene.yaml`;
  - `src/ai/prompts.ts`;
  - `src/scene/examples.test.ts`.

- [ ] **Write tests:**
  - the guide has "## Background patterns" and mentions every type and motion;
  - the schema's `canvas.properties.pattern` lists every type;
  - the load-balancing example's project has `pattern.type === 'grid'` and `motion === 'drift'`;
  - the system prompt mentions background patterns.
- [ ] Run: these fail. Update the docs, schema, example and prompts, and run sync. Run: they pass. Commit "docs: background patterns in the guide, schema, skill and example".

### Task 8: End-to-end check

**Files:**
- Create: `e2e/pattern.e2e.mjs` (port 5201)
- Modify: `package.json` (`test:e2e` adds it)

- [ ] **Steps:**
  1. Paste a scene with `pattern: { type: dots, opacity: 0.6, size: 4 }` and no items. The pixel at the lattice point (544, 960) is brighter than (560, 976).
  2. Paste the drift version (speed 200). The pixels around a lattice point differ between t = 0 and t = 0.08.
  3. Clear the scene, click the canvas background, and click the "Grid pattern" tile. The code contains `pattern: grid`.
  4. Set Opacity to 20. The code has `opacity: 0.2` under `pattern:`.
  5. Select an item, click the top-bar Pattern button, and the Background section is visible.
  6. Export the MP4, extract a frame with ffmpeg, and find pattern pixels brighter than the background.
- [ ] Run `node e2e/pattern.e2e.mjs`: it passes. Run all of `npm test`, `npm run build` and `npm run test:e2e`. Commit "test: end-to-end check for background patterns".
