import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Weapon models: one low-poly GLB per weapon, authored with the grip at the
 * origin and the barrel down +Z, so a model drops straight onto `weaponMount`
 * without a rotation or scale fix. Every clip set carries `hold` plus `fire`
 * (or `swing` for the melee bat) and `reload`.
 *
 * The primitive mesh built in `createWeaponMesh` stays as the synchronous
 * fallback: the GLB is swapped in as soon as it loads, the same way the
 * character rigs replace their primitive bodies.
 */

export type WeaponModelId = 'melee' | 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'rpg';

const BASE = import.meta.env.BASE_URL || '/';

const WEAPON_URLS: Record<WeaponModelId, string> = {
  melee: `${BASE}models/weapons/bat.glb`,
  pistol: `${BASE}models/weapons/pistol.glb`,
  smg: `${BASE}models/weapons/smg.glb`,
  shotgun: `${BASE}models/weapons/shotgun.glb`,
  rifle: `${BASE}models/weapons/rifle.glb`,
  rpg: `${BASE}models/weapons/rpg.glb`,
};

interface LoadedWeapon {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

export interface WeaponAnimator {
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  /** Clip currently faded in, so repeated fire calls do not restart it. */
  current: string;
}

/**
 * The weapon GLBs each ship one animation track whose target property is literally
 * "undefined", an exporter artefact: three.js warns on every bind, 407 console
 * errors on load across the eight files. A track is kept only when it names a
 * property that really exists on the object it targets, so this covers any weapon
 * added later without touching the assets.
 *
 * A clip that loses tracks is kept, minus the bad ones, rather than dropped: its
 * action then never binds, and the weapon still reports the clip by name.
 */
function sanitizeClip(clip: THREE.AnimationClip, root: THREE.Object3D): THREE.AnimationClip {
  const tracks = clip.tracks.filter((track) => {
    const parsed = THREE.PropertyBinding.parseTrackName(track.name);
    if (!parsed.propertyName || parsed.propertyName === 'undefined') return false;
    const node = parsed.nodeName ? THREE.PropertyBinding.findNode(root, parsed.nodeName) : root;
    if (!node) return false;
    return parsed.propertyName in node;
  });
  if (tracks.length === clip.tracks.length) return clip;
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

const cache = new Map<WeaponModelId, Promise<LoadedWeapon>>();
const loader = new GLTFLoader();
const animators = new Set<WeaponAnimator>();

function loadWeapon(id: WeaponModelId): Promise<LoadedWeapon> {
  const hit = cache.get(id);
  if (hit) return hit;
  const promise = new Promise<LoadedWeapon>((resolve, reject) => {
    loader.load(
      WEAPON_URLS[id],
      (gltf) => {
        const scene = gltf.scene as THREE.Group;
        scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.frustumCulled = false;
          const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
          if (mat) {
            // Guns read as metal in this light rig; the vertex colours carry the rest.
            mat.metalness = Math.min(0.6, Math.max(0.3, mat.metalness ?? 0.35));
            mat.roughness = Math.min(0.7, Math.max(0.35, mat.roughness ?? 0.5));
            mat.envMapIntensity = 0.9;
          }
        });
        const clips = (gltf.animations ?? []).map((clip) => sanitizeClip(clip, scene));
        resolve({ scene, clips });
      },
      undefined,
      (err) => reject(err),
    );
  });
  cache.set(id, promise);
  return promise;
}

/**
 * Swap a weapon group's primitive body for its GLB and start the `hold` loop.
 * Safe to call before the file is fetched: the primitive simply stays visible
 * until the model arrives (and forever if it never does).
 */
export function attachWeaponModel(id: WeaponModelId, group: THREE.Group): void {
  void loadWeapon(id)
    .then(({ scene, clips }) => {
      const model = scene.clone(true);
      const primitives = group.children.filter((c) => c !== model);
      group.add(model);
      for (const p of primitives) p.visible = false;

      const mixer = new THREE.AnimationMixer(model);
      const actions: Record<string, THREE.AnimationAction> = {};
      for (const clip of clips) {
        const action = mixer.clipAction(clip);
        actions[clip.name] = action;
      }
      const hold = actions.hold;
      if (hold) {
        hold.setLoop(THREE.LoopRepeat, Infinity);
        hold.play();
      }
      for (const name of ['fire', 'swing', 'reload']) {
        const action = actions[name];
        if (!action) continue;
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      const animator: WeaponAnimator = { mixer, actions, current: 'hold' };
      group.userData.weaponAnimator = animator;
      animators.add(animator);
    })
    .catch(() => {
      /* primitive body stays */
    });
}

function play(animator: WeaponAnimator, name: string, fade = 0.06): boolean {
  const action = animator.actions[name];
  if (!action) return false;
  const hold = animator.actions.hold;
  action.reset();
  action.setEffectiveWeight(1);
  action.fadeIn(fade).play();
  if (hold) hold.fadeOut(fade);
  animator.current = name;
  return true;
}

/** Fire the weapon: `swing` for the bat, `fire` for everything with a trigger. */
export function playWeaponFire(group: THREE.Object3D | undefined | null): void {
  const animator = group?.userData?.weaponAnimator as WeaponAnimator | undefined;
  if (!animator) return;
  if (!play(animator, 'fire', 0.04)) play(animator, 'swing', 0.04);
}

/** Reload the weapon: magazine / pump / breech cycle. */
export function playWeaponReload(group: THREE.Object3D | undefined | null): void {
  const animator = group?.userData?.weaponAnimator as WeaponAnimator | undefined;
  if (!animator) return;
  play(animator, 'reload', 0.08);
}

/** Advance every weapon mixer; call once per frame. */
export function updateWeaponAnimations(dt: number): void {
  for (const animator of animators) {
    animator.mixer.update(dt);
    // Once a one-shot clip has run out, ease back into the hold loop.
    if (animator.current !== 'hold') {
      const action = animator.actions[animator.current];
      const finished = action && !action.isRunning();
      if (finished || (action && action.time >= action.getClip().duration - 1e-3)) {
        const hold = animator.actions.hold;
        if (hold) {
          hold.reset().fadeIn(0.12).play();
        }
        action?.fadeOut(0.12);
        animator.current = 'hold';
      }
    }
  }
}
