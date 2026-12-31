import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { VehicleKind } from '../types/game';
import type { VehicleRig } from './models';

/**
 * The animated vehicle bodies.
 *
 * Ten vehicle GLBs ship with named clips - wheel-spin, steer, body-idle,
 * doors-open, headlights-on, brake-on, indicator-blink - and a sidecar JSON
 * that names the nodes and gives the wheel radius. This module puts one of
 * those bodies on a vehicle the engine already drives: the procedural rig keeps
 * the physics, the seat mounts and the contact shadow, and its own meshes are
 * hidden under the GLB so a car is drawn once, not twice.
 *
 * The wheel is the point. A wheel's rotation rate is not a look, it is
 * speed / circumference: at 11 m/s on a 0.365 m wheel that is 4.8 turns a
 * second, and a clip played at a fixed rate looks like a car sliding on ice.
 */

const BASE = import.meta.env.BASE_URL || '/';

/** Which drivable kind is which asset. Kinds with no asset stay procedural. */
export const VEHICLE_ASSET: Partial<Record<VehicleKind, string>> = {
  taxi: 'taxi-1978',
  hatch: 'hatchback',
  pickup: 'pickup',
  minibus: 'microbus',
  tuktuk: 'tuktuk',
  bike: 'motorcycle',
};

export interface VehicleAnimation {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  wheelSpin: THREE.AnimationAction | null;
  steer: THREE.AnimationAction | null;
  bodyIdle: THREE.AnimationAction | null;
  brake: THREE.AnimationAction | null;
  wheelRadius: number;
  /** Wheel nodes, kept so a test can read their rotation without the mixer. */
  wheels: THREE.Object3D[];
}

interface Sidecar {
  animations?: {
    wheelSpin?: { clip?: string; wheelRadius?: number; nodes?: string[] };
    steer?: { clip?: string };
    bodyIdle?: { clip?: string };
    lights?: { brake?: string };
  };
}

interface LoadedAsset {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  wheelRadius: number;
  wheelNodes: string[];
  steerClip: string;
  bodyIdleClip: string;
  brakeClip: string;
  spinClip: string;
}

const loader = new GLTFLoader();
const assets = new Map<string, Promise<LoadedAsset | null>>();
/** Animation state, keyed by the rig group it was attached to. */
const running = new WeakMap<THREE.Group, VehicleAnimation>();

function clipNamed(clips: THREE.AnimationClip[], name: string): THREE.AnimationClip | null {
  if (!name) return null;
  return (
    clips.find((c) => c.name === name) ??
    clips.find((c) => c.name.endsWith(`|${name}`)) ??
    clips.find((c) => c.name.toLowerCase() === name.toLowerCase()) ??
    null
  );
}

async function loadAsset(name: string): Promise<LoadedAsset | null> {
  try {
    const [gltf, sidecar] = await Promise.all([
      loader.loadAsync(`${BASE}models/vehicles/${name}.glb`),
      fetch(`${BASE}models/vehicles/${name}.json`)
        .then((res) => (res.ok ? (res.json() as Promise<Sidecar>) : null))
        .catch(() => null),
    ]);
    const animations = sidecar?.animations;
    return {
      scene: gltf.scene,
      clips: gltf.animations,
      wheelRadius: animations?.wheelSpin?.wheelRadius ?? 0.33,
      wheelNodes: animations?.wheelSpin?.nodes ?? ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'],
      spinClip: animations?.wheelSpin?.clip ?? 'wheel-spin',
      steerClip: animations?.steer?.clip ?? 'steer',
      bodyIdleClip: animations?.bodyIdle?.clip ?? 'body-idle',
      brakeClip: animations?.lights?.brake ?? 'brake-on',
    };
  } catch (err) {
    // A missing asset is not a reason to lose the car: the procedural body
    // stays exactly as it was, which is what a kind with no asset shows.
    console.warn('[vehicle-anim] asset missing', name, err);
    return null;
  }
}

function assetFor(name: string): Promise<LoadedAsset | null> {
  let pending = assets.get(name);
  if (!pending) {
    pending = loadAsset(name);
    assets.set(name, pending);
  }
  return pending;
}

/** Start the download early so the parse lands on a later frame. */
export function preloadVehicleAssets() {
  Object.values(VEHICLE_ASSET).forEach((name) => {
    if (name) void assetFor(name);
  });
}

function isKeepAlive(child: THREE.Object3D, rig: VehicleRig): boolean {
  if (child === rig.driverMount || child === rig.passengerMount || child === rig.riderMount) return true;
  const mesh = child as THREE.Mesh;
  // The contact shadow is the one mesh under the rig that is not the car.
  return !!mesh.isMesh && (mesh.material as THREE.Material)?.type === 'MeshBasicMaterial';
}

/**
 * Put the animated body on a rig that already exists. Idempotent per rig.
 * The procedural meshes are hidden, not removed: the seat mounts and the
 * contact shadow live among them, and the character riding the car is a child
 * of a mount.
 */
export function attachVehicleAnimation(rig: VehicleRig, kind: VehicleKind, paint: number) {
  const name = VEHICLE_ASSET[kind];
  if (!name || running.has(rig.group)) return;
  void assetFor(name).then((asset) => {
    if (!asset || running.has(rig.group)) return;

    const root = asset.scene.clone(true);
    let painted = false;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const source = mesh.material as THREE.MeshStandardMaterial;
      if (!painted && source && source.isMeshStandardMaterial) {
        // One material for the whole car, vertex colours near white, so a
        // colour here is the paint and not a filter over someone else's
        // palette. Same rule the kerbside cars already follow.
        const material = source.clone();
        material.color.setHex(paint);
        mesh.material = material;
        painted = true;
      }
    });

    for (const child of rig.group.children) {
      if (!isKeepAlive(child, rig)) child.visible = false;
    }
    rig.group.add(root);

    const mixer = new THREE.AnimationMixer(root);
    const spin = clipNamed(asset.clips, asset.spinClip);
    const steer = clipNamed(asset.clips, asset.steerClip);
    const idle = clipNamed(asset.clips, asset.bodyIdleClip);
    const brake = clipNamed(asset.clips, asset.brakeClip);

    const wheelSpin = spin ? mixer.clipAction(spin) : null;
    if (wheelSpin) {
      wheelSpin.setLoop(THREE.LoopRepeat, Infinity);
      wheelSpin.play();
      wheelSpin.paused = true;
    }
    const bodyIdle = idle ? mixer.clipAction(idle) : null;
    if (bodyIdle) {
      bodyIdle.setLoop(THREE.LoopRepeat, Infinity);
      bodyIdle.play();
    }
    const steerAction = steer ? mixer.clipAction(steer) : null;
    if (steerAction) {
      steerAction.setLoop(THREE.LoopOnce, 1);
      steerAction.clampWhenFinished = true;
      steerAction.play();
      steerAction.paused = true;
    }
    const brakeAction = brake ? mixer.clipAction(brake) : null;
    if (brakeAction) {
      brakeAction.setLoop(THREE.LoopOnce, 1);
      brakeAction.clampWhenFinished = true;
      brakeAction.play();
      brakeAction.paused = true;
    }

    const wheels: THREE.Object3D[] = [];
    for (const nodeName of asset.wheelNodes) {
      const node = root.getObjectByName(nodeName);
      if (node) wheels.push(node);
    }

    running.set(rig.group, {
      root,
      mixer,
      wheelSpin,
      steer: steerAction,
      bodyIdle,
      brake: brakeAction,
      wheelRadius: asset.wheelRadius,
      wheels,
    });
  });
}

/**
 * Drive the body from the car's own motion. `speed` is metres per second,
 * `steer` -1..1, `braking` true while the car is slowing under the brake.
 */
export function updateVehicleAnimation(rig: VehicleRig, dt: number, speed: number, steer: number, braking = false) {
  const anim = running.get(rig.group);
  if (!anim) return;

  if (anim.wheelSpin) {
    const circumference = 2 * Math.PI * anim.wheelRadius;
    const turnsPerSecond = Math.abs(speed) / Math.max(0.05, circumference);
    anim.wheelSpin.paused = turnsPerSecond < 0.02;
    anim.wheelSpin.timeScale = speed < 0 ? -turnsPerSecond : turnsPerSecond;
  }
  if (anim.bodyIdle) anim.bodyIdle.timeScale = 0.5 + Math.min(1.2, Math.abs(speed) / 18);
  if (anim.steer) {
    anim.steer.time = THREE.MathUtils.clamp(steer * 0.5 + 0.5, 0, 1) * anim.steer.getClip().duration;
  }
  if (anim.brake) {
    anim.brake.time = braking ? anim.brake.getClip().duration : 0;
  }
  anim.mixer.update(dt);
}

/** Read back what the wheels are doing. Used by the runtime proof. */
export function vehicleAnimationState(rig: VehicleRig) {
  const anim = running.get(rig.group);
  if (!anim) return null;
  const angle = (o: THREE.Object3D) => {
    // The clip writes a quaternion, so read the angle back off it rather than
    // the Euler that nothing updates.
    const q = o.quaternion;
    return (2 * Math.atan2(q.x, q.w) * 180) / Math.PI;
  };
  return {
    wheelRadius: anim.wheelRadius,
    timeScale: anim.wheelSpin?.timeScale ?? 0,
    time: anim.wheelSpin?.time ?? 0,
    wheels: anim.wheels.map((w) => ({ name: w.name, angleDeg: angle(w) })),
  };
}
