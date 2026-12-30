import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Static batching for a district of repeated buildings.
 *
 * Every imported building carries its own LOD node and its own window buckets,
 * which is right for one building and ruinous for two hundred and sixty. Nothing
 * in a district moves, so it can be flattened: one merged mesh per material per
 * LOD level, grouped by cell so the distance switch still works.
 *
 * Two traps, both hit once already:
 * - one LOD for a whole district picks its level from the LOD's own origin, so
 *   every building draws full detail wherever it stands (177k triangles became
 *   821k). Hence cells.
 * - the importer clones materials per building, so merging by material uuid
 *   merges nothing (783 in, 783 out). Hence the signature key.
 */

export interface BatchResult {
  before: number;
  after: number;
  levels: number;
  cells: number;
}

/** What a material *is*, not which instance it is. */
function materialSignature(material: THREE.Material): string {
  const m = material as THREE.MeshStandardMaterial;
  return [
    material.type,
    m.color ? m.color.getHexString() : '',
    m.emissive ? m.emissive.getHexString() : '',
    m.emissiveIntensity ?? '',
    m.roughness ?? '',
    m.metalness ?? '',
    (material as unknown as { vertexColors?: boolean }).vertexColors ? 'vc' : '',
    material.transparent ? 't' : '',
    material.opacity,
    material.side,
  ].join('|');
}

interface Bucket {
  material: THREE.Material;
  geometries: THREE.BufferGeometry[];
  castShadow: boolean;
  receiveShadow: boolean;
}

function addMesh(
  buckets: Map<string, Bucket>,
  mesh: THREE.Mesh,
  cell: string,
  distance: number,
  inverseRoot: THREE.Matrix4,
): boolean {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (materials.length !== 1 || !mesh.geometry) return false;
  const material = materials[0];
  // The attribute layout has to match too. Two geometries can share a material
  // and still not merge - one carrying a Uint8 colour and the other a Float32
  // one produces a merged mesh whose colours are garbage, which is how the walls
  // came out black while the windows kept their light.
  const attributes = Object.keys(mesh.geometry.attributes)
    .sort()
    .map((name) => {
      const attribute = mesh.geometry.attributes[name] as THREE.BufferAttribute;
      return `${name}:${attribute.itemSize}:${attribute.array.constructor.name}`;
    })
    .join(',');
  // Indexed and non-indexed geometries cannot merge with each other: mergeGeometries
  // returns null, the bucket is dropped, and the walls disappear while the windows
  // stay - which is exactly what the batched district looked like. The index state
  // is part of the layout, so it belongs in the key.
  const indexed = mesh.geometry.index ? 'idx' : 'plain';
  const key = `${cell}|${distance}|${materialSignature(material)}|${indexed}|${attributes}`;
  const bucket = buckets.get(key) ?? { material, geometries: [], castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow };
  const geometry = mesh.geometry.clone();
  geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverseRoot, mesh.matrixWorld));
  for (const attribute of Object.keys(geometry.attributes)) {
    if (!['position', 'normal', 'uv', 'color'].includes(attribute)) geometry.deleteAttribute(attribute);
  }
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  if (!geometry.attributes.uv) {
    const count = geometry.attributes.position.count;
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  bucket.geometries.push(geometry);
  buckets.set(key, bucket);
  return true;
}

export function batchStaticDistrict(root: THREE.Object3D, cellSize = 80): BatchResult {
  root.updateMatrixWorld(true);
  const inverseRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const lods: THREE.LOD[] = [];
  root.traverse((o) => {
    if ((o as THREE.LOD).isLOD) lods.push(o as THREE.LOD);
  });
  if (!lods.length) return { before: 0, after: 0, levels: 0, cells: 0 };

  const buckets = new Map<string, Bucket>();
  const distances = new Set<number>();
  const cells = new Set<string>();
  const position = new THREE.Vector3();
  const consumed: THREE.Mesh[] = [];
  let before = 0;

  for (const lod of lods) {
    lod.getWorldPosition(position);
    const cell = `${Math.floor(position.x / cellSize)},${Math.floor(position.z / cellSize)}`;
    cells.add(cell);
    for (const level of lod.levels) {
      distances.add(level.distance);
      level.object.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (addMesh(buckets, mesh, cell, level.distance, inverseRoot)) { before += 1; consumed.push(mesh); }
      });
    }
  }

  // Meshes outside any LOD - signs and fittings the asset side hung off the root
  // - are still one draw call each. They go into the same cells at distance 0.
  const insideLod = new Set<THREE.Object3D>();
  for (const lod of lods) lod.traverse((o) => insideLod.add(o));
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) return;
    if (insideLod.has(mesh) || mesh.name === 'facade-spill') return;
    mesh.getWorldPosition(position);
    const cell = `${Math.floor(position.x / cellSize)},${Math.floor(position.z / cellSize)}`;
    cells.add(cell);
    distances.add(0);
    if (addMesh(buckets, mesh, cell, 0, inverseRoot)) { before += 1; consumed.push(mesh); }
  });

  // The per-building LODs are now empty shells, and every source mesh has been
  // copied into a batch: take the originals out or they draw alongside it.
  for (const lod of lods) lod.removeFromParent();
  for (const mesh of consumed) mesh.removeFromParent();

  const sortedDistances = Array.from(distances).sort((a, b) => a - b);
  let after = 0;
  const cellLods = new Map<string, THREE.LOD>();
  const levelsByCellDistance = new Map<string, THREE.Group>();

  for (const [key, bucket] of buckets.entries()) {
    const [cell, distanceText] = key.split('|');
    const distance = Number(distanceText);
    const [cx, cz] = cell.split(',').map(Number);
    const originX = cx * cellSize + cellSize / 2;
    const originZ = cz * cellSize + cellSize / 2;
    const merged = mergeGeometries(bucket.geometries, false);
    bucket.geometries.forEach((g) => g.dispose());
    if (!merged) {
      // A failed merge used to `continue`, which deleted a whole bucket of
      // geometry without a word. Never again: a district that loses its walls
      // silently is worse than a district that does not batch.
      throw new Error(`kta batching: merge failed for bucket ${key} (${bucket.geometries.length} geometries)`);
    }
    merged.translate(-originX, 0, -originZ);
    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.name = `batch-${bucket.material.name || 'mat'}-${distance}`;

    const levelKey = `${cell}|${distance}`;
    const levelObject = levelsByCellDistance.get(levelKey) ?? new THREE.Group();
    levelsByCellDistance.set(levelKey, levelObject);
    levelObject.add(mesh);

    const lod = cellLods.get(cell) ?? new THREE.LOD();
    cellLods.set(cell, lod);
    after += 1;
  }

  for (const [key, levelObject] of levelsByCellDistance.entries()) {
    const [cell, distanceText] = key.split('|');
    const lod = cellLods.get(cell);
    if (!lod) continue;
    lod.addLevel(levelObject, Number(distanceText));
  }

  for (const [cell, lod] of cellLods.entries()) {
    const [cx, cz] = cell.split(',').map(Number);
    lod.position.set(cx * cellSize + cellSize / 2, 0, cz * cellSize + cellSize / 2);
    lod.name = `batch-cell-${cell}`;
    // Sorted by distance, or the LOD picks the wrong level.
    lod.levels.sort((a, b) => a.distance - b.distance);
    root.add(lod);
  }

  return { before, after, levels: sortedDistances.length, cells: cellLods.size };
}
