import * as THREE from 'three';
import type { BuildingSlot } from './layout';

/**
 * Street furniture for the Corniche frontage.
 *
 * A low-poly street reads as a street because of what is at ground level, not
 * because of the buildings: an awning over a shop, an air conditioner dripping
 * on the pavement, a dish bolted to a balcony, a bin, a plant, a step up to a
 * door. None of it is detailed and all of it is placed the same way, from the
 * building slots, with a seeded random so a plot always gets the same props.
 *
 * Everything here is instanced: one InstancedMesh per kind, so a frontage of
 * twenty buildings costs six draw calls for furniture rather than two hundred.
 */

export interface StreetFurnitureOptions {
  /**
   * The building slots. `frontZ` is the building's own front face in world Z;
   * without it the slot's nominal depth is used, which puts props inside any
   * building whose mesh is shallower than its plot.
   *
   * `builtHeight` is the height the building on this slot actually came out at,
   * not the plot's nominal height. A rooftop prop has to stand on the roof that
   * is there: the layout asks for 16.75 m and the imported models come back at
   * 13.1 to 13.7 m, so a prop placed at the nominal height hangs three to four
   * metres above the parapet, in clear sky.
   */
  slots: Array<BuildingSlot & { frontZ?: number; builtHeight?: number }>;
  /** Height of the surface the street sits on. Default 0.2. */
  groundY?: number;
  /** Which way the frontage faces in radians. Default 0 (front towards +Z). */
  rotation?: number;
}

export interface StreetFurnitureResult {
  group: THREE.Group;
  counts: Record<string, number>;
}

/** Small deterministic random, so a plot's props never move between loads. */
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

export interface PropPlacement {
  position: THREE.Vector3;
  rotationY: number;
  colour?: number;
  scale?: number;
}

/**
 * The props themselves: one geometry and one material per kind, shared by the
 * Corniche frontage and by the plan district's blocks so the two can never
 * drift into different looks. Dimensions are the Corniche's own.
 */
export interface StreetPropKit {
  geos: {
    awning: THREE.BufferGeometry;
    ac: THREE.BufferGeometry;
    dish: THREE.BufferGeometry;
    bin: THREE.BufferGeometry;
    pot: THREE.BufferGeometry;
    step: THREE.BufferGeometry;
    tank: THREE.BufferGeometry;
    stairHead: THREE.BufferGeometry;
    roofDish: THREE.BufferGeometry;
  };
  mats: {
    fabric: THREE.Material;
    metal: THREE.Material;
    plastic: THREE.Material;
    terracotta: THREE.Material;
    concrete: THREE.Material;
  };
}

export function makeStreetPropKit(): StreetPropKit {
  // An awning is a shallow sloped box; the slope is baked into the geometry.
  const awning = new THREE.BoxGeometry(3.6, 0.08, 1.5);
  awning.rotateX(-0.22);
  return {
    geos: {
      awning,
      ac: new THREE.BoxGeometry(0.72, 0.5, 0.34),
      dish: new THREE.CylinderGeometry(0.42, 0.42, 0.08, 10),
      bin: new THREE.CylinderGeometry(0.28, 0.24, 0.84, 8),
      pot: new THREE.CylinderGeometry(0.3, 0.22, 0.6, 8),
      step: new THREE.BoxGeometry(1.9, 0.16, 0.9),
      tank: new THREE.CylinderGeometry(0.85, 0.85, 2.0, 10),
      stairHead: new THREE.BoxGeometry(3.0, 2.6, 2.4),
      roofDish: new THREE.CylinderGeometry(0.7, 0.7, 0.1, 12),
    },
    mats: {
      fabric: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide }),
      metal: new THREE.MeshStandardMaterial({ color: 0x9a9c98, roughness: 0.6, metalness: 0.35 }),
      plastic: new THREE.MeshStandardMaterial({ color: 0x3a3f3a, roughness: 0.8 }),
      terracotta: new THREE.MeshStandardMaterial({ color: 0xa4613f, roughness: 0.85 }),
      concrete: new THREE.MeshStandardMaterial({ color: 0xb9b3a4, roughness: 0.9 }),
    },
  };
}

export function buildStreetFurniture(options: StreetFurnitureOptions): StreetFurnitureResult {
  const groundY = options.groundY ?? 0.2;
  const group = new THREE.Group();
  group.name = 'kta-street-furniture';

  // A slot with no built height has no roof to stand on - its building failed to
  // place - so it gets no rooftop props at all. The nominal plot height is not a
  // fallback: standing a tank on it is what put a stair head in the sky over an
  // empty plot. Say so rather than do it quietly: this is a call site that
  // forgot to pass the placed heights, not a design decision.
  const noBuiltHeight = options.slots.filter((s) => s.builtHeight === undefined).length;
  if (noBuiltHeight > 0) {
    console.warn(
      `[new-city] street furniture: ${noBuiltHeight} of ${options.slots.length} slots have no built height, so their rooftop props are skipped`,
    );
  }

  const tanks: PropPlacement[] = [];
  const stairHeads: PropPlacement[] = [];
  const roofDishes: PropPlacement[] = [];
  const awnings: PropPlacement[] = [];
  const acs: PropPlacement[] = [];
  const dishes: PropPlacement[] = [];
  const bins: PropPlacement[] = [];
  const pots: PropPlacement[] = [];
  const steps: PropPlacement[] = [];

  options.slots.forEach((slot, index) => {
    const rand = rng(1013 + index * 7919);
    const front = slot.frontZ ?? slot.z + slot.d / 2; // the face on the street
    const halfWidth = slot.w / 2;

    // Awning over the shopfront: most buildings have one, some do not.
    if (rand() < 0.72) {
      const width = Math.min(3.6, slot.w * 0.55);
      awnings.push({
        position: new THREE.Vector3(slot.x + (rand() - 0.5) * (slot.w - width - 1), groundY + 3.1, front + 0.75),
        rotationY: 0,
        colour: AWNING_COLOURS[Math.floor(rand() * AWNING_COLOURS.length)],
        scale: width / 3.6,
      });
    }

    // Air conditioners: one to three on the upper wall, never evenly spaced.
    const acCount = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < acCount; i += 1) {
      const y = groundY + 4.6 + Math.floor(rand() * 3) * 3.05;
      acs.push({
        position: new THREE.Vector3(slot.x + (rand() - 0.5) * (slot.w - 1.2), y, front + 0.28),
        rotationY: 0,
      });
    }

    // A dish, bolted to a balcony rail.
    if (rand() < 0.45) {
      dishes.push({
        position: new THREE.Vector3(slot.x + (rand() - 0.5) * (slot.w - 1.6), groundY + 7.2 + rand() * 2, front + 0.5),
        rotationY: (rand() - 0.5) * 0.9,
      });
    }

    // Bin and pot on the pavement, clear of the doorway.
    bins.push({
      position: new THREE.Vector3(slot.x + halfWidth - 1.1, groundY + 0.42, front + 1.5),
      rotationY: rand() * Math.PI,
    });
    if (rand() < 0.6) {
      pots.push({
        position: new THREE.Vector3(slot.x - halfWidth + 1.0, groundY + 0.3, front + 1.2),
        rotationY: 0,
        scale: 0.8 + rand() * 0.5,
      });
    }

    // Rooftop silhouette. At night the eye reads the roofline against the sky
    // long before it reads a facade, so every plot gets something standing above
    // its parapet: a tank, a stair head, a dish on a pole.
    // A prop only ever stands on a roof that exists. A slot whose building
    // failed to place has no built height, and falling back to the nominal plot
    // height stood its tank, stair head and dish three or four metres above an
    // empty plot, in clear sky. A missing water tank is invisible; a water tank
    // in the sky is the first thing the player sees from the Corniche.
    const roofY = slot.builtHeight === undefined ? null : groundY + slot.builtHeight;
    const roll = rand();
    if (roofY !== null && roll < 0.55) {
      tanks.push({
        position: new THREE.Vector3(slot.x + (rand() - 0.5) * (slot.w - 2.5), roofY + 1.1, slot.z - slot.d * 0.2),
        rotationY: rand() * Math.PI,
        scale: 0.85 + rand() * 0.4,
      });
    }
    if (roofY !== null && roll > 0.25) {
      stairHeads.push({
        position: new THREE.Vector3(slot.x + (rand() - 0.5) * (slot.w - 4), roofY + 1.5, slot.z - slot.d * 0.25),
        rotationY: 0,
        scale: 0.9 + rand() * 0.35,
      });
    }
    if (roofY !== null && roll > 0.6) {
      roofDishes.push({
        position: new THREE.Vector3(slot.x + (rand() - 0.5) * (slot.w - 2), roofY + 1.8, slot.z - slot.d * 0.1),
        rotationY: rand() * Math.PI,
      });
    }

    // A step at the door.
    steps.push({
      position: new THREE.Vector3(slot.x, groundY + 0.08, front + 0.55),
      rotationY: 0,
    });
  });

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

  const kit = makeStreetPropKit();
  add('props-awning', kit.geos.awning, kit.mats.fabric, awnings, true);
  add('props-ac', kit.geos.ac, kit.mats.metal, acs);
  add('props-dish', kit.geos.dish, kit.mats.metal, dishes);
  add('props-bin', kit.geos.bin, kit.mats.plastic, bins);
  add('props-pot', kit.geos.pot, kit.mats.terracotta, pots);
  add('props-step', kit.geos.step, kit.mats.concrete, steps);
  // Rooftop silhouette: dark against the sky, lit on the near side by the street.
  add('props-tank', kit.geos.tank, kit.mats.plastic, tanks);
  add('props-stairhead', kit.geos.stairHead, kit.mats.concrete, stairHeads);
  add('props-roofdish', kit.geos.roofDish, kit.mats.metal, roofDishes);

  const counts: Record<string, number> = {
    awnings: awnings.length,
    ac: acs.length,
    dishes: dishes.length,
    bins: bins.length,
    pots: pots.length,
    steps: steps.length,
    tanks: tanks.length,
    stairHeads: stairHeads.length,
    roofDishes: roofDishes.length,
  };
  return { group, counts };
}
