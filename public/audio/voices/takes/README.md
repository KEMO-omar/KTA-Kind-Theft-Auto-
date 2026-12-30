# Recorded takes (raw delivery)

Raw take files exactly as they were delivered, one mp3 per scripted line.

- `kimo_001.mp3` … `kimo_122.mp3` — 122 takes.
- `asila_001.mp3` … `asila_021.mp3` — 21 takes delivered; the 19 that are not byte-identical
  to an existing `aseela_L*.mp3` are here.

Filenames are kept exactly as delivered so they still match the take map
(`take_file` → `script_line_number`). The game loads wired lines from
`/audio/voices/<character>_L<line>.mp3` (see `src/game/voices.ts`), so these
files are an archive, not a wiring change. Wiring Kimo or the new Asila takes
means renaming into that scheme and updating `VOICE_LINE_COUNTS` and
`VOICE_TAKE_COUNTS`, which is a separate decision.

`takes.csv` next to this file records file, character, take index, byte size and
sha256 for every file here.

## What is not here

The delivery also contained 268 takes that are byte-identical to files already
in this repo, so they were not added again:

| speaker | takes in delivery | already in `public/audio/voices/` |
| --- | --- | --- |
| abqarino | 206 | 206 (as `abqarino_L001.mp3` … `abqarino_L206.mp3`) |
| mostashar | 26 | 26 |
| selim | 11 | 11 |
| rafai | 9 | 9 |
| tamer | 7 | 7 |
| bilal | 7 | 7 |
| asila | 21 | 2 (as `aseela_L*.mp3`) |

Checked by sha256 against every audio file tracked at commit 43d4324.

## Why this audit exists

268 of the 409 delivered takes were already present at the wired paths when this
branch was made; only Kimo's 122 and 19 of Asila's 21 were new, and all 206
Abqarino takes had been committed at `public/audio/voices/abqarino_L001.mp3` …
`abqarino_L206.mp3` all along. The missing dialogue was a text-match failure, not
missing audio. `../abqarino-take-map.csv` maps every Abqarino take to its script
line number and text; the delivered file carried a UTF-8 BOM, which was stripped.
