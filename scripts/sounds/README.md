# Sources for the built-in sound pack

`node scripts/build-sounds.mjs <download folder>` expects the folders below inside `<download folder>`
(the paths in `selection.json` are relative to it). All sources are CC0 1.0.

Make an empty folder, `cd` into it, and for each row download the file and unpack zips into the named folder
(`unzip -q <zip> -d <folder>`); OpenGameArt files go in their folder as shown, under the exact file name.

## Kenney packs (zip; unpack into the folder; each has `Audio/` and `License.txt`)

| Folder | Page | Download |
|---|---|---|
| `kenney-interface-sounds/` | https://kenney.nl/assets/interface-sounds | https://kenney.nl/media/pages/assets/interface-sounds/fa43c1dd4d-1677589452/kenney_interface-sounds.zip |
| `kenney-ui-audio/` | https://kenney.nl/assets/ui-audio | https://kenney.nl/media/pages/assets/ui-audio/490d233f68-1677590494/kenney_ui-audio.zip |
| `kenney-impact-sounds/` | https://kenney.nl/assets/impact-sounds | https://kenney.nl/media/pages/assets/impact-sounds/87b4ddecda-1677589768/kenney_impact-sounds.zip |
| `kenney-digital-audio/` | https://kenney.nl/assets/digital-audio | https://kenney.nl/media/pages/assets/digital-audio/216eac4753-1677590265/kenney_digital-audio.zip |
| `kenney-music-jingles/` | https://kenney.nl/assets/music-jingles | https://kenney.nl/media/pages/assets/music-jingles/f37e530b9e-1677590399/kenney_music-jingles.zip |

If a zip link has changed, open the pack page: its download link is the `.zip` URL in the page source.

## Music (OpenGameArt, CC0; one file each)

| Folder and file | Page (shows the CC0 license) | Download | Author |
|---|---|---|---|
| `oga-heavenly-loop/heavenly-loop.ogg` | https://opengameart.org/content/heavenly-loop | https://opengameart.org/sites/default/files/Heavenly%20Loop_0.ogg | isaiah658 |
| `oga-hyperton/hyperton.mp3` | https://opengameart.org/content/hyperton | https://opengameart.org/sites/default/files/Hyperton.mp3 | Sudocolon |
| `oga-shine-blitz/shineblitz.ogg` | https://opengameart.org/content/shine-blitz | https://opengameart.org/sites/default/files/shineblitz_0.ogg | zesona |

Example: `mkdir oga-hyperton && curl -L https://opengameart.org/sites/default/files/Hyperton.mp3 -o oga-hyperton/hyperton.mp3`.
