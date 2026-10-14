# Images: Design

Date: 2026-10-14
Status: Approved (conversation), ready for planning
Builds on: `2026-10-12-sound-design.md` (My sounds, `.flowreel` files), `2026-10-13-moves-design.md`, `2026-10-13-steps-design.md`

## 1. Intent

Creators put their own pictures in a scene: a logo, a product screenshot, an avatar, a diagram, a reaction GIF.
An image is a placed item like a box or an icon, so everything that works on items works on it: placement,
timing, in/out animations, moves, steps, glow and spotlight, loops and item sounds. On top of that it can be
cropped to fill its frame, rounded, given a border, cut to a circle, and drift slowly inside its frame.

### Decisions made with the user

- **Sources:** upload from the device (button, or dropping files on the canvas) and paste from the clipboard.
  Image links (URLs) and a built-in logo library are not included.
- **Formats:** PNG, JPG, WebP, SVG and animated GIF. GIFs play in sync with the timeline, so the MP4 matches the
  preview.
- **Styling:** rounded corners and a border; fit (fill the frame and crop, or show the whole picture); circle
  crop; a slow zoom or pan inside the frame.
- **Storage:** images live in the same on-device library as sounds (IndexedDB), listed as **My images**, and
  travel in the `.flowreel` project file. Scene code names them by file name, as it does sound files.
  Rejected: keeping image bytes in the saved project (the browser's autosave holds about 5 MB).
- **GIF decoding:** `gifuct-js` (MIT), which works in every browser. Rejected: the WebCodecs `ImageDecoder`,
  which not every browser has.

### Success criteria

- An uploaded PNG, a pasted screenshot and a dropped SVG appear on the canvas, at their own shape, and in the
  exported MP4.
- A GIF plays at its own speed in the editor, and the MP4 shows the same frame at the same time.
- `fit`, `radius`, `border`, `shape: circle`, `zoom` and `pan` look the same in the editor and the MP4.
- An image in a `steps:` story is added, moved and removed like any item; its glow follows its frame.
- A `.flowreel` file saved with images opens on another device with the images.
- Scene code naming a picture that isn't on the device loads; the editor shows a placeholder, the Code panel
  warns, and the export leaves it out and says so.
- Projects and scene code without images behave exactly as before.

## 2. Model

```ts
export type ItemType = 'rect' | 'circle' | 'line' | 'arrow' | 'text' | 'icon' | 'meter' | 'image';

export type ImageFit = 'cover' | 'contain';
export type PanDirection = 'left' | 'right' | 'up' | 'down';

/** A picture from My images in the item's frame. */
export interface ImageProps {
  /** Its name in My images ("dashboard.png"). */
  file: string;
  /** cover: fills the frame, cropping what overflows (default). contain: the whole picture, centred. */
  fit: ImageFit;
  /** circle: the frame is a square and the picture is cut to a circle in it. */
  shape: 'rect' | 'circle';
  /** A slow zoom over the item's time on screen: in grows by `amount`, out shrinks back to 1. */
  zoom?: { direction: 'in' | 'out'; amount: number };
  /** A slow pan over the item's time on screen, toward that edge of the picture. */
  pan?: PanDirection;
}

// Item gains:
  /** Required for 'image'. */
  image?: ImageProps;
```

- `style.cornerRadius` rounds the frame (and the picture in it); `style.stroke`/`strokeWidth` is the border
  (default none: `strokeWidth` 0); `style.fill` paints the frame behind the picture (default `transparent`;
  it shows around a `contain` picture and through transparent pixels).
- `shape: 'circle'` keeps `width === height` (resizing keeps the square) and draws with a corner radius of half
  the side.
- Constants (`src/model/image.ts`):
  - `IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg']`;
  - `IMAGE_MIMES`: `image/png`, `image/jpeg`, `image/webp`, `image/gif`, `image/svg+xml`;
  - `MAX_IMAGE_BYTES = 20 MB`, `MAX_IMAGE_SIDE = 4096`, `MAX_GIF_FRAMES = 300`,
    `MAX_GIF_PIXELS = 50_000_000` (frames × width × height);
  - `DEFAULT_IMAGE_BOX = 600` (a new image fits in 600×600 at its own shape);
  - `DEFAULT_ZOOM = 0.15`, zoom amount 0.01–1;
  - `PAN_ZOOM = 0.15` (a pan without a zoom looks through a window 15 % smaller than the picture).

## 3. My images (`src/assets/*`)

- `FileMeta` gains `kind?: 'image'` (absent = a sound, so existing records stay sounds), and for images
  `width`, `height` (after any scaling down), `frames` (1 for stills) and `duration` (a GIF's loop length in
  seconds; 0 for stills). `peaks` is `[]` for images.
- `FileStore.addImage(blob, preferred)`: one name space with sounds (`uniqueFileName` over all files), the same
  serial queue and quota message (naming My images). It refuses, with a `FileProblem` naming the file:
  - a type outside `IMAGE_MIMES` ("try a PNG, JPG, WebP, GIF or SVG file");
  - more than 20 MB;
  - a picture that can't be decoded;
  - a GIF with more than 300 frames or more than 50 million pixels in all ("try a shorter or smaller GIF");
  - a GIF larger than 4096 px on a side.

  A PNG, JPG or WebP larger than 4096 px on a side is scaled down (same type; JPG and WebP at quality 0.92)
  before it is stored. An SVG keeps its bytes; its size is its `width`/`height`, else its `viewBox`, else
  512×512. The same name with the same bytes is reused, as for sounds.
- `analyzeImage(blob)` (injected, like `analyze` for sounds) does the decoding, so the store stays testable.
- `useFiles` gains `addImage`; lists split by kind: My sounds shows sounds only, My images shows images only.
- `fileNameFor` learns image types (`image/png` → `png`, `image/jpeg` → `jpg`, `image/webp` → `webp`,
  `image/gif` → `gif`, `image/svg+xml` → `svg`) and falls back to `image` as the base name for images.
  A paste is named `paste-1.png`, `paste-2.png`, … (`pasteName(mime, taken)`).
- `.flowreel` files: saving packs every file the project uses, sounds and images (`usedFiles(project)` replaces
  the sound-only walk). Opening adds each packed file by its type (`image/*` → `addImage`, else `add`), and
  `renameFiles` renames image files too.

## 4. Drawing (`src/images/*`, `src/render/describe.ts`)

- **Image cache** (`src/images/imageCache.ts`, mirroring `src/icons/iconImages.ts`): loads a file's blob from
  the store and decodes it once.
  - PNG/JPG/WebP: one bitmap.
  - SVG: drawn into a canvas at the size it is shown, rounded up in 64 px steps (at most 4096), and re-drawn when
    shown larger, so it stays sharp. It is loaded as an image, so scripts in it never run.
  - GIF: decoded with `gifuct-js` into full frames (patches composed with their disposal), each with its delay
    (a delay under 20 ms counts as 100 ms, as browsers do).
  - `getImage(file, size)` returns `{ source, width, height, frames?, delays? }`, `'missing'` (not in My images),
    or `undefined` while loading (and starts the load); `subscribeImages`/`imagesVersion` re-render the editor
    when a load finishes; `preloadImages(project)` loads every image the project uses, for the export.
- **Draw context:** `DrawContext.image: ImageLookup` (same shape as `getImage`), and
  `DrawContext.placeholders: boolean` (true in the editor, false in the export).
- **Pure geometry** (`src/render/imageLayout.ts`):
  - `gifFrame(delays, age)`: the frame index at `age` seconds since the item appeared, looping.
  - `imageWindow(natural, frame, props, progress)`: the part of the picture to show (a crop rectangle in picture
    pixels) and where it goes in the frame. `cover` crops the picture to the frame's shape, centred; `contain`
    shows it whole, centred, at the largest size that fits. Zoom and pan then shrink and shift that crop:
    `progress` (0 at the item's start, 1 at its end, linear) drives a scale of `1 → 1 + amount` (in) or
    `1 + amount → 1` (out); a pan without a zoom uses `1 + PAN_ZOOM` throughout, and the window slides from the
    opposite edge to the named one (`pan: left` ends showing the picture's left edge).
- **`describeItem` case `'image'`** (children in the item's local box):
  1. a `Rect` for the frame's `fill` when it isn't transparent (with the corner radius);
  2. an `Image` with the picture: `crop` from `imageWindow`, placed at the window's place in the frame, with the
     corner radius (Konva clips the picture to it);
  3. a `Rect` outline for the border when `strokeWidth > 0` (drawn on top, so the picture doesn't cover half of
     it);
  4. while the file is missing or loading and `placeholders` is on: a dashed `Rect` frame and a `Text` with the
     file name; the export draws nothing for a missing image.
- **Glow:** an image glows from a copy of its frame (a filled `Rect` with its corner radius), like a box.
- **Moves:** `to`, `along`, `scale`, `rotate`, `opacity`, and the colours `fill` and `border`.
- **Export:** `exportMp4` awaits `preloadImages(project)` with the fonts and icons, then draws frames
  synchronously as now; the export dialog lists missing images under "Left out" with missing sounds.

## 5. Editor

- **Add panel:** an Images section with an Upload button (`<input type="file" multiple>` accepting the five
  types) and the My images grid (thumbnails). Clicking a thumbnail adds the image at the canvas centre;
  dragging one onto the canvas adds it where it is dropped; each has a remove button (it stays in scenes that
  use it, which then show it as missing). The phone Add sheet shows the same section.
- **Dropping files** from the computer onto the canvas adds each image file (in order, offset by 40 px) where it
  was dropped; other files are ignored with a short note.
- **Paste:** Cmd/Ctrl+V while the focus isn't in a text field (the code editor, an input) adds a pasted picture
  at the canvas centre, named `paste-N.png`.
- A new image's frame has the picture's own shape, fitted within 600×600, and its code gets an explicit `size:`.
- Adding fails with the store's message in the same notice sounds use.
- **Resizing** keeps the picture's shape from the corner handles; side handles change the frame's shape (cover
  crops more, contain shows more frame). A circle stays square.
- **Properties:** an Image section: the picture (My images list and Replace…, which keeps the frame and swaps
  the file), Fit, Shape, Corners, Border colour and width, Fill, Zoom (none, in, out; amount) and Pan (none,
  left, right, up, down). The usual sections (placement, timing, animations, moves, glow, loop, sounds) apply.

## 6. Scene code

```yaml
- id: shot
  image: dashboard.png      # a file in My images (png, jpg, jpeg, webp, gif or svg)
  size: [800, 500]          # default: its own shape, fitted within 600×600
  fit: cover                # cover (default) or contain
  radius: 24
  fill: "#161618"           # behind the picture (default none)
  border: "#2c2c31"
  borderWidth: 2
  zoom: in                  # in or out, optionally with an amount: in 30%
  pan: left                 # left, right, up or down
- id: me
  image: avatar.jpg
  size: 220
  shape: circle             # rect (default) or circle
```

- Kind key `image`; keys: the common and placed keys (`id`, `name`, `time`, `after`, `with`, `delay`,
  `duration`, `in`, `out`, `opacity`, `sound`, `soundOut`, `at`, `below`, `above`, `leftOf`, `rightOf`, `gap`,
  `rotate`, `moves`), `size`, `fit`, `shape`, `radius`, `fill`, `border`, `borderWidth`, `zoom`, `pan`, the loop
  keys and the glow keys.
- The value is a file name with an image extension. Problems: a name without an extension ("an image is a file
  name with its extension, like logo.png"); another extension ("images are png, jpg, jpeg, webp, gif or svg
  files"); `shape: circle` with a `size` that isn't square ("a circle image takes one size, like size: 220");
  `zoom` other than `in`/`out` with an optional amount 1%–100%; an unknown `pan`.
- In animations: `none`, `fade`, `slide…`, `pop` (not `typewriter` or `draw`).
- **Size without `size:`** — resolving takes an optional lookup of picture sizes (`imageSize(file)`), as it takes
  `measure` for text. The editor passes My images' sizes, so the frame gets the picture's own shape fitted within
  600×600; without the lookup, or for a file not on the device, the frame is 600×600. When My images finishes
  loading or gains a picture that the scene names without a `size:`, the editor reads the scene again (no undo
  entry).
- Serialising always writes `size:` for images (so code from the editor never depends on the lookup), and writes
  `fit`, `shape`, `radius`, `fill`, `border`, `borderWidth`, `zoom` and `pan` when they aren't the defaults.
  Patching keeps comments, like other kinds.
- `missingFileWarnings` warns about images too: `"logo.png" isn't in My images on this device`.
- `public/scene.schema.json`: `imageItem` in `$defs.item.oneOf`, an `imageFile` pattern
  (`^[a-z0-9][a-z0-9_-]*\.(png|jpe?g|webp|gif|svg)$`), and the keys above.
- Saved projects (`persistence.ts`): `image` joins `ITEM_TYPES`; `isItemLike` requires `image.file` to be a
  string for images.
- **Guide and skill:** an Images section (keys, fit/shape/zoom/pan, what moves can change) and the rule that an
  AI names an image only when the user gave the file, and gives `size:` when it knows the picture's shape; the
  Items table, the Moves colour table and the AI prompt list images.

## 7. Testing

- **Unit:**
  - `imageWindow` (cover and contain for wide, tall and square pictures and frames; zoom in/out at progress 0, ½
    and 1; each pan direction; pan with zoom) and `gifFrame` (looping, short delays).
  - The store's `addImage`: types, limits, scaling down (with a fake analyzer), name sharing with sounds, reuse
    of the same bytes.
  - `fileNameFor`/`pasteName` for images; `usedFiles`, packing and opening a project file with images,
    `renameFiles` for images.
  - Scene code: reading every key and problem, resolving with and without the size lookup, serialising and
    patching round trips, the schema accepting and refusing the same scenes as the reader.
  - `describeItem` for an image: the nodes for cover/contain, the border on top, the circle radius, the
    placeholder only when `placeholders` is on, the glow copy.
  - Projects without images: descriptions and scene code unchanged.
- **E2E** (`e2e/images.e2e.mjs`, its own port): upload a generated PNG, paste a PNG, drop an SVG and a GIF; check
  their pixels on the canvas; check a GIF shows different frames at two times; put an image in a step; export the
  MP4 and check the picture's colours in a frame (ffmpeg), and that a missing image is listed as left out.
- **Example:** `examples/screenshot-tour.scene.yaml`, a short story in steps around a screenshot named
  `screenshot.png` (with a comment saying to add it to My images); it loads cleanly without the file.

## 8. Not included (later)

- Image links (URLs), a built-in logo library, AI-generated images.
- Cropping by hand (choosing the crop window), filters, recolouring SVGs, masks other than the circle.
- Video files.
