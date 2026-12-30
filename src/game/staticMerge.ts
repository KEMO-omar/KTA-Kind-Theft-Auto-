/**
 * Static geometry merge for the built city.
 *
 * The city is assembled from thousands of small meshes that never move: wall
 * boxes, roof caps, kerbs, sills, shopfront parts, furniture. Every one of them
 * is a draw call, and the plate camera draws 3,694 of them before the shadow
 * pass even starts.
 *
 * This pass bakes those meshes into one geometry per material *look* and swaps
 * the originals out. Only what is drawn changes: colliders and walkable
 * surfaces live in their own lists and are not touched here.
 *
 * What it refuses to touch, on purpose:
 *   - instanced meshes, which are already one draw call each;
 *   - anything inside an LOD, which the LOD system swaps and culls itself;
 *   - anything under a named root, because everything the game animates (the
 *     player's weapons, vehicles, pedestrians, doors) is named and unnamed
 *     geometry is what the city is made of;
 *   - transparent or depth-write-off materials, where draw order is the look.
 *
 * The originals are kept and hidden rather than disposed, so the merge can be
 * switched off at runtime for an A/B walk or a screenshot.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface StaticMergeResult {
  /** Meshes taken out of the draw list. */
  merged: number;
  /** Merged meshes created in their place. */
  meshes: number;
  /** Draw calls saved, one per merged mesh. */
  saved: number;
  group: THREE.Group;
  originals: THREE.Mesh[];
}

const ATTRS = ['position', 'normal', 'uv', 'color'] as const;


function lookKey(material: THREE.Material): string {
  const m = material as THREE.MeshStandardMaterial;
  const parts = [
    material.type,
    m.color ? m.color.getHexString() : '',
    m.emissive ? m.emissive.getHexString() : '',
    m.map ? m.map.uuid : '',
    m.vertexColors ? 'vc' : '',
    m.side,
    typeof m.roughness === 'number' ? m.roughness.toFixed(2) : '',
    typeof m.metalness === 'number' ? m.metalness.toFixed(2) : '',
    typeof m.opacity === 'number' ? m.opacity.toFixed(2) : '',
  ];
  return parts.join('|');
}

/** The attribute set a geometry can contribute, so merges never mix layouts. */
function attrKey(g: THREE.BufferGeometry): string {
  return ATTRS.filter((a) => g.getAttribute(a)).join(',');
}

/** True when the mesh or any ancestor is named: the game animates named roots. */
function underNamedRoot(object: THREE.Object3D): boolean {
  let node: THREE.Object3D | null = object;
  while (node) {
    if (node.name && node.name.length > 0) return true;
    if ((node as THREE.LOD).isLOD) return true;
    node = node.parent;
  }
  return false;
}

export function mergeStaticGeometry(scene: THREE.Scene): StaticMergeResult {
  scene.updateMatrixWorld(true);

  const buckets = new Map<string, { material: THREE.Material; meshes: THREE.Mesh[] }>();
  const skip = new Set<THREE.Object3D>();

  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (Array.isArray(mesh.material) || !mesh.material) return;
    const material = mesh.material as THREE.MeshStandardMaterial;
    if (material.transparent || material.depthWrite === false) return;
    if (!mesh.geometry || !mesh.geometry.getAttribute('position')) return;
    if (underNamedRoot(mesh)) return;
    // Global by material look. Measured against two celled versions at the two
    // fixed cameras, calls and triangles, and global won where it matters:
    //
    //   cell     plate calls / tris    street calls / tris    merged draws
    //   global       1,024 / 569,314       887 / 571,420             265
    //   64 m         1,674 / 427,612       998 / 291,292           1,110
    //   32 m         2,066 / 424,404     1,022 / 286,532           1,339
    //
    // Celling buys triangles and pays in draw calls, because 265 material looks
    // across small cells leaves most buckets with a single mesh, so nothing
    // merges. Calls are the CPU cost that sets frame time on a phone, and the
    // plate camera is M07's fighting view, not just a screenshot, so the merge
    // stays global. Do not re-litigate this from memory: the rows above are the
    // measurement.
    const key = `${lookKey(material)}#${attrKey(mesh.geometry)}`;
    const bucket = buckets.get(key) ?? { material, meshes: [] };
    bucket.meshes.push(mesh);
    buckets.set(key, bucket);
  });

  const group = new THREE.Group();
  group.name = 'static-merge';
  const originals: THREE.Mesh[] = [];
  let merged = 0;

  buckets.forEach(({ material, meshes }) => {
    if (meshes.length < 2) return;
    const geos: THREE.BufferGeometry[] = [];
    for (const mesh of meshes) {
      const source = mesh.geometry as THREE.BufferGeometry;
      const g = source.clone();
      g.applyMatrix4(mesh.matrixWorld);
      for (const key of Object.keys(g.attributes)) {
        if (!(ATTRS as readonly string[]).includes(key)) g.deleteAttribute(key);
      }
      // mergeGeometries needs every geometry to agree on index or not.
      if (!g.index && geos.length > 0 && geos[0].index) g.setIndex(null);
      geos.push(g);
    }
    const indexed = geos.every((g) => g.index !== null);
    const plain = indexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g));
    const geometry = mergeGeometries(plain, false);
    geos.forEach((g) => g.dispose());
    plain.forEach((g) => { if (!geos.includes(g)) g.dispose(); });
    if (!geometry) return;
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    meshes.forEach((old) => {
      old.visible = false;
      originals.push(old);
      skip.add(old);
      merged += 1;
    });
  });

  scene.add(group);
  return { merged, meshes: group.children.length, saved: merged - group.children.length, group, originals };
}

/** Flip between the merged draw list and the original meshes, for A/B testing. */
export function setStaticMergeEnabled(result: StaticMergeResult, enabled: boolean): void {
  result.group.visible = enabled;
  result.originals.forEach((mesh) => { mesh.visible = !enabled; });
}
