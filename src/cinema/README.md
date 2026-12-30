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

## 6. Check it before you play it

```
npm run cinema:check
```

Bundles `src/cinema/dev/check.ts` and prints, without a browser: the shot list,
the film's length, what the lens does second by second, and whether the finished
event fires exactly once with takes present, with every take 404ing, and with
the audio promise never settling. Point it at your film by editing the import
at the top of `check.ts`.
