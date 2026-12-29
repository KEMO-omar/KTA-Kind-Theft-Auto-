import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Rigged character models (Quaternius, CC0 / CC BY 3.0 — see CREDITS.md).
 *
 * One 62-bone rig and 24 in-place clips are shared by every model, so a model is
 * loaded once and instanced with SkeletonUtils.clone; a plain clone would share
 * the bones and every character would move in lockstep.
 */

export type CharacterModelId =
  | 'asila'
  | 'ped_female_worker'
  | 'char_bouncer'
  | 'char_bruiser'
  | 'ped_casual'
  | 'ped_hoodie'
  | 'ped_beach'
  | 'ped_worker';

export type CharacterPose = 'idle' | 'walk' | 'run';

interface LoadedModel {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  /** Height of the source model in metres, measured from its own bounding box. */
  height: number;
}

const MODEL_URLS: Record<CharacterModelId, string> = {
  asila: '/models/asila.glb',
  ped_female_worker: '/models/ped_female_worker.glb',
  char_bouncer: '/models/char_bouncer.glb',
  char_bruiser: '/models/char_bruiser.glb',
  ped_casual: '/models/ped_casual.glb',
  ped_hoodie: '/models/ped_hoodie.glb',
  ped_beach: '/models/ped_beach.glb',
  ped_worker: '/models/ped_worker.glb',
};

const cache = new Map<CharacterModelId, Promise<LoadedModel>>();
const loader = new GLTFLoader();

function clipFor(clips: THREE.AnimationClip[], name: string): THREE.AnimationClip | undefined {
  // Clip names are "CharacterArmature|Idle" and friends; match on the suffix so
  // a renamed armature does not break the mapping.
  return clips.find((c) => c.name === name) ?? clips.find((c) => c.name.endsWith(`|${name}`)) ?? clips.find((c) => c.name.toLowerCase().includes(name.toLowerCase()));
}

function measureHeight(object: THREE.Object3D): number {
  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  box.getSize(size);
  return size.y || 1;
}

export function loadCharacterModel(id: CharacterModelId): Promise<LoadedModel> {
  const hit = cache.get(id);
  if (hit) return hit;
  const promise = new Promise<LoadedModel>((resolve, reject) => {
    loader.load(
      MODEL_URLS[id],
      (gltf) => {
        const scene = gltf.scene as THREE.Group;
        scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;
            const mat = mesh.material as THREE.MeshStandardMaterial;
            if (mat) {
              mat.roughness = Math.min(1, (mat.roughness ?? 0.8) * 1.05);
              mat.metalness = Math.max(0, Math.min(0.15, mat.metalness ?? 0));
            }
          }
        });
        resolve({ scene, clips: gltf.animations ?? [], height: measureHeight(scene) });
      },
      undefined,
      (err) => reject(err),
    );
  });
  cache.set(id, promise);
  return promise;
}

export interface CharacterInstance {
  /** Add this to the scene (or to an existing rig group). */
  root: THREE.Group;
  /** Advance animation; call once per frame for characters near the camera. */
  update: (dt: number, speed: number) => void;
  /** Force a pose regardless of speed (used while entering vehicles etc.). */
  setPose: (pose: CharacterPose) => void;
  /** Show or hide the primitive body this model replaced (far LOD / fallback). */
  setPrimitiveVisible: (visible: boolean) => void;
  dispose: () => void;
}

/**
 * Build one animated instance. `targetHeight` scales the model so it matches the
 * game's proportions (the player reference is 1.8 m).
 */
export function createCharacterInstance(
  model: LoadedModel,
  targetHeight = 1.8,
): CharacterInstance {
  const root = new THREE.Group();
  const body = cloneSkinned(model.scene) as THREE.Group;
  const scale = targetHeight / model.height;
  body.scale.setScalar(scale);
  root.add(body);

  const mixer = new THREE.AnimationMixer(body);
  const idleClip = clipFor(model.clips, 'Idle') ?? clipFor(model.clips, 'Idle_Neutral');
  const walkClip = clipFor(model.clips, 'Walk');
  const runClip = clipFor(model.clips, 'Run');

  const actions: Partial<Record<CharacterPose, THREE.AnimationAction>> = {};
  if (idleClip) actions.idle = mixer.clipAction(idleClip);
  if (walkClip) actions.walk = mixer.clipAction(walkClip);
  if (runClip) actions.run = mixer.clipAction(runClip);

  let current: CharacterPose = 'idle';
  const play = (pose: CharacterPose) => {
    if (pose === current) return;
    const next = actions[pose];
    if (!next) return;
    const prev = actions[current];
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    if (prev) prev.crossFadeTo(next, 0.18, false);
    current = pose;
  };

  actions.idle?.play();

  const update = (dt: number, speed: number) => {
    const pose: CharacterPose = speed > 6.5 ? 'run' : speed > 0.35 ? 'walk' : 'idle';
    play(pose);
    // Match stride to movement so the feet do not skate.
    const action = actions[pose];
    if (action && pose !== 'idle') {
      action.timeScale = THREE.MathUtils.clamp(speed / (pose === 'run' ? 7.5 : 2.2), 0.65, 1.6);
    }
    mixer.update(dt);
  };

  const primitiveMeshes: THREE.Mesh[] = [];
  const setPrimitiveVisible = (visible: boolean) => {
    primitiveMeshes.forEach((mesh) => (mesh.visible = visible));
  };

  const dispose = () => {
    mixer.stopAllAction();
    root.remove(body);
  };

  return { root, update, setPose: play, setPrimitiveVisible, dispose };
}

/**
 * Hide the primitive body of an existing rig while keeping its contact shadow and
 * any transparent helper meshes visible, then parent the real model to the rig so
 * all the existing movement code keeps driving it.
 */
export function attachInstanceToRig(rigGroup: THREE.Group, instance: CharacterInstance) {
  // The primitive body is nested inside limb pivot groups, so hide recursively.
  const hidden: THREE.Mesh[] = [];
  rigGroup.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.Material | THREE.Material[];
    const transparent = Array.isArray(mat) ? mat.some((m) => m.transparent) : Boolean(mat && mat.transparent);
    if (!transparent) {
      mesh.visible = false;
      hidden.push(mesh);
    }
  });
  instance.setPrimitiveVisible = (visible: boolean) => hidden.forEach((m) => (m.visible = visible));
  rigGroup.add(instance.root);
}
