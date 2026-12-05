# Flowreel: notes for AI agents

Flowreel is an open-source (MIT) motion graphics editor that runs in the browser. It makes short videos that explain
technical ideas. A scene is YAML ("scene code") that a person or any AI writes. The editor turns it into a canvas and a
timeline, keeps code and canvas in sync, and exports an MP4 with sound, all on the device. Live at
https://flowreel.ahabyte.com, source at https://github.com/gulshanAI/flowreel.

This file is for any coding agent working in this repository (Codex, Cursor, Claude Code, Gemini CLI, GitHub Copilot,
Windsurf, opencode, Zed and others). `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` point here.

## Two kinds of task

- **Making a video** (writing or fixing a `.scene.yaml`): use the **flowreel** skill. It is the complete scene-code
  reference: every item, key, animation, theme, sound and icon name, with rules and examples. Agents that support
  Agent Skills find it in `.agents/skills/flowreel/` or `.claude/skills/flowreel/`. Otherwise, read
  `skills/flowreel/SKILL.md`. All three copies are identical.
- **Changing Flowreel itself** (the editor, engine, export, docs): read on.

## Commands

Node 22 and npm (CI uses `npm ci`).

```sh
npm install
npm run dev          # editor at http://localhost:5173 (About page at /about/)
npm test             # unit tests (vitest, src/**/*.test.ts), about 3 s
npm run build        # type-check (tsc --noEmit), then vite build into dist/
npm run test:e2e     # headless Chrome flows; needs Google Chrome, and ffmpeg/ffprobe for the export check
npm run sync:skill   # regenerate the skill copies from docs/scene-format.md (see below)
npx vitest run src/scene/examples.test.ts -t <name>   # check one example scene against the schema and loader
```

Run `npm test` and `npm run build` before you call a change done. CI runs both on every pull request.

## Where things are

| Path | What it holds |
|---|---|
| `src/scene/` | scene code: `read.ts` (YAML → checked scene, with every problem and its path), `format.ts` (keys per kind), `resolve.ts` (scene → project), `serialize.ts`, `patch.ts` and `compare.ts` (project edits → small YAML patches that keep comments) |
| `src/model/` | the project model (`types.ts`), defaults, themes (`theme.ts`), fonts, sounds, images, migrations |
| `src/engine/` | how an item looks at time t: in/out animation, moves, loops, glow, steps. Pure functions |
| `src/render/` | `describe.ts` turns an item at time t into Konva node descriptions, shared by the editor and the export |
| `src/canvas/`, `src/timeline/`, `src/panels/`, `src/ui/` | the editor UI (react-konva canvas, timeline, property panels) |
| `src/store/` | zustand store with undo (zundo); every edit patches the scene code; autosaves to localStorage |
| `src/code/` | the CodeMirror Code tab |
| `src/export/` | MP4 export: frames drawn off-screen with the same descriptions, encoded with Mediabunny |
| `src/audio/`, `public/sounds/` | voice, music and effects: planning, mixing, ducking, recording, the built-in sound pack |
| `src/assets/`, `src/images/` | My sounds and My images (IndexedDB), `.flowreel` project files (a zip) |
| `src/ai/` | the AI drawer: the system prompt and the downloadable skill |
| `about/`, `src/about/` | the static About page (SEO page) |
| `docs/scene-format.md` | the scene-code guide: the single source of the skill |
| `public/scene.schema.json` | JSON Schema of scene code (served at `/scene.schema.json`) |
| `examples/*.scene.yaml` | example scenes; each must pass the schema and load with no problems |
| `docs/superpowers/` | design specs and implementation plans of past features |

## Rules that keep the project working

1. **Never edit a `SKILL.md` by hand.** `skills/flowreel/SKILL.md`, `.agents/skills/flowreel/SKILL.md` and
   `.claude/skills/flowreel/SKILL.md` are generated. Edit `docs/scene-format.md`, then run `npm run sync:skill`.
   Tests fail when the copies and the guide disagree.
2. **A scene-format change touches every layer.** That means the reader (`read.ts`, `format.ts`), the resolver, the
   serializer, patcher and comparer (so a canvas edit round-trips into the code), the JSON Schema, the guide and an
   example. Then run `npm run sync:skill`. `src/scene/examples.test.ts` checks that the examples, the guide and the
   schema agree.
3. **Drawing is a pure function of the project and the time.** No `Date.now()`, `performance.now()` or
   `Math.random()` in `src/engine`, `src/render`, `src/scene` or `src/export`, so the editor and the exported video
   always match frame for frame.
4. **Old scenes and saves must keep working.** A scene that sets no `theme` must look exactly as before. New model
   fields are optional, and the persistence checks accept saves without them.
5. **Nothing leaves the device.** Flowreel has no server. Projects, recordings and images stay in the browser. Don't
   add analytics, uploads or third-party calls without the maintainer asking for them.
6. **Bundled assets need open licences.** Sounds are CC0 (or generated) and listed in `public/sounds/LICENSES.md`.
   Fonts use the SIL Open Font License. Update `THIRD_PARTY_NOTICES.md` and keep `public/THIRD_PARTY_NOTICES.md`
   identical (a test checks this).
7. **Only Lucide icons from `lucide-static` exist.** After upgrading it, run `npm run sync:skill` (it also rewrites
   `src/icons/aliases.json`).

## Writing style

Docs, UI text and error messages use plain, short sentences, say what to do, and name the exact key or value. Follow
the tone of `docs/scene-format.md`. Commit messages are conventional and descriptive, for example
`fix: arrows re-route around items a step adds`, using `feat:`, `fix:`, `docs:` or `chore:`.

## Making a video end to end

1. Write the scene with the flowreel skill. Run its "Check before you hand over a scene" list.
2. Validate: put the file in `examples/` and run `npx vitest run src/scene/examples.test.ts -t <file name>`, or paste
   it into the editor's Code tab, which lists each problem with its line.
3. Export: open it in the editor and use Export, or pack it as a `.flowreel` file (a zip of `flowreel.json`,
   `scene.yaml` and `files/<name>`). `e2e/export.e2e.mjs` shows how to export headlessly.
