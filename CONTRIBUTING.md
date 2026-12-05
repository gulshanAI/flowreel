# Contributing to Flowreel

Thanks for helping. Flowreel is an open-source motion graphics editor for videos that explain technical ideas, and
contributions of every size are welcome: a bug report, an example scene, a fix to the docs, or a new feature.

## Ways to help

- **Report a bug.** Open an issue with the scene code (the Code tab) and what you expected to see.
- **Share an example.** A clear `examples/*.scene.yaml` teaches people and AIs how to use a feature.
- **Improve the docs.** `docs/scene-format.md` is the guide behind the AI skill, so a clearer sentence there makes
  every AI write better scenes.
- **Fix or build something.** For anything larger than a small fix, open an issue first so we can agree on the shape.

## Set up

You need Node 22 and npm.

```sh
git clone https://github.com/gulshanAI/flowreel.git
cd flowreel
npm install
npm run dev     # http://localhost:5173
```

Before you open a pull request:

```sh
npm test        # unit tests
npm run build   # type-check and build
```

`npm run test:e2e` runs the browser flows in headless Chrome. It needs Google Chrome, and ffmpeg/ffprobe for the export
check. Run it when you change the editor UI or the export.

## How the project fits together

[`AGENTS.md`](AGENTS.md) has the map of the code and the rules that keep it working. It's written for AI coding
agents, and it's just as useful for people. The short version:

- `docs/scene-format.md` is the single source of the scene-code guide and the AI skill. After editing it, run
  `npm run sync:skill`, and commit the regenerated `SKILL.md` copies with it.
- A change to scene code touches the reader, the resolver, the serializer and patcher, the JSON Schema, the guide
  and an example. `src/scene/examples.test.ts` checks that they agree.
- Drawing is a pure function of the project and the time, so the editor and the exported video always match.
- Scenes and saves made by older versions must keep working, and a scene without a `theme` must look exactly as before.
- Nothing leaves the device: no servers, analytics or uploads.

## Pull requests

- Keep each pull request to one change, with tests for new behaviour.
- Write commit messages like the history: `feat: …`, `fix: …`, `docs: …` or `chore: …`, then a plain sentence that
  says what changed.
- New built-in sounds must be CC0 (see `docs/sound.md`). New fonts must use the SIL Open Font License. Any
  third-party code goes into `THIRD_PARTY_NOTICES.md`.

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
