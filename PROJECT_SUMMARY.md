# Flowreel: Project Summary

Last updated: 2026-10-13
Everything is on `main` at https://github.com/gulshanAI/flowreel. Every push to `main` deploys the test stage
(§18). Flowreel started as the "Motion Graphic Editor" POC; §1–§17 describe how it was built, step by step.

## 1. Goal

The long-term goal is a platform where anyone can make short motion-graphic videos that explain
technical concepts, such as "how database indexing works". The visual style follows minimal, dark
tech reels: white text, highlighted keyword "pills", simple cards, icons and arrows that animate in
and out.

This first step is a small **proof of concept (POC)** to test the core editing flow:

> place items on a canvas → give each an in/out animation and a time range → preview → export an MP4

## 2. Decisions made together

| Question | Decision |
|---|---|
| What goes in the left "diagrams" panel? | **Basic shapes only**: Rectangle, Circle, Line, Arrow, Text, plus an icon library. Diagrams are built from these, not from pre-built tech blocks. |
| How are rendering and export done? | **Option A: a canvas engine with MP4 export in the browser.** No server is needed. |
| Rejected: Remotion | It needs a render server, and companies with more than 3 people need a paid license. |
| Rejected: HTML elements + screen recording | Export would be a real-time recording, usually WebM, with uneven quality. |
| Icon library | Lucide (about 2,100 icons). |
| Assumptions accepted for the POC | Browser only; one user; no login or backend; autosave in the browser; one continuous timeline (no separate scenes); no audio; default canvas 1080×1920 (9:16). |

## 3. What the POC does

### Layout

```
┌───────────────────────────────────────────────────────────────────────┐
│ Project name · Size · Background · Length · Undo/Redo · New · Export   │
├──────────┬──────────────────────────────────────────┬─────────────────┤
│ SHAPES   │                                          │ PROPERTIES      │
│ ICONS    │        Canvas (scaled to fit)            │ of the selected │
│ (search) │                                          │ item            │
├──────────┴──────────────────────────────────────────┴─────────────────┤
│ ▶ time   ruler + one bar per item (shaded in/out portions) + playhead  │
└───────────────────────────────────────────────────────────────────────┘
```

### Features

- **Left panel**
  - Rectangle, Circle, Line, Arrow and Text. Click one to add it at the canvas center, or drag it onto the canvas.
  - Searchable Lucide icons. Search matches icon names and tags; tech icons are listed first.
- **Canvas**
  - Click to select. Drag to move. Use the handles to resize and rotate.
  - Clicking empty space deselects.
  - An item shows only while the playhead is inside its time range.
- **Properties panel**
  - Layout: X, Y, width, height, rotation, opacity.
  - Style: fill, border and corner radius for shapes; color and thickness for lines and icons.
  - Text: content, size, weight, color and alignment, plus the highlight **pill** used in the reference.
  - Rectangles and circles can carry a text label.
  - Timing: start and end.
  - In and out animation: type, duration and easing.
  - Buttons to reorder layers, duplicate and delete.
- **Animations**

  | Type | In | Out |
  |---|---|---|
  | None | ✓ | ✓ |
  | Fade | ✓ | ✓ |
  | Slide up / down / left / right (60 px, with fade) | ✓ | ✓ |
  | Pop (scale from 0.6, with fade) | ✓ | ✓ |
  | Typewriter (text only) | ✓ | |
  | Draw (line and arrow only) | ✓ | |

  Easings: Linear, Ease in, Ease out, Ease in-out, Back (overshoot).
- **Timeline**
  - One row per item; the top row is the top layer.
  - Drag a bar to move it in time. Drag either edge to change its start or end.
  - Click or drag the ruler to scrub. Play and pause show the time as `mm:ss.cc`.
- **Top bar**
  - Size presets: 9:16 (1080×1920), 16:9, 1:1, 4:5. Custom sizes are rounded to even numbers and limited to 200–3840 px.
  - Background color and video length (1–120 s).
  - Undo/Redo, New project, and Export.
- **Export**
  - A dialog lets you choose 30 or 60 fps and shows a progress bar with Cancel.
  - The result downloads as an H.264 `.mp4`, exactly the canvas size.
- **Autosave**: the project is saved in browser storage (`motion-poc:project`) automatically.
- **Keyboard shortcuts**: Space plays or pauses. Delete/Backspace removes the selected item. ⌘D duplicates. ⌘Z undoes and ⇧⌘Z redoes. Esc deselects.

## 4. How to run it

```bash
npm install
npm run dev        # editor at http://localhost:5173
npm test           # unit tests
npm run build      # type-check + production build
npm run test:e2e   # exports a sample project in headless Chrome and checks the file with ffprobe
```

- Export needs a browser that can encode H.264 with WebCodecs: Chrome, Edge or Safari.
- The E2E check also needs Google Chrome and ffmpeg/ffprobe installed.
- The `localhost` link works only on the machine running `npm run dev`. Nothing is deployed yet.

## 5. How it works

### Architecture

```
            ┌──────────────── one shared drawing pipeline ────────────────┐
 Project ──►│ resolveItem(item, t) ──► describeItem(item, resolved) ──►    │
 (store)    │  how it looks at t        Konva node descriptions (pure)     │
            └───────────────┬──────────────────────────────┬──────────────┘
                            ▼                              ▼
                 Editor canvas (react-konva)     Exporter (Konva, off-screen)
                 interactive, scaled to fit      frame by frame at t = i / fps
                                                           ▼
                                           Mediabunny + WebCodecs → H.264 MP4
```

Both the editor and the exporter draw from the same two pure functions. That is why the preview
and the exported video match.

### Tech stack

React 19, TypeScript 7, Vite 8, Konva 10 + react-konva, Zustand 5 + zundo (undo/redo),
lucide-static, @fontsource/inter, Mediabunny (MP4), Vitest 5, Playwright (E2E with installed Chrome).

### Folder structure

```
src/
  model/      types, defaults, item creation, text box sizing
  engine/     easing + resolveItem (animation at time t)
  render/     describeItem (shared drawing description), fonts
  store/      Zustand store, undo/redo gestures, localStorage persistence
  icons/      Lucide data, SVG → image rasterising and cache
  canvas/     editor stage, transform math, transformer bound-box check
  panels/     library, icon picker, properties, top bar, form fields
  timeline/   timeline UI, time formatting, pointer tracking
  export/     frame schedule, off-screen scene drawing, MP4 encoder, export dialog
  app/        layout, playback loop, keyboard shortcuts
  ui/         small shared UI pieces
e2e/export.e2e.mjs   end-to-end export check
docs/superpowers/    design spec and implementation plan
```

About 3,300 lines of source, including tests.

## 6. How we built it

1. **Brainstormed** the scope and approach with you: basic shapes, canvas + browser MP4.
2. **Wrote a design spec**: `docs/superpowers/specs/2026-10-09-motion-graphic-editor-poc-design.md`.
3. **Wrote an implementation plan** of 8 tasks: `docs/superpowers/plans/2026-10-09-motion-graphic-editor-poc.md`.
4. **Built each task test-first.** For each, I wrote a failing test, made it pass, checked it in Chrome, and committed.
5. **Had an independent final review** of the whole branch.
6. **Fixed its findings test-first** and re-ran every check.

### Commit history

| Commit | Change |
|---|---|
| `f893b14` | Design spec |
| `7144df3` | Implementation plan |
| `a1a2b0c` | Project scaffold + item model |
| `a24e1b2` | Easing + animation engine |
| `a1e2ac2` | Editor store, undo gestures, autosave |
| `ea7485c` | Lucide icons + shared scene description |
| `87c5758` | App shell + interactive canvas |
| `0816a8a` | Shape/icon library, properties panel, top bar |
| `6004088` | Timeline: scrubbing, bar drag/resize, playback |
| `ab4dd8e` | MP4 export + end-to-end check |
| `47e1f13` | Fixes from the final review |

## 7. Verification

- **Unit tests:** 115 passing across 12 files. They cover the animation engine, easing, store and undo, persistence, icons, drawing descriptions, transform math, number input parsing, the timeline helpers and the export frame schedule.
- **Type-check and build:** both clean.
- **End-to-end export** (headless Chrome at 2× screen scale):
  - The MP4 is H.264, **1080×1920, 30 fps, 90 frames, 3.000 s**.
  - The exported frame at 2.5 s matches the editor screenshot.
  - A strip of frames shows slide, typewriter, pop, draw and fade all encoded correctly.
- **Manual browser checks:**
  - Adding items by click and by drag-and-drop; icon search.
  - Selecting, dragging, resizing and rotating; undo.
  - Editing properties, including the text pill and the size presets.
  - Timeline bar move and resize, each as a single undo step; scrubbing; playback.

## 8. Final review: issues found and fixed

| Severity | Problem | Fix |
|---|---|---|
| Critical | Lines and arrows could not be rotated or resized with the canvas handles on laptop screens: their box was under 8 screen pixels tall and Konva rejected every change. | Only boxes that *shrink* below 8 px are refused now. Verified: an arrow rotates to 98° and widens from 320 to 526. |
| Important | A malformed or old saved project (for example, text without `pill`) gave a blank page on every reload. | Saved projects are now validated deeply and fall back to a fresh project. |
| Important | An item added at the end of the timeline (for example, right after playback stops) was invisible. | The playhead now moves to where the new item is fully visible. |
| Important | A color-picker drag or typing created one undo step per keystroke or input event and could wipe the 100-step history. | Edits made while a field has focus become one undo step, and these edit groups can nest. |

## 9. Decisions made during the build

- **New items start 0.5 s before the playhead.** Otherwise a new item sits at the first frame of its fade-in and is invisible. At the very start or end of the timeline, the playhead moves to where the item is fully visible instead.
- **The properties panel shows tips when nothing is selected.** Project settings live in the top bar.
- **Clicking an empty spot in a timeline row moves the playhead.** Clicking the row's name selects the item.
- **Housekeeping:** the work is on the branch `feat/motion-poc`. `.vitest` is git-ignored because a local hook writes test reports there. There's an empty inline favicon so the browser logs no 404.

## 10. Known limitations (deferred)

- Grabbing a resize or rotate handle during playback doesn't pause playback.
- A timeline drag can stay "open" if its bar is deleted mid-drag. Undo then stops recording until the page reloads.
- Typewriter text that is centered and spans several lines jumps when typing finishes.
- Keyboard shortcuts still work behind the Export dialog.
- Autosave waits 300 ms, so closing the tab right after an edit can lose that edit.
- Only the Latin character set of Inter is preloaded; other scripts may use a fallback font.
- Exporting a very large canvas on a HiDPI screen uses a lot of memory.
- The "unsupported browser" message also appears when the encoder rejects a resolution.
- Changing an icon doesn't rename the item in the timeline.
- Loaded projects aren't re-checked against the canvas size and length limits.
- The E2E check extracts a frame but doesn't automatically check the icon and text pixels.
- There's no in-app "reset project" button for unexpected crashes.
- The "Semibold" label is cut off in the weight dropdown.
- The JavaScript bundle is about 960 kB (260 kB gzipped), mostly icon data.

## 11. Out of scope for the POC

Accounts and backend, sharing, multiple scenes, templates and pre-built tech blocks,
grouping, multi-select, snapping/guides, keyframes beyond in/out, mobile layout. (Saving and loading
scenes as YAML/JSON files was added later with scene code, see §14; audio was added later too, see §24.)

## 12. Possible next steps toward the full platform

These are suggestions only; none have been agreed.

- **Scenes:** build a video from several scenes, like the frames in the reference image.
- **Reusable building blocks:** saved groups or templates, such as a table card or code block made from shapes.
- **Editing:** multi-select, grouping, alignment and snapping guides.
- **Audio:** AI voice, audio ducking controls and more built-in music (voiceover, music and effects exist now; see §24).
- **Saving and sharing:** accounts and cloud storage (files can already be saved and opened as scene code).
- **Import from Mermaid:** paste a Mermaid flowchart, lay it out automatically, then animate it (researched in §14).
- **Animation:** more types (scale/rotate keyframes, motion along a path, number count-up).

## 13. Status

All work is merged into `main` and pushed to GitHub (https://github.com/gulshanAI/flowreel), in this order:
- the POC, scene code (§14), smart arrows (§15), flowing arrows and meters (§16) and loops (§17);
- the name, repo and deployment (§18);
- the AI skill and drawer (§19);
- background patterns (§20);
- the complete icon list (§21);
- phones and tablets (§22);
- sound, on the branch `feat/sound` (§24): not merged into `main` yet.

Each push to `main` is tested and deployed to the test stage by GitHub Actions.

## 14. Scene code (added 2026-10-10)

### What it is

Every scene is also editable **scene code**: YAML, with JSON accepted too. A technical person or any
AI can write it, and the canvas follows. Canvas edits flow back into the code. The idea is the same
as Mermaid's "diagram as text", with our icons, free positions and timeline animations added.

```yaml
# How an index speeds up a lookup
canvas: { size: 9:16, length: 8 }
items:
  - id: title
    text: Without an index…
    at: [540, 360]            # centre point
    in: slideUp
  - id: scan
    text: full table scan
    pill: true
    below: title              # placed relative to another item
    after: title              # starts once the title has appeared
    in: typewriter 0.6s
  - id: users
    box: users
    at: [320, 960]
  - id: db
    icon: database
    rightOf: users
    gap: 220
  - arrow: users -> db        # stays connected when either box moves
    in: draw 0.6s
```

### Research and decisions

- Mermaid describes structure only. Its layout engine places the boxes, and it has no timeline
  (only a looping edge animation). It can't describe free positions or timed animations, so we
  chose **our own format** (approach A). A Mermaid import can be added later; Excalidraw shows how,
  by rendering with Mermaid and reading the positions back.
- Canvas → code **patches only the changed values**: comments and order are kept. A helper like
  `below:` becomes a fixed `at:` once its item is moved.
- Arrows written `a -> b` are **connected**: they redraw edge to edge, straight or `route: elbow`,
  whenever either item moves.

### What was built

- **Code tab** (Properties | Code) with a CodeMirror editor:
  - live apply 0.4 s after typing stops;
  - problems with line numbers and "did you mean" hints, while the canvas keeps the last valid version;
  - Copy, Copy as JSON, Download `.scene.yaml`, Open file, and an **AI guide** button.
- **Connected arrows and lines.** The Properties panel has a Connect section (From, To, Route,
  Disconnect). Deleting a box removes the arrows attached to it.
- **Readable ids** (`box1`, `text2`, `database1`). Old saves are converted automatically.
- **Undo/redo and autosave** cover both the canvas and the exact code text.
- **For AI and tools:**
  - `docs/scene-format.md`: the format reference and the AI writing rules;
  - `public/scene.schema.json`: a JSON Schema, which also gives VS Code validation;
  - `skills/motion-scene/SKILL.md`: a ready-to-install Claude skill, regenerated with `npm run sync:skill`;
  - `examples/*.scene.yaml`.

### Verification

- **Unit tests:** 246 passing across 24 files.
- **End to end:** an automated run in Chrome checks three things:
  - pasting the example builds 5 timeline rows;
  - dragging a box updates the code and keeps its comment;
  - a typo shows the "did you mean" hint, and export gives a valid 8 s, 240-frame MP4.
- **Independent review:** 4 important issues found and fixed, each with a test.
  - Clearing a text field, or scaling text very large, wiped comments.
  - YAML anchors made edits fail.
  - JSON input collapsed onto one line after a canvas edit.
  - Unquoted ": " in text gave a cryptic error.
  - Also fixed: code pasted together with its Markdown ```` ``` ```` fence is now accepted.

### Known limitations (deferred)

- Comments next to a helper key are dropped when that helper is converted to a fixed value.
- Inside the code editor, Cmd+Z can also undo a change that came from the canvas.
- Some error messages could be friendlier: an id starting with a digit, `fontWeight: "600"` written
  as a string, and `delay: 0.3s` with a unit.
- An invisible connector (its two items overlap) can still be clicked near the canvas corner.
- Disconnecting an elbow arrow makes a diagonal line.
- An item can't be placed next to a free line.
- The JSON Schema is a bit looser than the editor's own checks.
- There's no notice when a canvas edit replaces invalid code (undo restores it).
- The app's download size grew to about 560 kB compressed; the Code tab could be loaded on demand.

## 15. Smart arrows (added 2026-10-10)

### What it is

Connecting items now works like Eraser:
- hover a shape and four dots appear just outside its sides;
- drag from a dot onto another shape and the arrow attaches;
- move either shape and the arrow re-routes, live, while you drag.

Arrows are rounded elbows by default and steer around other shapes. A curve or a straight line can be
chosen per arrow.

### Decisions made together

- **Connecting:** hover dots, plus draggable arrow ends (attach, re-attach, detach).
- **Look:** a rounded elbow by default.
- **Extras:** all four are in:
  - labels on arrows;
  - dashed lines and arrowheads (end, start, both or none);
  - routing around other shapes;
  - dropping on empty canvas creates a connected box.

### What was built

- **One link model.** Every line and arrow has `link: { from, to, route, dash, heads }`. Each end is
  either an item (optionally pinned to a side) or a free point. Old saves are converted when they
  load.
- **Routing engine** (`src/render/routing.ts`, pure and cached):
  - picks facing sides automatically;
  - elbow routes try an obvious Z or L first, then an A* search around obstacles, then round the
    corners;
  - close items get short stubs and narrow lanes, so arrows never loop or cut through a neighbour.
- **Canvas:**
  - hover dots and a live dashed preview that highlights the target (a side snaps when the pointer is
    near its dot);
  - drop on empty canvas to create a connected copy of the source, kept clear of it;
  - a selected arrow shows end handles you can drag;
  - double-click an arrow to label it;
  - Esc cancels;
  - every gesture is one undo step.
- **Properties panel:** From and To (item or free point, plus a side), Route, Line (solid or dashed),
  Heads, and Label with its size.
- **Scene code:**
  ```yaml
  - arrow: users -> db               # sides picked automatically
  - arrow: users.right -> db.left    # pinned sides
  - arrow: users -> [600, 900]       # one free end
  - arrow: api.right -> cache.bottom
    route: curve                     # elbow (default) | curve | straight
    dash: true
    heads: both                      # end (default) | start | both | none
    label: lookup
  ```
  The guide, JSON Schema, Claude skill and examples are updated. The new examples are
  `examples/request-flow.scene.yaml` and `examples/https.scene.yaml`.

### Verification

- **Unit tests:** 290 passing across 27 files.
- **End to end:** an automated run in Chrome checks the arrow gestures:
  - connect from a dot, including the dot of a box that is selected;
  - drop to create a box;
  - double-click to add a label;
  - re-attach an end;
  - an end dropped on its own start item is refused;
  - the arrow follows a box while it is being dragged;
  - a valid 6 s MP4 exports.

  The export and scene-code E2E runs still pass.
- **Independent review:** found 1 critical and 5 important issues. All are fixed, each with a test
  that failed first.
  - Arrows between items at the default 24 px gap drew loops.
  - An arrow cut straight through a box sitting close between its ends.
  - Dragging from a dot on a selected box resized the box.
  - A connect drag released on or near its source made a junk box.
  - While a box was being dragged, its arrow and dots stayed behind.
  - An unquoted `[x, y] -> id` gave a cryptic message.
  - An end dropped on its own start item became a stray point.

### Known limitations (deferred)

- A tiny wobble while dragging an arrow end can pin a side.
- Duplicating an arrow places the copy exactly on top of the original.
- The routing search slows down with very many shapes (over 100). Normal scenes take about 1 ms.
- A comment on a `route`, `dash` or `heads` line is dropped when the canvas sets it back to its
  default.

## 16. Flowing arrows and meters (added 2026-10-10)

### What it is

To show traffic, such as many users sending requests to a server while its memory fills up:

- **Flowing arrows.** Give an arrow `flow: 8` and dots travel along it from start to end, about 8 at
  a time. Their spacing is uneven, in clusters and gaps like real requests, but repeatable, so the
  editor and the MP4 always match.
- **Meter.** A new item with a label, a live percentage, and a capsule bar that fills over time. It
  can be smooth (`0% -> 90%`, or `0% -> 90% 4s`) or in steps (`[1s 20%, 3s 55%, 5s 95%]`). With
  `warn: true` it turns green → amber (70%) → red (90%). A meter taller than it is wide fills from
  the bottom, like a RAM stick.

### Decisions made together

- Dots: **bursty traffic** only (no evenly spaced option).
- Filler: a separate **meter item** (boxes don't fill up).
- Fill timing: **smooth, with optional steps**.
- Colours: **optional warning colours** (one bar colour by default).

### What was built

- **Engines:**
  - `src/render/flow.ts`: dot positions at a given time. A seeded random generator gives
    exponential gaps, clamped so dots never overlap, and dots fade in and out at the ends.
  - `src/model/meter.ts`: the level over time, warning colours, and reading and writing levels.
  - Both run on a **settled clock**: time since the item finished appearing.
- **Drawing:** shared by the editor and the exporter.
  - Glowing dots are drawn between the line and its label.
  - Meter layout: the header shrinks or hides on short meters, and the bar never spills out.
- **Editor:**
  - a **Meter** button in Shapes;
  - meter Properties: Track, Border, Bar colour, Label and Size, Level (Smooth: From/To/Over, or
    Steps: free text), Warning colours, Show %;
  - arrow Properties: **Flow** (dots, 0 = off), Speed, and Dot colour.
- **Scene code:**
  ```yaml
  - arrow: u2 -> server
    flow: 8              # dots on the arrow at once (1–50)
    flowSpeed: 300       # px/s, default 360
  - id: ram
    meter: RAM
    below: server
    level: [1s 25%, 3s 55%, 5s 80%, 6.5s 98%]
    warn: true
  ```
- **Docs and AI support:** the guide, JSON Schema and Claude skill are updated, and there's a new
  `examples/traffic.scene.yaml`.

### Verification

- **Unit tests:** 355 passing across 30 files.
- **End to end:** 4 automated runs in Chrome. The new flow run checks:
  - amber dots along the arrow;
  - the meter green early and red late;
  - Flow and Steps set from Properties write the code;
  - a bad step list shows a message and keeps the old level;
  - the exported MP4's frames contain the dots.
- **Independent review:** found 2 important issues, and I raised a third to important. All are
  fixed, each with a test that failed first.
  - Some panel actions wrote meter levels that scene code rejects, which wiped comments (Steps →
    Smooth, a tiny "Over" value, step times too close together or negative).
  - Short meters showed no bar.
  - Switching Smooth → Steps → Smooth changed the fill time.

### Known limitations (deferred)

- On meters narrower than about 180 px, the label and percentage overlap.
- Setting Flow to 0 and back forgets a custom dot speed and colour.
- The JSON Schema and the editor disagree in a few edge cases.
- Hand-edited saves are checked less strictly than scene code.
- Very dense flows (hundreds of glowing dots) slow down playback in the editor. Export is
  unaffected.
- Clearing a meter label and retyping it resets its size.

## 17. Loop animations (added 2026-10-10)

### What it is

Any box, circle, text, icon or meter can repeat a **continuous animation** while it's on screen,
with every part of it adjustable. The idea came from "the server pops each time a request reaches
it".

| Loop | One cycle |
|---|---|
| `pulse` | swells about 10% and settles |
| `ping` | a ring grows out of the outline and fades |
| `shake` | a quick side-to-side jitter |
| `blink` | dims almost out and back |
| `bounce` | hops up and lands |
| `float` | drifts up and down, seamlessly |
| `spin` | one full turn, seamlessly |

### Decisions made together

- **Trigger:** its own rhythm (`every`), **or** `on: arrivals`, which starts one cycle per flow dot
  reaching the item.
- **Types:** all seven.
- **Start:** after it appears plus a delay, **or** when another item appears (`start: overloaded`).

### What was built

- **Engine:** `src/engine/loop.ts` (pure). It works out which cycles are running at any moment and
  folds their effect into the same "how the item looks now" result as the in/out animations: scale,
  offset, opacity, rotation and ping rings.
- **Arrivals:** worked out from the same repeatable dot pattern as the drawing, so a pulse lands
  exactly when a dot reaches the item, in the editor and in the MP4.
- **Drawing:** the editor and the exporter share one path (`frameAt`). Ping rings are drawn just
  behind the item, outside its selection box.
- **Editing mid-loop:** moving or resizing never saves a loop's movement as part of the item.
  Resizing pauses playback, and a drag keeps its timing still.
- **Properties:** a Loop section with Type, Length, Every, Repeat (0 = forever), Trigger (Rhythm or
  Arriving dots), Start, Delay, Strength and Ring colour.
- **Scene code:**
  ```yaml
  - id: server
    box: Server
    loop: pulse 0.35s    # type and optional cycle length
    on: arrivals         # one pop per request that reaches it
  - id: ram
    meter: RAM
    loop: shake
    every: 0.7s
    start: overloaded    # when that item appears
    repeat: 3            # or forever (the default)
  ```
- **Docs and AI support:** the guide (a Loops section and rule 11), JSON Schema and Claude skill
  are updated. The traffic example now pops the server on every request and shakes RAM when
  overloaded.

### Verification

- **Unit tests:** 391 passing.
- **End to end:** 5 automated runs in Chrome. The new loops run checks:
  - a pulse peaks and settles;
  - a server reacts to arriving dots;
  - the Loop section writes the code;
  - a drag in the middle of a bounce keeps both axes;
  - a resize during playback widens the box;
  - the MP4 exports.
- **Independent review:** found 4 important issues, and I raised a fifth to important. All are
  fixed, each with a test that failed first.
  - Resizing during playback didn't take.
  - Dragging an item mid-loop on arrivals lost one axis.
  - Two edits wiped scene-code comments: switching to "Arriving dots", and values like 0.125.
  - Deleting an item left a loop waiting for an arrow deleted with it.
  - The traffic example didn't show distinct pops.

### Known limitations (deferred)

- The JSON Schema accepts `"pulse 0s"` and `every` together with `on: arrivals`.
- Under very heavy traffic, ping rings disappear before they finish fading.
- The Start menu lists items by name, while the code uses ids.
- Export recomputes dot arrival times every frame (fine at normal densities).
- Extreme settings, around 120k simultaneous cycles, would overflow a calculation.

## 18. Name, repository and deployment (added 2026-10-11)

- **Name:** the product is called **Flowreel** everywhere: the browser tab, the top-bar wordmark, the package and the AI skill.
- **Repository:** https://github.com/gulshanAI/flowreel. All feature branches were merged into `main`.
- **Test stage:**
  - an S3 static website bucket `flowreel.ahabyte.com` (region `ap-south-1`, no CloudFront);
  - served at http://flowreel.ahabyte.com through a DNS CNAME to `flowreel.ahabyte.com.s3-website.ap-south-1.amazonaws.com`.
- **CI/CD:** `.github/workflows/deploy.yml` runs on every push to `main`:
  1. `npm ci`;
  2. unit tests;
  3. type check and build;
  4. `scripts/deploy.sh`, which uploads hashed assets with a one-year cache and `index.html` with `no-cache`.
- **AWS access:** the keys belong to the IAM user `s3_upload_host` (`AmazonS3FullAccess`) and are stored as secrets in the GitHub `test` environment.
- **Known limit:** S3 websites are HTTP only, and browsers allow video encoding only on HTTPS pages, so MP4 export needs HTTPS in front of the bucket (for example a proxied Cloudflare record). The Export dialog explains this when it happens.

## 19. Make animations with any AI (added 2026-10-11)

- **Download skill** (top bar) saves `SKILL.md`, a single file any AI can read. It's generated from `docs/scene-format.md` by `npm run sync:skill`.
- **The AI button** (top bar), or **Use with AI** in the Code tab, opens a drawer on the right with six steps:
  1. download the skill;
  2. add it to Claude, ChatGPT, Gemini or any other AI;
  3. copy the system prompt;
  4. fill in a description template;
  5. try a worked example (the load-balancing scene);
  6. paste the AI's answer.
- **The paste box** strips a Markdown code fence, applies valid code to the canvas, and lists problems with line numbers otherwise.
- **Prompts** live in `src/ai/prompts.ts`.

## 20. Background patterns (added 2026-10-11)

### What it is

A faint pattern behind every item, as in many tech reels, with its own optional animation.

| Pattern | Look |
|---|---|
| `grid` | graph paper, optionally with a brighter `major` line every N cells |
| `dots` | a dot matrix |
| `lines` | stripes at any `angle` (diagonal by default) |
| `plus` | small + marks, a blueprint look |
| `isometric` | a triangle grid |
| `hexagons` | a honeycomb |
| `rings` | circles spreading out from the centre |

| Motion | What it does |
|---|---|
| `drift` | scrolls seamlessly in one of 8 directions; rings spread outward |
| `breathe` | the whole pattern brightens and dims |
| `wave` | a bright ripple spreads from the centre, and dots and plus marks swell as it passes |
| `sweep` | a bright band crosses the screen, like a scanner |

Every pattern also has colour, opacity, spacing, size and an edge `fade`: keep the centre, the top or the bottom.

### Decisions made together

- **Types:** the user picked grid, dots, diagonal lines and plus marks, and asked for more. Isometric, hexagons and rings were added.
- **Motions:** all four.
- **Edge fade:** an option.

### What was built

- **Drawing:** `src/render/pattern.ts` (pure). `patternMarks()` returns line pieces, dots and arcs, each with its own brightness. `paintPattern()` draws them grouped by brightness. One Konva shape uses both in the editor and in the MP4, so they always match.
- **Editor:** when nothing is selected, Properties shows a **Background** section with live pattern tiles and every setting. The top-bar **Pattern** button jumps there.
- **Scene code:**
  ```yaml
  canvas:
    pattern: dots            # or a mapping:
  # pattern:
  #   type: grid
  #   major: 4
  #   fade: center
  #   motion: drift
  #   speed: 20
  ```
  - Settings that don't apply are refused, for example "angle only works with type: lines".
  - Editing in the editor changes only the keys you touched and keeps comments.
- **Docs and AI support:** the guide (a Background patterns section and rule 12), the JSON Schema and SKILL.md are updated. The load-balancing example sits on a faint drifting grid.

### Verification

- **Unit tests:** 456 passing, covering geometry, drift continuity, fades, motions, painting, scene round trips, patching and the schema.
- **End to end:** 7 automated runs in Chrome. The new pattern run checks:
  - dots on their lattice;
  - drift movement;
  - the tiles and fields writing code;
  - the top-bar button;
  - pattern pixels in an exported MP4.
- **Independent review:** found 3 important issues, all fixed with tests that failed first.
  - Wave and sweep jumped in brightness at each cycle. They now start and end off screen.
  - Bright beads appeared where line pieces meet. Pieces now meet with flat ends.
  - Clicking the selected tile reset its settings.

### Known limitations (deferred)

- The Direction field shows for drifting rings, which ignore it.
- Opacity can be 0, and `color: none` is accepted; both give an invisible pattern.
- Pattern pieces are recomputed on every redraw, even when the pattern doesn't move. This is noticeable only on 4K canvases with very tight spacing.

## 21. Icons an AI can trust (added 2026-10-11)

- **Problem:** AI-written scenes sometimes failed with "unknown icon".
  - The guide pointed at lucide.dev, which has icons this version of Lucide doesn't.
  - AIs also use Lucide's older names, such as `alert-triangle` and `home`.
- **Fixes:**
  - **The full list:** SKILL.md now ends with **Icon names**, exactly the 1,870 icons Flowreel has (Lucide 1.54.0), nothing extra. `npm run sync:skill` regenerates it, and a test fails if the list and the installed icons ever differ.
  - **Choosing icons:** a guide section with good picks per topic, plus what to use for ideas with no icon of their own (a load balancer, queue, cache, API or a product name). Every name in it is checked to exist.
  - **Older names:** the 264 older Lucide names the package ships are accepted and become their current names (`alert-triangle` → `triangle-alert`, `home` → `house`). The table (`src/icons/aliases.json`) is generated from the installed package, and a test keeps it exact.
  - **Errors:** an unknown icon now suggests real icons by spelling and by meaning, for example `redis-cache` → `database-zap`, and points to the Icon names list instead of lucide.dev.
  - **Prompt:** the system prompt tells the AI to use only names from the Icon names list.


## 22. Phones and tablets (added 2026-10-11)

- **Problem:** the fixed `248px | canvas | 288px` grid gave the canvas zero width on phones, and the top bar ran off screen
  below ~1210 px. Touch also didn't work: selection listened for mouse events only, connect dots needed hover, and labels
  needed a double-click.
- **Decisions with the user:**
  - full editing on phones;
  - a canvas + bottom-sheet layout, like CapCut or Canva mobile;
  - pinch-zoom on touch screens only.
- **Layouts** (`useLayout()` in `src/ui/useMediaQuery.ts`):
  - **Desktop** (≥ 1280 px): unchanged.
  - **Compact** (900–1279 px): slimmer columns. The top bar drops the wordmark and background colour, and moves Download skill
    and New into a `⋯` menu (`MoreMenu`).
  - **Phone** (< 900 px), in `PhoneShell`:
    - the top bar (project, undo/redo, `⋯`, Export);
    - the canvas;
    - a time strip (`TimeStrip`);
    - a bottom sheet (`BottomSheet`, rules in `src/app/sheet.ts`): Add, Edit (with a Canvas section when nothing is selected),
      Timeline or Code;
    - a tab bar with AI.
- **Touch** (`pointer: coarse`):
  - the canvas uses pointer events;
  - handles, dots and snap distances are bigger;
  - the selected item shows its connect dots;
  - double-tap labels an arrow;
  - controls are 40 px tall;
  - timeline rows are taller, with 16 px trim edges.
- **Zoom** (`src/canvas/viewMath.ts`):
  - two fingers zoom (1–8×) and pan around the canvas point under them;
  - a second finger landing mid-drag or mid-resize puts the item back;
  - **Fit** resets the view, which is never saved.
- **Fixed along the way:**
  - Pressing an arrow's end handle could also drag the item under it, because the handle disappeared before the browser's
    follow-up mousedown arrived. Items now can't be dragged while a connect or end gesture runs.
  - The timeline could be swiped sideways, because the last tick's label hung past it. It's now clipped.

### Verification

- **Unit tests:** 479 passing (17 new), including view maths and sheet rules.
- **End to end:** 8 runs in Chrome. The new `e2e/mobile.e2e.mjs` emulates an iPhone 13 with real touch events and checks:
  - the layout fits;
  - add, then tap to select, drag, connect from a dot, pinch, and Fit;
  - trimming a timeline bar;
  - the Code sheet and the Export dialog;
  - the 1024 px compact layout.

## 24. Sound (added 2026-10-12)

The full guide, kept up to date with the code, is [`docs/sound.md`](docs/sound.md).

- **What it is:** voiceover, music and sound effects. You hear them while you preview, and the exported MP4 carries them as an
  AAC track. Everything stays in the browser.
- **Decisions with the user:**
  - record or upload a voice now; AI voice shows as "coming soon";
  - effects can be free on the timeline or attached to an item's moments (appears, leaves, each loop);
  - sound files live on the device (My sounds); a `.flowreel` file carries the scene with its sound files;
  - built-in sounds are only CC0 or made by Flowreel in code.
- **What was built:**
  - **Model** (`src/model`): sound clips (voice, music, effect) with start, trim, volume, fades and loop, plus sounds on
    an item's moments. Clip ids share the item id space.
  - **Plan** (`src/audio`): turns a project into sound events. Music loops and lowers under a voice; effects on loops, typing and
    items are thinned so they never turn to noise (at most 24 item sounds at once).
  - **Preview:** Web Audio scheduling. The audio clock carries the playhead, and a stalled clock re-anchors the sound once
    without freezing the picture.
  - **Export:** the same plan is mixed offline into AAC (48 kHz, stereo, 128 kbps) and added to the MP4. The export dialog
    shows a Sound line and AAC in Format, and lists files that were left out.
  - **Library:** a Shapes | Sounds switch. The Sounds panel has Record voice, noise reduction, My sounds (upload, listen, add at the
    playhead), and built-in categories: generated whoosh, swoosh, riser, ding and chime, Kenney effects and CC0 music loops
    (`public/sounds/LICENSES.md` has every source).
  - **Timeline:** Voice, Music and Effects rows with waveforms, drag to move, edge handles to trim, and marks for item sounds.
    Clips whose file isn't on this device show as missing.
  - **Properties:** a Sound section on items, and clip Properties (row, source, start, trim, length, volume, fades, loop, duck).
  - **Recording:** a 3-2-1 countdown, then Recording with Stop (Space or Esc). It records over the playing video and lands on
    the Voice row at the start time as `voice-N.webm`.
  - **Project files:** `.flowreel` (zip) holds the scene and its sound files. Save and Open are in the `⋯` menu on desktop. Files
    that weren't on this device, or can't be read, are reported.
  - **Scene code:** `sounds:` clips and item `sound` / `soundOut` / `loopSound` keys, with the usual patching that keeps
    comments. The Code tab warns about files not on this device. The guide, schema, AI skill, prompt and examples cover sound.
- **Fixed along the way:** the playhead could freeze or step back when the audio clock stalled (four rounds); My sounds adds one
  file at a time and waits for IndexedDB commits; the export dialog labels follow the real stage; recording keeps playback muted and
  aligned during the countdown; code warnings refresh when My sounds changes.

### Verification

- **Unit tests:** 729 passing.
- **End to end:** 10 runs in Chrome. The new `e2e/sound.e2e.mjs` uses Chrome's fake microphone and checks:
  - attaching a whoosh from Properties writes the code;
  - a recorded voiceover lands on the Voice row at the playhead and survives a reload;
  - a `.flowreel` file opens in a fresh browser with the recording;
  - the exported MP4 has an AAC track (48 kHz, stereo, about 6 s) with the whoosh at 0 s, the ding at 1 s, silence between, and the voice from 3.5 s;
  - on a 390 px touch phone, tapping a sound clip on the timeline shows its Properties in Edit.
- The pattern end-to-end check sometimes fails on a first sample of the canvas; run again. It predates the sound work: it fails on `main` (ca308b0) too, because the test samples pixels before the dots render.

- **Licence outcome (spec §12):** the lazily loaded `@mediabunny/aac-encoder` is FFmpeg's libavcodec AAC encoder compiled to WASM (LGPL-2.1-or-later) inside an MPL-2.0 package; accepted as a separate, replaceable, on-demand chunk, with `THIRD_PARTY_NOTICES.md` (repo root, and a copy in `public/`) and a README Credits link.

### Known limitations

- AI voice is not built.
- On Bluetooth headphones the preview's picture runs ahead of the sound by the headphones' delay (about 0.1–0.25 s); the exported MP4 is unaffected.
- The MP4's AAC track runs about 75 ms longer than the video (encoder frame padding).
- A sound added while the video is playing starts on the next Play.
- A sound added with the playhead too near the end moves earlier to fit (or to 0 when its length is unknown).
- Overlapping clips on one row hide each other; there's no stacking.
- Typing sounds tick on fewer letters than very fast typewriter text types.
- Uploads over 50 MB or 10 minutes are refused; the length is read from the file's headers first, and a file whose headers can't be read is decoded before the length is checked.
- Decoded sounds of removed files stay in memory until the page reloads; saving and opening copy files in memory.
- The schema doesn't check sound names or cap volume, fade and length, though the editor does.
- Some built-in sound descriptions are generic, and loops were not auditioned for seamless joins.
- Opening a project file asks first, and tells you when its scene code has problems (the project then isn't replaced).

## 25. Moves (added 2026-10-13)

Items that move over time. Design: `docs/superpowers/specs/2026-10-13-moves-design.md`; plan: `docs/superpowers/plans/`.

### Decisions

- **Uses:** a packet travelling along arrows hop by hop; rearranging a diagram (a box slides aside, its arrows follow); emphasis (grow, turn, fade, change colour); flying in from or out to far away.
- **Making moves:** drag an item at the playhead on the canvas, then fine-tune in Properties → Moves. Scene code can write them too.
- **What a move changes:** position, size (scale), rotation, opacity and colour.
- **Arriving at the end of an arrow:** the item stays there until its next move or until it leaves with its normal out animation.
- **Turning:** a travelling item stays upright by default; `turn: true` makes it face its direction.
- **Model:** a list of moves per item (not per-property keyframes, not project-wide steps). Steps / Magic Move come later and will generate moves.
- Moves are for boxes, circles, text, icons and meters, never lines and arrows.

### What was built

- Model and engine: move types and defaults, a spring easing, colour blending, and `src/engine/move.ts` (an item's pose at any time, riding lines, the playhead rule).
- Drawing: arrows follow moving items and re-route frame by frame; flow dots keep time on a stretching arrow; moves fade and recolour as they draw; export preloads each icon colour and uses the same drawing.
- Scene code: `moves:` (`to`, `along`, `back`, `turn`, `scale`, `rotate`, `opacity`, `fill`, `border`, `color`, `ease`) reads with errors at the value, and writes back changing only the moves that changed, keeping comments. The guide, JSON schema, skill and AI prompt describe them.
- Editing: dragging, resizing or rotating at the playhead creates or edits a move, with the route shown (`src/canvas/moveEdit.ts`); moves show as draggable, stretchable blocks on the timeline; Properties → Moves (`src/panels/MovesSection.tsx`). The store keeps moves tidy, turns rides on removed arrows into moves, and saves them.

### Files

`src/engine/move.ts`, `src/engine/easing.ts`, `src/model/{types,defaults,color}.ts`, `src/render/{describe,flow,paths}.ts`, `src/scene/{read,serialize,patch,resolve,format,compare}.ts`, `src/store/{editorStore,persistence}.ts`, `src/canvas/moveEdit.ts`, `src/timeline/{Timeline.tsx,moveBlocks.ts}`, `src/panels/MovesSection.tsx`, `src/export/exportMp4.ts`, `e2e/moves.e2e.mjs`.

### Verification

- **Unit tests:** 817 passing (59 files).
- **End to end:** 11 runs in Chrome. The new `e2e/moves.e2e.mjs` checks: a packet is on the arrow mid-move and rests at its end; a box slides away, turns blue, and its arrow follows with nothing left at the old place; dragging at the playhead writes `- time: 4.9 - 5.5` with `to:` and undo removes it; the exported MP4 (h264, 180 frames) shows the packet on the arrow at 1.5 s.

## 26. Steps (added 2026-10-13)

A story told as steps (Magic Move): each step adds, removes and moves items, with a caption. Design: `docs/superpowers/specs/2026-10-13-steps-design.md`.

### Decisions

- A scene has a `steps:` list; each step has `say` (caption), `add`, `remove`, `move` (item to new position) and a hold.
- Steps play in the editor and in the MP4 export; moved items glide to their new places.
- Captions are drawn near the bottom of the canvas (540, 1720 in 9:16) by default.
- Arrows not mentioned in a step join their step-controlled ends, so they appear, follow and leave with their items.
- Editing: the timeline has a Steps lane (click jumps to the step's settled time, drag the edge to change the hold, add a step); dragging an item at a later step records `to` in that step's `move:`; Properties covers steps, items in steps and the caption style.

### Files

`e2e/steps.e2e.mjs` plus the step engine, scene read/serialize, canvas drawing, timeline Steps lane and Properties panels from the earlier tasks of this feature.

### Verification

- **Unit tests:** 899 passing (63 files).
- **End to end:** 12 runs in Chrome. The new `e2e/steps.e2e.mjs` checks: caption, appearing, leaving and a joined arrow per step; captions differ between steps; dragging in step 3 writes `move:` with `a: [500, ...]` and undo removes it; the Steps lane jumps to `00:06.80`; the exported MP4 (h264, 270 frames) shows `b` at 4.5 s.

## 27. Images (added 2026-10-14)

Your own pictures as items: logos, screenshots, avatars, GIFs. Design: `docs/superpowers/specs/2026-10-14-images-design.md`.

### Decisions

- **Model:** an item with `Item.image` (the picture's file name, with fit, shape, radius, fill, border, zoom and pan) and a size; the default size follows the picture's own shape, longest side 600.
- **Storage:** pictures live in My images in the file library on the device and travel inside `.flowreel` project files; scene code names them by file name and warns about pictures not on this device.
- **Drawing:** an image cache decodes each picture once (bitmaps, SVGs at the size shown, GIFs frame by frame); `imageWindow` works out the part of the picture shown from fit, zoom and pan. The editor and the MP4 export draw the same way; a missing picture is a dashed placeholder in the editor and left out of the video.
- **Scene code:** `image:` with `size`, `fit`, `shape`, `radius`, `fill`, `border`, `borderWidth`, `zoom` and `pan`. Moves can change `fill` and `border`.
- **Editing:** Add → Images (upload, drop on the canvas, paste) and Properties for picture, replace, fit, shape, corners, border, fill, zoom and pan.

### Files

`examples/screenshot-tour.scene.yaml`, the Images section of `docs/scene-format.md` and the skill, plus an end-to-end test.

### Verification

- **Unit tests:** 1038 passing (72 files). Among them, the examples test checks the guide's Images section and that `screenshot-tour` passes the schema and the reader.
- **End to end:** 13 runs in Chrome. The new `e2e/images.e2e.mjs` checks: an uploaded PNG, a pasted PNG (`paste-1.png`) and a dropped SVG and GIF write their `image:` code; on the canvas the PNG's red and blue halves, the yellow SVG and the GIF's red first frame draw, and the GIF is blue at 0.3 s; a missing picture is a dashed, empty frame; the pasted picture appears only in step 2; the export dialog lists `missing.png` as left out; the exported MP4 (h264, 240 frames) shows the PNG halves, the SVG, both GIF frames and the step's picture.
