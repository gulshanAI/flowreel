# Flowing Arrows and Meters: Design

Date: 2026-10-10
Status: Approved (conversation), ready for planning
Builds on: `2026-10-10-smart-arrows-design.md`

## 1. Intent

The user wants to show traffic, for example many users sending requests to a server, and a resource filling up because of it (the server's RAM).

Two features:
- **Flowing arrows.** An arrow (or line) can carry a stream of dots that travel from its start to its end. The number of dots is adjustable, so heavier traffic shows as more dots.
- **Meter.** A new item that looks like a progress bar in the dark tech-reel style. It has a label, a live percentage, and a bar that fills over time.

### Decisions made with the user

- **Dots:** bursty traffic. Dots arrive unevenly, in clusters and gaps, like real requests, but repeatably: the editor and the exported video always match. There is no evenly spaced option.
- **Filler:** a separate meter item. Boxes don't fill up.
- **Fill timing:** smooth from one value to another, optionally over a set time, or steps that ease from one value to the next.
- **Colours:** one bar colour by default. Optional warning colours turn the bar green, then amber from 70 %, then red from 90 %.

### Success criteria

- `flow: 8` on an arrow shows about 8 dots on it at once, arriving unevenly. More dots mean denser traffic. The dots look the same in the editor and in the MP4.
- A fan-in of several users to one server, each arrow flowing, reads as live traffic.
- A meter with `level: 0% -> 90%` and `warn: true` fills smoothly and turns amber, then red. Its percentage counts up.
- Both features work from the canvas (Properties panel, Shapes panel) and from scene code, and round-trip without losing comments.
- Old saves and old scene code keep working.

## 2. Model

```ts
interface Flow {
  /** About how many dots are on the line at once, 1–50. */
  dots: number;
  /** Canvas pixels per second, 40–2000; default 360. */
  speed: number;
  /** Default the accent #f5a524. */
  color: string;
}
Link.flow?: Flow;        // undefined = no flow

type MeterLevel =
  | { from: number; to: number; over?: number }    // percent 0–100; over: seconds (> 0)
  | { steps: [number, number][] };                  // [seconds, percent]; times ≥ 0, strictly increasing; 1–20 steps

interface Meter {
  level: MeterLevel;
  warn: boolean;      // warning colours instead of `color`
  percent: boolean;   // show the live percentage
  color: string;      // bar colour, default #f5a524
}

ItemType gains 'meter'; Item.meter?: Meter (required for meters)
```

- A meter's label is `Item.text`. Empty content means no label. The default size is 28, weight 500, in the text colour.
- The track uses `style.fill` (card colour) and `style.stroke` / `style.strokeWidth` (the card border), like a box.
- **Defaults:**
  - A new meter (editor or scene code) is 560×96, labelled "Memory" in the editor, with `level` 0 → 100, `warn` false, `percent` true and the accent colour.
  - In scene code, `meter: RAM` gives the label "RAM", and `meter: ""` gives no label.
- **Persistence:** saves accept `meter` items and links with a `flow` and validate both. Older saves have neither, so nothing needs migrating.

## 3. Time: the "settled" clock

`resolveItem` returns a new field `Resolved.age`, the seconds since `item.start`; it is 0 when hidden.

Flows and meter levels both run on the **settled clock**, `τ = age − inDur`: the seconds since the item finished its in-animation. They are computed in `describeItem`, which stays a pure function of (item, resolved, context). The exporter therefore needs no changes.

## 4. Flowing dots (`src/render/flow.ts`, pure)

`flowDots(path, flow, τ, seed, radius) → { point, opacity }[]`

- **Travel:** a dot crosses the path (length `L`) in `T = L / speed` seconds. Nothing is drawn when `τ < 0`, the path has fewer than 2 points, or `L < 1`.
- **Emission:**
  - The first dot leaves the start at `τ = 0`.
  - Each following gap is random but repeatable: `gap = clamp(−ln(1 − u) · g, minGap, 3g)`, where `g = T / dots` is the mean gap and `minGap = 2.5 · radius / speed`, so dots never overlap.
  - `u` comes from a seeded generator (mulberry32 over an FNV-1a hash of `seed`). The seed is `"${item.id}:${dots}"`, so changing the count reshuffles the pattern.
- **Position:** a dot that left at `e` sits at distance `(τ − e) · speed` along the path, while that distance is within `0..L`.
- **Fading:** dots fade in over the first `F` pixels and out over the last `F`, where `F = min(40, L · 0.15)`. They seem to come out of the source and be absorbed by the target.
- **Look** (in `describeLink`):
  - each dot is an `Ellipse` with radius `max(4, strokeWidth · 1.5)`, filled with the flow colour;
  - it glows (`shadowColor` = the dot colour, `shadowBlur` = 2.5 · radius, `shadowOpacity` 0.9);
  - dots are drawn after the line and before the label chip.
- **Timing:** the flow runs while the item is visible, from when it has finished drawing in, and it fades out with the item.

## 5. Meter levels (`src/model/meter.ts`, pure)

- **`levelAt(meter.level, τ, settledLength)`** returns a percentage from 0 to 100.
  - **Smooth:** `p = clamp(τ / (over ?? settledLength), 0, 1)` eased with easeInOut, and the value is `from + (to − from) · p`. A length ≤ 0 gives `to`. `settledLength = (end − start) − inDur − outDur`, so the fill runs while the meter is fully on screen.
  - **Steps:** the meter starts at an implicit `[0, 0]` unless the first step is at 0 s. Values ease (easeInOut) between neighbouring steps, and the meter holds the last value after the last step.
  - For `τ < 0` (still appearing), the level is the value at τ = 0.
- **`warnColor(value)`:** green `#22c55e` below 70, amber `#f5a524` below 90, red `#ef4444` from 90.
- **`parseLevel(value)` → MeterLevel or an error message.** Shared by the scene reader and the Properties panel. It accepts:
  - a constant: `72`, `"72%"`;
  - smooth: `"0% -> 90%"` or `"0% -> 90% 4s"` (the `%` signs are optional);
  - steps: a list of `"1s 20%"` strings or `[1, 20]` pairs.
  - The error message reads `use a level like 0% -> 90%, 0% -> 90% 4s, 72%, or steps like [1s 20%, 3s 55%]`, plus the specific fault (outside 0–100, times not increasing, more than 20 steps).
- **`levelText(level)`** is the inverse:
  - a smooth level with `from == to` and no `over` → `"72%"`;
  - smooth → `"0% -> 90%"`, plus `" 4s"` when `over` is set;
  - steps → `["1s 20%", "3s 55%"]`.

## 6. Drawing a meter (`describeMeter` in `src/render/describe.ts`)

The local box is `0..w × 0..h`.

- **Horizontal** (w ≥ h):
  - The header row is `label.fontSize · 1.25` tall, shown when there's a label or a percentage. The label is left-aligned and the percentage right-aligned (weight 600), both in the label colour.
  - The track starts 12 px below the header: `y = header + 12`, height `h − y` (at least 8), with `cornerRadius = height / 2`.
  - The bar is inset 4 px inside the track and is `(w − 8) · level / 100` wide. Its corner radius is `min(barHeight / 2, barWidth / 2)`, so it stays a capsule. Nothing is drawn below 0.5 px.
- **Vertical** (h > w): the label is centred on the first header row, the percentage centred on the second (each row only when shown), and the bar fills the track from the bottom up.
- **Colour:** the bar is `warnColor(level)` when `warn` is set, otherwise `meter.color`.
- **Text:** the percentage is `Math.round(level) + '%'`.

## 7. Editor

- **Shapes panel:** a "Meter" button (icon `gauge`). It adds a meter and supports drag-and-drop like the other shapes.
- **Properties for a meter:**
  - Layout, as for boxes.
  - Style: Track (fill), Border, Border W and Bar colour.
  - A **Meter** section:
    - Label (text, empty = none) and Size;
    - Level (Smooth / Steps):
      - Smooth shows From %, To % and Over s (empty = the whole time on screen);
      - Steps shows a text field like `1s 20%, 3s 55%`, checked with `parseLevel` when it loses focus; an invalid entry shows the message and keeps the old value.
    - Warning colours and Show % checkboxes.
- **Properties for lines and arrows:** the Arrow/Line section gains Flow (dots, 0 = off), plus Speed and Dot colour when the flow is on.
- **Canvas:** meters are ordinary placed items. They can be moved and resized, take hover dots and arrows, and act as routing obstacles. No new canvas gestures.

## 8. Scene code

```yaml
- arrow: user1 -> server
  flow: 8               # about 8 dots on the arrow at once (1–50), arriving unevenly
  flowSpeed: 300        # pixels per second, default 360
  flowColor: "#f5a524"  # default the accent
- id: ram
  meter: RAM            # label ("" for none)
  size: [560, 96]
  level: 0% -> 90%      # or 0% -> 90% 4s, or 72%, or [1s 20%, 3s 55%, 5s 95%]
  warn: true
  percent: false
  color: "#38bdf8"      # bar colour (warn overrides it)
```

- **Keys:**
  - Lines and arrows accept `flow` (integer 0–50; 0 means none), `flowSpeed` (40–2000) and `flowColor`. `flowSpeed` or `flowColor` without `flow` is a problem: "flowSpeed only works with flow".
  - Meters accept: `meter`, the common keys, the placement keys, `size`, `fill`, `border`, `borderWidth`, `color`, `fontSize`, `level`, `warn` and `percent`.
  - `color` on a meter is the **bar** colour, unlike boxes, where it colours the label text.
- **Problems:** `level` errors use `parseLevel`'s message. `warn` and `percent` take true or false.
- **Writing scene code back:**
  - The serializer writes `flow`, `flowSpeed` and `flowColor` only when set and not at their defaults.
  - For meters it writes the label, `at`, `size` (when not 560×96), `fill` / `border` / `borderWidth` / `color` (when not default), `fontSize` (when not 28), `level` (always), `warn: true` (when on) and `percent: false` (when off).
- **Compare and patch:** both cover flow and meter fields. A canvas edit touches only its own key and keeps comments elsewhere.
- **Docs and AI support:** the guide gets a "Flowing arrows" subsection, a "Meters" section and a writing rule. The JSON Schema, the Claude skill (via `npm run sync:skill`) and a new `examples/traffic.scene.yaml` are added: three users fan in to a server, each arrow flowing; a RAM meter fills with warning colours and an "overloaded" pill appears.

## 9. Testing

- **Unit tests:**
  - flow: the same seed gives the same dots; gaps are uneven; the average count is near `dots`; positions follow the path; fading near the ends; nothing before τ = 0 or on empty or short paths; dots never overlap.
  - `age` in `resolveItem`.
  - meter: `levelAt` (smooth, `over`, steps, the implicit 0, before appearing, holding after the end), `warnColor` thresholds, and `parseLevel` / `levelText` round trips and errors.
  - drawing: flow dots and their order in `describeLink`; `describeMeter` horizontal, vertical, level 0 and 100, warn colours, percentage text, hidden header.
  - persistence of meters and flows.
  - scene read, resolve, serialize, compare and patch for every new key.
  - schema and examples consistency.
- **End to end** (`e2e/flow.e2e.mjs`):
  - paste a scene with a flowing arrow and a warning meter;
  - check amber dot pixels along the arrow, and the meter green early and red late;
  - set Flow in Properties and check the code;
  - export an MP4 and find dot pixels in a frame.

## 10. Out of scope

- Evenly spaced dots, dots flowing both ways, and per-dot labels or colours.
- Boxes that fill up.
- Segmented meters, circular gauges, and levels driven by other items (for example, counting arriving dots).
