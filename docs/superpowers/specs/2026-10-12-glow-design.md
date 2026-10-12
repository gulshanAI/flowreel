# Glow and Spotlight: Design

Date: 2026-10-12
Status: Approved (conversation), ready for planning
Builds on: `2026-10-10-loops-design.md`

## 1. Intent

While a scene explains something, the component being talked about should **light up**. Any item can
glow during chosen moments, and a glow can also turn on a **spotlight** that dims everything else.

### Decisions made with the user

- **Look:** a soft coloured halo around the item. `focus` optionally dims the rest of the scene while it glows.
- **When:** time windows: `3s - 5s`, several windows, the whole time, or "while another item is on screen"
  (the caption that explains it). Each window fades in and out.
- **Which items:** all of them, lines and arrows included (the glow follows the path).
- **Motion:** steady by default; `breathe` makes it slowly brighten and dim.

### Success criteria

- `glow: 2s - 4s` on a box shows a halo around it from 2 s to 4 s (fading in and out), and none outside that window.
- `glow: step2` glows while `step2` is on screen.
- `focus: true` dims every other item and the background pattern while the glow is on. The glowing item stays
  bright, and so does the item its window follows.
- Lines and arrows glow along their drawn path, arrowheads included.
- The glow can be set from the Properties panel and from scene code. It round-trips without losing comments.
  It looks the same in the editor and in the MP4.

## 2. Model

```ts
/** When a glow is on: between two times (to: null = until the item leaves), or while another item is on screen. */
type GlowWindow = { from: number; to: number | null } | { item: string };
interface Glow {
  /** 1–20 windows. */
  windows: GlowWindow[];
  /** Default: the accent #f5a524. */
  color: string;
  /** 0.1–5 (default 1): how far the halo spreads. */
  strength: number;
  /** Slowly brightens and dims (a 2 s cycle). */
  breathe: boolean;
  /** Spotlight: everything else dims while it glows. */
  focus: boolean;
}
Item.glow?: Glow   // every item type
```

`glow: true` is stored as one window `{ from: 0, to: null }`, which is the whole time the item is on screen.

## 3. Timing (`src/engine/glow.ts`, pure)

**Constants:** `GLOW_FADE = 0.3` s, `BREATHE_EVERY = 2` s, `FOCUS_DIM = 0.7` (dimmed items keep 30 % of their opacity),
`MAX_GLOW_WINDOWS = 20`.

- **Spans:** each window becomes `[a, b]`:
  - for a time window, `[from, to ?? item.end]`;
  - for an item window, that item's `[start, end]`. The window is skipped when the item doesn't exist.

  Spans are clipped to the glowing item's own `[start, end]`, and empty spans are dropped.
- **Envelope** of one span at `t`:
  - it is 0 outside `[a, b)`;
  - with `ramp = min(GLOW_FADE, (b − a) / 2)`, the envelope is `smooth(min(1, (t − a) / ramp, (b − t) / ramp))`,
    where `smooth(x) = x²(3 − 2x)`;
  - when spans overlap, the largest envelope wins.
- **Breathe:** the envelope is multiplied by `0.75 + 0.25·cos(2π(t − a)/BREATHE_EVERY)`, where `a` is the start of the
  winning span. So it starts at full brightness and dips to half every 2 s.
- **`glowAt(item, t, timing)`** gives the glow amount, 0–1.
- **Focus:** at time `t`, `amount` is the largest envelope (without breathe) of any `focus` glow. `bright` is the set
  of ids that stay undimmed:
  - every item whose `focus` glow is on at `t`;
  - every item that one of its active spans follows.
- **`applyGlow(item, r, t, ctx)`** runs after `applyLoop` and returns a new `Resolved` with:
  - `glow` set to the item's glow amount (0 without a glow);
  - `opacity` multiplied by `1 − FOCUS_DIM·amount` when a spotlight is on and the item isn't in `bright`.
- **`Resolved`** gains `glow: number` (default 0).
- **`DrawContext`** gains:
  - `spanOf(id)`, the item's `{ start, end }`;
  - `focus(t)`, which gives `{ amount, bright }`. It is worked out lazily from the project's focus glows, so
    projects without them pay nothing.
- `frameAt = applyGlow(item, applyLoop(item, resolveItem(item, t), t, ctx), t, ctx)`.

## 4. Drawing (`src/render/describe.ts`)

When `r.glow > 0`, glow nodes go first in `behind`, behind the ping rings. `behind` is drawn just before the item with
the same transform, so the glow follows moves, loops, rotation and opacity, and it never takes clicks. Every glow node
gets these, with `k` = strength:

```
shadowColor: color, shadowOpacity: 1, opacity: r.glow
```

Each glow is drawn twice: a wide soft halo (`shadowBlur: 44·k`) and a tight bright one (`shadowBlur: 12·k`). A single
blur looked faint in the editor's first check.

Each node is a copy of the item's **body**:

| Item | Body copied | Glow copy |
|---|---|---|
| box, circle | its Rect / Ellipse | filled: inflated by 3 px, `fill: color`, no stroke. Fill `none`: a 3 px ring in `color`, inflated by 3 px, no fill. |
| meter | its track Rect | as for a box |
| text with a pill | the pill Rect | as a filled box |
| text without a pill | the Text node, including partly typed text | `fill: color` |
| icon | its Image | the icon drawn in the glow colour with strokes 1 thicker (`ctx.icon(name, color, strokeWidth + 1, …)`) |
| line, arrow | the drawn part of the line or arrow | `stroke: color`, `fill: color` (heads), `strokeWidth + 6`, no dash |

Filled copies hide under the item itself, so only the rim and the halo show. Labels, flow dots and line-label chips
don't glow on their own.

**Spotlight:**
- items dim through `opacity` (above);
- the background pattern gets `opacity: 1 − FOCUS_DIM·amount`, through a new optional `opacity` argument to
  `patternShapeConfig`, in both the editor and the exporter;
- the background colour stays.

## 5. Editing

- **Properties:** a **Glow** section for every item.
  - Header action: **Add**, or **Remove** when the item has a glow. Add creates a glow with one 2 s window. The window starts one
    fade (0.3 s) before the playhead, so the glow is fully on there, and it stays inside the item's time on screen.
  - One row per window:
    - a "When" select: **Time**, or "While ‹item› is on screen" for each other item;
    - From and To fields for time windows. To shows the item's end when the window runs until the item leaves.
    - a remove button. Removing the last window removes the glow.
  - **+ Glow here** adds another window at the playhead.
  - Then Colour, Strength, a **Breathe** toggle and a **Spotlight** toggle.
- **Timeline:** each glow span shows as a thin strip in the glow colour along the bottom of the item's bar. It is
  display only.
- **Store:**
  - `removeItem` drops windows that follow any removed item, and drops the glow when none are left.
  - `normalizeItem` rounds window times and strength to hundredths, keeps `from ≥ 0`, and keeps `to ≥ from + 0.1`.
- **Persistence:** saves validate `glow` when present.

## 6. Scene code

```yaml
- id: api
  box: API server
  glow: 3s - 5s          # or 3s (until it leaves), [2s - 4s, 8s - 10s], true (the whole time),
                         # or an item id: glow: step2 glows while step2 is on screen
  glowColor: "#38bdf8"   # default the accent
  glowStrength: 1.5      # 0.1–5
  breathe: true
  focus: true            # spotlight: everything else dims while it glows
```

- **Keys** (`GLOW_KEYS`): `glow`, `glowColor`, `glowStrength`, `breathe` and `focus`, accepted by every kind.
- **Values of `glow`:**
  - `true`, the whole time;
  - `false`, no glow;
  - a number or time `3s`, from then until the item leaves;
  - a range `3s - 5s`, `3 - 5`, `3s to 5s` or `500ms - 2s`;
  - an item id;
  - a list of 1–20 numbers, ranges and ids.

  Times are video time, like `time:`.
- **Problems the reader reports:**
  - a value that is none of the above;
  - an end that isn't after its start;
  - an empty list, or one with more than 20 windows;
  - `glowColor`, `glowStrength`, `breathe` or `focus` without `glow`, or with `glow: false`
    ("focus only works with glow");
  - `glowStrength` outside 0.1–5;
  - a `breathe` or `focus` that isn't true or false.
- **The resolver** checks that window ids exist (with did-you-mean).
- **Writing scene code back:**
  - The serializer writes `glow` always: `true` for the single whole-time window, a scalar for one window, and an
    inline list for several.
  - Window texts look like `2s - 4s`, `3s` or an id.
  - `glowColor`, `glowStrength`, `breathe` and `focus` appear only when they aren't the defaults.
- **Patching** compares the serialized glow values key by key, setting or removing them and keeping comments.
  - When an item a window follows is removed, `restructure` takes that id out of the `glow` value.
  - When nothing is left, it removes all the glow keys.
- **Docs and AI support:**
  - The guide gets a "Glow and spotlight" section after Loops, plus a writing rule: highlight what the narration is
    about with `glow: <caption id>`, and save `focus: true` for the key moment.
  - The JSON Schema and the skill (`npm run sync:skill`, whose description mentions glow highlights) are updated.
  - A new example `examples/cache-hit.scene.yaml` uses step captions that each light up their component, with one
    spotlight.

## 7. Testing

- **Unit tests:**
  - spans (time, open-ended, item, missing item, clipping), the envelope and its fades, overlapping windows, breathe;
  - focus amount and the bright set, `applyGlow` dimming;
  - glow nodes for every item type, including no fill and typed text;
  - pattern opacity;
  - the store's delete and normalise;
  - persistence;
  - scene read, resolve, serialize, compare and patch, including removing a followed item;
  - schema and examples.
- **End to end** (`e2e/glow.e2e.mjs`):
  - pixels just outside a glowing box take the glow colour inside its window, and not outside it;
  - another box is darker while a spotlight is on, and the followed caption isn't;
  - Add in Properties writes `glow:` to the code, and Spotlight writes `focus: true`;
  - the MP4 exports.

## 8. Out of scope

- Glowing flow dots or labels on their own.
- Dragging glow windows on the timeline.
- A custom spotlight dim level, and spotlight shapes (circles of light).
- More than one glow colour per item.
