import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { yieldToMain } from './cooperative';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeSkinnedBody, type MergeReport } from './mergeSkinnedBody';
import { perfBegin, perfEnd, perfOn } from './perf';

/**
 * Rigged character models (Quaternius, CC0 / CC BY 3.0 — see CREDITS.md).
 *
 * One 62-bone rig and 24 in-place clips are shared by every model, so a model is
 * loaded once and instanced with SkeletonUtils.clone; a plain clone would share
 * the bones and every character would move in lockstep.
 */

export type CharacterModelId =
  | 'kimo'
  | 'asila'
  | 'abqarino'
  | 'mostashar'
  | 'rafai'
  | 'tamer'
  | 'hag'
  | 'baqal'
  | 'shopowner'
  | 'guard1'
  | 'guard2'
  | 'bawab'
  | 'batgy1'
  | 'batgy2'
  | 'batgy3'
  | 'ped_female_worker'
  | 'char_bouncer'
  | 'char_bruiser'
  | 'ped_casual'
  | 'ped_hoodie'
  | 'ped_beach'
  | 'ped_worker';

export type CharacterPose =
  | 'idle'
  | 'walk'
  | 'run'
  | 'seated'
  | 'aim'
  | 'fall'
  | 'death'
  | 'hit'
  | 'interaction'
  | 'punch'
  | 'shoot'
  /**
   * A body through a jump's arc, tucked. No clip ships a jump - the rigs carry
   * `fall`, which is a body going down backwards - so this pose is posed on the
   * bones instead (see applyProcedural). It was Kareem's "كيمو لما ببنط بيتقلب
   * على ضهرو": a jump used to play the fall clip on the way down.
   */
  | 'jump'
  /**
   * The melee swing: one arm sweeping across the body over a third of a second.
   * The rig's `punch` clip is a straight jab and leaves a bat hanging at the
   * hip, so the swing is posed here too.
   */
  | 'swing';

/**
 * Ground speed each locomotion cycle covers, measured off the clips themselves as
 * the foot's backward travel while it is planted. The old divisors (2.2 walk, 7.5
 * run) assumed a stride roughly twice as long as Kimo's, which slid his feet about
 * 5x at the game's walking speed. timeScale is now speed / clip speed.
 *
 * The ceiling is not a taste knob, it is what the player's speed demands: kimo's
 * run clip covers 0.97 m/s of ground, so the old 2.2 ceiling capped him at 2.14
 * m/s while the controller moved him at 8.14 - the body slid 3.8x its stride,
 * which is the "sliding" walk the player reported. 6.5 leaves headroom over the
 * 5.87 the current on-foot speed needs, so the feet stay planted.
 */
const WALK_CLIP_SPEED = 1.15;
const RUN_CLIP_SPEED = 1.3;
const STRIDE_TIME_SCALE_MAX = 6.5;

/**
 * Speed at which the rig switches from its walk cycle to its run cycle.
 *
 * It was 6.5, which the player never dropped below: his on-foot speed is
 * 6.9 * speedMultiplier (8.14 for Kimo), so the walk clip was dead code and he
 * was always running.
 *
 * Then it was 2.5, which is below his walking speed of 3.0 * 1.18 = 3.54, so
 * the walk clip was still dead code - measured in the engine, holding forward
 * played the run clip and nothing else. Kareem's "ظبط شخصية كيمو شوية في حركته"
 * is partly this: he has never seen Kimo walk. The line now sits between his
 * walk (3.54) and his sprint (5.31).
 */
const RUN_ABOVE = 4.1;

/**
 * aim raises the arms, holds them up for about a second, then drops them on its
 * final frame. Freezing the clip at 80% of its length keeps the arms up for as
 * long as the player is aiming, without a second animation to blend into.
 */
const AIM_HOLD_FRACTION = 0.8;
/**
 * Where the fall pose is frozen, as a fraction of the clip. The delivered fall clip
 * settles onto the character's back in its last third; freezing before that keeps a
 * falling body on screen and keeps the supine frame off it entirely.
 */
const FALL_HOLD_FRACTION = 0.55;

export interface LoadedModel {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  /** Height of the source model in metres, measured from its own bounding box. */
  height: number;
}

// GitHub Pages serves the app from a sub-path, so the model path carries the build base.
const BASE = import.meta.env.BASE_URL || '/';

const MODEL_URLS: Record<CharacterModelId, string> = {
  kimo: `${BASE}models/kimo.glb`,
  asila: `${BASE}models/asila.glb`,
  abqarino: `${BASE}models/abqarino.glb`,
  mostashar: `${BASE}models/mostashar.glb`,
  rafai: `${BASE}models/rafai.glb`,
  tamer: `${BASE}models/tamer.glb`,
  hag: `${BASE}models/hag.glb`,
  baqal: `${BASE}models/baqal.glb`,
  shopowner: `${BASE}models/shopowner.glb`,
  guard1: `${BASE}models/guard1.glb`,
  guard2: `${BASE}models/guard2.glb`,
  bawab: `${BASE}models/bawab.glb`,
  batgy1: `${BASE}models/batgy1.glb`,
  batgy2: `${BASE}models/batgy2.glb`,
  batgy3: `${BASE}models/batgy3.glb`,
  ped_female_worker: `${BASE}models/ped_female_worker.glb`,
  char_bouncer: `${BASE}models/char_bouncer.glb`,
  char_bruiser: `${BASE}models/char_bruiser.glb`,
  ped_casual: `${BASE}models/ped_casual.glb`,
  ped_hoodie: `${BASE}models/ped_hoodie.glb`,
  ped_beach: `${BASE}models/ped_beach.glb`,
  ped_worker: `${BASE}models/ped_worker.glb`,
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

/**
 * How tall a rigged body actually draws, in metres.
 *
 * `measureHeight` reads the geometry's bounding box through each mesh's world
 * matrix, and for the pedestrian rigs that matrix carries a scale the renderer
 * then cancels: a skinned mesh bound in 'attached' mode recomputes
 * bindMatrixInverse from its own world matrix every frame, so its world scale
 * has no effect on the result and only the bone matrices decide the size. The
 * box therefore said 61 units while the body drew 5 cm.
 *
 * This measures the thing that is drawn: every vertex through its own bones,
 * then into world space. It is not cheap, so callers measure once per model and
 * keep the answer (see `rigHeights`).
 */
function measureSkinnedHeight(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  let min = Infinity;
  let max = -Infinity;
  root.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const positions = mesh.geometry.getAttribute('position');
    if (!positions) return;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i);
      mesh.applyBoneTransform(i, point);
      mesh.localToWorld(point);
      if (point.y < min) min = point.y;
      if (point.y > max) max = point.y;
    }
  });
  return Number.isFinite(min) && Number.isFinite(max) ? max - min : 0;
}

/**
 * The height each model draws at with its armature left alone, measured once.
 *
 * A rig's drawn size is linear in its armature's scale, so one measurement per
 * model serves every instance: a pedestrian asked for 1.76 m gets 1.76 / this.
 */
const rigHeights = new WeakMap<LoadedModel, number>();

/**
 * Scale a rig so the body draws at the height it was asked for.
 *
 * The scale goes on the node that carries the skeleton, not on the body group:
 * a skinned mesh in 'attached' mode ignores its own world scale, so scaling the
 * body group changes nothing on screen, which is exactly how a street of
 * pedestrians came to draw 5 cm tall while every check said they were the right
 * size. The carrier is the skeleton's first bone's parent (the armature), which
 * no clip animates; a rig whose root bone has no such parent is scaled on the
 * bone itself.
 */
function scaleRigToHeight(root: THREE.Object3D, factor: number): void {
  const carriers = new Set<THREE.Object3D>();
  root.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const bone = mesh.skeleton?.bones?.[0];
    if (!bone) return;
    const parent = bone.parent;
    carriers.add(parent && !(parent as THREE.Bone).isBone ? parent : bone);
  });
  carriers.forEach((carrier) => carrier.scale.multiplyScalar(factor));
}

/**
 * One model at a time, with a yield before each.
 *
 * Every character GLB is around 1.4 MB and its parse is main-thread work.
 * Spawning the street fired a dozen of them at once, so the parse of all twelve
 * landed in one long block right after the world appeared: the freeze the player
 * felt first. Queued, each parse is its own task, the frames between them stay
 * playable, and the later models are only fetched once the earlier ones are in.
 */
let characterQueue: Promise<unknown> = Promise.resolve();

function queueCharacterLoad<T>(task: () => Promise<T>): Promise<T> {
  const run = characterQueue.then(async () => {
    await yieldToMain();
    return task();
  });
  characterQueue = run.catch(() => undefined);
  return run;
}

/**
 * Bytes only: start the download now, parse it later.
 *
 * A GLB is 1.4 MB and its parse is main-thread work, but the download is not.
 * Fetching during the city build costs nothing the player can feel, and the
 * parse then happens after the first frame from memory instead of after a
 * round trip. loadCharacterModel() uses whatever this left behind.
 */
const prefetched = new Map<CharacterModelId, Promise<ArrayBuffer>>();

export function prefetchCharacterModel(id: CharacterModelId): Promise<ArrayBuffer> {
  const hit = prefetched.get(id);
  if (hit) return hit;
  const run = fetch(MODEL_URLS[id]).then((res) => {
    if (!res.ok) throw new Error(`model ${id}: HTTP ${res.status}`);
    return res.arrayBuffer();
  });
  prefetched.set(id, run);
  return run;
}

/**
 * Per-model merge outcome, for the in-page measurement and the node check.
 * A model that could not be welded keeps every mesh it shipped with.
 */
export const mergeStats: Partial<Record<CharacterModelId, MergeReport>> = {};

function prepareScene(scene: THREE.Group, id: CharacterModelId): void {
  if (perfOn) perfBegin(`prepare:${id}`);
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat) {
        mat.roughness = Math.min(1, (mat.roughness ?? 0.8) * 1.05);
        mat.metalness = Math.max(0, Math.min(0.15, mat.metalness ?? 0));
      }
    }
  });
  mergeStats[id] = mergeSkinnedBody(scene);
  if (perfOn) perfEnd(`prepare:${id}`);
}

function parseBuffer(buffer: ArrayBuffer, id: CharacterModelId): Promise<LoadedModel> {
  return new Promise<LoadedModel>((resolve, reject) => {
    // This is main-thread work: the GLB's JSON, its buffers, its skin and its
    // embedded texture are all decoded here, in one blocking call. If the game
    // hitches when a body first appears, this is the thing to blame, and the
    // bucket is named per model so the report says which body cost what.
    if (perfOn) perfBegin(`parse:${id}`);
    loader.parse(
      buffer,
      '',
      (gltf) => {
        if (perfOn) perfEnd(`parse:${id}`);
        const scene = gltf.scene as THREE.Group;
        prepareScene(scene, id);
        resolve({ scene, clips: gltf.animations ?? [], height: measureHeight(scene) });
      },
      (err) => {
        if (perfOn) perfEnd(`parse:${id}`);
        reject(err);
      },
    );
  });
}

export function loadCharacterModel(id: CharacterModelId): Promise<LoadedModel> {
  const hit = cache.get(id);
  if (hit) return hit;
  const promise = queueCharacterLoad(async () => {
    // Already in memory from the boot prefetch: parse it, no round trip.
    const ready = prefetched.get(id);
    if (ready) {
      try {
        return await parseBuffer(await ready, id);
      } catch {
        prefetched.delete(id);
      }
    }
    if (perfOn) perfBegin(`fetch:${id}`);
    const gltf = await loader.loadAsync(MODEL_URLS[id]);
    if (perfOn) perfEnd(`fetch:${id}`);
    const scene = gltf.scene as THREE.Group;
    prepareScene(scene, id);
    return { scene, clips: gltf.animations ?? [], height: measureHeight(scene) };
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
  /** Clear a held pose; with no argument, clear whichever one is held. */
  clearPose: (pose?: CharacterPose) => void;
  /**
   * Hold the model in its own seated driving pose while it is mounted in a
   * vehicle. The mixer keeps running so the pose breathes, but movement speed
   * no longer drives it.
   */
  setSeated: (seated: boolean) => boolean;
  /** Show or hide the primitive body this model replaced (far LOD / fallback). */
  setPrimitiveVisible: (visible: boolean) => void;
  /** The pose the model is playing right now, for state checks and debug. */
  getPose: () => CharacterPose;
  /** Roll the body into a turn; radians, positive rolls to his left. */
  setLean: (radians: number) => void;
  /** Ground speed each locomotion clip was measured at, in metres per second. */
  getStrideSpeeds: () => Partial<Record<CharacterPose, number>>;
  dispose: () => void;
}

/**
 * How fast a locomotion clip actually covers ground, measured off the rig rather
 * than assumed: the clip plays in place, so the planted foot slides backwards
 * through the cycle and that slide is the distance the body would have travelled.
 *
 * The two rig families disagree wildly here — the cast rigs walk and run at about
 * the same 1.1 m/s while the pedestrian rigs run at 2.4 — so one constant cannot
 * serve both. Measured on the scaled body, so the answer is in metres per second
 * whatever height the model was authored at.
 */
function measureClipSpeed(root: THREE.Object3D, clip: THREE.AnimationClip): number {
  const footL = boneNamed(root, 'foot_l', 'Foot.L', 'FootL', 'foot.L');
  const footR = boneNamed(root, 'foot_r', 'Foot.R', 'FootR', 'foot.R');
  if (!footL || !footR || clip.duration <= 0) return 0;
  const probe = new THREE.AnimationMixer(root);
  probe.clipAction(clip).play();
  const samples = 48;
  const stepT = clip.duration / samples;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  let travel = 0;
  let prevZ = 0;
  let prevSide = 0;
  for (let i = 0; i <= samples; i++) {
    probe.setTime(i * stepT);
    root.updateMatrixWorld(true);
    footL.getWorldPosition(a);
    footR.getWorldPosition(b);
    // The lower foot is the planted one; only its backward travel counts, or the
    // swing foot's forward arc would cancel it out.
    const side = a.y <= b.y ? -1 : 1;
    const z = side === -1 ? a.z : b.z;
    if (i > 0 && side === prevSide) travel += Math.abs(z - prevZ);
    prevSide = side;
    prevZ = z;
  }
  probe.stopAllAction();
  probe.uncacheRoot(root);
  return travel / clip.duration;
}

/**
 * Build one animated instance. `targetHeight` scales the model so it matches the
 * game's proportions (the player reference is 1.8 m).
 */
export function createCharacterInstance(
  model: LoadedModel,
  targetHeight = 1.8,
  /**
   * Whether this character may ever play its Run clip.
   *
   * Default true. Set it false for a character whose run clip is unusable on
   * the street - the old man with the cane is the case that made this exist,
   * because his run dips 7.5 cm below the ground and a cane through the
   * pavement is a bug nobody would trace back to a speed threshold. A flag on
   * the character is a guarantee; relying on the street's top speed staying
   * under 6.5 is a coincidence that holds only until someone raises a flee
   * multiplier in another file.
   */
  options: { canRun?: boolean } = {},
): CharacterInstance {
  const canRun = options.canRun !== false;
  const root = new THREE.Group();
  const body = cloneSkinned(model.scene) as THREE.Group;
  const scale = targetHeight / model.height;
  body.scale.setScalar(scale);
  root.add(body);

  // Size the body by what it draws, not by what its box says. The cast rigs
  // (Kimo, Asila, Mostashar) already draw within a couple of percent of the
  // height they are asked for, so the tolerance leaves them untouched; the
  // pedestrian rigs are out by a factor of tens and are corrected here.
  let drawn = rigHeights.get(model);
  if (drawn === undefined) {
    drawn = measureSkinnedHeight(root);
    rigHeights.set(model, drawn);
  }
  if (drawn > 1e-3) {
    const correction = targetHeight / drawn;
    if (Math.abs(correction - 1) > 0.2) {
      scaleRigToHeight(root, correction);
      root.updateMatrixWorld(true);
    }
  }

  const mixer = new THREE.AnimationMixer(body);
  const idleClip = clipFor(model.clips, 'Idle') ?? clipFor(model.clips, 'Idle_Neutral');
  const walkClip = clipFor(model.clips, 'Walk');
  const runClip = clipFor(model.clips, 'Run');
  // A rig that ships its own driving pose gets used as-is: folding the standing
  // body with joint rotations cannot reach a wheel that the clip already reaches.
  const seatedClip = clipFor(model.clips, 'drive_seated');
  // Poses the rigs ship but the engine never bound. A model without one simply has
  // no action for that state and keeps whatever pose it already had.
  // The cast rigs ship a clip called aim; the pedestrian rigs have no such clip
  // but do ship a gun-holding idle, which is what an armed ped should stand in.
  const aimClip =
    clipFor(model.clips, 'aim') ??
    clipFor(model.clips, 'Idle_Gun_Pointing') ??
    clipFor(model.clips, 'Idle_Gun');
  const fallClip = clipFor(model.clips, 'fall');
  const deathClip = clipFor(model.clips, 'death');
  const hitClip = clipFor(model.clips, 'hit');
  const interactionClip = clipFor(model.clips, 'interaction');
  const punchClip = clipFor(model.clips, 'punch');
  const shootClip = clipFor(model.clips, 'shoot');

  const actions: Partial<Record<CharacterPose, THREE.AnimationAction>> = {};
  if (idleClip) actions.idle = mixer.clipAction(idleClip);
  if (walkClip) actions.walk = mixer.clipAction(walkClip);
  if (runClip) actions.run = mixer.clipAction(runClip);
  if (seatedClip) actions.seated = mixer.clipAction(seatedClip);
  if (aimClip) actions.aim = mixer.clipAction(aimClip);
  if (fallClip) actions.fall = mixer.clipAction(fallClip);
  if (deathClip) actions.death = mixer.clipAction(deathClip);
  if (hitClip) actions.hit = mixer.clipAction(hitClip);
  if (interactionClip) actions.interaction = mixer.clipAction(interactionClip);
  if (punchClip) actions.punch = mixer.clipAction(punchClip);
  if (shootClip) actions.shoot = mixer.clipAction(shootClip);

  // Measured once per loaded model, then used as the denominator for timeScale.
  const strideSpeeds: Partial<Record<CharacterPose, number>> = {};
  if (walkClip) strideSpeeds.walk = measureClipSpeed(body, walkClip);
  if (runClip) strideSpeeds.run = measureClipSpeed(body, runClip);

  // ---- Procedural poses: the jump and the melee swing
  //
  // Neither ships a clip. `fall` is a body going down backwards, which is why a
  // jump read as landing on his back, and `punch` is a straight jab that leaves
  // a bat at the hip. Both are posed here on top of whatever clip is running:
  // the mixer writes the clip pose, then these offsets are added to it, so a
  // walk, a run or an idle keeps breathing underneath.
  const jumpBones = {
    thighL: boneNamed(root, 'thigh_l', 'Thigh.L', 'ThighL', 'UpperLeg.L'),
    thighR: boneNamed(root, 'thigh_r', 'Thigh.R', 'ThighR', 'UpperLeg.R'),
    calfL: boneNamed(root, 'calf_l', 'Calf.L', 'CalfL', 'LowerLeg.L'),
    calfR: boneNamed(root, 'calf_r', 'Calf.R', 'CalfR', 'LowerLeg.R'),
    upperArmL: boneNamed(root, 'upperarm_l', 'UpperArm.L', 'Arm.L', 'LeftArm'),
    upperArmR: boneNamed(root, 'upperarm_r', 'UpperArm.R', 'Arm.R', 'RightArm'),
    lowerArmR: boneNamed(root, 'lowerarm_r', 'LowerArm.R', 'Forearm.R', 'RightForearm'),
    spine: boneNamed(root, 'spine_02', 'Spine2', 'Spine_02', 'Spine'),
  };

  /** How long the swing takes, and how far into it the arm is fully across. */
  const SWING_SECONDS = 0.34;
  let jumping = false;
  let jumpBlend = 0;
  /** Seconds into a swing, or -1 when no swing is playing. */
  let swingTime = -1;
  /** A slow clock for the standing pose, so he is not a statue. */
  let idleClock = Math.random() * 10;
  /** Body roll into a turn, in radians; damped toward the engine's request. */
  let leanTarget = 0;
  let leanNow = 0;

  const addRotation = (bone: THREE.Object3D | null, x: number, y: number, z: number) => {
    if (!bone) return;
    bone.rotation.x += x;
    bone.rotation.y += y;
    bone.rotation.z += z;
  };

  /**
   * The jump's shape: knees drawn up and out, arms carried slightly back, a
   * small forward lean. Applied as an offset, so it rides over the walk cycle
   * and the body still moves while it is in the air.
   */
  const poseJump = (blend: number) => {
    addRotation(jumpBones.thighL, -0.95 * blend, 0, 0.1 * blend);
    addRotation(jumpBones.thighR, -0.62 * blend, 0, -0.08 * blend);
    addRotation(jumpBones.calfL, 1.35 * blend, 0, 0);
    addRotation(jumpBones.calfR, 0.95 * blend, 0, 0);
    addRotation(jumpBones.upperArmL, -0.55 * blend, 0, -0.22 * blend);
    addRotation(jumpBones.upperArmR, -0.4 * blend, 0, 0.22 * blend);
    addRotation(jumpBones.spine, 0.14 * blend, 0, 0);
  };

  /**
   * The swing's shape over its third of a second: the right arm lifts behind
   * the shoulder and then sweeps down and across the body, which is what a bat
   * or a stick does when it hits something.
   */
  const poseSwing = (t: number) => {
    const phase = THREE.MathUtils.clamp(t / SWING_SECONDS, 0, 1);
    // Wind up quickly, swing through, then settle: sin(pi * phase) peaks at the
    // middle, so the arm is fully across exactly when the hit lands.
    const arc = Math.sin(Math.PI * Math.min(1, phase * 1.15));
    const windUp = Math.max(0, 1 - phase * 3.2);
    addRotation(jumpBones.upperArmR, -2.35 * arc + 0.55 * windUp, 0, -0.35 * arc);
    addRotation(jumpBones.lowerArmR, -0.5 * arc, 0, 0);
    addRotation(jumpBones.upperArmL, -0.25 * arc, 0, 0.1 * arc);
    addRotation(jumpBones.spine, 0.06 * arc, -0.42 * arc, 0);
  };

  const applyProcedural = (dt: number) => {
    jumpBlend = THREE.MathUtils.damp(jumpBlend, jumping ? 1 : 0, 16, dt);
    if (jumpBlend > 0.002) poseJump(jumpBlend);
    else jumpBlend = 0;
    if (swingTime >= 0) {
      swingTime += dt;
      if (swingTime > SWING_SECONDS) swingTime = -1;
      else poseSwing(swingTime);
    }

    // Lean into a turn: the whole body rolls a few degrees the way he is
    // turning, which is what stops a change of direction reading as a swivel on
    // the spot.
    leanNow = THREE.MathUtils.damp(leanNow, leanTarget, 9, dt);
    body.rotation.z = -leanNow;

    // A standing body is never still. The idle clip is a single cycle and it
    // measured as almost frozen - the hand moved a centimetre a second - so the
    // weight shift and the occasional look around are posed here, on top of it.
    if (current === 'idle' && !hold && !oneShot && jumpBlend < 0.01) {
      idleClock += dt;
      const shift = Math.sin(idleClock * 0.62);
      const breathe = Math.sin(idleClock * 1.9);
      addRotation(jumpBones.spine, 0.012 * breathe, 0.035 * shift, 0.02 * shift);
      addRotation(jumpBones.thighL, 0, 0, 0.02 * shift);
      addRotation(jumpBones.thighR, 0, 0, 0.02 * shift);
      const look = Math.sin(idleClock * 0.27) * Math.sin(idleClock * 0.11);
      addRotation(boneNamed(root, 'head', 'Head'), 0.02 * breathe, 0.16 * look, 0);
    }
  };

  /** Every animation step goes through here, so the procedural layer always runs. */
  const advance = (dt: number) => {
    mixer.update(dt);
    applyProcedural(dt);
  };

  let current: CharacterPose = 'idle';
  // punch, shoot, hit and interaction play once and hand control back. death plays
  // once and clamps on its settled frame, because looping it reads as dying over and
  // over. fall is NOT clamped: its last frame is the body flat on its back, and a
  // clamped hold parks a landing there - the character lands a jump supine. The fall
  // pose is frozen before that settle instead (see FALL_HOLD_FRACTION below), which
  // keeps the fall reading as a fall and never shows the supine frame. aim holds
  // until the caller clears it. None of these may be picked by speed, so they sit
  // above the walk/run/idle choice.
  const ONE_SHOT: readonly CharacterPose[] = ['punch', 'shoot', 'hit', 'interaction'];
  const CLAMPED_HOLD: readonly CharacterPose[] = ['death'];
  let oneShot: CharacterPose | null = null;
  let hold: CharacterPose | null = null;
  const play = (pose: CharacterPose) => {
    if (pose === current) return;
    const next = actions[pose];
    if (!next) return;
    const prev = actions[current];
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();
    // Coming out of the fall pose is the one transition the player sees at the exact
    // moment his feet hit the ground, so it is quick: the fall clip's settled frame
    // is supine, and a slow fade from it reads as landing on his back.
    if (prev) prev.crossFadeTo(next, current === 'fall' ? 0.06 : 0.18, false);
    current = pose;
  };

  actions.idle?.play();

  const setPose = (pose: CharacterPose) => {
    // The two procedural poses have no clip to look up.
    if (pose === 'jump') {
      jumping = true;
      return;
    }
    if (pose === 'swing') {
      swingTime = 0;
      return;
    }
    const action = actions[pose];
    if (!action) return;
    if (ONE_SHOT.includes(pose) || CLAMPED_HOLD.includes(pose)) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    if (ONE_SHOT.includes(pose)) {
      oneShot = pose;
      if (pose === current) {
        // The same action twice in a row: restart it rather than letting play()'s
        // early return swallow the second swing.
        action.reset();
        action.enabled = true;
        action.setEffectiveWeight(1);
        action.play();
      } else {
        play(pose);
      }
      return;
    }
    if (oneShot) {
      // A swing in progress finishes first; remember what to return to.
      hold = pose;
      return;
    }
    if (pose === current) return;
    hold = pose;
    play(pose);
  };

  const clearPose = (pose?: CharacterPose) => {
    if (pose === 'jump') {
      jumping = false;
      return;
    }
    if (pose === 'swing') {
      swingTime = -1;
      return;
    }
    if (pose && hold !== pose) return;
    hold = null;
    // Only a blanket clear cancels a swing that is still playing.
    if (!pose) oneShot = null;
  };

  let seated = false;
  const update = (dt: number, speed: number) => {
    if (oneShot) {
      const action = actions[oneShot];
      play(oneShot);
      advance(dt);
      // LoopOnce + clampWhenFinished parks the action on its last frame, so the
      // finished pose shows for exactly one update and is then handed back.
      if (action && action.time >= action.getClip().duration - 0.001) oneShot = null;
      return;
    }
    if (hold) {
      play(hold);
      advance(dt);
      const held = actions[hold];
      if (hold === 'aim' && held) {
        const freezeAt = held.getClip().duration * AIM_HOLD_FRACTION;
        if (held.time > freezeAt) {
          held.time = freezeAt;
          mixer.update(0);
        }
      }
      // The fall clip ends with the body flat on its back. Hold the airborne part of
      // it and never reach the settle, so a landing - which clears this pose on the
      // first grounded frame - can only ever fade out of a falling body.
      if (hold === 'fall' && held) {
        const freezeAt = held.getClip().duration * FALL_HOLD_FRACTION;
        if (held.time > freezeAt) {
          held.time = freezeAt;
          mixer.update(0);
        }
      }
      return;
    }
    if (seated) {
      play('seated');
      advance(dt);
      return;
    }
    const pose: CharacterPose = canRun && speed > RUN_ABOVE ? 'run' : speed > 0.35 ? 'walk' : 'idle';
    play(pose);
    // Match stride to movement so the feet do not skate.
    const action = actions[pose];
    if (action && pose !== 'idle') {
      // Time the cycle by what it actually covers: each model's walk and run were
      // measured when it loaded (measureClipSpeed), so the same line is right for
      // the cast rigs at about 1.1 m/s and the pedestrian rigs at 2.2. The authored
      // constants are the fallback for a rig whose feet could not be found.
      const measured = strideSpeeds[pose] ?? (pose === 'run' ? RUN_CLIP_SPEED : WALK_CLIP_SPEED);
      action.timeScale = THREE.MathUtils.clamp(speed / Math.max(0.05, measured), 0.65, STRIDE_TIME_SCALE_MAX);
    }
    advance(dt);
  };

  const primitiveMeshes: THREE.Mesh[] = [];
  const setPrimitiveVisible = (visible: boolean) => {
    primitiveMeshes.forEach((mesh) => (mesh.visible = visible));
  };

  const dispose = () => {
    mixer.stopAllAction();
    root.remove(body);
  };

  /** Returns true when the rig really is holding its own driving pose. */
  const setSeated = (next: boolean): boolean => {
    // A rig without a driving clip keeps its old behaviour and reports false, so
    // the caller still knows it is looking at a standing body in a seat.
    if (next && !actions.seated) return false;
    if (next === seated) return Boolean(actions.seated);
    seated = next;
    play(next ? 'seated' : 'idle');
    mixer.update(0);
    return Boolean(actions.seated);
  };

  return {
    root,
    update,
    setPose,
    clearPose,
    setLean: (radians: number) => {
      leanTarget = THREE.MathUtils.clamp(radians, -0.14, 0.14);
    },
    setSeated,
    setPrimitiveVisible,
    getPose: () => current,
    getStrideSpeeds: () => strideSpeeds,
    dispose,
  };
}

/**
 * Hide the primitive body of an existing rig while keeping its contact shadow and
 * any transparent helper meshes visible, then parent the real model to the rig so
 * all the existing movement code keeps driving it.
 *
 * `weaponMount` is skipped: the weapons hang off that group, so hiding it would
 * hide the weapon the character is carrying (and the muzzle flash with it).
 */
export function attachInstanceToRig(
  rigGroup: THREE.Group,
  instance: CharacterInstance,
  weaponMount?: THREE.Object3D,
) {
  const inWeaponMount = (node: THREE.Object3D): boolean => {
    if (!weaponMount) return false;
    let p: THREE.Object3D | null = node;
    while (p) {
      if (p === weaponMount) return true;
      p = p.parent;
    }
    return false;
  };
  // The primitive body is nested inside limb pivot groups, so hide recursively.
  const hidden: THREE.Mesh[] = [];
  rigGroup.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (inWeaponMount(mesh)) return;
    const mat = mesh.material as THREE.Material | THREE.Material[];
    const transparent = Array.isArray(mat) ? mat.some((m) => m.transparent) : Boolean(mat && mat.transparent);
    if (!transparent) {
      mesh.visible = false;
      hidden.push(mesh);
    }
  });
  const armParent = weaponMount?.parent ?? null;
  const armTransform = weaponMount
    ? {
        position: weaponMount.position.clone(),
        rotation: weaponMount.rotation.clone(),
        scale: weaponMount.scale.clone(),
      }
    : null;
  instance.setPrimitiveVisible = (visible: boolean) => {
    hidden.forEach((m) => (m.visible = visible));
    // The weapon rides the visible hand, so at far LOD, where the primitive body
    // is the thing on screen, it has to go back to the primitive arm or the ped
    // walks around apparently unarmed.
    if (!weaponMount || !armParent || !armTransform) return;
    if (visible) {
      armParent.add(weaponMount);
      weaponMount.position.copy(armTransform.position);
      weaponMount.rotation.copy(armTransform.rotation);
      weaponMount.scale.copy(armTransform.scale);
    } else {
      attachWeaponMountToHand(weaponMount, instance.root);
    }
  };
  rigGroup.add(instance.root);
  if (weaponMount) attachWeaponMountToHand(weaponMount, instance.root);
}

/**
 * Bones that hold a weapon, by rig family: our cast rigs name it hand_r, the
 * Quaternius pedestrian rigs Wrist.R. A rig with none of these keeps its weapon
 * on the primitive arm, which is where it used to live for every rig.
 */
const WEAPON_HAND_BONES = ['hand_r', 'Wrist.R', 'WristR', 'RightHand', 'wrist_r', 'hand.R'] as const;

/**
 * Where the weapon sits in the palm, in metres relative to the hand bone, and how
 * it turns to point along the hand. Authored for a rig whose hand bone points
 * down the forearm with +Z; every model we ship shares that convention.
 */
export const WEAPON_HAND_OFFSET = {
  position: [0, 0.02, 0.03] as [number, number, number],
  rotation: [-Math.PI / 2, 0, 0] as [number, number, number],
};

/**
 * Re-parent a rig's weapon mount from the hidden primitive arm onto the visible
 * model's right hand, so the weapon follows the animated hand instead of the
 * code-driven placeholder limb.
 *
 * The mount's scale is compensated for the bone's world scale: the pedestrian
 * rigs carry a 100x bone scale, so anything parented to them without this comes
 * out a hundred times too big. Offsets are given in metres and divided by the
 * same factor, so a rig's internal units never leak into the numbers.
 */
export function attachWeaponMountToHand(
  weaponMount: THREE.Object3D,
  modelRoot: THREE.Object3D,
  offset: { position: [number, number, number]; rotation: [number, number, number] } = WEAPON_HAND_OFFSET,
): boolean {
  const hand = boneNamed(modelRoot, ...WEAPON_HAND_BONES);
  if (!hand) return false;
  modelRoot.updateWorldMatrix(true, true);
  const worldScale = new THREE.Vector3();
  hand.getWorldScale(worldScale);
  const unit = Math.max(1e-6, Math.abs(worldScale.x));
  hand.add(weaponMount);
  weaponMount.position.set(offset.position[0] / unit, offset.position[1] / unit, offset.position[2] / unit);
  weaponMount.rotation.set(offset.rotation[0], offset.rotation[1], offset.rotation[2]);
  weaponMount.scale.setScalar(1 / unit);
  return true;
}

/**
 * How each playable character is built from the models we own.
 *
 * The design sheet fixes the silhouette, not the face: Kimo is the shorter,
 * wider one and Abqarino the taller, narrower one, and Kimo wears the round
 * glasses. We do not have sculpted heads, so the build, the clothes and the
 * glasses carry the likeness and the stock face is left alone.
 */
export interface CharacterLook {
  modelId: CharacterModelId;
  height: number;
  /** GLB material name -> colour from the city palette. */
  tints?: Record<string, number>;
  /** Build scaling on the whole body, [x, y, z]. */
  build?: [number, number, number];
  /**
   * Yaw a model needs so its own forward matches the engine's (+Z at yaw 0).
   * Only for an asset exported facing the other way. Verify it from a frame of
   * the character walking away from the camera, never from bone maths: a nose
   * offset from the head bone reads the same as the back of the skull.
   */
  facingYaw?: number;
  glasses?: boolean;
  /** Hide the model's hair meshes (Tamer is bald on the sheet). */
  bald?: boolean;
  /** Extra pieces parented to bones, so they move with the body. */
  props?: CharacterProps;
  /**
   * Which way the face points in bone space: +1 for the stock rigs and for
   * kimo.glb, -1 only for a model whose mesh is mirrored. Props are placed
   * along this axis.
   */
  propFacing?: 1 | -1;
}

/**
 * Faces are stock. The likeness of these men is carried by the build, the
 * clothes and the few pieces they are known by: a moustache, a beard, a watch,
 * a shmagh over one shoulder, dark glasses.
 */
export interface CharacterProps {
  /** Metres to lift every face piece: some rigs put the head bone at the jaw. */
  faceLift?: number;
  moustache?: number;
  beard?: number;
  watch?: number;
  shmagh?: number;
  sunglasses?: number;
  /** Clear spectacles: same frame as the sunglasses, thinner and lighter. */
  glasses?: number;
  /** Brow colour: some ped heads ship with a blank face and need eyes drawn on. */
  eyes?: number;
}

export const CHARACTER_LOOKS: Record<string, CharacterLook> = {
  // Kimo now has his own sculpt (public/models/kimo.glb): the build scaling and
  // the prop glasses existed to fake the design sheet out of a stock ped and
  // would distort a model that was made to be him.
  kimo: {
    modelId: 'kimo',
    height: 1.78,
    // kimo.glb faces +Z in its own space, the same way this engine's characters
    // face, so it needs no yaw correction. Do not add one: an earlier attempt
    // assumed the model faced -Z and turned it half round, which made Kimo walk
    // and drive backwards. Judge facing from a frame of him walking away from the
    // camera, not from a bone offset - a nose offset reads the same as a skull.
    // Prop glasses stay off: on this rig the frames land at the temples rather
    // than over the eyes. The bone matcher below is fixed, so a future prop only
    // needs its offsets tuned for this skull.
  },
  abqarino: { modelId: 'abqarino', height: 1.802 },
  aseela: { modelId: 'asila', height: 1.657 },
  tarek: { modelId: 'char_bouncer', height: 1.82 },
  // Tamer El-Gayyar: heavy, wide, bald, navy sweater, white shmagh on one
  // shoulder, dark jeans, silver watch.
  tamer: { modelId: 'tamer', height: 1.737 },
  // Master Refa'i El-Desouki: older, heavy, suit and tie, big moustache.
  refai: { modelId: 'rafai', height: 1.756 },
  // His Excellency the Counsellor: older, white hair, suit and glasses.
  mostashar: { modelId: 'mostashar', height: 1.816 },
  // Bilal: he speaks in mission 9 and leads the gang in mission 7. His face was
  // cancelled, so this is a temporary stand-in body - an ordinary man - until
  // Kimo decides what he looks like. Nothing here is his final design.
  // The neighbourhood grocer, mission 5: sixty, sits behind his counter. His
  // own model was delivered for the part (public/models/baqal.glb).
  grocer: { modelId: 'baqal', height: 1.68 },
  bilal: {
    modelId: 'ped_casual',
    height: 1.74,
    tints: {
      Red_Dark: 0x4a4640,
      LightBlue: 0x2f3236,
      White: 0x9c978a,
      LightBrown: 0x6b6459,
      Hair: 0x8d8a84,
      Skin: 0xb98255,
      Skin_Darker: 0xae7a4f,
      Eyebrows: 0x8d8a84,
    },
    props: { moustache: 0x8d8a84, eyes: 0x6f6a62, glasses: 0x2b3038 },
  },
  // Abdel Ghaffar El-Barai (Haj Abdel Ghaffar El-Barai): forties, sharp, black suit and dark glasses.
  selim: {
    modelId: 'char_bouncer',
    height: 1.82,
    build: [1.08, 1.02, 1.06],
    tints: {
      Suit: 0x1d2026,
      White: 0x202329,
      Tie: 0x14161a,
      Black: 0x101216,
      Hair: 0x2b2724,
      Skin: 0xbe8757,
      Eyebrows: 0x241f1c,
    },
    props: { moustache: 0x241f1c, sunglasses: 0x0e1013 },
  },
};

/**
 * Find a bone by any of several names.
 *
 * Two rigs are in play: ours (Quaternius, "Head", "WristR", "Chest") and the
 * character rigs arriving from the other side ("head", "hand_r", "spine_03").
 * getObjectByName is case sensitive and there is no shared naming convention,
 * so every lookup tries a list. Nothing about a rig's bone count is enforced
 * anywhere - only these names matter, and a missing one is skipped, not fatal.
 */
function findBone(root: THREE.Object3D, ...names: string[]): THREE.Object3D | null {
  for (const n of names) {
    const hit = root.getObjectByName(n);
    if (hit) return hit;
  }
  return null;
}

const HEAD_BONES = ['Head', 'head', 'Head_end', 'head_end'] as const;
const HEAD_END_BONES = ['Head_end', 'head_end', 'head'] as const;
const WRIST_R_BONES = ['WristR', 'RightHand', 'RightHand_End', 'hand_r', 'wrist_r'] as const;
const CHEST_BONES = ['Chest', 'Spine', 'spine_03', 'spine_02', 'chest'] as const;

const GLASSES_RIM = 0x4a4e57;

/**
 * Bones are not named consistently across the rigs we load: the Quaternius peds
 * use Head / Head_end / WristR, kimo.glb uses head / hand_r. A missing bone
 * silently drops a prop (glasses, a watch) and nothing looks broken, so try
 * every name we know, then the same names case-insensitively.
 */
function boneNamed(root: THREE.Object3D, ...names: string[]): THREE.Object3D | null {
  for (const name of names) {
    const hit = root.getObjectByName(name);
    if (hit) return hit;
  }
  for (const name of names) {
    const lower = name.toLowerCase();
    let hit: THREE.Object3D | null = null;
    root.traverse((child) => {
      if (!hit && child.name.toLowerCase() === lower) hit = child;
    });
    if (hit) return hit;
  }
  return null;
}

/** Round metal glasses, parented to the head bone so they survive a head turn. */
function addGlasses(root: THREE.Object3D, radiusMetres: number, faceForward = 1) {
  const head = boneNamed(root, 'Head', 'head');
  if (!head) return false;
  root.updateMatrixWorld(true);
  const boneScale = head.getWorldScale(new THREE.Vector3()).x || 1;
  // The head bone on these rigs sits at the base of the skull, so a fixed metre
  // offset puts the glasses on the jaw. Measure the skull from Head -> Head_end
  // and hang them off that instead.
  let r = radiusMetres / boneScale;
  // Fallback for a rig with no Head_end: the head bone sits at the neck, so the
  // eyes are about 0.10 m above it and the face about 0.12 m in front.
  let upMetres = 0.1;
  let forwardMetres = 0.12;
  const headEnd = boneNamed(root, 'Head_end', 'head_end');
  if (headEnd) {
    const base = head.getWorldPosition(new THREE.Vector3());
    const top = headEnd.getWorldPosition(new THREE.Vector3());
    const skull = base.distanceTo(top);
    if (skull > 0.05) {
      r = (skull * 0.17) / boneScale;
      upMetres = skull * 0.5;
      forwardMetres = skull * 0.24;
    }
  }
  const group = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x14171c, metalness: 0.25, roughness: 0.5 });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0xc9dbe6,
    transparent: true,
    opacity: 0.3,
    roughness: 0.08,
    metalness: 0,
    depthWrite: false,
  });
  [-1, 1].forEach((side) => {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.2, 8, 18), rimMat);
    rim.position.x = side * r * 1.08;
    const lens = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 18), lensMat);
    lens.position.set(side * r * 1.08, 0, -r * 0.02);
    group.add(rim, lens);
  });
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(r * 0.3, r * 0.1, r * 0.1), rimMat);
  group.add(bridge);
  // Temple arms so they read as glasses from the side too.
  [-1, 1].forEach((side) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(r * 0.08, r * 0.08, r * 0.7), rimMat);
    arm.position.set(side * r * 1.05, r * 0.02, -r * 0.4);
    group.add(arm);
  });
  group.position.set(0, upMetres / boneScale, (forwardMetres * faceForward) / boneScale);
  group.rotation.x = -0.06;
  head.add(group);
  return true;
}

/** Apply a character look to a freshly built instance. */
export function applyLook(instance: CharacterInstance, look: CharacterLook) {
  if (look.facingYaw) instance.root.rotation.y = look.facingYaw;
  if (look.build) {
    const [bx, by, bz] = look.build;
    instance.root.scale.set(bx, by, bz);
  }
  if (look.tints) {
    instance.root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (!material) return;
      const list = Array.isArray(material) ? material : [material];
      list.forEach((mat, index) => {
        const target = (look.tints as Record<string, number>)[mat.name];
        if (target === undefined) return;
        const clone = mat.clone() as THREE.MeshStandardMaterial;
        clone.color = new THREE.Color(target);
        if (Array.isArray(mesh.material)) mesh.material[index] = clone;
        else mesh.material = clone;
      });
    });
  }
  if (look.bald) {
    instance.root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (!material) return;
      const names = (Array.isArray(material) ? material : [material]).map((m) => m.name || '');
      if (names.some((n) => /hair/i.test(n)) || /hair/i.test(mesh.name || '')) mesh.visible = false;
    });
  }
  const faceForward = look.propFacing ?? 1;
  if (look.glasses) addGlasses(instance.root, 0.036, faceForward);
  if (look.props) addProps(instance.root, look.props, faceForward);
}

const HEAD_RADIUS = 0.105;

/**
 * A shmagh is not a white sheet: it is woven cloth with a red check running
 * through it. A small repeating canvas keeps the folds readable at a distance
 * instead of a flat white plank across the chest.
 */
function makeShmaghCloth(base: number): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cloth = `#${base.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = cloth;
  ctx.fillRect(0, 0, size, size);
  // Woven threads: fine warm lines so the cloth is not one flat colour.
  ctx.strokeStyle = 'rgba(120,100,80,0.18)';
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  // A plain white keffiyeh: no coloured check, just the weave.
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function boneScaleOf(bone: THREE.Object3D): number {
  return bone.getWorldScale(new THREE.Vector3()).x || 1;
}

/** Facial hair and worn pieces, sized in metres and divided by the bone scale. */
function addProps(root: THREE.Object3D, props: CharacterProps, faceForward = 1) {
  const head = boneNamed(root, 'Head', 'head');
  if (!head) return;
  root.updateMatrixWorld(true);
  const hs = boneScaleOf(head);
  // Size the props off the skull this rig actually has, so a moustache reads the
  // same on a stock ped as on the bouncer body instead of shrinking with the
  // bone scale.
  let r = HEAD_RADIUS / hs;
  const headEnd = boneNamed(root, 'Head_end', 'head_end');
  let skullMetres = 0.24;
  if (headEnd) {
    const measured = head
      .getWorldPosition(new THREE.Vector3())
      .distanceTo(headEnd.getWorldPosition(new THREE.Vector3()));
    if (measured > 0.05) skullMetres = measured;
  }
  r = (skullMetres * 0.45) / hs;
  // Some rigs put the head bone at the jaw instead of the eyes, so a look can
  // lift its face pieces by a measured number of metres.
  const lift = (props.faceLift ?? 0) / hs;
  const up = (f: number) => lift + f * r;
  const fwd = (f: number) => f * r * faceForward;

  if (props.moustache !== undefined) {
    const mat = new THREE.MeshStandardMaterial({ color: props.moustache, roughness: 0.85 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(r * 0.87, r * 0.26, r * 0.34), mat);
    m.position.set(0, up(-0.15), fwd(1.22));
    m.rotation.x = 0.14;
    head.add(m);
  }
  if (props.eyes !== undefined) {
    // A ped head with no face on it: brows, eyes and pupils, so the character
    // reads as a person at gameplay distance instead of a blank mannequin.
    const browMat = new THREE.MeshStandardMaterial({ color: props.eyes, roughness: 0.92 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xe4ddd0, roughness: 0.5 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x1b1512, roughness: 0.6 });
    [-1, 1].forEach((side) => {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(r * 0.44, r * 0.12, r * 0.18), browMat);
      brow.position.set(side * r * 0.37, up(0.96), fwd(1.16));
      brow.rotation.z = side * -0.07;
      const eye = new THREE.Mesh(new THREE.BoxGeometry(r * 0.34, r * 0.26, r * 0.1), eyeMat);
      eye.position.set(side * r * 0.35, up(0.75), fwd(1.16));
      const pupil = new THREE.Mesh(new THREE.BoxGeometry(r * 0.14, r * 0.17, r * 0.06), pupilMat);
      pupil.position.set(side * r * 0.35, up(0.75), fwd(1.21));
      head.add(brow, eye, pupil);
    });
  }
  if (props.beard !== undefined) {
    const mat = new THREE.MeshStandardMaterial({ color: props.beard, roughness: 0.9 });
    // Jaw line, chin and the two cheek strips: three pieces read as a beard
    // where one box reads as a mask.
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(r * 1.5, r * 0.62, r * 0.62), mat);
    jaw.position.set(0, up(-0.78), fwd(0.62));
    head.add(jaw);
    [-1, 1].forEach((side) => {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(r * 0.22, r * 0.8, r * 0.5), mat);
      cheek.position.set(side * r * 0.66, up(-0.34), fwd(0.62));
      head.add(cheek);
    });
  }
  if (props.sunglasses !== undefined || props.glasses !== undefined) {
    const spec = props.sunglasses !== undefined;
    const mat = new THREE.MeshStandardMaterial({
      color: spec ? props.sunglasses : 0x9fb3c6,
      roughness: spec ? 0.18 : 0.15,
      metalness: spec ? 0.1 : 0.2,
      transparent: !spec,
      opacity: spec ? 1 : 0.35,
    });
    const rimMat = new THREE.MeshStandardMaterial({ color: spec ? props.sunglasses : 0x1a1d22, roughness: 0.45 });
    // A ped head carries more face in front of the head bone than the bouncer
    // rig, so spectacles are pushed out until they clear the cheeks.
    const gz = spec ? 1.0 : 1.24;
    const lw = spec ? 0.8 : 0.58;
    const lh = spec ? 0.4 : 0.3;
    const lx = spec ? 0.44 : 0.38;
    const ly = spec ? 0.75 : 0.8;
    [-1, 1].forEach((side) => {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(r * lw, r * lh, r * 0.08), mat);
      lens.position.set(side * r * lx, up(ly), fwd(gz));
      head.add(lens);
      if (!spec) {
        // A thin light frame vanishes on a pale face, so the spectacles get a
        // dark outline that reads from far off.
        const rim = new THREE.Mesh(new THREE.BoxGeometry(r * (lw + 0.1), r * (lh + 0.1), r * 0.07), rimMat);
        rim.position.set(side * r * lx, up(ly), fwd(gz + 0.03));
        head.add(rim);
      }
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(r * 0.34, r * 0.1, r * 0.08), mat);
    bridge.position.set(0, up(0.81), fwd(gz));
    const browBar = new THREE.Mesh(new THREE.BoxGeometry(r * 1.76, r * 0.09, r * 0.08), rimMat);
    browBar.position.set(0, up(0.94), fwd(gz));
    const armL = new THREE.Mesh(new THREE.BoxGeometry(r * 0.07, r * 0.07, r * 0.55), rimMat);
    armL.position.set(-r * 0.82, up(0.85), fwd(gz * 0.78));
    const armR = armL.clone();
    armR.position.x = r * 0.82;
    head.add(bridge, browBar, armL, armR);
  }

  if (props.watch !== undefined) {
    const wrist = boneNamed(root, 'WristR', 'RightHand', 'RightHand_End', 'hand_r');
    if (wrist) {
      const ws = boneScaleOf(wrist);
      // Low metalness on purpose: this scene has no environment map, so a
      // metallic material renders almost black and the watch disappears.
      const mat = new THREE.MeshStandardMaterial({ color: props.watch, metalness: 0.2, roughness: 0.38 });
      // The watch sits on the outside of the wrist, measured from the body
      // centre outwards. A ring around the bone is swallowed by the arm mesh.
      const wpos = wrist.getWorldPosition(new THREE.Vector3());
      const rpos = root.getWorldPosition(new THREE.Vector3());
      const out = new THREE.Vector3(wpos.x - rpos.x, 0, wpos.z - rpos.z);
      if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
      out.normalize().multiplyScalar(0.055);
      const seat = wpos.clone().add(out).add(new THREE.Vector3(0, 0.012, 0));
      wrist.worldToLocal(seat);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.038 / ws, 0.016 / ws, 0.032 / ws), mat);
      body.position.copy(seat);
      wrist.add(body);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.016 / ws, 0.03 / ws, 0.1 / ws), mat);
      strap.position.copy(seat);
      wrist.add(strap);
    }
  }

  if (props.shmagh !== undefined) {
    const chest = boneNamed(root, 'Chest', 'chest', 'Spine', 'spine_03', 'spine_02');
    if (chest) {
      const cs = boneScaleOf(chest);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: makeShmaghCloth(props.shmagh),
        roughness: 0.96,
        side: THREE.DoubleSide,
      });
      // One cloth: it comes over the shoulder from behind, crosses the top of
      // the shoulder and falls down the chest in a single continuous piece, so
      // it reads as a keffiyeh and not a towel hanging off the side.
      const k = 1 / cs;
      const path = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(-0.1, 0.14, -0.12),
          new THREE.Vector3(-0.13, 0.22, -0.02),
          new THREE.Vector3(-0.14, 0.19, 0.09),
          new THREE.Vector3(-0.14, 0.02, 0.13),
          new THREE.Vector3(-0.15, -0.2, 0.14),
          new THREE.Vector3(-0.16, -0.4, 0.15),
        ].map((v) => v.multiplyScalar(k)),
      );
      const segs = 26;
      const halfW = 0.13 * k;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const p = path.getPoint(t);
        const fold = Math.sin(t * Math.PI * 3) * halfW * 0.22;
        for (let side = 0; side < 2; side++) {
          pos.push(p.x + (side === 0 ? -halfW : halfW), p.y, p.z + fold);
          uv.push(side, t * 4);
        }
      }
      for (let i = 0; i < segs; i++) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      chest.add(new THREE.Mesh(geo, mat));
    }
  }
}
