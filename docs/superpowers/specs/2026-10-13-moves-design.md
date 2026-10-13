# Moves: Design

Date: 2026-10-13
Status: Approved (conversation), ready for planning
Builds on: `2026-10-10-smart-arrows-design.md`, `2026-10-10-loops-design.md`, `2026-10-12-glow-design.md`

## 1. Intent

Any placed item (box, circle, text, icon, meter) can **move over time**: go to a new place, travel along an
arrow, grow or shrink, turn, fade, and change colour. Every other motion-graphics tool has this. Flowreel had
only in/out animations and loops, so nothing could go from A to B.

### Decisions made with the user

- **Uses that all matter:**
  - a packet travelling along arrows, hop by hop;
  - rearranging a diagram (a box slides aside, its arrows follow);
  - emphasis moments (grow, turn, fade, change colour);
  - flying in from, or out to, far away.
- **How moves are made:** drag the item at the playhead on the canvas, then fine-tune in a Moves section of
  Properties. Scene code can write them too.
- **What a move changes:** position, size (scale), rotation, opacity and colour.
- **Arriving at the end of an arrow:** the item stays there until its next move or until it leaves (with its
  normal out animation).
- **Turning:** a travelling item stays upright by default; `turn: true` makes it face its direction.
- **Model:** a list of moves per item (not per-property keyframes, not project-wide steps). Steps / Magic Move
  come later and will generate moves.

### Success criteria

- `moves: [{time: 2 - 3.5, along: req1}, {time: 4 - 5, along: resp1}]` sends an icon along both arrows, in the
  editor and in the MP4, and it rests at each arrow's end in between.
- A box with `moves: [{time: 3 - 4, to: [800, 900]}]` slides there, and every arrow attached to it follows it
  frame by frame, re-routing as it goes.
- Dragging an item at the playhead creates or edits a move, as in §7. Undo reverts it in one step.
- Moves round-trip through scene code with their comments kept, and the AI guide, schema and skill describe
  them.
- An item without moves draws exactly as before.

## 2. Model

```ts
type Easing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'back' | 'spring';   // + spring, everywhere

interface Move {
  /** Video seconds; end > start. */
  start: number;
  end: number;
  easing: Easing;          // default easeInOut
  /** Where the item's centre goes… */
  to?: Point;
  /** …or the arrow (or line) it travels along, start to end (end to start with `reverse`). */
  along?: { line: string; reverse: boolean; turn: boolean };
  /** Targets, held after the move: 1 = the item's own size; degrees; 0–1. */
  scale?: number;
  rotation?: number;
  opacity?: number;
  /** Colours, with the meaning their style keys have for the item's kind (see §3). */
  fill?: string;
  border?: string;
  color?: string;
}
Item.moves?: Move[]        // boxes, circles, text, icons and meters; never lines and arrows
```

Rules:
- `to` and `along` exclude each other.
- `turn` belongs to `along` only.
- A move changes at least one thing.
- Moves on an item are kept sorted by start and never overlap.
- Times are video time, like glow windows. They may lie outside the item's own time: a move that ends before
  the item appears means it appears already moved; a move after it leaves is never seen.

New constants (in `src/model/defaults.ts`):
- `DEFAULT_MOVE_LENGTH = 0.6`
- `MIN_MOVE_LENGTH = 0.1`
- `MAX_MOVES = 50`
- `MOVE_SCALE = [0.05, 20]`

**Spring easing** is a closed-form damped spring written in-house (no library): ζ = 0.45, settling by
x = 1, with `ease('spring', 1) = 1` exactly and an overshoot of about 20 %. It joins `EASING_NAMES`, so `in`
and `out` animations can use it too.

## 3. The pose at time t (`src/engine/move.ts`, pure)

`poseAt(item, t, lookup) → Pose | undefined` (undefined when the item has no moves):

```ts
interface Pose {
  center: Point;      // absolute
  scale: number;      // × the item's size
  rotation: number;   // absolute degrees
  opacity: number;    // replaces the item's own opacity
  fill: string; border: string; color: string;   // absolute colours for the kind (unused ones = base)
  /** Icons only, during a colour move: the colour it leaves and how far (0–1) it is towards `color`. */
  iconBlend?: { from: string; amount: number };
}
```

How it is worked out:
1. Start from the **base**: the item's rest centre, scale 1, its rotation, its opacity, and its colours.
2. Walk the moves in order. A move that ended by t applies its targets fully. The move running at t blends
   from the values before it to its targets with `p = ease(easing, (t − start)/(end − start))`. Spring and
   back may overshoot: positions, scale and rotation follow p; opacity and colours use p clamped to 0–1.
   Later moves don't apply yet.
3. **Colours** blend in RGB. `none` (transparent) blends as the other colour with alpha 0, and writes
   `rgba(…)` while partly transparent.
4. **Along a line.** The centre is the point at fraction `clamp(p, 0, 1)` of the line's path **at time t** (end
   to start with `reverse`). The item jumps to the path start when the move begins.
   - With `turn`, rotation = the item's rotation + the path's heading there (atan2 of the direction over the
     nearest 2 px), so the item's own rotation sets which way it faces.
   - Once finished, the centre (and heading) hold where the path ended at the move's end time.
   - A missing line, a line attached to the moving item itself, or a lookup cycle (A rides a line attached to
     B, which rides one attached to A) leaves position as it was before that move.

Kind mapping for the colour keys (the same as scene code's style keys):

| Key | box, circle | text | icon | meter |
|---|---|---|---|---|
| `fill` | fill | — | — | track fill |
| `border` | outline | — | — | outline |
| `color` | label text | text | stroke | bar |

`frameAt(item, t, ctx)` becomes `applyGlow(applyLoop(applyMoves(resolveItem(item, t), pose)))`. `applyMoves`
turns the pose into the existing offsets:
- `dx/dy += pose.center − rest centre`
- `scale *= pose.scale`
- `rotation += pose.rotation − item.rotation`

It also stores the pose on `Resolved.pose`, for drawing and editing. In/out animations, loops and glow work on
top, unchanged: a float keeps floating while the item travels.

## 4. Arrows follow moving items

- `DrawContext.bounds(id)` becomes `bounds(id, t)`: the item's rest box, scaled by `pose.scale` about
  `pose.center`. Rotation is ignored, as today. Only moves count: slides, loops and glow don't move arrow ends,
  as today.
- `linkPath(item, ctx, t)` routes with those bounds. Elbow obstacles are the other items' boxes at t, still
  only those on screen during the line's time. Routes are worked out again every frame, so an elbow can change
  shape while a box slides.
- `describeItem(item, r, ctx, t = item.start + r.age)` passes t on. Callers that know t pass it.
- **Flow dots stay on schedule:**
  - Their departures use the path length at the moment the dots start (the line's start + in-animation): the
    *reference length*.
  - A dot at distance d sits at fraction `d / reference` of the current path. On a stretching arrow, dots keep
    the same share of the path per second.
  - Arrival times (for `on: arrivals` loops) come from the reference length too, so they stay exact.
  - When the ends don't move, the reference is the current length and dots behave exactly as before.
- **Caching:** a finished along-move's end point depends only on the move, so it is worked out once per
  `DrawContext`, keyed by item id and move index.

## 5. Drawing

`describeItem` uses `r.pose` where present:
- group opacity = `pose.opacity × r.opacity`, in place of `item.opacity × r.opacity`;
- the shape fill and stroke, text colour and meter bar colour come from the pose;
- **icons:**
  - during a colour move, the icon at `iconBlend.from` is drawn, then the icon at `pose.color` on top with
    opacity `amount`, which gives an exact colour blend on the strokes;
  - otherwise the icon in `pose.color`;
  - both rasters use the existing cache. Export preloads every icon colour its moves use.

**Motion path (editor only).** A selected item with moves shows, faintly, a dashed polyline:
- it runs through its base centre and each move's end centre;
- for along-moves it follows the line's path at the playhead;
- a small dot marks each move's end.

It doesn't take clicks and is never exported.

## 6. Timeline

- Each move is a slim block along the bottom of its item's bar, drawn from start to end, like glow spans.
- **Drag a block** to change when the move happens. It is clamped between the moves before and after it, and
  to 0 and the video length.
- **Drag either edge** to change the start or end. The move stays at least `MIN_MOVE_LENGTH` long and doesn't
  overlap its neighbours.
- **Click a block** to select the item and move the playhead to that move's end.
- Dragging the **whole bar** shifts its moves with it. Dragging the bar's edges leaves the moves where they are.
- Every block gesture is one undo step (`beginGesture`/`endGesture`, as bars use).

## 7. Editing on the canvas: the playhead rule

`editTarget(item, t)` (pure, in `src/engine/move.ts`) decides what a canvas edit at playhead t changes:

| Playhead | Edit goes to |
|---|---|
| The item has no moves, or `t ≤` the first move's start | the item itself (as today) |
| Inside a move: `start < t ≤ end` | that move's targets |
| After a move ended (between moves, or after the last) | a **new move** ending at t, starting at `max(t − 0.6, previous move's end, item.start)` |
| As above, but that leaves under 0.1 s | the previous move's targets |

What each gesture sets on a move:
- **drag** sets `to` (the dropped centre, with in/out and loop offsets removed, as `dragPatch` does now);
- **resize** sets `scale` (from the width ratio; the transformer keeps the aspect ratio while editing a move);
- **rotate** sets `rotation`.

When the edit went to a move, the playhead jumps to that move's end on release, so what you see is where it
ends.

- **Travelling moves:**
  - Dragging during an `along` move doesn't change position: the item snaps back and a short note says
    "This move follows <line>. Change it in Moves."
  - Rotating during an along move with `turn` is refused the same way.
- **Live preview:** while dragging, the draw context uses the item with the pending edit applied, so attached
  arrows re-route live. This generalises today's `moving` x/y override to a whole pending item.
- **Hover dots and connect targets** use the item's box at the playhead, not its rest box.
- The Properties fields above the Moves section always edit the item itself.

## 8. Properties: Moves section (`src/panels/MovesSection.tsx`)

For placed items, below Loop:

- **"+ Add move"**:
  - adds a move ending at the playhead (0.6 s, clamped like a new move above);
  - when the playhead is within 0.1 s of the item's start, the move instead starts at the playhead;
  - it starts with `to` = the item's current centre, so nothing jumps;
  - the playhead moves to its end, ready for a drag.
- **One row per move**, labelled e.g. "Move 2 · 3.0–4.0 s", with:
  - start and length;
  - easing (the six easings);
  - *Go to*: Place (x, y) or Along (a picker of lines and arrows not attached to this item, plus Reverse and
    Turn checkboxes);
  - optional targets, each with an on/off checkbox: Scale, Rotation, Opacity, and the colours that apply to the
    kind;
  - a delete button.
- Edits made while a field has focus are one undo step, as elsewhere.
- On phones the section appears in the Edit sheet, like every other section.

## 9. Store and persistence

- `normalizeItem`:
  - rounds move times and values to hundredths;
  - keeps `end ≥ start + MIN_MOVE_LENGTH` and `start ≥ 0`;
  - clamps scale and opacity;
  - sorts by start;
  - drops `moves` when empty.
- **Removing an item:**
  - lines attached to it go (as today);
  - an `along` move whose line was removed becomes a `to` move to where that line ended at the move's end time,
    so the route stays sensible.
- **Duplicating:** the copy's moves are kept, with `to` targets shifted by the same 24 px as the copy.
- **Saved projects:** validated with an `isMove` check; an invalid project falls back to a fresh one, as now.
  Old saves have no `moves` and need no migration.

## 10. Scene code

```yaml
- id: packet
  icon: mail
  at: [200, 900]
  time: 2 - 6
  moves:
    - time: 2 - 3.5          # same form as an item's time; "2" alone = 0.6 s from 2 s
      along: req1            # or "req1 back" for end to start
    - time: 4 - 5
      along: resp1
      turn: true             # faces where it's going
- id: server
  box: Server
  moves:
    - time: 3 - 4
      to: [800, 900]         # its centre, like at
      ease: spring           # default easeInOut
    - time: 6 - 6.6
      scale: 1.2
      rotate: 10
      opacity: 0.6
      fill: "#7f1d1d"        # same keys as Style
      border: "#ef4444"
```

**Reader** (`readMoves`): `moves` is a list of up to 50 mappings with keys `time`, `to`, `along`, `turn`,
`scale`, `rotate`, `opacity`, `fill`, `border`, `color`, `ease`. Problems carry the path of the bad value:
- `time` is required (an `after`/`with` form isn't accepted);
- a move needs at least one of `to`, `along`, `scale`, `rotate`, `opacity`, `fill`, `border`, `color`;
- `to` and `along` can't both be set;
- `turn` only works with `along`;
- `along` is an id, optionally followed by `back`;
- colour keys must apply to the kind ("fill doesn't apply to icon moves");
- moves can't overlap ("this move starts at 3s, before the previous one ends at 3.5s");
- lines and arrows don't take `moves` ("lines and arrows don't move; move the items they connect").

**Resolve:** an `along` id must name an existing line or arrow, and not one attached to the moving item.

**Write:** `moveValues(item)` writes each move as `time: "start - end"`, then `to` or `along` (with ` back`), and
only the targets that are set. `turn` is written only when true, and `ease` only when it isn't easeInOut.

**Patch:**
- Moves differing → each existing entry is matched to a wanted move, first by equal value (so untouched moves
  keep their comments when one is added or removed), then by position.
- A matched entry is patched key by key, keeping comments, the way loops are.
- New entries are appended; leftovers are removed; `moves` goes with the last one.
- A removed line that an `along` pointed at is handled by the project change in §9 (the move becomes `to`).

**Compare:** `sameMoves` (with the usual 0.005 s / 0.05 px slack).

**Guide and AI:**
- `docs/scene-format.md` gains a **Moves** section: syntax, the kind/colour table, the playhead-free rules an
  AI needs, and a short "Choosing moves" list:
  - packets → `along`;
  - rearranging → `to` with `easeInOut`;
  - emphasis → `scale`/`fill`, short;
  - fly-ins → start off-canvas.
- `public/scene.schema.json` gains `moves`.
- `npm run sync:skill` regenerates `skills/flowreel/SKILL.md`; its description mentions moving items.
- A new example, `examples/request-hops.scene.yaml`: a request packet hops client → API → database and back,
  the cache box slides in beside the API (its arrow follows), and the database flashes red under load.
  The examples test reads, resolves and round-trips it.

## 11. Export

- The exporter already draws through `frameAt` and `describeItem`, so moves export with no other change.
- `preloadIcons` adds each icon move's `color`.

## 12. Testing

- **Unit (Vitest):**
  - spring easing, which reaches 1 exactly and overshoots;
  - `poseAt`: before, during and after moves; holding values; each property; colour blends including `none`;
    along with reverse and turn; a missing line; a cycle guard; overshoot clamping for opacity and colour;
  - `editTarget`: every row of §7;
  - bounds at t, and arrows following;
  - flow reference length (unchanged when the ends are still) and exact arrivals;
  - `describeItem` paint from the pose, and the icon blend;
  - store normalisation, removal turning `along` into `to`, duplication shifting `to`;
  - persistence validation;
  - reader errors; resolve references; write and patch (comments kept when a move is added, edited or removed);
    the example round-trip;
  - the schema accepting the example.
- **E2E (`e2e/moves.e2e.mjs`):**
  1. Load the example in Chrome.
  2. Check that the packet is on the first arrow mid-move and resting at its end afterwards.
  3. Check that the arrow to the sliding box ends on the box's new side.
  4. Drag an item at the playhead and check that a move appears in the code.
  5. Export, then compare MP4 frames (ffprobe) with editor screenshots at two times.

## 13. Not included (later)

- Steps / Magic Move. This is next and will generate moves.
- Drawing a motion path by hand, or curved `to` paths.
- Sounds on moves (`sound: whoosh` inside a move).
- Repeating trips (for continuous traffic, use flow dots).
- Moving line and arrow ends themselves.
- Moves tied to another item's time (`time: step2`).
