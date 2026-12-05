# Flowreel: the open-source AI motion graphics editor

**Make videos that explain how tech works, with any AI or by hand.** Flowreel is a free, open-source motion graphics
editor that runs in your browser. Describe a video to Claude, ChatGPT, Gemini, Codex or Cursor and it writes the scene.
Or place boxes, icons and arrows yourself. Animate them on a timeline, add your voice, music and sound effects, and
export an MP4 for Reels, Shorts, TikTok or YouTube.

[![License: MIT](https://img.shields.io/badge/license-MIT-f5a524.svg)](LICENSE)
[![Open the editor](https://img.shields.io/badge/open-flowreel.ahabyte.com-38bdf8.svg)](https://flowreel.ahabyte.com)
[![Works with AI agents](https://img.shields.io/badge/AI%20agents-AGENTS.md%20%2B%20skill-4ade80.svg)](AGENTS.md)

**[Open the editor](https://flowreel.ahabyte.com)** · [About](https://flowreel.ahabyte.com/about/) ·
[Scene format](docs/scene-format.md) · [Skill for AI agents](skills/flowreel/SKILL.md) · [Contributing](CONTRIBUTING.md)

## Why Flowreel

- **AI writes the scene, you stay in control.** Every video is a short YAML scene file. An AI writes it in seconds.
  Then you drag things on the canvas and only the matching lines of code change, comments included.
- **Motion graphics, not generated pixels.** No video model, no GPU, no queue, no cost per video. Text stays sharp and
  diagrams exact, because Flowreel draws them.
- **Made for explaining.** Arrows that re-route when items move, dots flowing along them like live requests, meters,
  steps with captions, glow and spotlight, dark and paper themes, voiceover, music and over 1,800 icons.
- **Nothing leaves your device.** No account and no server. Projects, recordings and images stay in your browser, and
  the MP4 is encoded there too.
- **Open source (MIT).** Use it, change it, host your own copy, or build it into your product.

## Make videos with AI

| Where you work | How |
|---|---|
| Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot, Windsurf, opencode | Open this repo and ask for a video. The **flowreel** skill is in `.agents/skills/` and `.claude/skills/`, and [`AGENTS.md`](AGENTS.md) explains the project. |
| Claude, ChatGPT, Gemini (chat) | In the editor, click **AI**, download `SKILL.md`, add it to your assistant with the system prompt shown there, then paste its answer into the Code tab. |
| Any other agent | Point it at [`flowreel.ahabyte.com/SKILL.md`](https://flowreel.ahabyte.com/SKILL.md), the complete scene-code reference (also listed in [`/llms.txt`](https://flowreel.ahabyte.com/llms.txt)). |

A prompt that works: *"Make a 9:16 Flowreel scene, about 20 seconds, paper theme, that explains how a load balancer
spreads 1,000 requests a second over four servers, with flowing dots and a CPU meter per server."*

## Run it locally

    git clone https://github.com/gulshanAI/flowreel.git
    cd flowreel
    npm install
    npm run dev        # editor at http://localhost:5173
    npm test           # unit tests
    npm run test:e2e   # exports a sample project in headless Chrome and checks it with ffprobe; also phones and tablets

Export needs a browser with WebCodecs H.264 encoding (Chrome, Edge, Safari).
The E2E check needs Google Chrome and ffmpeg/ffprobe installed.

## How it works

- `src/scene/`: scene code. The reader checks the YAML and reports every problem with its path. The resolver builds the
  project. The patcher writes canvas edits back into the code as small changes.
- `src/engine/resolveItem.ts`: how an item looks at time t (pure).
- `src/render/describe.ts`: turns that into Konva node descriptions (pure).
- `src/canvas/`: the editor draws those descriptions with react-konva.
- `src/export/`: the exporter draws the same descriptions off-screen, frame by frame,
  and encodes them with Mediabunny.
- `src/store/`: Zustand store with undo/redo (zundo); autosaved to localStorage.

[`AGENTS.md`](AGENTS.md) has the full map and the rules that keep it working. Design specs of past features are in
`docs/superpowers/specs/`.

## Scene code

Every scene is also YAML "scene code" (the **Code** tab on the right). Edit the code and the canvas
follows. Edit the canvas and only the matching values in the code change; comments are kept.

- Format reference and AI guide: `docs/scene-format.md`, the single source of the skill.
- JSON Schema: `public/scene.schema.json` (also served at `/scene.schema.json`).
- The flowreel skill: `skills/flowreel/SKILL.md`, with identical copies in `.agents/skills/flowreel/` and
  `.claude/skills/flowreel/` where coding agents find it, and at `/SKILL.md` on the site. To use it everywhere in
  Claude Code, copy the folder into `~/.claude/skills/`. Regenerate all copies with `npm run sync:skill` after editing
  the guide or upgrading `lucide-static`. It ends with the
  complete list of icon names Flowreel has (no others work). Older Lucide names like `alert-triangle` are still
  accepted and read as their current names.
- Examples: `examples/*.scene.yaml`.
- Arrows: hover an item and drag from one of its dots to another item to connect them. Move either item
  and the arrow re-routes. Select an arrow to drag its ends, and double-click it to add a label.
- Flowing arrows and meters: give an arrow `flow: 8` and dots travel along it like live requests, and a
  `meter` (Shapes → Meter, or `meter: RAM` with `level: 0% -> 90%` and `warn: true`) fills up over time.
- Loops: any shape, text, icon or meter can repeat `pulse`, `ping`, `shake`, `blink`, `bounce`, `float` or
  `spin` on its own rhythm, or with `on: arrivals` once per flow dot that reaches it (Properties → Loop).
- Glow: any item, arrows included, can light up with `glow: 3s - 5s` or while a caption is on screen (`glow: step2`),
  optionally `breathe`, and `focus: true` dims everything else like a spotlight (Properties → Glow).
- Background patterns: `grid`, `dots`, `lines`, `plus`, `isometric`, `hexagons` or `rings` behind every item,
  with an optional edge `fade` and a `motion` (`drift`, `breathe`, `wave`, `sweep`). Click **Pattern** in the
  top bar (or the empty canvas) to pick one, or write `pattern: dots` under `canvas:`.

## Moves

Any box, circle, text, icon, meter or image can move: to a new place, or along a line or arrow (a request hopping from
service to service), growing, turning, fading or changing colour on the way. Arrows attached to a moving item
follow it. Drag an item at the playhead to make a move, fine-tune it in Properties → Moves, or write
`moves:` in scene code (see `docs/scene-format.md`). Moves show as blocks on the item's timeline bar.

## Steps

Tell a story as steps. Each step adds, removes and moves items, and shows a caption. Write them as `steps:` in scene
code, with the keys `say`, `add`, `remove`, `move` and `hold`, or build them on the timeline. Steps show in a Steps
lane there: click one to jump to it, drag its edge to change its hold, or add a step. Drag an item while the playhead
is in a step and the change is recorded in that step. See `docs/scene-format.md`.

## Images

Add pictures from Add → Images (upload, drop them on the canvas, or paste). They stay on your device in My images and travel in `.flowreel` files. In scene code, write `image: logo.png` with `fit`, `shape: circle`, `radius`, `border`, `zoom` and `pan`. GIFs play in sync with the timeline and the export.

## Phones and tablets

The editor works by touch on phones and tablets.
- **Phones** (under 900 px wide): the canvas fills the screen with a play/scrub strip under it. **Add**, **Edit**, **Timeline**
  and **Code** open as a sheet over the lower half (drag its handle to make it full height or close it), and **AI** opens the
  AI drawer. Canvas size and length are in **Edit** when nothing is selected.
- **Tablets and small laptops** (900–1279 px): the usual three columns, slimmer, with Download skill and New in the `⋯` menu.
- **Touch:** tap to select, drag to move, and use the corner handles to resize. The selected item shows its connect dots:
  drag from one to another item to add an arrow. Double-tap an arrow to label it. Two fingers zoom and pan the canvas, and
  **Fit** resets the view.

## Make animations with any AI

Click **AI** in the top bar (or **Use with AI** in the Code tab). The drawer walks through six steps:
1. download the Flowreel skill (`SKILL.md`, generated from `docs/scene-format.md`; the repo copy is `skills/flowreel/SKILL.md`);
2. add it to Claude, ChatGPT, Gemini or any other AI;
3. copy the system prompt;
4. fill in the description template;
5. look at the example (or load it);
6. paste the AI's answer back to apply it on the canvas.

**Download skill** in the top bar saves the same file. Run `npm run sync:skill` after editing the guide.

## Sound

- **Sounds** tab in the library: record a voice (with a 3-2-1 countdown), upload your own files (**My sounds**, kept in this
  browser), or use the built-in effects and music.
- Sounds sit on **Voice**, **Music** and **Effects** rows on the timeline: drag to move, drag an edge to trim. Items can also play
  a sound when they appear, leave or loop (Properties).
- The exported MP4 carries the sound as AAC. **More > Save project file** saves a `.flowreel` file with the scene and its
  sound files; **Open project file** loads it anywhere.
- In scene code: `sounds:` and the item keys `sound`, `soundOut` and `loopSound` (see `docs/scene-format.md`).
- Full guide, from using sound to how it works and how to add built-in sounds: [`docs/sound.md`](docs/sound.md). An example
  with a sound on every moment: `examples/cache-sounds.scene.yaml`.

## About page

`/about/` is a static page (`about/index.html`, styled by `src/about/about.css`) that explains what Flowreel is, what it
can do and how to use it, with the title, description, link previews and structured data search engines read. Vite builds
it next to the editor, and the editor links to it from the `⋯` menu. `public/sitemap.xml` and `public/robots.txt` list the
site's pages. Its video, poster and editor screenshot (`src/about/media/`) and the link-preview image
(`public/og-image.png`) come from the real editor: run `node scripts/about-media.mjs` to make them again.
`src/about/about.test.ts` checks the search details, and that the FAQ markup matches the questions the page shows.

## Credits

Built-in sounds: Kenney (CC0), the music sources in `public/sounds/LICENSES.md`, and sounds generated by Flowreel.

Third-party software, including the LGPL-licensed FFmpeg AAC encoder that Mediabunny's encoder package loads for exports in browsers without AAC: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) (the site serves a copy at `/THIRD_PARTY_NOTICES.md`).

## Deployment

Flowreel builds to static files: `npm run build` writes `dist/`, which any static host can serve. Export (video
encoding) only works on HTTPS pages.

The official site deploys from `main` with `.github/workflows/deploy.yml`. It runs the tests, builds, and uploads
`dist/` to an S3 website bucket with `scripts/deploy.sh`, with HTTPS from Cloudflare in front. To do the same by hand:
`npm run build`, then `S3_BUCKET=<bucket> ./scripts/deploy.sh` with AWS credentials that can write to that bucket.
Pull requests run the tests and the build in `.github/workflows/ci.yml`.

## Contributing

Issues, example scenes, docs fixes and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).
Report security problems privately, as [SECURITY.md](SECURITY.md) describes.

## License

[MIT](LICENSE) © 2026 Gulshan Prajapati. Bundled icons, fonts and sounds keep their own open licences: see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
