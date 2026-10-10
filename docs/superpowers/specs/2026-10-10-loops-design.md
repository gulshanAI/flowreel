# Loop Animations: Design

Date: 2026-10-10
Status: Approved (conversation), ready for planning
Builds on: `2026-10-10-flow-and-meter-design.md`

## 1. Intent

Any placed item can carry a **continuous animation** that repeats while the item is on screen. The user's example is a server that pops each time a request reaches it. Everything about the loop can be set: its type, the length of one cycle, the spacing between cycles, how many times it repeats, when it starts, and how strong it is.

### Decisions made with the user

- **What starts a cycle:** either the loop's own rhythm (every N seconds) or, with `on: arrivals`, each flow dot that reaches the item.
- **Types:** all seven: `pulse`, `ping`, `shake`, `blink`, `bounce`, `float`, `spin`.
- **When it starts:** after the item appears plus a delay, or when another item appears (`start: overloaded`).

### Success criteria

- `loop: pulse` on a box makes it pop every 1.2 s until it leaves, and `repeat: 3` stops it after 3 pops.
- With `on: arrivals`, a box pulses exactly when flow dots reach it, in the editor and in the MP4.
- `start: overloaded` begins the loop when that item appears.
- The loop can be set from the Properties panel and from scene code, and round-trips without losing comments.
- Moving or resizing an item mid-loop never saves the loop's offset, scale or rotation as part of the item.

## 2. Model

```ts
type LoopType = 'pulse' | 'ping' | 'shake' | 'blink' | 'bounce' | 'float' | 'spin';
interface Loop {
  type: LoopType;
  /** Seconds one cycle takes (> 0). */
  duration: number;
  /** Seconds from one cycle's start to the next (≥ duration); unused with on: 'arrivals'. */
  every: number;
  /** How many cycles; null = until the item leaves. */
  repeat: number | null;
  /** When it begins: `delay` seconds after the item appeared, or after `item` starts. */
  start: { item?: string; delay: number };
  on: 'rhythm' | 'arrivals';
  /** Scales the movement (0.1–5, default 1). */
  strength: number;
  /** Ping ring colour (default #f5a524). */
  color: string;
}
Item.loop?: Loop   // boxes, circles, text, icons and meters; never lines or arrows
```

**Defaults per type** (cycle length / spacing):

| Type | Length | Every |
|---|---|---|
| pulse | 0.5 s | 1.2 s |
| ping | 1 s | 1.5 s |
| shake | 0.5 s | 1.5 s |
| blink | 0.8 s | 1.6 s |
| bounce | 0.6 s | 1.2 s |
| float | 2.4 s | 2.4 s |
| spin | 1.6 s | 1.6 s |

When only the length is given, `every` defaults to `max(default every, length)`.

## 3. Timing (`src/engine/loop.ts`, pure)

- **Anchor:**
  - with `start.item`: that item's `start`;
  - otherwise, or when that item no longer exists: `item.start + inDur`, the moment it finished appearing.
  - The loop begins at `anchor + start.delay`.
- **Rhythm:** cycle k starts at `begin + k·every`, for `k < repeat`.
- **Arrivals:** a cycle starts at each arrival time ≥ `begin`, taking the first `repeat` arrivals only.
- **Active cycles:** at time `t`, the cycles with `cycleStart ≤ t < cycleStart + duration`. Each has a progress `p = (t − cycleStart) / duration`. Loops apply only while the item is visible.
- **`applyLoop(item, resolved, t, timing)`** returns a new `Resolved`, with `k` = strength. A bump is `b(p) = sin²(πp)`:

| Type | Effect | Overlapping cycles |
|---|---|---|
| pulse | `scale ×= 1 + 0.1k · b` | max of b |
| blink | `opacity ×= 1 − min(1, 0.85k) · b` | max of b |
| bounce | `dy −= 30k · 4p(1−p)` | max |
| shake | `dx += 12k · sin(8πp) · (1−p)` | newest cycle |
| float | `dy −= 10k · sin(2πp)` | newest cycle |
| spin | `rotation += 360p` (strength ignored) | newest cycle |
| ping | `rings` = progress of each active cycle | newest 6 cycles |

- **New fields on `Resolved`:** `rotation` (degrees added to the item's own, default 0) and `rings` (default `[]`).

## 4. Arrival times

- An item's arrivals come from every line or arrow with a `flow` whose `to` end is that item.
- The dot pattern is the one the drawing uses, with the same seed `"${id}:${dots}"` and the same dot radius. A dot that leaves at `e` on the settled clock arrives at `link.start + inDur(link) + e + L/speed`. Only arrivals before `link.end` count.
- `flow.ts` gains `flowArrivals(path, flow, seed, radius, until)`, which returns relative arrival times. It shares the emission sequence with `flowDots`.
- Arrivals are computed lazily per item inside `drawContext`, so only items with `on: arrivals` loops pay for them.

## 5. Drawing and editing

- **`DrawContext`** gains `startOf(id)` and `arrivals(id)`. A new `frameAt(item, t, ctx) = applyLoop(item, resolveItem(item, t), t, ctx)` is used by the editor and the exporter instead of `resolveItem`.
- **`describeItem`:**
  - **Rotation:** the group rotation is `item.rotation + r.rotation`.
  - **Ping rings:** drawn first (behind the item), one per ring, in item-local space. Each grows outward by `g = 6 + 40k · easeOut(p)`:
    - circles get an ellipse with radii `w/2 + g` and `h/2 + g`;
    - everything else gets a rect inflated by `g`, with corner radius `(rect ? min(cornerRadius, w/2, h/2) : 12) + g`;
    - stroke in the loop colour, width 3, no fill, opacity `0.9 · (1 − p)²`.
- **Editing mid-loop:** `dragPatch` already removes `r.dx`/`r.dy`. `transformPatch` divides by `r.scale` and now subtracts `r.rotation`, so editing mid-loop never saves loop values.
- **Deleting an item:** loops that start with it drop `start.item` and keep their delay.
- **Properties:** a **Loop** section for placed items:
  - Type (None or one of the 7);
  - Length, Every (rhythm only), and Repeat (0 = forever);
  - Trigger: Rhythm or Arriving dots;
  - Start: "When it appears" or "When <item> appears", plus a Delay;
  - Strength, and Ring colour for ping only.
  - Choosing a type fills in its default length and spacing.
- **Persistence:** saves validate `loop` when present.

## 6. Scene code

```yaml
- id: server
  box: Server
  loop: pulse 0.5s        # type, optional cycle length
  every: 1.2s
  repeat: 3               # or forever (default)
  start: 2s               # delay after it appears; or an item id, optionally + delay: "overloaded 0.5s"
  on: arrivals            # or rhythm (default)
  strength: 1.5           # 0.1–5
  loopColor: "#38bdf8"    # ping ring colour
```

- **Keys:**
  - `loop`, `every`, `repeat`, `start`, `on`, `strength` and `loopColor` apply to text, box, circle, icon and meter;
  - lines and arrows refuse them with "doesn't apply".
  - Durations accept `1.2s`, `500ms` or a plain number.
- **Problems the reader reports:**
  - unknown loop type (with did-you-mean);
  - a loop key without `loop`: "every only works with loop";
  - `every` below the loop length: "every must be at least the loop's length (0.5s)";
  - `every` with `on: arrivals`: "every doesn't apply with on: arrivals";
  - `repeat` that isn't a whole number ≥ 1 or `forever`;
  - `strength` outside 0.1–5;
  - a `start` that isn't a time or an item id.
- **The resolver** checks that `start` ids exist (with did-you-mean).
- **Writing scene code back:** the serializer writes only non-default values. `loop` always appears with its type, plus the length when it isn't the type's default; `every` appears only when it isn't the default for that length.
- **Patching:** the patcher compares serialized loop values key by key, setting or removing them and keeping comments. When an item that a loop starts with is removed, the patcher drops that `start` reference, just as it fixes `after`/`with`.
- **Docs and AI support:**
  - the guide gets a "Loops" section and a writing rule;
  - the JSON Schema and the Claude skill are updated;
  - `examples/traffic.scene.yaml` gains a server that pulses on arrivals and shakes when it becomes overloaded.

## 7. Testing

- **Unit tests:**
  - rhythm, repeat, delay and item starts, the fallback for a missing anchor;
  - arrivals: timing matches the flow dots, repeat, overlap;
  - every type's effect, and the overlap rules;
  - ping rings in `describeItem`, and group rotation;
  - `transformPatch` and `dragPatch` mid-loop;
  - the store clearing loop starts on delete;
  - persistence;
  - scene read, resolve, serialize, compare and patch, including restructure;
  - schema and examples.
- **End to end** (`e2e/loops.e2e.mjs`):
  - a pulsing box is bigger at a cycle's peak than at rest;
  - a box with `on: arrivals` swells at some sampled times and rests at others;
  - the Loop type set in Properties is written to the code;
  - the MP4 exports.

## 8. Out of scope

- More than one loop per item, loops on lines and arrows, and custom keyframed loops.
- Showing loop cycles on the timeline, and a separate easing per loop.
