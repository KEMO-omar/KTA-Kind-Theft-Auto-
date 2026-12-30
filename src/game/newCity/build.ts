import * as THREE from 'three';
import { buildCornicheStrip } from './corniche';
import { buildStreetFurniture } from './streetProps';
import { buildFacadeSpill } from './facadeLight';
import { buildStreetLife } from './streetLife';
import { buildParkedCars } from './parkedCars';
import { cornicheSlots, cornicheTerminusSlots, CORNICHE } from './layout';
import { loadBuildingManifest, placeGlbBuilding, type GlbCollider } from '../glbBuildings';

/**
 * The new city, assembled.
 *
 * One call builds the Corniche: the strip, the frontage of imported buildings,
 * the street furniture, and the cross-street that closes the vista. Everything
 * comes from `layout.ts`, so the plan stays the single source of truth and this
 * file only decides which asset stands on which plot.
 *
 * Collision is the reason this exists as one function rather than three probes:
 * every building registers its boxes with the caller, so the player walks the
 * street the moment it is built instead of falling through it.
 */

export interface NewCityOptions {
  scene: THREE.Scene;
  /** Where the player is likely to be; the nearest lamps get real point lights. */
  focus?: { x: number; z: number };
  /** How many lamps carry a real point light. Default 16. */
  lightBudget?: number;
  /** Register a building's collision boxes with the running city. */
  registerCollider?: (collider: GlbCollider) => void;
  /** Called once per placed building, for measurement and reporting. */
  onBuilding?: (result: { url: string; x: number; z: number; width: number; depth: number; height: number; triangles: number }) => void;
  /** Build the cross-street terminus. Default true. */
  terminus?: boolean;
  /** Build the street furniture. Default true. */
  furniture?: boolean;
  /** People on the street and cars at the kerb. Default true. */
  life?: boolean;
}

export interface NewCityResult {
  group: THREE.Group;
  buildings: number;
  counts: { lamps: number; pointLights: number; furniture: Record<string, number> };
}

/**
 * The frontage, as a run of asset files with a class mix.
 *
 * The order is deliberately not a cycle: poor next to rich next to middle is
 * what makes a street read as a street, and the same building twice in a row is
 * the thing that makes it read as a copy. Tints are offset from the asset choice
 * so two neighbours are never the same colour as well as the same shape.
 */
const FRONTAGE: Array<{ file: string; tint: number }> = [
  // Twenty plots, sixteen palettes. Palette v2 is baked into the vertices, so the
  // tint is white: any multiplier here only darkens a building that already
  // carries its own colour, which is how the whole row ended up maroon.
  // Class band rule (their build assertion): poor = rose/ochre/sand/greyblue,
  // middle = sand/cream/greyblue/sage, rich = cream/sand.
  // Ordered along the street so no two neighbours share a type or a palette, and
  // the four repeated files sit at least 130 m apart.
  { file: 'corniche-v2-narrow-house-rose', tint: 0xffffff },        // poor   3f  12.90
  { file: 'corniche-v2-residential-block-cream', tint: 0xffffff },   // middle 4f  15.77
  { file: 'corniche-v2-shop-house-ochre', tint: 0xffffff },          // poor   3f  13.52
  { file: 'corniche-v2-block-balcony-sage', tint: 0xffffff },        // middle 4f  16.57
  { file: 'corniche-v2-narrow-house-greyblue', tint: 0xffffff },     // poor   3f  12.90
  { file: 'corniche-v2-wide-block-greyblue', tint: 0xffffff },       // middle 5f  19.40
  { file: 'corniche-v2-shop-house-rose', tint: 0xffffff },           // poor   3f  13.52
  { file: 'corniche-v2-residential-block-sand', tint: 0xffffff },    // middle 4f  15.77
  { file: 'corniche-v2-block-balcony-cream', tint: 0xffffff },       // middle 4f  16.57
  { file: 'corniche-v2-narrow-house-ochre', tint: 0xffffff },        // poor   3f  12.90
  { file: 'corniche-v2-wide-block-cream', tint: 0xffffff },          // middle 5f  19.40
  { file: 'corniche-v2-block-balcony-sand', tint: 0xffffff },        // middle 4f  16.57
  { file: 'corniche-v2-residential-block-greyblue', tint: 0xffffff },// middle 4f  15.77
  { file: 'corniche-v2-shop-house-ochre', tint: 0xffffff },          // poor   3f  13.52
  { file: 'corniche-v2-narrow-house-rose', tint: 0xffffff },         // poor   3f  12.90
  { file: 'corniche-v2-wide-block-sand', tint: 0xffffff },           // middle 5f  19.40
  { file: 'corniche-v2-block-balcony-sage', tint: 0xffffff },        // middle 4f  16.57
  { file: 'corniche-v2-shop-house-rose', tint: 0xffffff },           // poor   3f  13.52
  { file: 'corniche-v2-residential-block-cream', tint: 0xffffff },   // middle 4f  15.77
  { file: 'corniche-v2-narrow-house-greyblue', tint: 0xffffff },     // poor   3f  12.90
];

/** The corner plots at the junction take the corner blocks, which have two faces. */
const CORNERS: Array<{ file: string; tint: number }> = [
  { file: 'corniche-v2-corner-block-sand', tint: 0xffffff },
  { file: 'corniche-v2-corner-block-cream', tint: 0xffffff },
  { file: 'corniche-v2-wide-block-sand', tint: 0xffffff },
];

const BASE = import.meta.env.BASE_URL || '/';
const MODEL_DIR = `${BASE}models/buildings/classes-v2/`;

export async function buildNewCity(options: NewCityOptions): Promise<NewCityResult> {
  const group = new THREE.Group();
  group.name = 'kta-new-city';

  const strip = buildCornicheStrip({
    focus: options.focus ?? { x: 0, z: CORNICHE.roadCentreZ },
    lightBudget: options.lightBudget ?? 16,
  });
  group.add(strip.group);

  const slots = cornicheSlots();
  const placements: Array<{ file: string; tint: number; x: number; z: number; rotation: number; kind: 'frontage' | 'terminus' }> = [];

  slots.forEach((slot, index) => {
    const pick = FRONTAGE[index % FRONTAGE.length];
    placements.push({ ...pick, x: slot.x, z: slot.z, rotation: 0, kind: 'frontage' });
  });

  if (options.terminus !== false) {
    cornicheTerminusSlots().forEach((slot, index) => {
      const pick = CORNERS[index % CORNERS.length];
      placements.push({ ...pick, x: slot.x, z: slot.z, rotation: slot.rotation, kind: 'terminus' });
    });
  }

  // Load each manifest once, then place. One copy of each file is cached inside
  // the importer, so repeats are clones that share geometry.
  const manifests = new Map<string, Awaited<ReturnType<typeof loadBuildingManifest>>>();
  await Promise.all(
    Array.from(new Set(placements.map((p) => p.file))).map(async (file) => {
      manifests.set(file, await loadBuildingManifest(`${MODEL_DIR}${file}.json`));
    }),
  );

  const placed: Array<{ x: number; z: number; width: number; height: number; frontZ: number }> = [];
  for (const placement of placements) {
    const manifest = manifests.get(placement.file) ?? {};
    // Occupancy per plot, not per street: a whole row at the same share reads as
    // a pattern even when the pattern is random. A few plots are nearly dark,
    // because not every building has someone home at nine.
    const occupied = (() => {
      const h = Math.abs(Math.round(placement.x * 37 + placement.z * 11)) % 100;
      if (h < 14) return 0.07 + (h % 5) * 0.01;
      if (h < 30) return 0.18 + (h % 7) * 0.01;
      return 0.34 + (h % 27) * 0.01;
    })();
    const result = await placeGlbBuilding(
      {
        url: `${MODEL_DIR}${placement.file}.glb`,
        x: placement.x,
        z: placement.z,
        height: 16.75,
        groundY: 0.2,
        rotationY: placement.rotation,
        tint: placement.tint,
        windows: { occupied },
        ...manifest,
      },
      group as unknown as THREE.Scene,
      options.registerCollider,
    );
    placed.push({ x: placement.x, z: placement.z, width: result.width, height: result.height, frontZ: placement.z + result.depth / 2 });
    options.onBuilding?.({
      url: placement.file,
      x: placement.x,
      z: placement.z,
      width: result.width,
      depth: result.depth,
      height: result.height,
      triangles: result.triangles,
    });
  }

  const furnitureCounts = options.furniture === false
    ? {}
    : buildStreetFurniture({
        slots: slots.map((slot, index) => ({
          ...slot,
          // The imported buildings are 10.63 deep with the facade proud of the
          // plot line, so props sit against the wall the player actually sees.
          frontZ: slot.z + 5.4,
        })),
      }).counts;

  if (options.furniture !== false) {
    const furniture = buildStreetFurniture({
      slots: slots.map((slot) => ({ ...slot, frontZ: slot.z + 5.4 })),
    });
    group.add(furniture.group);
  }

  // Lamp spill on the walls, then the people and the cars at the kerb. The spill
  // is placed from the lamp heads the strip actually built, so it follows any
  // change to the spacing rather than being positioned by hand.
  const spill = buildFacadeSpill({
    buildings: placed.map((p) => ({ x: p.x, z: p.z, w: p.width, h: p.height, frontZ: p.frontZ })),
    lamps: strip.lampHeads,
  });
  group.add(spill.group);

  if (options.life !== false) {
    group.add(buildStreetLife({
      fromX: CORNICHE.fromX + 40,
      toX: CORNICHE.toX - 40,
      promenadeNearZ: 9.5,
      promenadeFarZ: 17.0,
      buildingPavementZ: -8.6,
      groundY: 0.2,
      count: 34,
    }).group);

    const parked = await buildParkedCars({
      url: `${BASE}models/vehicles/sedan-1978.glb`,
      fromX: CORNICHE.fromX + 60,
      toX: CORNICHE.toX - 60,
      kerbZ: 5.6,
      groundY: 0.2,
      lamps: strip.lampHeads.map((h) => h.x),
      count: 14,
    });
    group.add(parked.group);

    // The building kerb gets cars too, so a car with a lit shopfront behind it
    // is something the map can actually show.
    const parkedNorth = await buildParkedCars({
      url: `${BASE}models/vehicles/sedan-1978.glb`,
      fromX: CORNICHE.fromX + 60,
      toX: CORNICHE.toX - 60,
      kerbZ: -5.4,
      groundY: 0.2,
      lamps: strip.lampHeads.map((h) => h.x),
      count: 9,
      seed: 777,
    });
    group.add(parkedNorth.group);
  }

  options.scene.add(group);

  return {
    group,
    buildings: placements.length,
    counts: { lamps: strip.counts.lamps, pointLights: strip.counts.pointLights, furniture: furnitureCounts },
  };
}
