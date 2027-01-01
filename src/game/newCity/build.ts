import * as THREE from 'three';
import { buildCornicheStrip } from './corniche';
import { buildStreetFurniture } from './streetProps';
import { buildFacadeSpill } from './facadeLight';
import { buildParkedCars, type ParkedCarPlacement } from './parkedCars';
import { cornicheSlots, cornicheTerminusSlots, CORNICHE } from './layout';
import { loadBuildingManifest, placeGlbBuilding, prefetchGlbBuilding, type GlbCollider } from '../glbBuildings';
import { maybeYield } from '../cooperative';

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
  /** How many buildings the district plans to place, once that is known. */
  onPlanned?: (count: number) => void;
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
  /** Every lamp head on the strip, in the group's own space. */
  lampHeads: THREE.Vector3[];
  group: THREE.Group;
  buildings: number;
  /** Kerbside cars, in the district's own frame; the engine places them in the world. */
  parkedCars: ParkedCarPlacement[];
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

  // [new-city] The cross street: road, kerbs and pavements from the Corniche
  // road line out to the old town's west edge (new-frame z -110 is world x
  // -150). Same surface heights as the Corniche strip, so it reads as the same
  // street rather than a strip of tarmac laid on grass.
  {
    const roadMatC = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.95 });
    const paveMatC = new THREE.MeshStandardMaterial({ color: 0x8d8f93, roughness: 0.92 });
    const kerbMatC = new THREE.MeshStandardMaterial({ color: 0xb9b6ad, roughness: 0.85 });
    // New asphalt stops at new-frame z -86 = world x -174, where the old
    // town's own carriageway begins, so the two roads meet without either one
    // being laid over the other.
    const fromZ = -86;
    const toZ = -6;
    const len = toZ - fromZ;
    const midZ = (fromZ + toZ) / 2;
    const road = new THREE.Mesh(new THREE.BoxGeometry(14, 0.1, len), roadMatC);
    road.position.set(0, 0.05, midZ);
    road.receiveShadow = true;
    group.add(road);
    [-1, 1].forEach((side) => {
      const pave = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.2, len), paveMatC);
      pave.position.set(side * 8.7, 0.1, midZ);
      pave.receiveShadow = true;
      group.add(pave);
      const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, len), kerbMatC);
      kerb.position.set(side * 7.0, 0.11, midZ);
      group.add(kerb);
    });
  }

  // [plan] The street used to end in a seawall and two end walls, because it
  // was a waterfront: the seawall ran the water side and a wall closed each end
  // of the run so nobody reached the edge of the ground. The plan puts land on
  // the water side and the city continues past both ends, so all three are
  // gone, meshes and colliders together. Their colliders were registered here
  // and read only by resolveBuildingCollision - police and pedestrians bound
  // themselves with CITY_BOUNDS - so nothing else depended on them. Left in,
  // they would have been an invisible wall at x -279.4 and two more at z +/-447
  // with open ground in front of them, which is a worse bug than a missing wall
  // because you cannot see it.

  // [new-city] The cross street back to the old town goes at new-frame x = 0,
  // which under the world transform is world z = 0 - the old town's own road
  // line. The plot that sits on it becomes street instead of a building, so the
  // junction is a real gap in the frontage rather than a hole in a wall.
  const JUNCTION_HALF = 8;
  const slots = cornicheSlots().filter(
    (slot) => slot.x + slot.w / 2 < -JUNCTION_HALF || slot.x - slot.w / 2 > JUNCTION_HALF,
  );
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

  // The plan, before any of it is placed, so the loading cover can show a real
  // count while the district arrives instead of a bar with nothing behind it.
  options.onPlanned?.(placements.length);

  // Load each manifest once, then place. One copy of each file is cached inside
  // the importer, so repeats are clones that share geometry.
  const manifests = new Map<string, Awaited<ReturnType<typeof loadBuildingManifest>>>();
  // A missing manifest is a bug worth shouting about, but it is not a reason to
  // lose the whole district: log it and place that plot with what we have.
  await Promise.all(
    Array.from(new Set(placements.map((p) => p.file))).map(async (file) => {
      try {
        manifests.set(file, await loadBuildingManifest(`${MODEL_DIR}${file}.json`));
      } catch (err) {
        console.error(`[new-city] manifest missing: ${MODEL_DIR}${file}.json`, err);
      }
    }),
  );

  // Fire every building's download at once. Placement below still awaits each
  // file in authored order, so the buildings appear in the same order they
  // always did, but the fourteen requests stop queueing behind one another and
  // the window that gates first paint collapses toward the slowest single file.
  for (const file of new Set(placements.map((p) => p.file))) {
    prefetchGlbBuilding(`${MODEL_DIR}${file}.glb`);
  }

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
    let result: Awaited<ReturnType<typeof placeGlbBuilding>>;
    try {
      result = await placeGlbBuilding(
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
    } catch (err) {
      console.error(`[new-city] building failed, plot left empty: ${placement.file} at ${placement.x},${placement.z}`, err);
      continue;
    }
    // Placing one building is hundreds of milliseconds of synchronous work:
    // cloning the scene, lighting its windows, detaching its LOD levels and
    // registering its colliders. With the downloads now fired together they all
    // arrive at once, so without this the whole district was placed in one
    // uninterrupted run and the loading screen stopped moving for ten seconds.
    // maybeYield hands the thread back once the slice budget is spent, which
    // keeps every task well under a second while the build continues.
    await maybeYield();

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

  // The height each building actually came out at. The layout asks for 16.75 m
  // and the imported models come back at 13.1 to 13.7 m, so anything that
  // stands on a roof has to ask this and not slot.h.
  const builtHeightAt = (x: number, z: number): number | undefined => {
    let best: number | undefined;
    let bestDistance = 1.5;
    for (const p of placed) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestDistance) {
        bestDistance = d;
        best = p.height;
      }
    }
    return best;
  };

  // One build, not two: the counts and the meshes come from the same call, so a
  // fix like the roof height cannot reach one path and miss the other.
  let furnitureCounts: Record<string, number> = {};
  if (options.furniture !== false) {
    const furniture = buildStreetFurniture({
      slots: slots.map((slot) => ({
        ...slot,
        // The imported buildings are 10.63 deep with the facade proud of the
        // plot line, so props sit against the wall the player actually sees.
        frontZ: slot.z + 5.4,
        builtHeight: builtHeightAt(slot.x, slot.z),
      })),
    });
    furnitureCounts = furniture.counts;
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

  // The kerbside cars are collected here and returned: they are vehicles the
  // engine owns, not meshes in this group, so a player can walk into them and
  // get into them.
  const parkedPlacements: ParkedCarPlacement[] = [];

  if (options.life !== false) {
    // The crowd here used to be buildStreetLife(): 34 instanced box people,
    // static and with no collider. That is the old game's model set standing in
    // the new district, and Kareem reported it as exactly that - the characters
    // from the old build, frozen, with Kimo walking through them. The street is
    // populated now by the engine's own pedestrians (the skinned GLB rigs that
    // walk, are tracked, and are solid), so the stand-ins are gone rather than
    // deleted: the pavement still has people on it.
    try {
      // The kerbside cars are placements, not a group: the engine builds each
      // one as a vehicle from the delivered sedan body, so a car that can be
      // walked into and got into is still the GLB the animation pass ships.
      const parked = buildParkedCars({
        fromX: CORNICHE.fromX + 60,
        toX: CORNICHE.toX - 60,
        kerbZ: 5.6,
        groundY: 0.2,
        lamps: strip.lampHeads.map((h) => h.x),
        count: 14,
      });
      parkedPlacements.push(...parked.placements);
    } catch (err) {
      console.error('[new-city] parked cars missing', err);
    }

    // The building kerb gets cars too, so a car with a lit shopfront behind it
    // is something the map can actually show.
    try {
      const parkedNorth = buildParkedCars({
        fromX: CORNICHE.fromX + 60,
        toX: CORNICHE.toX - 60,
        kerbZ: -5.4,
        groundY: 0.2,
        lamps: strip.lampHeads.map((h) => h.x),
        count: 9,
        seed: 777,
      });
      parkedPlacements.push(...parkedNorth.placements);
    } catch (err) {
      console.error('[new-city] parked cars missing', err);
    }
  }

  // [edge] The 2400 m ground plane that stood here is gone. It was a stopgap
  // for a hole the district no longer has: the city now ends in a row of
  // buildings along its inland edge (newCity/cityEdge.ts), so nothing the
  // player can reach shows him the end of the ground, and a plane in the
  // pavement's colour across the whole map only made the field look deliberate.

  options.scene.add(group);

  return {
    group,
    buildings: placements.length,
    parkedCars: parkedPlacements,
    // The lamp heads, so the engine can pool its point lights onto the nearest
    // six instead of paying for sixteen static ones everywhere.
    lampHeads: strip.lampHeads,
    counts: { lamps: strip.counts.lamps, pointLights: strip.counts.pointLights, furniture: furnitureCounts },
  };
}
