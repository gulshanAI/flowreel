# Themes, fonts, shadows and pill outlines: design

Date: 2026-11-03. Branch: `feat/themes`.

## Why

The user makes CodeSang reels with Flowreel and wants a second look beside the dark one: a light "paper" design
system like the reels they shared (cream paper, near-black ink, a heavy headline font, the keyword in a lime box with an
ink outline, dark capsule tags, white cards with thin ink outlines and soft shadows). They want it as a *system*: one
line in the scene switches the look, AI-written scenes get it for free, and their own colours can override it. The dark
look stays the default and must not change.

## Goals

1. `canvas.theme`: a named preset (`dark`, the default; `paper`) or a mapping that starts from a preset and overrides
   its colours. The theme sets every default colour: background, pattern, cards, borders, text and labels, lines,
   arrows and icons, text pills, the accent (glow, loop rings, flow dots, meter bars), captions, and shadows.
2. Colour names (tokens) wherever a colour is accepted: `background`, `text`, `muted`, `card`, `border`, `pill`,
   `accent`, `success`, `danger`, `info`. They resolve with the scene's theme, so a scene written with names recolours
   when the theme changes.
3. Fonts: `canvas.font` (the scene's font) and `font` on text, box and circle items, from three bundled families:
   `inter` (Inter, today's font), `jakarta` (Plus Jakarta Sans) and `mono` (JetBrains Mono). A fifth weight,
   `extrabold` (800), for every font.
4. `shadow` on boxes, circles and images: `soft` (a blurred drop shadow), `hard` (a solid offset shadow), `true` (=
   soft), `false`/`none`.
5. `pillBorder` on text items: an outline around the pill, a colour or `none`. The paper theme outlines pills by
   default.
6. Editor UI: a Theme picker and a Font picker in the Background section (nothing selected); Font, the new weight and
   a Pill border colour in text properties; a Shadow picker for boxes, circles and images.
7. Docs, JSON Schema and the Flowreel skill describe all of it; the database-partitioning reel is restyled to `paper`
   and kept as an example.

## Non-goals

- Isometric or 3D illustrations (they come in as images).
- More presets than `dark` and `paper` (the structure allows more later), user-uploaded fonts, Devanagari fonts.
- Pill corner radius or capsule control, shadows on text or lines, per-theme border widths.
- A theme editor UI for custom colours (custom colours are written in scene code).

## Anti-goals (failure even if it works)

- Any visible change to an existing scene that sets no theme. Every current default (and every current test asserting
  a dark colour) stays exactly as it is.
- Scene code that becomes harder for an AI to write: one line (`theme: paper`) must be enough for the look.
- Explicit hex colours the author wrote being rewritten when the theme changes.

## The two presets

| Token | `dark` (today's values) | `paper` |
|---|---|---|
| `background` | `#0b0b0c` | `#f7f3ea` cream |
| `text` | `#f4f4f5` | `#1c2116` ink |
| `muted` | `#8a8a90` | `#6e6a5c` |
| `card` | `#161618` | `#ffffff` |
| `border` | `#2c2c31` | `#1c2116` |
| `pill` | `#2e2e33` | `#d8f35c` lime |
| `accent` | `#f5a524` | `#ff6b2c` |
| `success` | `#4ade80` | `#2f9e44` |
| `danger` | `#ef4444` | `#e03131` |
| `info` | `#38bdf8` | `#1c7ed6` |

Other theme settings (not tokens):

| Setting | `dark` | `paper` |
|---|---|---|
| font | `inter` | `jakarta` |
| pattern colour | `#ffffff` | the `text` colour |
| pill outline | none | the `border` colour, 3 px |
| captions | `text` colour, no pill (today) | `background`-coloured text on a `text`-coloured pill |
| soft shadow | `#000000`, opacity 0.6, blur 24, offset (0, 10) | `text` colour, opacity 0.16, blur 24, offset (0, 10) |
| hard shadow | the `border` colour, opacity 1, no blur, offset (8, 8) | the `text` colour, opacity 1, no blur, offset (8, 8) |

Derived defaults, for both themes: card fill = `card`, card/meter border = `border`; text, labels, lines, arrows and
icons = `text`; text pill = `pill`; glow, loop ring, flow dots and meter bar = `accent`; meter track = `card`;
background = `background`. The meter warning colours (green/amber/red) stay as they are. Editor chrome (selection
colours, the artboard's own shadow) is not themed.

The accent of paper is my call: lime is too light for glows and flow dots on cream, so the accent is a warm orange and
the lime is the pill colour (the keyword highlight). The paper font is my call too: Plus Jakarta Sans ExtraBold is the
closest free (OFL) match to the reference headlines; JetBrains Mono (OFL) is added for SQL and code.

## Scene code

```yaml
canvas:
  size: 9:16
  theme: paper            # or dark (default), or a mapping:
  # theme: { base: paper, accent: "#7c3aed", pill: "#fde047" }
  font: jakarta           # inter | jakarta | mono; default: the theme's font
items:
  - { id: tag, text: Database Partitioning, fontSize: 34, color: background, pill: text }
  - { id: title, text: Why is it slow?, fontSize: 96, fontWeight: extrabold }
  - { id: key, text: 10 crore rows, fontSize: 96, fontWeight: extrabold, pill: true }   # lime, ink outline
  - { id: card, box: Orders, fill: card, shadow: soft }
  - { id: sql, text: "SELECT * FROM t;", font: mono, fontSize: 32 }
  - { id: ok, icon: check, color: success }
```

- `theme` mapping keys: `base` (`dark` or `paper`, default `dark`) and any token with a colour. Unknown keys and unknown
  base names are problems with "did you mean" suggestions, like every other key.
- Tokens are accepted by every colour key (item styles, `pill`, `pillBorder`, glow/loop/flow colours, meter colours,
  move and step colours, `canvas.background`, pattern `color`, caption `color`). A word that is neither a token nor
  `none` stays a problem (today's "named colour" refusal), and its message lists the tokens.
- `font` applies to text items and to box and circle labels. Line labels, meter labels and captions use `canvas.font`.
- `fontWeight` gains `extrabold` (800).
- `shadow`: `soft`, `hard`, `true`, `false`, `none`; boxes, circles and images only.
- `pillBorder`: text items; a colour (or token) or `none`; default from the theme.

## How it works

Defaults are baked into items when a scene is resolved (`createItem`, `defaultLabel`, `defaultCaptions`) and the
serializer omits values equal to those defaults. So:

- **Model.** `Project.theme?: ThemeSpec` (`{ base: ThemeName; colors?: Partial<ThemeColors> }`) and
  `Project.font?: FontName` hold what the scene says (absent = dark / theme font). `themeOf(project)` returns the
  resolved `Theme` (all tokens, font, pattern colour, pill outline, caption look, shadow looks). New item fields are
  optional so old saves load: `TextProps.font?: FontName` (absent = Inter), `TextProps.pill.border?: string` (absent =
  none), `ItemStyle.shadow?: 'soft' | 'hard'`. `FontWeight` gains 800.
- **Reader.** `canvas.theme` and `canvas.font` are read first; the reader then resolves token names to hex wherever it
  reads a colour, using that theme. `SceneItem` therefore only ever holds hex, and nothing downstream knows about
  tokens. Patching keeps a token in the code as long as the colour is unchanged, because the patcher only rewrites
  values that differ.
- **Resolve.** `resolveScene` builds the theme first and passes it to `createItem`, `defaultLabel`, `defaultCaptions`,
  pattern and background defaults, and to the text measurer (fonts). Every text item and label gets a concrete `font`.
- **Serializer.** Writes `theme` and `font` when set; compares items, captions, pattern and background against the
  theme's defaults; omits `font` when it equals the scene font, `pillBorder` when it equals the theme's, `shadow` when
  absent. With no theme the output is byte-identical to today's.
- **Compare and patch.** `sameCanvas`, `sameItem`, `sameText` and `sameCaptions` learn the new fields; `patchCanvas`,
  `patchStyle` and `patchText` write them.
- **Changing the theme or font in the editor.** A new store action changes only `canvas.theme` / `canvas.font` in the
  scene code (a small canvas-only patch that keeps comments; it also drops `canvas.background` when it equals the old
  theme's background) and then rebuilds the project from the code, exactly like a Code-tab edit. Items that leave a
  colour unset, or use a token, follow the new theme; hex the author wrote stays. One undo step.
- **Render.** `measureTextWidth` and every text node take the family from the item's `font` (Inter, Plus Jakarta Sans,
  JetBrains Mono). Pill rectangles get the outline stroke. Rect, ellipse and image frames get Konva shadow settings
  from the theme's shadow look (the draw context carries the resolved theme). Glow keeps its own copies and is
  unaffected. The MP4 export shares this code.
- **Fonts.** `@fontsource/plus-jakarta-sans` and `@fontsource/jetbrains-mono` join `@fontsource/inter`; weights
  400–800 of all three are imported and `ensureFonts` waits for all of them (startup and export).
- **Persistence.** `isProject` / `isTextProps` accept the new optional fields.
- **UI.** Background section: Theme (Dark, Paper; a custom mapping shows its base and keeps its colours) and Font.
  Text properties: Font, ExtraBold in Weight, Pill border colour (with none) when the pill is on. Box, circle and image
  style: Shadow (None, Soft, Hard).

## Docs and examples

- `docs/scene-format.md`: a "Themes, colours and fonts" section (presets table, tokens, custom mapping, fonts), the new
  style keys, `extrabold`, and the writing rule that today says "use the dark palette" rewritten to "pick a theme and
  prefer colour names over hex". Then `npm run sync:skill`.
- `public/scene.schema.json`: `canvas.theme`, `canvas.font`, item `font`, `shadow`, `pillBorder`, `extrabold`, and the
  token names in the colour definition.
- `THIRD_PARTY_NOTICES.md` (and its served copy): the three fonts under the SIL Open Font License 1.1.
- `examples/database-partitioning.scene.yaml`: restyled to `theme: paper` with tokens, under 19.7k characters.

## Testing

- Unit: reader (theme name/mapping, tokens everywhere, problems and suggestions, fonts, `extrabold`, shadow,
  pillBorder), resolve (theme defaults, captions, pattern, fonts measured), serializer (dark output unchanged; paper
  omissions), patch/compare (UI edits of the new fields; tokens survive unrelated edits), the canvas-only look patch,
  the store's theme/font action (rebuild, undo), describe (shadow config, pill stroke, font family), persistence, the
  examples/schema/skill tests.
- E2E (`e2e/theme.e2e.mjs`, port 5206): a paper scene shows a cream canvas and outlined pill; switching the theme in
  the Background section changes the code and the canvas; the font picker writes `font:`; added to `npm run test:e2e`.

## Left to the builder

Exact shadow numbers within the look described, how the Theme picker shows a custom mapping, internal names of
helpers, and test structure.
