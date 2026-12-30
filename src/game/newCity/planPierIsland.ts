import * as THREE from 'three';
import { PLAN_DOME, PLAN_ISLAND, PLAN_PIER } from '../planFrame';
import { registerSurfaceRect } from '../city';
import type { BuildingCollider } from '../city';

/**
 * The pier and the island, section 8 of the plan.
 *
 * The pier is the plan's own: 11 m wide, 258 m long, from the waterline at x 186
 * to the island's near edge at x 444, on the axis at z 130.5 (plan X -1).
 * The island is 189 m out by 314 m along, from x 444 to 633 and z -29.5 to 284.5,
 * with the dome's octagon, 51 m across, at (517, 131.5).
 *
 * The wing under the dome is the mission-11 tower: the plan puts its lift at
 * 30.02 m and its roof at 32.8 m, so the block below is 32.4 m and the dome's
 * first ring sits on it. That is the only tall thing in the city, on purpose.
 */

const DECK = 0x9a9384;
const RAIL = 0x6b6459;
const ISLAND_GROUND = 0xecc37f;
const DOME = 0x076d80;
const WING = 0xead7bc;

export interface PlanPierIslandResult {
  group: THREE.Group;
  colliders: BuildingCollider[];
}

export function buildPlanPierIsland(scene: THREE.Scene): PlanPierIslandResult {
  const group = new THREE.Group();
  group.name = 'plan-pier-island';
  const colliders: BuildingCollider[] = [];

  // --- the pier: a deck you can walk, with a rail on each side.
  const deckLength = PLAN_PIER.tipX - PLAN_PIER.rootX;
  const deckCentreX = (PLAN_PIER.rootX + PLAN_PIER.tipX) / 2;
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(deckLength, 0.5, PLAN_PIER.width),
    new THREE.MeshStandardMaterial({ color: DECK, roughness: 0.9 }),
  );
  deck.position.set(deckCentreX, 0.3, PLAN_PIER.centreZ);
  deck.receiveShadow = true;
  group.add(deck);

  const railMat = new THREE.MeshStandardMaterial({ color: RAIL, roughness: 0.7 });
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(deckLength, 0.9, 0.25), railMat);
    rail.position.set(deckCentreX, 0.95, PLAN_PIER.centreZ + side * (PLAN_PIER.width / 2 - 0.15));
    rail.castShadow = true;
    group.add(rail);
  }
  // Pilings, every 24 m, so the deck reads as standing in water.
  const pilingGeo = new THREE.BoxGeometry(1.1, 3.4, 1.1);
  const pilingMat = new THREE.MeshStandardMaterial({ color: RAIL, roughness: 0.85 });
  for (let x = PLAN_PIER.rootX + 12; x < PLAN_PIER.tipX; x += 24) {
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(pilingGeo, pilingMat);
      p.position.set(x, -1.5, PLAN_PIER.centreZ + side * (PLAN_PIER.width / 2 - 0.8));
      group.add(p);
    }
  }

  // --- the island: one slab, 189 m out by 314 m along.
  const islandW = PLAN_ISLAND.maxX - PLAN_ISLAND.minX;
  const islandD = PLAN_ISLAND.maxZ - PLAN_ISLAND.minZ;
  const island = new THREE.Mesh(
    new THREE.BoxGeometry(islandW, 0.6, islandD),
    new THREE.MeshStandardMaterial({ color: ISLAND_GROUND, roughness: 0.95 }),
  );
  island.position.set((PLAN_ISLAND.minX + PLAN_ISLAND.maxX) / 2, 0.2, (PLAN_ISLAND.minZ + PLAN_ISLAND.maxZ) / 2);
  island.receiveShadow = true;
  group.add(island);
  // The slab's top is what the eye sees, so it is what the feet stand on: the
  // island was drawn at 0.5 and the player walked at 0.02, ankle-deep in it.
  registerSurfaceRect({
    minX: PLAN_ISLAND.minX, maxX: PLAN_ISLAND.maxX,
    minZ: PLAN_ISLAND.minZ, maxZ: PLAN_ISLAND.maxZ,
    y: 0.5,
  });

  // --- the wing: mission 11's tower, roof at 32.8 m, the dome as its crown.
  const wingW = 46;
  const wingD = 46;
  const wingH = 32.4;
  const wing = new THREE.Mesh(
    new THREE.BoxGeometry(wingW, wingH, wingD),
    new THREE.MeshStandardMaterial({ color: WING, roughness: 0.85 }),
  );
  wing.position.set(PLAN_DOME.x, wingH / 2 + 0.5, PLAN_DOME.z);
  wing.castShadow = true;
  wing.receiveShadow = true;
  group.add(wing);
  // No collider for the wing block: the mission-11 shell in
  // planMissionInteriors.ts is hollow and carries its own walls. A solid box
  // here would bury the interior the plan's lift has to open into.

  // The dome: eight sides, 51 m across, sitting on the roof.
  const dome = new THREE.Mesh(
    new THREE.CylinderGeometry(PLAN_DOME.diameter / 2, PLAN_DOME.diameter / 2, 7, PLAN_DOME.sides),
    new THREE.MeshStandardMaterial({ color: DOME, roughness: 0.55 }),
  );
  dome.position.set(PLAN_DOME.x, wingH + 3.5, PLAN_DOME.z);
  dome.castShadow = true;
  group.add(dome);

  // A few small houses on the island, from section 8's "small residential
  // buildings with terracotta roofs", kept off the wing and off the walk from
  // the pier's landing to the wing door: one sat at (470, 130) on that line and
  // stopped the player 30 m short of the tower.
  const houseMat = new THREE.MeshStandardMaterial({ color: WING, roughness: 0.88 });
  const houseRoofMat = new THREE.MeshStandardMaterial({ color: 0xe8b37b, roughness: 0.85 });
  const houses: Array<[number, number, number, number]> = [
    [480, 60, 14, 11], [480, 205, 12, 12], [560, 60, 15, 12], [600, 100, 12, 10],
    [600, 200, 13, 11], [560, 235, 12, 12], [470, 190, 10, 9], [610, 160, 11, 10],
  ];
  for (const [hx, hz, hw, hd] of houses) {
    const h = 6;
    const body = new THREE.Mesh(new THREE.BoxGeometry(hw, h, hd), houseMat);
    body.position.set(hx, h / 2 + 0.5, hz);
    body.castShadow = true;
    group.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.6, 0.5, hd + 0.6), houseRoofMat);
    roof.position.set(hx, h + 0.75, hz);
    group.add(roof);
    colliders.push({ x: hx, z: hz, w: hw, d: hd, h });
  }

  scene.add(group);
  return { group, colliders };
}
