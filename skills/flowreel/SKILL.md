---
name: flowreel
description: Use when asked to write, edit or fix Flowreel scene code (YAML, .scene.yaml), or to make a motion graphic, explainer animation, reel or video of a technical idea in Flowreel, including stories told in steps with captions, items that move along arrows or to new places, connected arrows with flowing dots, Lucide icons, meters, loops, glow highlights and spotlights, background patterns, and voiceover, music or sound effects. Icons must come from the Icon names list and sounds from the Sound names list at the end.
---

# Scene code reference

Scene code describes one animated scene for the Flowreel: what is on the canvas, where
it sits, and when it animates in and out, and the sounds that go with it. It is YAML (the same structure written as JSON works too).
The editor turns it into the canvas and the timeline, keeps it in sync while you edit, and exports
the scene as an MP4 video with its sound.

## A complete example

```yaml
# How an index speeds up a lookup
version: 1
name: Index lookup
canvas:
  size: 9:16
  background: "#0b0b0c"
  length: 8
defaults:
  in: fade 0.5s
  out: fade 0.4s
items:
  - id: title
    text: Without an index…
    fontSize: 72
    at: [540, 360]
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
    label: reads every row
    in: draw 0.6s
```

## Canvas and coordinates

| Key | Value | Default |
|---|---|---|
| `canvas.size` | `9:16` (1080×1920), `16:9` (1920×1080), `1:1` (1080×1080), `4:5` (1080×1350), `WIDTHxHEIGHT`, or `[width, height]` | `9:16` |
| `canvas.background` | color | `"#0b0b0c"` |
| `canvas.pattern` | a background pattern: a type name, `none`, or a mapping (see [Background patterns](#background-patterns)) | none |
| `canvas.length` | video length in seconds, 1–120 | `10`; with `steps:`, the steps' total |
| `canvas.captions` | how step captions look: `at`, `fontSize`, `color`, `pill` (see [Steps](#steps)) | 200 px above the bottom, centred |
| `sounds` | sounds on the timeline: a list (see [Sounds](#sounds)) | none |
| `steps` | a story told step by step: a list (see [Steps](#steps)) | none |
| `name` | project name | `Untitled` |
| `version` | always `1` | `1` |

Coordinates are canvas pixels. `[0, 0]` is the top-left corner, x grows to the right and y grows
downwards. The centre of a 9:16 canvas is `[540, 960]`.

## Background patterns

A faint pattern over the background colour, behind every item, for the whole video. Write a type
name for its defaults, or a mapping with a `type` and any of the settings below.

```yaml
canvas:
  size: 9:16
  pattern: dots
```

```yaml
canvas:
  size: 9:16
  pattern:
    type: grid
    major: 4          # a brighter line every 4 cells
    fade: center      # visible in the middle, fading toward the edges
    motion: drift     # scrolls slowly, forever
    direction: up
    speed: 20
```

| Type | Look | Spacing | Size | Opacity |
|---|---|---|---|---|
| `grid` | graph paper; `major: N` adds a brighter line every N cells | 64 | 1.5 | 0.08 |
| `dots` | a dot matrix (`size` is the dot radius) | 32 | 2.5 | 0.18 |
| `lines` | stripes at `angle` degrees: 45 (default) rises to the right, 0 is horizontal, 90 vertical | 24 | 1.5 | 0.06 |
| `plus` | small + marks, a blueprint look | 64 | 2 | 0.18 |
| `isometric` | a triangle grid | 64 | 1.5 | 0.07 |
| `hexagons` | a honeycomb | 48 | 1.5 | 0.08 |
| `rings` | circles around the centre, like radar | 96 | 1.5 | 0.08 |

| Key | Value | Default |
|---|---|---|
| `type` | one of the types above (required in a mapping) | |
| `color` | color | `"#ffffff"` |
| `opacity` | 0–1 | per type |
| `spacing` | pixels between lines, dots or marks, 16–400 | per type |
| `size` | line width (dot radius for `dots`), 0.5–20 | per type |
| `major` | `grid` only: a brighter line every N cells, whole number 0–20 (0 = none) | `0` |
| `angle` | `lines` only: degrees, 0–180 | `45` |
| `fade` | `none`, `center` (keep the middle, fade toward the edges), `top` or `bottom` (keep that edge) | `none` |
| `motion` | `none`, `drift`, `breathe`, `wave` or `sweep` | `none` |
| `direction` | `drift` and `sweep`: `up`, `down`, `left`, `right`, `up-left`, `up-right`, `down-left`, `down-right` | `up` (`down` for sweep) |
| `speed` | `drift` only: pixels per second, 1–500 | `24` |
| `every` | `breathe`, `wave` and `sweep`: seconds per cycle, 0.5–60 | `4` (`3` for wave) |
| `strength` | `breathe`, `wave` and `sweep`: how much brighter, 0.1–5 | `1` |

Motions repeat for the whole video:

- `drift`: the pattern scrolls in `direction` at `speed`, seamlessly. `rings` drift outward from the centre.
- `breathe`: the whole pattern brightens and dims once every `every` seconds.
- `wave`: a bright ripple spreads from the centre every `every` seconds; dots and plus marks swell as it passes.
- `sweep`: a bright band crosses the canvas in `direction` every `every` seconds, like a scanner.

Settings that don't apply are refused (for example, `angle` only works with `type: lines`, and
`speed` only works with `motion: drift`).

## Items

Every entry under `items` has exactly one **kind** key:

| Kind | Example | Notes |
|---|---|---|
| `text` | `text: Relational means` | Sizes itself from its font. |
| `box` | `box: users table` | Rectangle with an optional centred label (`box: ""` for none). |
| `circle` | `circle: cache` | Circle or ellipse with an optional label. |
| `icon` | `icon: database` | One of Flowreel's Lucide icons: only names from the **Icon names** list at the end of the Flowreel skill (see "Choosing icons"). |
| `image` | `image: dashboard.png` | One of your pictures in My images (png, jpg, jpeg, webp, gif or svg), by its file name (lowercase, like `team-photo.png`). See [Images](#images). |
| `arrow` | `arrow: users -> db` | Joins two items and follows them (see "Lines and arrows"). `[[x1, y1], [x2, y2]]` draws between two points. |
| `line` | `line: users -> db` | Like `arrow`, without an arrowhead. |
| `meter` | `meter: RAM` | A labelled bar that fills up over time (see "Meters"); `meter: ""` for no label. |

- `id`: a name other items can refer to. Letters, digits, `_` and `-`; it must start with a letter
  or `_`. Give an id to every item that something else refers to. Items without one get `box1`,
  `text2`, `database1` and so on.
- `name`: the label shown in the editor's timeline (defaults to the id).

### Choosing icons

Flowreel has a fixed set of Lucide icons, listed in full under **Icon names** at the end of the
Flowreel skill (`skills/flowreel/SKILL.md`). Any other name is refused, even one you know from the
Lucide website or another icon set, so pick names from that list. Good picks for tech explainers:

| Topic | Icons |
|---|---|
| Servers and infrastructure | `server`, `server-cog`, `database`, `hard-drive`, `cpu`, `memory-stick`, `cloud`, `container`, `boxes`, `network`, `router` |
| Traffic and scale | `users`, `user`, `globe`, `split`, `merge`, `shuffle`, `scale`, `gauge`, `activity`, `zap` |
| Code and data | `code`, `braces`, `terminal`, `table`, `file`, `folder`, `layers`, `workflow`, `git-branch`, `package`, `webhook` |
| Security | `lock`, `key-round`, `shield`, `shield-check` |
| Status | `check`, `x`, `circle-check`, `circle-x`, `triangle-alert`, `ban`, `clock`, `timer`, `loader-circle`, `refresh-cw`, `rocket`, `bug` |
| Messages and devices | `message-square`, `mail`, `bell`, `send`, `inbox`, `smartphone`, `monitor`, `laptop`, `wifi` |

Some ideas have no icon of their own. Use these instead:
- a load balancer: `network` or `split`;
- a queue: `list-ordered`;
- a cache: `database-zap`;
- an API: `webhook` or `braces`;
- uploads and downloads: `cloud-upload` and `cloud-download`;
- a named product (Kafka, Redis, Postgres): the closest generic icon, with the product name in a
  `box` label or a `text` item.

## Images

An image shows one of your own pictures: a logo, a screenshot, an avatar, a GIF. The picture lives in My images
on your device (Add → Images: upload, drop a file on the canvas, or paste one), and scene code names it by its
file name. The name is the one My images shows: lowercase letters, digits, `-` and `_`, with its extension, like
`team-photo.png` (Flowreel renames uploads to fit). It works like a box: placement, `size`, timing, animations, moves, steps, glow and loops all apply.

```yaml
- id: shot
  image: dashboard.png     # a file in My images
  size: [800, 500]         # default: the picture's own shape, fitted within 600×600
  fit: cover               # cover fills the frame and crops (default); contain shows the whole picture
  radius: 24               # rounded corners
  border: "#2c2c31"
  borderWidth: 2
  zoom: in                 # a slow zoom over its time on screen: in or out, optionally "in 30%" (default 15%)
  pan: left                # a slow pan toward that edge of the picture: left, right, up or down
- id: me
  image: avatar.jpg
  size: 220                # one number: a circle needs a square
  shape: circle            # cuts the picture to a circle
- id: party
  image: confetti.gif      # a GIF plays at its own speed, looping, from when it appears
```

| Key | Meaning |
|---|---|
| `image` | the picture's file name in My images |
| `size` | the frame, `[width, height]` or one number; default the picture's own shape, longest side 600 |
| `fit` | `cover` (fill the frame, crop the rest; default) or `contain` (the whole picture, centred) |
| `shape` | `rect` (default) or `circle` (give it one `size`) |
| `radius` | rounded corners (default 0) |
| `fill` | a colour behind the picture (shows around a `contain` picture and through transparent pixels; default none) |
| `border`, `borderWidth` | an outline on top of the picture (default none) |
| `zoom` | `in` or `out`, with an optional amount from 1% to 100% (`in 30%`); default 15% |
| `pan` | `left`, `right`, `up` or `down`: the view travels across the picture to that edge |

- Name a picture only when the person gave you the file; you can't invent pictures. When you know the picture's
  shape, give the frame that shape with `size` (a 1920×1080 screenshot: `size: [800, 450]`).
- A picture that isn't on the device shows as a dashed placeholder in the editor and is left out of the video.
- Moves can change an image's `fill` and `border` (and place, size, turn and fade it, like any item).
- `zoom` and `pan` run over the whole time the image is on screen; a pan without a zoom looks through a window
  15% smaller than the picture.

## Placing items

- `at: [x, y]` places the item's **centre**.
- Or place it next to another item with `below`, `above`, `leftOf` or `rightOf`, naming that item's
  id, plus `gap` (pixels between the two edges, default 24). The item is centred on the other axis.
- With neither, the item sits in the centre of the canvas.
- `size: [width, height]`, or one number for a square, works for box, circle, icon and image. The
  defaults are box 360×200, circle 220×220 and icon 160×160; an image takes its picture's shape, fitted within
  600×600 (see [Images](#images)). Text sizes itself.
- `rotate` (degrees, clockwise) and `opacity` (0–1).
- Lines and arrows are placed by what they connect (or by their points), never with `at`.

## Style

| Key | Applies to | Meaning |
|---|---|---|
| `color` | text, box and circle labels, icon, line, arrow, meter | text color, stroke color for icons and lines, or the bar color of a meter |
| `fontSize` | text, labels | default 64 for text, 36 for labels, 28 for line and meter labels |
| `fontWeight` | text, labels | `regular`, `medium`, `semibold`, `bold` (or 400–700); default semibold for text, medium for labels |
| `align` | text, labels | `left`, `center`, `right` |
| `pill` | text | `true` (default pill color) or a color: a rounded highlight behind the text |
| `pillPadding` | text | default 16 |
| `fill` | box, circle, meter | fill color (a meter's track), `none` for transparent; default `"#161618"` |
| `border`, `borderWidth` | box, circle, meter | outline color and width; default `"#2c2c31"`, 2 |
| `radius` | box | corner radius (default 16; half the height makes a capsule) |
| `thickness` | icon, line, arrow | stroke width (icons 1.5, lines 4) |
| `route` | line, arrow | `elbow` (rounded right angles), `curve` or `straight` |

Colors are `"#rgb"`, `"#rrggbb"` or `none`. Always quote hex colors in YAML: an unquoted `#` starts
a comment.

Quote text that contains `: ` or ` #`, or that starts with one of `- [ { * & ! | > ' " % @`:
`text: "Step 1: hash the key"`, `text: "Top #1 database"`. Without quotes, `: ` breaks the line and
` #` silently cuts the text short. Inside a one-line `{ … }` item or a `[ … ]` list, also quote text that
contains a comma: `{ id: win, text: "Faster, safer releases" }`; unquoted, the comma ends the text.

## Lines and arrows

```yaml
- arrow: users -> db                # attached to both items; the best sides are picked automatically
- arrow: users.bottom -> db.top     # leave users from its bottom, enter db from its top
- arrow: users -> [600, 900]        # one free end at a point
- arrow: "[100, 1700] -> db"        # quote the value when it starts with [
- line: [[100, 200], [400, 200]]    # two free points
```

- Attached ends follow their items when they move, and elbow routes go around other items.
- `route`: `elbow` (rounded right angles; the default when an end is attached), `curve`, or
  `straight` (the default between two free points).
- `heads`: `end` (the default for arrows), `start`, `both` or `none`. Lines have no heads unless
  you set `heads`.
- `dash: true` draws a dashed line.
- `label: HTTPS request` puts text in the middle of the line, in the line's colour. `fontSize` sets
  its size (default 28).
- Lines and arrows connect boxes, circles, text, icons and meters, not other lines.

### Flowing arrows

```yaml
- arrow: user1 -> server
  flow: 8               # about 8 dots on the arrow at once, arriving unevenly like real requests
  flowSpeed: 300        # pixels per second (default 360)
  flowColor: "#f5a524"  # default the accent
```

- Dots travel from the arrow's start to its end once it has drawn in, fading in and out at the
  ends. More dots means busier traffic; several flowing arrows into one item read as many users.
- `flow` is a whole number from 1 to 50 (`0` for none). The pattern is fixed per arrow, so the editor
  and the video always match.

## Meters

```yaml
- id: ram
  meter: RAM            # the label ("" for none)
  size: [560, 96]       # wider than tall fills left to right; taller than wide fills from the bottom
  below: server
  level: 0% -> 90%      # smooth, while it is on screen
  warn: true            # green, then amber from 70%, then red from 90%
```

- `level`:
  - `72%` stays put;
  - `0% -> 90%` fills while the meter is on screen;
  - `0% -> 90% 4s` fills over 4 s once it has appeared;
  - `[1s 20%, 3s 55%, 5s 95%]` reaches each value at that time, easing in between. Times count from
    when the meter has appeared, and it starts empty unless a step is at `0s`.

  Levels are 0–100 %, and up to 20 steps. Without `level`, a meter fills from 0% to 100%.
- `percent: false` hides the live percentage.
- `color` sets the bar color (`warn` overrides it). `fill` and `border` style the track. `fontSize`
  sizes the label.

## Timing

- `time: 0.5 - 3` means visible from 0.5 s until 3 s. `time: 0.5` (or `"0.5 -"`) means from 0.5 s
  until the end.
- `after: <id>` starts when that item has **finished appearing** (its start plus its in-animation).
- `with: <id>` starts at the same moment as that item.
- `delay: 0.3` adds seconds after `after`/`with` (or from 0 when neither is used).
- `duration: 2` keeps the item visible for 2 seconds (instead of giving an end time).
- With no end, an item stays until the end of the video.
- Don't combine `time` with `after`, `with` or `delay`, or an end time with `duration`.

## Animations

`in:` (entrance) and `out:` (exit) are written as `type [duration] [easing]`:

```yaml
in: fade              # 0.5 s, easeOut
in: slideUp 0.6s
in: pop 0.5s back     # overshoots, then settles
out: fade 300ms
```

| Type | in | out | Notes |
|---|---|---|---|
| `none` | ✓ | ✓ | appears or disappears instantly |
| `fade` | ✓ | ✓ | |
| `slideUp`, `slideDown`, `slideLeft`, `slideRight` | ✓ | ✓ | moves 60 px while fading |
| `pop` | ✓ | ✓ | scales from 0.6 while fading |
| `typewriter` | ✓ | | text only |
| `draw` | ✓ | | lines and arrows only |

Easings are `linear`, `easeIn`, `easeOut` (default), `easeInOut`, `back` and `spring`. Every item fades in and
out by default; lines and arrows `draw` in. A top-level `defaults:` block with `in:` and/or `out:`
changes this for every item that doesn't set its own (where the type fits the item).

## Loops

A loop is a continuous animation that repeats while the item is on screen. Loops work on boxes,
circles, text, icons and meters.

```yaml
- id: server
  box: Server
  loop: pulse           # pulse, ping, shake, blink, bounce, float or spin; optionally a length: pulse 0.4s
  every: 1.2s           # one cycle every 1.2 s (each type has a default)
  repeat: 3             # how many times; forever (the default) runs until the item leaves
  start: 2s             # after it appears; or an item id: start: overloaded, or "overloaded 0.5s"
  strength: 1.5         # bigger or smaller movement (0.1–5)
- id: db
  icon: database
  loop: ping
  on: arrivals          # one cycle each time a flow dot reaches it (instead of every)
  loopColor: "#38bdf8"  # ping ring colour
```

| Loop | One cycle | Length / every |
|---|---|---|
| `pulse` | swells about 10% and settles | 0.5s / 1.2s |
| `ping` | a ring grows out of the outline and fades | 1s / 1.5s |
| `shake` | quick side-to-side jitter | 0.5s / 1.5s |
| `blink` | dims almost out and back | 0.8s / 1.6s |
| `bounce` | hops up and lands | 0.6s / 1.2s |
| `float` | drifts gently up and down, seamlessly | 2.4s / 2.4s |
| `spin` | one full turn, seamlessly | 1.6s / 1.6s |

- `on: arrivals` makes the item react to traffic. Each dot on a flowing arrow that ends at it starts
  a cycle. Under heavy traffic a pulse stays swollen and pings ripple. `repeat` then counts dots.
- `start: overloaded` begins the loop when the item `overloaded` appears; with a step id (`start: cache`), when
  that step starts.
- `every`, `repeat`, `start`, `on`, `strength` and `loopColor` only work together with `loop`. Lines
  and arrows don't loop.

## Glow and spotlight

A glow lights an item up while the story talks about it: a soft halo in the glow colour that fades
in and out. Every item can glow, lines and arrows included (the glow follows the path).

```yaml
- id: beat2
  text: "2 · the API checks the cache"
  time: 3 - 5
- id: api
  box: API server
  glow: beat2           # glows while beat2 is on screen
- id: cache
  circle: cache
  glow: [3s - 4s, 7s]   # from 3 s to 4 s, and from 7 s until it leaves
  glowColor: "#38bdf8"  # default the accent
  glowStrength: 1.5     # how far the halo spreads (0.1–5)
  breathe: true         # slowly brightens and dims
  focus: true           # spotlight: everything else dims while it glows
```

- `glow` takes:
  - `true` (the whole time on screen);
  - a time like `3s` (from then until the item leaves);
  - a range like `3s - 5s`;
  - an item id (while that item is on screen), or a step id (while that step plays);
  - a list of up to 20 times, ranges and ids.

  Times are video time, like `time:`. Windows outside the item's own time never show.
- `focus: true` dims every other item and the background pattern to about a third while the glow is
  on. The glowing item stays bright, and so does the item its window follows (the caption that
  explains it). Give anything else that must stay readable its own `focus` glow.
- `glowColor`, `glowStrength`, `breathe` and `focus` only work together with `glow`.

## Moves

A move changes a placed item over time: it goes to a new place, or travels along a line or arrow, and it can
grow or shrink, turn, fade and change colour on the way. Boxes, circles, text, icons and meters can move.

```yaml
- id: packet
  icon: mail
  size: 90
  at: [540, 640]
  time: 2 - 8
  moves:
    - time: 2 - 3.2         # video time, like time:; "2" alone means 0.6 s from 2 s
      along: req1           # travels along the arrow req1, start to end
    - time: 3.4 - 4.6
      along: req2
    - time: 5 - 6.2
      along: req2 back      # end to start: the answer comes back
- id: cache
  box: Cache
  at: [1300, 1200]          # starts off the canvas
  moves:
    - time: 8.5 - 9.5
      to: [860, 1200]       # where its centre goes, like at:
      ease: spring          # overshoots a little and settles
- id: db
  box: Database
  moves:
    - time: 9 - 9.4
      scale: 1.1
      fill: "#7f1d1d"
      border: "#ef4444"
```

| Key | Meaning |
|---|---|
| `time` | when it runs: `2 - 3.5`, or `2` for 0.6 s from 2 s. Video time, like `time:` |
| `to` | `[x, y]`: where its centre goes |
| `along` | a line or arrow id: the item travels its path from start to end; with `back` after the id (`req1 back`) it goes from end to start |
| `turn` | `true`: the item faces the way it travels (with `along` only); its own `rotate` sets which way is forward |
| `scale` | its size, 1 = its own (0.05–20) |
| `rotate` | degrees, like the item's `rotate` |
| `opacity` | 0–1 |
| `fill`, `border`, `color` | colours, meaning what they mean in Style for the kind (below) |
| `ease` | `linear`, `easeIn`, `easeOut`, `easeInOut` (default), `back` or `spring` |

| Kind | Colours a move can change |
|---|---|
| box, circle | `fill`, `border`, `color` (the label) |
| text | `color` |
| icon | `color` |
| image | `fill`, `border` |
| meter | `fill` (the track), `border`, `color` (the bar) |

- Every value a move sets holds afterwards, until a later move changes it. Before its first move the item is
  where `at` puts it.
- A move needs at least one of `to`, `along`, `scale`, `rotate`, `opacity`, `fill`, `border` and `color`. `to`
  and `along` don't go together, and `rotate` doesn't go with `turn: true`.
- An item's moves can't overlap in time.
- With `along`, the item jumps to the start of the line when the move begins, and rests at its end afterwards.
  Give a packet the same start time as its first move, so it appears on the line.
- An item can't travel along a line attached to itself. Lines and arrows don't take moves; they follow the
  items they connect, so moving a box moves its arrows too.

### Choosing moves

- **A request, message or packet** going from one service to the next: a small icon (`mail`, `file-text`,
  `key-round`, `package`) with one `along` move per hop, and `back` for the answer. Leave 0.2 s or more between
  hops so each one reads.
- **Rearranging a diagram** (making room, adding a cache or a replica): `to` with the default `easeInOut`,
  0.6–1 s, while a caption explains it.
- **Emphasis:** a short `scale: 1.1` to `1.2`, or a colour change (red for overload, green for a hit), over
  0.3–0.5 s.
- **Flying in or out:** place the item off the canvas and give it a `to` move; `spring` or `back` lands with a
  little bounce.
- Prefer a few clear moves to many small ones.

## Steps

Steps tell a story beat by beat. Each step says only what changes: which items appear (`add`), which go
(`remove`), which move or restyle (`move`), and a caption (`say`). Flowreel times the steps one after another
and plays the changes, so you don't give the items a `time:`.

```yaml
canvas:
  size: 9:16
  captions: { at: [540, 1720], fontSize: 40, color: "#f4f4f5", pill: false }   # optional
items:
  # No time: on these items, the steps time them.
  - { id: client, icon: user, at: [540, 420] }
  - { id: server, box: Server, at: [540, 900] }
  - { id: req, arrow: "client.bottom -> server.top" }
  - { id: lb, box: Load balancer, at: [540, 700] }
  - { id: server2, box: Server 2, at: [800, 1100] }
  - { id: cacheBox, circle: Cache, size: 170, at: [540, 1400] }
  - { id: toCache, arrow: "server.bottom -> cacheBox.top" }
steps:
  - say: One server                 # the caption
    add: [client, server, req]      # a list, or one id
  - say: Add a load balancer
    hold: 4                         # seconds (default 3)
    add: [lb, server2]
    move:
      server: [300, 1200]           # a place, or a mapping of move keys:
      lb: { scale: 1.1, fill: "#1e3a5f" }   # to, along, turn, scale, rotate, opacity, fill, border, color
  - id: cache                       # optional id (default step1, step2, …)
    say: Cache the hot reads
    add: [cacheBox, toCache]
    remove: [server2]
    transition: 1                   # seconds the changes take (default 0.8)
    ease: spring                    # default easeInOut
    time: 12                        # optional: pin the start
```

| Key | Meaning |
|---|---|
| `say` | the caption shown while the step plays: one short line, about 40 characters (captions don't wrap); optional, a step without one shows no caption |
| `add` | an item id or a list of ids that appear in this step |
| `remove` | an item id or a list of ids that go away in this step |
| `move` | a mapping from an item id to `[x, y]` (where it goes) or to move keys: `to`, `along`, `turn`, `scale`, `rotate`, `opacity`, `fill`, `border`, `color` (no `time`, no `ease`) |
| `hold` | seconds the step lasts, 0.2 or more (default 3) |
| `transition` | seconds the changes take, 0.1 or more (default 0.8) |
| `ease` | how the changes move: `linear`, `easeIn`, `easeOut`, `easeInOut` (default), `back` or `spring` |
| `time` | pin the start to a video time (not before the previous step starts) |
| `id` | a name other things can refer to (default `step1`, `step2`, …); it can't repeat an item or sound id |

The `captions` key under `canvas` styles the captions: `at` (where the middle of the caption goes; default
centred, 200 px above the bottom), `fontSize` (default 40), `color` and `pill` (`true` puts it on a rounded
background).

How steps play:

- The first step starts at 0 s, and each next one when the previous one's `hold` ends (or at its own `time`).
  A step lasts until the next one starts; the last one lasts until the video ends.
- A step's changes play over its first `transition` seconds, then the scene holds still. Its caption fades in
  and out over the whole step.
- An item a step adds plays its `in:` animation when that step starts, and its `out:` when a later step
  removes it; an item no step removes stays to the end. Its `sound:` and `soundOut:` play at those moments, so
  a sound on an item is how a step makes a sound.
- Items no step mentions keep their own timing: with no `time:` they stay the whole video (a title), and with
  `time:`, `after:` or `with:` they come and go as in a scene without steps. Use one for something that shows
  for only part of a step.
- A line or arrow that no step mentions joins by itself once both its ends are on screen, and leaves when
  either end leaves. To control one yourself, `add` it in a step (and `remove` it in a later one).
- Without `canvas.length`, the video ends when the last step's `hold` ends; a longer `length` is kept, and a
  shorter one grows to fit the steps.

Rules:

- An item is added once, and removed once, in a later step than the one that adds it.
- `move` and `remove` only name items that a step adds. `move` works from the step that adds the item (added
  and moved in the same step, it appears and moves at once); `remove` works from the next step on.
- An item can't change in the step that removes it. To shrink or fade it away, give it an `out:` (`out: pop
  0.6s` shrinks while fading), or change it in one step and remove it in the next.
- An item that steps add takes no `time`, `after`, `with`, `delay` or `duration`: the steps time it. Give it
  an `at:` (or `below`, `rightOf`, …) for where it first appears. `below`, `rightOf` and the others measure
  from where the other item first appears, not from where a step moves it.
- An item that steps add can also have its own `moves:` (in video time), as long as they don't overlap a
  step's change on it (from the step's start until its `transition` ends).
- `glow: cache` lights an item while the step `cache` plays (a list of step ids lights it in each), and a loop
  with `start: cache` starts when that step starts (give it a `repeat`, or it runs until the item leaves).
- `after:` or `with:` an item that steps add follows that item's step.
- Steps without an `id` are `step1`, `step2`, … by position, skipping ids already in use. Give a step its own
  `id` when anything refers to it, and don't name items `step1`, `step2`, ….
- Quote a `say` that contains `: ` or ` #`, like any text. Keep it to one line of about 40 characters:
  captions don't wrap, so a long one runs off the sides of the video.
- Use up to 60 steps, and keep them within 120 seconds in all.

### Choosing steps

- **One beat per step**, with a `say` that tells the viewer what just changed. Holds of 2–3 s read well;
  give the first and last steps a little longer.
- **A packet hopping between services:** add a small icon in the first step it travels in, and give each
  step `move: { packet: { along: q1 } }`. The step's `transition` is how long the trip takes, and
  `along: q1 back` brings the answer back. See the fourth example below.
- **Flying in:** give the item an `at:` off the canvas, then `add` it and `move` it to its place in the same
  step, with `ease: spring` or `back`.
- **Making room:** `move` the items already there in the step that adds the newcomer.
- **Emphasis:** a `scale` of 1.1–1.2 or a colour change (red for trouble, green for success) in the step that
  talks about it, plus `glow: <step id>` on it.
- **Leaving:** `remove` it, and its `out:` plays. Lines joined to it leave with it.

## Sounds

A scene can have a voiceover, music and sound effects. Sounds on the timeline go in a top-level `sounds:` list (after
`canvas`, before `items`). A sound can also be attached to an item's moments, so it moves when the item does.

The built-in sound names are listed under "Sound names" at the end of the Flowreel skill (`skills/flowreel/SKILL.md`), and in `public/sounds/manifest.json`.

```yaml
canvas: { size: 9:16, length: 20 }
sounds:
  - voice: my-voiceover.m4a   # a file in My sounds (it has an extension)
    at: 0.5
  - music: music-calm         # built in (no extension)
    volume: 25%
items:
  - id: title
    text: How caching works
    sound: whoosh             # when it starts to appear
  - id: server
    box: Server
    at: [540, 900]
    loop: pulse
    on: arrivals
    loopSound: pop            # on every request that reaches it
```

### Sounds on the timeline

Each entry of `sounds:` has exactly one of these keys; its value is the sound.

| Key | Row | Plays |
|---|---|---|
| `voice` | Voice | once; music gets quieter while it plays |
| `music` | Music | loops to the end of the video, fades in and out, and gets quieter under the voice |
| `sound` | Effects | once |

A value with an extension (`intro.webm`, `song.mp3`) is a file in **My sounds**: the editor's uploads and recordings,
which stay on the device. Anything else is a built-in sound from the **Sound names** list. A file that isn't on this
device doesn't stop the scene; that sound stays silent until the file is added.

| Key | Value | Default |
|---|---|---|
| `id` | an id | `voice1`, `music1`, `sound1`, … in order |
| `at` | when it starts, in seconds (`7.5` or `7.5s`) | `0` |
| `trim` | seconds skipped at the start of the sound | `0` |
| `length` | seconds it plays (at least 0.05) | the whole sound; music: to the end of the video |
| `volume` | `30%` (up to `200%`), or a number from 0 to 2 | `100%`; music `30%` |
| `fade` | fade in and out, in seconds (0–10); or `fadeIn` and `fadeOut` | none; music: in 1 s, out 2 s |
| `loop` | music only: repeat to fill its length | `true` |
| `duck` | music only: get quieter (30%) while a voice plays | `true` |

### Sounds on items

| Key | Plays |
|---|---|
| `sound` | when the item starts to appear |
| `soundOut` | when it starts to leave |
| `loopSound` | at the start of each loop cycle (needs `loop`); with `on: arrivals`, once per arriving dot |

The value is a sound name, with an optional volume: `sound: whoosh 60%`. `typing` on text with `in: typewriter` ticks
once per letter as it types (very fast typing ticks on fewer letters, at least 0.035 s apart); anywhere else it is a
short burst of key ticks. One item plays at most one sound every 0.12 s, and at most 24 item sounds play at once
(sounds on the timeline are never dropped).

### Choosing sounds

Use only names from the **Sound names** list. Pick by the moment:

| Moment | Sounds |
|---|---|
| Something flies or slides in (a title, a caption) | `whoosh`, `swoosh` |
| A box, card or icon appears | `pop`, `pop-2`, `pop-3` |
| A small step: a button press, a toggle, a list item | `click`, `click-2`, `tick`, `switch`, `toggle` |
| Typewriter text | `typing` |
| A message or notification arrives | `ding`, `notify`, `notify-2` |
| It worked: a correct answer, a cache hit, a pass | `chime`, `success`, `success-2` |
| It failed: an error, a rejected request, a crash | `error`, `error-2` |
| Something heavy or slow lands: a database call, a block, a wall | `thud`, `thud-2`, `impact`, `punch` |
| Data, electricity, speed, a glitch or a hack | `zap`, `zap-2`, `glitch`, `glitch-2` |
| A build-up before a reveal | `riser` (2 s), `riser-long` (4 s); start it so it ends at the reveal: `at` = reveal time − its length |
| Requests arriving (`loopSound` with `on: arrivals`) | `tick`, `pop-2` or `click-2`, at 40–70% |
| Opening or closing a reel | `jingle-intro`, `jingle-outro`; `jingle-short` for a quick sting, `jingle-win` for a win |
| Music under the whole video | `music-calm` (calm, best under a voice), `music-tech` (techno, tech topics), `music-upbeat` (energetic) |

Effects sound best at 60–100%, repeated ticks at 40–70%, and music at 20–35%.

### Music

Music is a `music:` entry in `sounds:`. There are several ways to use it:

- **One track under the whole video.** Write a built-in music name. It loops to the end of the video, fades in over 1 s
  and out over 2 s, plays at 30%, and gets quieter (to 30% of its volume) while a voice clip plays.
- **The creator's own track.** Write its file name from My sounds, like `music: my-song.mp3`. Use a file name only when
  the user gives you one; it stays silent until that file is added to My sounds.
- **A track per act.** Give the first track a `length` and start the next with `at`. Overlapping their fades makes a
  crossfade.
- **Play once instead of looping.** Write `loop: false`, for a track that has its own ending.
- **Start inside the track.** Use `trim` to skip a slow intro, for example `trim: 8s` to start at the drop.
- **Keep the music level under the voice.** Write `duck: false`.
- **A short sting rather than a bed.** A jingle is a `sound:` effect, not music: `sound: jingle-intro` at 0, and
  `sound: jingle-outro` just before the end.
- **No music.** Leave it out. A voiceover alone or effects alone are fine.

```yaml
# Music that changes between acts, with a jingle at each end
version: 1
name: Two acts
canvas: { size: 16:9, length: 40 }
sounds:
  - sound: jingle-intro        # a short sting to open
  - music: music-calm          # act 1: calm, under the explanation
    at: 1
    length: 18
    fadeOut: 3                 # fades out from 16 s to 19 s…
  - music: music-upbeat        # act 2: the music lifts for the demo
    at: 18
    volume: 25%
    fade: 2                    # …while this fades in from 18 s: a crossfade
  - sound: jingle-outro
    at: 38.5
items:
  - id: title
    text: How a CDN works
    fontSize: 72
    at: [960, 300]
    time: 0 - 18
    in: slideUp
    sound: whoosh
  - id: demo
    text: Let's see it fast
    fontSize: 72
    at: [960, 300]
    time: 19 - 40
    in: pop 0.5s back
    sound: success
```

## Rules for writing good scenes

1. For a story that builds a diagram step by step, use `steps:`: one step per beat, each with a short
   one-line `say:` caption (about 40 characters), adding, removing and moving items. Give the items an `at:`
   (where they first appear) but no `time:`. The fourth example below is a whole story in steps.
2. Output only the YAML scene, in one code block. Every id you refer to must exist. Quote text and `say`
   captions that contain `: ` or ` #`, and, inside `{ … }`, a comma.
3. Give short lowercase ids to items that `below`, `rightOf`, `after`, `with` or arrows refer to.
4. Keep text short: titles of 2–6 words at `fontSize` 64–80, labels of 1–3 words.
5. In a scene without steps, tell the story in beats: chain items with `after:` so they appear one after
   another. In-animations of 0.4–0.8 s feel right. (With `steps:`, the steps do the timing.)
6. Prefer `below`, `rightOf` and connected arrows over hand-computed coordinates. Keep everything
   inside the safe area: 9:16 x 60–1020, y 120–1800; 16:9 x 60–1860, y 60–1020; 1:1 x 60–1020, y 60–1020;
   4:5 x 60–1020, y 60–1290. With `steps:`, keep the band where captions sit clear (by default the bottom
   260 px: below y 1660 on 9:16, below y 820 on 16:9).
7. Highlight one keyword per title: put it in its own `pill: true` text item `below` or `rightOf` the
   title.
8. Fit `canvas.length` to the story (6–12 s per scene). Items without an end stay to the end. A scene
   with `steps:` takes its length from the steps when `length` is left out.
9. Use the dark palette: background `"#0b0b0c"`, cards `"#161618"` with border `"#2c2c31"`, text
   `"#f4f4f5"`, muted text `"#8a8a90"`, pill `"#2e2e33"`, accent `"#f5a524"`.
10. Connect related items with `arrow: a -> b` instead of drawing arrows by coordinates, and give arrows
   a short `label` saying what flows.
11. Show traffic with `flow` on arrows (more dots = busier), and resources filling up with a `meter`;
    use `warn: true` when it should read as pressure.
12. Make items react: `loop: pulse` with `on: arrivals` on whatever receives flowing arrows, `shake`
    with `start: <alert id>` for trouble, and `spin` for loading icons.
13. Set the mood with a faint background `pattern` (opacity 0.05–0.2): `grid` or `dots` with
    `fade: center` keeps the middle clear for the story; `motion: drift` at a slow `speed` adds life
    without distracting.
14. Highlight what the narration is about: give each beat a caption and `glow: <caption id>` on the
    component it explains. In a `steps:` story the caption is the step's `say:`, and `glow: <step id>`
    lights a part while that step is on. Save `focus: true` for the one moment that matters most.
15. Use sound the way an editor would: one sound per moment that matters, picked from the **Choosing sounds**
    table (`whoosh` or `swoosh` for things flying in, `pop` for boxes appearing, `typing` on typewriter text,
    `riser` ending at a reveal, `ding` or `chime` for a result, `error` for a failure). Add one music track under
    the whole video, or one per act, at 20–35%. Never put a sound on every item, and use a file name only when the
    user gave you one.
16. Use the person's pictures when they give them: a logo or screenshot as an `image` with `radius` and a thin
    `border`, a face as `shape: circle`, and a slow `zoom: in` on a big screenshot. Never name a picture they
    didn't give you.

## A second example

```yaml
# "Relational means SQL", in the style of a dark tech reel
version: 1
name: Relational means SQL
canvas:
  size: 9:16
  length: 6
items:
  - id: title
    text: Relational means
    fontSize: 72
    at: [540, 420]
    in: slideUp 0.6s
  - id: sql
    text: SQL
    fontSize: 72
    pill: true
    below: title
    gap: 16
    after: title
    in: pop 0.4s back
  - id: year
    text: "1970"
    fontSize: 220
    fontWeight: regular
    at: [540, 900]
    after: sql
    delay: 0.3
    in: fade 0.8s
  - id: caption
    text: the relational idea · since 1970
    fontSize: 32
    fontWeight: regular
    color: "#8a8a90"
    below: year
    with: year
    delay: 0.4
  - id: relational
    box: relational
    size: [260, 90]
    radius: 45
    at: [380, 1300]
    after: caption
    in: slideRight
  - id: sqlTag
    box: SQL
    size: [180, 90]
    radius: 45
    rightOf: relational
    gap: 120
    with: relational
    in: slideLeft
  - arrow: relational -> sqlTag
    after: sqlTag
    in: draw 0.4s
```

## A third example: traffic, a meter and loops

```yaml
# Many users hit one server: requests flow in and its memory fills until it is overloaded
version: 1
name: Server traffic
canvas:
  size: 9:16
  length: 11
defaults:
  out: fade 0.4s
items:
  - id: title
    text: Why servers run out of memory
    fontSize: 56
    at: [540, 190]
    in: slideUp
  - id: u1
    icon: user
    size: 110
    at: [220, 480]
    after: title
    in: pop 0.4s back
  - id: u2
    icon: user
    size: 110
    at: [540, 480]
    with: u1
    delay: 0.15
    in: pop 0.4s back
  - id: u3
    icon: user
    size: 110
    at: [860, 480]
    with: u1
    delay: 0.3
    in: pop 0.4s back
  - id: server
    box: Server
    size: [380, 150]
    at: [540, 1000]
    after: u3
    in: pop 0.5s back
    loop: pulse 0.35s    # pops each time a request arrives
    on: arrivals
  - arrow: u1 -> server.left
    flow: 2
    with: server
    in: draw 0.6s
  - arrow: u2 -> server
    flow: 3
    label: requests
    with: server
    in: draw 0.6s
  - arrow: u3 -> server.right
    flow: 2
    with: server
    in: draw 0.6s
  - id: ram
    meter: RAM
    size: [560, 96]
    below: server
    gap: 90
    level: [1s 25%, 3s 55%, 5s 80%, 6.5s 98%]
    warn: true
    with: server
    delay: 0.4
    loop: shake          # shakes when the server is overloaded
    every: 0.7s
    start: overloaded
    repeat: 3
  - id: overloaded
    text: overloaded
    fontSize: 44
    color: "#0b0b0c"
    pill: "#ef4444"
    below: ram
    gap: 80
    after: ram
    delay: 6.5
    in: pop 0.4s back
```

## A fourth example: a story in steps

A DNS lookup: a packet hops along the arrows, each server glows during the steps that talk to it, and the
answer lands next to the browser with a ding.

```yaml
version: 1
name: How DNS finds a site
canvas:
  size: 9:16
  pattern: { type: dots, opacity: 0.12, fade: center }
  captions: { pill: true }
items:
  - id: title                # no step mentions it, so it stays the whole video
    text: How DNS finds a site
    fontSize: 64
    at: [540, 220]
  - { id: browser, icon: app-window, size: 150, at: [540, 480] }
  - { id: resolver, box: Resolver, size: [340, 120], at: [540, 820], glow: ask }
  - { id: root, box: Root, size: [260, 110], at: [200, 1250], glow: [askRoot, rootSays] }
  - { id: tld, box: .com, size: [260, 110], at: [540, 1250], glow: [askCom, comSays] }
  - { id: auth, box: example.com, size: [260, 110], at: [880, 1250], glow: [askAuth, authSays] }
  # No step mentions the arrows: each joins once both its ends are on screen.
  - { id: q1, arrow: browser.bottom -> resolver.top }
  - { id: q2, arrow: resolver.left -> root.top }
  - { id: q3, arrow: resolver.bottom -> tld.top }
  - { id: q4, arrow: resolver.right -> auth.top }
  - { id: packet, icon: mail, size: 64, at: [540, 480] }
  - id: ip
    text: "93.184.216.34"
    pill: true
    fontSize: 36
    rightOf: browser
    gap: 30
    in: pop 0.5s back
    sound: ding              # plays when its step adds it
steps:
  - id: ask
    say: Your browser asks a resolver
    hold: 2.5
    transition: 1            # the packet's trip takes 1 s
    add: [browser, resolver, packet]
    move: { packet: { along: q1 } }
  - { id: askRoot, say: The resolver asks a root server, hold: 2, transition: 1, add: [root], move: { packet: { along: q2 } } }
  - { id: rootSays, say: "Root: ask the .com servers", hold: 2, transition: 1, move: { packet: { along: q2 back } } }
  - { id: askCom, say: Then it asks the .com servers, hold: 2, transition: 1, add: [tld], move: { packet: { along: q3 } } }
  - { id: comSays, say: ".com: ask example.com's server", hold: 2, transition: 1, move: { packet: { along: q3 back } } }
  - { id: askAuth, say: Then it asks example.com itself, hold: 2, transition: 1, add: [auth], move: { packet: { along: q4 } } }
  - { id: authSays, say: It answers 93.184.216.34, hold: 2, transition: 1, move: { packet: { along: q4 back } } }
  - { say: The browser gets the address, hold: 2, transition: 1, add: [ip], move: { packet: { along: q1 back } } }
  - say: Cached, so next time is instant
    hold: 2.5
    remove: [packet]
    move: { ip: { scale: 1.15, color: "#4ade80" } }
```

## Sound names

These are all 36 built-in sounds. The entries of `sounds:` and the item keys `sound`, `soundOut` and
`loopSound` take exactly one of them, or the name of a file in My sounds (it has an extension, like `intro.webm`).

**Whooshes**: `whoosh` (air rushing past: something flies in), `swoosh` (a quick, bright swipe)

**Pops**: `pop` (a soft pop: a box appears), `pop-2` (a rounded pluck: a dot lands), `pop-3` (a quick maximise pop: a card opens)

**Clicks and ticks**: `click` (a clean ui click), `click-2` (a softer ui click), `tick` (a tiny tick), `switch` (a switch flick), `toggle` (a toggle snapping on)

**Typing**: `typing` (key ticks, one per typed letter)

**Notifications**: `ding` (a single clear bell), `notify` (a short bong: something to notice), `notify-2` (a glassy chime: a new message)

**Success**: `chime` (two rising bell notes: done, correct), `success` (a bright confirmation: it worked), `success-2` (a rising power-up: level done)

**Errors**: `error` (a short error buzz), `error-2` (a longer error tone)

**Impacts**: `thud` (a soft heavy thud), `thud-2` (a second soft thud), `impact` (a light hit: something lands), `punch` (a punchy hit)

**Glitches**: `glitch` (a low random glitch), `glitch-2` (a phase-jump glitch), `zap` (a phaser zap), `zap-2` (a long electric zap)

**Risers**: `riser` (tension building for 2 s before a reveal), `riser-long` (a 4 s build-up)

**Jingles**: `jingle-intro` (a steel-drum jingle to open a reel), `jingle-outro` (a steel-drum jingle to close a reel), `jingle-win` (a bright 8-bit win jingle), `jingle-short` (a short pizzicato sting)

**Music**: `music-calm` (calm, dreamy ambient loop), `music-tech` (loopable techno for tech explainers), `music-upbeat` (upbeat loop with a driving chord progression)

## Icon names

These are all 1,870 icon names Flowreel has (Lucide 1.54.0). `icon:` takes exactly one of
them; any other name is refused, even if it exists on the Lucide website. Older Lucide names such as
`alert-triangle` or `home` are still accepted and become their current names (`triangle-alert`,
`house`), but write the names below.

**a**: a-arrow-down, a-arrow-up, a-large-small, accessibility, activity, ad, air-vent, airplay, alarm-clock, alarm-clock-check, alarm-clock-minus, alarm-clock-off, alarm-clock-plus, alarm-smoke, align-center-horizontal, align-center-vertical, align-end-horizontal, align-end-vertical, align-horizontal-distribute-center, align-horizontal-distribute-end, align-horizontal-distribute-start, align-horizontal-justify-center, align-horizontal-justify-end, align-horizontal-justify-start, align-horizontal-space-around, align-horizontal-space-between, align-start-horizontal, align-start-vertical, align-vertical-distribute-center, align-vertical-distribute-end, align-vertical-distribute-start, align-vertical-justify-center, align-vertical-justify-end, align-vertical-justify-start, align-vertical-space-around, align-vertical-space-between, ambulance, ampersand, ampersands, amphora, anchor, angle, antenna, anvil, aperture, app-window, app-window-mac, apple, archive, archive-restore, archive-x, armchair, armenian-dram, arrow-big-down, arrow-big-down-dash, arrow-big-left, arrow-big-left-dash, arrow-big-right, arrow-big-right-dash, arrow-big-up, arrow-big-up-dash, arrow-down, arrow-down-0-1, arrow-down-1-0, arrow-down-a-z, arrow-down-from-line, arrow-down-left, arrow-down-narrow-wide, arrow-down-right, arrow-down-to-dot, arrow-down-to-line, arrow-down-up, arrow-down-wide-narrow, arrow-down-z-a, arrow-left, arrow-left-from-line, arrow-left-right, arrow-left-to-line, arrow-right, arrow-right-from-line, arrow-right-left, arrow-right-to-line, arrow-up, arrow-up-0-1, arrow-up-1-0, arrow-up-a-z, arrow-up-down, arrow-up-from-dot, arrow-up-from-line, arrow-up-left, arrow-up-narrow-wide, arrow-up-right, arrow-up-to-line, arrow-up-wide-narrow, arrow-up-z-a, arrows-up-from-line, asterisk, astroid, at-sign, atom, audio-lines, audio-lines-off, audio-lines-x, audio-waveform, award, axe, axis-3d

**b**: baby, backpack, badge, badge-alert, badge-cent, badge-check, badge-dollar-sign, badge-euro, badge-indian-rupee, badge-info, badge-japanese-yen, badge-minus, badge-percent, badge-plus, badge-pound-sterling, badge-question-mark, badge-russian-ruble, badge-swiss-franc, badge-turkish-lira, badge-x, baggage-claim, balloon, ban, banana, bandage, bangladeshi-taka, banknote, banknote-arrow-down, banknote-arrow-up, banknote-check, banknote-x, barcode, barrel, baseline, bath, battery, battery-charging, battery-full, battery-low, battery-medium, battery-plus, battery-warning, beaker, bean, bean-off, bed, bed-double, bed-single, beef, beef-off, beer, beer-off, bell, bell-check, bell-dot, bell-electric, bell-minus, bell-off, bell-plus, bell-ring, between-horizontal-end, between-horizontal-start, between-vertical-end, between-vertical-start, biceps-flexed, bike, binary, binoculars, biohazard, bird, birdhouse, bitcoin, blend, blender, blinds, blocks, bluetooth, bluetooth-connected, bluetooth-off, bluetooth-searching, bold, bolt, bomb, bone, bone-fracture, book, book-a, book-alert, book-audio, book-bookmark, book-check, book-copy, book-dashed, book-down, book-headphones, book-heart, book-image, book-key, book-lock, book-minus, book-open, book-open-check, book-open-text, book-plus, book-search, book-text, book-type, book-up, book-up-2, book-user, book-x, bookmark, bookmark-check, bookmark-minus, bookmark-off, bookmark-plus, bookmark-x, boom-box, bot, bot-message-square, bot-off, bottle-wine, bow-arrow, box, boxes, braces, brackets, brain, brain-circuit, brain-cog, brick-wall, brick-wall-fire, brick-wall-shield, bridge, briefcase, briefcase-business, briefcase-conveyor-belt, briefcase-medical, briefcase-plus, bring-to-front, broccoli, broom, broom-sparkles, brush, brush-cleaning, bubbles, bug, bug-off, bug-play, building, building-complex, building-complex-plus, bus, bus-front

**c**: cable, cable-car, cake, cake-slice, calculator, calendar, calendar-1, calendar-arrow-down, calendar-arrow-up, calendar-check, calendar-check-2, calendar-chevrons-right, calendar-clock, calendar-cog, calendar-days, calendar-fold, calendar-heart, calendar-minus, calendar-minus-2, calendar-off, calendar-plus, calendar-plus-2, calendar-range, calendar-search, calendar-sync, calendar-x, calendar-x-2, calendars, camera, camera-off, can, can-soda, candy, candy-cane, candy-off, cannabis, cannabis-off, captions, captions-off, car, car-battery, car-front, car-taxi-front, caravan, card-sim, carrot, carton, carton-off, case-lower, case-sensitive, case-upper, cassette-tape, cast, castle, cat, cctv, cctv-off, chart-area, chart-bar, chart-bar-big, chart-bar-decreasing, chart-bar-increasing, chart-bar-stacked, chart-candlestick, chart-column, chart-column-big, chart-column-decreasing, chart-column-increasing, chart-column-stacked, chart-gantt, chart-line, chart-network, chart-no-axes-column, chart-no-axes-column-decreasing, chart-no-axes-column-increasing, chart-no-axes-combined, chart-no-axes-gantt, chart-pie, chart-scatter, chart-spline, check, check-check, check-line, chef-hat, cherry, chess-bishop, chess-king, chess-knight, chess-pawn, chess-queen, chess-rook, chevron-down, chevron-first, chevron-last, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-down-up, chevrons-left, chevrons-left-right, chevrons-left-right-ellipsis, chevrons-right, chevrons-right-left, chevrons-up, chevrons-up-down, church, cigarette, cigarette-off, circle, circle-alert, circle-arrow-down, circle-arrow-left, circle-arrow-out-down-left, circle-arrow-out-down-right, circle-arrow-out-up-left, circle-arrow-out-up-right, circle-arrow-right, circle-arrow-up, circle-check, circle-check-big, circle-chevron-down, circle-chevron-left, circle-chevron-right, circle-chevron-up, circle-dashed, circle-dashed-check, circle-divide, circle-dollar-sign, circle-dot, circle-dot-dashed, circle-ellipsis, circle-equal, circle-euro, circle-fading-arrow-up, circle-fading-plus, circle-gauge, circle-minus, circle-off, circle-parking, circle-parking-off, circle-pause, circle-percent, circle-pile, circle-play, circle-plus, circle-pound-sterling, circle-power, circle-question-mark, circle-slash, circle-slash-2, circle-small, circle-star, circle-stop, circle-user, circle-user-round, circle-x, circuit-board, citrus, clapperboard, clef-alto, clef-bass, clef-treble, clipboard, clipboard-check, clipboard-clock, clipboard-copy, clipboard-list, clipboard-minus, clipboard-paste, clipboard-pen, clipboard-pen-line, clipboard-plus, clipboard-type, clipboard-x, clock, clock-1, clock-10, clock-11, clock-12, clock-2, clock-3, clock-4, clock-5, clock-6, clock-7, clock-8, clock-9, clock-alert, clock-arrow-down, clock-arrow-left, clock-arrow-right, clock-arrow-up, clock-check, clock-fading, clock-plus, closed-caption, cloud, cloud-alert, cloud-backup, cloud-check, cloud-cog, cloud-download, cloud-drizzle, cloud-fog, cloud-hail, cloud-lightning, cloud-moon, cloud-moon-rain, cloud-off, cloud-rain, cloud-rain-wind, cloud-snow, cloud-sun, cloud-sun-rain, cloud-sync, cloud-upload, cloudy, clover, club, code, code-xml, coffee, cog, coins, columns-2, columns-3, columns-3-cog, columns-4, combine, command, compass, component, computer, concierge-bell, cone, construction, contact, contact-round, container, contrast, cookie, cooking-pot, copy, copy-check, copy-minus, copy-plus, copy-slash, copy-x, copyleft, copyright, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, cpu, creative-commons, credit-card, credit-card-check, credit-card-minus, credit-card-plus, credit-card-reader, credit-card-x, croissant, crop, cross, crosshair, crown, cuboid, cup-soda, cupcake, currency, cylinder

**d**: dam, database, database-arrow-down, database-arrow-up, database-backup, database-check, database-minus, database-plus, database-search, database-x, database-zap, decimals-arrow-left, decimals-arrow-right, delete, dessert, diameter, diamond, diamond-minus, diamond-percent, diamond-plus, dice-1, dice-2, dice-3, dice-4, dice-5, dice-6, dices, diff, disc, disc-2, disc-3, disc-album, divide, dna, dna-off, dock, dog, dollar-sign, dome, donut, door-closed, door-closed-cog, door-closed-locked, door-closed-package, door-open, door-stairwell, dot, download, drafting-compass, drama, drill, drone, droplet, droplet-off, droplets, drum, drumstick, dumbbell

**e**: ear, ear-off, earth, earth-lock, eclipse, egg, egg-fried, egg-off, eject, ellipse, ellipsis, ellipsis-vertical, engine, equal, equal-approximately, equal-approximately-not, equal-not, eraser, ethernet-port, euro, ev-charger, expand, external-link, eye, eye-closed, eye-dashed, eye-off

**f**: face-angry, face-expressionless, face-grinning, face-neutral, face-slightly-frowning, face-slightly-smiling, face-slightly-smiling-plus, factory, fan, fast-forward, faucet, feather, fence, ferris-wheel, file, file-archive, file-axis-3d, file-badge, file-box, file-braces, file-braces-corner, file-chart-column, file-chart-column-increasing, file-chart-line, file-chart-pie, file-check, file-check-corner, file-clock, file-code, file-code-corner, file-cog, file-diff, file-digit, file-down, file-exclamation-point, file-headphone, file-heart, file-image, file-input, file-key, file-lock, file-minus, file-minus-corner, file-music, file-output, file-pen, file-pen-line, file-play, file-plus, file-plus-corner, file-question-mark, file-scan, file-search, file-search-corner, file-signal, file-sliders, file-spreadsheet, file-stack, file-symlink, file-terminal, file-text, file-type, file-type-corner, file-up, file-user, file-video-camera, file-volume, file-x, file-x-corner, files, film, fingerprint-pattern, fire-extinguisher, fish, fish-off, fish-symbol, fishing-hook, fishing-rod, flag, flag-off, flag-triangle-left, flag-triangle-right, flame, flame-kindling, flashlight, flashlight-off, flask-conical, flask-conical-off, flask-round, flower, flower-2, focus, fold-horizontal, fold-vertical, folder, folder-archive, folder-bookmark, folder-check, folder-clock, folder-closed, folder-code, folder-cog, folder-dot, folder-down, folder-git, folder-git-2, folder-heart, folder-input, folder-kanban, folder-key, folder-lock, folder-minus, folder-open, folder-open-dot, folder-output, folder-pen, folder-plus, folder-root, folder-search, folder-search-2, folder-symlink, folder-sync, folder-tree, folder-up, folder-x, folders, footprints, forklift, form, forward, frame, fuel, fullscreen, funnel, funnel-plus, funnel-x

**g**: galaxy, gallery-horizontal, gallery-horizontal-end, gallery-thumbnails, gallery-vertical, gallery-vertical-end, gamepad, gamepad-2, gamepad-directional, gap-horizontal, gap-vertical, gauge, gavel, gem, georgian-lari, germ, germ-off, ghost, gift, git-branch, git-branch-minus, git-branch-plus, git-commit-horizontal, git-commit-vertical, git-compare, git-compare-arrows, git-fork, git-graph, git-merge, git-merge-conflict, git-pull-request, git-pull-request-arrow, git-pull-request-closed, git-pull-request-create, git-pull-request-create-arrow, git-pull-request-draft, glass-water, glasses, globe, globe-check, globe-code, globe-lock, globe-off, globe-x, goal, gpu, graduation-cap, grape, grid-2x2, grid-2x2-check, grid-2x2-plus, grid-2x2-x, grid-3x2, grid-3x3, grip, grip-horizontal, grip-vertical, groceries, group, guitar

**h**: ham, hamburger, hammer, hand, hand-coins, hand-fist, hand-grab, hand-heart, hand-helping, hand-metal, hand-platter, handbag, handshake, hard-drive, hard-drive-download, hard-drive-upload, hard-hat, hash, hat-glasses, haze, hd, hdmi-port, heading, heading-1, heading-2, heading-3, heading-4, heading-5, heading-6, headphone-off, headphones, headset, heart, heart-crack, heart-handshake, heart-minus, heart-off, heart-plus, heart-pulse, heart-x, heater, helicopter, hexagon, highlighter, hiking-stick, hop, hop-off, hospital, hotel, hourglass, hourglass-cog, house, house-cog, house-heart, house-plug, house-plus, house-wifi, houses

**i**: ice-cream-bowl, ice-cream-cone, id-card, id-card-lanyard, image, image-down, image-minus, image-off, image-play, image-plus, image-up, image-upscale, images, import, inbox, indian-rupee, infinity, info, inspection-panel, italic, iteration-ccw, iteration-cw, iv-bag

**j**: japanese-yen, joystick

**k**: kanban, kayak, kazakh-tenge, key, key-round, key-square, keyboard, keyboard-music, keyboard-off

**l**: lambda, lamp, lamp-ceiling, lamp-desk, lamp-floor, lamp-wall-down, lamp-wall-up, land-plot, landmark, languages, laptop, laptop-minimal, laptop-minimal-check, lasso, lasso-select, layer-arrow-down, layer-arrow-up, layers, layers-2, layers-arrow-down, layers-arrow-up, layers-minus, layers-plus, layout-arrow-down, layout-arrow-right, layout-dashboard, layout-freeform, layout-grid, layout-grid-circles, layout-list, layout-panel-left, layout-panel-top, layout-template, leaf, leafy-green, lectern, lens, lens-concave, lens-convex, letters, library, library-big, life-buoy, ligature, lightbulb, lightbulb-off, lighthouse, line-dot-bottom-vertical, line-dot-left-horizontal, line-dot-right-horizontal, line-dot-top-vertical, line-squiggle, line-style, link, link-2, link-2-off, list, list-check, list-checks, list-chevrons-down-up, list-chevrons-up-down, list-clock, list-collapse, list-end, list-filter, list-filter-plus, list-indent-decrease, list-indent-increase, list-minus, list-music, list-ordered, list-plus, list-restart, list-sort-ascending, list-sort-descending, list-start, list-todo, list-tree, list-video, list-x, loader, loader-circle, loader-pinwheel, locate, locate-fixed, locate-off, lock, lock-keyhole, lock-keyhole-open, lock-open, log-in, log-out, logs, lollipop, luggage

**m**: magnet, mail, mail-badge, mail-check, mail-clock, mail-minus, mail-open, mail-pen, mail-plus, mail-question-mark, mail-search, mail-warning, mail-x, mailbox, mails, map, map-minus, map-pin, map-pin-check, map-pin-check-inside, map-pin-house, map-pin-minus, map-pin-minus-inside, map-pin-off, map-pin-pen, map-pin-plus, map-pin-plus-inside, map-pin-search, map-pin-x, map-pin-x-inside, map-pinned, map-plus, mars, mars-stroke, martini, maximize, maximize-2, medal, megaphone, megaphone-off, memory-stick, menu, merge, message-circle, message-circle-check, message-circle-code, message-circle-dashed, message-circle-dashed-check, message-circle-heart, message-circle-more, message-circle-off, message-circle-plus, message-circle-question-mark, message-circle-reply, message-circle-warning, message-circle-x, message-square, message-square-check, message-square-code, message-square-dashed, message-square-diff, message-square-dot, message-square-heart, message-square-lock, message-square-more, message-square-off, message-square-plus, message-square-quote, message-square-reply, message-square-share, message-square-text, message-square-warning, message-square-x, messages-circle, messages-square, metronome, mic, mic-audio-lines, mic-off, mic-signal, mic-vocal, microchip, microscope, microwave, midi-port, milestone, milk, milk-off, minimize, minimize-2, minus, mirror-rectangular, mirror-round, monitor, monitor-check, monitor-cloud, monitor-cog, monitor-dot, monitor-down, monitor-off, monitor-pause, monitor-pc, monitor-play, monitor-smartphone, monitor-speaker, monitor-stop, monitor-up, monitor-x, moon, moon-star, mop, mop-sparkles, mosque, motorbike, mountain, mountain-snow, mouse, mouse-left, mouse-off, mouse-pointer, mouse-pointer-2, mouse-pointer-2-off, mouse-pointer-ban, mouse-pointer-click, mouse-right, mouth, mouth-off, move, move-3d, move-diagonal, move-diagonal-2, move-down, move-down-left, move-down-right, move-horizontal, move-left, move-right, move-up, move-up-left, move-up-right, move-vertical, music, music-2, music-3, music-4

**n**: navigation, navigation-2, navigation-2-off, navigation-off, nepali-rupee, network, newspaper, nfc, non-binary, notebook, notebook-dot, notebook-pen, notebook-tabs, notebook-text, notepad-text, notepad-text-dashed, nut, nut-off

**o**: octagon, octagon-alert, octagon-minus, octagon-pause, octagon-x, omega, option, orbit, origami

**p**: package, package-2, package-check, package-minus, package-open, package-plus, package-search, package-x, paint-bucket, paint-roller, paintbrush, paintbrush-vertical, palette, panda, panel-bottom, panel-bottom-close, panel-bottom-dashed, panel-bottom-open, panel-left, panel-left-close, panel-left-dashed, panel-left-open, panel-left-right-dashed, panel-right, panel-right-close, panel-right-dashed, panel-right-open, panel-top, panel-top-bottom-dashed, panel-top-close, panel-top-dashed, panel-top-open, panels-left-bottom, panels-right-bottom, panels-top-left, paper-bag, paperclip, parasol, parentheses, park, parking-meter, party-popper, pause, paw-print, pc-case, pen, pen-line, pen-off, pen-tool, pencil, pencil-line, pencil-off, pencil-ruler, pencil-sparkles, pentagon, percent, person-standing, phi, philippine-peso, phone, phone-call, phone-forwarded, phone-incoming, phone-missed, phone-off, phone-outgoing, pi, piano, pickaxe, picture-in-picture, picture-in-picture-2, piggy-bank, pilcrow, pilcrow-left, pilcrow-right, pill, pill-bottle, pin, pin-off, pipette, pizza, plane, plane-landing, plane-takeoff, plant-pot, play, play-off, playing-card, playing-cards, playing-cards-fan, plug, plug-2, plug-zap, plus, pocket-knife, podium, pointer, pointer-off, popcorn, popsicle, pound-sterling, power, power-off, presentation, printer, printer-3d, printer-check, printer-x, projector, proportions, puzzle, pyramid

**q**: qr-code, quote

**r**: rabbit, radar, radiation, radical, radio, radio-off, radio-receiver, radio-tower, radius, rainbow, rat, ratio, receipt, receipt-cent, receipt-euro, receipt-indian-rupee, receipt-japanese-yen, receipt-pound-sterling, receipt-russian-ruble, receipt-swiss-franc, receipt-text, receipt-turkish-lira, rectangle-circle, rectangle-ellipsis, rectangle-goggles, rectangle-horizontal, rectangle-vertical, recycle, redo, redo-2, redo-dot, refresh-ccw, refresh-ccw-dot, refresh-cw, refresh-cw-off, refrigerator, regex, remove-formatting, repeat, repeat-1, repeat-2, repeat-off, replace, replace-all, reply, reply-all, rewind, ribbon, road, robot-arm, robot-vacuum, rocket, rocking-chair, roller-coaster, rose, rotate-3d, rotate-ccw, rotate-ccw-clock, rotate-ccw-key, rotate-ccw-square, rotate-cw, rotate-cw-clock, rotate-cw-fading-clock, rotate-cw-square, route, route-off, router, rows-2, rows-3, rows-4, rss, rugby-ball, ruler, ruler-dimension-line, russian-ruble

**s**: sailboat, salad, sandwich, satellite, satellite-dish, saudi-riyal, save, save-all, save-check, save-off, save-pen, save-plus, scale, scale-3d, scaling, scan, scan-barcode, scan-box, scan-eye, scan-face, scan-heart, scan-line, scan-qr-code, scan-search, scan-square, scan-text, school, scissors, scissors-line-dashed, scooter, scratch-blocks, screen-share, screen-share-off, scroll, scroll-text, search, search-alert, search-check, search-code, search-slash, search-x, section, send, send-horizontal, send-to-back, separator-horizontal, separator-vertical, server, server-cog, server-crash, server-off, server-plus, settings, settings-2, shapes, share, share-2, sheet, shell, shelving-unit, shield, shield-alert, shield-ban, shield-check, shield-cog, shield-cog-corner, shield-ellipsis, shield-half, shield-keyhole, shield-lock, shield-minus, shield-off, shield-plus, shield-question-mark, shield-user, shield-x, ship, ship-cargo, ship-wheel, shirt, shopping-bag, shopping-basket, shopping-cart, shopping-cart-minus, shopping-cart-plus, shovel, shower-head, shredder, shrimp, shrimp-off, shrink, shrub, shuffle, sigma, signal, signal-high, signal-low, signal-medium, signal-zero, signature, signpost, signpost-big, siren, skip-back, skip-forward, skull, slash, slice, sliders-horizontal, sliders-vertical, smartphone, smartphone-charging, smartphone-nfc, snail, snowflake, soap-dispenser-droplet, sofa, solar-panel, soup, space, spade, sparkle, sparkles, speaker, speech, spell-check, spell-check-2, spline, spline-pointer, split, spool, sport-shoe, spotlight, spray-can, sprout, square, square-activity, square-arrow-down, square-arrow-down-left, square-arrow-down-right, square-arrow-left, square-arrow-out-down-left, square-arrow-out-down-right, square-arrow-out-up-left, square-arrow-out-up-right, square-arrow-right, square-arrow-right-enter, square-arrow-right-exit, square-arrow-up, square-arrow-up-left, square-arrow-up-right, square-asterisk, square-bookmark, square-bottom-dashed-scissors, square-centerline-dashed-horizontal, square-centerline-dashed-vertical, square-chart-gantt, square-check, square-check-big, square-chevron-down, square-chevron-left, square-chevron-right, square-chevron-up, square-code, square-dashed, square-dashed-bottom, square-dashed-bottom-code, square-dashed-kanban, square-dashed-mouse-pointer, square-dashed-plus, square-dashed-text, square-dashed-top-solid, square-dashed-x, square-dashed-x-corner, square-dimensions, square-divide, square-dot, square-equal, square-exclamation-point, square-function, square-kanban, square-library, square-m, square-menu, square-minus, square-mouse-pointer, square-off, square-parking, square-parking-off, square-pause, square-pen, square-percent, square-pi, square-pilcrow, square-play, square-plus, square-power, square-radical, square-round-corner, square-scissors, square-sigma, square-slash, square-sparkles, square-split-horizontal, square-split-vertical, square-square, square-stack, square-star, square-stop, square-terminal, square-text, square-user, square-user-round, square-x, squares-exclude, squares-intersect, squares-subtract, squares-unite, squircle, squircle-dashed, squirrel, stamp, star, star-check, star-half, star-minus, star-off, star-plus, star-x, step-back, step-forward, stethoscope, sticker, sticky-note, sticky-note-check, sticky-note-minus, sticky-note-off, sticky-note-plus, sticky-note-x, sticky-notes, stone, store, stretch-horizontal, stretch-vertical, strikethrough, subscript, summary, sun, sun-dim, sun-medium, sun-moon, sun-snow, sunrise, sunset, superscript, swatch-book, swiss-franc, switch-camera, sword, swords, syringe

**t**: table, table-2, table-cells-merge, table-cells-split, table-columns-split, table-of-contents, table-properties, table-rows-split, tablet, tablet-smartphone, tablets, tag, tag-plus, tag-x, tags, tally-1, tally-2, tally-3, tally-4, tally-5, tangent, target, telescope, tent, tent-tree, terminal, test-tube, test-tube-diagonal, test-tubes, text-align-center, text-align-end, text-align-justify, text-align-justify-center, text-align-justify-end, text-align-justify-start, text-align-start, text-cursor, text-cursor-input, text-initial, text-quote, text-search, text-wrap, theater, thermometer, thermometer-snowflake, thermometer-sun, thumbs-down, thumbs-up, tic-tac-toe, ticket, ticket-check, ticket-minus, ticket-percent, ticket-plus, ticket-slash, ticket-x, tickets, tickets-plane, timeline, timer, timer-off, timer-reset, toggle-left, toggle-right, toilet, tool-case, toolbox, toothbrush, toothbrush-sparkles, tornado, torus, touchpad, touchpad-off, towel-rack, tower-control, toy-brick, tractor, traffic-cone, trailer, train-front, train-front-tunnel, train-track, tram-front, transgender, trash, trash-off, tree-deciduous, tree-palm, tree-pine, trees, trending-down, trending-up, trending-up-down, triangle, triangle-alert, triangle-dashed, triangle-right, triangles-centerline-dashed-horizontal, triangles-centerline-dashed-vertical, trophy, truck, truck-electric, tube-lotion, turkish-lira, turntable, turtle, tv, tv-minimal, tv-minimal-play, type, type-outline

**u**: umbrella, umbrella-off, underline, undo, undo-2, undo-dot, unfold-horizontal, unfold-vertical, ungroup, university, unlink, unlink-2, unplug, upload, usb, usb-c-port, user, user-check, user-cog, user-group, user-key, user-lock, user-minus, user-pen, user-plus, user-round, user-round-arrow-left, user-round-check, user-round-cog, user-round-group, user-round-key, user-round-minus, user-round-pen, user-round-plus, user-round-search, user-round-x, user-search, user-shield, user-star, user-x, users, users-round, utensils, utensils-crossed, utility-pole

**v**: van, variable, vault, vector-polygon, vector-square, vegan, venetian-mask, venus, venus-and-mars, vibrate, vibrate-off, video, video-off, videotape, view, virus, virus-off, voicemail, volleyball, volume, volume-1, volume-2, volume-off, volume-x, vote

**w**: wallet, wallet-cards, wallet-minimal, wallpaper, wand, wand-sparkles, warehouse, washing-machine, watch, waves-arrow-down, waves-arrow-up, waves-horizontal, waves-ladder, waves-vertical, waypoints, webcam, webcam-off, webhook, webhook-off, weight, weight-tilde, wheat, wheat-off, whistle, whole-word, wifi, wifi-cog, wifi-high, wifi-low, wifi-off, wifi-pen, wifi-sync, wifi-zero, wind, wind-arrow-down, wind-arrow-up, wine, wine-off, workflow, worm, wrench, wrench-off

**x**: x, x-line-top

**z**: zap, zap-off, zodiac-aquarius, zodiac-aries, zodiac-cancer, zodiac-capricorn, zodiac-gemini, zodiac-leo, zodiac-libra, zodiac-ophiuchus, zodiac-pisces, zodiac-sagittarius, zodiac-scorpio, zodiac-taurus, zodiac-virgo, zoom-in, zoom-out
