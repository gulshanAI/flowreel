# Sound in Flowreel

Flowreel videos can have a **voiceover**, **music** and **sound effects**. You hear them while you preview, and the
exported MP4 carries them as an AAC sound track. Everything happens in the browser: sound files stay on the creator's
device and are never uploaded.

This guide covers using sound, writing it in scene code, the built-in sounds, how it works inside, and how to change it.
The scene-code reference for every key is the **Sounds** section of [`scene-format.md`](scene-format.md#sounds).

**Contents**

1. [Using sound](#1-using-sound)
2. [Scene code](#2-scene-code)
3. [Built-in sounds](#3-built-in-sounds)
4. [How it works](#4-how-it-works)
5. [Browsers and requirements](#5-browsers-and-requirements)
6. [For developers](#6-for-developers)
7. [Licenses](#7-licenses)
8. [Troubleshooting](#8-troubleshooting)
9. [Known limitations](#9-known-limitations)
10. [History](#10-history)

---

## 1. Using sound

### Add a sound

1. In the left panel, switch from **Shapes** to **Sounds**. On a phone, it's the Add tab.
2. Press the **▶** button on any row to listen to a sound first.
3. Click a sound's name to add it at the playhead. It lands on the right row:

   | Sound | Row |
   |---|---|
   | Built-in music | Music |
   | Other built-in sounds | Effects |
   | Your recordings (`voice-1.webm`, …) | Voice |
   | Your uploads longer than 20 s | Music |
   | Your shorter uploads | Effects |

You can also **drag** a sound onto a timeline row, or onto a box, text or icon on the canvas. Dropping it on an item
makes the sound play when that item appears.

### My sounds

**Upload** adds your own audio files: MP3, WAV, M4A/AAC, OGG or WebM, up to 50 MB and 10 minutes each. They are kept in
this browser on this device, together with your recordings. The total space they use is shown next to the heading.

- To remove a file, use its bin icon. Flowreel warns you if the current project uses it; those sounds then stay silent
  until the file is added again.
- The browser may clear site data when the disk is nearly full, or in Safari after 7 days without a visit. To keep a
  safe copy, save a project file (see [Save and open project files](#save-and-open-project-files)).

### Record a voiceover

1. Move the playhead to where the voice should start.
2. Press **Record voice** at the top of Sounds, and allow the microphone the first time.
3. After a **3-2-1** countdown the video plays from the playhead and recording starts. Every other sound is muted so it
   doesn't end up in your take.
4. Stop with the **Stop** button, **Space** or **Esc**. It also stops at the end of the video.

The take is saved to My sounds as `voice-1.webm` (`.m4a` in Safari) and placed on the Voice row where you started.

- **Reduce background noise** is on by default. Turn it off for a clean studio microphone.
- If the playhead is within 0.5 s of the end, recording starts from the beginning instead.
- **Esc** during the countdown cancels it.
- If you start a new project or open another one while recording, the take is still saved to My sounds but isn't placed
  in the video, and Flowreel tells you so.
- If saving the take fails (for example, the device is full), a **Download recording** button keeps it.

AI voice is shown as **coming soon**.

### Sounds on the timeline

The **Voice**, **Music** and **Effects** rows sit under the item rows. Each clip shows its waveform, its name, and its
fades as shaded ends.

- **Drag** a clip to move it.
- **Drag its left edge** to trim the start, or its **right edge** to set its length.
- A clip whose file isn't on this device is striped red and silent.
- If the voice runs past the end of the video, **Lengthen video to fit** appears (**Fit** on a phone). It can lengthen
  the video up to the 120 s limit.

Items that have sounds show small dots on their timeline bar at the moments their sounds play.

### Clip settings

Select a clip to edit it in Properties:

| Setting | What it does |
|---|---|
| Row | Voice, Music or Effects. Moving a clip to Music turns on Loop and Lower under voice. |
| Sound | Any built-in sound or file in My sounds, with a listen button |
| Start | When it starts, in seconds |
| Trim | Seconds skipped at the start of the sound |
| Length | How long it plays; **To the end** plays the whole sound |
| Volume | 0–200 % |
| Fade in, Fade out | 0–10 s |
| Loop to fill | Music only: repeats to fill its length, or the video |
| Lower under voice | Music only: drops to 30 % while a voice clip plays |

New music starts at 30 % volume with a 1 s fade in and a 2 s fade out, loops, and gets quieter under the voice.
Voice and effects start at 100 % with no fades. **Delete** (⌫) and **Duplicate** (⌘D) work on a selected clip.

### Music: every way to have it

| You want | How, in the editor | In scene code |
|---|---|---|
| A built-in track under the whole video | Sounds → **Music** → click `music-calm` (calm, best under a voice), `music-tech` (techno, tech topics) or `music-upbeat` (energetic). It loops to the end, fades in and out, and gets quieter under the voice. | `- music: music-calm` |
| Your own track | **Upload** it to My sounds and click it. Tracks longer than 20 s go to the Music row; otherwise set **Row** to Music. | `- music: my-song.mp3` |
| A different track per act | Add two music clips. Drag the first one's right edge to where act 1 ends, and drag the second to where act 2 starts. Overlapping their fades makes a crossfade. | `length:` on the first, `at:` on the second |
| Music that plays once and ends | Untick **Loop to fill** | `loop: false` |
| Start inside the track, for example at the drop | Drag the clip's left edge, or set **Trim** | `trim: 8s` |
| Keep the music level while the voice speaks | Untick **Lower under voice** | `duck: false` |
| Louder, softer, longer or shorter fades | **Volume** (20–35 % works for most reels), **Fade in**, **Fade out** | `volume: 25%`, `fade: 2`, or `fadeIn`/`fadeOut` |
| A short sting instead of a bed | Use a jingle (`jingle-intro`, `jingle-outro`, `jingle-short`, `jingle-win`). They go on the Effects row. | `- sound: jingle-intro` |
| No music | Leave it out. A voiceover alone or effects alone are fine. | — |

Two music clips can play at once, so limit each one's length unless you want them to overlap. The scene-code guide has
a full two-act example with a crossfade and jingles: the **Music** section of [`scene-format.md`](scene-format.md#music).

### Sounds on an item's moments

Every item has a **Sound** section in Properties:

| Moment | Plays |
|---|---|
| Appears | When the item starts to appear |
| Leaves | When the item starts to leave |
| Each loop | At the start of every loop cycle; only shown when the item has a loop |

With a loop set to **Arriving dots**, the loop sound plays once per dot that reaches the item. For example, a server can
pop on every request.

- `typing` on a text with a **Typewriter** in-animation ticks once per letter as it types.
- One item plays a sound at most every 0.12 s, so busy traffic never turns into noise.

### Save and open project files

A `.flowreel` file is one file holding the scene and its own sound files. Use it to keep a backup, move a project to
another device, or send it to someone.

- **Save project file** and **Open project file** are in the **⋯** menu of the top bar.
- Saving tells you if any file wasn't on this device and so couldn't be included.
- Opening asks first, because it replaces the current project (undo brings it back). It adds the files to My sounds
  and renames any whose name is taken; the scene follows the new names.
- Opening skips files it can't read and lists them. A file that isn't a Flowreel project, is damaged, or is over
  512 MB is refused with a message.

### Export

The export dialog shows a **Sound** line, for example "Voice, music and 12 effects", and **AAC** in the Format line.
Sounds that aren't on this device are listed as left out before you start. The first part of the progress bar is
"Mixing sound…". If the browser can't encode AAC even with Flowreel's add-on, the dialog offers **Export without
sound**.

### Tips for good sound

- One sound per moment that matters:
  - `whoosh` or `swoosh` for things flying in;
  - `pop` for boxes appearing;
  - `typing` on typewriter text;
  - `riser` before a reveal;
  - `ding` or `chime` for a result;
  - `error` for a failure.
- Keep music at 20–35 %, and never put a sound on every item.
- A full example is [`examples/cache-sounds.scene.yaml`](../examples/cache-sounds.scene.yaml). It uses a whoosh on the
  title, pops for each part, typing on captions, a thud for the slow lookup, a riser before the reveal, success and zap
  on the cache hit, a chime for the takeaway, quiet music and an outro jingle.

---

## 2. Scene code

Sound is part of scene code, so people and any AI can write it. Timeline sounds go in a top-level `sounds:` list, after
`canvas` and before `items`. Item sounds are keys on the item.

```yaml
canvas: { size: 9:16, length: 20 }
sounds:
  - voice: my-voiceover.m4a   # a file in My sounds (it has an extension)
    at: 0.5
  - music: music-calm         # built in (no extension)
    volume: 25%
  - sound: riser              # an effect
    at: 7.5s
items:
  - id: title
    text: How caching works
    sound: whoosh             # when it starts to appear
    soundOut: swoosh 60%      # when it starts to leave, at 60 %
  - id: server
    box: Server
    loop: pulse
    on: arrivals
    loopSound: pop            # on every request that reaches it
```

| Where | Keys |
|---|---|
| `sounds:` entries | One of `voice`, `music` or `sound` (the row), plus `id`, `at`, `trim`, `length`, `volume` (`30%` or 0–2), `fade` or `fadeIn`/`fadeOut`, and for music `loop` and `duck` |
| Items | `sound`, `soundOut`, and `loopSound` (needs `loop`; not on lines or arrows). The value is a name with an optional volume: `whoosh` or `whoosh 60%`. |

- A name with an extension (`intro.webm`) is a file in My sounds. Anything else is a built-in name from
  [Built-in sounds](#3-built-in-sounds).
- A file that isn't on this device doesn't stop the scene. The Code tab shows a warning on that line, and the status
  reads "1 sound file not on this device".
- Entries without an `id` get `voice1`, `music1`, `sound1`, … Ids are shared with items, so no clip can reuse an item's
  id, and no item can reuse a clip's.
- Editing in the editor changes only the keys that differ and keeps your comments, as for items.
- The JSON Schema (`public/scene.schema.json`) and the AI skill (`skills/flowreel/SKILL.md`) cover all of this. The skill
  has three parts for sound:
  - the exact **Sound names**;
  - a **Choosing sounds** table that maps each kind of moment to fitting sounds and volumes;
  - a **Music** section with every way to use music.

  The AI system prompt (`src/ai/prompts.ts`) tells the AI to use them, and to use a file name only when the user gives one.

---

## 3. Built-in sounds

All built-in sounds are either **CC0** (free for any use, no credit needed) or **generated by Flowreel's code**. The
files live in `public/sounds/` as 48 kHz MP3s and are loaded the first time they're used. Generated sounds are made in
code and need no download. The full source list is in [`public/sounds/LICENSES.md`](../public/sounds/LICENSES.md).

This table is generated from `public/sounds/manifest.json` by `npm run sync:skill`; don't edit it by hand.

<!-- sound-names:start -->
| Name | Category | Length | What it is | Source |
|---|---|---|---|---|
| `whoosh` | Whooshes | 0.6 s | Air rushing past: something flies in | generated by Flowreel |
| `swoosh` | Whooshes | 0.35 s | A quick, bright swipe | generated by Flowreel |
| `pop` | Pops | 0.19 s | A soft pop: a box appears | Kenney, CC0 |
| `pop-2` | Pops | 0.16 s | A rounded pluck: a dot lands | Kenney, CC0 |
| `pop-3` | Pops | 0.21 s | A quick maximise pop: a card opens | Kenney, CC0 |
| `click` | Clicks and ticks | 0.09 s | A clean UI click | Kenney, CC0 |
| `click-2` | Clicks and ticks | 0.08 s | A softer UI click | Kenney, CC0 |
| `tick` | Clicks and ticks | 0.06 s | A tiny tick | Kenney, CC0 |
| `switch` | Clicks and ticks | 0.39 s | A switch flick | Kenney, CC0 |
| `toggle` | Clicks and ticks | 0.14 s | A toggle snapping on | Kenney, CC0 |
| `typing` | Typing | 0.05 s | Key ticks, one per typed letter | Kenney, CC0 |
| `ding` | Notifications | 1.2 s | A single clear bell | generated by Flowreel |
| `notify` | Notifications | 0.12 s | A short bong: something to notice | Kenney, CC0 |
| `notify-2` | Notifications | 0.28 s | A glassy chime: a new message | Kenney, CC0 |
| `chime` | Success | 1.6 s | Two rising bell notes: done, correct | generated by Flowreel |
| `success` | Success | 0.29 s | A bright confirmation: it worked | Kenney, CC0 |
| `success-2` | Success | 0.47 s | A rising power-up: level done | Kenney, CC0 |
| `error` | Errors | 0.16 s | A short error buzz | Kenney, CC0 |
| `error-2` | Errors | 0.53 s | A longer error tone | Kenney, CC0 |
| `thud` | Impacts | 0.53 s | A soft heavy thud | Kenney, CC0 |
| `thud-2` | Impacts | 0.57 s | A second soft thud | Kenney, CC0 |
| `impact` | Impacts | 0.16 s | A light hit: something lands | Kenney, CC0 |
| `punch` | Impacts | 0.43 s | A punchy hit | Kenney, CC0 |
| `glitch` | Glitches | 0.55 s | A low random glitch | Kenney, CC0 |
| `glitch-2` | Glitches | 0.44 s | A phase-jump glitch | Kenney, CC0 |
| `zap` | Glitches | 0.54 s | A phaser zap | Kenney, CC0 |
| `zap-2` | Glitches | 1.02 s | A long electric zap | Kenney, CC0 |
| `riser` | Risers | 2 s | Tension building for 2 s before a reveal | generated by Flowreel |
| `riser-long` | Risers | 4 s | A 4 s build-up | generated by Flowreel |
| `jingle-intro` | Jingles | 1.55 s | A steel-drum jingle to open a reel | Kenney, CC0 |
| `jingle-outro` | Jingles | 1.39 s | A steel-drum jingle to close a reel | Kenney, CC0 |
| `jingle-win` | Jingles | 1.05 s | A bright 8-bit win jingle | Kenney, CC0 |
| `jingle-short` | Jingles | 0.56 s | A short pizzicato sting | Kenney, CC0 |
| `music-calm` | Music | 33.6 s | Calm, dreamy ambient loop | isaiah658, CC0 |
| `music-tech` | Music | 90 s | Loopable techno for tech explainers | Sudocolon, CC0 |
| `music-upbeat` | Music | 61.62 s | Upbeat loop with a driving chord progression | zesona, CC0 |
<!-- sound-names:end -->

`typing` has several takes, played in turn so neighbouring ticks never sound the same.

---

## 4. How it works

### The idea: one sound plan

The visuals already worked this way: one drawing pipeline feeds both the editor and the MP4, which is why they always
match. Sound follows the same rule. One pure function, the **sound plan**, turns the project into a list of sound
events. Each event says what to play, when, from which point, for how long, and how loud over time. The preview plays
that list live, and the export renders the same list offline.

```
            ┌───────────── soundPlan(project, sources) ─────────────┐
 Project ──►│ clips: span, loops, fades, lowering under the voice    │──► events
 (store)    │ items: appear / leave / loop cycles / arriving dots,   │
            │        typing ticks, limits, missing sources           │
            └───────────────┬───────────────────────────┬────────────┘
                            ▼                           ▼
        Preview: AudioContext + scheduleInto   Export: OfflineAudioContext + scheduleInto
        (the playhead follows the audio clock)  ──► one 48 kHz stereo track ──► AAC in the MP4
                     both through masterChain (gentle compressor, then a 0.72 gain)
```

### Where the code lives

| Area | Files |
|---|---|
| Model and limits | `src/model/types.ts` (`SoundClip`, `ItemSound`, `Item.sounds`, `Project.sounds`), `src/model/sound.ts` |
| Store actions | `src/store/editorStore.ts`: `addClip`, `updateClip`, `removeClip`, `duplicateClip`; Delete and ⌘D work on clips |
| Saved projects | `src/store/persistence.ts` validates clips and item sounds |
| Sound plan | `src/audio/plan.ts`, `src/audio/envelope.ts`, `cycleStarts` in `src/engine/loop.ts` |
| Built-in sounds | `public/sounds/manifest.json`, `src/audio/builtins.ts`, `src/audio/synth.ts` (generated sounds) |
| Loading and decoding | `src/audio/buffers.ts` (`loadBuffer`, `planSources`, `peaksFor`), `src/audio/decode.ts` |
| Preview | `src/audio/schedule.ts` (`scheduleInto`, `masterChain`), `src/audio/engine.ts` (`audioEngine`), `src/app/usePlayback.ts` |
| Export | `src/audio/mix.ts` (`renderMix`), `src/export/exportMp4.ts`, `src/export/ExportDialog.tsx`, `src/export/soundSummary.ts` |
| My sounds | `src/assets/store.ts` (IndexedDB or memory), `src/assets/files.ts` (`useFiles`), `src/assets/names.ts`, `src/assets/peaks.ts` |
| Project files | `src/assets/projectFile.ts` (pack and unpack), `src/assets/projectFileActions.ts` (save and open) |
| Recording | `src/audio/record.ts`, `src/audio/useRecorder.ts`, `src/audio/RecordButton.tsx`, `src/audio/RecordOverlay.tsx` |
| Library | `src/panels/SoundsPanel.tsx`, `src/panels/LibraryPanel.tsx` (Shapes \| Sounds), `src/panels/libraryDrag.ts` |
| Timeline | `src/timeline/SoundRows.tsx`, `src/timeline/Waveform.tsx`, `src/timeline/soundTimeline.ts` |
| Properties | `src/panels/ClipProperties.tsx`, `src/panels/SoundSection.tsx`, `src/panels/SoundPicker.tsx` |
| Scene code | `src/scene/format.ts`, `read.ts`, `resolve.ts` (reading); `serialize.ts`, `compare.ts`, `patch.ts` (writing back); `missing.ts` (warnings) |

### The plan's rules

| Rule | Value |
|---|---|
| Ramp at both ends of every clip and item sound, so cuts never click | 10 ms (`DECLICK`) |
| A music clip loops to fill its length or the video. Repeats join without a dip. | sources shorter than 0.25 s play once (`MIN_LOOP`) |
| Music with Lower under voice drops under each voice clip, from 0.15 s before it to 0.3 s after, with 0.25 s ramps | to 30 % (`DUCK_LEVEL`) |
| One item's sounds are at least this far apart | 0.12 s (`MIN_GAP`) |
| Typing ticks of one item are at least this far apart | 0.035 s (`TYPING_GAP`) |
| `typing` on anything but typewriter text | a burst of 10 ticks, 0.09 s apart |
| Item sounds playing at once, at most; clips on the timeline are never dropped | 24 (`MAX_VOICES`) |
| Loop sounds only while the item is on screen; cycles before it appears are silent | — |
| Sounds are cut at the end of the video. Missing files are listed and skipped. | — |

### Preview

- **Starting audio:**
  - One `AudioContext` at 48 kHz is created on the first Play, because browsers need a tap first.
  - A project with no sounds never touches Web Audio, so a silent animation won't stop music in another app.
  - On iPhone the audio session is set to "playback", so the silent switch doesn't mute the preview.
- **Following the playhead:**
  - While sound plays, the playhead follows the audio clock, so picture and sound stay together.
  - The clock starts 50 ms ahead (`LEAD`), so the first sounds aren't scheduled in the past.
  - At Play the picture waits until the audio clock first moves, for up to 300 ms (`WAIT_AT_PLAY`).
  - If the audio clock stalls, the picture keeps moving on the wall clock. When the clock moves again, the sounds
    re-anchor once, so the picture never freezes and never steps back.
  - A healthy clock that ticks in bursts never re-anchors. The check compares a lower bound of the lag against 25 ms
    (`TOLERANCE`).
- **Edits and stopping:**
  - An edit during playback that changes what plays reschedules from the playhead, at most every 150 ms. The new
    schedule starts 50 ms ahead and the old sounds stop at the same moment, so there are no clicks.
  - Pausing, or scrubbing (which pauses), stops every sound and suspends the audio context.
  - Scrubbing is silent.

### Export

1. `renderMix` builds the plan, loads every sound, and renders it in an `OfflineAudioContext` with the same
   `masterChain` as the preview.
2. The track is AAC, 48 kHz, stereo, 128 kbps (`QUALITY_HIGH`). It is added before the video frames, starts at 0, and
   the file's header goes at the front (`fastStart: 'in-memory'`), as Instagram requires.
3. Browsers without an AAC encoder (Firefox, desktop Linux) load `@mediabunny/aac-encoder` only when they need it.
4. Sounds that fail to load are left out and listed in the done message. A project without sound exports exactly as
   before, with no audio track.

### Recording

- **Format:** `MediaRecorder` records in the first format the browser supports: `audio/webm;codecs=opus` (Chrome,
  Firefox), `audio/mp4` (Safari) or `audio/ogg;codecs=opus`.
- **Microphone:** it is asked for noise suppression (a toggle), with echo cancellation and automatic gain off. The
  microphone is released on stop, on cancel and on any error.
- **Alignment:** when recording begins, playback restarts from the start time with the engine muted, so the take lines
  up with where it lands. Space and Play are ignored during the countdown.

### Files on the device (My sounds)

- **Where:** IndexedDB database `flowreel`, store `files`, keyed by name. Each record holds the name, type, size, length,
  waveform (the loudest sample per 1/50 s) and the file itself.
- **Names:** lowercase letters, digits, `-` and `_`, with an extension. For example, "My Voice (take 2).WAV" becomes
  `my-voice-take-2.wav`. A name that's already taken gets `-2`, `-3`, …
- **Adding a file:**
  - Adds run one at a time, and each waits for IndexedDB to confirm the write.
  - The same name with the same bytes reuses the stored file.
  - A file that's too big, too long or can't be decoded is refused with a message.
- **Keeping files:** the browser is asked once per session to keep the site's data. Chrome and Safari decide on their
  own; Firefox asks you.
- **When IndexedDB is unavailable** (some private windows): files are kept in memory until the page closes, with a
  notice.
- **Decoding:** files are decoded with the browser's decoder first, then Mediabunny's. Mediabunny covers cases like a
  Chrome WebM recording opened in Safari, and is loaded only when needed.

### The `.flowreel` file

A zip, with sound files stored uncompressed:

```
flowreel.json        { "version": 1, "files": [{ "name": "voice-1.webm", "mime": "audio/webm" }] }
scene.yaml           the scene code
files/voice-1.webm   each of the project's own sound files (built-in sounds aren't copied)
```

When opening, only these entries are unpacked. Each file must have a valid name and be at most 50 MB, and the whole
project file at most 512 MB.

---

## 5. Browsers and requirements

- **HTTPS (or `localhost`) is required** for both recording and MP4 export; browsers allow the microphone and video
  encoding only on secure pages. The test stage at `http://flowreel.ahabyte.com` is HTTP only, so it needs HTTPS in front
  before these work there.
- **Chrome and Edge:** everything is built in.
- **Safari 26:** has AAC built in, and records in MP4.
- **Firefox and desktop Linux:** need the AAC add-on, which loads on demand (about 1 MB).
- **iPhone:** the first Play must come from a tap.

---

## 6. For developers

### Run the checks

```bash
node node_modules/vitest/vitest.mjs run     # unit tests (a local hook rewrites `npx vitest`)
npx tsc --noEmit                            # type check
npm run build
node e2e/sound.e2e.mjs                      # sound end to end (needs Google Chrome, ffmpeg, ffprobe)
npm run test:e2e                            # all end-to-end checks
```

`e2e/sound.e2e.mjs` uses Chrome's fake microphone. It checks five things:

1. A sound attached from Properties appears in the scene code.
2. A recording lands on the Voice row and survives a reload.
3. A `.flowreel` file opens in a fresh browser with the recording.
4. The exported MP4 has an AAC 48 kHz stereo track, with sound exactly where the scene puts it and silence between.
5. Clip Properties open on a phone.

### Add or change a built-in sound

- **A sound from a CC0 file:**
  1. Download the pack or track into a folder outside the repo. [`scripts/sounds/README.md`](../scripts/sounds/README.md)
     lists every source and its URL.
  2. Add an entry to `scripts/sounds/selection.json` with the name, category, description, file path, source page and
     author. Check the license on the source page: CC0 only.
  3. Run `node scripts/build-sounds.mjs <download folder>`. It converts the files to 48 kHz MP3 (effects peak-normalised,
     mono; music loudness-normalised, stereo, cut to 90 s), and rewrites `public/sounds/manifest.json` and
     `public/sounds/LICENSES.md`.
- **A generated sound:** add a generator to `SYNTHS` in `src/audio/synth.ts` and an entry with `"generated": true` to
  the manifest.
- **Then:** run `npm run sync:skill`. It updates the Sound names in `skills/flowreel/SKILL.md` and the table in this file.
  Then update the `builtinSound` enum in `public/scene.schema.json`. Tests fail if the manifest, the files on disk,
  `LICENSES.md`, SKILL.md, the schema enum and this file's table disagree.

### When you change how sound works

Keep these in step:
- [`scene-format.md`](scene-format.md) (the Sounds section with Choosing sounds and Music, and its writing rule);
- `public/scene.schema.json`;
- `scripts/sync-skill.mjs` (then run `npm run sync:skill`);
- `src/ai/prompts.ts`;
- the examples that use sound (`examples/cache-sounds.scene.yaml`, `voiceover.scene.yaml`, `traffic.scene.yaml`);
- this guide;
- `PROJECT_SUMMARY.md` §24.

---

## 7. Licenses

- Built-in sounds: [`public/sounds/LICENSES.md`](../public/sounds/LICENSES.md). They are Kenney (CC0), three OpenGameArt
  music tracks (CC0) and Flowreel's generated sounds. Kenney's license text is `public/sounds/kenney-license.txt`.
- Code: [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md), also served by the site. It covers Mediabunny and
  `@mediabunny/aac-encoder` (MPL-2.0), FFmpeg's AAC encoder inside it (LGPL-2.1-or-later, loaded only when needed) and
  fflate (MIT).
- Stock sites such as Pixabay, Mixkit, ZapSplat, Sonniss, BBC and the YouTube Audio Library don't allow their sounds to
  be redistributed inside an app, so none are bundled. Creators can still upload sounds they're allowed to use.

---

## 8. Troubleshooting

| Problem | What to do |
|---|---|
| No sound in the preview | Press Play by tapping or clicking, since browsers need a tap first. Check the clip isn't striped red (missing file) and its volume isn't 0. |
| A clip is striped red, or the Code tab says a file isn't on this device | Upload the file again under the same name, or open the `.flowreel` project file that has it |
| Record voice says it can't use the microphone | Allow the microphone for the site (the icon left of the address), then try again |
| "Recording needs a secure (https) page" | Use `https://` or `localhost` |
| Export offers "Export without sound" | This browser can't encode AAC even with the add-on. Export in Chrome, Edge or Safari 26, or export without sound. |
| My sounds is empty after a while | The browser cleared site data. Open your `.flowreel` file to bring the files back. |
| "This project file is damaged" or "made by a newer Flowreel" | The zip or its `flowreel.json` is broken, or it comes from a newer version |
| Play right after Pause is silent (Safari, Firefox) | Press Play again (a known issue) |

---

## 9. Known limitations

- **Not built yet:** AI voice (shown as coming soon), captions, and sounds on glow moments.
- **Preview timing:**
  - On Bluetooth headphones the picture runs ahead of the sound by the headphones' delay (about 0.1–0.25 s). The MP4 is
    unaffected.
  - A recording can land slightly early, by about a frame, or up to 0.15 s in a project with other sounds.
  - Pressing Play right after Pause can be silent in Safari or Firefox; press Play again.
  - A sound added while the video plays starts on the next Play.
- **The MP4:** its AAC track runs about 75 ms longer than the video (encoder frame padding).
- **Timeline:** overlapping clips on one row hide each other; there's no stacking.
- **Built-in sounds:** they were chosen by file name and not auditioned. `music-tech` fades to silence at 90 s when it
  loops, and `music-upbeat` ends off the beat. Some descriptions are generic.
- **Scene code:** the schema doesn't check item sound names or cap volume, fade and length, though the editor does.
- **Files:** decoded sounds of removed files stay in memory until the page reloads.
- **Not yet checked:** a real iPhone, and Firefox.

---

## 10. History

Built on 2026-10-12 and 13 on the `feat/sound` branch, from `main` at `ca308b0`.

- **Design:** [`superpowers/specs/2026-10-12-sound-design.md`](superpowers/specs/2026-10-12-sound-design.md)
- **Plan:** [`superpowers/plans/2026-10-12-sound.md`](superpowers/plans/2026-10-12-sound.md) (16 tasks, each reviewed)
- **Project summary:** [`PROJECT_SUMMARY.md`](../PROJECT_SUMMARY.md) §24
- **Decisions made with the user:**
  - record or upload a voice now, with AI voice later (Hindi needs a cloud voice);
  - effects both free on the timeline and attached to an item's moments;
  - files kept on the device plus a `.flowreel` project file;
  - only CC0 or generated built-in sounds.
