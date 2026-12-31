import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Collapse a rigged character's many skinned meshes into as few as the skin will
 * allow.
 *
 * The pedestrian rigs ship as four meshes split into ten to thirteen primitives,
 * and glTF makes every primitive its own draw call. A street full of them is
 * hundreds of draw calls of a few hundred triangles each, which is what made the
 * crowd cost more than the buildings behind it.
 *
 * Meshes are welded in groups that share one skeleton *exactly* - same bones in
 * the same order, same inverse bind matrices, same bind matrix. Some rigs
 * duplicate their skin per primitive with copies that differ in the last digits;
 * welding those together would move vertices by up to 6.6 mm, so they are kept
 * as separate groups instead and each group is welded on its own. Nothing that
 * deforms differently is ever welded together.
 *
 * Within a group the materials are flat colours with no maps, so each material's
 * colour is baked into a per-vertex colour attribute and the group draws with a
 * single vertex-coloured material. The bones are untouched, so the clips, the
 * mixer and the stride measurement all keep working on the same rig.
 *
 * Anything it cannot prove safe - a texture map, transparency, a missing skin
 * attribute - leaves that mesh exactly as it was and says why.
 */

export interface MergeReport {
  merged: boolean;
  reason: string;
  meshesBefore: number;
  meshesAfter: number;
  triangles: number;
  /** How many welded groups the body was split into (1 when one skin). */
  groups?: number;
}

const KEEP = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'] as const;

/** Two skeletons are the same skin only if every bind matrix matches exactly. */
const BIND_EPSILON = 1e-9;

function sameSkin(a: THREE.SkinnedMesh, b: THREE.SkinnedMesh): boolean {
  if (a.skeleton.bones.length !== b.skeleton.bones.length) return false;
  for (let i = 0; i < a.skeleton.bones.length; i++) {
    if (a.skeleton.bones[i] !== b.skeleton.bones[i]) return false;
  }
  if (a.skeleton.boneInverses.length !== b.skeleton.boneInverses.length) return false;
  for (let i = 0; i < a.skeleton.boneInverses.length; i++) {
    const ea = a.skeleton.boneInverses[i].elements;
    const eb = b.skeleton.boneInverses[i].elements;
    for (let k = 0; k < 16; k++) {
      if (Math.abs(ea[k] - eb[k]) > BIND_EPSILON) return false;
    }
  }
  return a.bindMatrix.equals(b.bindMatrix);
}

function materialOf(mesh: THREE.SkinnedMesh): THREE.MeshStandardMaterial | null {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const mat of mats) {
    const std = mat as THREE.MeshStandardMaterial;
    if (std.map || std.normalMap || std.alphaMap) return null;
    if (std.transparent) return null;
  }
  return (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
}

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

/** Weld one group of meshes that share the same skin. Returns null if refused. */
function weldGroup(meshes: THREE.SkinnedMesh[], root: THREE.Object3D): THREE.SkinnedMesh | null {
  const source = meshes[0];
  const geometries: THREE.BufferGeometry[] = [];
  let roughness = 0;
  let metalness = 0;
  for (const m of meshes) {
    const mat = materialOf(m);
    if (!mat) return null;
    const normalized = normalizeAttributes(m.geometry, mat.color ?? new THREE.Color(1, 1, 1));
    if (!normalized) return null;
    geometries.push(normalized);
    roughness += mat.roughness ?? 0.8;
    metalness += mat.metalness ?? 0;
  }

  const mergedGeometry = mergeGeometries(geometries, false);
  for (const g of geometries) g.dispose();
  if (!mergedGeometry) return null;
  mergedGeometry.computeBoundingSphere();
  mergedGeometry.computeBoundingBox();

  const material = new THREE.MeshStandardMaterial({
    name: 'merged-body',
    vertexColors: true,
    roughness: roughness / meshes.length,
    metalness: metalness / meshes.length,
  });

  const merged = new THREE.SkinnedMesh(mergedGeometry, material);
  merged.name = `${source.name}-merged`;
  merged.castShadow = source.castShadow;
  merged.receiveShadow = source.receiveShadow;
  merged.frustumCulled = source.frustumCulled;
  merged.bind(source.skeleton, source.bindMatrix);

  const parent = source.parent ?? root;
  parent.add(merged);
  for (const m of meshes) {
    m.parent?.remove(m);
    m.geometry.dispose();
  }
  return merged;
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

  // Group by skin, keeping traversal order so vertex order stays predictable.
  const groups: THREE.SkinnedMesh[][] = [];
  for (const m of meshes) {
    const group = groups.find((g) => sameSkin(g[0], m));
    if (group) group.push(m);
    else groups.push([m]);
  }

  const weldable = groups.filter((g) => g.length > 1);
  if (weldable.length === 0) return fail('every-mesh-its-own-skin');

  let triangles = 0;
  let welded = 0;
  for (const group of weldable) {
    if (group.length < 2) continue;
    const merged = weldGroup(group, root);
    if (!merged) continue; // refused (texture, transparency, missing skin data)
    welded++;
    triangles += merged.geometry.getAttribute('position').count / 3;
  }

  const meshesAfter = before - weldable.reduce((n, g) => n + g.length, 0) + weldable.length;
  return {
    merged: welded > 0,
    reason: welded === weldable.length ? 'ok' : 'partial',
    meshesBefore: before,
    meshesAfter,
    triangles,
    groups: weldable.length,
  };
}
