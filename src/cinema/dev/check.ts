/**
 * The film engine, checked without a browser.
 *
 * `npm run cinema:check` bundles this with esbuild and runs it in node. It is
 * here so the camera, the clock and the finished event can be read as numbers
 * before anyone looks at a picture: what the lens does between two moments, how
 * long a film runs, and — the one that matters most — whether the finished
 * event still fires when the audio never arrives.
 *
 * Nothing in here is a game. It is the same code the game runs.
 */

import { sampleCamera, overlappingShots, keyTimes } from '../camera';
import { buildFilm, checkFilm, FilmTimeline, type Film } from '../timeline';
import type { FilmHost, ResolvedLine } from '../beforeMission';
import { BeforeMissionFilm } from '../beforeMission';
import { MISSION_09_NAME_IN_FILE_FILM } from '../../data/films/mission09NameInFile';
import { checkScene, filmFromScene, type SceneFile } from '../../data/films/sceneFormat';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const STAGE = {
  tamer: { pos: { x: -37.2, y: 0.22, z: 97.6 }, yaw: Math.PI },
  rafai: { pos: { x: -35.8, y: 0.22, z: 96.7 }, yaw: Math.PI },
  bilal: { pos: { x: -38.6, y: 0.22, z: 96.7 }, yaw: Math.PI },
};
const film: Film = buildFilm(MISSION_09_NAME_IN_FILE_FILM, STAGE);

function line(label: string, value: string | number) {
  console.log(`${label.padEnd(34)} ${value}`);
}

console.log('=== the film ===');
line('id', film.id);
line('mission', film.missionId);
line('shots', film.shots.length);
line('lines', film.lines.length);
line('cast', (film.cast ?? []).map((c) => `${c.key}@${c.x},${c.z}`).join(' '));

const problems = checkFilm(film);
line('data problems', problems.length ? problems.join(' | ') : 'none');
const overlaps = overlappingShots(film.shots);
line('overlapping shots', overlaps.length ? JSON.stringify(overlaps) : 'none (cuts land on the frame)');

const timeline = new FilmTimeline(film);
line('written duration (s)', timeline.duration.toFixed(2));
for (const shot of film.shots) {
  line(`  shot ${shot.id}`, `${shot.start.toFixed(2)} → ${(shot.start + shot.duration).toFixed(2)}  keys ${keyTimes(shot.keys).map((t) => t.toFixed(2)).join(',')}`);
}

console.log('\n=== what the lens does (distance from the subject, metres) ===');
const subject = STAGE.tamer.pos;
const moments = [0, 1.5, 3, 4.6, 5.5, 6.6, 7.8, 9, 10.4, 12, 13.6, 15, 15.8];
for (const t of moments) {
  const sample = sampleCamera(film.shots, t);
  if (!sample) continue;
  const distance = Math.hypot(sample.pos.x - subject.x, sample.pos.z - subject.z);
  line(
    `t=${t.toFixed(1)}s`,
    `cam(${sample.pos.x.toFixed(1)}, ${sample.pos.y.toFixed(1)}, ${sample.pos.z.toFixed(1)})  ` +
      `look(${sample.look.x.toFixed(1)}, ${sample.look.y.toFixed(1)}, ${sample.look.z.toFixed(1)})  ` +
      `fov ${sample.fov.toFixed(0)}  dist ${distance.toFixed(1)}`,
  );
}

/** A host that records what the film told it, and never touches a screen. */
function makeHost(voiceMode: 'real' | 'missing' | 'never'): { host: FilmHost; trail: string[]; lines: ResolvedLine[] } {
  const trail: string[] = [];
  const lines: ResolvedLine[] = [];
  const host: FilmHost = {
    lock: () => trail.push('lock'),
    unlock: () => trail.push('unlock'),
    setCamera: () => {},
    setLine: (l) => {
      if (l) lines.push(l);
    },
    playVoice: (voice) => {
      if (voiceMode === 'never') return new Promise<number>(() => {});
      if (voiceMode === 'missing') return Promise.resolve(0);
      return Promise.resolve(voice.character === 'tamer' ? 3.4 : 0);
    },
    stopVoice: () => {},
    music: () => trail.push('music'),
    log: (event) => trail.push(`${event.event}@${event.at}`),
  };
  return { host, trail, lines };
}

async function runFilm(mode: 'real' | 'missing' | 'never', frame = 1 / 60, limitSeconds = 120, source: Film = film) {
  const { host, trail, lines } = makeHost(mode);
  const results: Array<{ playedSeconds: number; missingTakes: number; skipped: boolean; finishedAt: number }> = [];
  const runner = new BeforeMissionFilm(source, host, (result) => results.push(result));
  const started = Date.now();
  runner.start();
  let frames = 0;
  while (results.length === 0 && frames * frame < limitSeconds) {
    runner.tick(frame);
    frames += 1;
    // Let the take promises settle between frames, the way the browser does.
    await Promise.resolve();
  }
  return {
    results,
    trail,
    lines,
    frames,
    wallMs: Date.now() - started,
    order: trail.filter((t) => t === 'lock' || t === 'unlock'),
  };
}

console.log('\n=== the finished event ===');
const lastCue = Math.max(
  ...film.shots.map((shot) => shot.start + shot.duration),
  ...film.lines.map((l) => l.at),
);
for (const mode of ['real', 'missing', 'never'] as const) {
  const run = await runFilm(mode);
  const result = run.results[0];
  const label =
    mode === 'real' ? 'the pilot as written (one take present, one missing)'
      : mode === 'missing' ? 'every take 404s'
        : 'the audio promise never settles at all';
  console.log(`-- ${label}`);
  line('  finished events fired', run.results.length);
  line('  played (s)', result ? result.playedSeconds.toFixed(2) : 'NEVER FINISHED');
  line('  last camera shot ends (s)', lastCue.toFixed(2));
  line('  finished after it', result && result.playedSeconds >= lastCue ? 'yes' : 'NO');
  line('  lines shown', run.lines.length);
  line('  lines with no take', result ? result.missingTakes : '-');
  line('  frames simulated', run.frames);
  line('  lock/unlock order', run.order.join(' → '));
}

console.log('\n=== the clock does not wait for audio ===');
const slow = new FilmTimeline(film);
let t = 0;
let signals = 0;
while (!slow.finished && t < 200) {
  signals += slow.tick(1 / 30).length;
  t += 1 / 30;
}
line('finished at (s)', t.toFixed(2));
line('signals delivered', signals);

console.log('\n=== a take that runs long pushes the lines after it ===');
const stretch = new FilmTimeline(film);
stretch.tick(7.0);
const before = stretch.lineWindows.map((w) => w.start.toFixed(2)).join(', ');
const moved = stretch.extendLine(2, 6.0);
const after = stretch.lineWindows.map((w) => w.start.toFixed(2)).join(', ');
line('line starts before', before);
line('extended by a 6 s take', moved ? 'yes' : 'no');
line('line starts after', after);
line('duration grew to', stretch.duration.toFixed(2));

// ---------------------------------------------------------------------------
// The scene-file path: the shape a delivered scene arrives in.
// ---------------------------------------------------------------------------
const FIXTURE: SceneFile = {
  id: 'format-fixture',
  missionId: 'tower-keeper',
  title: { en: 'Fixture', ar: 'اختبار' },
  cast: [{ key: 'mostashar', x: 279, z: -84, yaw: -Math.PI / 2 }],
  shots: [
    { kind: 'pushIn', id: 'in', start: 0, duration: 3, subject: 'mostashar', fromDist: 8, toDist: 2.5 },
    { kind: 'overShoulder', id: 'shoulder', start: 3, duration: 2, near: 'mostashar', far: 'player' },
    { kind: 'hold', id: 'wide', start: 5, duration: 2, pos: { x: 270, y: 9, z: -80 }, look: { x: 279, y: 1.6, z: -84 } },
  ],
  lines: [{ at: 0.5, speaker: 'mostashar', text: 'سطر واحد', voice: { character: 'mostashar', line: 1 } }],
  tail: 0.5,
};

console.log('\n=== a scene file, as delivered ===');
const fixtureProblems = checkScene(FIXTURE);
line('problems', fixtureProblems.length ? fixtureProblems.join(' | ') : 'none');
const fixtureFilm = buildFilm(filmFromScene(FIXTURE), {
  mostashar: { pos: { x: 279, y: 0.28, z: -84 }, yaw: -Math.PI / 2 },
  player: { pos: { x: 270, y: 0.3, z: -56 }, yaw: 2.5 },
});
line('built film id', fixtureFilm.id);
line('shots built', fixtureFilm.shots.map((s) => `${s.id} ${s.start}-${s.start + s.duration}`).join(', '));
line('lines built', fixtureFilm.lines.map((l) => `${l.at}s ${l.speaker}${l.voice ? ` take ${l.voice.line}` : ' (text)'}`).join(', '));
const fixtureTimeline = new FilmTimeline(fixtureFilm);
line('duration (s)', fixtureTimeline.duration.toFixed(2));

// A shot pointing at someone who is not in the cast must fail loudly, by name.
const broken: SceneFile = { ...FIXTURE, shots: [{ kind: 'face', id: 'x', start: 0, duration: 2, subject: 'selim' }] };
line('a bad subject is caught', checkScene(broken).join(' | ') || 'NOT CAUGHT');

const overlapping: SceneFile = {
  ...FIXTURE,
  shots: [
    { kind: 'hold', id: 'a', start: 0, duration: 4, pos: { x: 0, y: 2, z: 0 }, look: { x: 0, y: 1, z: 1 } },
    { kind: 'hold', id: 'b', start: 3, duration: 2, pos: { x: 0, y: 2, z: 0 }, look: { x: 0, y: 1, z: 1 } },
  ],
};
line('overlapping shots caught', checkScene(overlapping).join(' | ') || 'NOT CAUGHT');

const shortCamera: SceneFile = { ...FIXTURE, lines: [{ at: 12, speaker: 'mostashar', text: 'متأخر' }] };
line('camera shorter than lines', checkScene(shortCamera).join(' | ') || 'NOT CAUGHT');


// ---------------------------------------------------------------------------
// The delivered scenes: every .json in src/data/films/scenes, read from disk.
// This is what a build actually ships, so it is what gets checked.
// ---------------------------------------------------------------------------
console.log('\n=== delivered scene files ===');
const scenesDir = join(process.cwd(), 'src/data/films/scenes');
let sceneFiles: string[] = [];
try {
  sceneFiles = readdirSync(scenesDir).filter((f: string) => f.endsWith('.json')).sort();
} catch {
  sceneFiles = [];
}
if (sceneFiles.length === 0) console.log('(no scene files found at ' + scenesDir + ')');
for (const file of sceneFiles) {
  const scene = JSON.parse(readFileSync(join(scenesDir, file), 'utf8')) as SceneFile;
  console.log(`\n-- ${file}`);
  const sceneProblems = checkScene(scene);
  line('  problems', sceneProblems.length ? sceneProblems.join(' | ') : 'none');
  const stage: Record<string, { pos: { x: number; y: number; z: number }; yaw: number }> = {};
  for (const member of scene.cast ?? []) {
    stage[member.key] = { pos: { x: member.x, y: 0.22, z: member.z }, yaw: member.yaw };
  }
  if (!stage.player) {
    const anchor = scene.cast?.[0];
    stage.player = anchor
      ? { pos: { x: anchor.x + 1.5, y: 0.3, z: anchor.z + 6 }, yaw: 0 }
      : { pos: { x: 0, y: 0.3, z: 0 }, yaw: 0 };
  }
  const sceneFilm = buildFilm(filmFromScene(scene), stage);
  const sceneTimeline = new FilmTimeline(sceneFilm);
  line('  film id', sceneFilm.id);
  line('  shots', sceneFilm.shots.length);
  line('  lines', sceneFilm.lines.length);
  line('  written duration (s)', sceneTimeline.duration.toFixed(2));
  const lastShotEnd = Math.max(...sceneFilm.shots.map((s) => s.start + s.duration));
  const lastLineAt = sceneFilm.lines.length ? Math.max(...sceneFilm.lines.map((l) => l.at)) : 0;
  line('  last shot ends (s)', lastShotEnd.toFixed(2));
  line('  last line at (s)', lastLineAt.toFixed(2));
  const sceneRun = await runFilm('missing', 1 / 60, 300, sceneFilm);
  const sceneResult = sceneRun.results[0];
  line('  finished events fired', sceneRun.results.length);
  line('  played (s)', sceneResult ? sceneResult.playedSeconds.toFixed(2) : 'NEVER FINISHED');
  line('  finished after the last shot', sceneResult && sceneResult.playedSeconds >= lastShotEnd ? 'yes' : 'NO');
  line('  lock/unlock order', sceneRun.order.join(' -> '));
}
