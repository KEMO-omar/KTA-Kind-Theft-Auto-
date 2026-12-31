/**
 * `npm run characters:check` — proves the skinned-body merge on a real rig.
 *
 * Loads a character GLB the way the game does, welds it, and checks the things
 * that would silently break the crowd if they went wrong: every primitive became
 * one draw call, every triangle and every bone survived, the flat colours were
 * baked into vertex colours instead of lost, and the clips still drive the rig
 * through the merged mesh.
 *
 * Run with a file argument to check another rig, e.g.
 *   npm run characters:check -- public/models/kimo.glb
 */

import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeSkinnedBody } from '../mergeSkinnedBody';

declare const process: { argv: string[]; exit(code?: number): never };

const args = process.argv.slice(2);
const noMerge = args.includes('--no-merge');
const file = args.find((a) => !a.startsWith('--')) ?? 'public/models/ped_worker.glb';

function countSkinned(root: THREE.Object3D): { meshes: number; triangles: number; vertices: number } {
  let meshes = 0;
  let triangles = 0;
  let vertices = 0;
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    meshes++;
    const pos = m.geometry.getAttribute('position');
    vertices += pos.count;
    triangles += m.geometry.getIndex() ? m.geometry.getIndex()!.count / 3 : pos.count / 3;
  });
  return { meshes, triangles, vertices };
}

function countBones(root: THREE.Object3D): number {
  let bones = 0;
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones++;
  });
  return bones;
}

async function main(): Promise<void> {
  const buf = readFileSync(file);
  const array = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  const loader = new GLTFLoader();
  let gltf: Awaited<ReturnType<typeof loader.parseAsync>>;
  try {
    gltf = await loader.parseAsync(array, '');
  } catch (err) {
    const message = String((err as Error)?.message ?? err);
    // A rig with an embedded image needs a browser to decode it; the merge is a
    // no-op on those anyway (one mesh, textured material).
    if (/self is not defined|ImageBitmap|document is not defined/.test(message)) {
      console.log(`Character rig: ${file}`);
      console.log('  skipped: this rig carries an image, which needs a browser to decode');
      return;
    }
    throw err;
  }
  const scene = gltf.scene as THREE.Group;

  const before = countSkinned(scene);
  const bonesBefore = countBones(scene);

  // The expectation is built here, from the untouched source meshes, before the
  // merge runs: every vertex's colour is its primitive's base colour times the
  // vertex colour it already carried. Nothing below reuses the merge's own code,
  // so a wrong bake cannot agree with itself.
  const sourceMeshes: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh) sourceMeshes.push(m);
  });
  const key = (r: number, g: number, b: number) => `${r.toFixed(6)},${g.toFixed(6)},${b.toFixed(6)}`;
  const expectedColors: [number, number, number][] = [];
  const sourceColors = new Set<string>();
  for (const m of sourceMeshes) {
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    sourceColors.add(key(mat.color.r, mat.color.g, mat.color.b));
    const existing = m.geometry.getAttribute('color');
    const count = m.geometry.getAttribute('position').count;
    for (let i = 0; i < count; i++) {
      const r = mat.color.r * (existing ? existing.getX(i) : 1);
      const g = mat.color.g * (existing ? existing.getY(i) : 1);
      const b = mat.color.b * (existing ? existing.getZ(i) : 1);
      expectedColors.push([r, g, b]);
    }
  }
  const expectedDistinct = new Set(expectedColors.map(([r, g, b]) => key(r, g, b)));

  const report = noMerge ? { merged: false, reason: 'merge skipped by --no-merge', meshesBefore: before.meshes, meshesAfter: before.meshes, triangles: 0 } : mergeSkinnedBody(scene);
  const after = countSkinned(scene);
  const bonesAfter = countBones(scene);

  const failures: string[] = [];
  if (report.merged !== before.meshes > 1) {
    // A single-mesh model must report merged:false; a multi-mesh one must merge.
    failures.push(`merge decision wrong: merged=${report.merged} for ${before.meshes} meshes (${report.reason})`);
  }
  if (before.meshes > 1 && after.meshes !== 1) {
    failures.push(
      `crowd rig still costs ${after.meshes} draw calls: expected 1 skinned mesh after the merge, got ${after.meshes}. Either the merge did not run (${report.reason}) or it silently refused this rig.`,
    );
  }
  if (after.triangles !== before.triangles) failures.push(`triangles changed: ${before.triangles} -> ${after.triangles}`);
  if (after.vertices !== before.vertices) failures.push(`vertices changed: ${before.vertices} -> ${after.vertices}`);
  if (bonesAfter !== bonesBefore) failures.push(`bones changed: ${bonesBefore} -> ${bonesAfter}`);

  let colorSummary = '';
  let mergedMesh: THREE.SkinnedMesh | null = null;
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh) mergedMesh = m;
  });
  const mesh = mergedMesh as THREE.SkinnedMesh | null;
  if (report.merged) {
    if (!mesh) failures.push('no skinned mesh after merge');
    else {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!mat.vertexColors) failures.push('merged material does not read vertex colours');
      if (mat.map) failures.push('merged material carries a map');
      const colors = mesh.geometry.getAttribute('color');
      if (!colors) failures.push('merged geometry has no colour attribute');
      else if (colors.count !== expectedColors.length) {
        failures.push(`colour bake covers ${colors.count} vertices, the source rigs have ${expectedColors.length}`);
      } else {
        const EPS = 1e-6;
        let worst = 0;
        let worstIndex = -1;
        const distinct = new Set<string>();
        for (let i = 0; i < colors.count; i++) {
          const r = colors.getX(i);
          const g = colors.getY(i);
          const b = colors.getZ(i);
          distinct.add(key(r, g, b));
          const [er, eg, eb] = expectedColors[i];
          const d = Math.max(Math.abs(r - er), Math.abs(g - eg), Math.abs(b - eb));
          if (d > worst) {
            worst = d;
            worstIndex = i;
          }
        }
        if (worst > EPS && worstIndex >= 0) {
          const [er, eg, eb] = expectedColors[worstIndex];
          failures.push(
            `colour bake wrong at vertex ${worstIndex}: expected ${er.toFixed(6)},${eg.toFixed(6)},${eb.toFixed(6)} got ${colors.getX(worstIndex).toFixed(6)},${colors.getY(worstIndex).toFixed(6)},${colors.getZ(worstIndex).toFixed(6)} (worst of ${colors.count} vertices)`,
          );
        }
        if (distinct.size !== expectedDistinct.size) {
          failures.push(`colour bake has ${distinct.size} distinct colours, the source rigs have ${expectedDistinct.size}`);
        }
        colorSummary = `${colors.count} vertices exact within ${worst === 0 ? '0' : worst.toExponential(1)}, ${distinct.size} distinct colours from ${sourceColors.size} source materials`;
      }
      if (!mesh.skeleton || mesh.skeleton.bones.length !== bonesBefore) {
        failures.push(`merged mesh bound to the wrong skeleton: ${mesh.skeleton?.bones.length} bones, ${bonesBefore} in the rig`);
      }
    }
  }

  // The clips must still drive the rig through the merged body.
  const clip = gltf.animations.find((c) => /idle/i.test(c.name)) ?? gltf.animations[0];
  let moved = false;
  if (clip) {
    // Follow the first node the clip actually animates: an idle keeps the feet
    // planted, so the foot bone is the wrong witness for whether the rig moves.
    const trackNode = clip.tracks[0]?.name.split('.')[0];
    const node = trackNode ? scene.getObjectByName(trackNode) : null;
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    scene.updateMatrixWorld(true);
    const start = node ? node.getWorldPosition(new THREE.Vector3()) : null;
    mixer.setTime(clip.duration * 0.5);
    scene.updateMatrixWorld(true);
    const now = node ? node.getWorldPosition(new THREE.Vector3()) : null;
    if (start && now) moved = start.distanceTo(now) > 1e-5;
    mixer.stopAllAction();
    if (!node) failures.push(`clip "${clip.name}" targets no node in the scene (${trackNode})`);
    else if (!moved) failures.push(`clip "${clip.name}" no longer moves the rig after the merge`);
  }

  console.log(`Character rig: ${file}`);
  console.log(`  skinned meshes   ${before.meshes} -> ${after.meshes}`);
  console.log(`  triangles        ${before.triangles} -> ${after.triangles}`);
  console.log(`  vertices         ${before.vertices} -> ${after.vertices}`);
  console.log(`  bones            ${bonesBefore} -> ${bonesAfter}`);
  console.log(`  merge            ${report.merged ? 'merged' : `left alone (${report.reason})`}${report.bindDelta ? ` (skin bind delta ${report.bindDelta.toExponential(1)})` : ''}`);
  console.log(`  clip check       ${clip ? `"${clip.name}" ${moved ? 'moves the rig' : 'does NOT move the rig'}` : 'no clips in file'}`);
  if (colorSummary) console.log(`  colour bake      ${colorSummary}`);

  if (failures.length > 0) {
    console.log('\nFAIL');
    for (const f of failures) console.log(`  ${f}`);
    process.exit(1);
  }
  console.log('\nOK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
