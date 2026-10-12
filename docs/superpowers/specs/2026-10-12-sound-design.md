# Sound: voiceover, music, sound effects and files on the device — Design

Date: 2026-10-12
Status: Approved (conversation), ready for planning
Builds on: `2026-10-10-loops-design.md`, `2026-10-10-flow-and-meter-design.md`, `2026-10-10-scene-code-design.md`

## 1. Intent

Flowreel now targets content creators, who post finished videos. A finished reel has sound: a voiceover that explains,
music under it, and effects that land on the moments that matter. This adds all three, plus the place their files live:
on the creator's own device, with no server.

### Decisions made with the user

- **Voice:** record in the browser or upload a file now. AI voice is shown as "coming soon" (a later piece; Hindi needs
  a cloud service, and the in-browser model is English-only and 92 MB+).
- **Effects:** both ways: dropped on the timeline at any moment, **and** attached to an item's moments (appears, leaves,
  each loop cycle, which includes each arriving flow dot). Attached sounds move with the item.
- **Files:** kept on the device in IndexedDB, plus a `.flowreel` project file to back up, move or share a project.
- **Built-in sounds:** only CC0 sounds and sounds generated in the browser, since Flowreel may become commercial. Stock
  sites (Pixabay, Mixkit, ZapSplat, Sonniss, BBC, YouTube library) forbid redistribution in an app.
- **Approach:** one pure **sound plan** shared by the preview and the export, like the shared drawing pipeline, so the
  MP4 sounds exactly like the preview.

### Success criteria

- A creator can record a voiceover while the video plays from the playhead, and it lands on the Voice row where they
  started.
- Music added from the library loops to fill the video, fades in and out, and drops to about 30% while the voice speaks.
- `sound: whoosh` on an item plays a whoosh when it starts to appear; `loopSound: pop` with `on: arrivals` pops once per
  arriving dot, in time with the dot, in the editor and in the MP4.
- The exported MP4 has one AAC 48 kHz stereo track, starting at 0, of the video's length, with the moov box at the front.
- Uploads and recordings survive a reload; a `.flowreel` file opened in another browser restores the scene and its files.
- Scene code reads and writes every new key, keeps comments, and the AI skill lists the exact built-in sound names.

## 2. Model (`src/model/types.ts`)

```ts
export type SoundKind = 'voice' | 'music' | 'effect';
/** A file in My sounds (by its name, e.g. "intro-take-2.webm") or a built-in sound (e.g. "whoosh"). */
export type SoundSource = { file: string } | { builtin: string };

/** A sound placed on the timeline. */
export interface SoundClip {
  /** Unique among items and clips: voice1, music1, sound1, … */
  id: string;
  kind: SoundKind;
  source: SoundSource;
  /** Video time it starts. */
  at: number;
  /** Seconds skipped at the start of the source. */
  trim: number;
  /** Seconds it plays; null = to the end of the source (music that loops: to the end of the video). */
  length: number | null;
  /** 0–2; 1 = 100 %. */
  volume: number;
  fadeIn: number;
  fadeOut: number;
  /** Music: repeat the source to fill `length` (or the video). */
  loop: boolean;
  /** Music: lower to DUCK_LEVEL while a voice clip plays. */
  duck: boolean;
}

/** A sound attached to one of an item's moments. */
export interface ItemSound {
  source: SoundSource;
  volume: number;
}

Item.sounds?: { in?: ItemSound; out?: ItemSound; loop?: ItemSound }
Project.sounds?: SoundClip[]   // absent = none, so older saves stay valid
```

**Defaults** by kind (`newClip(kind, source)`):

| Kind | volume | fadeIn | fadeOut | loop | duck |
|---|---|---|---|---|---|
| voice | 1 | 0 | 0 | false | false |
| music | 0.3 | 1 | 2 | true | true |
| effect | 1 | 0 | 0 | false | false |

`ItemSound.volume` defaults to 1. `loop` and `duck` are only meaningful for music; the reader refuses them elsewhere.

**Ids:** clips share the item id space (`uniqueId` over items and clips), with bases `voice`, `music` and `sound`. One
`selectedId` can then select either an item or a clip.

**Limits** (`src/model/limits.ts`): volume 0–2, fades 0–10 s, trim ≥ 0, length ≥ 0.05 s, `at` 0 to the video length.
Uploads: 50 MB and 10 minutes per file. The video length limit (1–120 s) is unchanged.

## 3. Files on the device (`src/assets/`)

### Store (`store.ts`)

- IndexedDB database `flowreel`, object store `files`, key = name. Record:
  `{ name, mime, size, duration, peaks: number[], blob, added }`. `peaks` is the waveform: the largest absolute sample
  per 1/50 s, 0–1, rounded to 2 decimals.
- **Names:** from the file name, lowercased, spaces and other characters → `-`, extension kept:
  `/^[a-z0-9][a-z0-9_-]*\.[a-z0-9]+$/`. A clash adds `-2`, `-3`, … before the extension. Recordings are `voice-N.<ext>`.
- **API:** `listFiles()`, `getFile(name)`, `addFile(file | blob, preferredName) → name`, `removeFile(name)`, `usage()`
  (sum of sizes, plus `navigator.storage.estimate()` when available).
- `navigator.storage.persist()` is requested when the first file is added. The result isn't shown unless it is refused
  (then My sounds says "The browser may clear these files; save a project file to keep a copy").
- My sounds is device-wide (not per project), so a creator's intro jingle is there for every project.
- Removing a file asks first, and says when the current project uses it (its clips and item sounds become missing).
- IndexedDB unavailable (private windows in some browsers): files stay in memory for the session, with a notice.

### Decoding (`decode.ts`)

- One shared cache `name → AudioBuffer` at 48 kHz.
- `decodeAudioData` first; when it fails (e.g. a Chrome WebM recording in Safari), Mediabunny `Input` + `BlobSource` +
  `AudioBufferSink`; when both fail, the error names the file.
- On add, the file is decoded once to get `duration` and `peaks`. A file that doesn't decode isn't added.

### Built-in sounds (`src/audio/builtins.ts`, `public/sounds/`)

- **From files:** The shipped pack is 27 file effects plus 6 generated ones and 3 music loops (the plan narrowed the original 40–60 effects target), chosen from Kenney's CC0 packs (Interface Sounds, UI Audio, Impact Sounds, Digital
  Audio, Music Jingles), and 3–5 CC0 music loops from OpenGameArt, each license page checked. Re-encoded with ffmpeg to
  MP3, 48 kHz (mono for effects, stereo for music), loudness-matched. If no good CC0 loops are found, music ships with
  Kenney jingles only and uploads.
- **Generated** (`src/audio/synth.ts`, pure: returns `Float32Array` channels from a fixed seed, no Web Audio): `whoosh`,
  `swoosh`, `riser`, `riser-long`, `ding`, `chime`. Band-passed noise with a moving centre frequency for the whooshes and
  riser (the riser adds a rising sawtooth), decaying sines for ding and chime.
- `public/sounds/manifest.json`: `[{ name, category, file?, generated?, duration, description, source, author, license }]`.
  Categories: `whoosh`, `pop`, `click`, `notify`, `success`, `error`, `impact`, `glitch`, `typing`, `riser`, `jingle`,
  `music`. Names are lowercase-hyphen, variants numbered (`pop`, `pop-2`, `pop-3`).
- `typing` is a set of 4–6 key-tick variants played as one name (see §4).
- `public/sounds/LICENSES.md` lists every file's source URL, author, license and download date. Kenney's `License.txt`
  is kept.
- A test checks: manifest names = files on disk = generated names = the list in SKILL.md, and every entry has a CC0 or
  generated license.

### Project file (`src/assets/projectFile.ts`)

- A zip (fflate, store mode, no compression) with `flowreel.json` (`{ version: 1, files: [{ name, mime }] }`),
  `scene.yaml`, and `files/<name>` for every file the project uses. Built-in sounds aren't copied.
- **Save project file** and **Open project file** in the top bar (and the ⋯ menu / phone menu). Saving uses an
  `<a download>` blob link, named after the project (`my-video.flowreel`).
- Opening adds each file to My sounds (a same-named file with the same size and bytes is reused; a different one is
  renamed and the scene's references follow), then applies the scene.
- The existing `.scene.yaml` download stays text only.

## 4. The sound plan (`src/audio/plan.ts`, pure)

```ts
interface SoundEvent {
  source: SoundSource;
  at: number;        // video time it starts
  offset: number;    // seconds into the source
  duration: number;  // seconds it plays
  /** Gain over time, as [videoTime, gain] points; linear between them. */
  gain: [number, number][];
}
soundPlan(project, durationOf: (source) => number | undefined): { events: SoundEvent[]; missing: SoundSource[] }
```

- **Clips:** `duration = length ?? (sourceDuration − trim)`, cut at the video's end. Music with `loop` repeats the
  `[trim, sourceEnd]` section back to back until `at + length` (or the video's end). Gain: `volume`, a linear fade in
  over `fadeIn` from `at`, a fade out over `fadeOut` ending at the clip's end, and a 10 ms ramp at both ends of every clip and item sound (repeats of looping music join without a dip, so seamless loops stay seamless),
  so cuts don't click.
- **Ducking:** voice spans `[at − 0.15, end + 0.3]` are merged. Music with `duck` is multiplied by `DUCK_LEVEL = 0.3`
  inside them, with 0.25 s ramps.
- **Item sounds:**
  - `in`: at `item.start`;
  - `out`: at `item.end − outDur` (only when the item has an out animation; otherwise at `item.end`);
  - `loop`: at each cycle start. Rhythm cycles come from a new `cycleStarts(item, loop, timing, until)` in
    `src/engine/loop.ts` (the starts `activeCycles` already uses); arrival cycles from the same `flowArrivals` timing.
  - Only within the item's `[start, end]` and the video.
- **Typing:** the built-in `typing` on an item's `in` whose in-animation is `typewriter` plays one tick per typed
  character (spaces skipped) at the moment it appears, cycling the variants with a seeded order. Elsewhere `typing`
  plays one longer burst. Ticks are at least `TYPING_GAP = 0.035` s apart, so very fast typing ticks on fewer letters.
- **Limits:** per item, a start less than `MIN_GAP = 0.12` s after its previous kept start is dropped; at most
  `MAX_VOICES = 24` item sounds sound at once (later ones are dropped; clips on the timeline are never dropped).
- **Missing sources** (a file not on this device, or a name no longer built in) produce no events and are listed in
  `missing`.

## 5. Preview (`src/audio/engine.ts`)

- One `AudioContext({ sampleRate: 48000 })`, created on the first Play (browsers need a tap). Master chain: a gentle
  `DynamicsCompressorNode` (so many sounds at once don't distort), then the destination. The export uses the same chain.
- `scheduleInto(context, plan, buffers, from, when)` (shared with export): for each event overlapping `[from, ∞)`, an
  `AudioBufferSourceNode` → `GainNode` with the gain points as `setValueAtTime` / `linearRampToValueAtTime`, started at
  `when + (event.at − from)` (or at once, with a later offset, for events already under way).
- **Clock:** while playing, the playhead is `from + (context.currentTime − startedAt)`. `usePlayback` reads this clock
  when the engine runs and falls back to `performance.now()` when Web Audio is unavailable.
- **Changes:** pausing or scrubbing stops every node. An edit during playback that changes the plan (compared as JSON)
  reschedules from the current time, at most every 150 ms. Sources still loading start late, at the right offset.
- Scrubbing is silent.
- iPhone: `navigator.audioSession.type = 'playback'` where supported, so the silent switch doesn't mute it.

## 6. Recording (`src/audio/record.ts`, `RecordButton`)

- `getUserMedia({ audio: { noiseSuppression, echoCancellation: false, autoGainControl: false } })`, with
  `noiseSuppression` on by default (a toggle in the record popover).
- `MediaRecorder` with the first supported of `audio/webm;codecs=opus`, `audio/mp4`, `audio/ogg;codecs=opus`.
- **Flow:** Record → a 3-2-1 countdown over the canvas → the video plays from the playhead with every sound muted, and a
  red dot and timer show → Stop (the button, Esc, or the end of the video) → the recording is saved to My sounds as
  `voice-N.<ext>` → a voice clip is added at the playhead where recording started, and selected.
- Cancel during the countdown records nothing. Microphone blocked: a message on how to allow it. Space while recording
  stops it.

## 7. Export (`src/export/exportMp4.ts`, `src/audio/mix.ts`)

- `renderMix(project)` builds the plan, loads every buffer, and renders it with `scheduleInto` in an
  `OfflineAudioContext(2, ceil(duration · 48000), 48000)` with the same master chain. Returns `null` when the plan has no
  events.
- The MP4 gets `new AudioBufferSource({ codec: 'aac', quality: QUALITY_HIGH })` (128 kbps) via `addAudioTrack` before
  `start()`, the mix added once at 0, and `new Mp4OutputFormat({ fastStart: 'in-memory' })`.
- **AAC:** `canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000 })`; when false (Firefox, Linux), the
  `@mediabunny/aac-encoder` extension is imported on demand and registered, then checked again. When still false, the
  dialog offers **Export without sound**, saying why.
- **Dialog:** a "Sound" line (`Voice, music and 12 effects` / `No sound`); missing files are listed before export
  ("left out: intro-take-2.webm"); progress covers mixing (the first 10 %) and frames.
- Projects without sound export exactly as today (no audio track).

## 8. Editing

### Library: Sounds

- The left panel (and the phone's Add sheet) gets a **Shapes | Sounds** switch at the top.
- **Sounds** lists: **Effects** by category, **Music**, **My sounds** (with the space used, and Upload), **Record
  voice**, and **AI voice — coming soon** (disabled, with a one-line note).
- Each row: a play button (previews the sound; tapping again stops), the name, its length.
- Clicking a row adds a clip at the playhead. Its row comes from the sound: built-in music → Music, other built-ins →
  Effects, recordings → Voice, uploads by length (over 20 s → Music, otherwise Effects). A clip's row can be changed in
  Properties (Row: Voice / Music / Effects).
- Dragging a row onto the timeline adds a clip at the drop time on that row; onto an item on the canvas attaches it as
  that item's `in` sound.

### Timeline

- Under the item rows: **Voice**, **Music** and **Effects** rows. With no sounds yet, one collapsed "Sounds" row says
  "Add sounds from the library".
- A clip bar shows its waveform (`peaks`), its name, and fades as shaded ends. Drag to move (`at`); drag the left edge to
  trim (`at` and `trim` together); drag the right edge to set `length`. Each gesture is one undo step. A missing file's
  bar is striped red and titled "missing on this device".
- Items with sounds show a small speaker mark at each sound's moment on their bar (display only).
- A voice clip running past the end shows **Lengthen video to fit** (up to the 120 s limit; beyond it, a note).

### Properties

- **A selected clip:** Row (Voice / Music / Effects), Source (name, preview, **Replace…**), Start, Trim, Length (or "to the end"), Volume (0–200 %),
  Fade in, Fade out; for music, **Loop** and **Lower under voice**; Delete.
- **Every item:** a **Sound** section: **When it appears**, **When it leaves** and (with a loop) **Each loop cycle**, each
  a sound picker (none, built-in by category, My sounds) and a volume.

### Store

- `addClip`, `updateClip`, `removeClip`, `duplicate` and Delete work on clips through the shared `selectedId`.
- `removeItem` keeps item sounds with the item (they go with it). Removing a file from My sounds doesn't edit the project;
  its references show as missing.
- `normalizeClip` clamps to the limits and rounds times and volumes to hundredths.
- **Persistence:** `isProject` validates `sounds` and `Item.sounds` when present.

## 9. Scene code

```yaml
canvas: { size: 9:16, length: 20 }
sounds:
  - voice: intro-take-2.webm   # a file in My sounds (it has an extension)
    at: 0.5
  - music: lofi-loop           # built in (no extension)
    volume: 30%
    fade: 1s                   # or fadeIn / fadeOut
  - id: hit
    sound: riser               # an effect
    at: 7.5s
    trim: 0.2s
    length: 1.5s
items:
  - id: title
    text: How caching works
    sound: whoosh              # when it starts to appear; `sound: whoosh 60%` sets its volume
    soundOut: swoosh           # when it starts to leave
  - id: server
    box: Server
    loop: pulse
    on: arrivals
    loopSound: pop             # each cycle: here, each arriving request
```

- **Top-level `sounds:`** is a list. Each entry has exactly one of `voice`, `music` or `sound` (the kind), whose value
  is the source: a name with an extension is a file in My sounds, otherwise a built-in name.
- **Clip keys:** `id`, `at` (seconds or a time, default 0), `trim`, `length`, `volume` (`30%`, or a number 0–2), `fade`
  (both fades), `fadeIn`, `fadeOut`, and for music `loop` and `duck` (true/false).
- **Item keys** (every kind): `sound`, `soundOut`, `loopSound` (only with `loop`). Value: `<name>` or `<name> <volume>%`.
- **Problems the reader reports:** an unknown built-in name (did-you-mean over the built-in list), an entry with none or
  several kind keys, an unknown key, `loop`/`duck` on a voice or effect, `loopSound` without `loop`, a volume outside
  0–200 % (and `volume: 30` → "write 30% for thirty percent"), a bad time, `fade` together with `fadeIn`/`fadeOut`, an id
  clashing with an item's.
- **Missing files aren't problems.** The scene applies; the Code panel shows a non-blocking warning on that line
  ("intro-take-2.webm isn't on this device: add it to My sounds or open the .flowreel project file"), and the timeline
  marks the clip missing.
- **Ids:** entries without `id` get `voice1`, `music1`, `sound1`, … in order, after item ids are taken.
- **Writing back:** the serializer writes `sounds:` after `defaults`, before `items`, only when there are clips; defaults
  for the kind are left out (`volume: 30%` isn't written for music). Volumes are written as percentages, times as
  numbers like other times.
- **Patching:** clips are restructured by id like items (added, removed, reordered), and each clip is patched key by key,
  keeping comments. Item sound keys are patched like the loop keys.
- **Docs and AI support:** the guide gets a **Sounds** section after Glow, and a writing rule ("One sound per moment
  that matters: whoosh for things entering, pop for boxes, typing on typewriter text, a riser before the reveal; music at
  20–35 %; never a sound on every item"). The JSON Schema, SKILL.md (with **Sound names**: each built-in name, category
  and a short description, generated like the icon list) and the system prompt are updated. `examples/traffic.scene.yaml`
  pops on every request; a new `examples/voiceover.scene.yaml` shows clips.

## 10. Phones and tablets

- Sounds is a tab of the Add sheet; Record voice works there too (the countdown and timer over the canvas).
- Sound rows are in the Timeline sheet; clip Properties in the Edit sheet.
- Touch: drag a clip by its body, trim by its edges (larger hit areas on `pointer: coarse`), as for item bars.

## 11. Testing

- **Unit:**
  - plan: clip trim and length, music looping, fades and de-click ramps, ducking, item `in`/`out`/loop timing,
    arrivals in step with `flowArrivals`, typing ticks, `MIN_GAP` and `MAX_VOICES`, cut at the video's end, missing
    sources;
  - `cycleStarts` against `activeCycles`;
  - synth: identical output for the same seed, length, no clipping, non-silent;
  - asset names and clashes; the store through an in-memory backend (the store takes its backend as a parameter);
  - project file zip round trip, renaming on clash;
  - scene read / resolve / serialize / compare / patch for every new key, including comment keeping, ids, missing files;
  - persistence validation; store clip actions and undo;
  - builtins manifest = files = SKILL.md list, licenses present; schema and examples.
- **End to end** (`e2e/sound.e2e.mjs`, Chrome with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`,
  whose fake microphone plays a beep):
  - add an effect at the playhead and attach `whoosh` to a box from Properties; the code shows both;
  - record 2 s of voice; a voice clip with a waveform appears and survives a reload;
  - save a `.flowreel` file, clear storage, open it: the clip's file is back;
  - export: ffprobe shows an AAC 48 kHz stereo stream of the video's length; loudness (ffmpeg `astats` over short
    windows) is high where the whoosh and the recording are and near silence where nothing plays.
- Existing unit and e2e runs keep passing; a project without sounds exports the same frames as before and no audio track
  (the file now has its header at the front).

## 12. Risks checked first while building

- **Chrome recordings in Safari:** verify `decodeAudioData` on WebM/Opus in Safari 26; the Mediabunny fallback covers it
  if not.
- **AAC extension licence:** `@mediabunny/aac-encoder` is MPL-2.0; confirm the licence of the FFmpeg AAC code inside it
  (expected LGPL, acceptable as a separately loaded module). If not acceptable, those browsers export without sound, with
  the message.

## 13. Out of scope

- AI voice (shown as coming soon), text-to-speech of any kind.
- Splitting or cutting clips, volume keyframes, audio effects (EQ, reverb), stereo panning.
- Sounds on glow windows; sound while scrubbing.
- Searching Freesound or any online library from the app.
- Linking a folder on disk (File System Access), cloud storage, raising the 120 s limit.
- Captions from the voiceover (the next piece after this).
