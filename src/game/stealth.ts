/**
 * Stealth: who can see you, how much they have seen, and the alarm that goes
 * with it.
 *
 * Nothing in here knows about a particular mission. A mission hands over a set
 * of guards with routes and eyes, and gets back one number per frame: how far
 * the alarm has counted. Mission 9 is the first customer; mission 10's guards
 * and drones are meant to be the second.
 *
 * The rules are deliberately readable from the outside:
 *  - a guard sees inside a cone, at eye height, and a wall stops the look
 *  - being seen fills that guard's meter; being out of sight drains it
 *  - the alarm counts at the highest meter, and rings at 1
 * so a player can always answer "why did it ring" by looking at the cone.
 */

import * as THREE from 'three';

export interface VisionConfig {
  /** How far the guard can see, in metres. */
  range: number;
  /** Half the width of the cone, in radians. */
  halfAngle: number;
  /** Height of the eyes, for the line-of-sight test. */
  eyeHeight: number;
  /** Seconds in sight before this guard is sure, at close range. */
  fillSeconds: number;
  /** Seconds out of sight before the meter is empty. */
  drainSeconds: number;
}

export const DEFAULT_VISION: VisionConfig = {
  range: 14,
  halfAngle: Math.PI / 7,
  eyeHeight: 1.65,
  fillSeconds: 1.1,
  drainSeconds: 1.8,
};

/** A solid thing that stops a look. The city's own colliders fit this. */
export interface SightBlocker {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

export interface GuardSight {
  x: number;
  z: number;
  yaw: number;
  vision: VisionConfig;
  /** 0 to 1: how sure this guard is that it has seen the player. */
  detection: number;
}

export interface PatrolRoute {
  points: Array<{ x: number; z: number }>;
  /** Metres per second. */
  speed: number;
  /** Seconds spent looking around at each point. */
  waitAt: number;
  /** How fast the guard turns while looking around, radians per second. */
  turnSpeed?: number;
}

export interface PatrolState {
  route: PatrolRoute;
  index: number;
  waitLeft: number;
  /** Yaw the guard is turning towards while it waits. */
  lookYaw: number;
}

/** Forward is (sin yaw, cos yaw), the same convention as the player camera. */
export function forwardOf(yaw: number): { x: number; z: number } {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

function segmentHitsBox(
  ax: number, az: number, bx: number, bz: number,
  box: SightBlocker, eyeHeight: number,
): boolean {
  // A counter at waist height does not stop a standing eye; a wall does.
  if (box.h < eyeHeight - 0.35) return false;
  const hw = box.w / 2;
  const hd = box.d / 2;
  // Cheap reject, then sample the segment. The samples are 0.4 m apart, which
  // is finer than any wall in the city.
  const minX = Math.min(ax, bx);
  const maxX = Math.max(ax, bx);
  const minZ = Math.min(az, bz);
  const maxZ = Math.max(az, bz);
  if (maxX < box.x - hw || minX > box.x + hw || maxZ < box.z - hd || minZ > box.z + hd) return false;
  const len = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(len / 0.4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = ax + (bx - ax) * t;
    const pz = az + (bz - az) * t;
    if (Math.abs(px - box.x) <= hw && Math.abs(pz - box.z) <= hd) return true;
  }
  return false;
}

/** Can this guard see this point? Distance, then angle, then walls. */
export function canSee(
  guard: GuardSight,
  target: { x: number; z: number },
  blockers: SightBlocker[],
): boolean {
  const dx = target.x - guard.x;
  const dz = target.z - guard.z;
  const dist = Math.hypot(dx, dz);
  if (dist > guard.vision.range) return false;
  if (dist < 0.35) return true;
  const fwd = forwardOf(guard.yaw);
  const dot = (dx * fwd.x + dz * fwd.z) / dist;
  if (dot < Math.cos(guard.vision.halfAngle)) return false;
  for (const b of blockers) {
    if (segmentHitsBox(guard.x, guard.z, target.x, target.z, b, guard.vision.eyeHeight)) return false;
  }
  return true;
}

/**
 * One frame of a guard's attention. Close and in front fills faster than far
 * and at the edge of the cone, so backing out of a cone is always worth doing.
 */
export function stepDetection(
  guard: GuardSight,
  target: { x: number; z: number },
  blockers: SightBlocker[],
  dt: number,
): number {
  const seen = canSee(guard, target, blockers);
  const v = guard.vision;
  if (seen) {
    const dist = Math.hypot(target.x - guard.x, target.z - guard.z);
    const closeness = 1 - Math.min(1, dist / v.range) * 0.6;
    guard.detection = Math.min(1, guard.detection + (dt / v.fillSeconds) * closeness);
  } else {
    guard.detection = Math.max(0, guard.detection - dt / v.drainSeconds);
  }
  return guard.detection;
}

/** Walk a guard along its route and turn it towards where it is going. */
export function stepPatrol(
  guard: { x: number; z: number; yaw: number },
  patrol: PatrolState,
  dt: number,
): void {
  const { route } = patrol;
  if (route.points.length === 0) return;
  if (patrol.waitLeft > 0) {
    patrol.waitLeft = Math.max(0, patrol.waitLeft - dt);
    const turn = route.turnSpeed ?? 1.6;
    let delta = patrol.lookYaw - guard.yaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    guard.yaw += Math.sign(delta) * Math.min(Math.abs(delta), turn * dt);
    return;
  }
  const target = route.points[patrol.index % route.points.length];
  const dx = target.x - guard.x;
  const dz = target.z - guard.z;
  const dist = Math.hypot(dx, dz);
  const wantYaw = Math.atan2(dx, dz);
  let delta = wantYaw - guard.yaw;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const turn = (route.turnSpeed ?? 1.6) * 2;
  guard.yaw += Math.sign(delta) * Math.min(Math.abs(delta), turn * dt);
  const stepLen = route.speed * dt;
  if (dist <= stepLen || dist < 0.12) {
    guard.x = target.x;
    guard.z = target.z;
    patrol.index = (patrol.index + 1) % route.points.length;
    patrol.waitLeft = route.waitAt;
    // Look around while standing still: a quarter turn off the route heading.
    patrol.lookYaw = guard.yaw + (Math.random() < 0.5 ? -1 : 1) * (Math.PI / 3);
  } else {
    guard.x += (dx / dist) * stepLen;
    guard.z += (dz / dist) * stepLen;
  }
}

export type AlarmState = 'calm' | 'counting' | 'ringing';

/**
 * The alarm. It counts while anybody is sure they have seen something, and it
 * rings when the count reaches one. When the count falls back to zero it goes
 * quiet again, so breaking line of sight is always the way out.
 */
export class Alarm {
  state: AlarmState = 'calm';
  /** 0 to 1. */
  level = 0;
  /** Seconds the alarm has been ringing, for the mission to act on. */
  ringingFor = 0;
  /** Seconds of grace after the count reaches one before it rings. */
  grace: number;

  constructor(grace = 1.2) {
    this.grace = grace;
  }

  /** Feed it the highest guard meter this frame. */
  update(highest: number, dt: number): AlarmState {
    this.level = Math.max(0, Math.min(1, highest));
    if (this.level >= 1) {
      this.state = 'counting';
      this.ringingFor += dt;
      if (this.ringingFor >= this.grace) this.state = 'ringing';
    } else {
      this.state = this.level > 0 ? 'counting' : 'calm';
      this.ringingFor = 0;
    }
    return this.state;
  }

  reset(): void {
    this.state = 'calm';
    this.level = 0;
    this.ringingFor = 0;
  }
}

/**
 * A cone on the ground, so the player can see what the guard can see. It is a
 * flat sector lying on the pavement, brighter as the guard gets more sure.
 */
export function createConeMesh(vision: VisionConfig, color = 0xfbbf24): THREE.Mesh {
  const geo = new THREE.RingGeometry(
    0.4,
    vision.range,
    Math.max(12, Math.round((vision.halfAngle * 2 * vision.range) / 0.7)),
    1,
    -vision.halfAngle + Math.PI / 2,
    vision.halfAngle * 2,
  );
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2;
  return mesh;
}

/** Put a cone at a guard's feet, pointing where the guard looks, and tint it. */
export function updateConeMesh(mesh: THREE.Mesh, guard: GuardSight, groundY: number): void {
  mesh.position.set(guard.x, groundY + 0.04, guard.z);
  mesh.rotation.z = -guard.yaw + Math.PI;
  const mat = mesh.material as THREE.MeshBasicMaterial;
  const level = guard.detection;
  // Bright enough to read on a dark floor: at 0.14 the cone was there and
  // invisible, which is the same as not telegraphing anything.
  mat.opacity = 0.3 + level * 0.4;
  mat.color.setHex(level > 0.85 ? 0xef4444 : level > 0.35 ? 0xf97316 : 0xfbbf24);
}

export interface StealthGuard {
  guard: GuardSight;
  patrol?: PatrolState;
  cone: THREE.Mesh;
}

export interface StealthFrame {
  alarmState: AlarmState;
  level: number;
  /** The guard most sure it has seen the player, if any. */
  seenBy: StealthGuard | null;
}

/**
 * One run of stealth: the guards, their cones and the alarm, stepped together.
 * The mission owns the guards' lives; this owns only what they can see.
 */
export class StealthRun {
  guards: StealthGuard[] = [];
  alarm = new Alarm();
  /** Set once the alarm has rung, so the mission acts on the edge, not every frame. */
  hasRung = false;

  add(guard: GuardSight, cone: THREE.Mesh, patrol?: PatrolState): StealthGuard {
    const g: StealthGuard = { guard, cone, patrol };
    this.guards.push(g);
    return g;
  }

  update(
    dt: number,
    player: { x: number; z: number },
    blockers: SightBlocker[],
    groundY = 0,
  ): StealthFrame {
    let highest = 0;
    let seenBy: StealthGuard | null = null;
    for (const g of this.guards) {
      if (g.patrol) stepPatrol(g.guard, g.patrol, dt);
      const level = stepDetection(g.guard, player, blockers, dt);
      if (level > highest) {
        highest = level;
        seenBy = g;
      }
      updateConeMesh(g.cone, g.guard, groundY);
    }
    const state = this.alarm.update(highest, dt);
    if (state === 'ringing') this.hasRung = true;
    return { alarmState: state, level: highest, seenBy: highest > 0 ? seenBy : null };
  }

  reset(): void {
    this.alarm.reset();
    this.hasRung = false;
    for (const g of this.guards) g.guard.detection = 0;
  }
}
