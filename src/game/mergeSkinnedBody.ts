import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Collapse a rigged character's many skinned meshes into one.
 *
 * The pedestrian rigs ship as four meshes split into ten to thirteen primitives,
 * and glTF makes every primitive its own draw call. A street full of them is
 * hundreds of draw calls of a few hundred triangles each, which is what made the
 * crowd cost more than the buildings behind it.
 *
 * All the primitives share one skeleton and one bind matrix, so they can be
 * welded: their materials are flat colours with no maps, so each material's
 * colour is baked into a per-vertex colour attribute and the merged body is drawn
 * with a single vertex-coloured material. The bones are untouched, so the clips,
 * the mixer and the stride measurement all keep working on the same rig.
 *
 * Anything it cannot prove safe - a texture map, a second skeleton, mismatched
 * bind matrices, transparency - leaves the model exactly as it was and says why.
 */

export interface MergeReport {
  merged: boolean;
  reason: string;
  meshesBefore: number;
  meshesAfter: number;
  triangles: number;
  /** Largest difference found between the duplicated skins' bind matrices. */
  bindDelta?: number;
}

const KEEP = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'] as const;

function normalizeAttributes(geometry: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry | null {
  const out = geometry.clone();
  for (const name of Object.keys(out.attributes)) {
    if (!(KEEP as readonly string[]).includes(name)) out.deleteAttribute(name);
  }
  if (!out.getAttribute('position')) return null;
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  const count = out.getAttribute('position').count;
  if (!out.getAttribute('uv')) {
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (!out.getAttribute('skinIndex') || !out.getAttribute('skinWeight')) return null;

  // Flat material colour, optionally modulated by the model's own vertex colours
  // where it already had them.
  const existing = out.getAttribute('color');
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = existing ? existing.getX(i) : 1;
    const g = existing ? existing.getY(i) : 1;
    const b = existing ? existing.getZ(i) : 1;
    colors[i * 3] = r * color.r;
    colors[i * 3 + 1] = g * color.g;
    colors[i * 3 + 2] = b * color.b;
  }
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return out;
}

export function mergeSkinnedBody(root: THREE.Object3D): MergeReport {
  const meshes: THREE.SkinnedMesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh) meshes.push(m);
  });
  const before = meshes.length;
  const fail = (reason: string): MergeReport => ({ merged: false, reason, meshesBefore: before, meshesAfter: before, triangles: 0 });

  if (meshes.length < 2) return fail('single-mesh');

  // glTF gives each skin its own Skeleton object even when they are copies of the
  // same armature, so identity is the wrong test: what has to match is the bone
  // list in order (the skin indices point into it) and the inverse bind matrices
  // (the pose the skin was bound in).
  const skeleton = meshes[0].skeleton;
  const bind = meshes[0].bindMatrix;
  // Some rigs duplicate the skin per primitive and the copies differ in the last
  // digits (up to 6.6e-5 in a matrix element, well under a tenth of a millimetre on
  // a 1.8 m body). Anything beyond that is a genuinely different bind pose and is
  // refused.
  const BIND_TOLERANCE = 1e-3;
  let bindDelta = 0;
  const sameSkeleton = (a: THREE.Skeleton, b: THREE.Skeleton): boolean => {
    if (a.bones.length !== b.bones.length) return false;
    for (let i = 0; i < a.bones.length; i++) if (a.bones[i] !== b.bones[i]) return false;
    if (a.boneInverses.length !== b.boneInverses.length) return false;
    for (let i = 0; i < a.boneInverses.length; i++) {
      const ea = a.boneInverses[i].elements;
      const eb = b.boneInverses[i].elements;
      for (let k = 0; k < 16; k++) {
        const d = Math.abs(ea[k] - eb[k]);
        if (d > bindDelta) bindDelta = d;
        if (d > BIND_TOLERANCE) return false;
      }
    }
    return true;
  };
  for (const m of meshes) {
    if (!sameSkeleton(m.skeleton, skeleton)) return fail('multiple-skeletons');
    if (!m.bindMatrix.equals(bind)) return fail('bind-matrix-mismatch');
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (std.map || std.normalMap || std.alphaMap) return fail('textured-material');
      if (std.transparent) return fail('transparent-material');
    }
  }

  const geometries: THREE.BufferGeometry[] = [];
  let roughness = 0;
  let metalness = 0;
  let matCount = 0;
  for (const m of meshes) {
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const normalized = normalizeAttributes(m.geometry, mat.color ?? new THREE.Color(1, 1, 1));
    if (!normalized) return fail('missing-skin-attributes');
    geometries.push(normalized);
    roughness += mat.roughness ?? 0.8;
    metalness += mat.metalness ?? 0;
    matCount++;
  }

  const mergedGeometry = mergeGeometries(geometries, false);
  for (const g of geometries) g.dispose();
  if (!mergedGeometry) return fail('merge-failed');
  mergedGeometry.computeBoundingSphere();
  mergedGeometry.computeBoundingBox();

  const source = meshes[0];
  const material = new THREE.MeshStandardMaterial({
    name: 'merged-body',
    vertexColors: true,
    roughness: roughness / Math.max(1, matCount),
    metalness: metalness / Math.max(1, matCount),
  });

  const merged = new THREE.SkinnedMesh(mergedGeometry, material);
  merged.name = `${source.name}-merged`;
  merged.castShadow = source.castShadow;
  merged.receiveShadow = source.receiveShadow;
  merged.frustumCulled = source.frustumCulled;
  merged.bind(skeleton, bind);

  const parent = source.parent ?? root;
  parent.add(merged);
  for (const m of meshes) m.parent?.remove(m);
  for (const m of meshes) m.geometry.dispose();

  const triangles = mergedGeometry.getAttribute('position').count / 3;
  return { merged: true, reason: 'ok', meshesBefore: before, meshesAfter: 1, triangles, bindDelta };
}
