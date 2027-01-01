import * as THREE from 'three';
import { makeStreetPropKit, type PropPlacement } from './streetProps';

/**
 * Street furniture for the plan's blocks.
 *
 * The Corniche has one frontage facing one way, so `buildStreetFurniture` can
 * place its props along +Z and be done. A block in the plan district has four
 * faces onto four different streets, and it is a plain box: without this the
 * player stands in an alley between two flat walls with nothing at their feet,
 * which is exactly what "the city looks unfinished" means.
 *
 * So the same props, the same sizes and the same materials as the Corniche -
 * the kit comes from `streetProps`, not from a second copy of the numbers - but
 * placed in each face's own frame: local +X runs along the face, local +Z comes
 * out of it. A face is dressed from its own seed, so a building's bins and
 * awnings never move between loads and two neighbours never get the same
 * arrangement.
 *
 * Ground props stay inside 1.2 m of the wall: a plan building is inset 1.4 m
 * from the edge of its plot, and the plot is 14 cm proud of the street. A bin
 * further out than that would hang over the kerb in mid-air, which is worse
 * than no bin.
 */

export interface FurnitureFace {
  /** Centre of the face, world metres. */
  x: number;
  z: number;
  /** How much frontage the face has, metres. */
  width: number;
  /** Facing, radians about Y. 0 means the face looks along +Z. */
  rotation: number;
  /** Height of the wall above the ground. */
  wallHeight: number;
  /** Surface the props stand on. */
  groundY: number;
  /** Deterministic seed for this face. */
  seed: number;
  /** The face with the door: its step goes at the middle. */
  door?: boolean;
}

export interface FurnitureRoof {
  x: number;
  z: number;
  w: number;
  d: number;
  /** Height of the wall above the ground; the roof surface is groundY + h. */
  h: number;
  groundY: number;
  seed: number;
}

export interface BlockFurnitureResult {
  group: THREE.Group;
  counts: Record<string, number>;
}

/** Small deterministic random, the same generator the Corniche furniture uses. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const AWNING_COLOURS = [0x8c3b2f, 0x2f5d4a, 0x2b4a72, 0xb08a4a, 0x6d4b6b, 0xa8503f];

export function buildBlockFurniture(options: {
  faces: FurnitureFace[];
  roofs: FurnitureRoof[];
}): BlockFurnitureResult {
  const group = new THREE.Group();
  group.name = 'kta-block-furniture';

  const awnings: PropPlacement[] = [];
  const acs: PropPlacement[] = [];
  const dishes: PropPlacement[] = [];
  const bins: PropPlacement[] = [];
  const pots: PropPlacement[] = [];
  const steps: PropPlacement[] = [];
  const tanks: PropPlacement[] = [];
  const stairHeads: PropPlacement[] = [];
  const roofDishes: PropPlacement[] = [];

  // A point in a face's own frame: along the face, and out of it.
  const onFace = (face: FurnitureFace, along: number, out: number, y: number) => {
    const c = Math.cos(face.rotation);
    const s = Math.sin(face.rotation);
    return new THREE.Vector3(face.x + along * c + out * s, y, face.z - along * s + out * c);
  };

  options.faces.forEach((face) => {
    if (face.width < 4) return;
    const rand = rng(face.seed * 2654435761);
    const half = face.width / 2;
    // Props keep clear of the two ends of the face, where the corner is.
    const usable = Math.max(0.5, face.width - 2.2);
    const along = () => (rand() - 0.5) * usable;

    // Awning over the shopfront band, which is 2.6 m tall at most.
    if (rand() < 0.66) {
      const width = Math.min(3.6, face.width * 0.5);
      awnings.push({
        position: onFace(face, along(), 0.75, face.groundY + 3.05),
        rotationY: face.rotation,
        colour: AWNING_COLOURS[Math.floor(rand() * AWNING_COLOURS.length)],
        scale: width / 3.6,
      });
    }

    // Air conditioners on the upper wall, one to three, never evenly spaced.
    const floors = Math.max(1, Math.floor((face.wallHeight - 3.4) / 3.0));
    const acCount = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < acCount; i += 1) {
      const floor = Math.floor(rand() * Math.max(1, floors));
      const y = face.groundY + 4.4 + floor * 3.0;
      if (y > face.groundY + face.wallHeight - 0.8) continue;
      acs.push({ position: onFace(face, along(), 0.28, y), rotationY: face.rotation });
    }

    // A satellite dish bolted to the wall.
    if (rand() < 0.42) {
      const y = face.groundY + Math.min(face.wallHeight - 1.2, 6.4 + rand() * 2.4);
      dishes.push({ position: onFace(face, along(), 0.34, y), rotationY: face.rotation + (rand() - 0.5) * 0.9 });
    }

    // Bin at one end of the frontage, pot at the other.
    bins.push({ position: onFace(face, -half + 1.0, 0.95, face.groundY + 0.42), rotationY: face.rotation + rand() * Math.PI });
    if (rand() < 0.6) {
      pots.push({
        position: onFace(face, half - 0.9, 0.85, face.groundY + 0.3),
        rotationY: face.rotation,
        scale: 0.8 + rand() * 0.5,
      });
    }

    // A step at the door, on the face that has one.
    if (face.door) {
      steps.push({ position: onFace(face, 0, 0.5, face.groundY + 0.08), rotationY: face.rotation });
    }
  });

  options.roofs.forEach((roof) => {
    const rand = rng(roof.seed * 40503 + 977);
    const roofY = roof.groundY + roof.h;
    const roll = rand();
    const px = (r: number) => roof.x + (r - 0.5) * Math.max(0.5, roof.w - 2.6);
    const pz = (r: number) => roof.z + (r - 0.5) * Math.max(0.5, roof.d - 2.6);
    if (roll < 0.5) {
      tanks.push({ position: new THREE.Vector3(px(rand()), roofY + 1.1, pz(rand())), rotationY: rand() * Math.PI, scale: 0.85 + rand() * 0.4 });
    }
    if (roll > 0.22) {
      stairHeads.push({ position: new THREE.Vector3(px(rand()), roofY + 1.3, pz(rand())), rotationY: 0, scale: 0.9 + rand() * 0.3 });
    }
    if (roll > 0.62) {
      roofDishes.push({ position: new THREE.Vector3(px(rand()), roofY + 1.6, pz(rand())), rotationY: rand() * Math.PI });
    }
  });

  const kit = makeStreetPropKit();
  const add = (
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    placements: PropPlacement[],
    tintPerInstance = false,
  ) => {
    if (!placements.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    placements.forEach((p, i) => {
      quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rotationY);
      const s = p.scale ?? 1;
      scale.set(s, s, s);
      matrix.compose(p.position, quat, scale);
      mesh.setMatrixAt(i, matrix);
      if (tintPerInstance && p.colour !== undefined) {
        colour.setHex(p.colour);
        mesh.setColorAt(i, colour);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  };

  add('block-awning', kit.geos.awning, kit.mats.fabric, awnings, true);
  add('block-ac', kit.geos.ac, kit.mats.metal, acs);
  add('block-dish', kit.geos.dish, kit.mats.metal, dishes);
  add('block-bin', kit.geos.bin, kit.mats.plastic, bins);
  add('block-pot', kit.geos.pot, kit.mats.terracotta, pots);
  add('block-step', kit.geos.step, kit.mats.concrete, steps);
  add('block-tank', kit.geos.tank, kit.mats.plastic, tanks);
  add('block-stairhead', kit.geos.stairHead, kit.mats.concrete, stairHeads);
  add('block-roofdish', kit.geos.roofDish, kit.mats.metal, roofDishes);

  return {
    group,
    counts: {
      faces: options.faces.length,
      awnings: awnings.length,
      ac: acs.length,
      dishes: dishes.length,
      bins: bins.length,
      pots: pots.length,
      steps: steps.length,
      tanks: tanks.length,
      stairHeads: stairHeads.length,
      roofDishes: roofDishes.length,
    },
  };
}
