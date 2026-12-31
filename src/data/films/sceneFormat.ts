/**
 * The scene file: what a film arrives as.
 *
 * The campaign scenes are written and directed by the other side. Their review
 * renders are references, not deliverables — what ships is the scene rebuilt in
 * this engine. So the handover has to be data: shots and their timing, the lines
 * and their timing, the confirmed audio, the cast and where they stand.
 *
 * A scene file is that data. Drop a JSON file into `src/data/films/scenes/` and
 * it is picked up: no code, no import to add, nothing in the engine to touch.
 * `filmFromScene` turns it into the same `FilmDefinition` the hand-written films
 * use, so a delivered scene and a film written in code go through the identical
 * camera, timeline and runner.
 *
 * The shape is written out in `src/cinema/README.md`, which is also the answer
 * to "what fields do you need to wire a scene".
 */

import {
  face,
  fly,
  hold,
  move,
  orbit,
  overShoulder,
  overlappingShots,
  pullBack,
  pushIn,
  type CameraKey,
  type CameraShot,
  type Subject,
  type Vec3,
} from '../../cinema/camera';
import type { FilmCastMember, FilmDefinition, FilmLine, StageMap } from '../../cinema/timeline';

/** A person the scene needs in the world: a cast key the game knows. */
export type SceneCast = FilmCastMember;

/** A person the camera points at: a cast key, or `player`. */
export type SceneSubject = string;

export type SceneShot =
  | { kind: 'pushIn'; id: string; start: number; duration: number; subject: SceneSubject; angle?: number; fromDist?: number; toDist?: number; fromHeight?: number; toHeight?: number; fov?: number }
  | { kind: 'pullBack'; id: string; start: number; duration: number; subject: SceneSubject; angle?: number; fromDist?: number; toDist?: number; fromHeight?: number; toHeight?: number; fov?: number }
  | { kind: 'face'; id: string; start: number; duration: number; subject: SceneSubject; angle?: number; dist?: number; height?: number; drift?: number; fov?: number }
  | { kind: 'orbit'; id: string; start: number; duration: number; center: SceneSubject | Vec3; radius?: number; height?: number; fromAngle: number; toAngle: number; lookHeight?: number; fov?: number }
  | { kind: 'overShoulder'; id: string; start: number; duration: number; near: SceneSubject; far: SceneSubject; side?: -1 | 1; back?: number; lateral?: number; fov?: number }
  | { kind: 'fly'; id: string; start: number; duration: number; from: Vec3; to: Vec3; lookFrom: Vec3; lookTo?: Vec3; fov?: number }
  | { kind: 'hold'; id: string; start: number; duration: number; pos: Vec3; look: Vec3; fov?: number }
  | { kind: 'move'; id: string; start: number; duration: number; keys: CameraKey[] };

export interface SceneLine {
  at: number;
  speaker: string;
  text: string;
  color?: string;
  voice?: { character: string; line: number };
  hold?: number;
}

export interface SceneFile {
  /** Stable id, unique in the registry. */
  id: string;
  /** The mission this scene fronts, by the engine's own mission id. */
  missionId: string;
  /** Only when one ring starts several missions (the story ring). */
  storyChapter?: number;
  /**
   * The character this scene belongs to, when a mission opens differently
   * depending on who the player picked. Absent means it plays for whoever
   * reaches the mission, which is every scene written before this field existed.
   *
   * A scene naming a character never plays for another one: the route with no
   * scene gets no film and the mission's own in-game opening runs instead.
   */
  character?: string;
  title: { en: string; ar: string };
  cast?: SceneCast[];
  shots: SceneShot[];
  lines?: SceneLine[];
  music?: Array<{ at: number; kind: 'swell' | 'stop' }>;
  events?: Array<{ at: number; name: string }>;
  tail?: number;
}

/** A subject named in a scene, resolved against the stage the engine built. */
function subjectOf(stage: StageMap, name: SceneSubject): Subject {
  const point = stage[name];
  if (!point) {
    // Loud, and named: a shot pointing at someone who is not in the cast is a
    // scene-file mistake, not something to paper over with a guess.
    throw new Error(`scene points at "${name}", who is not in the cast and is not the player`);
  }
  return { pos: point.pos };
}

function centreOf(stage: StageMap, centre: SceneSubject | Vec3): Vec3 {
  if (typeof centre === 'string') return subjectOf(stage, centre).pos;
  return centre;
}

function buildShot(shot: SceneShot, stage: StageMap): CameraShot {
  switch (shot.kind) {
    case 'pushIn':
      return pushIn(shot.id, shot.start, shot.duration, subjectOf(stage, shot.subject), shot);
    case 'pullBack':
      return pullBack(shot.id, shot.start, shot.duration, subjectOf(stage, shot.subject), shot);
    case 'face':
      return face(shot.id, shot.start, shot.duration, subjectOf(stage, shot.subject), shot);
    case 'orbit':
      return orbit(shot.id, shot.start, shot.duration, centreOf(stage, shot.center), shot);
    case 'overShoulder':
      return overShoulder(shot.id, shot.start, shot.duration, subjectOf(stage, shot.near), subjectOf(stage, shot.far), shot);
    case 'fly':
      return fly(shot.id, shot.start, shot.duration, shot.from, shot.to, shot);
    case 'hold':
      return hold(shot.id, shot.start, shot.duration, shot.pos, shot.look, shot);
    case 'move':
      return move(shot.id, shot.start, shot.duration, shot.keys);
  }
}

/** A scene file, in the shape the camera, the timeline and the runner take. */
export function filmFromScene(scene: SceneFile): FilmDefinition {
  return {
    id: scene.id,
    missionId: scene.missionId,
    storyChapter: scene.storyChapter,
    character: scene.character,
    title: scene.title,
    cast: scene.cast ?? [],
    write: (stage) => ({
      shots: scene.shots.map((shot) => buildShot(shot, stage)),
      lines: (scene.lines ?? []).map<FilmLine>((line) => ({
        at: line.at,
        speaker: line.speaker,
        text: line.text,
        color: line.color,
        hold: line.hold,
        voice: line.voice
          ? { character: line.voice.character as FilmLine['speaker'] as never, line: line.voice.line }
          : undefined,
      })),
      music: scene.music,
      events: scene.events,
      tail: scene.tail,
    }),
  };
}

/** What is wrong with a scene file before it reaches a player. */
export function checkScene(scene: SceneFile): string[] {
  const problems: string[] = [];
  if (!scene.id) problems.push('scene has no id');
  if (!scene.missionId) problems.push(`${scene.id}: no missionId`);
  if (!scene.shots?.length) problems.push(`${scene.id}: no shots`);
  const castKeys = new Set((scene.cast ?? []).map((member) => member.key));
  castKeys.add('player');
  const names: string[] = [];
  for (const shot of scene.shots ?? []) {
    if (shot.duration <= 0) problems.push(`${scene.id}: shot "${shot.id}" has no duration`);
    if ('subject' in shot) names.push(shot.subject);
    if (shot.kind === 'overShoulder') names.push(shot.near, shot.far);
    if (shot.kind === 'orbit' && typeof shot.center === 'string') names.push(shot.center);
  }
  for (const name of names) {
    if (!castKeys.has(name)) problems.push(`${scene.id}: "${name}" is pointed at but not in the cast`);
  }
  for (const line of scene.lines ?? []) {
    if (!line.text?.trim()) problems.push(`${scene.id}: an empty line at ${line.at}s`);
    if (line.at < 0) problems.push(`${scene.id}: a line starts before the film`);
  }
  // Shots that run into each other are not an error to the engine - the later
  // one simply takes the screen - so nothing warns you at play time. Say it here.
  const built = (scene.shots ?? []).map((shot) => ({ id: shot.id, start: shot.start, duration: shot.duration, keys: [] }));
  for (const [a, b] of overlappingShots(built)) {
    problems.push(`${scene.id}: shot "${b}" starts before "${a}" ends (a cut must land on the frame the last one ends)`);
  }
  // A scene whose camera stops before its last line holds one dead frame for the
  // rest of the film. Not fatal, always visible.
  const cameraEnd = Math.max(0, ...(scene.shots ?? []).map((shot) => shot.start + shot.duration));
  const lastLine = Math.max(0, ...(scene.lines ?? []).map((line) => line.at));
  if (lastLine > cameraEnd) {
    problems.push(`${scene.id}: the last line starts at ${lastLine}s but the camera stops at ${cameraEnd}s`);
  }
  return problems;
}
