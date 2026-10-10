# Motion Graphic Editor (POC)

Browser editor for short motion-graphic videos that explain technical concepts.
Place shapes, text and icons on a canvas, give each an in/out animation and a time
range on the timeline, preview, and export an MP4, all in the browser.

## Run

    npm install
    npm run dev        # editor at http://localhost:5173
    npm test           # unit tests
    npm run test:e2e   # exports a sample project in headless Chrome and checks it with ffprobe

Export needs a browser with WebCodecs H.264 encoding (Chrome, Edge, Safari).
The E2E check needs Google Chrome and ffmpeg/ffprobe installed.

## How it works

- `src/engine/resolveItem.ts`: how an item looks at time t (pure).
- `src/render/describe.ts`: turns that into Konva node descriptions (pure).
- `src/canvas/`: the editor draws those descriptions with react-konva.
- `src/export/`: the exporter draws the same descriptions off-screen, frame by frame,
  and encodes them with Mediabunny.
- `src/store/`: Zustand store with undo/redo (zundo); autosaved to localStorage.

Design spec: `docs/superpowers/specs/2026-10-09-motion-graphic-editor-poc-design.md`.

## Scene code

Every scene is also YAML "scene code" (the **Code** tab on the right). Edit the code and the canvas
follows. Edit the canvas and only the matching values in the code change; comments are kept.

- Format reference and AI guide: `docs/scene-format.md`. The **AI guide** button copies it, together
  with the schema, ready to paste into any AI.
- JSON Schema: `public/scene.schema.json` (also served at `/scene.schema.json`).
- Claude skill: `skills/motion-scene/SKILL.md`. Copy the folder into `~/.claude/skills/`, and
  regenerate it with `npm run sync:skill` after editing the guide.
- Examples: `examples/*.scene.yaml`.
- Arrows: hover an item and drag from one of its dots to another item to connect them. Move either item
  and the arrow re-routes. Select an arrow to drag its ends, and double-click it to add a label.
- Flowing arrows and meters: give an arrow `flow: 8` and dots travel along it like live requests, and a
  `meter` (Shapes → Meter, or `meter: RAM` with `level: 0% -> 90%` and `warn: true`) fills up over time.
- Loops: any shape, text, icon or meter can repeat `pulse`, `ping`, `shake`, `blink`, `bounce`, `float` or
  `spin` on its own rhythm, or with `on: arrivals` once per flow dot that reaches it (Properties → Loop).
