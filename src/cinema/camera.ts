/**
 * The cinematic camera — written once, used by all twelve mission films.
 *
 * A film never builds a camera. It writes shots: where the lens starts, where it
 * ends, what it is pointed at, and how long it takes. This module turns those
 * shots into a camera position and a look target for any moment of the film, and
 * nothing here knows about the game, the mission or the DOM. That is what makes
 * it testable on its own, and what lets a film be written without touching it.
 *
 * The four things the spec asks a camera to do all come out of the same shot
 * list, because they are the same three numbers:
 *
 *   push in on a character   `pushIn`   — distance shrinks, the lens holds his face
 *   pull back                `pullBack` — distance grows, the street arrives
 *   orbit                    `orbit`    — the lens walks a circle around a point
 *   cut to another angle     a second shot that starts where the first ends
 *   hold on a face           `face` + a `hold` shot — position stops, time does not
 *
 * Plain maths, no `three` import: a shot list can be sampled in node, in the
 * engine, or in a test, and all three get the same answer.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** How the camera arrives at a key. `step` snaps, which is a cut inside a shot. */
export type Ease = 'linear' | 'in' | 'out' | 'inOut' | 'step';

/** One point the lens passes through, and what it is aimed at there. */
export interface CameraKey {
  pos: Vec3;
  look: Vec3;
  /** Vertical field of view in degrees. Carried from the previous key when omitted. */
  fov?: number;
  /**
   * When this key is reached, as 0..1 through the shot. Omitted keys are spread
   * evenly, so two keys are a straight move and four are a path with a pause in
   * the middle.
   */
  t?: number;
  ease?: Ease;
}

export interface CameraShot {
  /** For the debug readout and for logs; never has to be unique. */
  id: string;
  /** Film time, in seconds, when this shot starts. */
  start: number;
  /** Seconds. A shot of 0 length is a single frame. */
  duration: number;
  keys: CameraKey[];
  /** Metres of handheld drift. 0 is a locked-off tripod. */
  shake?: number;
}

export interface CameraSample {
  pos: Vec3;
  look: Vec3;
  fov: number;
  shake: number;
}

/** A person or thing the lens can be pointed at, in world metres. */
export interface Subject {
  pos: Vec3;
  /** Height of the eyes above `pos.y`. The rig's head sits at 1.62 m. */
  head?: number;
}

export const EYE_HEIGHT = 1.62;
export const DEFAULT_FOV = 60;

export function easeValue(ease: Ease | undefined, x: number): number {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  switch (ease) {
    case 'in':
      return t * t * t;
    case 'out':
      return 1 - (1 - t) * (1 - t) * (1 - t);
    case 'inOut':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case 'step':
      return t < 1 ? 0 : 1;
    case 'linear':
    default:
      return t;
  }
}

export function shotEnd(shot: CameraShot): number {
  return shot.start + Math.max(0, shot.duration);
}

/** The last moment any of these shots is on screen. */
export function shotsEnd(shots: CameraShot[]): number {
  let end = 0;
  for (const shot of shots) end = Math.max(end, shotEnd(shot));
  return end;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

/** Where each key sits in the shot, as 0..1. Explicit `t` wins; the rest are even. */
export function keyTimes(keys: CameraKey[]): number[] {
  if (keys.length <= 1) return [0];
  const times = keys.map((key, i) => (typeof key.t === 'number' ? Math.min(1, Math.max(0, key.t)) : Number.NaN));
  if (times.every((t) => Number.isNaN(t))) {
    return keys.map((_, i) => i / (keys.length - 1));
  }
  // Fill the gaps evenly between the keys that do carry a time, so a film can
  // pin the one moment that matters (a face at 2.4 s) and leave the rest to us.
  let previous = 0;
  for (let i = 0; i < times.length; i++) {
    if (Number.isNaN(times[i])) continue;
    const gap = i - previous;
    if (gap > 1) {
      const from = times[previous];
      const step = (times[i] - from) / gap;
      for (let j = 1; j < gap; j++) times[previous + j] = from + step * j;
    }
    previous = i;
  }
  const lastKnown = times[previous];
  for (let i = previous + 1; i < times.length; i++) {
    times[i] = lastKnown + ((1 - lastKnown) * (i - previous)) / (times.length - 1 - previous);
  }
  times[0] = 0;
  times[times.length - 1] = 1;
  return times;
}

/** Handheld drift, deterministic in film time so two runs of a film match. */
export function shakeOffset(time: number, amount: number): Vec3 {
  if (amount <= 0) return { x: 0, y: 0, z: 0 };
  return {
    x: Math.sin(time * 7.31) * 0.5 + Math.sin(time * 17.13) * 0.5,
    y: Math.sin(time * 5.77 + 1.7) * 0.5 + Math.sin(time * 13.9 + 0.4) * 0.5,
    z: Math.sin(time * 6.43 + 3.1) * 0.5 + Math.sin(time * 11.2 + 2.2) * 0.5,
  };
}

/** Which shot is on screen at `time`. The last shot that has started wins, so a
 *  shot that begins at the same instant as another is a cut. */
export function shotAt(shots: CameraShot[], time: number): CameraShot | null {
  let found: CameraShot | null = null;
  for (const shot of shots) {
    if (shot.start <= time + 1e-6) found = shot;
  }
  return found ?? (shots.length ? shots[0] : null);
}

/**
 * The camera at `time`.
 *
 * Outside the shot list the camera holds its first or last frame instead of
 * snapping to zero, so a film that runs a hair long does not flick the view to
 * the origin.
 */
export function sampleCamera(shots: CameraShot[], time: number): CameraSample | null {
  const shot = shotAt(shots, time);
  if (!shot || !shot.keys.length) return null;
  const keys = shot.keys;
  const times = keyTimes(keys);
  const raw = shot.duration <= 0 ? 1 : (time - shot.start) / shot.duration;
  const local = raw < 0 ? 0 : raw > 1 ? 1 : raw;

  let index = 0;
  for (let i = 0; i < times.length - 1; i++) {
    if (local >= times[i]) index = i;
  }
  const a = keys[index];
  const b = keys[Math.min(keys.length - 1, index + 1)];
  const span = times[Math.min(keys.length - 1, index + 1)] - times[index];
  const f = span <= 0 ? 1 : (local - times[index]) / span;
  const eased = easeValue(b.ease ?? a.ease, f);

  const pos = lerpVec(a.pos, b.pos, eased);
  const look = lerpVec(a.look, b.look, eased);
  const fovA = a.fov ?? b.fov ?? DEFAULT_FOV;
  const fovB = b.fov ?? a.fov ?? DEFAULT_FOV;
  const shake = shot.shake ?? 0;
  const drift = shakeOffset(time, shake);
  return {
    pos: { x: pos.x + drift.x * shake, y: pos.y + drift.y * shake, z: pos.z + drift.z * shake },
    look,
    fov: lerp(fovA, fovB, eased),
    shake,
  };
}

// ---------------------------------------------------------------------------
// Shot builders. A film composes these; it never writes a keyframe by hand
// unless it wants a path this file does not describe.
// ---------------------------------------------------------------------------

export interface ShotOptions {
  fov?: number;
  shake?: number;
  ease?: Ease;
}

/** A point on a circle around `center`, `radius` out, `height` up. */
export function around(center: Vec3, angle: number, radius: number, height: number): Vec3 {
  return {
    x: center.x + Math.sin(angle) * radius,
    y: center.y + height,
    z: center.z + Math.cos(angle) * radius,
  };
}

export function headOf(subject: Subject): Vec3 {
  return { x: subject.pos.x, y: subject.pos.y + (subject.head ?? EYE_HEIGHT), z: subject.pos.z };
}

/** A locked-off shot: the camera does not move for `duration`. */
export function hold(
  id: string,
  start: number,
  duration: number,
  pos: Vec3,
  look: Vec3,
  options: ShotOptions = {},
): CameraShot {
  return {
    id,
    start,
    duration,
    shake: options.shake,
    keys: [
      { pos, look, fov: options.fov },
      { pos, look, fov: options.fov },
    ],
  };
}

/** Any path: the keys are the camera's stops, `t` is when it reaches each one. */
export function move(
  id: string,
  start: number,
  duration: number,
  keys: CameraKey[],
  options: ShotOptions = {},
): CameraShot {
  return { id, start, duration, keys, shake: options.shake };
}

/** A point on a person: his hand at 0.9 m, his chest at 1.3, his eyes at 1.62. */
export function bodyAt(subject: Subject, height: number): Vec3 {
  return { x: subject.pos.x, y: subject.pos.y + height, z: subject.pos.z };
}

/** The middle of two people, for a shot that has to hold both of them. */
export function midpoint(a: Subject, b: Subject): Vec3 {
  return {
    x: (a.pos.x + b.pos.x) / 2,
    y: (a.pos.y + b.pos.y) / 2 + (a.head ?? EYE_HEIGHT) * 0.8,
    z: (a.pos.z + b.pos.z) / 2,
  };
}

export interface ShoulderOptions extends ShotOptions {
  /** Which shoulder: -1 his left, 1 his right. */
  side?: -1 | 1;
  /** How far behind the near person the lens sits. */
  back?: number;
  /** How far off his centre line, toward that shoulder. */
  lateral?: number;
  height?: number;
  /** Height on the far person the lens is aimed at. */
  lookHeight?: number;
}

/**
 * Over the shoulder of the near person, onto the far one.
 *
 * The camera sits behind `near`, offset to one shoulder, and looks at `far` —
 * the shot the Chapter 1 openings ask for in mission 3 ("behind Abqarino's
 * shoulder onto Kimo's face"), and the standard way to put two people in one
 * frame without either of them being the subject of the other's close-up.
 */
export function overShoulder(
  id: string,
  start: number,
  duration: number,
  near: Subject,
  far: Subject,
  options: ShoulderOptions = {},
): CameraShot {
  const side = options.side ?? 1;
  const back = options.back ?? 0.85;
  const lateral = options.lateral ?? 0.55;
  const height = options.height ?? (near.head ?? EYE_HEIGHT) + 0.06;
  const dx = far.pos.x - near.pos.x;
  const dz = far.pos.z - near.pos.z;
  const length = Math.hypot(dx, dz) || 1;
  const forward = { x: dx / length, z: dz / length };
  const right = { x: forward.z, z: -forward.x };
  const pos = {
    x: near.pos.x - forward.x * back + right.x * lateral * side,
    y: near.pos.y + height,
    z: near.pos.z - forward.z * back + right.z * lateral * side,
  };
  const look = bodyAt(far, options.lookHeight ?? (far.head ?? EYE_HEIGHT));
  return {
    id,
    start,
    duration,
    shake: options.shake ?? 0.015,
    keys: [
      { pos, look, fov: options.fov ?? 40, ease: options.ease ?? 'linear' },
      { pos: { x: pos.x - forward.x * 0.25, y: pos.y, z: pos.z - forward.z * 0.25 }, look, fov: options.fov ?? 40 },
    ],
  };
}

export interface PushOptions extends ShotOptions {
  /** Where the camera sits relative to the subject, in radians. */
  angle?: number;
  /** Distance when the shot opens, in metres. */
  fromDist?: number;
  /** Distance when it closes. Smaller than `fromDist` is a push, larger a pull. */
  toDist?: number;
  fromHeight?: number;
  toHeight?: number;
  /** Aim at the subject's eyes (default) or at his feet. */
  aimAtHead?: boolean;
}

/** Toward the subject: the lens closes on him while he stays the same size in frame. */
export function pushIn(
  id: string,
  start: number,
  duration: number,
  subject: Subject,
  options: PushOptions = {},
): CameraShot {
  const angle = options.angle ?? 0;
  const fromDist = options.fromDist ?? 9;
  const toDist = options.toDist ?? 2.4;
  const fromHeight = options.fromHeight ?? 2.2;
  const toHeight = options.toHeight ?? EYE_HEIGHT;
  const look = options.aimAtHead === false ? subject.pos : headOf(subject);
  return {
    id,
    start,
    duration,
    shake: options.shake,
    keys: [
      { pos: around(subject.pos, angle, fromDist, fromHeight), look, fov: options.fov, ease: options.ease ?? 'inOut' },
      { pos: around(subject.pos, angle, toDist, toHeight), look, fov: options.fov },
    ],
  };
}

/** Away from the subject: the street behind him arrives as the lens retreats. */
export function pullBack(
  id: string,
  start: number,
  duration: number,
  subject: Subject,
  options: PushOptions = {},
): CameraShot {
  return pushIn(id, start, duration, subject, {
    ...options,
    fromDist: options.fromDist ?? 2.4,
    toDist: options.toDist ?? 16,
    fromHeight: options.fromHeight ?? EYE_HEIGHT,
    toHeight: options.toHeight ?? 9,
    ease: options.ease ?? 'out',
  });
}

export interface OrbitOptions extends ShotOptions {
  radius?: number;
  height?: number;
  fromAngle: number;
  toAngle: number;
  /** Height on the subject the lens is aimed at. */
  lookHeight?: number;
  /** How many keys the arc is cut into. More is smoother, three is enough. */
  steps?: number;
}

/** A circle around a point: the subject turns in frame while the world moves behind. */
export function orbit(
  id: string,
  start: number,
  duration: number,
  center: Vec3,
  options: OrbitOptions,
): CameraShot {
  const radius = options.radius ?? 7;
  const height = options.height ?? 2.4;
  const look: Vec3 = { x: center.x, y: center.y + (options.lookHeight ?? EYE_HEIGHT), z: center.z };
  const steps = Math.max(2, options.steps ?? 4);
  const keys: CameraKey[] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const angle = lerp(options.fromAngle, options.toAngle, f);
    keys.push({
      pos: around(center, angle, radius, height),
      look,
      fov: options.fov,
      t: f,
      ease: i === 1 ? options.ease ?? 'inOut' : 'linear',
    });
  }
  return { id, start, duration, keys, shake: options.shake };
}

export interface FaceOptions extends ShotOptions {
  angle?: number;
  dist?: number;
  height?: number;
  /** How far the lens drifts in over the shot, in metres. */
  drift?: number;
}

/**
 * On a face, and staying there: the close shot the spec asks for at a given
 * moment. The camera creeps in a few centimetres so the frame is never dead.
 */
export function face(
  id: string,
  start: number,
  duration: number,
  subject: Subject,
  options: FaceOptions = {},
): CameraShot {
  const angle = options.angle ?? 0;
  const dist = options.dist ?? 1.35;
  const height = options.height ?? (subject.head ?? EYE_HEIGHT);
  const drift = options.drift ?? 0.18;
  const look = headOf(subject);
  return {
    id,
    start,
    duration,
    shake: options.shake ?? 0.02,
    keys: [
      { pos: around(subject.pos, angle, dist, height), look, fov: options.fov ?? 34, ease: 'linear' },
      { pos: around(subject.pos, angle, Math.max(0.5, dist - drift), height), look, fov: options.fov ?? 34 },
    ],
  };
}

export interface FlyOptions extends ShotOptions {
  lookFrom: Vec3;
  lookTo?: Vec3;
}

/** A crane or a flyover: from one place in the air to another, looking where told. */
export function fly(
  id: string,
  start: number,
  duration: number,
  from: Vec3,
  to: Vec3,
  options: FlyOptions,
): CameraShot {
  const lookTo = options.lookTo ?? options.lookFrom;
  return {
    id,
    start,
    duration,
    shake: options.shake,
    keys: [
      { pos: from, look: options.lookFrom, fov: options.fov, ease: options.ease ?? 'inOut' },
      { pos: to, look: lookTo, fov: options.fov },
    ],
  };
}

/** True when two shots are on screen at the same moment. A cut is a shot that
 *  starts exactly where the last one ends; an overlap is a film-writing bug. */
export function overlappingShots(shots: CameraShot[]): Array<[string, string]> {
  const bad: Array<[string, string]> = [];
  const sorted = [...shots].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start < shotEnd(sorted[i - 1]) - 1e-6) bad.push([sorted[i - 1].id, sorted[i].id]);
  }
  return bad;
}
