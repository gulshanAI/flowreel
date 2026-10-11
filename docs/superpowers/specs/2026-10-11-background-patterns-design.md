# Background Patterns: Design

Date: 2026-10-11
Status: Approved (conversation), ready for planning
Builds on: `2026-10-10-loops-design.md`

## 1. Intent

Many tech reels sit on a faint pattern, such as a grid or a dot matrix, instead of a flat colour. The user wants:
- the same choice of patterns;
- settings they can change;
- an optional animation of the pattern itself.

### Decisions made with the user

- **Patterns:**
  - the four the user picked: `grid`, `dots`, `lines` (stripes at any angle, diagonal by default) and `plus`;
  - three more, because the user asked for any others: `isometric`, `hexagons` and `rings`.
- **Animations:** all four: `drift`, `breathe`, `wave` and `sweep`.
- **Edge fade:** available as an option (`fade`).

### Success criteria

- `pattern: dots` in the canvas block shows a dot matrix behind every item, in the editor and in the MP4.
- `motion: drift` scrolls the pattern smoothly forever, with no visible jump.
- Fade, breathe, wave and sweep change the pattern's brightness as described.
- The Background section in Properties (shown when nothing is selected) sets everything. Every change is written to scene code, keeping comments, and can be undone.
- Old saves and old scene code keep working: no pattern means the plain colour, as before.

## 2. Model

```ts
type PatternType = 'grid' | 'dots' | 'lines' | 'plus' | 'isometric' | 'hexagons' | 'rings';
type PatternMotion = 'none' | 'drift' | 'breathe' | 'wave' | 'sweep';
type PatternFade = 'none' | 'center' | 'top' | 'bottom';
type PatternDirection = 'up' | 'down' | 'left' | 'right' | 'up-left' | 'up-right' | 'down-left' | 'down-right';

interface Pattern {
  type: PatternType;
  color: string;        // default #ffffff
  opacity: number;      // 0–1
  spacing: number;      // 16–400 px between lines, dots or marks
  size: number;         // 0.5–20: line width, or dot radius for dots
  major: number;        // grid: a brighter line every N cells, 0 = none (whole number 0–20)
  angle: number;        // lines: 0–180 degrees; 0 = horizontal, 45 = rising to the right, 90 = vertical
  fade: PatternFade;
  motion: PatternMotion;
  direction: PatternDirection;  // drift and sweep
  speed: number;        // drift: 1–500 px per second
  every: number;        // breathe, wave and sweep: 0.5–60 seconds per cycle
  strength: number;     // breathe, wave and sweep: 0.1–5
}
Project.pattern?: Pattern   // absent = just the background colour
```

**Defaults per type** (`src/model/pattern.ts`):

| Type | Spacing | Size | Opacity | Notes |
|---|---|---|---|---|
| grid | 64 | 1.5 | 0.08 | major lines are 2.2× as bright |
| dots | 32 | 2.5 | 0.18 | size = dot radius |
| lines | 24 | 1.5 | 0.06 | |
| plus | 64 | 2 | 0.18 | arms reach `max(4, 3·size)` from the centre |
| isometric | 64 | 1.5 | 0.07 | spacing = triangle side |
| hexagons | 48 | 1.5 | 0.08 | spacing = hexagon side (centre to corner) |
| rings | 96 | 1.5 | 0.08 | circles around the canvas centre |

- **Other defaults:** colour `#ffffff`, major 0, angle 45, fade `none`, motion `none`, direction `up`, speed 24, every 4, strength 1.
- **Per-motion defaults:**
  - every: breathe 4 s, wave 3 s, sweep 4 s;
  - direction: drift `up`, sweep `down`.
- **`newPattern(type)`** gives a type's defaults.
- **`withMotion(pattern, motion)`** sets the motion, and resets `every` and `direction` to that motion's defaults.
- **Changing the type in the editor:**
  - spacing, size, opacity, major and angle reset to the new type's defaults;
  - colour, fade and all the motion settings carry over.
- **Persistence:** saves accept `pattern` when present and validate it. Older saves have none.
- **Store:** `updateProject({ pattern })` sets it or clears it, as one undo step.

## 3. Drawing (`src/render/pattern.ts`, pure)

`patternMarks(pattern, width, height, t) → Mark[]`

```ts
type Mark =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; alpha: number }
  | { kind: 'dot'; x: number; y: number; r: number; alpha: number }
  | { kind: 'arc'; x: number; y: number; r: number; from: number; to: number; alpha: number };
```

`paintPattern(ctx, pattern, marks)` draws them on any 2D canvas context:
- lines and arcs are stroked at `pattern.size`;
- caps are round, except when lines are split into pieces (see "Pieces" below). Then they are flat (`butt`), because neighbouring pieces of different brightness are stroked separately and round caps would overlap into a bright bead at every joint;
- dots are filled;
- everything is in `pattern.color`.
- Marks are grouped by alpha (rounded to 1/256), so each group is one path and one draw call.

### Geometry

- **Drift offset:** `o = speed · t · u`, where `u` is the unit vector of `direction` (`up` = (0, −1), diagonals normalised). Without drift, `o = 0`. The offset is never wrapped. Each lattice line k sits at `o·n + k·spacing`, so the motion is continuous and seamless, and major lines keep their index.
- **Line families:**
  - a family is parallel lines with direction angle φ (screen degrees, y down), unit normal `n = (−sin φ, cos φ)` and spacing `d`;
  - each line is clipped to the canvas, padded by `size`.
  - **grid:** φ = 0° and 90°, d = spacing. Lines whose index k is a multiple of `major` (when major > 0) are major lines.
  - **lines:** φ = −angle, d = spacing.
  - **isometric:** φ = 0°, 60° and 120°, with d = spacing · √3/2. These three families meet at the lattice points of the triangle grid.
- **Lattices:**
  - **dots:** a dot at `o + (i·s, j·s)`.
  - **plus:** at the same points, two lines (horizontal and vertical) with arms of `max(4, 3·size)`.
  - **hexagons** (pointy-top): side r = spacing, centres at `o + (i·√3r + (j odd ? √3r/2 : 0), j·1.5r)`. Each hexagon draws only its upper-left, upper-right and right edges, so every shared edge is drawn exactly once.
  - Lattices cover the canvas plus one spacing on each side.
- **rings:**
  - circles around the canvas centre with radii `phase + k·spacing` (k ≥ 0), where `phase = (speed · t) mod spacing` with drift (rings drift outward and `direction` is ignored), and 0 otherwise;
  - radii run up to the half-diagonal plus one spacing, and radii below 1 are skipped.
- **Pieces:** when brightness varies across the canvas (fade ≠ none, or motion wave or sweep), lines are split into pieces of at most 32 px and rings into arcs of at most 32 px, so each piece gets its own brightness. Otherwise lines are whole and each ring is one full arc.

### Brightness

Each mark's alpha is `opacity × fade(x, y) × motion(x, y, t) × (major ? 2.2 : 1)`, clamped to 0–1. (x, y) is the mark's midpoint. Marks below 0.004 are dropped. With `smoothstep(a, b, v)` and `k = strength`:

- **fade:**
  - `center`: `1 − smoothstep(0.3, 1.05, e)`, where `e = √((dx / (w/2))² + (dy / (h/2))²)` from the canvas centre;
  - `top`: `1 − smoothstep(0.05, 0.85, y/h)`;
  - `bottom`: `1 − smoothstep(0.05, 0.85, 1 − y/h)`.
- **breathe:** `1 + 0.8k · sin²(π t / every)`.
- **wave:**
  - the front radius is `R = −3B + (t mod every) / every · (D + 6B)`, where D is the half-diagonal and the band is `B = max(90, 1.5 · spacing)`. Each cycle starts and ends 3 band widths off the canvas, so a new cycle never jumps in brightness;
  - `boost = exp(−((dist − R) / B)²)`, where dist is the distance from the canvas centre;
  - the alpha factor is `1 + 2.5k · boost`.
- **sweep:**
  - the band runs along the `direction` vector u, with `B = max(120, 2 · spacing)`;
  - its position is `P = pmin − 3B + (t mod every) / every · (pmax − pmin + 6B)`, where pmin and pmax are the smallest and largest `x·u` over the canvas corners. Like the wave, it starts and ends off the canvas;
  - `boost = exp(−((x·u − P) / B)²)`, and the alpha factor is `1 + 2.5k · boost`.
- **Growth:** in a wave or sweep, a dot's radius is multiplied by `1 + 0.5k · boost`, and so are a plus mark's arms.

### Where it is drawn

- **Editor:** a Konva `Shape` with `listening: false` sits inside the canvas clip group, after the background rect and before the items. Its `sceneFunc` paints `patternMarks(project.pattern, w, h, time)` on the native context.
- **Exporter:** `drawSceneOnLayer` adds the same shape after the background rect.
- **One function** produces the marks for both, so the editor and the MP4 always match.
- Line labels keep their background-coloured chip, which covers the pattern under the label. That is intended.

## 4. Editor

- **Properties, nothing selected:** a **Background** section sits above the existing hints.
  - **Colour:** the canvas background.
  - **Pattern:** a row of eight tiles (None, Grid, Dots, Lines, Plus, Isometric, Hexagons, Rings):
    - each tile is a small canvas with that pattern drawn by `paintPattern` on the current background;
    - each has `aria-label` "<Name> pattern" and `aria-pressed`.
  - **With a pattern:**
    - Colour, Opacity (shown as %, 1–100), Spacing (px), Size;
    - Angle (lines only), Major every (grid only, 0 = none), Fade;
    - Motion (None, Drift, Breathe, Wave, Sweep);
    - Direction (drift and sweep), Speed (drift, px/s);
    - Every (breathe, wave and sweep, in s), Strength (breathe, wave and sweep).
  - Choosing a tile applies the type change rule from section 2. Clicking the tile that is already selected changes nothing. Choosing a motion applies `withMotion`.
- **Top bar:** a **Pattern** button (icon `grid-3x3`) next to the Background colour. It deselects everything and switches the right panel to Properties, where the Background section is.

## 5. Scene code

```yaml
canvas:
  size: 9:16
  background: "#0b0b0c"
  pattern: dots              # shorthand: a type with all its defaults (or none)
---
canvas:
  pattern:
    type: grid               # grid, dots, lines, plus, isometric, hexagons, rings
    color: "#ffffff"
    opacity: 0.1             # 0–1
    spacing: 64              # 16–400 px
    size: 1.5                # line width or dot radius, 0.5–20
    major: 4                 # grid only: a brighter line every 4 cells
    angle: 45                # lines only: 0–180
    fade: center             # none, center, top, bottom
    motion: drift            # none, drift, breathe, wave, sweep
    direction: up            # drift and sweep: up, down, left, right, up-left, up-right, down-left, down-right
    speed: 24                # drift: px per second, 1–500
    every: 4s                # breathe, wave, sweep: seconds per cycle, 0.5–60
    strength: 1              # breathe, wave, sweep: 0.1–5
```

- **`canvas.pattern`** is a type name, `none`, or a mapping with a required `type`.
- **Problems** (each with its path; did-you-mean where useful):
  - an unknown key, type, fade, motion or direction;
  - a mapping without `type`;
  - numbers out of range;
  - `major` that isn't a whole number from 0 to 20;
  - keys that don't apply:
    - "angle only works with type: lines";
    - "major only works with type: grid";
    - "speed only works with motion: drift";
    - "direction only works with motion: drift or sweep";
    - "every only works with motion: breathe, wave or sweep";
    - "strength only works with motion: breathe, wave or sweep".
- **Resolving:** start from `newPattern(type)`, apply `withMotion` when `motion` is given, then the given values.
- **Writing scene code back:** `patternFields(pattern)` gives `type` plus each value that differs from its default (rounded to 2 decimals; opacity to 3, so 12.5 % survives). Keys that don't apply to the type or motion are never written. `patternValue` is the bare type name when only `type` remains, otherwise the mapping.
- **Comparing:** `samePattern(a, b)` compares `patternFields` (two missing patterns are equal) and is part of `sameCanvas`.
- **Patching:**
  - removing the pattern deletes the key;
  - when the current code has a `pattern` mapping, each key is set or removed separately, so comments survive;
  - otherwise the key is set to `patternValue`.
- **Docs and AI support:**
  - the guide gets a "Background patterns" section and a writing rule ("keep patterns faint: opacity 0.05–0.2, and let fade: center keep the middle clear");
  - the JSON Schema gets `canvas.pattern`;
  - SKILL.md is regenerated, and the system prompt names background patterns;
  - `examples/load-balancing.scene.yaml` gets a faint grid that fades at the centre and drifts up. The AI drawer's example description mentions it.

## 6. Testing

- **Unit tests:**
  - **model:** defaults, `newPattern`, `withMotion`.
  - **marks:**
    - every type produces marks inside the canvas;
    - grid line count and major brightness;
    - the dot lattice;
    - the lines angle;
    - isometric lines meet;
    - each hexagon edge is drawn once;
    - rings;
    - drift is continuous: a line moves by `speed·dt` and never jumps;
    - drift over one spacing gives the same picture;
    - fade values at the centre and the edges;
    - breathe over time;
    - the wave front;
    - the sweep band;
    - wave growth;
    - alpha clamped and tiny alphas dropped.
  - **painter:** groups by alpha (a fake context counts the strokes).
  - **persistence:** saves with a pattern; bad pattern data is rejected.
  - **scene:** read (shorthand, mapping, every problem), resolve, serialize (shorthand, non-defaults only), compare, patch (key by key with comments kept, removal, from shorthand).
  - **schema and examples**, guide content.
- **End to end** (`e2e/pattern.e2e.mjs`):
  - paste a scene with `pattern: dots`: a pixel at a lattice point is brighter than one between points;
  - with `motion: drift`, two times give different pixels;
  - the Background tiles in Properties write `pattern: grid` to the code;
  - Opacity writes a mapping;
  - the top-bar Pattern button shows the section;
  - the MP4 exports with pattern pixels in a frame.

## 7. Out of scope

- More than one pattern, or patterns that change between acts or start partway through the video.
- Noise or grain, gradients, glows, and image backgrounds.
- Per-pattern colours for the wave or sweep highlight.
