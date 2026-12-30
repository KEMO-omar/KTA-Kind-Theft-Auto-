import * as THREE from 'three';
import { PLAN_DOME, PLAN_ISLAND, planToWorld } from '../planFrame';
import type { BuildingCollider, RooftopSurface } from '../city';

/**
 * The three interiors section 10 of the plan specifies, built as geometry only.
 * No mission logic moves: this is the space a script can be pointed at.
 *
 * 1. Mission 11, the island wing: the shaft under the dome. Elevator door and
 *    the stop at 30.02 m, roof at 32.8 m, in the same building, dome diameter
 *    unchanged at 51 m.
 * 2. Mission 9, block 87 at plan (-79, 109): lobby 12 m, corridor 10.5 m,
 *    locker 1.24 m.
 * 3. Mission 12, block 95 at plan (-29, 64): bed 0.98 m.
 *
 * Plan X runs along world z and plan Z along world x, so a block's plan width
 * is its world depth.
 */

const WALL = 0xe9d7bc;
// A roof has to read as a roof from above. These interiors used to be closed
// with a slab in the wall colour, so from a rooftop they were pale plates the
// same colour as the walls under them, with no edge and no parapet, and they
// read as panels hanging in the air. Darker than the walls, with a lip.
const ROOF = 0x8a8073;
const FLOOR = 0x9a9384;
const DOOR = 0x3f2d1e;
const BED = 0xd6d3ca;

export interface MissionSpots {
  /** Where a script should aim, in world coordinates. */
  wingDoor: { x: number; z: number; y: number };
  wingLanding: { x: number; z: number; y: number };
  wingRoof: { x: number; z: number; y: number };
  block87Door: { x: number; z: number; y: number };
  block87Lobby: { x: number; z: number; y: number };
  block95Door: { x: number; z: number; y: number };
  block95Bed: { x: number; z: number; y: number };
}

export interface PlanMissionInteriorsResult {
  group: THREE.Group;
  colliders: BuildingCollider[];
  rooftops: RooftopSurface[];
  spots: MissionSpots;
}

export function buildPlanMissionInteriors(scene: THREE.Scene): PlanMissionInteriorsResult {
  const group = new THREE.Group();
  group.name = 'plan-mission-interiors';
  const colliders: BuildingCollider[] = [];
  const rooftops: RooftopSurface[] = [];

  const wallMat = new THREE.MeshStandardMaterial({ color: WALL, roughness: 0.88 });
  const roofMat = new THREE.MeshStandardMaterial({ color: ROOF, roughness: 0.95 });
  const floorMat = new THREE.MeshStandardMaterial({ color: FLOOR, roughness: 0.92 });
  const doorMat = new THREE.MeshStandardMaterial({ color: DOOR, roughness: 0.8 });

  // --- 1. the island wing, hollow, with its landing at 30.02 and roof at 32.8.
  const wingX = PLAN_DOME.x;
  const wingZ = PLAN_DOME.z;
  const outer = 46;
  const wall = 1.2;
  const height = 32.4;
  const landingY = 30.02;
  const roofY = 32.8;
  const doorGap = 3.2;
  const doorZ = wingZ; // the door faces the pier, on the west wall

  const addWall = (cx: number, cz: number, w: number, d: number, h: number, base = 0.5) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    mesh.position.set(cx, base + h / 2, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push({ x: cx, z: cz, w, d, h: base + h });
  };

  /**
   * Close a room with a roof instead of a ceiling: a roof-coloured slab inset by
   * the wall thickness, and a parapet lip standing 0.35 m proud of it in the wall
   * colour, so the edge of the roof is visible from above and from the street.
   */
  const addRoof = (cx: number, cz: number, w: number, d: number, top: number) => {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), roofMat);
    slab.position.set(cx, top - 0.15, cz);
    slab.receiveShadow = true;
    group.add(slab);
    const lipH = 0.35;
    const lipW = 0.3;
    const lip = (lx: number, lz: number, lw: number, ld: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(lw, lipH, ld), wallMat);
      mesh.position.set(lx, top + lipH / 2, lz);
      mesh.castShadow = true;
      group.add(mesh);
    };
    lip(cx, cz - d / 2 + lipW / 2, w, lipW);
    lip(cx, cz + d / 2 - lipW / 2, w, lipW);
    lip(cx - w / 2 + lipW / 2, cz, lipW, d);
    lip(cx + w / 2 - lipW / 2, cz, lipW, d);
  };

  // West wall in two pieces, leaving the door gap.
  const westX = wingX - outer / 2 + wall / 2;
  const pieceD = (outer - doorGap) / 2;
  addWall(westX, wingZ - doorGap / 2 - pieceD / 2, wall, pieceD, height);
  addWall(westX, wingZ + doorGap / 2 + pieceD / 2, wall, pieceD, height);
  // The other three walls.
  addWall(wingX + outer / 2 - wall / 2, wingZ, wall, outer, height);
  addWall(wingX, wingZ - outer / 2 + wall / 2, outer, wall, height);
  addWall(wingX, wingZ + outer / 2 - wall / 2, outer, wall, height);

  // The ground floor and the landing at 30.02, both walkable.
  const innerW = outer - wall * 2;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.3, innerW), floorMat);
  slab.position.set(wingX, 0.35, wingZ);
  slab.receiveShadow = true;
  group.add(slab);
  const landing = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.3, innerW), floorMat);
  landing.position.set(wingX, landingY - 0.15, wingZ);
  landing.receiveShadow = true;
  group.add(landing);
  rooftops.push({ x: wingX, z: wingZ, w: innerW - 0.4, d: innerW - 0.4, y: landingY });
  rooftops.push({ x: wingX, z: wingZ, w: outer, d: outer, y: roofY });

  // The elevator: a shaft in the middle and a door you can see from outside.
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(4.4, landingY - 0.5, 4.4), floorMat);
  shaft.position.set(wingX, (landingY - 0.5) / 2 + 0.5, wingZ + 8);
  group.add(shaft);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.4, doorGap), doorMat);
  doorPanel.position.set(wingX - outer / 2 + wall / 2, 1.7, doorZ);
  group.add(doorPanel);

  // --- 2. block 87, mission 9: lobby 12 m, corridor 10.5 m, locker 1.24 m.
  const b87 = planToWorld(-79, 109);
  const b87W = 86; // plan length along Z -> world x
  const b87D = 26; // plan width along X -> world z
  const lobby = 12;
  const corridor = 10.5;
  const locker = 1.24;
  const b87H = 12;
  // A shell with an opening on the south face for the door.
  addWall(b87.x, b87.z - b87D / 2 + wall / 2, b87W, wall, b87H);
  addWall(b87.x - b87W / 2 + wall / 2, b87.z, wall, b87D, b87H);
  addWall(b87.x + b87W / 2 - wall / 2, b87.z, wall, b87D, b87H);
  addWall(b87.x - doorGap / 2 - (b87W - doorGap) / 4, b87.z + b87D / 2 - wall / 2, (b87W - doorGap) / 2, wall, b87H);
  addWall(b87.x + doorGap / 2 + (b87W - doorGap) / 4, b87.z + b87D / 2 - wall / 2, (b87W - doorGap) / 2, wall, b87H);
  const b87Floor = new THREE.Mesh(new THREE.BoxGeometry(b87W - wall * 2, 0.3, b87D - wall * 2), floorMat);
  b87Floor.position.set(b87.x, 0.35, b87.z);
  b87Floor.receiveShadow = true;
  group.add(b87Floor);
  // The lobby, the corridor off it, and the locker against the corridor wall.
  const lobbyWallZ = b87.z - b87D / 2 + wall + lobby;
  addWall(b87.x, lobbyWallZ, b87W - wall * 2, 0.4, b87H - 0.5, 0.5);
  const corridorX = b87.x - b87W / 2 + wall + 3;
  addWall(corridorX + 1.6, b87.z - b87D / 2 + wall + lobby + corridor / 2, 0.4, corridor, b87H - 0.5, 0.5);
  const lockerBox = new THREE.Mesh(new THREE.BoxGeometry(locker, 2.1, 0.7), doorMat);
  lockerBox.position.set(corridorX + 3.2, 1.55, b87.z - b87D / 2 + wall + lobby + corridor - 1);
  group.add(lockerBox);
  addRoof(b87.x, b87.z, b87W, b87D, b87H + 0.5);
  rooftops.push({ x: b87.x, z: b87.z, w: b87W, d: b87D, y: b87H + 0.5 });

  // --- 3. block 95, mission 12: the room with its bed, 0.98 m across.
  const b95 = planToWorld(-29, 64);
  const b95W = 39;
  const b95D = 22;
  const b95H = 10;
  addWall(b95.x, b95.z - b95D / 2 + wall / 2, b95W, wall, b95H);
  addWall(b95.x - b95W / 2 + wall / 2, b95.z, wall, b95D, b95H);
  addWall(b95.x + b95W / 2 - wall / 2, b95.z, wall, b95D, b95H);
  addWall(b95.x - doorGap / 2 - (b95W - doorGap) / 4, b95.z + b95D / 2 - wall / 2, (b95W - doorGap) / 2, wall, b95H);
  addWall(b95.x + doorGap / 2 + (b95W - doorGap) / 4, b95.z + b95D / 2 - wall / 2, (b95W - doorGap) / 2, wall, b95H);
  const b95Floor = new THREE.Mesh(new THREE.BoxGeometry(b95W - wall * 2, 0.3, b95D - wall * 2), floorMat);
  b95Floor.position.set(b95.x, 0.35, b95.z);
  b95Floor.receiveShadow = true;
  group.add(b95Floor);
  const bedMat = new THREE.MeshStandardMaterial({ color: BED, roughness: 0.9 });
  const bed = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.55, 2.0), bedMat);
  bed.position.set(b95.x, 0.78, b95.z);
  bed.castShadow = true;
  group.add(bed);
  addRoof(b95.x, b95.z, b95W, b95D, b95H + 0.5);
  rooftops.push({ x: b95.x, z: b95.z, w: b95W, d: b95D, y: b95H + 0.5 });

  scene.add(group);

  const spots: MissionSpots = {
    wingDoor: { x: westX - wall / 2, z: doorZ, y: 0.5 },
    wingLanding: { x: wingX, z: wingZ, y: landingY },
    wingRoof: { x: wingX, z: wingZ, y: roofY },
    block87Door: { x: b87.x, z: b87.z + b87D / 2, y: 0.5 },
    block87Lobby: { x: b87.x, z: b87.z + b87D / 2 - wall - lobby / 2, y: 0.5 },
    block95Door: { x: b95.x, z: b95.z + b95D / 2, y: 0.5 },
    block95Bed: { x: b95.x, z: b95.z, y: 0.78 },
  };
  return { group, colliders, rooftops, spots };
}
