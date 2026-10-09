# Motion Graphic Editor — POC Design

Date: 2026-10-09
Status: Approved (conversation), ready for planning

## 1. Intent

A browser editor for building short motion-graphic videos that explain technical
concepts (e.g. "how database indexing works"), in the visual style of minimal dark
tech reels: dark background, white text, highlighted keyword pills, simple cards,
icons and arrows that animate in and out over time.

This is a **proof of concept**. The goal is to validate the editing flow end to end:
place items on a canvas → give them in/out animations and time ranges → preview →
export an MP4. The full platform (accounts, sharing, scenes, audio, templates) comes
later and is out of scope.

### Success criteria

- A user can recreate a frame sequence like the reference (e.g. text "Relational
  means" + pill "SQL" fading in, a box + arrow + icon appearing after it, then
  everything sliding out) using only the editor UI.
- Preview playback matches the exported video.
- Export produces a valid H.264 `.mp4` at the chosen canvas size and fps, with the
  correct duration, verified with `ffprobe`.

### Assumptions (stated to user, not corrected)

- Single user, browser only. No backend, no login, no database.
- Project autosaves to `localStorage`.
- Single continuous timeline (no separate scenes).
- No audio.
- Default canvas 1080×1920 (9:16).

## 2. Features

### 2.1 Layout

```
┌───────────────────────────────────────────────────────────────────────┐
│ Untitled · Size [1080×1920 ▾] · Background ■ · Duration 10s   [Export]│
├──────────┬──────────────────────────────────────────┬─────────────────┤
│ SHAPES   │                                          │ PROPERTIES      │
│ ▢ Rect   │        Canvas (scaled to fit)            │ x y w h rot     │
│ ○ Circle │                                          │ fill / stroke   │
│ ─ Line   │                                          │ radius/opacity  │
│ → Arrow  │                                          │ text props      │
│ T Text   │                                          │ IN  type/dur/ease│
│ ICONS    │                                          │ OUT type/dur/ease│
│ [search] │                                          │ start / end     │
├──────────┴──────────────────────────────────────────┴─────────────────┤
│ ▶ 00:03.20 / 00:10.00   ruler ........................................ │
│ one row per item: bar = [start,end], shaded in/out portions            │
└───────────────────────────────────────────────────────────────────────┘
```

Editor chrome is dark-themed to match the output style.

### 2.2 Library panel (left)

- Shapes: **Rectangle, Circle, Line, Arrow, Text**. Click adds the item at canvas
  center; dragging onto the canvas adds it at the drop point.
- **Icons**: searchable grid of Lucide icons (`lucide-static`). Click or drag to add
  an icon item. Search filters by icon name.
- New items start at the current playhead time and last 3 s (clamped to the project
  duration), with default in = Fade 0.5 s and out = Fade 0.5 s.

### 2.3 Canvas (center)

- Konva stage showing the scene at the playhead time, scaled to fit the available
  area while keeping the project aspect ratio.
- Click selects; drag moves; Konva Transformer handles resize and rotate.
  Line/Arrow only get left/right resize handles plus the rotate handle (rotation is
  how a line is pointed in a direction).
- Click on empty canvas deselects.
- Keyboard: `Delete`/`Backspace` removes the selected item, `⌘/Ctrl+D` duplicates,
  `⌘/Ctrl+Z` undo, `⇧⌘/Ctrl+Shift+Z` redo, `Space` play/pause. Shortcuts are ignored
  while focus is in an input.
- An item is visible only while `start ≤ t < end`. Editing manipulates the item's
  rest state (its pose between the in and out animations).

### 2.4 Properties panel (right)

Shown for the selected item; project settings shown when nothing is selected.

- Common: name, x, y, width, height, rotation, opacity.
- Shape style: fill, stroke color, stroke width, corner radius (rect only).
- Text (Text items; optional label for Rect/Circle): content, font size, font
  weight (400/500/600/700), color, alignment, optional **pill** background (color,
  padding, auto radius) — the highlighted-keyword look. The pill fills the text
  item's box; Text items auto-fit their box to the content (+ padding) whenever
  content, font size, weight or padding change.
- Icon: icon name (read-only + "change" opens picker), color (= stroke), stroke width.
- Timing: start, end (seconds, 2 decimals).
- In animation: type, duration, easing. Out animation: type, duration, easing.

### 2.5 Animations

| Type        | In                                | Out                               | Applies to   |
|-------------|-----------------------------------|-----------------------------------|--------------|
| none        | appears instantly                 | disappears instantly              | all          |
| fade        | opacity 0 → 1                     | opacity 1 → 0                     | all          |
| slideUp     | from +offset y, fading in         | to −offset y, fading out          | all          |
| slideDown   | from −offset y, fading in         | to +offset y, fading out          | all          |
| slideLeft   | from +offset x, fading in         | to −offset x, fading out          | all          |
| slideRight  | from −offset x, fading in         | to +offset x, fading out          | all          |
| pop         | scale 0.6 → 1 (about center), fade| scale 1 → 0.6, fade               | all          |
| typewriter  | characters revealed 0 → n         | —                                 | text         |
| draw        | line/arrow drawn 0 → full length  | —                                 | line, arrow  |

- Slide offset: 60 px in project coordinates.
- Easings: `linear`, `easeIn`, `easeOut` (default), `easeInOut`, `back` (overshoot,
  good for pop).
- Types not applicable to an item's kind are hidden in its dropdown.

### 2.6 Timeline (bottom)

- Transport: play/pause button, current time / total (`mm:ss.cc`).
- Ruler with second ticks; click or drag on the ruler to scrub the playhead.
- One row per item, top row = topmost layer. Row label = item name.
- Bar spans `[start, end]`; in/out portions drawn as shaded segments.
- Drag bar body to move in time (duration preserved, clamped to `[0, duration]`);
  drag left/right edge to change start/end (min length 0.1 s).
- Click row selects the item. Selected row highlighted.
- Playback advances via `requestAnimationFrame`, stops at the end.

### 2.7 Top bar

- Project name (editable).
- Canvas size: presets 9:16 1080×1920, 16:9 1920×1080, 1:1 1080×1080,
  4:5 1080×1350, custom W×H. Custom values rounded to even and clamped to 200–3840.
- Background color.
- Duration (1–120 s). Shortening clamps item times.
- **Export** button → Export dialog.
- **New** (reset project, with confirm).

### 2.8 Export

- Dialog: fps (30 / 60), shows resolution and duration; Start → progress bar with
  cancel → downloads `<project-name>.mp4`.
- Unsupported browser → clear message ("Use Chrome, Edge or Safari").

## 3. Architecture

### 3.1 Stack

React 19 + TypeScript + Vite, Konva + react-konva, Zustand (+ `zundo` for
undo/redo), `lucide-static` for icon SVGs, `@fontsource/inter` (bundled font),
Mediabunny for MP4 muxing, Vitest for tests.

### 3.2 Data model

```ts
type ItemType = 'rect' | 'circle' | 'line' | 'arrow' | 'text' | 'icon';
type AnimType = 'none' | 'fade' | 'slideUp' | 'slideDown' | 'slideLeft'
              | 'slideRight' | 'pop' | 'typewriter' | 'draw';
type Easing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'back';

interface Anim { type: AnimType; duration: number; easing: Easing }

interface TextProps {
  content: string; fontSize: number; fontWeight: 400 | 500 | 600 | 700;
  color: string; align: 'left' | 'center' | 'right';
  pill: { enabled: boolean; color: string; padding: number };
}

interface Item {
  id: string; type: ItemType; name: string;
  x: number; y: number; width: number; height: number;   // top-left + box, project px
  rotation: number; opacity: number;
  style: { fill: string; stroke: string; strokeWidth: number; cornerRadius: number };
  text?: TextProps;        // required for 'text', optional label for rect/circle
  icon?: { name: string }; // required for 'icon'
  start: number; end: number;
  animIn: Anim; animOut: Anim;
}

interface Project {
  name: string; width: number; height: number; background: string;
  duration: number; items: Item[];  // array order = paint order (last on top)
}
```

Line/Arrow: drawn from `(x, y + height/2)` to `(x + width, y + height/2)` within the
box rotated by `rotation` — keeps one geometry model (box + rotation) for all items.

### 3.3 Animation engine (`engine/`)

`resolveItem(item, t): Resolved`, a pure function:

```ts
interface Resolved {
  visible: boolean;
  dx: number; dy: number;      // offset from rest position
  scale: number;               // about item center
  opacity: number;             // multiplied with item.opacity
  textProgress: number;        // 0..1 fraction of characters shown
  drawProgress: number;        // 0..1 fraction of line drawn
}
```

- `t < start || t >= end` → `visible: false`.
- In phase: `p = ease((t − start) / inDur)` for `t < start + inDur`.
- Out phase: `q = ease((t − (end − outDur)) / outDur)` for `t ≥ end − outDur`.
- Otherwise rest: `{dx:0, dy:0, scale:1, opacity:1, textProgress:1, drawProgress:1}`.
- In/out durations are clamped so `inDur + outDur ≤ end − start` (each scaled
  proportionally if they overflow).

`easing.ts` exports `ease(name, x)`, clamping x to [0, 1].

### 3.4 Rendering (`canvas/`)

- **Shared, pure drawing description.** `describeItem(item, resolved, getIcon)`
  returns `{ group: GroupConfig, children: NodeDesc[] }` where
  `NodeDesc = { kind: 'Rect' | 'Ellipse' | 'Line' | 'Arrow' | 'Text' | 'Image', config }`.
  It has no React/Konva imports and is unit-tested.
  - The editor's React `SceneRenderer` maps each `NodeDesc` to the matching
    react-konva component.
  - The exporter builds `new Konva[kind](config)` nodes from the same
    descriptions. Preview and export therefore draw identically.
- Group: positioned at the item center (`x + w/2 + dx`, `y + h/2 + dy`) with
  `offset = (w/2, h/2)`, so rotation and pop-scale happen about the center;
  `scale = resolved.scale`; `opacity = item.opacity × resolved.opacity`. Children
  use local coordinates `0..w, 0..h`.
  - Rect → `Rect` (+ centered label `Text` if `text` set).
  - Circle → `Ellipse` filling the box (+ label).
  - Line/Arrow → `Line`/`Arrow` from `(0, h/2)` to `(progress × w, h/2)`; the arrow
    head therefore travels with the draw.
  - Text → optional pill `Rect` filling the box (radius `min(h/2, 14)`) + `Text`
    filling the box, `verticalAlign: middle`; typewriter shows
    `content.slice(0, round(progress × length))`.
  - Icon → `Image` filling the box.
- Editor transforms account for the resolved pose: after drag/transform, the new
  rest center is `(node.x − dx, node.y − dy)` and the new size is
  `w × node.scaleX / resolved.scale` (same for height); node scale is reset.
- Icons: `lucide-static` SVG string → color/stroke substituted → `Image` via
  data URL, cached by `(name, color, strokeWidth)`. A hook loads the image
  asynchronously; export waits for all icon images before encoding.
- Editor stage scales the project to fit (`scale = min(availW/w, availH/h)`), and
  hosts the Transformer for the selected item.

### 3.5 State (`store/`)

Zustand store:

- `project`, `selectedId`, `time`, `playing`.
- Actions: `addItem(type, opts)`, `updateItem(id, patch)`, `removeItem(id)`,
  `duplicateItem(id)`, `select(id|null)`, `setTime(t)`, `setPlaying(b)`,
  `updateProject(patch)` (enforces size rounding/clamping and duration clamping of
  items), `moveItemLayer(id, dir)`, `resetProject()`.
- `zundo` temporal middleware tracks `project` only (not time/selection/playing).
- Persistence: `project` saved to `localStorage` key `motion-poc:project` (debounced
  300 ms); loaded on start, falling back to defaults if missing or invalid.

### 3.6 Export (`export/`)

- `frameSchedule(duration, fps)` → `{ count, timestampAt(i), durationOf() }` pure
  helper (count = `round(duration × fps)`, timestamps in seconds).
- `exportMp4(project, { fps, onProgress, signal })`:
  1. Check `VideoEncoder` exists and
     `VideoEncoder.isConfigSupported({codec:'avc1.640028', width, height})`; try
     a lower-level codec string fallback; else throw `UnsupportedError`.
  2. Wait for `document.fonts.ready` and preload all icon images.
  3. Create an off-screen `Konva.Stage` (container = detached div) at project size
     with one layer (pixel ratio 1). Per frame: `layer.destroyChildren()`, build
     nodes from `describeItem` for every visible item at `t`, `layer.draw()`, then
     copy the layer canvas into a fixed `width × height` export canvas.
  4. Mediabunny `Output` with `Mp4OutputFormat` + `BufferTarget` + `CanvasSource`
     on the export canvas (codec `avc`, high-quality bitrate) → per frame
     `await source.add(t, 1/fps)`, report progress, check `signal.aborted`.
  5. `output.finalize()` → `Blob` → download.


### 3.7 Error handling

- Unsupported encoder → dialog shows message, no crash.
- Export failure mid-way → dialog shows error text; cancel → no download.
- Invalid persisted project → ignored, defaults loaded.
- Numeric inputs: non-numbers ignored; values clamped (size, duration, times,
  durations ≥ 0, opacity 0–1).

## 4. Testing

- **Unit (Vitest)**:
  - `easing`: endpoints and monotonicity for each easing (back overshoots).
  - `resolveItem`: hidden outside range; each in/out type at start, mid, end of
    phase; rest state; in/out duration clamping; typewriter/draw progress.
  - store: add/update/remove/duplicate, retime clamping, canvas size rounding and
    clamping, duration shrink clamps items, undo/redo of project edits.
  - `frameSchedule`: count and timestamps for 30/60 fps, non-integer durations.
  - `describeItem`: node configs for representative items (text pill, typewriter
    slice, line draw points, group transform with dx/dy/scale).
- **End to end (manual + scripted)**: run dev server, build a sample scene, export
  with 30 fps, verify the file with `ffprobe` (codec h264, width/height, duration
  ≈ project duration, frame rate).

## 5. Out of scope (POC)

Accounts, backend, sharing, multiple scenes, audio, templates, pre-built tech
blocks, grouping, multi-select, snapping/guides, keyframes beyond in/out, JSON
import/export, mobile layout.
