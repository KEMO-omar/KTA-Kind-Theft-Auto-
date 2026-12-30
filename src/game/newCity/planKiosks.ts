import * as THREE from 'three';
import { PLAN_CORNICHE, PLAN_WATERFRONT } from '../planFrame';
import type { BuildingCollider } from '../city';

/**
 * The kiosk row and the palms, section 7 of the plan.
 *
 * The plan's kiosk band is plan Z -15 to -32, which is engine x 116 to 133,
 * with the stalls every 10 to 12 m; the palms stand on the promenade, plan Z
 * -32 to -51 (engine x 133 to 152), every 15 m.
 *
 * The old district's own café and pharmacy row is still standing further east
 * on what the plan makes sand. It stays until the old town's own removal
 * commit: nothing old comes down before the thing replacing it works. So if a
 * frame shows two rows of shops, this one is the plan's and that one is the
 * old town's, not a mistake.
 */

const KIOSK_WALL = 0xe9d7bc;
const KIOSK_ROOF = 0xa05535;
const TRUNK = 0x6b5334;
const FROND = 0x3b5623;

export interface PlanKiosksResult {
  group: THREE.Group;
  kiosks: number;
  palms: number;
  colliders: BuildingCollider[];
}

export function buildPlanKiosks(scene: THREE.Scene): PlanKiosksResult {
  const group = new THREE.Group();
  group.name = 'plan-kiosks';
  const colliders: BuildingCollider[] = [];

  const wallGeos: THREE.BufferGeometry[] = [];
  const roofGeos: THREE.BufferGeometry[] = [];
  const trunkGeos: THREE.BufferGeometry[] = [];
  const frondGeos: THREE.BufferGeometry[] = [];

  const kioskX = (PLAN_WATERFRONT.kiosksFromX + PLAN_WATERFRONT.kiosksToX) / 2;
  const promenadeX = (PLAN_WATERFRONT.promenadeFromX + PLAN_WATERFRONT.promenadeToX) / 2;
  const fromZ = PLAN_CORNICHE.fromZ;
  const toZ = PLAN_CORNICHE.toZ;

  // Stalls every 11 m along the band, 6 m wide by 5 m deep, 3.4 m tall.
  let kiosks = 0;
  for (let z = fromZ + 8; z < toZ - 8; z += 11) {
    const w = 6;
    const d = 5;
    const h = 3.4;
    const body = new THREE.BoxGeometry(w, h, d);
    body.translate(kioskX, h / 2 + 0.1, z);
    wallGeos.push(body);
    const roof = new THREE.BoxGeometry(w + 0.8, 0.4, d + 0.8);
    roof.translate(kioskX, h + 0.3, z);
    roofGeos.push(roof);
    colliders.push({ x: kioskX, z, w, d, h });
    kiosks += 1;
  }

  // Palms every 15 m along the promenade.
  let palms = 0;
  for (let z = fromZ + 10; z < toZ - 10; z += 15) {
    const height = 6 + ((palms % 3) * 0.7);
    const trunk = new THREE.CylinderGeometry(0.22, 0.34, height, 6);
    trunk.translate(promenadeX, height / 2 + 0.1, z);
    trunkGeos.push(trunk);
    for (let f = 0; f < 6; f += 1) {
      const frond = new THREE.PlaneGeometry(3.4, 0.9);
      frond.rotateX(-Math.PI / 2 + 0.55);
      frond.rotateY((f / 6) * Math.PI * 2);
      frond.translate(promenadeX, height + 0.25, z);
      frondGeos.push(frond);
    }
    palms += 1;
  }

  const add = (geos: THREE.BufferGeometry[], colour: number, name: string) => {
    if (!geos.length) return;
    const mesh = new THREE.Mesh(mergeAll(geos), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9, side: THREE.DoubleSide }));
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  add(wallGeos, KIOSK_WALL, 'kiosk-walls');
  add(roofGeos, KIOSK_ROOF, 'kiosk-roofs');
  add(trunkGeos, TRUNK, 'palm-trunks');
  add(frondGeos, FROND, 'palm-fronds');

  scene.add(group);
  return { group, kiosks, palms, colliders };
}

/** Merge indexed geometries into one, the same helper the rest of the plan uses. */
function mergeAll(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  let offset = 0;
  for (const g of geos) {
    const pos = g.getAttribute('position');
    const nrm = g.getAttribute('normal');
    const uvAttr = g.getAttribute('uv');
    const idx = g.getIndex();
    for (let i = 0; i < pos.count; i += 1) {
      position.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normal.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
      uv.push(uvAttr ? uvAttr.getX(i) : 0, uvAttr ? uvAttr.getY(i) : 0);
    }
    if (idx) for (let i = 0; i < idx.count; i += 1) index.push(idx.getX(i) + offset);
    offset += pos.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  merged.setIndex(index);
  return merged;
}
