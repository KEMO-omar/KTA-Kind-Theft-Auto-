/**
 * `npm run characters:check` — proves the skinned-body weld on a real rig.
 *
 * Loads a character GLB the way the game does, welds it, and checks the things
 * that would silently break the crowd if they went wrong: every primitive became
 * fewer draw calls, every triangle and every bone survived, the flat colours were
 * baked into vertex colours instead of lost, every vertex kept the skin indices
 * and weights its source primitive gave it, and the welded body deforms onto the
 * same points in space as the unmerged rig at several poses in a clip.
 *
 * Run with a file argument to check another rig, e.g.
 *   npm run characters:check -- public/models/kimo.glb
 * Add --no-merge to run every assertion against the unmerged rig, which is how
 * the failure messages are demonstrated.
 */

import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeSkinnedBody } from '../mergeSkinnedBody';

declare const process: { argv: string[]; exit(code?: number): never };

const args = process.argv.slice(2);
const noMerge = args.includes('--no-merge');
const file = args.find((a) => !a.startsWith('--')) ?? 'public/models/ped_worker.glb';

function skinnedMeshes(root: THREE.Object3D): THREE.SkinnedMesh[] {
  const out: THREE.SkinnedMesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh) out.push(m);
  });
  return out;
}

function countBones(root: THREE.Object3D): number {
  let bones = 0;
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones++;
  });
  return bones;
}

function triangleCount(meshes: THREE.SkinnedMesh[]): number {
  let triangles = 0;
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    triangles += m.geometry.getIndex() ? m.geometry.getIndex()!.count / 3 : pos.count / 3;
  }
  return triangles;
}

function vertexCount(meshes: THREE.SkinnedMesh[]): number {
  return meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0);
}

/** A colour and a skinning tuple as sortable keys, so order never has to match. */
const colorKey = (r: number, g: number, b: number) => `${r.toFixed(6)}|${g.toFixed(6)}|${b.toFixed(6)}`;
const skinKey = (indices: number[], weights: number[]) =>
  `${indices.join(',')}|${weights.map((w) => w.toFixed(6)).join(',')}`;

function addTo(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function multisetOf(meshes: THREE.SkinnedMesh[], kind: 'color' | 'skin'): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const colors = m.geometry.getAttribute('color');
    const si = m.geometry.getAttribute('skinIndex');
    const sw = m.geometry.getAttribute('skinWeight');
    for (let i = 0; i < pos.count; i++) {
      if (kind === 'color') {
        addTo(out, colorKey(colors.getX(i), colors.getY(i), colors.getZ(i)));
      } else {
        const idx = [si.getComponent(i, 0), si.getComponent(i, 1), si.getComponent(i, 2), si.getComponent(i, 3)];
        const wts = [sw.getComponent(i, 0), sw.getComponent(i, 1), sw.getComponent(i, 2), sw.getComponent(i, 3)];
        addTo(out, skinKey(idx, wts));
      }
    }
  }
  return out;
}

function diffMultisets(expected: Map<string, number>, got: Map<string, number>): string[] {
  const problems: string[] = [];
  let missing = 0;
  let extra = 0;
  let firstMissing = '';
  let firstExtra = '';
  for (const [key, n] of expected) {
    const have = got.get(key) ?? 0;
    if (have < n) {
      missing += n - have;
      if (!firstMissing) firstMissing = key;
    }
  }
  for (const [key, n] of got) {
    const want = expected.get(key) ?? 0;
    if (n > want) {
      extra += n - want;
      if (!firstExtra) firstExtra = key;
    }
  }
  if (missing > 0) problems.push(`${missing} vertices missing (first: ${firstMissing})`);
  if (extra > 0) problems.push(`${extra} vertices that were never in the source (first: ${firstExtra})`);
  return problems;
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
    // A rig with an embedded image needs a browser to decode it; the weld is a
    // no-op on those anyway (one mesh, textured material).
    if (/self is not defined|ImageBitmap|document is not defined/.test(message)) {
      console.log(`Character rig: ${file}`);
      console.log('  skipped: this rig carries an image, which needs a browser to decode');
      return;
    }
    throw err;
  }
  const scene = gltf.scene as THREE.Group;
  const clip = gltf.animations.find((c) => /idle/i.test(c.name)) ?? gltf.animations[0];

  const before = skinnedMeshes(scene);
  const bonesBefore = countBones(scene);
  const trianglesBefore = triangleCount(before);
  const verticesBefore = vertexCount(before);

  // The expectation is built here, from the untouched source meshes, before the
  // weld runs. Nothing below reuses the weld's own code to compute it, so a wrong
  // bake or a shuffled weight cannot agree with itself.
  const expectedColors = new Map<string, number>();
  const expectedSkin = new Map<string, number>();
  const sourceColors = new Set<string>();
  for (const m of before) {
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const existing = m.geometry.getAttribute('color');
    const pos = m.geometry.getAttribute('position');
    const si = m.geometry.getAttribute('skinIndex');
    const sw = m.geometry.getAttribute('skinWeight');
    sourceColors.add(colorKey(mat.color.r, mat.color.g, mat.color.b));
    for (let i = 0; i < pos.count; i++) {
      addTo(
        expectedColors,
        colorKey(
          mat.color.r * (existing ? existing.getX(i) : 1),
          mat.color.g * (existing ? existing.getY(i) : 1),
          mat.color.b * (existing ? existing.getZ(i) : 1),
        ),
      );
      addTo(
        expectedSkin,
        skinKey(
          [si.getComponent(i, 0), si.getComponent(i, 1), si.getComponent(i, 2), si.getComponent(i, 3)],
          [sw.getComponent(i, 0), sw.getComponent(i, 1), sw.getComponent(i, 2), sw.getComponent(i, 3)],
        ),
      );
    }
  }

  const report = noMerge
    ? { merged: false, reason: 'merge skipped by --no-merge', meshesBefore: before.length, meshesAfter: before.length, triangles: 0 }
    : mergeSkinnedBody(scene);

  const after = skinnedMeshes(scene);
  const bonesAfter = countBones(scene);
  const trianglesAfter = triangleCount(after);
  const verticesAfter = vertexCount(after);

  const failures: string[] = [];
  if (noMerge && report.merged) failures.push('--no-merge did not skip the merge');
  if (before.length > 1 && !report.merged) {
    failures.push(`no group could be welded (${report.reason})`);
  }
  if (before.length > 1 && after.length !== report.meshesAfter) {
    failures.push(`the rig now has ${after.length} skinned meshes but the weld reported ${report.meshesAfter} (${report.reason})`);
  }
  if (before.length > 1 && after.length >= before.length) {
    failures.push(
      `crowd rig still costs ${after.length} draw calls: expected ${report.meshesAfter} after the weld in ${report.groups ?? 0} group(s), got ${after.length}. Either the weld did not run (${report.reason}) or it silently refused this rig.`,
    );
  }
  if (trianglesAfter !== trianglesBefore) failures.push(`triangles changed: ${trianglesBefore} -> ${trianglesAfter}`);
  if (verticesAfter !== verticesBefore) failures.push(`vertices changed: ${verticesBefore} -> ${verticesAfter}`);
  if (bonesAfter !== bonesBefore) failures.push(`bones changed: ${bonesBefore} -> ${bonesAfter}`);

  let colorSummary = '';
  let skinSummary = '';
  let poseSummary = '';

  if (report.merged) {
    for (const m of after) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!mat.vertexColors) failures.push(`${m.name} does not read vertex colours`);
      if (mat.map) failures.push(`${m.name} carries a map`);
      if (!m.geometry.getAttribute('color')) failures.push(`${m.name} has no colour attribute`);
      if (!m.skeleton || m.skeleton.bones.length !== bonesBefore) {
        failures.push(`${m.name} is bound to ${m.skeleton?.bones.length} bones, the rig has ${bonesBefore}`);
      }
    }

    const gotColors = multisetOf(after, 'color');
    const colorProblems = diffMultisets(expectedColors, gotColors);
    if (colorProblems.length > 0) {
      failures.push(`colour bake does not match the source vertex for vertex: ${colorProblems.join('; ')}`);
    } else {
      colorSummary = `${verticesBefore} vertices match the source colours exactly, ${gotColors.size} distinct colours from ${sourceColors.size} source materials`;
    }

    const gotSkin = multisetOf(after, 'skin');
    const skinProblems = diffMultisets(expectedSkin, gotSkin);
    if (skinProblems.length > 0) {
      failures.push(`skin attributes drifted through the weld: ${skinProblems.join('; ')}`);
    } else {
      skinSummary = `${verticesBefore} vertices keep their source skin indices and weights`;
    }
  }

  // Deformed pose equivalence against a fresh, unmerged copy of the same rig:
  // if the weld attached a vertex to the wrong bone, or bound it in the wrong
  // pose, the skinned body lands somewhere else and this is what notices.
  if (report.merged && clip) {
    const fresh = await loader.parseAsync(array, '');
    const unmergedRoot = fresh.scene as THREE.Group;
    const unmergedMeshes = skinnedMeshes(unmergedRoot);
    const mixerA = new THREE.AnimationMixer(unmergedRoot);
    const mixerB = new THREE.AnimationMixer(scene);
    const freshClip = fresh.animations.find((a) => a.name === clip.name) ?? clip;
    mixerA.clipAction(freshClip).play();
    mixerB.clipAction(clip).play();

    const collect = (meshes: THREE.SkinnedMesh[]): THREE.Vector3[] => {
      const out: THREE.Vector3[] = [];
      for (const m of meshes) {
        m.skeleton.update();
        const pos = m.geometry.getAttribute('position');
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          m.applyBoneTransform(i, v);
          m.localToWorld(v);
          out.push(v.clone());
        }
      }
      return out;
    };

    let worstPose = 0;
    for (const t of [0, 0.37, 0.5]) {
      const time = clip.duration * t;
      mixerA.setTime(time);
      mixerB.setTime(time);
      unmergedRoot.updateMatrixWorld(true);
      scene.updateMatrixWorld(true);
      const a = collect(unmergedMeshes);
      const b = collect(after);
      if (a.length !== b.length) {
        failures.push(`deformed vertex count differs at t=${time.toFixed(2)}: ${a.length} unmerged, ${b.length} welded`);
        break;
      }
      for (const p of b) {
        let best = Infinity;
        for (const q of a) {
          const d = q.distanceToSquared(p);
          if (d < best) best = d;
        }
        worstPose = Math.max(worstPose, Math.sqrt(best));
      }
    }
    if (worstPose > 1e-6) {
      failures.push(
        `the welded body does not deform onto the same points as the unmerged rig: worst vertex is ${worstPose.toExponential(2)} m away`,
      );
    } else {
      poseSummary = `lands on the unmerged rig's points at 3 poses, worst ${worstPose === 0 ? '0' : worstPose.toExponential(1)} m`;
    }
    mixerA.stopAllAction();
    mixerB.stopAllAction();
  }

  // The clip must still drive the rig through the welded body.
  let clipMoves = false;
  if (clip) {
    const trackNode = clip.tracks[0]?.name.split('.')[0];
    const node = trackNode ? scene.getObjectByName(trackNode) : null;
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    scene.updateMatrixWorld(true);
    const start = node ? node.getWorldPosition(new THREE.Vector3()) : null;
    mixer.setTime(clip.duration * 0.5);
    scene.updateMatrixWorld(true);
    const now = node ? node.getWorldPosition(new THREE.Vector3()) : null;
    if (start && now) clipMoves = start.distanceTo(now) > 1e-5;
    mixer.stopAllAction();
    if (!node) failures.push(`clip "${clip.name}" targets no node in the scene (${trackNode})`);
    else if (!clipMoves) failures.push(`clip "${clip.name}" no longer moves the rig after the weld`);
  }

  console.log(`Character rig: ${file}`);
  console.log(`  skinned meshes   ${before.length} -> ${after.length}`);
  console.log(`  triangles        ${trianglesBefore} -> ${trianglesAfter}`);
  console.log(`  vertices         ${verticesBefore} -> ${verticesAfter}`);
  console.log(`  bones            ${bonesBefore} -> ${bonesAfter}`);
  console.log(`  weld             ${report.merged ? `welded in ${report.groups ?? 0} group(s)` : `left alone (${report.reason})`}`);
  console.log(`  clip check       ${clip ? `"${clip.name}" ${clipMoves ? 'moves the rig' : 'does NOT move the rig'}` : 'no clips in file'}`);
  if (colorSummary) console.log(`  colour bake      ${colorSummary}`);
  if (skinSummary) console.log(`  skin attributes  ${skinSummary}`);
  if (poseSummary) console.log(`  deformed pose    ${poseSummary}`);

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
