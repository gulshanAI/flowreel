# Scene Code: Design

Date: 2026-10-10
Status: Approved (conversation), ready for planning
Builds on: `2026-10-09-motion-graphic-editor-poc-design.md`

## 1. Intent

Every scene on the canvas also exists as readable **scene code** (YAML; JSON accepted). A
technical person or any AI can write or edit that code, and the canvas reflects it. Canvas edits
flow back into the code. This follows Mermaid's "diagram as text" idea, but adds what Mermaid
lacks: free positioning, our icons and look, and a timeline with in/out animations.

### Research summary (why our own format)

- Mermaid describes structure. Its layout engine (ELK or Dagre) places nodes. It has icon nodes
  and a looping edge animation since v11, but no timeline. It can't describe free positions or
  timed animations, and canvas edits can't be written back into it.
- mermaid-to-excalidraw shows that Mermaid can still be an *input*: render with Mermaid, read
  positions from the SVG, convert. That is a possible later "Import from Mermaid" feature, out of
  scope here.
- D2 animates whole "steps" (slideshow-like), not individual items.
- Manim, Motion Canvas and Remotion need real programming.
- AI output is most reliable as JSON/YAML validated against a schema, then actually loaded.

### Decisions made with the user

- Approach A: our own YAML/JSON scene format (Mermaid import later, not now).
- Canvas → code keeps the user's text and patches values in place. Comments, order and formatting
  survive. Helpers that no longer match become fixed values.
- Arrows written as `a -> b` stay connected and follow their items (new "connector" behaviour).

### Success criteria

- Pasting the example scene into the Code tab builds the scene on the canvas. It plays and exports
  to MP4.
- Dragging an item on the canvas updates only the relevant values in the code, and comments are
  kept.
- Invalid code shows line-numbered problems with hints, and the canvas keeps the last valid
  version.
- An AI given the "AI guide" (format rules + JSON Schema + example) can produce a valid scene.
  Every example file passes both the JSON Schema and our parser.

## 2. The format

```yaml
# How an index speeds up a lookup
version: 1
name: Index lookup
canvas:
  size: 9:16              # or 1080x1920, [w, h], 16:9, 1:1, 4:5
  background: "#0b0b0c"
  length: 8               # seconds, 1–120
defaults:                 # optional
  in: fade 0.5s
  out: fade 0.4s
items:
  - id: title
    text: Without an index…
    fontSize: 72
    at: [540, 360]        # centre point, canvas pixels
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

### 2.1 Top level

| Key | Value | Default |
|---|---|---|
| `version` | `1` | 1 |
| `name` | string | `Untitled` |
| `canvas.size` | `9:16`, `16:9`, `1:1`, `4:5`, `WxH`, `[w, h]`; even, 200–3840 | `9:16` (1080×1920) |
| `canvas.background` | color | `#0b0b0c` |
| `canvas.length` | seconds, 1–120 | 10 |
| `defaults.in` / `defaults.out` | animation (see 2.5) | none |
| `items` | list | `[]` |

Unknown keys are errors, with a "did you mean" hint.

### 2.2 Items: kinds

Each item has exactly one kind key:

| Kind key | Value | Editor type |
|---|---|---|
| `text` | the text | text |
| `box` | label text, or `""`/null for none | rect |
| `circle` | label text, or `""`/null | circle |
| `icon` | Lucide icon name | icon |
| `line` / `arrow` | `a -> b` (connected) or `[[x1, y1], [x2, y2]]` (free) | line / arrow |

`id` must match `^[A-Za-z_][A-Za-z0-9_-]*$` and be unique. Items without an `id` get one in order
(`box1`, `text2`, `database1`, …). `name` (optional) is the timeline label and defaults to the id.

### 2.3 Placement and size

- `at: [x, y]` is the item's **centre**.
- Alternatively `below | above | leftOf | rightOf: <id>` with optional `gap` (default 24). The item
  is centred on the other axis. Only one placement key is allowed, and not together with `at`.
- Neither gives the canvas centre.
- Placement loops and unknown ids are errors. An item can't be placed next to a connected
  line/arrow.
- `size: [w, h]` or one number (square) for box, circle and icon. Text sizes itself from its font.
- `rotate` (degrees) and `opacity` (0–1) for placed kinds. Free lines get their geometry from
  their points.

### 2.4 Style keys per kind

| Kind | Keys |
|---|---|
| text | `color`, `fontSize`, `fontWeight` (`regular`/`medium`/`semibold`/`bold` or 400–700), `align`, `pill` (`true` or a color), `pillPadding` |
| box | `fill`, `border`, `borderWidth`, `radius`, plus label `color`, `fontSize`, `fontWeight`, `align` |
| circle | as box without `radius` |
| icon | `color`, `thickness` |
| line / arrow | `color`, `thickness`, `route: straight / elbow` (connected only) |

Colors are `#rgb`, `#rrggbb`, or `none`/`transparent`.

### 2.5 Timing and animation

- `time: 0.4 - 3` (or `[0.4, 3]`, or `0.4` for start only). Alternatively `after: <id>` (starts when
  that item has fully appeared) or `with: <id>` (same start), plus `delay`, and `duration` instead
  of an end.
- With no end, the item lasts to the end of the video.
- `time` can't be combined with `after`/`with`/`delay`. `after` and `with` can't be combined. An end
  and a `duration` can't be combined.
- `in` / `out`: `type [duration] [easing]`, for example `pop 0.5s back`. Durations are `0.5`,
  `0.5s` or `500ms`; the default is 0.5 s. The default easing is `easeOut`. An object form
  `{type, duration, easing}` is also accepted.
- Types are as in the editor. `typewriter` is text-only and in-only. `draw` is line/arrow-only and
  in-only.
- `defaults.in/out` apply where an item doesn't set its own and the type fits the kind. Otherwise
  the kind's default applies (fade; draw for lines and arrows).

### 2.6 JSON

The same structure as JSON is accepted. Valid JSON is valid YAML.

## 3. Editor behaviour

### 3.1 Code panel

The right panel has two tabs, **Properties** and **Code**. The Code tab widens the right column.

The Code tab contains:
- A toolbar: status (`✓ In sync` or `⚠ N problems — canvas shows the last valid version`), Copy,
  Copy as JSON, Download `.scene.yaml`, Open `.yaml`/`.yml`/`.json`, and AI guide.
- A CodeMirror 6 editor with YAML highlighting, line numbers and lint markers.
- A list of problems. Clicking one jumps to its line.

### 3.2 Code → canvas

- After 400 ms without typing, and on blur, the code is applied. If it's valid, the project is
  replaced. The selection is kept if its id still exists, and the playhead is clamped.
- If it's invalid, only the text is stored and the canvas is unchanged.
- One focus session of the editor is one undo step.

### 3.3 Canvas → code

- Every project change made by the editor patches the code.
- Patching re-resolves the current code and compares it with the project. Every item that
  differs gets explicit values for exactly the differing aspects:
  - position: `at` (removing placement keys)
  - size: `size`
  - timing: `time` (removing `after`/`with`/`delay`/`duration`)
  - animation: `in`/`out`
  - style and text keys
  - connected lines: `a -> b` and `route`
  - free lines: points
- Added items are inserted as new nodes with explicit ids. Removed items are deleted. The order
  follows the project.
- When the structure changes, items without ids get their current ids pinned, so auto ids can't
  shift.
- References to removed items become fixed values.
- Comments on untouched nodes, and inline comments on replaced values, are kept.
- If the current code is invalid (or patching can't converge within 3 passes), the code is
  regenerated cleanly. Undo restores the previous text.

### 3.4 Connected lines and arrows

- `Item.connect = { from, to, route }` for lines and arrows.
- The geometry is computed from the items' rest boxes. Straight connectors run from centre to
  centre, cut off at each box or ellipse edge plus a 14 px gap. Elbow connectors use a right-angle
  3-segment path, chosen by the dominant axis.
- When the items overlap, nothing is drawn.
- "Draw" animates along the whole path.
- Connectors can't be dragged or transformed on the canvas.
- The Properties panel has a "Connect" section (From, To, Route, Disconnect). Disconnect turns the
  connector into a free line at the same place.
- Deleting an item deletes connectors attached to it.

### 3.5 Ids, undo, persistence

- New items get readable ids (`box1`, `text2`, `database1`) and name = id. Old saves are migrated
  once on load.
- Undo/redo covers `{ project, sceneText }`.
- `sceneText` is autosaved under `motion-poc:scene`.

## 4. AI guide and files

- `docs/scene-format.md`: the full reference and the AI instructions (single source).
- `public/scene.schema.json`: JSON Schema (draft 2020-12).
- `skills/motion-scene/SKILL.md`: a Claude skill. Its body is the reference, kept identical by
  `npm run sync:skill`, and a test fails if they drift.
- `examples/*.scene.yaml`: `index-lookup` and `relational-sql`.
- The "AI guide" button copies the reference plus the schema.
- A test validates every example and the reference's first example against the JSON Schema
  (Ajv) and our parser.

## 5. Architecture

```
src/scene/
  format.ts     scene types, kinds, keys per kind, constants
  suggest.ts    "did you mean" (edit distance)
  read.ts       plain JS value → SceneDoc + problems (with paths)
  parse.ts      text → YAML document (yaml lib) → located problems (line/col/offsets)
  resolve.ts    SceneDoc → Project (defaults, placement, timing, connectors, auto ids)
  index.ts      sceneToProject(text, measure?)
  serialize.ts  Project → clean YAML text; item → plain value
  compare.ts    tolerant item/project comparison
  patch.ts      patchScene(text, project, measure?) → text
src/render/connectors.ts    connector geometry, partial polylines, bounds
src/model/ids.ts            readable ids, migration
src/model/lineGeometry.ts   free line box ↔ points
src/model/timing.ts         clampTiming (moved from the store)
src/code/CodePanel.tsx      CodeMirror editor + toolbar + problems
src/panels/RightPanel.tsx   Properties | Code tabs
```

New dependencies: `yaml`, `codemirror`, `@codemirror/lang-yaml`, `@codemirror/lint`,
`@codemirror/state`, `@codemirror/view`, `@codemirror/theme-one-dark`. Dev: `ajv`.

## 6. Testing

- **Unit tests:**
  - reading every key, every error with paths and line numbers
  - resolving placement, loops, timing, defaults and connectors
  - serialize → resolve round trip
  - patching: comments kept, helpers converted, add/remove/reorder, pinned ids, removed
    references, invalid-text fallback
  - connector geometry
  - store integration: patch on edit, apply valid/invalid, undo
  - schema/examples consistency, skill in sync with the docs
- **E2E** (`e2e/scene.e2e.mjs`):
  - pasting the example builds 5 rows
  - dragging a box on the canvas updates the code and keeps the comment
  - a typo shows a "did you mean" problem
  - export gives an MP4 of 8 s / 240 frames

## 7. Out of scope

Importing from Mermaid, auto-layout, multiple scenes, connector routing around obstacles,
dragging connector endpoints on the canvas, editing JSON text with JSON-specific tooling (JSON is
accepted as YAML).
