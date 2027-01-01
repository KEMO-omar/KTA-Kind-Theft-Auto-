# الأفلام السينمائية — كيف تكتب فيلم

Three modules and one registry. A film is data: a cast, a shot list, lines, and
optionally music and named events. Nothing in a film touches the engine.

```
src/cinema/camera.ts        the camera: shots, paths, timing  (no game imports)
src/cinema/timeline.ts      the clock: camera, lines, music, events
src/cinema/beforeMission.ts the runner: lock, play, one finished event
src/cinema/bridge.ts        the wire to the on-screen overlay
src/data/films/             the films, and the registry that maps mission → film
src/data/films/mission09NameInFile.ts   the worked example — copy this one
```

## 1. Declare a film

A film is a `FilmDefinition` in `src/data/films/`, registered in
`src/data/films/index.ts`:

```ts
export const MY_FILM: FilmDefinition = {
  id: 'mission-04-open',
  missionId: 'my-mission-id',   // the id the engine's startMission() uses
  storyChapter: 1,              // only for a ring that starts several missions
  title: { en: '...', ar: '...' },
  cast: [{ key: 'abqarino', x: -230, z: -20, yaw: 0 }],
  write: (stage) => ({ shots: [...], lines: [...], music: [...], events: [...] }),
};
```

`cast` is put in the world before the first frame with the engine's own
`spawnStoryActor`, so the people in your film are the people the mission uses —
same clothes, same spot, no duplicates.

`write(stage)` gets the cast's real positions back:

```ts
stage.abqarino.pos   // { x, y, z } where he ended up
stage.player.pos     // the player, wherever he stepped onto the ring
stage.player.yaw
```

Write the shots against `stage`, never against numbers typed twice. If someone
moves, the camera moves with him.

## 2. Write the shots

A shot is a timed run of camera keys. Use the builders in `camera.ts`:

| what you want | builder |
| --- | --- |
| close on someone | `pushIn(id, start, duration, subject, { angle, fromDist, toDist, fromHeight, toHeight, fov })` |
| back away from someone | `pullBack(...)` — same options, distances reversed |
| a face, held | `face(id, start, duration, subject, { angle, dist, fov, drift })` |
| circle a point | `orbit(id, start, duration, center, { radius, height, fromAngle, toAngle, lookHeight })` |
| over the near person's shoulder | `overShoulder(id, start, duration, near, far, { side, back, lateral })` |
| crane / flyover | `fly(id, start, duration, from, to, { lookFrom, lookTo })` |
| stand still | `hold(id, start, duration, pos, look)` |
| anything else | `move(id, start, duration, keys)` — keys are `{ pos, look, fov?, t?, ease? }` |

A `Subject` is `{ pos, head? }` — `head` defaults to 1.62 m. To aim at a hand or
a chest rather than a face, use `bodyAt(subject, height)` for the `look` point.
To frame two people at once, `midpoint(a, b)`.

Shots are absolute film time: `start` is seconds from the first frame. A **cut**
is simply the next shot starting where the last one ended. Overlaps are a
writing bug; `overlappingShots()` finds them.

Easing per key: `linear`, `in`, `out`, `inOut`, `step`.

## 3. Write the lines

```ts
lines: [
  { at: 0.8, speaker: 'tamer', text: 'إنت اللي فتحت الدرج؟',
    voice: { character: 'tamer', line: 1 } },
  { at: 5.0, speaker: 'kimo', text: 'أنا.' },
]
```

- `speaker` is a key the game already knows: `kimo`, `abqarino`, `aseela`,
  `tamer`, `rafai`, `mostashar`, `selim`, `bilal`. The display name and colour
  come from `SPEAKER_NAME` / `SPEAKER_COLOR`.
- `voice` is optional. **Leave it off when there is no recording** — the line
  then stays up for a readable length and the film moves on. Never invent a
  take number to fill the gap: a line whose take is missing is handled, but a
  line pointing at the wrong take plays someone else's sentence.
- Lines play in order. `at` is the earliest they may start; a long take pushes
  the lines after it along, so nobody is cut off mid-sentence.
- The film is never held up by audio. If a take 404s, or the audio promise never
  settles at all, the clock still runs and the finished event still fires.

## 4. Music and events

```ts
music: [{ at: 0, kind: 'swell' }],      // 'swell' is the only instrument today
events: [{ at: 4.2, name: 'gate-opens' }],
tail: 1.0,                              // quiet seconds after the last cue
```

Events are named beats the film reports as it passes them. Nothing listens to
them today; they are there so a later film can hang a beat on one.

## 5. How the mission starts

Nothing a film does starts a mission. The wiring is in `engine.ts`:

1. `startMission(id)` checks the mission is unlocked, then asks the registry
   (`filmDefinitionForMission`) for a film. If there is one, it puts the cast in
   the world, starts the runner, and **returns** — the mission has not started.
2. The runner locks control (`setPaused(true)`), plays, and when its own clock
   reaches the end of its last lane it fires **one** finished event.
3. That event is the only thing that calls `startMission(id)` again, with the
   film bypassed. The mission starts there.

So a mission can never begin on a timer or on the first frame. If a film is
skipped, the same event fires — the mission still starts, in the same order.

## 6. A scene that arrives as a file

A campaign scene comes from the other side as a scene file: `src/data/films/scenes/<id>.json`.
Drop it in and it is wired — the registry reads every `.json` in that folder, so
there is no import to add and no code to change. `filmFromScene` in
`src/data/films/sceneFormat.ts` turns it into the same definition a hand-written
film uses, so it goes through the identical camera, timeline and runner.

```json
{
  "id": "tower-keeper-open",
  "missionId": "tower-keeper",
  "storyChapter": 1,
  "title": { "en": "The Tower Keeper", "ar": "اللي بيحمي البرج" },
  "cast": [{ "key": "mostashar", "x": 279, "z": -84, "yaw": -1.5708 }],
  "shots": [
    { "kind": "pushIn", "id": "in", "start": 0, "duration": 4,
      "subject": "mostashar", "angle": -1.5708, "fromDist": 8, "toDist": 2.6, "fov": 44 },
    { "kind": "overShoulder", "id": "shoulder", "start": 4, "duration": 3,
      "near": "mostashar", "far": "player", "side": 1, "fov": 38 },
    { "kind": "hold", "id": "wide", "start": 7, "duration": 2,
      "pos": { "x": 270, "y": 9, "z": -80 }, "look": { "x": 279, "y": 1.6, "z": -84 } }
  ],
  "lines": [
    { "at": 0.8, "speaker": "mostashar", "text": "مساء الخير.", "voice": { "character": "mostashar", "line": 1 } },
    { "at": 4.9, "speaker": "kimo", "text": "مش مهم." }
  ],
  "music": [{ "at": 0, "kind": "swell" }],
  "events": [{ "at": 4, "name": "over-the-shoulder" }],
  "tail": 1
}
```

Fields, and what each one is for:

| field | meaning |
| --- | --- |
| `id` | unique in the registry |
| `missionId` | the engine's mission id this scene fronts (`name-in-file`, `tower-keeper`, `haj-selim`, `second-pulse`, `story`, ...) |
| `storyChapter` | only for the story ring, which starts chapters 1-3 |
| `character` | only when a mission opens differently per character: the scene belongs to that route and never plays for another character. Absent means it plays for whoever reaches the mission. |
| `title` | the name card, both languages |
| `cast` | who has to be in the world: a key the game knows, and where he stands |
| `shots` | the camera, in film seconds — see the kinds below |
| `lines` | dialogue: `at`, `speaker`, `text`, and `voice` **only when the take is confirmed** |
| `music` | `{ at, kind }`; `swell` is the only instrument today |
| `events` | named beats, reported as the film passes them |
| `tail` | quiet seconds after the last cue |

Shot kinds: `pushIn`, `pullBack`, `face`, `orbit`, `overShoulder`, `fly`, `hold`,
`move`. A `subject` is a cast key or `player`. Every shot carries `id`, `start`,
`duration`, and its own camera options — the same names the builders in
`camera.ts` take.

### Required, and easy to leave out

These are the fields that fail **silently** — nothing throws, nothing looks
broken, the scene just does not do what was meant. `npm run cinema:check` and
`checkScene()` catch the last three; the first two it cannot, because they depend
on the game's own tables.

1. **`missionId` must be the engine's mission id, spelled exactly.** `name-in-file`,
   `tower-keeper`, `haj-selim`, `second-pulse`, `story`. A scene with a wrong id is
   never asked for: the mission starts with no film and no error anywhere.
2. **`storyChapter` on anything that fronts the story ring.** The id `story` starts
   chapters 1, 2 and 3. Leave the chapter out and the scene plays before all three.
3. **A `cast` key must be a character the game knows** (`kimo`, `abqarino`, `aseela`,
   `tamer`, `refai`, `mostashar`, `selim`, `bilal`). An unknown key puts nobody in
   the world while the camera still points at the spot, so the shot films an empty
   street. `checkScene` catches a *subject* that is not in the cast; it cannot catch
   a cast entry the game has no model for.
4. **`start` and `duration` are seconds from the first frame**, not from the
   mission, not wall-clock. A scene timed from anywhere else plays at the wrong
   length with nothing to say so.
5. **Shots must not overlap.** A later shot simply takes the screen, so an overlap
   is invisible at play time and obvious on screen. `checkScene` reports it.
6. **The camera must run at least as long as the last line.** Otherwise the film
   holds one dead frame to the end. `checkScene` reports it.

Two rules the loader enforces: a shot that points at someone who is not in
`cast` (and is not `player`) fails by name, and a line with no `voice` plays as
text at reading speed instead of stalling. Never put a take number in a scene
file unless the recording is confirmed — a wrong number plays someone else's
sentence.

## 7. The opening film

One film is not in front of a mission: the one that plays once, after the
character is picked and before the player is let into the world. It is a scene
file like any other, in the same folder, in the same format, played by the same
runner and drawn by the same overlay.

Three things are different:

1. **It is found by id, not by mission.** `OPENING_FILM_ID` in
   `src/data/films/opening.ts` names the scene (`id` in the file, not the file
   name). A replacement scene has a new id, so a replacement is one line there.
   `missionId` stays `opening`, which is not a mission the engine can start: it
   is only the registry's key, and no mission can inherit the film.
2. **It plays once.** Not on a resume from a save, and not again on a later
   launch: the device remembers that it has been seen (watched or skipped). The
   rule is the runner's own `FILM_ON_RESUME` decision applied one level up.
3. **Its cast is the game's own characters on screen.** The player's body is
   normally hidden for a film; here, a cast entry naming the character the player
   picked puts *him* in the shot, with his own model, standing where the scene
   puts him. Every other body the cast names is parsed and compiled behind the
   loading cover before the film's first frame, so nothing pops from a box into a
   person on the opening frame of the game.

The title card: a mission film's name is drawn over its first shot automatically.
The opening film has no such card. If it wants a title, it names a `title` beat
in `events`, and the card (the game's logo and the scene's `title`) is drawn from
that second to the end of the film:

```json
"events": [{ "at": 21, "name": "title" }]
```

If the film is missing, or the scene file is wrong, or it throws on the way in,
the game opens exactly as it did before films existed: character select, then
the world. There is no state where the player waits on a film that is not coming.

## 8. The film at the end of the campaign

The last film in the game is not in front of anything: it plays after the last
line of mission 12 and before the campaign-complete card. It is a scene file
like every other one, in the same folder and the same format, and the engine
finds it by the one field that matters:

```json
{ "id": "campaign-end", "missionId": "campaign-end", "title": { ... }, "shots": [ ... ] }
```

What the slot accepts, and what it refuses:

1. **`missionId` must be exactly `campaign-end`.** That is the key
   `campaignEndFilm()` looks up; it is not a mission, nothing can start it from a
   ring, and a scene filed under any other mission id will play in front of that
   mission instead. `id` should be `campaign-end` too — the logs and the skip
   button read it — but `missionId` is the one the lookup uses.
2. **`storyChapter` and `character` are optional filters.** If the scene names a
   chapter, it only plays when the campaign ended on that chapter (it ends on 3),
   and if it names a character it only plays for that route. Leave both out and
   it plays for whoever finished the story. A scene that names chapter 1 will
   never be seen here.
3. **No cast is required.** A film that is the city at sunset is `fly`, `hold`
   and `move` shots on world coordinates and nothing else. If a shot points at a
   subject by name, that name must be in `cast` or be `player`; with no cast the
   only subject that exists is `player`, who is standing at the car outside the
   hospital when the film starts.
4. **It may have lines, or none.** A line's `speaker` must be a speaker the
   dialogue layer knows; an empty line fails the checker.
5. **The cuts must land.** `checkScene` fails a scene whose next shot starts
   before the last one ends, whose last line starts after the camera stops, or
   whose shot has no duration. `tail` is added to the end of the film.
6. **It does not draw its own ending.** The finished event — played through or
   skipped — is what puts the campaign-complete card up. A scene that fades to
   its own "the end" text will show it twice.
7. **It plays once.** Only when all twelve missions are done, only if the save
   has never shown the ending, and never on a replay of mission 12. With no scene
   in the folder the card goes up on its own, which is how the end state ships
   before the film does.

Skipping is allowed (`FILM_CAN_BE_SKIPPED`), and a skip fires the same finished
event a full play does: the card follows either way, exactly once.

## 9. Check it before you play it

```
npm run cinema:check
```

Bundles `src/cinema/dev/check.ts` and prints, without a browser: the shot list,
the film's length, what the lens does second by second, whether the finished
event fires exactly once with takes present, with every take 404ing, and with
the audio promise never settling, and whether a scene file builds and passes
`checkScene`. Point it at your film by editing the import at the top of
`check.ts`.
