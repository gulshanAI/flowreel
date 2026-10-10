# Smart Arrows: Design

Date: 2026-10-10
Status: Approved (conversation), ready for planning
Builds on: `2026-10-10-scene-code-design.md`

## 1. Intent

Connecting items should feel like Eraser:
- hover a shape, drag from a side dot to another shape, and the arrow attaches;
- move either shape and the arrow re-routes;
- the arrows look clean and deliberate.

### Research summary

- **Hover handles and attaching:**
  - draw.io shows direction handles on hover.
  - Procedure Flow highlights a connection point when an arrow attaches.
  - Office and Aha! keep connectors attached while shapes move; dragging one end off detaches that end only.
- **Where an arrow attaches:** tldraw binds an arrow either to a shape's centre (imprecise) or to the exact anchor point (precise).
- **Elbow routing:** Excalidraw's elbow arrows aim for the shortest route with the fewest turns. Arrowheads never enter shapes and routes avoid shapes.
- **Eraser itself:** Eraser publishes no documentation on this; its behaviour matches the pattern above.

### Decisions made with the user

- Connect by **hover dots**, and arrow **ends are draggable** (attach, re-attach, detach).
- The default look is a **rounded elbow**. Curve and straight are available per arrow.
- All four extras are in scope:
  - labels on arrows;
  - dashed lines and arrowheads (end / start / both / none);
  - routing around other shapes;
  - dropping on empty canvas creates a connected box.

### Success criteria

- Drag from a box's dot to another box, and the code shows an arrow between them. Move a box and the arrow follows, in the editor and in the exported MP4.
- An elbow arrow between two boxes goes around a box placed between them.
- Dropping on empty canvas creates a connected box. A double-clicked arrow takes a label.
- Old saves and old scene code keep working.

## 2. Model

```ts
type Point = [number, number];
type Side = 'top' | 'right' | 'bottom' | 'left';
type Route = 'elbow' | 'curve' | 'straight';
type Heads = 'end' | 'start' | 'both' | 'none';
type LinkEnd = { item: string; side?: Side } | { point: Point };  // attached (side = pinned) or free
interface Link { from: LinkEnd; to: LinkEnd; route: Route; dash: boolean; heads: Heads }
Item.link?: Link   // every line and arrow; replaces Item.connect; box fields unused for them
```

- **Labels:** a line's or arrow's label is `Item.text` (TextProps; default size 28, weight 500). It's drawn in the line's colour on a canvas-coloured chip at the middle of the path.
- **Defaults:**
  - Heads: `end` for arrows, `none` for lines.
  - Route: `elbow` when either end is attached, `straight` when both ends are free.
  - When an end is attached, a route that was still the default for the old ends switches to the default for the new ends.
- **Migration** (`migrateProject`, applied on load):
  - old `connect` → `link` with attached ends, keeping the route;
  - old box-style free lines → `link` with free points;
  - then readable ids, with link ends renamed.
- If migration changes a save, its scene text is regenerated.

## 3. Routing (`src/render/routing.ts`, pure, cached)

- **Ports:** the middle of a side, plus a 10 px gap outwards.
- **Side choice:** attached ends without a pinned side get **facing sides**. If the horizontal gap between the two boxes is at least the vertical gap, they connect right↔left, otherwise bottom↔top. A pinned side is used as given; the other end then faces that side's point. Free ends have no side.
- **Straight:**
  - aims centre to centre, or from a pinned side point;
  - leaves each attached item at its edge (ellipse for circles) plus the gap;
  - draws nothing when the ends overlap.
- **Curve:** a cubic Bézier between the ports. Control points lie along the side normals at max(40, 0.45 × distance); free ends point at each other. Sampled to 32 segments.
- **Elbow:**
  - Stubs of 28 px run out of each side.
  - A simple orthogonal route is tried first: a Z through the midpoint for parallel directions, an L for perpendicular ones. It's used if it neither reverses into a side nor crosses an obstacle.
  - Otherwise, A* runs on a sparse grid: lines through the stubs, their midpoint, and every obstacle's edges inflated by 20 px. Each turn costs 60, and reversing is not allowed.
  - Obstacles are every placed item except lines. An item whose inflated box contains a stub is treated as a container and ignored.
  - With no path, the route falls back to a Z.
  - Corners are then rounded with a 16 px radius, sampled as quadratic curves.
- **Overlap:** attached ends whose boxes overlap draw nothing.
- **Cache:** routes are cached by input (500 entries), so playback and export don't re-route.

`src/render/paths.ts` provides `flatten`, `pathLength`, `partialPath`, `pointAlong`, `pathBox` and `simplify`.

## 4. Drawing

- **Shared context:** `describeItem(item, resolved, ctx)` with `ctx = drawContext(project, iconLookup)`, which provides bounds by id, obstacles and the background. It's shared by the editor and the exporter.
- **Lines and arrows:**
  - routed path → partial path by draw progress;
  - a `Line`, or an `Arrow` with `pointerAtBeginning` / `pointerAtEnding`;
  - `dash: [3w, 2.5w]` when dashed.
- **Labels** appear once draw progress reaches 0.5.
- **Hit target:** a 14-screen-px-wide band along the path (`hitPath`).

## 5. Editor interaction

- **Hover:** hovering a visible non-line item, hit-tested in project space with a margin, shows 4 dots at its side midpoints.
- **Connect drag (from a dot):**
  - A live dashed preview follows the pointer.
  - The item under the pointer, excluding the source, is the target and gets highlighted. Within 18 screen px of one of its dots, that side is pinned.
  - On release over a target: `connect({item, side: dotSide}, target)`.
  - On release over empty canvas, after moving more than 30 screen px: `connectToNew(...)`. This creates a box, or a circle when the source is a circle, centred there. A box or circle source passes on its size and style. The new item is selected.
  - Esc cancels.
- **Selected line or arrow:**
  - shows an accent outline along its path and end handles;
  - dragging a handle attaches that end to the item under the pointer (dot = pinned side), or makes it a free point;
  - both ends on the same item is refused.
- **Moving:** an arrow with both ends free can be dragged as a whole. Attached ones can't.
- **Label editing:** double-click a line or arrow to open an input at its label point. Enter or blur commits, Esc cancels, and empty text removes the label.
- **No transformer** for lines and arrows.
- **Undo:** each completed gesture is one store action, so one undo step.

## 6. Properties panel (lines and arrows)

Layout shows only opacity. The **Arrow/Line** section contains:
- From and To: an item, or "Free point", plus a side (Auto / Top / Right / Bottom / Left);
- Route;
- Line (Solid / Dashed);
- Heads (arrows only);
- Label and its size.

The old Connect section is removed.

## 7. Scene code

```yaml
- arrow: users -> db                  # auto sides
- arrow: users.right -> db.left       # pinned sides
- arrow: users -> [600, 900]          # free end ("[x, y] -> id" must be quoted in YAML)
- arrow: [[100, 200], [400, 200]]     # both free
  route: elbow | curve | straight     # default: elbow if any end is attached, else straight
  dash: true
  heads: end | start | both | none    # default: end (arrow), none (line)
  label: HTTPS request
  fontSize: 28                        # label size; color = line and label colour
```

- `route` now applies to free lines too.
- Reader errors cover:
  - bad ends ("is not an item id … or a point");
  - unknown sides (with did-you-mean);
  - same item at both ends.
- Serialize, compare and patch handle links. A changed end rewrites the kind value; route, dash, heads and label are written only when they differ from the defaults.
- The guide, schema, Claude skill and examples are updated, including `examples/https.scene.yaml` and a new connected-arrows example.

## 8. Testing

- **Unit tests:**
  - paths;
  - routing: side choice, straight/curve/elbow, obstacle avoidance, containers, fallback, corner rounding, cache;
  - describe for links (dash, heads, labels, hit path);
  - migration;
  - store `connect` / `connectToNew` / cascade;
  - reading, resolving, serializing, comparing and patching of every new key;
  - schema/examples consistency.
- **E2E** (`e2e/arrows.e2e.mjs`):
  - drag from a box's right dot to another box, which gives `a.right -> b`;
  - drop on empty canvas, which creates a connected box;
  - double-click to label;
  - move a box and check the arrow stays attached;
  - export a valid MP4.

## 9. Out of scope

Dragging to bend arrows (manual waypoints), multiple labels per arrow, arrows attached to other arrows, rotation-aware ports, re-ordering arrow layers automatically.
