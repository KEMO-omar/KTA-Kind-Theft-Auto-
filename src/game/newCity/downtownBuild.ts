import * as THREE from 'three';
import { DOWNTOWN, downtownPlots, downtownStreets, downtownLamps } from './downtown';
import { buildFacadeSpill } from './facadeLight';
import { batchStaticDistrict } from './batching';
import { buildStreetLife } from './streetLife';
import { loadBuildingManifest, placeGlbBuilding, type GlbCollider } from '../glbBuildings';

/**
 * Downtown, assembled.
 *
 * Same treatment as the Corniche - palette v2 frontage, a lamp row on each kerb,
 * spill on the walls, an occupancy share per building - over a grid instead of
 * one street. The district is bigger than the street, so the real point lights
 * are chosen by distance from the player and everything further is emissive.
 */

const BASE = import.meta.env.BASE_URL || '/';
const MODEL_DIR = `${BASE}models/buildings/classes-v2/`;

const FRONTAGE = [
  'corniche-v2-narrow-house-rose', 'corniche-v2-residential-block-cream', 'corniche-v2-shop-house-ochre',
  'corniche-v2-block-balcony-sage', 'corniche-v2-narrow-house-greyblue', 'corniche-v2-wide-block-greyblue',
  'corniche-v2-shop-house-rose', 'corniche-v2-residential-block-sand', 'corniche-v2-block-balcony-cream',
  'corniche-v2-narrow-house-ochre', 'corniche-v2-wide-block-cream', 'corniche-v2-block-balcony-sand',
  'corniche-v2-residential-block-greyblue', 'corniche-v2-corner-block-sand',
];

export interface DowntownResult {
  group: THREE.Group;
  buildings: number;
  lamps: number;
  pointLights: number;
  spills: number;
  batch: { before: number; after: number; levels: number };
}

export async function buildDowntown(options: {
  scene: THREE.Scene;
  /** Flatten the district into one batched LOD. Default false until the wall shading survives the merge. */
  batch?: boolean;
  focus: { x: number; z: number };
  lightBudget?: number;
  registerCollider?: (c: GlbCollider) => void;
  onBuilding?: (b: { x: number; z: number; w: number; d: number; h: number; triangles: number }) => void;
}): Promise<DowntownResult> {
  const group = new THREE.Group();
  group.name = 'kta-downtown';

  // Carriageways, then the footways either side of them.
  // Asphalt at night is dark grey, not blue. 0x3d4454 measured (25.5, 28.9, 42.7)
  // on an unlit stretch of road - a blue surface with a road painted on it.
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x3a3a38, roughness: 0.92, metalness: 0.02 });
  const footwayMat = new THREE.MeshStandardMaterial({ color: 0x6a6a63, roughness: 0.95 });
  // Lane paint at night is worn, not white. At 0xd9d6c8 unlit dashes read as
  // paint samples laid on a dark road.
  const marking = new THREE.MeshBasicMaterial({ color: 0x8f8c80 });
  for (const street of downtownStreets()) {
    // Footway first, road on top of it. The other way round the footway slab is
    // wider than the carriageway and covers it, which is why the first downtown
    // frame had no road at all - just a grey plane where the asphalt should be.
    const walkW = street.w + DOWNTOWN.footway * 2;
    const walkD = street.d + DOWNTOWN.footway * 2;
    const walk = new THREE.Mesh(new THREE.BoxGeometry(walkW, 0.12, walkD), footwayMat);
    walk.position.set(street.x, 0.06, street.z);
    walk.receiveShadow = true;
    group.add(walk);

    const road = new THREE.Mesh(new THREE.BoxGeometry(street.w, 0.06, street.d), asphalt);
    road.position.set(street.x, 0.14, street.z);
    road.receiveShadow = true;
    group.add(road);

    // Lane dashes down the middle, the same language as the Corniche.
    const alongZ = street.d > street.w;
    const length = alongZ ? street.d : street.w;
    const count = Math.floor(length / 6);
    const dash = alongZ
      ? new THREE.BoxGeometry(0.12, 0.02, 2.2)
      : new THREE.BoxGeometry(2.2, 0.02, 0.12);
    const dashes = new THREE.InstancedMesh(dash, marking, count);
    const dm = new THREE.Matrix4();
    for (let i = 0; i < count; i += 1) {
      const t = -length / 2 + 3 + i * 6;
      dm.makeTranslation(
        alongZ ? street.x : street.x + t,
        0.18,
        alongZ ? street.z + t : street.z,
      );
      dashes.setMatrixAt(i, dm);
    }
    dashes.instanceMatrix.needsUpdate = true;
    group.add(dashes);
  }

  // Lamps: geometry and an emissive head on every post, real light only near.
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1d2124, roughness: 0.7 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const lampSpots = downtownLamps();
  const headGeo = new THREE.BoxGeometry(0.7, 0.16, 0.34);
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.10, 6.4, 6);
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampSpots.length);
  const heads = new THREE.InstancedMesh(headGeo, headMat, lampSpots.length);
  const m = new THREE.Matrix4();
  const heads3 = lampSpots.map((spot) => new THREE.Vector3(spot.x, 6.4, spot.z));
  lampSpots.forEach((spot, i) => {
    m.makeTranslation(spot.x, 3.2, spot.z);
    poles.setMatrixAt(i, m);
    m.makeTranslation(spot.x, 6.4, spot.z);
    heads.setMatrixAt(i, m);
  });
  poles.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  group.add(poles, heads);

  const budget = options.lightBudget ?? 16;
  // A missing focus used to throw here and leave a half-built district that
  // rendered as an empty frame with no draw calls, which reads as a broken
  // scene rather than a broken call. Default it to the middle of the grid.
  const focus = options.focus ?? { x: (DOWNTOWN.x0 + DOWNTOWN.x1) / 2, z: (DOWNTOWN.z0 + DOWNTOWN.z1) / 2 };
  const nearest = lampSpots
    .map((spot, index) => ({ index, d: Math.hypot(spot.x - focus.x, spot.z - focus.z) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, budget);
  const lights: THREE.PointLight[] = [];
  for (const { index } of nearest) {
    const light = new THREE.PointLight(0xffd9a0, 105, 26, 2);
    light.position.copy(heads3[index]);
    group.add(light);
    lights.push(light);
  }

  // Buildings.
  const plots = downtownPlots();
  const files = Array.from(new Set(FRONTAGE));
  const manifests = new Map<string, Awaited<ReturnType<typeof loadBuildingManifest>>>();
  await Promise.all(files.map(async (file) => {
    manifests.set(file, await loadBuildingManifest(`${MODEL_DIR}${file}.json`));
  }));

  const placed: Array<{ x: number; z: number; w: number; h: number; frontZ: number }> = [];
  // A building's width comes from the asset, not from the plot it is given, and
  // two of thirteen pairs on one street ran into their neighbour because of it.
  // The first copy of each file measures the asset; every later copy of that
  // file is scaled to its own frontage when the asset is wider than the plot.
  const fitByFile = new Map<string, { scale: number; width: number }>();
  for (let i = 0; i < plots.length; i += 1) {
    const plot = plots[i];
    const file = FRONTAGE[i % FRONTAGE.length];
    const h = Math.abs(Math.round(plot.x * 37 + plot.z * 11)) % 100;
    const occupied = h < 14 ? 0.07 + (h % 5) * 0.01 : h < 30 ? 0.18 + (h % 7) * 0.01 : 0.34 + (h % 27) * 0.01;
    const spec = {
      url: `${MODEL_DIR}${file}.glb`,
      x: plot.x,
      z: plot.z,
      height: 16.75,
      groundY: 0.14,
      rotationY: plot.rotation,
      tint: 0xffffff,
      windows: { occupied },
      ...manifests.get(file),
      // Downtown is dense, so full detail only holds close. Their own switch
      // is 60/150 m, which is right for one street and far too generous for a
      // district: at those distances a whole grid draws its LOD0 at once.
      // This must come after the manifest spread, or the manifest wins.
      lod: [
        { node: 'lod0-full', distance: 0 },
        { node: 'lod1-medium', distance: 45 },
        { node: 'lod2-far', distance: 110 },
      ],
    };
    const fit = fitByFile.get(file);
    let result;
    if (!fit) {
      // Measure on the first copy. Colliders are collected, not registered yet,
      // so a building that has to be re-placed does not leave a stale collider
      // behind at its wider footprint.
      const pending: GlbCollider[] = [];
      result = await placeGlbBuilding(spec, group as unknown as THREE.Scene, (c) => pending.push(c));
      fitByFile.set(file, { scale: result.group.scale.x, width: result.width });
      if (result.width > plot.width + 0.05) {
        const fitted = result.group.scale.x * (plot.width / result.width);
        result.group.removeFromParent();
        result = await placeGlbBuilding({ ...spec, scale: fitted }, group as unknown as THREE.Scene, options.registerCollider);
        fitByFile.set(file, { scale: result.group.scale.x, width: result.width });
      } else {
        pending.forEach((c) => options.registerCollider?.(c));
      }
    } else if (fit.width > plot.width + 0.05) {
      result = await placeGlbBuilding(
        { ...spec, scale: fit.scale * (plot.width / fit.width) },
        group as unknown as THREE.Scene,
        options.registerCollider,
      );
    } else {
      result = await placeGlbBuilding(spec, group as unknown as THREE.Scene, options.registerCollider);
    }
    placed.push({ x: plot.x, z: plot.z, w: result.width, h: result.height, frontZ: plot.z + result.depth / 2 });
    options.onBuilding?.({ x: plot.x, z: plot.z, w: result.width, d: result.depth, h: result.height, triangles: result.triangles });
  }

  const spill = buildFacadeSpill({ buildings: placed, lamps: heads3, reach: 6, strength: 0.26, height: 6 });
  group.add(spill.group);

  // One batch for the whole district: 261 buildings, each with its own LOD and
  // its own window buckets, is 1,152 draw calls. Nothing here moves, so it can
  // all be flattened into one LOD with one mesh per material per level.
  const batch = options.batch !== true ? { before: 0, after: 0, levels: 0 } : batchStaticDistrict(group);
  console.log('[downtown] batch', JSON.stringify(batch));

  // Street life, added AFTER the batch and straight into the scene. People and
  // cars are not static geometry: baked into the district they would stop being
  // people and become part of the wall. One call, the same one the Corniche
  // makes; it is built along local +X, so the group is turned to run up the
  // north-south street.
  const lifeStreetX = DOWNTOWN.northSouth[1];
  const life = buildStreetLife({
    fromX: DOWNTOWN.z0 + 6,
    toX: DOWNTOWN.z1 - 6,
    promenadeNearZ: 3.4,
    promenadeFarZ: 6.0,
    buildingPavementZ: -3.4,
    groundY: 0.2,
    lampX: lampSpots.filter((spot) => Math.abs(spot.x - lifeStreetX) < 8).map((spot) => spot.z),
    count: 44,
    seed: 7331,
  });
  life.group.rotation.y = -Math.PI / 2;
  life.group.position.set(lifeStreetX, 0, 0);
  options.scene.add(life.group);

  options.scene.add(group);
  return { group, buildings: plots.length, lamps: lampSpots.length, pointLights: lights.length, spills: spill.patches, batch };
}
