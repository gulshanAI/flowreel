# Steps (Magic Move): Design

Date: 2026-10-13
Status: Approved (conversation), ready for planning
Builds on: `2026-10-13-moves-design.md`

## 1. Intent

A diagram story ("one server → add a load balancer → cache the hot reads → shard") is written as a series of
**steps** instead of many separate moves. Each step says only what changes: what it **adds**, what it
**removes**, and what **moves**. Items with the same id glide to their new places, new items appear, and removed
items leave. Each step also carries a one-line caption.

Steps are the recommended way for an AI to write an explainer: one short block per beat of the story.

### Decisions made with the user

- **What a step contains:** only what changes, as `add`, `remove` and `move`. Everything else stays as it was.
  The alternative, the full picture every step, was rejected as long and error-prone.
- **Timing:** steps play one after another. Each lasts its own `hold` (default 3 s), and a `time` can pin one.
- **Captions:** each step has its own caption (`say`), drawn in one consistent style.
- **Storage:** steps are part of the project, with two-way sync like everything else. A version that turned
  `steps:` into moves once at load was rejected because the first canvas edit would flatten it.

### Success criteria

- The load-balancer story written with `steps:` plays the following, in the editor and in the MP4:
  - the first items appear;
  - the server glides aside as the load balancer and the second server appear;
  - arrows join by themselves once both of their ends are on screen;
  - the caption changes with every step.
- Dragging an item while the playhead is in a step records the move in that step's code, and undo reverts it in
  one step.
- Projects and scene code without `steps:` behave exactly as before.
- `steps:` round-trips through scene code with its comments kept.

## 2. Model

```ts
/** What a step changes on an item: a move's targets, without its times. */
type StepChange = Omit<Move, 'start' | 'end' | 'easing'>;

interface Step {
  /** Shares the id space with items and sounds: step1, step2, … */
  id: string;
  /** The caption shown while the step is on ('' = none). */
  say: string;
  /** Seconds the step lasts before the next one starts (≥ MIN_STEP_HOLD). */
  hold: number;
  /** Pinned start (video seconds); absent = when the previous step's hold ends (0 for the first). */
  time?: number;
  /** Seconds the step's changes take (≥ MIN_MOVE_LENGTH). */
  transition: number;
  easing: Easing;
  /** Items that appear at this step. */
  add: string[];
  /** Items that leave at this step. */
  remove: string[];
  /** Items that change at this step, by id, in the order written. */
  move: Record<string, StepChange>;
}

interface CaptionStyle { at: Point; fontSize: number; color: string; pill: boolean }

Project.steps?: Step[];
Project.captions?: CaptionStyle;   // absent = defaults
```

Constants:
- `DEFAULT_STEP_HOLD = 3`
- `MIN_STEP_HOLD = 0.2`
- `DEFAULT_STEP_TRANSITION = 0.8`
- `MAX_STEPS = 60`
- the default step easing is `easeInOut`

Caption defaults:
- `at`: `[width / 2, height − 200]`
- `fontSize`: 40
- `color`: `PALETTE.text`
- `pill`: false

**Controlled items.** An item is controlled by steps when some step's `add` lists it. A controlled item:
- may be added once, and removed once at a later step;
- takes its timing from the steps: its own `start` and `end` are kept but unused while it is controlled.

## 3. The step-aware project (`src/engine/steps.ts`, pure)

`effectiveProject(project): Project` returns the project as it plays. Without steps it returns the same object,
so nothing else changes. With steps:

1. **Step spans.** Step k starts at `time ?? (previous start + previous hold)`, and the first step starts at
   `time ?? 0`. Each step ends where the next one starts. The last step ends at the video's end.
   - Its *settled* time is `start + transition`.
   - `stepSpans(project)` returns `{ id, start, settled, end }` for each step.
2. **Controlled items get their timing from the steps.**
   - `start` is the start of the step that adds the item.
   - `end` is the start of the step that removes it plus its out-animation length, so the out animation plays from
     the moment that step starts. Without a remove step, the item stays to the video's end.
   - Its own in and out animations are used as written.
3. **Step changes become moves.** Each `move[id]` in step k becomes a `Move`:
   - `{ start: step.start, end: step.start + transition, easing: step.easing, ...change }`
   - The item's own `moves` are kept, and all are sorted by start.
   - So poses, arrows following their items, flow dots, glow and export all work unchanged.
4. **Arrows join by themselves.** A line or arrow that no step mentions (not in any add, remove or move) follows
   the items it connects that steps control:
   - it starts at the latest start among those ends, and ends at the earliest end;
   - a line whose controlled ends are never on screen together is hidden;
   - lines with no controlled ends are unchanged.
5. **Captions.** Each step with a non-empty `say` adds a text item, drawn above every other item:
   - id `#<step id>` (the `#` keeps it clear of real ids), styled by `Project.captions`;
   - on screen from the step's start to its end, fading in and out over 0.3 s each;
   - never selectable on the canvas, never saved.
6. The result is memoised per project object (a `WeakMap`).

These use the step-aware project:
- **Editor canvas** (`EditorStage`): drawing, hit-testing, the draw context, and the pose used for edits.
- **Export** (`drawSceneOnLayer`, `iconsToPreload`).
- **Sound plan** (`soundPlan` applies it itself, so item sounds play at step times).
- **Timeline:** bars show the times items actually play.

**Glow and loops can follow a step.** `spanOf(id)` and `startOf(id)` in the draw context also answer for step
ids. So `glow: step2` lights an item while step 2 is on screen, and `start: step2` starts a loop when it begins.

## 4. Editing on the canvas

`stepEditTarget(project, item, t)` decides where an edit to an item **controlled by steps** goes. The step at the
playhead is the last step whose start ≤ t.

| Playhead | Edit goes to |
|---|---|
| Before the item's add step, or after it left | nothing (it isn't on screen) |
| In the step that adds it | the item itself (where it appears, its size and rotation), as today |
| In a later step | that step's change for the item: a drag sets `to`, a resize sets `scale`, a rotate sets `rotation` |

- After an edit to a step's change, the playhead jumps to that step's settled time.
- A drag during a step change that travels `along` a line is refused with a note, as for moves.
- Items that steps don't control keep the moves rule.
- Controlled items are edited through steps only on the canvas. Their own `moves` stay editable in Properties.

## 5. Timeline

- **Steps lane.** A lane above the item rows shows one block per step, from its start to its end, labelled
  "2 · Add a load balancer" (the caption, or "Step 2" without one).
  - Clicking a block selects the step and moves the playhead to its settled time.
  - Dragging a block's right edge changes its `hold`. Later steps follow, unless pinned.
- **"+ Step"** in the timeline toolbar (and in the phone Timeline sheet) adds a step after the step at the playhead:
  hold 3 s, no caption, nothing in it. It is selected, and the video is lengthened if the steps no longer fit.
- **Controlled items' bars** show their step times and can't be dragged. Their tooltip says "timed by steps".
  Their own move blocks still show.

## 6. Properties

**A selected step** (the selection id is a step id) shows:
- Caption: a text field.
- Hold and Transition, in seconds.
- Easing.
- "Pin start time": a checkbox, plus the time.
- Adds, Removes and Changes: one row per entry, each with a ✕. A change row reads "server → place (300, 1200)" or
  "→ scale 1.1, fill".
- Buttons: "Move earlier", "Move later", "Delete step".

**A selected item, when the project has steps,** gets a **Steps** section with:
- "Appears at": none, or one of the steps.
- "Leaves at": none, or a later step.
- One row per step that changes it, each with a ✕.

**Caption style** sits in the Background section when nothing is selected: position Y, size, colour and pill.

## 7. Store and persistence

- **Actions:** `addStep(afterId?)`, `updateStep(id, patch)`, `removeStep(id)`, `moveStep(id, 'earlier' | 'later')`.
  Membership is set with `updateStep` (add/remove lists) or by an item-side helper.
- **`normalizeSteps(project)`** runs on every commit:
  - rounds values to hundredths;
  - keeps hold ≥ MIN_STEP_HOLD and transition ≥ MIN_MOVE_LENGTH;
  - drops ids that no longer exist;
  - keeps only the first add of each item, and the first remove after it;
  - drops changes for items not on screen in that step;
  - drops pins earlier than the previous step's start.
- **Removing an item** removes its id from every step. A step change travelling `along` a removed line loses its
  `along`, and goes away if nothing else is left.
- **Removing a step:**
  - its adds go to the step before it, or to the next step when it is the first;
  - its removes go to the next step, or are dropped when it is the last;
  - its changes are dropped;
  - glow windows and loop starts that followed it let go, as for removed items.
- **Duplicating a controlled item:** the copy joins the same add and remove steps. Its step changes are not
  copied.
- **Saved projects** are validated with an `isStep` check.

## 8. Scene code

```yaml
canvas:
  size: 9:16
  captions: { at: [540, 1720], fontSize: 40, color: "#f4f4f5", pill: false }   # optional
items:
  - id: client
    icon: user
    at: [540, 420]
  # …the rest of the items, with no time: steps time them…
steps:
  - say: One server                 # the caption
    add: [client, server, req]      # a list, or one id
  - say: Add a load balancer
    hold: 4                         # seconds (default 3)
    add: [lb, server2]
    move:
      server: [300, 1200]           # a place, or a mapping with move keys:
      lb: { scale: 1.1, fill: "#1e3a5f" }   # to, along, turn, scale, rotate, opacity, fill, border, color
  - id: cache                       # optional id (default step1, step2, …)
    say: Cache the hot reads
    add: [cacheBox, toCache]
    remove: [server2]
    transition: 1                   # seconds the changes take (default 0.8)
    ease: spring                    # default easeInOut
    time: 12                        # optional: pin the start
```

**Reader rules.** Each problem is reported at the path of its value.
- `steps` is a list of up to `MAX_STEPS` mappings with the keys `id`, `say`, `hold`, `time`, `transition`,
  `ease`, `add`, `remove` and `move`.
- `add` and `remove` take an id or a list of ids. `move` is a mapping from id to `[x, y]` or to a mapping of move
  keys, read with the same rules and messages as a move (without `time`).
- An item can be added only once ("cache is already added at step 2") and removed only once, at a later step.
- `move` and `remove` can only name items on screen at that step: added earlier or at that step, and not yet
  removed.
- An item that steps add can't use `time`, `after`, `with`, `delay` or `duration` ("steps time this item").
- A pinned `time` can't come before the previous step starts.
- **Resolve:**
  - ids in `add`, `remove` and `move` must exist, and `along` must name a line;
  - step ids must not repeat item or sound ids;
  - a step change can't overlap the item's own moves.
- **Video length:** without `canvas.length`, the video ends when the last step's hold ends.

**Write and patch:**
- `steps:` is written after `items:`, each step with only its non-default keys, and `canvas.captions` only when
  not default.
- Controlled items are written without `time`.
- Patching follows `sounds:`: steps are matched by id, edited key by key (comments kept), and added, removed and
  reordered as the project says.

**Guide and AI:**
- `docs/scene-format.md` gains a **Steps** section, and its "Rules for writing good scenes" recommend steps for
  diagram stories.
- The schema, skill (via `npm run sync:skill`), skill description and AI system prompt are updated.
- New example: `examples/load-balancer-steps.scene.yaml`.

## 9. Testing

- **Unit:**
  - step spans (sequential, pinned, last step to the end);
  - controlled-item timing, and step changes becoming moves;
  - arrows joining by themselves (both ends, a missing overlap, no controlled ends);
  - captions, and a project without steps passing through unchanged;
  - `spanOf` and `startOf` answering for steps;
  - the editing rule;
  - `normalizeSteps`, removing items and steps, duplicating;
  - persistence;
  - reader rules, resolve, write and patch with comments, and the example round trip.
- **E2E** (`e2e/steps.e2e.mjs`):
  1. Load the example.
  2. Check that captions change between steps.
  3. Check that the server's pixels move to the new place, and that the auto-arrow appears only once its ends are
     on screen.
  4. Drag an item in step 2, and check that the code's step 2 gains a `move` entry and that undo reverts it.
  5. Click a Steps-lane block and check that the playhead jumps.
  6. Export and check a frame of the MP4.

## 10. Not included (later)

- A sound per step.
- Voiceover lines per step.
- An item appearing more than once.
- Branching or looping steps.
- Selecting a caption on the canvas.
- A caption style per step.
