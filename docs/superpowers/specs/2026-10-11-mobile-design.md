# Mobile-friendly Editor: Design

Date: 2026-10-11
Status: Approved (conversation), ready for planning
Builds on: `2026-10-11-background-patterns-design.md`

## 1. Intent

The editor is unusable on phones. Its grid is fixed at `248px | canvas | 288px`, so on a 390 px screen the canvas column gets
zero width and disappears; the top bar runs off the right edge (Export, Undo and New are unreachable). On an iPad in portrait it
works but is squeezed, and the top bar still overflows below ~1210 px. Touch input is also broken: selecting items listens for
mouse events only, arrow-connect dots only appear on mouse hover, line labels open on double-click, and library items can only be
dragged onto the canvas with a mouse.

### Decisions made with the user

- **Scope:** full editing on phones, everything the desktop does (add, move, resize, connect, properties, timeline, code, AI,
  export).
- **Layout:** canvas + bottom sheets (like CapCut or Canva mobile), not full-screen tabs or one scrolling page.
- **Zoom:** pinch-to-zoom and two-finger pan on touch screens, with a Fit button. Desktop gets no zoom.

### Assumptions (stated to the user, not contested)

- Desktop at 1280 px and wider stays exactly as it is.
- Phones in landscape use the phone layout too; there is no separate landscape design.

### Success criteria

- At 390 × 844 (iPhone 13) nothing overflows horizontally, and the canvas is visible and fills the free space.
- On a phone, a user can add a shape, tap to select it, drag it, resize it, connect it to another item with an arrow, edit its
  properties, trim its timeline bar, edit scene code, use the AI drawer and open Export, all by touch.
- Two fingers zoom and pan the canvas; Fit resets it.
- Between 900 and 1279 px the three-column editor fits, top bar included.
- All existing desktop e2e suites stay green.

## 2. Layouts

Two independent switches:

| Switch | Query | Effect |
|---|---|---|
| Layout | width `< 900px` → `phone`; `900–1279px` → `compact`; `≥ 1280px` → `desktop` | Which shell renders |
| Touch | `(pointer: coarse)` | Bigger handles, connect dots on the selected item, pinch-zoom, bigger controls |

An iPad in landscape is `compact` + touch; an iPad in portrait is `phone` + touch; a narrow desktop window is `phone` without
touch, and still works with the mouse.

`src/ui/useMediaQuery.ts`: `useMediaQuery(query)` (matchMedia + change listener), `useLayout(): 'phone' | 'compact' | 'desktop'`
and `useTouch(): boolean`. The breakpoints live in one place, `src/ui/layout.ts`, as `PHONE_MAX = 899` and `COMPACT_MAX = 1279`.

### Desktop (≥ 1280 px)

Unchanged.

### Compact (900–1279 px)

The same grid with narrower columns: library 208 px, right panel 264 px (380 px with Code open). The top bar fits by:
- hiding the wordmark (logo icon and project name stay);
- dropping the Background colour field (it stays in Properties → Background, which the Pattern button opens);
- moving **Download skill** and **New** into a `⋯` menu.

### Phone (< 900 px)

A flex column filling `100dvh`:

```
┌──────────────────────────────┐
│ ◧ name        ↶ ↷  ⋯ [Export]│  top bar, 48 px
├──────────────────────────────┤
│            canvas            │  flex 1, refits on every size change
├──────────────────────────────┤
│ ▶ 0:02.40 ━━━━●━━━━━━━  10s  │  time strip, 44 px
├──────────────────────────────┤
│ ═══ (handle)                 │  sheet: closed, half (45dvh) or full
│ Add / Edit / Timeline / Code │
├──────────────────────────────┤
│ ＋Add ✎Edit ▤Timeline </>Code ✦AI │  tab bar, 56 px + safe-area inset
└──────────────────────────────┘
```

- **Top bar:** logo icon, project name, undo, redo, `⋯` menu (Download skill, New project), Export.
- **Canvas:** the existing `EditorStage`, which already refits through `useElementSize`. When the sheet is full the canvas row
  collapses to 0 height; the stage stays mounted (it renders nothing at scale 0), so its zoom survives.
- **Time strip** (`src/timeline/TimeStrip.tsx`): play/pause, current time / length, and a scrub track with the playhead; dragging
  anywhere on the track scrubs (pointer capture, `touch-action: none`).
- **Tab bar:** Add, Edit, Timeline, Code open the sheet on that tab; AI opens the existing AI drawer (full screen on a phone,
  since it is `min(460px, 100vw)` wide).
- **Sheet** (`src/app/BottomSheet.tsx`): a grab handle plus the active tab's panel.
  - Tapping a tab: closed → opens half on that tab; another tab → switches tab, keeps the size; the active tab → closes.
  - Dragging the handle: up by 60 px or more → full; down by 60 px or more → full goes to half, half goes to closed. Shorter drags
    snap back. A tap on the handle toggles half ↔ full.
  - The rules are a pure reducer, `sheetReducer(state, action)` in `src/app/sheet.ts`, so they are unit-tested.
- **Add tab:** the existing `LibraryPanel`. Tapping a shape or icon adds it at the canvas centre (the existing click behaviour),
  selects it, and closes the sheet so the user can drag it straight away. Library buttons are not HTML-draggable on touch screens
  (iOS would start a drag on long-press).
- **Edit tab:** the existing `PropertiesPanel`. With nothing selected it also shows a **Canvas** section (size preset, custom W/H,
  length) above Background, because the phone top bar has no room for them. The size control is extracted from `TopBar` into
  `CanvasSizeField` so both use the same code.
- **Timeline tab:** the existing `Timeline` without its own toolbar (the strip has play and time), label column 112 px.
- **Code tab:** the existing `CodePanel`.
- **Hints:** the empty-state hint that lists keyboard shortcuts becomes a touch hint on touch screens: "Tap Add to place shapes,
  text and icons. Tap an item to edit it, drag to move it, and use two fingers to zoom the canvas."

### `⋯` menu (`src/panels/MoreMenu.tsx`)

An icon button (`ellipsis`) that toggles a small popover with **Download skill** and **New project**. It closes on an item click,
an outside pointer-down, or Escape. Used by the phone and compact top bars.

## 3. Touch on the canvas (`src/canvas/EditorStage.tsx`)

### Pointer events everywhere

Konva fires `pointerdown` for mouse, pen and touch. These handlers move from mouse to pointer events, with no behaviour change on
desktop:
- stage background and canvas rectangle → deselect;
- item group → select;
- transformer → stop the event bubbling to the stage;
- connect dots and arrow-end handles → start the gesture;
- `runGesture` follows `pointermove` / `pointerup` / `pointercancel` on `window` (cancel = Esc: nothing is committed).

The stage hover (`onMouseMove`) stays mouse-only; touch has no hover. `.stage-wrap` gets `touch-action: none` so the browser
doesn't scroll or zoom the page under the canvas.

### Connect dots on touch

On touch screens the four connect dots show around the **selected** item (not a line), since there is no hover. Dragging from a
dot works as on desktop: drop on an item to connect, or on empty canvas to create a connected box.

### Touch sizes

All in screen pixels and divided by the zoom, as today:

| | Mouse | Touch |
|---|---|---|
| Connect dot radius | 6 | 10 |
| Dot offset from the side | 14 | 24 |
| Arrow-end handle radius | 7 | 12 |
| Snap distance to a side | 18 | 28 |
| Transformer anchor size | 9 | 16 |
| Rotate anchor offset | 28 | 48 |

The touch rotate anchor sits above the top dot: the dot spans 14–34 px above the top edge, and the anchor spans 40–56 px.

### Line labels

`onDblTap` opens the label editor, as `onDblClick` does.

### Pinch-zoom and pan (touch only)

- **View state:** `{ zoom, panX, panY }`, local to `EditorStage`; it is not saved and not in undo. `zoom` is relative to the fit
  scale, so `scale = fit × zoom` and `origin = centredOrigin(scale) + pan`. `zoom` is clamped to 1–8. Pan is clamped so the
  canvas centre stays inside the visible area.
- **Maths** (`src/canvas/viewMath.ts`, pure, unit-tested): `fitScale(size, project)`, `viewTransform(view, size, project)` →
  `{ scale, originX, originY }`, `pinchView(start, startMid, startDist, mid, dist, size, project)` (the canvas point under the
  starting midpoint follows the current midpoint, the zoom follows the finger distance), and `clampView`.
- **Gesture:** capture-phase pointer listeners on `.stage-wrap` track touch pointers. When a second finger lands:
  - any item drag stops and the item goes back to where it was (no commit);
  - any transform stops;
  - a connect or end gesture is cancelled;
  - then the two fingers drive `pinchView` until either lifts. Lifting a finger does not start a drag.
- **Fit button:** an icon button (`scan`) at the canvas's top-right corner, shown when `zoom ≠ 1` or the pan isn't 0; it resets
  the view. The view also resets when the project's width or height changes.
- Every screen↔canvas conversion (`toCanvas`, hit margins, label editor position) already goes through `scale` / `originX` /
  `originY`, so zoom needs no other changes there.

## 4. Touch-friendly controls

- **Timeline:**
  - rows are 40 px tall on touch screens (30 px with a mouse);
  - trim edges are 16 px wide (7 px with a mouse);
  - rows get `touch-action: pan-y`: a vertical swipe scrolls the list, a horizontal one scrubs;
  - the ruler and bars keep `touch-action: none`.
- **Bigger controls on touch screens:** `.btn`, `.field`, `.size-select`, `.search` and tab buttons are 40 px tall, and
  `.icon-button` is 40 × 40.
- **Page:**
  - viewport meta becomes `width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover`. `maximum-scale=1` stops
    iOS zooming into a focused input, which made 13 px inputs jump; the canvas has its own zoom.
  - `.app` uses `height: 100dvh` (with a `100vh` fallback);
  - the phone tab bar pads `env(safe-area-inset-bottom)`;
  - `body` gets `overscroll-behavior: none` and `-webkit-tap-highlight-color: transparent`.
- **Dialogs:** `.dialog` is `min(380px, 100vw - 32px)` wide; the AI drawer is already full width on phones.

## 5. Structure

- `App.tsx` picks the shell by `useLayout()`:
  - `DesktopShell`: today's grid, used for desktop and compact (CSS handles compact);
  - `PhoneShell`: the flex column with the sheet.
  - Both share `ExportDialog` and `AiDrawer`.
- `TopBar` takes `layout` and renders the variant for it.
- `LibraryPanel` takes `onAdded` (the phone closes the sheet) and `draggable` (false on touch).
- `PropertiesPanel` takes `showCanvas` (the phone shows the Canvas section).
- `Timeline` takes `toolbar` (false on the phone).
- No model, store, scene-code or export changes.

## 6. Testing

- **Unit (vitest):** `viewMath` (fit, transform, pinch keeps the midpoint's canvas point, clamps) and `sheetReducer` (every tap
  and drag rule).
- **E2E (`e2e/mobile.e2e.mjs`, headless Chrome, `devices['iPhone 13']`, touch via CDP `Input.dispatchTouchEvent`):**
  - no horizontal overflow, the canvas is visible, and the top bar's buttons are on screen;
  - Add → Rectangle adds an item and closes the sheet;
  - a tap selects it, so the Edit sheet shows its name;
  - a one-finger drag moves it (saved x/y change);
  - a second item, then a drag from the first item's connect dot to the second adds a connected arrow (scene code has `->`);
  - a two-finger pinch makes the canvas bigger, and Fit restores it;
  - a timeline bar's right edge trims the item's end;
  - the Export dialog fits the screen.
  - It also runs at 1024 × 768 (compact) to check that the top bar doesn't overflow.
- **Existing suites:** `npm test` and `npm run test:e2e` stay green (desktop at 1440 px).
