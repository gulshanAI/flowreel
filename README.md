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
