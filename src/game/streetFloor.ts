import * as THREE from 'three';

/**
 * The street floor around the block-87 mission hall.
 *
 * The hall is a closed 86 by 26 m shell dropped onto the old town grid, and the
 * ground it landed on was never finished for it. Three places show it:
 *
 *   - the lane along its north side, where the hospital's forecourt slab runs
 *     under the shopfronts and stops 1.3 m short of their wall, so the lane has
 *     a near-white floor with a bare strip at the kerb line;
 *   - the entrance alley on its north face, where the carriageway runs straight
 *     into the wall with no kerb, no footway and no doorstep, so the road reads
 *     as cut off rather than ended;
 *   - the strip in front of its west wall, which had no floor of its own at all.
 *
 * This pass lays those floors. Everything is one instanced box per material, so
 * the whole street floor is two draw calls however many pieces it grows to.
 *
 * Colours are the old town's own: a warm grey pavement with a paler kerb, never
 * white. A slab brighter than the sky takes the bottom half of every street
 * frame and reads as a lightbox, which is what the forecourt slab does here.
 */

/** One slab of pavement, in world metres. */
interface Slab {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Height of the slab's top surface. */
  top: number;
  /** How thick the slab is below its top surface. */
  thickness: number;
}

const PAVE = 0x8d867a;
const KERB = 0xa9a49a;

/**
 * Pavement. Each piece meets a wall on one side and a kerb on the other, so the
 * lane reads as a street and the alley reads as ended rather than severed.
 */
const PAVEMENT: Slab[] = [
  // The street along the shell's west wall: the block strip's own frontage.
  { x0: -55.5, x1: -51.3, z0: 39.5, z1: 65.5, top: 0.2, thickness: 0.24 },
  // The lane along the shell's north side: full width between the forecourt's
  // east edge and the plan blocks' wall at z 49.3, so the slab stops at the
  // shopfronts instead of leaving a bare strip at their base.
  { x0: -104, x1: -62, z0: 44.6, z1: 49.3, top: 0.3, thickness: 0.24 },
  // The entrance alley's end: a footway across the carriageway, so the road
  // ends at the hall's doors instead of running into the wall.
  { x0: -11.8, x1: -7.0, z0: 63.3, z1: 65.5, top: 0.34, thickness: 0.28 },
];

/** Kerb lines: the lip of each pavement piece, on the road side. */
const KERBS: Slab[] = [
  { x0: -55.8, x1: -55.4, z0: 39.5, z1: 65.5, top: 0.25, thickness: 0.3 },
  // The lane's kerb, along its forecourt edge.
  { x0: -104, x1: -62, z0: 44.6, z1: 44.9, top: 0.34, thickness: 0.3 },
  // The alley cap's kerb, across the carriageway.
  { x0: -11.8, x1: -7.0, z0: 63.3, z1: 63.6, top: 0.38, thickness: 0.34 },
  // The doorstep under the entrance gap at x -8, z 65.5.
  { x0: -9.2, x1: -6.8, z0: 65.0, z1: 65.5, top: 0.4, thickness: 0.3 },
];

export interface StreetFloorResult {
  group: THREE.Group;
  slabs: number;
  kerbs: number;
}

export function buildStreetFloor(scene: THREE.Scene): StreetFloorResult {
  const group = new THREE.Group();
  group.name = 'street-floor';

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const paveMat = new THREE.MeshStandardMaterial({ color: PAVE, roughness: 0.96 });
  const kerbMat = new THREE.MeshStandardMaterial({ color: KERB, roughness: 0.92 });

  const place = (list: Slab[], material: THREE.Material, name: string) => {
    const mesh = new THREE.InstancedMesh(unit, material, list.length);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    const m = new THREE.Matrix4();
    list.forEach((s, i) => {
      m.makeScale(s.x1 - s.x0, s.thickness, s.z1 - s.z0);
      m.setPosition((s.x0 + s.x1) / 2, s.top - s.thickness / 2, (s.z0 + s.z1) / 2);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  };

  place(PAVEMENT, paveMat, 'street-pavement');
  place(KERBS, kerbMat, 'street-kerb');

  scene.add(group);
  return { group, slabs: PAVEMENT.length, kerbs: KERBS.length };
}
