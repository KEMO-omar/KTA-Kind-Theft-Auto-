import * as THREE from 'three';
import { maybeYield } from './cooperative';
import { PLAN_CITY, PLAN_SEA, PLAN_WATERFRONT } from './planFrame';
import { WALL_TINTS, CITY_PALETTE, hash01 } from './palette';
import { DISTRICTS, districtAt, DISTRICT_HEIGHT_SCALE, MIN_BUILDING_HEIGHT, type DistrictId } from './districts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CityTextures, withRepeat, type BrandAssetSlot } from './textures';
import { buildSignBoard } from './signBoards';
import { addStreetAdvertising } from './streetPosters';
import { createWaterMaterial, WaterUniforms } from './water';
import { buildingMaterial, buildLowPolyBuilding, buildSittableChair } from './lowPolyBuildings';
import { makeRng } from './noise';
import { LEGACY_STORY_RING_IDS, legacyStoryRingVisible } from '../data/legacyStoryRing';
import { PRELUDE_CAFE } from '../data/preludeCafe';
import { MISSION_01 } from '../data/mission01LeftOfTheCafe';
import { MISSION_02 } from '../data/mission02PrintWorksCameras';
import { MISSION_05 } from '../data/mission05ClearTheNeighbourhood';
import { MISSION_06 } from '../data/mission06PrintWorksDoor';
import { MISSION_07 } from '../data/mission07BigBilal';
import { MISSION_08 } from '../data/mission08TheirMoney';
import { MISSION_10 } from '../data/mission10TowerKeeper';
import { MISSION_11 } from '../data/mission11HajSelim';
import { MISSION_12 } from '../data/mission12SecondPulse';
import { MISSION_03 } from '../data/mission03ExpressDelivery';
import { MISSION_04 } from '../data/mission04WhoHeardWhat';
import {
  createAspectBillboard,
  createAspectTexturedPlane,
  createAtmKiosk,
  createAutoGarageBay,
  createBreakableProp,
  createBusStopShelter,
  createCafeSet,
  createCityOverpass,
  createEgyptFlagPole,
  createEnterableInteriorBuilding,
  POLICE_LOBBY_CLEAR_W,
  createHouseLOD,
  createPalmTreeLOD,
  createParkTreeLOD,
  createPickupMesh,
  createRestaurantMesh,
  createRooftopDetails,
  createRooftopHelipad,
  createHospitalWard,
  createServiceLift,
  createTowerGate,
  createGuardBooth,
  createWatchDrone,
  createSpeedBump,
  createStreetFestiveBanner,
  createStreetLampLOD,
  createStuntRamp,
  createSuspensionBridge,
  createTrafficLight,
  createWallBanner,
  EnterableInteriorResult,
  ModelAssetPool,
} from './models';
import { applyGlbBuildings } from './glbBuildingTable';
import { POLICE_COUNTER } from './interiors/police';
import { buildStreetFaces } from './streetFaces';
import { buildStreetFloor } from './streetFloor';

/**
 * Mission 11's climb: the service lift door on the Palm Tower's west face, the
 * landing it opens onto at the 16th floor, and where the stairs deliver you.
 */
export const TOWER_LIFT = {
  doorX: 290.0,
  doorZ: -98.9,
  groundX: 290.0,
  groundY: 0.28,
  groundZ: -99.7,
  topX: 290.0,
  topZ: -99.7,
  landingX: 290.0,
  landingY: 30.02,
  landingZ: -100.2,
};

export const ROAD_CENTERS = [-168, -112, -56, 0, 56, 112, 168];
export const BLOCK_CENTERS = [-140, -84, -28, 28, 84, 140];
export const ROAD_WIDTH = 12;

/**
 * What step one of the old town's removal took down, in one place so every pass
 * that walks the grid asks the same question.
 *
 * The eastern row of blocks (bx 140, x 118 to 162) and its waterfront road
 * (x 162 to 174) stand on the plan's beach and promenade, which run x 91 to
 * 186. Until now only the main block pass knew that. The street-level shopfront
 * pass, the road grid and the lane markings each walked BLOCK_CENTERS and
 * ROAD_CENTERS on their own, so the row left a shopfront strip with nothing
 * above it and a road running under the sand.
 */
export const REMOVED_BLOCK_CENTERS: ReadonlySet<number> = new Set([140]);
export const REMOVED_ROAD_CENTERS: ReadonlySet<number> = new Set([168]);
export const isBlockRemoved = (bx: number): boolean => REMOVED_BLOCK_CENTERS.has(bx);
export const isRoadRemoved = (rx: number): boolean => REMOVED_ROAD_CENTERS.has(rx);
// Surface heights, in the one place that owns them. Everything that stands on
// the city - props, scatter, decals - reads these instead of guessing a y and
// ending up a few centimetres inside the pavement.
export const ROAD_SURFACE_Y = 0.02;
export const PAVEMENT_TOP = 0.2;
export const LAWN_TOP = 0.28;
const PARK_X = -28;
const PARK_Z = -28;
const LAWN_HALF = 19;
const onLawn = (x: number, z: number) =>
  Math.abs(x - PARK_X) <= LAWN_HALF && Math.abs(z - PARK_Z) <= LAWN_HALF;
export const groundTopAt = (x: number, z: number) => (onLawn(x, z) ? LAWN_TOP : PAVEMENT_TOP);

// The surface the city actually draws at a point. groundTopAt answers "what do
// props sit on" and treats the whole mainland as pavement; this knows the
// carriageway is cut below the block pads, and that the island's sand, lawn and
// asphalt are three different heights. Vehicles, pedestrians and the player read
// this one, so a surface added here is right everywhere instead of only where
// someone remembered to update a second table.
export const PAD_TOP = PAVEMENT_TOP; // block pad: 0.24 thick, laid at 0.08
export const ISLAND_LAWN_TOP = 0.16; // lawn plate: 0.2 thick, laid at 0.06
export const ISLAND_SAND_TOP = 0.1; // sand plate: 0.4 thick, laid at -0.1
export const ISLAND_ROAD_TOP = 0.19; // island asphalt: 0.14 thick, laid at 0.12
const BLOCK_HALF = 22;
// [new-city] Surfaces added after the old city is built - the new district's
// pavement, road and promenade - register their rectangles here, so the player,
// the NPCs and the traffic stand on them instead of 18 cm inside the slab.
const extraSurfaces: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; y: number }> = [];
export function registerSurfaceRect(rect: { minX: number; maxX: number; minZ: number; maxZ: number; y: number }) {
  extraSurfaces.push(rect);
}
export const surfaceTopAt = (x: number, z: number): number => {
  for (let i = 0; i < extraSurfaces.length; i++) {
    const r = extraSurfaces[i];
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return r.y;
  }
  if (x >= ISLAND_BOUNDS.minX && x <= ISLAND_BOUNDS.maxX && z >= ISLAND_BOUNDS.minZ && z <= ISLAND_BOUNDS.maxZ) {
    if (Math.abs(x - 264) <= 6 && Math.abs(z) <= 117) return ISLAND_ROAD_TOP;
    if (Math.abs(x - 276) <= 28 && Math.abs(z) <= 123) return ISLAND_LAWN_TOP;
    return ISLAND_SAND_TOP;
  }
  if (onLawn(x, z)) return LAWN_TOP;
  const onBlock =
    BLOCK_CENTERS.some((bx) => Math.abs(x - bx) <= BLOCK_HALF) &&
    BLOCK_CENTERS.some((bz) => Math.abs(z - bz) <= BLOCK_HALF);
  return onBlock ? PAD_TOP : ROAD_SURFACE_Y;
};
export const WORLD_LIMIT = 188;
// [plan] The player's box is now the approved plan's whole world, 1231 by 923
// metres, derived from the sheet in planFrame.ts rather than picked by hand:
// the plan's land and sea run x -581 to 650, its north and south edges z -425.5
// and 497.5. The north-south clamp is symmetric, so 497.5 covers both sides.
//
// This box is where the PLAYER may go. It is deliberately not the box anything
// is placed in: see CITY_BOUNDS below.
// Three of these are the plan's own numbers and are read from it rather than
// typed here again: the sea's far edge is PLAN_SEA's maxX, the north-south
// clamp is its maxZ, and the waterline is the waterfront's own. The fourth is
// the one margin: 17 m of run-off past the plan's built edge, which is why it
// is the only one written as arithmetic.
export const WORLD_MIN_X = PLAN_CITY.minX - 17;
export const WORLD_MAX_X = PLAN_SEA.maxX;
export const WORLD_LIMIT_Z = PLAN_SEA.maxZ;
export const MAINLAND_SHORE_X = PLAN_WATERFRONT.waterAtX;

/**
 * The ground the streets and pavements actually cover, as opposed to the box
 * the player may walk in.
 *
 * Anything that spawns, patrols or drives belongs inside this: police, tanks,
 * the helicopter, traffic and pedestrians. Reading the player's clamp instead
 * is what would send a police car 300 m out over empty ground the moment the
 * world grew, because the clamp is a permission and not a map.
 *
 * Today that is the old town plus the new district: the district's seawall at
 * x -279, the mainland shore at 186, and the district's street running the 900
 * metres the layout authors. Stage two moves this west as the new city is laid
 * down; nothing else has to change with it.
 */
export const CITY_BOUNDS = {
  // [plan] Widened west with the streets, as promised: the plan's built city
  // reaches x -564, and the ground between here and the district's old seawall
  // is now street surface rather than a channel.
  minX: -564,
  maxX: MAINLAND_SHORE_X,
  minZ: -450,
  maxZ: 450,
};

export const ISLAND_BOUNDS = {
  minX: 244,
  maxX: 308,
  minZ: -132,
  maxZ: 132,
};

export interface BuildingCollider {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  roofY?: number;
  isHouse?: boolean;
}

export interface RooftopSurface {
  x: number;
  z: number;
  w: number;
  d: number;
  y: number;
}

export interface BridgeDeckCollider {
  centerX: number;
  centerZ: number;
  axis: 'x' | 'z';
  flatLen: number;
  rampLen: number;
  width: number;
  deckY: number;
  kind: 'suspension' | 'overpass';
}

export interface BridgeMapRect {
  x: number;
  z: number;
  w: number;
  d: number;
  kind: 'suspension' | 'overpass';
}

export const BRIDGE_MAP_RECTS: BridgeMapRect[] = [
  // Twin Suspension Bridges crossing the sea channel cleanly between x=175 and x=257
  { x: 216, z: -56, w: 82, d: 12, kind: 'suspension' },
  { x: 216, z: 56, w: 82, d: 12, kind: 'suspension' },
  // Elevated Downtown City Overpasses (ramps land cleanly between intersections)
  { x: -56, z: 0, w: 92, d: 11, kind: 'overpass' },
  { x: 56, z: -56, w: 11, d: 92, kind: 'overpass' },
];

export interface RampCollider {
  x: number;
  z: number;
  yaw: number;
  width: number;
  length: number;
  height: number;
}

export interface WorldPickup {
  id: string;
  kind: 'health' | 'armor' | 'cash' | 'wanted';
  x: number;
  z: number;
  y?: number;
  mesh: THREE.Group;
  cooldown: number;
  temporary?: boolean;
  value?: number;
}

export interface RestaurantSpot {
  id: string;
  name: { en: string; ar: string };
  x: number;
  z: number;
  cost: number;
  heal: number;
  ringMesh: THREE.Mesh;
}

export interface BreakablePropEntity {
  kind: 'hydrant' | 'trash' | 'cone' | 'bench';
  x: number;
  z: number;
  mesh: THREE.Group;
  broken: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

export interface MissionSpot {
  id: string;
  title: { en: string; ar: string };
  description: { en: string; ar: string };
  x: number;
  z: number;
  /** Ring height, for a mission whose ring stands on a roof. Ground by default. */
  y?: number;
  reward: number;
  color: number;
  isStory?: boolean;
  isCoop?: boolean;
  ringMesh: THREE.Mesh;
}

export interface GaragePad {
  id: string;
  name: { en: string; ar: string };
  x: number;
  z: number;
}

export interface SpeedBumpSpot {
  x: number;
  z: number;
  axis: 'x' | 'z';
}

export interface AtmSpot {
  id: string;
  x: number;
  z: number;
  cooldown: number;
}

export interface BuiltCity {
  buildings: BuildingCollider[];
  /** Place the external GLB buildings listed in glbBuildingTable.ts. */
  applyGlbBuildings: () => Promise<
    Array<{ name: string; url: string; width: number; depth: number; height: number; triangles: number; meshes: number }>
  >;
  rooftops: RooftopSurface[];
  bridges: BridgeDeckCollider[];
  ramps: RampCollider[];
  pickups: WorldPickup[];
  restaurants: RestaurantSpot[];
  props: BreakablePropEntity[];
  missionSpots: MissionSpot[];
  interiors: EnterableInteriorResult[];
  garagePads: GaragePad[];
  speedBumps: SpeedBumpSpot[];
  atms: AtmSpot[];
  lampBulbMats: THREE.MeshStandardMaterial[];
  buildingMats: THREE.MeshStandardMaterial[];
  neonMats: THREE.MeshStandardMaterial[];
  windowLitMat: THREE.MeshStandardMaterial;
  lightPoolMat: THREE.MeshBasicMaterial;
  /** Light a lit shop throws on the pavement; switched on by the time of day. */
  shopPoolMat: THREE.MeshBasicMaterial | null;
  roadPoolMat: THREE.MeshBasicMaterial;
  lampGlowMat: THREE.MeshBasicMaterial;
  /** Crossed quads at the lamp heads; they have no business showing in daylight. */
  lampGlowMesh: THREE.Object3D | null;
  roadMats: THREE.MeshStandardMaterial[];
  /** The pavement material, so night can darken it without touching the map. */
  sidewalkMat: THREE.MeshStandardMaterial;
  lods: THREE.LOD[];
  flagUniforms: Array<{ value: number }>;
  waterMesh: THREE.Mesh;
  waterUniforms: WaterUniforms;
  glowMeshes: THREE.Object3D[];
  pool: ModelAssetPool;
}

export interface CityBuildOptions {
  normalMaps: boolean;
  decals: boolean;
  instancing: boolean;
  displacement: boolean;
  volumetricLamps: boolean;
  detail: number;
}

export async function buildCityWorld(
  scene: THREE.Scene,
  textures: CityTextures,
  options: CityBuildOptions = {
    normalMaps: true,
    decals: true,
    instancing: true,
    displacement: true,
    volumetricLamps: true,
    detail: 1,
  },
): Promise<BuiltCity> {
  await maybeYield();
  const pool = new ModelAssetPool();
  await maybeYield();
  const buildings: BuildingCollider[] = [];
  await maybeYield();
  const rooftops: RooftopSurface[] = [];
  await maybeYield();
  const bridges: BridgeDeckCollider[] = [];
  await maybeYield();
  const ramps: RampCollider[] = [];
  await maybeYield();
  const pickups: WorldPickup[] = [];
  await maybeYield();
  const restaurants: RestaurantSpot[] = [];
  await maybeYield();
  const props: BreakablePropEntity[] = [];
  await maybeYield();
  const missionSpots: MissionSpot[] = [];
  await maybeYield();
  const interiors: EnterableInteriorResult[] = [];
  await maybeYield();
  const garagePads: GaragePad[] = [];
  await maybeYield();
  const speedBumps: SpeedBumpSpot[] = [];
  await maybeYield();
  const atms: AtmSpot[] = [];
  await maybeYield();
  const lampBulbMats: THREE.MeshStandardMaterial[] = [];
  await maybeYield();
  const neonMats: THREE.MeshStandardMaterial[] = [];
  await maybeYield();
  const lightPoolPositions: [number, number][] = [];
  await maybeYield();
  const lampHeadPositions: [number, number][] = [];
  await maybeYield();
  const roadPoolPositions: { x: number; z: number; alongX: boolean }[] = [];
  await maybeYield();
  let windowLitMat: THREE.MeshStandardMaterial = null as unknown as THREE.MeshStandardMaterial;
  await maybeYield();
  let lightPoolMat: THREE.MeshBasicMaterial = null as unknown as THREE.MeshBasicMaterial;
  await maybeYield();
  let roadPoolMat: THREE.MeshBasicMaterial = null as unknown as THREE.MeshBasicMaterial;
  await maybeYield();
  let lampGlowMat: THREE.MeshBasicMaterial = null as unknown as THREE.MeshBasicMaterial;
  await maybeYield();
  let lampGlowMesh: THREE.Object3D | null = null;
  await maybeYield();
  const lods: THREE.LOD[] = [];
  await maybeYield();
  const flagUniforms: Array<{ value: number }> = [];
  await maybeYield();
  const glowMeshes: THREE.Object3D[] = [];
  await maybeYield();
  const useNormals = options.normalMaps;

  await maybeYield();
  // Block 87's mission hall is a closed 86 by 26 m shell that was dropped onto
  // the old town grid after these blocks were laid out, so two of their
  // buildings stand inside its walls. They are moved, not deleted: this slides
  // one south to the nearest lot that clears the shell's footprint and lands on
  // nothing else. The shell's own walls are the only thing it tests for.
  const SHELL_FOOTPRINT = { x0: -51, x1: 35, z0: 39.5, z1: 65.5 };
  const freeLot = (x: number, z: number, w: number, d: number): { x: number; z: number } => {
    const shellX = (SHELL_FOOTPRINT.x0 + SHELL_FOOTPRINT.x1) / 2;
    const shellZ = (SHELL_FOOTPRINT.z0 + SHELL_FOOTPRINT.z1) / 2;
    const shellW = SHELL_FOOTPRINT.x1 - SHELL_FOOTPRINT.x0;
    const shellD = SHELL_FOOTPRINT.z1 - SHELL_FOOTPRINT.z0;
    const hitsShell = (cx: number, cz: number) =>
      Math.abs(cx - shellX) < (shellW + w) / 2 + 1 && Math.abs(cz - shellZ) < (shellD + d) / 2 + 1;
    const hitsNeighbour = (cx: number, cz: number) =>
      buildings.some(
        (b) =>
          b.h > 2.5 &&
          Math.abs(cx - b.x) < (b.w + w) / 2 + 1 &&
          Math.abs(cz - b.z) < (b.d + d) / 2 + 1,
      );
    for (let step = 0; step < 60; step += 1) {
      const cz = z - step;
      if (!hitsShell(x, cz) && !hitsNeighbour(x, cz)) return { x, z: cz };
    }
    return { x, z };
  };

  await maybeYield();
  const addBuilding = (b: BuildingCollider) => {
    const roofY = b.roofY ?? 0.2 + b.h + 0.6;
    const entry: BuildingCollider = { ...b, roofY };
    buildings.push(entry);
    rooftops.push({ x: b.x, z: b.z, w: b.w + 0.4, d: b.d + 0.4, y: roofY });
  };

  await maybeYield();
  /**
   * A dealer's yard, not a shop.
   *
   * Three of the eight signs belong to men who trade in scrap, steel and
   * contracting, and a yard is a different building from a shopfront: no glass,
   * no awning, no window. What it has is a low wall, a gate you can see through,
   * stock stacked behind it, and the owner's face framed on the back wall over
   * the yard.
   *
   * Everything is laid out in the yard's own space with the gate at local +z,
   * then the group is turned, so a gate can face the street or face another
   * dealer across the road without a second layout.
   */
  const buildDealerYard = (opts: {
    x: number;
    z: number;
    w: number;
    d: number;
    gate: 'south' | 'east' | 'west';
    sign: BrandAssetSlot;
    portrait: BrandAssetSlot;
    portraitH: number;
    stock: 'scrap' | 'steel' | 'wood';
    signFrame: number;
  }) => {
    const { x, z, w, d } = opts;
    const steel = opts.stock === 'steel';
    const wood = opts.stock === 'wood';
    const g = new THREE.Group();
    g.name = `dealer-yard-${opts.sign.key}`;
    g.position.set(x, 0, z);
    // Local +z is the gate. Turning +90 degrees about y swings that axis to +x.
    g.rotation.y = opts.gate === 'east' ? Math.PI / 2 : opts.gate === 'west' ? -Math.PI / 2 : 0;

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.06, d),
      new THREE.MeshStandardMaterial({ color: 0x6f6a62, roughness: 0.95 }),
    );
    slab.position.set(0, 0.23, 0);
    slab.receiveShadow = true;
    g.add(slab);

    const wallMat = new THREE.MeshStandardMaterial({
      color: wood ? 0x8d7a58 : steel ? 0x767a7d : 0x8a8478,
      roughness: 0.92,
    });
    const wallH = 1.15;
    const t = 0.24;
    const wall = (cx: number, cz: number, cw: number, cd: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(cw, wallH, cd), wallMat);
      m.position.set(cx, 0.23 + wallH / 2, cz);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    };
    wall(0, -d / 2 + t / 2, w, t);
    wall(-w / 2 + t / 2, 0, t, d);
    wall(w / 2 - t / 2, 0, t, d);
    const pierW = 1.0;
    wall(-w / 2 + pierW / 2, d / 2 - t / 2, pierW, t);
    wall(w / 2 - pierW / 2, d / 2 - t / 2, pierW, t);

    const gateW = w - pierW * 2;
    const barMat = new THREE.MeshStandardMaterial({
      color: steel ? 0x50565b : 0x4a463f,
      roughness: 0.55,
      metalness: steel ? 0.65 : 0.3,
    });
    const bars = Math.max(5, Math.round(gateW / 0.36));
    for (let i = 0; i < bars; i += 1) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.45, 0.05), barMat);
      bar.position.set(-gateW / 2 + 0.08 + (i * (gateW - 0.16)) / (bars - 1), 0.95, d / 2 - t / 2);
      g.add(bar);
    }
    for (const railY of [0.33, 1.6]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(gateW - 0.08, 0.06, 0.06), barMat);
      rail.position.set(0, railY, d / 2 - t / 2);
      g.add(rail);
    }

    const postMat = new THREE.MeshStandardMaterial({
      color: steel ? 0x4d5357 : wood ? 0x6b5638 : 0x5b554c,
      roughness: 0.7,
      metalness: steel ? 0.6 : 0.15,
    });
    for (const px of [-w / 2 + pierW / 2, w / 2 - pierW / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.7, 0.16), postMat);
      post.position.set(px, 1.58, d / 2 - t / 2);
      g.add(post);
    }

    const board = buildSignBoard(opts.sign, { width: w * 0.94, height: 1.5, depth: 0.16, frame: opts.signFrame });
    board.group.position.set(0, 2.62, d / 2 + 0.02);
    g.add(board.group);
    neonMats.push(board.material);

    const portrait = buildSignBoard(opts.portrait, {
      width: opts.portraitH * 1.7,
      height: opts.portraitH,
      depth: 0.1,
      frame: 0xb08d3a,
      border: 0.09,
      emissiveIntensity: 0.3,
    });
    portrait.group.position.set(0, 2.05, -d / 2 + t + 0.06);
    g.add(portrait.group);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0x2a2018,
      emissive: new THREE.Color(0xffd9a0),
      emissiveIntensity: 0.5,
      roughness: 0.9,
    });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(opts.portraitH * 0.95, 0.05, 0.1), lampMat);
    lamp.position.set(0, 2.05 + opts.portraitH / 2 + 0.12, -d / 2 + t + 0.16);
    g.add(lamp);
    neonMats.push(lampMat);

    const crateMat = new THREE.MeshStandardMaterial({ color: wood ? 0x8a6a44 : 0xb9a184, roughness: 0.92 });
    const crateDark = new THREE.MeshStandardMaterial({ color: wood ? 0x6d5233 : 0x8d7a62, roughness: 0.92 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x6e6a63, roughness: 0.55, metalness: 0.6 });
    const rustMat = new THREE.MeshStandardMaterial({ color: 0x7a4a32, roughness: 0.85, metalness: 0.25 });
    const stock = (bw: number, bh: number, bd: number, mat: THREE.Material, sx: number, sy: number, sz: number, ry = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
      m.position.set(sx, sy, sz);
      m.rotation.y = ry;
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };

    if (steel) {
      // I-beams and a crane hook: hard edges, nothing warm.
      for (const colX of [-w / 2 + 1.5, w / 2 - 1.5]) {
        stock(0.34, 3.1, 0.34, metalMat, colX, 1.78, -d / 2 + 1.2);
      }
      stock(w - 3.0, 0.3, 0.3, metalMat, 0, 3.2, -d / 2 + 1.2);
      stock(0.18, 1.2, 0.18, metalMat, 0, 2.6, -d / 2 + 1.2);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 12, Math.PI * 1.4), metalMat);
      hook.position.set(0, 1.9, -d / 2 + 1.2);
      hook.rotation.z = Math.PI * 0.3;
      g.add(hook);
      stock(0.7, 0.5, 0.5, metalMat, -w / 2 + 2.0, 0.45, -0.4);
      stock(0.42, 0.34, 0.36, metalMat, -w / 2 + 2.0, 0.9, -0.4);
      stock(1.0, 0.28, 0.5, metalMat, -w / 2 + 2.0, 0.6, -0.4);
      for (let i = 0; i < 3; i += 1) stock(1.8, 0.09, 1.1, metalMat, w / 2 - 2.4, 0.3 + i * 0.1, 0.4 + i * 0.06);
      stock(1.2, 0.7, 0.8, crateDark, w / 2 - 2.6, 0.6, -1.6);
      stock(0.9, 0.5, 0.7, crateMat, w / 2 - 3.4, 0.5, -1.9, 0.3);
    } else if (wood) {
      // Barrels, planks, rope: older and softer than the steel yard.
      for (let i = 0; i < 4; i += 1) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.32, 0.92, 12), crateMat);
        barrel.position.set(-w / 2 + 1.6 + i * 0.85, 0.68, -d / 2 + 1.3);
        barrel.castShadow = true;
        g.add(barrel);
        for (const hoopY of [0.42, 0.92]) {
          const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.03, 6, 12), metalMat);
          hoop.position.set(-w / 2 + 1.6 + i * 0.85, hoopY, -d / 2 + 1.3);
          hoop.rotation.x = Math.PI / 2;
          g.add(hoop);
        }
      }
      const ropeMat = new THREE.MeshStandardMaterial({ color: 0xa9926a, roughness: 1 });
      for (let i = 0; i < 3; i += 1) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.36 - i * 0.04, 0.055, 6, 14), ropeMat);
        coil.position.set(w / 2 - 2.0, 0.3 + i * 0.11, 0.2);
        coil.rotation.x = Math.PI / 2;
        g.add(coil);
      }
      for (let i = 0; i < 3; i += 1) stock(0.24, 2.0, 0.06, crateMat, w / 2 - 1.4 - i * 0.3, 1.2, -d / 2 + 0.5, 0.06 * i);
      stock(1.1, 0.7, 0.9, crateDark, -w / 2 + 1.4, 0.6, 0.6);
      stock(0.9, 0.55, 0.8, crateMat, -w / 2 + 1.5, 1.2, 0.6, 0.2);
    } else {
      // The scrap dealer: barrels, crates, sheet metal, a bit of everything.
      for (let i = 0; i < 3; i += 1) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.9, 12), i % 2 ? rustMat : metalMat);
        barrel.position.set(-w / 2 + 1.5 + i * 0.8, 0.68, -d / 2 + 1.2);
        barrel.castShadow = true;
        g.add(barrel);
      }
      stock(1.0, 0.62, 0.8, crateMat, -w / 2 + 1.6, 0.54, 0.4);
      stock(0.8, 0.5, 0.7, crateDark, -w / 2 + 1.7, 1.1, 0.45, 0.25);
      stock(1.4, 0.06, 1.0, rustMat, w / 2 - 2.2, 0.7, -0.6, 0.4);
      stock(1.1, 0.06, 0.9, metalMat, w / 2 - 2.4, 1.0, -0.4, -0.3);
      stock(0.9, 0.4, 0.6, rustMat, w / 2 - 2.0, 0.4, 0.9, 0.15);
    }

    // The yard's own light on its own concrete: dark by day, on at night.
    const poolMat = new THREE.MeshStandardMaterial({
      color: 0x241d15,
      emissive: new THREE.Color(wood ? 0xffc98a : steel ? 0xbfe0ff : 0xffd7a0),
      emissiveIntensity: 0.4,
      roughness: 0.9,
      transparent: true,
      opacity: 0.85,
    });
    const yardPool = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, d * 0.55), poolMat);
    yardPool.rotation.x = -Math.PI / 2;
    yardPool.position.set(0, 0.28, -d / 2 + d * 0.35);
    g.add(yardPool);
    neonMats.push(poolMat);

    scene.add(g);
    return g;
  };

  await maybeYield();
  const buildingMats = textures.facades.map((f) =>
    pool.trackMat(
      new THREE.MeshStandardMaterial({
        map: f.map,
        emissiveMap: f.emissiveMap,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.9,
        normalMap: useNormals ? f.normalMap : null,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: useNormals ? f.roughnessMap : null,
        roughness: 0.7,
        metalness: 0.18,
        envMapIntensity: 0.9,
      }),
    ),
  );

  // Real brick / stone walls, one material per wall type. UVs are scaled per
  // building from the material's real tile size, so the grain stays physical.
  const wallMats = textures.walls.map((w, i) =>
    pool.trackMat(
      new THREE.MeshStandardMaterial({
        map: w.map,
        normalMap: useNormals ? w.normalMap : null,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: useNormals ? w.roughnessMap : null,
        roughness: 0.92,
        metalness: 0.02,
        // Closed palette: off-white, sand, ochre and cement, never a random hue.
        color: new THREE.Color(WALL_TINTS[i % WALL_TINTS.length]),
      }),
    ),
  );
  await maybeYield();
  const wallTiles = [1.389, 1.389, 2.0, 1.6];

  // One material set per district, so a corniche block and a downtown block do
  // not build in the same colour. Shared and pooled, so this costs no extra
  // draw calls per building.
  const wallMatsByDistrict = new Map<string, THREE.MeshStandardMaterial[]>();
  await maybeYield();
  const wallsForDistrict = (district: string): THREE.MeshStandardMaterial[] => {
    const cached = wallMatsByDistrict.get(district);
    if (cached) return cached;
    const tints = DISTRICTS[district as DistrictId].tints;
    const built = textures.walls.map((w, i) =>
      pool.trackMat(
        new THREE.MeshStandardMaterial({
          map: w.map,
          normalMap: useNormals ? w.normalMap : null,
          normalScale: new THREE.Vector2(0.9, 0.9),
          roughnessMap: useNormals ? w.roughnessMap : null,
          roughness: 0.92,
          metalness: 0.02,
          color: new THREE.Color(tints[i % tints.length]),
        }),
      ),
    );
    wallMatsByDistrict.set(district, built);
    return built;
  };
  await maybeYield();
  const makeWallBox = (w: number, h: number, d: number, idx: number) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const tile = wallTiles[idx % wallTiles.length];
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (w / tile), uv.getY(i) * (h / tile));
    }
    uv.needsUpdate = true;
    return geo;
  };

  // Per-building tints: clones share the facade textures but shift colour and
  // window glow so a street does not read as one repeated block.
  const buildingVariants: THREE.MeshStandardMaterial[] = [];
  await maybeYield();
  for (let i = 0; i < 12; i++) {
    const base = buildingMats[i % buildingMats.length];
    const clone = base.clone();
    const warm = 0.88 + (i % 4) * 0.06;
    clone.color.setRGB(warm * (0.96 + (i % 3) * 0.04), warm, warm * (1.02 - (i % 5) * 0.03));
    clone.roughness = 0.62 + (i % 3) * 0.06;
    buildingVariants.push(pool.trackMat(clone));
  }
  await maybeYield();
  buildingMats.push(...buildingVariants);

  // One material for every generated building in the city: flat shaded, vertex
  // coloured, one draw call per building.
  const generatedBuildingMat = buildingMaterial();
  // One generated building, placed on a footprint. Used by the special-case
  // blocks so they are built in the same language as the generic ones.
  const placeGenerated = (
    w: number,
    h: number,
    d: number,
    x: number,
    z: number,
    seed: number,
    tone: 'wallSand' | 'wallOchre' | 'wallClay' | 'wallBone' = 'wallSand',
    style: 'shops' | 'apartments' | 'offices' = 'shops',
  ): THREE.Mesh => {
    const built = buildLowPolyBuilding({
      bays: Math.max(2, Math.round(w / 3.2)),
      depth: Math.max(2, Math.round(d / 3.2)),
      floors: Math.max(2, Math.round(h / 3.05)),
      seed,
      front: 'south',
      tone,
      style,
    });
    const mesh = new THREE.Mesh(built.geometry, generatedBuildingMat);
    mesh.position.set(x, 0.2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };


  // Base terrain
  // The ground stops at the waterline so the sea is actually visible instead of
  // being covered by a giant green plane.
  // [plan] The ground, the sand and the sea are sized from the world box, not
  // from the old town's 640 by 900 patch: the player can now reach x -581 and
  // z +/-497.5, and a plane that stops short of the clamp is a hole in the map
  // the player walks into. Depth is 1040 m to cover the clamp with a metre or
  // two of overlap; the ground still stops at the waterline so the sea shows.
  const TERRAIN_DEPTH = 1040;
  await maybeYield();
  const baseGround = new THREE.Mesh(
    pool.trackGeo(new THREE.PlaneGeometry(800, TERRAIN_DEPTH)),
    pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x263529, roughness: 0.95 })),
  );
  await maybeYield();
  baseGround.rotation.x = -Math.PI / 2;
  await maybeYield();
  baseGround.position.set(MAINLAND_SHORE_X - 400, -0.05, 0);
  await maybeYield();
  baseGround.receiveShadow = true;
  await maybeYield();
  scene.add(baseGround);

  // Mainland Beach & Sea Channel + Open Ocean
  // Repeats scale with the plane, so the grain stays the same size on the
  // ground instead of stretching when the plane grows: 2.1 m per repeat in both
  // axes, which is what 22 by 380 gave over 46 by 800.
  const SAND_REPEAT_Z = Math.round((TERRAIN_DEPTH / 800) * 380);
  await maybeYield();
  const sandMesh = new THREE.Mesh(
    pool.trackGeo(new THREE.PlaneGeometry(46, TERRAIN_DEPTH)),
    pool.trackMat(
      new THREE.MeshStandardMaterial({
        map: withRepeat(textures.sand, 22, SAND_REPEAT_Z),
        normalMap: useNormals ? withRepeat(textures.sandNormal, 22, SAND_REPEAT_Z) : null,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.94,
      }),
    ),
  );
  await maybeYield();
  sandMesh.rotation.x = -Math.PI / 2;
  await maybeYield();
  sandMesh.position.set(181, -0.02, 0);
  await maybeYield();
  sandMesh.receiveShadow = true;
  await maybeYield();
  scene.add(sandMesh);

  await maybeYield();
  const water = createWaterMaterial(textures);
  await maybeYield();
  water.uniforms.uDisplacement.value = options.displacement ? 1 : 0;
  // The displacement grid follows the plane too: 128 rows over 900 m was 7 m a
  // wave; left at 128 over 1040 m the swell would read 1.15 times coarser.
  const waterGeo = pool.trackGeo(
    new THREE.PlaneGeometry(
      600,
      TERRAIN_DEPTH,
      options.displacement ? 96 : 1,
      options.displacement ? Math.round((TERRAIN_DEPTH / 900) * 128) : 1,
    ),
  );
  await maybeYield();
  const waterMesh = new THREE.Mesh(waterGeo, water.material);
  await maybeYield();
  waterMesh.rotation.x = -Math.PI / 2;
  await maybeYield();
  waterMesh.position.set(450, -0.45, 0);
  await maybeYield();
  waterMesh.frustumCulled = false;
  await maybeYield();
  scene.add(waterMesh);

  // Waterfront Corniche Boardwalk along x = 178.5 (east of 168 road)
  const boardwalk = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(6.5, 0.25, 360)),
    pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x926239, roughness: 0.85 })),
  );
  await maybeYield();
  boardwalk.position.set(178.5, 0.08, 0);
  await maybeYield();
  boardwalk.receiveShadow = true;
  await maybeYield();
  scene.add(boardwalk);

  [-142, -108, -82, -26, 0, 26, 82, 108, 142].forEach((cz, idx) => {
    const cafe = createCafeSet(idx % 2 === 0 ? 0xf59e0b : 0x0d9488);
    cafe.position.set(178.5, 0.2, cz);
    scene.add(cafe);
  });

  // Palm Island ("جزيرة النخيل") across the sea channel at x = 244..308
  const islandSand = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(66, 0.4, 268)),
    pool.trackMat(new THREE.MeshStandardMaterial({ map: withRepeat(textures.sand, 10, 40), roughness: 0.9 })),
  );
  await maybeYield();
  islandSand.position.set(276, -0.1, 0);
  await maybeYield();
  islandSand.receiveShadow = true;
  await maybeYield();
  scene.add(islandSand);

  await maybeYield();
  const islandLawn = new THREE.Mesh(
    pool.trackGeo(new THREE.BoxGeometry(56, 0.2, 246)),
    // Repeated, not one bitmap stretched over 56 by 246 metres: at eye height
    // that read as a flat brown sheet and it was the largest surface on screen.
    pool.trackMat(new THREE.MeshStandardMaterial({ map: withRepeat(textures.grass, 9, 38), roughness: 0.88 })),
  );
  await maybeYield();
  islandLawn.position.set(276, 0.06, 0);
  await maybeYield();
  islandLawn.receiveShadow = true;
  await maybeYield();
  scene.add(islandLawn);

  // Repeated along the strip: one map stretched over 234 m streaked the surface
  // into long diagonal bands at eye height.
  // One metre-per-repeat in both axes: 6 m. The main road was 6 m across and
  // 9 m along, and the link roads reused the same material on a 46 by 12 plate,
  // so their grain ran at 23 m by 0.5 m. Where the two plates met the asphalt
  // changed scale and direction across the join and the seam read as a step.
  const islandAsphaltMat = pool.trackMat(new THREE.MeshStandardMaterial({ map: withRepeat(textures.roadV, 2, 39), roughness: 0.85 }));
  await maybeYield();
  const islandRoadNS = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(12, 0.14, 234)), islandAsphaltMat);
  await maybeYield();
  islandRoadNS.position.set(264, 0.12, 0);
  await maybeYield();
  islandRoadNS.receiveShadow = true;
  await maybeYield();
  scene.add(islandRoadNS);

  // The island road had no markings at all: one grey strip, which at eye height
  // is the largest surface on screen and reads as a car park. Edge lines and a
  // dashed centre line, the same paint the mainland carriageways use.
  const islandPaintMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.7 }));
  // Edge lines stop either side of each junction mouth, so no white line runs
  // across a side road.
  [[-116, -64], [-48, 48], [64, 116]].forEach(([z0, z1]) => {
    [-5.2, 5.2].forEach((ex) => {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, z1 - z0), islandPaintMat);
      edge.position.set(264 + ex, 0.2, (z0 + z1) / 2);
      scene.add(edge);
    });
  });
  await maybeYield();
  for (let dz = -110; dz <= 110; dz += 9) {
    if (Math.abs(Math.abs(dz) - 56) < 9) continue;
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 3.4), islandPaintMat);
    dash.position.set(264, 0.2, dz);
    scene.add(dash);
  }

  await maybeYield();
  const islandLinkMat = pool.trackMat(
    new THREE.MeshStandardMaterial({ map: withRepeat(textures.roadV, 8, 2), roughness: 0.85 }),
  );
  [-56, 56].forEach((bz) => {
    const link = new THREE.Mesh(pool.trackGeo(new THREE.BoxGeometry(46, 0.14, 12)), islandLinkMat);
    // 6 mm proud of the main strip: the two plates used to share the exact same
    // top plane where they cross, which is a depth-fight waiting to shimmer.
    link.position.set(269, 0.126, bz);
    link.receiveShadow = true;
    scene.add(link);
    for (let lx = 248; lx <= 290; lx += 9) {
      if (Math.abs(lx - 264) < 8) continue;
      const lDash = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.02, 0.18), islandPaintMat);
      lDash.position.set(lx, 0.2, bz);
      scene.add(lDash);
    }
  });

  // [plan] These two suspension bridges become ONE pier, and that is the
  // approved plan, not a loss: the plan has a single 11 m pier from the
  // waterline (x 186) to the island's near edge (x 444), on the axis at z 131.5.
  // The new island starts at z -29.5, so the southern bridge here (z -56) would
  // end in open water even if the pier did not replace it. Do not restore them.
  // 2 Suspension Bridges connecting Mainland Corniche (x=175) to Palm Island (x=257)
  [
    { cx: 216, cz: -56 },
    { cx: 216, cz: 56 },
  ].forEach((sb) => {
    const bridge = createSuspensionBridge(sb.cx, sb.cz, 82, 12, 3.4, pool);
    scene.add(bridge);
    bridges.push({
      centerX: sb.cx,
      centerZ: sb.cz,
      axis: 'x',
      flatLen: 50,
      rampLen: 16,
      width: 12,
      deckY: 3.4,
      kind: 'suspension',
    });
  });

  // 2 Elevated City Overpasses ("كباري علوية") drivable on top AND open underneath
  [
    // Shifted east off the hospital block: its west ramp used to cross the
    // hospital's whole frontage, so the doors sat under a deck.
    { cx: -20, cz: 0, axis: 'x' as const },
    { cx: 56, cz: -56, axis: 'z' as const },
  ].forEach((ov) => {
    // The deck is high enough to walk and drive under in daylight: at 6.2 m its
    // underside sat just above head height and read as a black ceiling across
    // the road in front of the hospital.
    const overpass = createCityOverpass(ov.cx, ov.cz, ov.axis, 36, 31, 11, 10.6, pool);
    scene.add(overpass);
    bridges.push({
      centerX: ov.cx,
      centerZ: ov.cz,
      axis: ov.axis,
      flatLen: 36,
      rampLen: 31,
      width: 11,
      deckY: 10.6,
      kind: 'overpass',
    });
  });

  // Palm Island Resort Towers, Helipad, Villas, Flag & Stunt Ramps
  const resortBuildings = [
    { x: 290, z: -86, w: 18, d: 20, h: 32, helipad: true },
    { x: 290, z: 0, w: 20, d: 24, h: 24, helipad: true },
    { x: 290, z: 86, w: 18, d: 20, h: 30, helipad: false },
  ];
  await maybeYield();
  resortBuildings.forEach((rb, rIdx) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(rb.w, rb.h, rb.d), buildingMats[(rIdx + 1) % buildingMats.length]);
    mesh.position.set(rb.x, 0.2 + rb.h / 2, rb.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(rb.w + 0.5, 0.6, rb.d + 0.5),
      pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 })),
    );
    cap.position.set(rb.x, 0.2 + rb.h + 0.3, rb.z);
    scene.add(mesh, cap);
    const roofY = 0.2 + rb.h + 0.6;
    if (rb.helipad) {
      const pad = createRooftopHelipad(10, pool);
      pad.position.set(rb.x, roofY, rb.z);
      scene.add(pad);
    } else {
      const rp = createRooftopDetails(rb.w, rb.d, roofY, pool);
      rp.position.set(rb.x, 0, rb.z);
      scene.add(rp);
    }
    const adFace = createWallBanner(rIdx === 0 ? textures.brandAssets.alarabiyaAd : textures.brandAssets.ogBanner, 4.4, false);
    adFace.position.set(rb.x - rb.w / 2 - 0.1, 10, rb.z);
    adFace.rotation.y = -Math.PI / 2;
    scene.add(adFace);
    addBuilding({ x: rb.x, z: rb.z, w: rb.w, d: rb.d, h: rb.h, roofY });
  });

  // Mission 10: the gate the guards close behind you, its booth, and the four
  // drones that watch the approach.
  // The driveway the barrier actually blocks: paved from the coastal road to
  // the tower forecourt, so the gate stands on tarmac and not on lawn.
  const driveMat = pool.trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3f4550, roughness: 0.95, metalness: 0.0 }),
  );
  await maybeYield();
  const driveway = new THREE.Mesh(new THREE.BoxGeometry(36, 0.12, 9.0), driveMat);
  await maybeYield();
  driveway.position.set(263.0, 0.26, -86);
  await maybeYield();
  driveway.receiveShadow = true;
  await maybeYield();
  scene.add(driveway);
  // Kerbs down both sides of the approach, stopping at the gate so the apron
  // beyond it is open tarmac a car can turn on.
  [-90.6, -81.4].forEach((kz) => {
    const kerb = new THREE.Mesh(
      new THREE.BoxGeometry(23, 0.16, 0.4),
      pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.9 })),
    );
    kerb.position.set(256.5, 0.28, kz);
    scene.add(kerb);
  });
  // The apron in front of the tower: the drive continues past the barrier to the
  // building's west face, so the gate is a gate and not a wall.
  const apronMat = pool.trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.95, metalness: 0.0 }),
  );
  await maybeYield();
  const apron = new THREE.Mesh(new THREE.BoxGeometry(13, 0.12, 20), apronMat);
  await maybeYield();
  apron.position.set(274.5, 0.26, -86);
  await maybeYield();
  apron.receiveShadow = true;
  await maybeYield();
  scene.add(apron);
  // Service yard behind the tower's north face, reached from the apron, where
  // the lift stands out of the drive.
  const yard = new THREE.Mesh(new THREE.BoxGeometry(27, 0.12, 12), apronMat);
  await maybeYield();
  yard.position.set(288.5, 0.26, -102);
  await maybeYield();
  yard.receiveShadow = true;
  await maybeYield();
  scene.add(yard);
  await maybeYield();
  const yardLink = new THREE.Mesh(new THREE.BoxGeometry(9, 0.12, 6.2), apronMat);
  await maybeYield();
  yardLink.position.set(277.5, 0.26, -93.1);
  await maybeYield();
  yardLink.receiveShadow = true;
  await maybeYield();
  scene.add(yardLink);

  await maybeYield();
  const towerGate = createTowerGate(pool);
  await maybeYield();
  towerGate.position.set(268.0, 0.28, -86);
  await maybeYield();
  towerGate.rotation.y = Math.PI / 2;
  await maybeYield();
  scene.add(towerGate);

  // The booth sits at the end of the arm, on the driver's side of a car
  // pulling up, with its window facing that car.
  const guardBooth = createGuardBooth(pool);
  await maybeYield();
  guardBooth.position.set(266.4, 0.28, -80.15);
  await maybeYield();
  guardBooth.rotation.y = 0;
  await maybeYield();
  scene.add(guardBooth);

  // Four drones on a loose circuit over the approach road, all at the same
  // height, so they read as one patrol and not as scattered debris.
  [
    { x: 267.6, y: 8.0, z: -90.8 },
    { x: 265.4, y: 8.0, z: -86.0 },
    { x: 267.0, y: 8.0, z: -81.2 },
    { x: 269.4, y: 8.0, z: -85.4 },
  ].forEach((d, di) => {
    const drone = createWatchDrone(pool);
    drone.position.set(d.x, d.y, d.z);
    drone.rotation.y = di * 0.7;
    drone.scale.setScalar(1.15);
    scene.add(drone);
  });

  // The apron has to arrive somewhere: a recessed entrance in the tower's west
  // face with glass doors, a canopy over the drop-off and a lit sign.
  const entryMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.55, metalness: 0.35 }));
  await maybeYield();
  const recess = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.8, 6.4), entryMat);
  await maybeYield();
  recess.position.set(281.05, 2.1, -86);
  await maybeYield();
  scene.add(recess);
  [-1.1, 1.1].forEach((dz) => {
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 2.7, 2.0),
      new THREE.MeshStandardMaterial({ color: 0xcfe3ea, emissive: 0x9fd3d8, emissiveIntensity: 0.35, roughness: 0.2, metalness: 0.1 }),
    );
    leaf.position.set(280.86, 1.5, -86 + dz);
    scene.add(leaf);
  });
  await maybeYield();
  const doorMullion = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.7, 0.16), entryMat);
  await maybeYield();
  doorMullion.position.set(280.84, 1.5, -86);
  await maybeYield();
  scene.add(doorMullion);
  await maybeYield();
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 7.2), pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.8 })));
  await maybeYield();
  canopy.position.set(279.4, 3.72, -86);
  await maybeYield();
  canopy.castShadow = true;
  await maybeYield();
  scene.add(canopy);
  await maybeYield();
  const canopyLip = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.2), entryMat);
  await maybeYield();
  canopyLip.position.set(279.4, 3.6, -89.5);
  await maybeYield();
  scene.add(canopyLip);
  await maybeYield();
  const entrySign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 0.55),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
  );
  await maybeYield();
  entrySign.position.set(280.88, 3.34, -86);
  await maybeYield();
  entrySign.rotation.y = -Math.PI / 2;
  await maybeYield();
  scene.add(entrySign);
  await maybeYield();
  const entryLight = new THREE.PointLight(0xfff2d8, 90, 14, 2);
  await maybeYield();
  entryLight.position.set(279.6, 3.4, -86);
  await maybeYield();
  scene.add(entryLight);

  // A service yard is enclosed: a wall round the paving, open only where the
  // link road comes in, so it reads as a yard and not a slab in a field.
  const yardFenceMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.9 }));
  await maybeYield();
  const yardFenceCap = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.8 }));
  await maybeYield();
  const yardFence = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, d), yardFenceMat);
    m.position.set(x, 1.3, z);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    const c = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.14, d + 0.12), yardFenceCap);
    c.position.set(x, 2.44, z);
    scene.add(c);
  };
  await maybeYield();
  yardFence(0.3, 12, 275, -102); // west
  yardFence(0.3, 12, 302, -102); // east
  yardFence(27.3, 0.3, 288.5, -108); // north
  yardFence(21, 0.3, 291.5, -96.15); // south, up against the tower's north face

  // Mission 11: the service lift, the landing it opens onto, the stair up to
  // the top floor. It stands in the service yard behind the tower's north face,
  // out of the gate's sightline, so nothing stands in the drive.
  const serviceLift = createServiceLift(34.4);
  await maybeYield();
  serviceLift.position.set(290, 0.2, -97.5);
  await maybeYield();
  serviceLift.rotation.y = -Math.PI / 2;
  await maybeYield();
  scene.add(serviceLift);

  // The landing is an enclosed lift lobby, not a slab on stilts: floor, four
  // walls with a doorway to the stairs and one to the shaft, and a roof.
  const lobbyMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x8b96a1, roughness: 0.86 }));
  await maybeYield();
  const landing = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.4, 6.4), lobbyMat);
  await maybeYield();
  landing.position.set(290, 29.8, -101.6);
  await maybeYield();
  landing.castShadow = true;
  await maybeYield();
  landing.receiveShadow = true;
  await maybeYield();
  scene.add(landing);
  await maybeYield();
  rooftops.push({ x: 290, z: -101.6, w: 6.2, d: 6.4, y: 30.0 });

  await maybeYield();
  const lobbyWall = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.8, d), lobbyMat);
    m.position.set(x, 31.4, z);
    m.castShadow = true;
    scene.add(m);
  };
  await maybeYield();
  lobbyWall(0.2, 6.4, 286.9, -101.6); // west, with the lit strip below
  // East wall, doorway at the stairs (z -100.6 to -98.2).
  lobbyWall(0.2, 2.0, 293.1, -103.8);
  await maybeYield();
  lobbyWall(0.2, 2.0, 293.1, -99.4);
  // North wall, doorway to the lift shaft (x 288.9-290.9).
  lobbyWall(2.7, 0.2, 287.65, -104.8);
  await maybeYield();
  lobbyWall(2.2, 0.2, 291.2, -104.8);
  // South wall, solid, against the tower.
  lobbyWall(6.4, 0.2, 290, -98.4);
  await maybeYield();
  const lobbyRoof = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.2, 6.6), lobbyMat);
  await maybeYield();
  lobbyRoof.position.set(290, 32.9, -101.6);
  await maybeYield();
  lobbyRoof.castShadow = true;
  await maybeYield();
  scene.add(lobbyRoof);

  // Lit window band on the west face so the landing reads from the yard.
  const lobbyGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 1.0),
    new THREE.MeshStandardMaterial({ color: 0xfff7ed, emissive: 0xfbbf24, emissiveIntensity: 0.75, roughness: 0.3 }),
  );
  await maybeYield();
  lobbyGlass.position.set(286.74, 31.3, -101.6);
  await maybeYield();
  lobbyGlass.rotation.y = -Math.PI / 2;
  await maybeYield();
  scene.add(lobbyGlass);
  await maybeYield();
  const lobbyGlassN = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 1.0),
    new THREE.MeshStandardMaterial({ color: 0xfff7ed, emissive: 0xfbbf24, emissiveIntensity: 0.75, roughness: 0.3 }),
  );
  await maybeYield();
  lobbyGlassN.position.set(290, 31.3, -104.82);
  await maybeYield();
  scene.add(lobbyGlassN);
  // Door frame on the stair side, so the opening reads as a door.
  const doorFrameMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 }));
  [
    { w: 0.24, d: 0.12, x: 293.1, z: -102.8 },
    { w: 0.24, d: 0.12, x: 293.1, z: -100.4 },
    { w: 0.24, d: 2.52, x: 293.1, z: -101.6, y: 32.35 },
  ].forEach((f) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(f.w, f.y ? 0.12 : 2.35, f.d), doorFrameMat);
    m.position.set(f.x, f.y ?? 31.18, f.z);
    scene.add(m);
  });
  await maybeYield();
  const lobbyLight = new THREE.PointLight(0xfff2d8, 160, 16, 2);
  await maybeYield();
  lobbyLight.position.set(290, 32.3, -101.6);
  await maybeYield();
  scene.add(lobbyLight);

  await maybeYield();
  const railMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.6 }));

  // Eight steps from the landing to the roof cap (32.6), each one a surface the
  // player can actually stand on. They climb east, away from the yard.
  const stepMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 }));
  await maybeYield();
  for (let i = 0; i < 8; i++) {
    const stepY = 30.325 + i * 0.325;
    const stepX = 293.3 + i * 0.5;
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 1.6), stepMat);
    step.position.set(stepX + 0.25, stepY - 0.17, -101.6);
    step.castShadow = true;
    step.receiveShadow = true;
    scene.add(step);
    rooftops.push({ x: stepX + 0.25, z: -101.6, w: 0.5, d: 1.6, y: stepY });
  }
  await maybeYield();
  const stairRail = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 0.1), railMat);
  await maybeYield();
  stairRail.position.set(295.5, 31.9, -100.8);
  await maybeYield();
  stairRail.rotation.z = 0.58;
  await maybeYield();
  scene.add(stairRail);

  // The top floor itself: a lit penthouse box on the roof, clear of the pad.
  const penthouse = new THREE.Mesh(
    new THREE.BoxGeometry(12, 3.4, 4),
    pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.75 })),
  );
  await maybeYield();
  penthouse.position.set(292, 34.3, -94);
  await maybeYield();
  penthouse.castShadow = true;
  await maybeYield();
  scene.add(penthouse);
  await maybeYield();
  const penthouseGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(11.2, 1.5),
    pool.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.55,
        roughness: 0.25,
      }),
    ),
  );
  await maybeYield();
  penthouseGlass.position.set(292, 34.7, -91.98);
  await maybeYield();
  scene.add(penthouseGlass);

  // Mission 12: the ward beside the hospital door, where Aseela is in the bed.
  const hospitalWard = createHospitalWard(pool);
  await maybeYield();
  hospitalWard.position.set(-84, 0.2, 14.3);
  await maybeYield();
  scene.add(hospitalWard);

  // The hospital corridor: the room is not a box standing on a plaza, it is the
  // end of a ward corridor. This runs from the ward door north to the hospital
  // doors, so a player who respawns here has walls, a ceiling and one way out
  // they can see from where they stand.
  const corrWallMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xcdd6d2, roughness: 0.9 }));
  await maybeYield();
  const corrFloorMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x9a9284, roughness: 0.8 }));
  await maybeYield();
  const corrCeilMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xdbe2e7, roughness: 0.95 }));
  await maybeYield();
  const corrDoorMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x8fa0ab, roughness: 0.6, metalness: 0.2 }));
  await maybeYield();
  const corrLightMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

  await maybeYield();
  const corrFloor = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 7.6), corrFloorMat);
  await maybeYield();
  corrFloor.position.set(-84, 0.26, 22.6);
  await maybeYield();
  corrFloor.receiveShadow = true;
  await maybeYield();
  scene.add(corrFloor);
  await maybeYield();
  const corrCeil = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 7.6), corrCeilMat);
  await maybeYield();
  corrCeil.position.set(-84, 3.34, 22.6);
  await maybeYield();
  scene.add(corrCeil);
  // Side walls, built around doorways so the corridor reads as a hospital floor.
  const corrWall = (d: number, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.1, d), corrWallMat);
    m.position.set(x, 1.8, z);
    m.castShadow = true;
    scene.add(m);
  };
  [-85.9, -82.1].forEach((wx) => {
    corrWall(2.0, wx, 20.0);
    corrWall(1.2, wx, 22.6);
    corrWall(2.0, wx, 25.0);
  });
  // Doors in the west openings. The east opening at the middle of the run is
  // left open: that is the way out, and it is visible from the ward door.
  [-85.9].forEach((wx) => {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.15, 0.95), corrDoorMat);
    door.position.set(wx + 0.12, 1.35, 21.55);
    scene.add(door);
  });
  await maybeYield();
  const doorE = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.15, 0.95), corrDoorMat);
  await maybeYield();
  doorE.position.set(-82.22, 1.35, 21.55);
  await maybeYield();
  scene.add(doorE);
  await maybeYield();
  const doorW = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.15, 0.95), corrDoorMat);
  await maybeYield();
  doorW.position.set(-85.78, 1.35, 23.65);
  await maybeYield();
  scene.add(doorW);
  // North end closed, so the only way out is the lit one.
  corrWall(3.8, -84, 26.4);
  // Ceiling strip lights down the corridor.
  [20.6, 23.2, 25.4].forEach((lz) => {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.28), corrLightMat);
    strip.position.set(-84, 3.24, lz);
    scene.add(strip);
    const lamp = new THREE.PointLight(0xeaf2ff, 26, 9, 2);
    lamp.position.set(-84, 3.0, lz);
    scene.add(lamp);
  });
  // The way out, lit green and readable from the ward door: an open doorway on
  // the east side of the run, out to the hospital plaza.
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 0.3),
    new THREE.MeshBasicMaterial({ color: 0x22c55e }),
  );
  await maybeYield();
  exitSign.position.set(-82.14, 2.6, 23.65);
  await maybeYield();
  exitSign.rotation.y = -Math.PI / 2;
  await maybeYield();
  scene.add(exitSign);
  await maybeYield();
  const exitHousing = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 1.15), corrDoorMat);
  await maybeYield();
  exitHousing.position.set(-82.05, 2.6, 23.65);
  await maybeYield();
  scene.add(exitHousing);
  await maybeYield();
  const exitGlow = new THREE.PointLight(0x86efac, 18, 7, 2);
  await maybeYield();
  exitGlow.position.set(-82.4, 2.4, 23.65);
  await maybeYield();
  scene.add(exitGlow);

  // Corridor furniture: the four things that make a hospital floor read as one
  // rather than a corridor of blank walls. All of it sits on the west side so
  // the run to the exit stays clear.
  const corrSteelMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xb6bec6, roughness: 0.42, metalness: 0.55 }));
  await maybeYield();
  const corrDarkMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x2f3a44, roughness: 0.7 }));
  await maybeYield();
  const corrPlateMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xeef2f5, roughness: 0.8 }));

  await maybeYield();
  const labelTexture = (text: string, fg: string, bg: string) => {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 128;
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = fg;
      ctx.font = 'bold 76px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'rtl';
      ctx.fillText(text, cv.width / 2, cv.height / 2 + 4);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  // 1. Handrail down the west wall, at hip height, on two brackets.
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 5.4, 8), corrSteelMat);
  await maybeYield();
  rail.rotation.x = Math.PI / 2;
  await maybeYield();
  rail.position.set(-85.68, 0.95, 22.4);
  await maybeYield();
  rail.castShadow = true;
  await maybeYield();
  scene.add(rail);
  [20.6, 22.4, 24.2].forEach((rz) => {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.05), corrSteelMat);
    bracket.position.set(-85.76, 0.95, rz);
    scene.add(bracket);
  });

  // 2. A numbered door: plate on the jamb, number on a small panel.
  const numberPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.24),
    new THREE.MeshBasicMaterial({ map: labelTexture('٤', '#0f172a', '#f8fafc') }),
  );
  await maybeYield();
  numberPlate.position.set(-85.62, 2.02, 21.55);
  await maybeYield();
  numberPlate.rotation.y = Math.PI / 2;
  await maybeYield();
  scene.add(numberPlate);
  await maybeYield();
  const plateBacking = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.4), corrPlateMat);
  await maybeYield();
  plateBacking.position.set(-85.66, 2.02, 21.55);
  await maybeYield();
  scene.add(plateBacking);

  // 3. A trolley against the east wall, with a folded blanket on its lower shelf.
  const trolley = new THREE.Group();
  await maybeYield();
  const tTop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 1.1), corrDarkMat);
  await maybeYield();
  tTop.position.y = 0.86;
  await maybeYield();
  trolley.add(tTop);
  await maybeYield();
  const tShelf = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 1.05), corrSteelMat);
  await maybeYield();
  tShelf.position.y = 0.34;
  await maybeYield();
  trolley.add(tShelf);
  // A folded blanket that hangs over the shelf edge, so a player looking down
  // the corridor sees cloth on the trolley and not just a glass side table.
  const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.7), pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xcfd8de, roughness: 0.98 })));
  await maybeYield();
  blanket.position.set(0, 0.44, 0.06);
  await maybeYield();
  trolley.add(blanket);
  [[-0.27, -0.5], [0.27, -0.5], [-0.27, 0.5], [0.27, 0.5]].forEach(([wx, wz]) => {
    // Legs first, or the shelves read as plates floating in the air.
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.8, 6), corrSteelMat);
    leg.position.set(wx, 0.46, wz);
    trolley.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 10), corrDarkMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.06, wz);
    trolley.add(wheel);
  });
  await maybeYield();
  const tHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 6), corrSteelMat);
  await maybeYield();
  tHandle.rotation.z = Math.PI / 2;
  await maybeYield();
  tHandle.position.set(0, 1.02, -0.52);
  await maybeYield();
  trolley.add(tHandle);
  await maybeYield();
  trolley.position.set(-82.55, 0, 24.9);
  await maybeYield();
  trolley.traverse((o) => { o.castShadow = true; });
  await maybeYield();
  scene.add(trolley);

  // 4. A wall sign with an arrow, on the west wall facing the corridor.
  const arrowSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 0.3),
    new THREE.MeshBasicMaterial({ map: labelTexture('الأشعة ←', '#f8fafc', '#0e7490') }),
  );
  // Fitted to the wall panel between the two doorways, so no jamb cuts it off.
  arrowSign.position.set(-85.74, 2.35, 20.0);
  await maybeYield();
  arrowSign.rotation.y = Math.PI / 2;
  await maybeYield();
  scene.add(arrowSign);
  await maybeYield();
  const arrowBack = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.36, 1.26), corrDarkMat);
  await maybeYield();
  arrowBack.position.set(-85.78, 2.35, 20.0);
  await maybeYield();
  scene.add(arrowBack);

  // The hospital itself. The ward and the corridor were surfaces with nothing
  // around them, so from the street there was no building and from the ward
  // there was no inside. This is the shell: a south facade on the street with
  // the ward's own window in it, side and back walls, and a roof, so the ward
  // and the corridor are rooms in a hospital and not a platform in the sky.
  const hospWallMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xd5c9ae, roughness: 0.9 }));
  await maybeYield();
  const hospTrimMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x9a9184, roughness: 0.86 }));
  await maybeYield();
  const hospGlassMat = pool.trackMat(
    new THREE.MeshStandardMaterial({ color: 0x6d838a, emissive: 0x39525a, emissiveIntensity: 0.3, roughness: 0.3, metalness: 0.1 }),
  );
  await maybeYield();
  const revealMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x241f19, roughness: 0.95 }));
  await maybeYield();
  const hospFrameMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x4a4136, roughness: 0.5, metalness: 0.45 }));
  await maybeYield();
  const doorGlassMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a8a2,
      emissive: 0x2b3a36,
      emissiveIntensity: 0.3,
      roughness: 0.16,
      metalness: 0.2,
      transparent: true,
      opacity: 0.66,
    }),
  );
  await maybeYield();
  const hospH = 8.6;
  await maybeYield();
  const shellWall = (w: number, h: number, d: number, x: number, y: number, z: number, mat = hospWallMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  // South facade on the street, in two runs either side of the ward's window.
  shellWall(5.5, hospH, 0.4, -89.25, hospH / 2 + 0.2, 12.0);
  await maybeYield();
  shellWall(5.5, hospH, 0.4, -78.75, hospH / 2 + 0.2, 12.0);
  // Above the ward only: the ward's own south wall is the facade at this span,
  // so this piece starts at the ward's ceiling and closes the gap to the roof.
  shellWall(5.0, hospH - 3.2, 0.4, -84, 3.2 + (hospH - 3.2) / 2 + 0.2, 12.0);
  // Side and back walls.
  shellWall(0.4, hospH, 24, -92, hospH / 2 + 0.2, 24);
  await maybeYield();
  shellWall(0.4, hospH, 24, -76, hospH / 2 + 0.2, 24);
  await maybeYield();
  shellWall(16.4, hospH, 0.4, -84, hospH / 2 + 0.2, 36);
  // The shell's back wall, cut for the same service gate the interior has, so
  // the way out reads from the street instead of a wall with a seam in it.
  const hospGateW = 2.5;
  const hospBackSeg = (16.4 - hospGateW) / 2;
  shellWall(hospBackSeg, hospH, 0.4, -84 - (hospGateW / 2 + hospBackSeg / 2), hospH / 2 + 0.2, 36);
  shellWall(hospBackSeg, hospH, 0.4, -84 + (hospGateW / 2 + hospBackSeg / 2), hospH / 2 + 0.2, 36);
  // Lintel over the gate, so the opening is a doorway and not a missing panel.
  shellWall(hospGateW + 1.0, 0.6, 0.4, -84, hospH - 0.3 + 0.2, 36, hospTrimMat);
  // Roof, and a parapet so the edge reads as a building and not a cut plane.
  const hospRoof = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.3, 24.4), hospTrimMat);
  await maybeYield();
  hospRoof.position.set(-84, hospH + 0.2, 24);
  await maybeYield();
  hospRoof.castShadow = true;
  await maybeYield();
  scene.add(hospRoof);
  await maybeYield();
  shellWall(16.6, 0.5, 0.3, -84, hospH + 0.55, 12.1, hospTrimMat);
  await maybeYield();
  shellWall(16.6, 0.5, 0.3, -84, hospH + 0.55, 35.9, hospTrimMat);
  // Window bands on the street facade, clear of the ward's own window.
  // Two rows of windows, not three: the top of the facade is the sign zone, and
  // a third row ran a band and its sill straight through the crescent panel.
  [-89.3, -78.7].forEach((wx) => {
    [2.2, 4.4].forEach((wy) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(3.86, 1.34, 0.14), hospFrameMat);
      frame.position.set(wx, wy, 11.86);
      scene.add(frame);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 1.02), hospGlassMat);
      win.position.set(wx, wy, 11.78);
      win.rotation.y = Math.PI;
      scene.add(win);
      // Two lights per band, so the glazing reads as windows and not as pale panels.
      [-1.17, 0, 1.17].forEach((mx) => {
        const mull = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.06, 0.1), hospFrameMat);
        mull.position.set(wx + mx, wy, 11.77);
        scene.add(mull);
      });
      const sill = new THREE.Mesh(new THREE.BoxGeometry(3.94, 0.14, 0.24), hospTrimMat);
      sill.position.set(wx, wy - 0.72, 11.82);
      scene.add(sill);
    });
  });
  // The entrance: a recess with depth, two glazed leaves with frames and a
  // mullion between them, and a canopy lit from underneath. The old front was
  // one dark opening with a bright pool on it and a red bar above, which read as
  // a hole with a light-sabre over it rather than a hospital door.
  const reveal = new THREE.Mesh(new THREE.BoxGeometry(4.0, 3.1, 0.6), revealMat);
  await maybeYield();
  reveal.position.set(-80.2, 1.55, 12.06);
  await maybeYield();
  scene.add(reveal);
  [-80.92, -79.48].forEach((dx) => {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.42, 0.05), doorGlassMat);
    leaf.position.set(dx, 1.3, 11.74);
    scene.add(leaf);
    const bar = (w: number, h: number, ox: number, oy: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), hospFrameMat);
      m.position.set(dx + ox, 1.3 + oy, 11.72);
      scene.add(m);
    };
    bar(1.44, 0.1, 0, 1.24);
    bar(1.44, 0.14, 0, -1.24);
    bar(0.1, 2.58, -0.67, 0);
    bar(0.1, 2.58, 0.67, 0);
    bar(1.44, 0.07, 0, 0.52);
  });
  await maybeYield();
  const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.17, 2.7, 0.16), hospFrameMat);
  await maybeYield();
  mullion.position.set(-80.2, 1.35, 11.7);
  await maybeYield();
  scene.add(mullion);
  await maybeYield();
  const canopy2 = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.24, 2.6), hospTrimMat);
  await maybeYield();
  canopy2.position.set(-80.2, 3.52, 10.6);
  await maybeYield();
  canopy2.castShadow = true;
  await maybeYield();
  scene.add(canopy2);
  // The canopy's own lit soffit carries the entrance light: an emissive panel
  // under it, not a point light, because this engine's point lights ignore walls
  // and one here would wash the ward out through its east wall.
  const canopySoffit = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 2.2), new THREE.MeshBasicMaterial({ color: 0xfdf1de }));
  await maybeYield();
  canopySoffit.position.set(-80.2, 3.39, 10.6);
  await maybeYield();
  canopySoffit.rotation.x = Math.PI / 2;
  await maybeYield();
  scene.add(canopySoffit);
  // A plinth across the base, so the facade is not one pale slab top to bottom.
  const plinthMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x8b8172, roughness: 0.92 }));
  // The plinth runs either side of the ward, not across it: the ward's window
  // sill is at 1.15 and a full-width band covered the bottom of the glass.
  shellWall(5.4, 1.1, 0.5, -89.3, 0.75, 11.95, plinthMat);
  await maybeYield();
  shellWall(5.4, 1.1, 0.5, -78.7, 0.75, 11.95, plinthMat);
  // The name, painted on a canvas so it is real text and not a coloured bar.
  const nameCanvas = document.createElement('canvas');
  await maybeYield();
  nameCanvas.width = 1024;
  await maybeYield();
  nameCanvas.height = 160;
  await maybeYield();
  const nctx = nameCanvas.getContext('2d');
  await maybeYield();
  if (nctx) {
    nctx.fillStyle = '#221d16';
    nctx.fillRect(0, 0, 1024, 160);
    nctx.fillStyle = '#f8fafc';
    nctx.font = 'bold 96px "Cairo", "Tajawal", "Arial", sans-serif';
    nctx.textAlign = 'center';
    nctx.textBaseline = 'middle';
    nctx.fillText('مستشفى المدينة العام', 512, 84);
  }
  await maybeYield();
  const nameTex = new THREE.CanvasTexture(nameCanvas);
  await maybeYield();
  nameTex.colorSpace = THREE.SRGBColorSpace;
  await maybeYield();
  const nameBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(6.2, 0.97),
    new THREE.MeshBasicMaterial({ map: nameTex }),
  );
  // A fascia for the board to sit on, rather than a plane floating on the wall.
  const nameFascia = new THREE.Mesh(
    new THREE.BoxGeometry(6.9, 1.34, 0.3),
    pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x241f19, roughness: 0.7 })),
  );
  await maybeYield();
  nameFascia.position.set(-80.2, 4.45, 11.9);
  await maybeYield();
  nameFascia.castShadow = true;
  await maybeYield();
  scene.add(nameFascia);
  await maybeYield();
  nameBoard.position.set(-80.2, 4.45, 11.72);
  await maybeYield();
  nameBoard.rotation.y = Math.PI;
  await maybeYield();
  scene.add(nameBoard);
  // A crescent panel above the fascia: from across the road the building says
  // hospital before the lettering is readable.
  const crescentCanvas = document.createElement('canvas');
  await maybeYield();
  crescentCanvas.width = 256;
  await maybeYield();
  crescentCanvas.height = 256;
  await maybeYield();
  const cctx = crescentCanvas.getContext('2d');
  await maybeYield();
  if (cctx) {
    // Deep red field, not bright: a bright field is what washed out in the sun.
    cctx.fillStyle = '#7f1d1d';
    cctx.fillRect(0, 0, 256, 256);
    // A real crescent: a thick white disc with a same-colour disc taken out of
    // its right side, offset far enough to leave a body, not a sliver.
    cctx.fillStyle = '#f8fafc';
    cctx.beginPath();
    cctx.arc(124, 128, 92, 0, Math.PI * 2);
    cctx.fill();
    cctx.fillStyle = '#7f1d1d';
    cctx.beginPath();
    cctx.arc(176, 122, 78, 0, Math.PI * 2);
    cctx.fill();
  }
  await maybeYield();
  const crescentTex = new THREE.CanvasTexture(crescentCanvas);
  await maybeYield();
  crescentTex.colorSpace = THREE.SRGBColorSpace;
  await maybeYield();
  const crescentPanel = new THREE.Mesh(
    new THREE.BoxGeometry(3.0, 3.0, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.7 }),
  );
  await maybeYield();
  crescentPanel.position.set(-80.2, 6.85, 11.9);
  await maybeYield();
  scene.add(crescentPanel);
  await maybeYield();
  const crescentFace = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9), new THREE.MeshBasicMaterial({ map: crescentTex }));
  await maybeYield();
  crescentFace.position.set(-80.2, 6.85, 11.79);
  await maybeYield();
  crescentFace.rotation.y = Math.PI;
  await maybeYield();
  scene.add(crescentFace);
  // Behind the doors: a lit reception, so the doorway reads as a way in.
  const lobbyBack = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 3.0, 0.2),
    pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xe8eef2, emissive: 0xdfe8ee, emissiveIntensity: 0.28, roughness: 0.9 })),
  );
  await maybeYield();
  lobbyBack.position.set(-80.2, 1.5, 14.2);
  await maybeYield();
  scene.add(lobbyBack);
  await maybeYield();
  const receptionDesk = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 1.05, 0.7),
    pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7 })),
  );
  await maybeYield();
  receptionDesk.position.set(-80.2, 0.72, 13.2);
  await maybeYield();
  scene.add(receptionDesk);
  // No point light in the lobby: this engine has no shadowed point lights, and
  // one here lit the ward straight through its east wall and washed the room
  // out. The emissive back wall carries the "lit reception" on its own.
  const lobbyBackGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 2.4),
    new THREE.MeshBasicMaterial({ color: 0xf1f7fb }),
  );
  await maybeYield();
  lobbyBackGlow.position.set(-80.2, 1.6, 14.05);
  await maybeYield();
  lobbyBackGlow.rotation.y = Math.PI;
  await maybeYield();
  scene.add(lobbyBackGlow);

  // West flank. A blank pale wall from the side reads as an unfinished building,
  // so it gets a service door, a drainpipe, a band at each floor line, a vent
  // stack on the roof and one small sign.
  const flankDoor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 1.25), hospFrameMat);
  await maybeYield();
  flankDoor.position.set(-92.28, 1.2, 20.0);
  await maybeYield();
  scene.add(flankDoor);
  await maybeYield();
  const flankStep = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 1.6), hospTrimMat);
  await maybeYield();
  flankStep.position.set(-92.4, 0.3, 20.0);
  await maybeYield();
  scene.add(flankStep);
  [2.95, 5.75].forEach((by) => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 23.6), hospTrimMat);
    band.position.set(-92.26, by, 24);
    scene.add(band);
  });
  await maybeYield();
  const drainpipeMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x6b7378, roughness: 0.55, metalness: 0.35 }));
  await maybeYield();
  const drainpipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 8.5, 8), drainpipeMat);
  await maybeYield();
  drainpipe.position.set(-92.32, 4.35, 12.7);
  await maybeYield();
  scene.add(drainpipe);
  await maybeYield();
  const ventStack = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 2.6, 10), hospTrimMat);
  await maybeYield();
  ventStack.position.set(-90.6, hospH + 1.3, 30.4);
  await maybeYield();
  ventStack.castShadow = true;
  await maybeYield();
  scene.add(ventStack);
  await maybeYield();
  const ventCap = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.16, 10), hospFrameMat);
  await maybeYield();
  ventCap.position.set(-90.6, hospH + 2.62, 30.4);
  await maybeYield();
  scene.add(ventCap);
  await maybeYield();
  const flankSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.34),
    new THREE.MeshBasicMaterial({ map: labelTexture('خدمات', '#f8fafc', '#334155') }),
  );
  await maybeYield();
  flankSign.position.set(-92.28, 2.5, 25.6);
  await maybeYield();
  flankSign.rotation.y = -Math.PI / 2;
  await maybeYield();
  scene.add(flankSign);

  // The forecourt: a paved apron with a kerb line and joints, so the approach
  // reads as pavement a hospital stands on and not as a field of snow.
  const forecourtMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x74797c, roughness: 0.96 }));
  await maybeYield();
  const forecourt = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.07, 5.4), forecourtMat);
  await maybeYield();
  forecourt.position.set(-80.2, 0.235, 9.3);
  await maybeYield();
  forecourt.receiveShadow = true;
  await maybeYield();
  scene.add(forecourt);
  await maybeYield();
  const kerbLipMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x6e7073, roughness: 0.92 }));
  await maybeYield();
  const kerbLip = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.26, 0.34), kerbLipMat);
  await maybeYield();
  kerbLip.position.set(-80.2, 0.13, 6.75);
  await maybeYield();
  scene.add(kerbLip);
  await maybeYield();
  const jointMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x5b6063, roughness: 0.98 }));
  [-87.2, -84.4, -81.6, -78.8, -76.0].forEach((jx) => {
    const joint = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 5.2), jointMat);
    joint.position.set(jx, 0.272, 9.3);
    scene.add(joint);
  });
  await maybeYield();
  const jointZ = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.012, 0.06), jointMat);
  await maybeYield();
  jointZ.position.set(-80.2, 0.272, 9.3);
  await maybeYield();
  scene.add(jointZ);

  // An ambulance bay stripe and a ramp so the doors read as a way in.
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.14, 2.2), pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xb9c0c6, roughness: 0.9 })));
  await maybeYield();
  ramp.position.set(-80.2, 0.28, 10.9);
  await maybeYield();
  scene.add(ramp);

  // Palm Island Houses + Egyptian Flag + Stunt Ramps
  [-28, 28].forEach((vz, vIdx) => {
    const houseLod = createHouseLOD(textures.houseWall, textures.roofTile, vIdx === 0 ? 0xfef3c7 : 0xd1fae5, true, pool);
    houseLod.position.set(288, 0.2, vz);
    houseLod.rotation.y = -Math.PI / 2;
    scene.add(houseLod);
    lods.push(houseLod);
    addBuilding({ x: 288, z: vz, w: 10.2, d: 11.6, h: 7, roofY: 7.4, isHouse: true });
  });

  await maybeYield();
  const islandFlag = createEgyptFlagPole(textures.egyptFlag, 1.4, flagUniforms, pool);
  await maybeYield();
  islandFlag.position.set(274, 0.2, 0);
  await maybeYield();
  scene.add(islandFlag);

  await maybeYield();
  const islandRamp = createStuntRamp();
  await maybeYield();
  islandRamp.position.set(264, 0.2, -16);
  await maybeYield();
  islandRamp.rotation.y = 0;
  await maybeYield();
  scene.add(islandRamp);
  await maybeYield();
  ramps.push({ x: 264, z: -16, yaw: 0, width: 5.5, length: 7.5, height: 2.3 });

  await maybeYield();
  for (let pz = -115; pz <= 115; pz += 26) {
    const pW = createPalmTreeLOD(1.15, pool);
    pW.position.set(250, 0.16, pz);
    const pE = createPalmTreeLOD(1.15, pool);
    pE.position.set(303, 0.16, pz);
    scene.add(pW, pE);
    lods.push(pW, pE);
  }
  // Helipad ready for interactive flyable helicopter spawned in engine!

  // Roads (shared PlaneGeometries & Materials)
  const roadMatH = pool.trackMat(
    new THREE.MeshStandardMaterial({
      // Repeat by physical size: a 44 m x 12 m segment gets 11 x 3 tiles, so the
      // aggregate is the same size on the ground as it is on the intersection.
      map: withRepeat(textures.roadH, 11, 3),
      normalMap: useNormals ? withRepeat(textures.roadHNormal, 11, 3) : null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: useNormals ? withRepeat(textures.roadHRough, 11, 3) : null,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.18,
      color: new THREE.Color(2.1, 2.02, 1.9),
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  await maybeYield();
  const roadMatV = pool.trackMat(
    new THREE.MeshStandardMaterial({
      map: withRepeat(textures.roadV, 3, 11),
      normalMap: useNormals ? withRepeat(textures.roadVNormal, 3, 11) : null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: useNormals ? withRepeat(textures.roadVRough, 3, 11) : null,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.18,
      color: new THREE.Color(2.1, 2.02, 1.9),
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  await maybeYield();
  const interMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      map: withRepeat(textures.intersection, 3, 3),
      normalMap: useNormals ? withRepeat(textures.intersectionNormal, 3, 3) : null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: useNormals ? withRepeat(textures.intersectionRough, 3, 3) : null,
      roughness: 0.78,
      color: new THREE.Color(2.1, 2.02, 1.9),
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );

  await maybeYield();
  const roadHGeo = pool.trackGeo(new THREE.PlaneGeometry(44, ROAD_WIDTH));
  await maybeYield();
  const roadVGeo = pool.trackGeo(new THREE.PlaneGeometry(ROAD_WIDTH, 44));
  await maybeYield();
  const interGeo = pool.trackGeo(new THREE.PlaneGeometry(ROAD_WIDTH, ROAD_WIDTH));

  await maybeYield();
  for (const rz of ROAD_CENTERS) {
    for (const bx of BLOCK_CENTERS) {
      if (isBlockRemoved(bx)) continue;
      const seg = new THREE.Mesh(roadHGeo, roadMatH);
      seg.rotation.x = -Math.PI / 2;
      seg.position.set(bx, 0.02, rz);
      seg.receiveShadow = true;
      scene.add(seg);
    }
  }
  await maybeYield();
  for (const rx of ROAD_CENTERS) {
    if (isRoadRemoved(rx)) continue;
    for (const bz of BLOCK_CENTERS) {
      const seg = new THREE.Mesh(roadVGeo, roadMatV);
      seg.rotation.x = -Math.PI / 2;
      seg.position.set(rx, 0.02, bz);
      seg.receiveShadow = true;
      scene.add(seg);
    }
  }
  await maybeYield();
  for (const rx of ROAD_CENTERS) {
    if (isRoadRemoved(rx)) continue;
    for (const rz of ROAD_CENTERS) {
      const inter = new THREE.Mesh(interGeo, interMat);
      inter.rotation.x = -Math.PI / 2;
      inter.position.set(rx, 0.03, rz);
      inter.receiveShadow = true;
      scene.add(inter);

      if (Math.abs(rx) <= 112 && Math.abs(rz) <= 112) {
        const tl = createTrafficLight(pool);
        tl.position.set(rx - 7.5, 0.2, rz - 7.5);
        scene.add(tl);
      }
    }
  }

  // Festive & Ad Street Banners along Main Boulevards (clear of elevated overpasses)
  const festivePlacements = [
    { slot: textures.brandAssets.eidBanner, x: -28, z: -56, ry: Math.PI / 2 },
    { slot: textures.brandAssets.festiveBanner, x: 28, z: -56, ry: Math.PI / 2 },
    { slot: textures.brandAssets.alarabiyaAd, x: 112, z: -28, ry: 0 },
    { slot: textures.brandAssets.rowadAd, x: -56, z: 84, ry: 0 },
  ];
  await maybeYield();
  festivePlacements.forEach((fp) => {
    const arch = createStreetFestiveBanner(fp.slot, 12.6, 2.6, pool);
    arch.position.set(fp.x, 0.1, fp.z);
    arch.rotation.y = fp.ry;
    scene.add(arch);
  });

  // Realistic Speed Bumps ("مطبات صناعية")
  const bumpDefs: SpeedBumpSpot[] = [
    { x: -84, z: 56, axis: 'z' },
    { x: -28, z: 56, axis: 'z' },
    { x: -28, z: -56, axis: 'z' },
    { x: 0, z: -28, axis: 'x' },
    { x: 112, z: 28, axis: 'x' },
  ];
  await maybeYield();
  bumpDefs.forEach((bd) => {
    const bump = createSpeedBump(11.4, pool);
    bump.position.set(bd.x, 0.04, bd.z);
    if (bd.axis === 'x') bump.rotation.y = Math.PI / 2;
    scene.add(bump);
    speedBumps.push(bd);
  });

  // Realistic Bus Stop Shelters with Lightbox Framed Posters
  const busStops = [
    { x: -6, z: -20, ry: -Math.PI / 2, slot: textures.brandAssets.poster1 },
    { x: 6, z: 20, ry: Math.PI / 2, slot: textures.brandAssets.poster2 },
    { x: 62, z: -18, ry: Math.PI / 2, slot: textures.brandAssets.fbBanner1 },
    { x: -62, z: 18, ry: -Math.PI / 2, slot: textures.brandAssets.amazonPoster },
  ];
  await maybeYield();
  busStops.forEach((bs) => {
    const shelter = createBusStopShelter(bs.slot, pool);
    shelter.position.set(bs.x, 0.2, bs.z);
    shelter.rotation.y = bs.ry;
    scene.add(shelter);
  });

  // Realistic Downtown ATMs ("ماكينات صراف آلي")
  const atmDefs = [
    { id: 'atm-1', x: -7, z: -22, ry: Math.PI / 2 },
    { id: 'atm-2', x: 7, z: 22, ry: -Math.PI / 2 },
    { id: 'atm-3', x: -50, z: 6, ry: 0 },
  ];
  await maybeYield();
  atmDefs.forEach((ad) => {
    const kiosk = createAtmKiosk(pool);
    kiosk.position.set(ad.x, 0.2, ad.z);
    kiosk.rotation.y = ad.ry;
    scene.add(kiosk);
    atms.push({ id: ad.id, x: ad.x, z: ad.z, cooldown: 0 });
  });

  await maybeYield();
  const registerInterior = (res: EnterableInteriorResult) => {
    scene.add(res.group);
    interiors.push(res);
    const isPolice = res.kind === 'police';
    const isHospital = res.kind === 'hospital';
    const roofTopY = isPolice ? 6.78 : isHospital ? 6.18 : 5.18;
    const w = res.kind === 'house' ? 11.6 : isPolice ? 26.0 : isHospital ? 13.6 : 10.6;
    const d = res.kind === 'house' ? 9.6 : isPolice ? 22.0 : isHospital ? 11.2 : 8.8;
    res.wallColliders.forEach((wc) => buildings.push({ ...wc, roofY: roofTopY }));
    const cx = (res.bounds.minX + res.bounds.maxX) * 0.5;
    const cz = (res.bounds.minZ + res.bounds.maxZ) * 0.5;
    rooftops.push({ x: cx, z: cz, w: w + 0.5, d: d + 0.5, y: roofTopY });
    if (isPolice || isHospital) {
      const pad = createRooftopHelipad(isPolice ? 11.5 : 7.2, pool);
      pad.position.set(cx, roofTopY, cz - 0.8);
      scene.add(pad);
    }
  };

  // Sidewalks, Curbs, Blocks & Street Props
  const sidewalkMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sidewalk,
      normalMap: useNormals ? textures.sidewalkNormal : null,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: useNormals ? textures.sidewalkRough : null,
      roughness: 1.0,
      envMapIntensity: 0.35,
      color: new THREE.Color(0x8a8e8f),
    }),
  );
  await maybeYield();
  const curbMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x6e7073, roughness: 0.92 }));
  await maybeYield();
  const grassMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      map: withRepeat(textures.grass, 22, 22),
      normalMap: useNormals ? withRepeat(textures.grassNormal, 22, 22) : null,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.96,
      // The olive tone lives in the texture now; keep the tint neutral so the
      // lawn is not darkened twice.
      color: new THREE.Color(0xffffff),
    }),
  );
  await maybeYield();
  const roofMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }));
  await maybeYield();
  const fenceMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.82 }));
  await maybeYield();
  const padGeo = pool.trackGeo(new THREE.BoxGeometry(44, 0.24, 44));
  await maybeYield();
  const curbGeo = pool.trackGeo(new THREE.BoxGeometry(44.4, 0.16, 44.4));

  await maybeYield();
  const neonColors = [0xf59e0b, 0x14b8a6, 0xec4899, 0x38bdf8];
  await maybeYield();
  const houseTints = [0xfef3c7, 0xfecdd3, 0xdbeafe, 0xd1fae5];

  // A street elevation for the ground floor of a block edge. The block faces
  // were blank: one flat pale surface from the pavement to the eaves, the
  // brightest thing in the frame and the first thing the eye landed on. A plinth
  // line, a run of shop glazing, awnings over some bays, a fascia and a parapet
  // give the eye something to read across the width, and the shadow line under
  // the plinth is what stops a cream wall merging with the grey behind it.
  // Glass at a distance is mostly dark with a few panes catching the sky, not one
  // bright panel repeated down the row. Three variants, used in rotation, so the
  // elevation has variation and the sky is a highlight rather than the colour.
  const shopGlassMats = [
    { color: 0x141c24, emissive: 0x1b252d, emissiveIntensity: 0.12 },
    { color: 0x172029, emissive: 0x223039, emissiveIntensity: 0.16 },
    { color: 0x1d2b36, emissive: 0x3a5866, emissiveIntensity: 0.32 },
  ].map((v) =>
    pool.trackMat(new THREE.MeshStandardMaterial({ ...v, roughness: 0.2, metalness: 0.18 })),
  );
  await maybeYield();
  const shopLitMat = pool.trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc978, emissiveIntensity: 0.85, roughness: 0.9 }),
  );
  await maybeYield();
  const shopFrameMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x3b3f45, roughness: 0.6, metalness: 0.3 }));
  await maybeYield();
  const shopPlinthMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x5b5750, roughness: 0.94 }));
  await maybeYield();
  const fasciaMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xc8bfae, roughness: 0.88 }));
  await maybeYield();
  const copingMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.9 }));
  // Two muted tones and one accent, not three competing colours: at street
  // distance three saturated awnings read as a market stall.
  const awningMats = [0x8f3b2c, 0x2f5d4a, 0x9c7328].map((c) =>
    pool.trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 })),
  );
  await maybeYield();
  const addShopTerrace = (cx: number, cz: number, width: number, facing: 'north' | 'south' | 'east' | 'west') => {
    const along = facing === 'north' || facing === 'south' ? 'x' : 'z';
    const out = facing === 'north' ? 1 : facing === 'south' ? -1 : facing === 'east' ? 1 : -1;
    const place = (mesh: THREE.Mesh, offset: number, y: number, depth: number) => {
      if (along === 'x') {
        mesh.position.set(cx + offset, y, cz + out * depth);
        if (facing === 'south') mesh.rotation.y = Math.PI;
      } else {
        mesh.position.set(cx + out * depth, y, cz + offset);
        mesh.rotation.y = out > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      scene.add(mesh);
      return mesh;
    };
    const bay = 3.6;
    const bays = Math.max(1, Math.floor(width / bay));
    // Plinth and the shadow line it casts under the glass.
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(width, 0.52, 0.42), shopPlinthMat);
    place(plinth, 0, 0.26, 0.21);
    // Glazing per bay, with mullions between and a sill above the plinth.
    for (let i = 0; i < bays; i += 1) {
      const off = -width / 2 + bay / 2 + i * bay;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(bay - 0.34, 2.05, 0.1), shopGlassMats[i % shopGlassMats.length]);
      place(glass, off, 1.62, 0.16);
      // Every third bay is a lit interior, which is what makes a shopfront read
      // as a shop at dusk instead of a dark band under a bright fascia.
      if (i % 3 === 1) {
        const lit = new THREE.Mesh(new THREE.BoxGeometry(bay - 0.7, 1.7, 0.06), shopLitMat);
        place(lit, off, 1.5, -0.15);
      }
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.05, 0.16), shopFrameMat);
      place(mullion, off + bay / 2, 1.62, 0.16);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(bay - 0.2, 0.1, 0.26), shopFrameMat);
      place(sill, off, 0.6, 0.16);
      // Awning over every second bay, tilted out over the pavement.
      if (i % 2 === 0) {
        const awning = new THREE.Mesh(new THREE.BoxGeometry(bay - 0.3, 0.12, 1.45), awningMats[(i / 2) % awningMats.length]);
        const m = place(awning, off, 2.78, 0.82);
        m.rotation.x = -0.22 * out;
        const valance = new THREE.Mesh(new THREE.BoxGeometry(bay - 0.3, 0.34, 0.07), awningMats[(i / 2) % awningMats.length]);
        place(valance, off, 2.5, 1.52);
      }
    }
    // A recessed doorway at one end of the run.
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.15, 0.14), shopFrameMat);
    place(door, -width / 2 + 0.85, 1.6, 0.1);
    // Fascia band above the glass, then the parapet coping.
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(width, 0.72, 0.5), fasciaMat);
    place(fascia, 0, 3.26, 0.25);
    const coping = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.22, 0.66), copingMat);
    place(coping, 0, 3.73, 0.33);
  };

  await maybeYield();
  const addProp = (kind: BreakablePropEntity['kind'], x: number, z: number, ry = 0) => {
    const mesh = createBreakableProp(kind, pool);
    mesh.position.set(x, groundTopAt(x, z), z);
    mesh.rotation.y = ry;
    scene.add(mesh);
    props.push({ kind, x, z, mesh, broken: false, vx: 0, vy: 0, vz: 0, life: 5 });
  };

  // Sittable chairs. The geometry is built once and shared, so a chair anywhere
  // in the city is one draw call. Seat surface is 0.460 m by construction, which
  // is the height the sit clip's contact point was measured at.
  const chairBuilt = buildSittableChair();
  await maybeYield();
  const addChair = (x: number, z: number, ry = 0) => {
    const mesh = new THREE.Mesh(chairBuilt.geometry, generatedBuildingMat);
    mesh.position.set(x, groundTopAt(x, z), z);
    mesh.rotation.y = ry;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };

  // [plan] The easternmost row of blocks (bx 140, spanning x 118 to 162) and the
  // waterfront road beyond it (162 to 174) are inside the approved plan's new
  // beach and promenade, which run x 91 to 186. They are replaced when stage two
  // lays that ground, and the reason is the plan itself: the plan puts land
  // there, so this row has to go rather than move. It is not a missing feature
  // to be restored later - the Corniche frontage of the new city is at x 104.
  BLOCK_CENTERS.forEach((bx, ix) => {
    // [plan] Step one of the old town's removal, approved: the easternmost row
    // of blocks at bx 140 (x 118 to 162) comes down, because the plan's beach
    // and promenade run x 91 to 186 and that row stands on them. Nothing else
    // in the old town moves: not the district strip, not the old island, not
    // the bridges, not the old tower.
    if (isBlockRemoved(bx)) return;
    BLOCK_CENTERS.forEach((bz, iz) => {
      const pad = new THREE.Mesh(padGeo, sidewalkMat);
      pad.position.set(bx, 0.08, bz);
      pad.receiveShadow = true;
      scene.add(pad);

      const curb = new THREE.Mesh(curbGeo, curbMat);
      // Proud of the pad by a lip: at 0.06 the kerb was buried under it and no
      // block had a kerb line.
      curb.position.set(bx, 0.14, bz);
      scene.add(curb);

      // LOD Streetlamps + Poster-1 / Poster-2 on poles!
      [
        { dx: -20, dz: -20, ry: -Math.PI / 4, poster: (ix + iz) % 2 === 0 ? textures.brandAssets.poster1 : textures.brandAssets.poster2 },
        { dx: 20, dz: 20, ry: (3 * Math.PI) / 4, poster: (ix + iz) % 2 === 0 ? textures.brandAssets.poster2 : textures.brandAssets.poster1 },
      ].forEach((lp) => {
        const { lod, bulbMat } = createStreetLampLOD(pool, lp.poster);
        lod.position.set(bx + lp.dx, 0.2, bz + lp.dz);
        lod.rotation.y = lp.ry;
        scene.add(lod);
        lods.push(lod);
        lampBulbMats.push(bulbMat);
        lightPoolPositions.push([bx + lp.dx, bz + lp.dz]);
        lampHeadPositions.push([bx + lp.dx + Math.cos(lp.ry) * 1.1, bz + lp.dz - Math.sin(lp.ry) * 1.1]);
        // Spill onto the asphalt itself: the lamp sits on a block corner, the
        // nearest carriageway is ROAD_WIDTH away along one axis.
        const spillX = bx + lp.dx;
        const spillZ = bz + lp.dz;
        const roadZ = ROAD_CENTERS.reduce((a, b) => (Math.abs(b - spillZ) < Math.abs(a - spillZ) ? b : a));
        const roadX = ROAD_CENTERS.reduce((a, b) => (Math.abs(b - spillX) < Math.abs(a - spillX) ? b : a));
        roadPoolPositions.push({ x: spillX, z: roadZ, alongX: true });
        roadPoolPositions.push({ x: roadX, z: spillZ, alongX: false });
      });

      addProp((ix + iz) % 2 === 0 ? 'hydrant' : 'trash', bx - 19, bz + 15);
      addProp((ix + iz) % 2 === 0 ? 'cone' : 'bench', bx + 18, bz - 16, Math.PI / 2);

      // 1. Main Liberty Square & Fountain Park (-28, -28) -> Raised Egyptian Flag!
      if (bx === -28 && bz === -28) {
        const lawn = new THREE.Mesh(new THREE.BoxGeometry(38, 0.08, 38), grassMat);
        lawn.position.set(bx, LAWN_TOP - 0.04, bz);
        lawn.receiveShadow = true;
        scene.add(lawn);

        const basin = new THREE.Mesh(
          new THREE.CylinderGeometry(5.5, 6.0, 0.7, 16),
          new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4 }),
        );
        basin.position.set(bx, 0.55, bz);
        const poolWater = new THREE.Mesh(
          new THREE.CylinderGeometry(4.8, 4.8, 0.2, 16),
          new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.15, metalness: 0.4 }),
        );
        poolWater.position.set(bx, 0.86, bz);
        const spire = new THREE.Mesh(
          new THREE.OctahedronGeometry(1.4, 0),
          new THREE.MeshStandardMaterial({
            color: CITY_PALETTE.ochre,
            emissive: CITY_PALETTE.ochre,
            emissiveIntensity: 0.5,
            metalness: 0.8,
            roughness: 0.2,
          }),
        );
        spire.position.set(bx, 2.4, bz);
        scene.add(basin, poolWater, spire);
        addBuilding({ x: bx, z: bz, w: 11, d: 11, h: 3, roofY: 1.1 });

        // Prominent Egyptian Flagpole + Official Frame + Ad Stand in Main Square!
        const squareFlag = createEgyptFlagPole(textures.egyptFlag, 1.35, flagUniforms, pool);
        squareFlag.position.set(bx, 0.26, bz - 11);
        scene.add(squareFlag);

        const wallFence = new THREE.Mesh(new THREE.BoxGeometry(10, 2.4, 0.4), fenceMat);
        wallFence.position.set(bx - 12, 1.4, bz + 17);
        scene.add(wallFence);
        const sqAd = createWallBanner(textures.brandAssets.bannerSquare, 2.1, true);
        sqAd.position.set(bx - 12, 1.45, bz + 17);
        const sisiSquareStand = createWallBanner(textures.brandAssets.sisiPortrait, 2.4, true);
        sisiSquareStand.position.set(bx + 12, 1.6, bz + 16.5);
        const fbSquareStand = createWallBanner(textures.brandAssets.fbBanner1, 2.2, true);
        fbSquareStand.position.set(bx, 1.5, bz + 17);
        scene.add(sqAd, sisiSquareStand, fbSquareStand);

        [
          [-14, -14],
          [14, -14],
          [-14, 14],
          [14, 14],
        ].forEach(([tx, tz]) => {
          const tree = createParkTreeLOD(1.1, pool);
          tree.position.set(bx + tx, 0.24, bz + tz);
          scene.add(tree);
          lods.push(tree);
        });

        addProp('bench', bx - 9, bz - 5, 0);
        addProp('bench', bx + 9, bz + 5, Math.PI);
        addChair(bx - 6.4, bz - 5.0, Math.PI * 0.5);
        addChair(bx - 6.4, bz - 6.4, Math.PI * 0.5);
        return;
      }

      // 2. City School ("مدرسة عبقرينو الثانوية") at (-28, -84) -> Egyptian Flag + Square Fence Banners
      if (bx === -28 && bz === -84) {
        const yard = new THREE.Mesh(new THREE.BoxGeometry(40, 0.08, 40), sidewalkMat);
        yard.position.set(bx, 0.22, bz);
        yard.receiveShadow = true;
        scene.add(yard);

        const schoolWallMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xd6c6a2, roughness: 0.82 }));
        const schoolMain = new THREE.Mesh(new THREE.BoxGeometry(26, 9, 12), schoolWallMat);
        schoolMain.position.set(bx, 4.7, bz - 8);
        schoolMain.castShadow = true;
        schoolMain.receiveShadow = true;
        scene.add(schoolMain);
        addBuilding({ x: bx, z: bz - 8, w: 26, d: 12, h: 9, roofY: 9.2, isHouse: true });

        // School Entrance + Egyptian Flag in Courtyard
        const schoolFlag = createEgyptFlagPole(textures.egyptFlag, 1.25, flagUniforms, pool);
        schoolFlag.position.set(bx, 0.26, bz + 6);
        scene.add(schoolFlag);

        // School frontage. It used to be one 34 m slab of fenceMat, which read as
        // a blank pale wall across the whole left half of the street and merged
        // with the cream buildings behind it. A school has railings you can see
        // through, piers at intervals, and a gate: that is what makes the street
        // read as a street instead of a hoarding.
        const fenceZ = bz + 17.5;
        const pierMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xa89d8b, roughness: 0.88 }));
        const railMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x4a4136, roughness: 0.58, metalness: 0.3 }));
        const gateMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x2a241d, roughness: 0.52, metalness: 0.4 }));
        const fenceHalf = 17;
        const pierCount = 9;
        const pierStep = (fenceHalf * 2) / (pierCount - 1);
        // Piers, with the middle one left out for the gate.
        for (let pi = 0; pi < pierCount; pi += 1) {
          const px = bx - fenceHalf + pi * pierStep;
          const isGatePier = Math.abs(px - bx) < 2.4;
          if (isGatePier) continue;
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.5, 0.55), pierMat);
          pier.position.set(px, 1.45, fenceZ);
          pier.castShadow = true;
          scene.add(pier);
          const cap = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.7), pierMat);
          cap.position.set(px, 2.76, fenceZ);
          scene.add(cap);
        }
        // Rails between the piers: a top rail, a bottom rail and vertical bars
        // with real gaps, so the yard and the school show through the fence.
        for (let pi = 0; pi < pierCount - 1; pi += 1) {
          const x0 = bx - fenceHalf + pi * pierStep;
          const x1 = x0 + pierStep;
          const midX = (x0 + x1) / 2;
          if (Math.abs(midX - bx) < 2.4) continue; // gate opening
          const span = pierStep - 0.55;
          const topRail = new THREE.Mesh(new THREE.BoxGeometry(span, 0.08, 0.1), railMat);
          topRail.position.set(midX, 2.42, fenceZ);
          const botRail = new THREE.Mesh(new THREE.BoxGeometry(span, 0.08, 0.1), railMat);
          botRail.position.set(midX, 0.42, fenceZ);
          scene.add(topRail, botRail);
          const bars = 5;
          for (let bi = 1; bi < bars; bi += 1) {
            const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.0, 0.06), railMat);
            bar.position.set(midX - span / 2 + (span * bi) / bars, 1.42, fenceZ);
            scene.add(bar);
          }
        }
        // The gate itself: two leaves, taller than the railings, in dark metal.
        [-1, 1].forEach((side) => {
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.6, 0.12), gateMat);
          leaf.position.set(bx + side * 1.15, 1.55, fenceZ);
          scene.add(leaf);
          const stile = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.16), railMat);
          stile.position.set(bx + side * 1.15, 2.72, fenceZ);
          scene.add(stile);
        });
        const gatePierL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.0, 0.6), pierMat);
        gatePierL.position.set(bx - 2.6, 1.7, fenceZ);
        const gatePierR = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.0, 0.6), pierMat);
        gatePierR.position.set(bx + 2.6, 1.7, fenceZ);
        scene.add(gatePierL, gatePierR);

        const fenceAd1 = createWallBanner(textures.brandAssets.bannerSquare, 2.1, true);
        fenceAd1.position.set(bx - 10, 1.4, bz + 17.5);
        const fenceAd2 = createWallBanner(textures.brandAssets.fbBanner2, 2.1, true);
        fenceAd2.position.set(bx + 10, 1.4, bz + 17.5);
        const schoolWallPortrait = createWallBanner(textures.brandAssets.sisiPortrait, 2.6, false);
        schoolWallPortrait.position.set(bx - 8, 4.5, bz - 1.9);
        scene.add(fenceAd1, fenceAd2, schoolWallPortrait);

        // Rooftop Alarabiya Wide Ad on School Main Building
        const schoolRoofAd = createAspectBillboard(textures.brandAssets.alarabiyaAd, 3.2, pool, false);
        schoolRoofAd.position.set(bx, 9.2, bz - 2.5);
        scene.add(schoolRoofAd);

        const schoolPalm = createPalmTreeLOD(1.05, pool);
        schoolPalm.position.set(bx - 14, 0.24, bz + 8);
        scene.add(schoolPalm);
        lods.push(schoolPalm);
        return;
      }

      // 2b. The block east of the school shares the same street edge and was a
      // blank beige face for its whole frontage. Give it a ground floor.
      if (bx === 28 && bz === -84) {
        addShopTerrace(bx, bz + 21.6, 42, 'north');
        addShopTerrace(bx, bz - 21.6, 42, 'south');
      }

      // 2c. The three blocks that face the park across the roads a player walks
      // from spawn. Their edges were blank walls at ground level, so they get the
      // same street elevation as the block east of the school.
      if (bx === 28 && bz === -28) {
        addShopTerrace(bx - 22, bz, 42, 'west');
      }
      if (bx === -84 && bz === -28) {
        addShopTerrace(bx + 22, bz, 42, 'east');
      }
      if (bx === -28 && bz === 28) {
        addShopTerrace(bx, bz - 22, 42, 'south');
      }

      // 3. Government Office Complex ("المجمع الحكومي") at (-84, 84) -> Prominent Egyptian Flags!
      if (bx === -84 && bz === 84) {
        const plaza = new THREE.Mesh(new THREE.BoxGeometry(40, 0.08, 40), sidewalkMat);
        plaza.position.set(bx, 0.22, bz);
        plaza.receiveShadow = true;
        scene.add(plaza);

        const govMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.1 }));
        const govBody = new THREE.Mesh(new THREE.BoxGeometry(24, 15, 18), govMat);
        govBody.position.set(bx, 7.7, bz - 3);
        govBody.castShadow = true;
        govBody.receiveShadow = true;
        scene.add(govBody);
        addBuilding({ x: bx, z: bz - 3, w: 24, d: 18, h: 15, roofY: 15.2 });

        // Classical Columns
        const colGeo = pool.trackGeo(new THREE.CylinderGeometry(0.45, 0.5, 9, 8));
        for (let cx = -8; cx <= 8; cx += 4) {
          const col = new THREE.Mesh(colGeo, govMat);
          col.position.set(bx + cx, 4.7, bz + 6.4);
          scene.add(col);
        }

        // Rooftop Flag + Twin Plaza Egyptian Flags
        const roofFlag = createEgyptFlagPole(textures.egyptFlag, 1.25, flagUniforms, pool);
        roofFlag.position.set(bx, 15.2, bz - 3);
        const plazaFlagL = createEgyptFlagPole(textures.egyptFlag, 1.1, flagUniforms, pool);
        plazaFlagL.position.set(bx - 11, 0.26, bz + 12);
        const plazaFlagR = createEgyptFlagPole(textures.egyptFlag, 1.1, flagUniforms, pool);
        plazaFlagR.position.set(bx + 11, 0.26, bz + 12);
        scene.add(roofFlag, plazaFlagL, plazaFlagR);

        // Prominent Official Portrait & Street Banners on Government Complex
        const govPortrait = createWallBanner(textures.brandAssets.sisiPortrait, 3.6, false);
        govPortrait.position.set(bx, 9.6, bz + 6.1);
        const govBanner = createWallBanner(textures.brandAssets.bannerSquare, 3.2, false);
        govBanner.position.set(bx + 12.1, 5.0, bz - 3);
        govBanner.rotation.y = Math.PI / 2;
        const govRowad = createAspectTexturedPlane(textures.brandAssets.rowadAd, 3.0, { polygonOffset: true });
        govRowad.position.set(bx - 12.1, 5.2, bz - 3);
        govRowad.rotation.y = -Math.PI / 2;
        scene.add(govPortrait, govBanner, govRowad);
        return;
      }

      // 4. Residential Coastal & Outer-Ring Villas + Enterable Player Safehouse ("بيت البطل") in block (-84, -28)!
      if (
        (bx === -84 && (bz === -84 || bz === -28)) ||
        (bx === 84 && bz === -84) ||
        (bx === -140 && (bz === -84 || bz === 28 || bz === 84)) ||
        (bx === 140 && (bz === -84 || bz === 84))
      ) {
        const yard = new THREE.Mesh(new THREE.BoxGeometry(39, 0.08, 39), grassMat);
        yard.position.set(bx, 0.22, bz);
        yard.receiveShadow = true;
        scene.add(yard);

        const housePositions = [
          { dx: -10, dz: -10, rot: 0, twoStory: true },
          { dx: 10, dz: -10, rot: 0, twoStory: false },
          { dx: -10, dz: 10, rot: Math.PI, twoStory: false },
          { dx: 10, dz: 10, rot: Math.PI, twoStory: true },
        ];
        housePositions.forEach((hp, hIdx) => {
          // Put Player's walkable interior Safehouse right at (-74, -38) facing North (-Z toward spawn street)
          if (bx === -84 && bz === -28 && hIdx === 1) {
            registerInterior(
              createEnterableInteriorBuilding({
                id: 'player-house',
                kind: 'house',
                cx: bx + hp.dx,
                cz: bz + hp.dz,
                facing: 'north',
                name: { en: 'Hero Safehouse', ar: 'بيت البطل (شقتك)' },
                roleTitle: { en: 'Safehouse Stash & Rest', ar: 'الراحة، حفظ التقدم، وتجهيز السلاح' },
                signTitleAr: 'بيت البطل · شقة الراحة',
                signSubAr: 'ادخل جوا استريح، جهز درعك، واحفظ لعبك',
                accentColor: 0x0d9488,
                accentHex: '#2dd4bf',
                bgHex: '#0f172a',
                wallColor: 0xe7d8c5,
                floorColor: 0x926239,
                logoSlot: textures.brandAssets.logoA,
                pool,
                options: [
                  {
                    id: 'rest-save',
                    label: { en: 'Rest & Full Heal + Save', ar: 'استريح واشفي 100% + حفظ' },
                    cost: 0,
                    effectLabel: { en: 'FREE · +100% HP', ar: 'مجاني · صحة كاملة' },
                  },
                  {
                    id: 'stash-armor',
                    label: { en: 'Equip Home Vest', ar: 'البس درع الحماية من الدولاب' },
                    cost: 50,
                    effectLabel: { en: '+65 Armor', ar: '+65 درع' },
                  },
                  {
                    id: 'home-stash-rifle',
                    label: { en: 'Grab Carbine & SMG', ar: 'اسحب الرشاش والآلي من الخزنة' },
                    cost: 0,
                    effectLabel: { en: 'FREE', ar: 'مجاني' },
                  },
                ],
              }),
            );
            return;
          }

          const tint = houseTints[(ix + iz + hIdx) % houseTints.length];
          const houseLod = createHouseLOD(textures.houseWall, textures.roofTile, tint, hp.twoStory, pool);
          houseLod.position.set(bx + hp.dx, 0.25, bz + hp.dz);
          houseLod.rotation.y = hp.rot;
          scene.add(houseLod);
          lods.push(houseLod);
          addBuilding({
            x: bx + hp.dx,
            z: bz + hp.dz,
            w: 11.6,
            d: 10.2,
            h: 7,
            roofY: hp.twoStory ? 7.2 : 4.6,
            isHouse: true,
          });
        });

        const palm = createPalmTreeLOD(0.95, pool);
        palm.position.set(bx, 0.25, bz);
        scene.add(palm);
        lods.push(palm);
        return;
      }

      // 5. Stunt Arena & Drive-In Auto Garage ("جراج الحريف") at (28, 84)
      if (bx === 28 && bz === 84) {
        const lot = new THREE.Mesh(
          new THREE.BoxGeometry(40, 0.06, 40),
          new THREE.MeshStandardMaterial({ color: 0x4a4a48, roughness: 0.9 }),
        );
        lot.position.set(bx, 0.22, bz);
        lot.receiveShadow = true;
        scene.add(lot);

        const ramp1 = createStuntRamp();
        ramp1.position.set(bx - 10, 0.24, bz + 4);
        ramp1.rotation.y = 0;
        scene.add(ramp1);
        ramps.push({ x: bx - 10, z: bz + 4, yaw: 0, width: 5.5, length: 7.5, height: 2.3 });

        const ramp2 = createStuntRamp();
        ramp2.position.set(bx + 10, 0.24, bz + 4);
        ramp2.rotation.y = Math.PI;
        scene.add(ramp2);
        ramps.push({ x: bx + 10, z: bz + 4, yaw: Math.PI, width: 5.5, length: 7.5, height: 2.3 });

        // Drive-In Auto Service & Nitro Garage Bay!
        const garage = createAutoGarageBay(pool);
        garage.position.set(bx, 0.24, bz - 12);
        scene.add(garage);
        garagePads.push({
          id: 'hereef-garage',
          name: { en: "El-Hereef Auto Garage", ar: 'جراج الحريف لصيانة العربيات' },
          x: bx,
          z: bz - 12,
        });

        const bbOg = createAspectBillboard(textures.brandAssets.rowadAd, 3.6, pool, true);
        bbOg.position.set(bx, 0.24, bz + 17);
        scene.add(bbOg);
        addProp('cone', bx - 14, bz + 10);
        addProp('cone', bx + 14, bz + 10);
        return;
      }

      // 6. Enterable Aseela's Corniche Café ("كافيه أصيلة") at (84, -28)
      if (bx === 84 && bz === -28) {
        // A patio in front of the café, not a slab over the whole block: the old
        // 38 by 38 dark plate read as a floor lying across the street.
        const plaza = new THREE.Mesh(
          new THREE.BoxGeometry(16, 0.05, 10),
          new THREE.MeshStandardMaterial({ color: 0x9a9186, roughness: 0.85 }),
        );
        plaza.position.set(bx - 8, 0.205, bz - 5);
        plaza.receiveShadow = true;
        scene.add(plaza);

        registerInterior(
          createEnterableInteriorBuilding({
            id: 'aseela-cafe-interior',
            kind: 'cafe',
            cx: bx - 8,
            cz: bz - 10,
            facing: 'south',
            name: { en: "Aseela's Corniche Café", ar: 'كافيه ومطعم أصيلة على الكورنيش' },
            roleTitle: { en: 'Barista Counter & Fresh Grill', ar: 'كاشير الكافيه والمشروبات السخنة' },
            signTitleAr: 'كافيه ومطعم أصيلة',
            signSubAr: 'أجمد قهوة وقاعدة بحر · ادخل اطلب من جوا',
            accentColor: 0xec4899,
            accentHex: '#f472b6',
            bgHex: '#0f172a',
            wallColor: 0x334155,
            floorColor: 0x78350f,
            logoSlot: textures.brandAssets.logoE,
            // Kareem's own artwork for Aseela's: on the street board, and on the
            // board inside so the outside and the inside agree.
            signSlot: textures.brandAssets.signAseelaCafe,
            nightMats: neonMats,
            interiorPosterSlot: textures.brandAssets.signAseelaCafe,
            pool,
            options: [
              {
                id: 'cafe-coffee',
                label: { en: 'Turkish Coffee & Pastry', ar: 'قهوة مظبوطة + كرواسون' },
                cost: 30,
                effectLabel: { en: '+45 HP', ar: '+45 صحة' },
              },
              {
                id: 'cafe-feast',
                label: { en: "Aseela's Special Sea Grill", ar: 'وجبة أصيلة البحرية الكاملة' },
                cost: 65,
                effectLabel: { en: '+100 HP', ar: 'صحة 100%' },
              },
            ],
          }),
        );

        const cafePatio1 = createCafeSet(0xec4899);
        cafePatio1.position.set(bx - 12, 0.24, bz - 3);
        const cafePatio2 = createCafeSet(0xf59e0b);
        cafePatio2.position.set(bx - 4, 0.24, bz - 3);
        scene.add(cafePatio1, cafePatio2);

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(1.5, 2.0, 20),
          new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.userData.gameplayMarker = true;
        ring.position.set(bx - 8, 0.28, bz - 2.0);
        scene.add(ring);
        restaurants.push({
          id: 'aseela-cafe',
          name: { en: "Aseela's Corniche Café", ar: 'كافيه أصيلة على الكورنيش' },
          x: bx - 8,
          z: bz - 2.0,
          cost: 40,
          heal: 55,
          ringMesh: ring,
        });

        const waterFlag = createEgyptFlagPole(textures.egyptFlag, 1.25, flagUniforms, pool);
        waterFlag.position.set(bx + 12, 0.26, bz - 10);
        const bbWater = createAspectBillboard(textures.brandAssets.alarabiyaAd, 3.2, pool, true);
        bbWater.position.set(bx + 8, 0.24, bz - 17);
        scene.add(waterFlag, bbWater);

        const ramp = createStuntRamp();
        ramp.position.set(bx + 8, 0.24, bz + 6);
        ramp.rotation.y = Math.PI / 2;
        scene.add(ramp);
        ramps.push({ x: bx + 8, z: bz + 6, yaw: Math.PI / 2, width: 5.5, length: 7.5, height: 2.3 });

        const palm1 = createPalmTreeLOD(1.2, pool);
        palm1.position.set(bx - 12, 0.24, bz + 12);
        scene.add(palm1);
        lods.push(palm1);
        return;
      }

      // 7. Enterable Koshary El-Sultan ("كشري السلطان") + Tower Ads at (28, -28)
      if (bx === 28 && bz === -28) {
        registerInterior(
          createEnterableInteriorBuilding({
            id: 'sultan-koshary-interior',
            kind: 'koshary',
            cx: bx - 9,
            cz: bz - 9,
            facing: 'south',
            name: { en: 'Koshary El-Sultan', ar: 'مطعم كشري السلطان' },
            roleTitle: { en: 'Koshary Chef & Takeaway Counter', ar: 'شيف الكشري والطواجن السخنة' },
            signTitleAr: 'كشري وطواجن السلطان',
            signSubAr: 'دقة وشطة أصلية · ادخل اطلب طاجنك',
            accentColor: 0xf59e0b,
            accentHex: '#fbbf24',
            bgHex: '#09090b',
            wallColor: 0xfef3c7,
            floorColor: 0xd6d3d1,
            logoSlot: textures.brandAssets.logoA,
            signSlot: textures.brandAssets.signKoshary,
            nightMats: neonMats,
            interiorPosterSlot: textures.brandAssets.signKoshary,
            pool,
            options: [
              {
                id: 'koshary-bowl',
                label: { en: 'Royal Koshary Bowl', ar: 'علبة كشري السلطان سوبر' },
                cost: 35,
                effectLabel: { en: '+60 HP', ar: '+60 صحة' },
              },
              {
                id: 'koshary-tagen',
                label: { en: 'Meat Tagen + Rice Pudding', ar: 'طاجن لحمة بالفرن + رز بلبن' },
                cost: 60,
                effectLabel: { en: '+100 HP + 25 Armor', ar: '+100 صحة و25 درع' },
              },
            ],
          }),
        );

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(1.5, 2.0, 20),
          new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.userData.gameplayMarker = true;
        ring.position.set(bx - 9, 0.26, bz - 1.5);
        scene.add(ring);
        restaurants.push({
          id: 'sultan-koshary',
          name: { en: 'Koshary El-Sultan', ar: 'كشري السلطان' },
          x: bx - 9,
          z: bz - 1.5,
          cost: 35,
          heal: 60,
          ringMesh: ring,
        });

        placeGenerated(16, 26, 20, bx + 10, bz + 4, bx * 7 + bz * 3 + 1, 'wallSand', 'shops');
        addBuilding({ x: bx + 10, z: bz + 4, w: 16, d: 20, h: 26, roofY: 26.8 });

        const ogFacade = createAspectTexturedPlane(textures.brandAssets.ogBanner, 5.2, { polygonOffset: true });
        ogFacade.position.set(bx + 10, 12, bz - 6.08);
        ogFacade.rotation.y = Math.PI;
        const pWall = createAspectTexturedPlane(textures.brandAssets.amazonPoster, 4.4, { polygonOffset: true });
        pWall.position.set(bx + 1.9, 6.5, bz + 4);
        pWall.rotation.y = -Math.PI / 2;
        scene.add(ogFacade, pWall);
        return;
      }

      // 8. Bay Shawarma & Grill Plaza at (-28, 28)
      if (bx === -28 && bz === 28) {
        const rest = createRestaurantMesh(0xef4444, 'شاورما الباي', textures.brandAssets.logoE);
        rest.position.set(bx + 8, 0.22, bz - 8);
        scene.add(rest);
        addBuilding({ x: bx + 8, z: bz - 8, w: 8.8, d: 6.8, h: 4.5, roofY: 4.7, isHouse: true });

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(1.7, 2.2, 20),
          new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.userData.gameplayMarker = true;
        ring.position.set(bx + 8, 0.26, bz - 0.5);
        scene.add(ring);
        restaurants.push({
          id: 'bay-shawarma',
          name: { en: 'Bay Shawarma & Grill', ar: 'شاورما ومشويات الباي' },
          x: bx + 8,
          z: bz - 0.5,
          cost: 45,
          heal: 70,
          ringMesh: ring,
        });

        const towerLot = freeLot(bx - 10, bz + 3, 15, 24);
        placeGenerated(15, 22, 24, towerLot.x, towerLot.z, bx * 5 + bz * 11 + 2, 'wallOchre', 'shops');
        addBuilding({ x: towerLot.x, z: towerLot.z, w: 15, d: 24, h: 22, roofY: 22.8 });

        // Festive Banner + Poster 2 on Tower Wall
        const wallFest = createAspectTexturedPlane(textures.brandAssets.festiveBanner, 4.5, { polygonOffset: true });
        wallFest.position.set(towerLot.x + 7.6, 8, towerLot.z);
        wallFest.rotation.y = Math.PI / 2;
        const wallPoster2 = createAspectTexturedPlane(textures.brandAssets.poster2, 4.2, { polygonOffset: true });
        wallPoster2.position.set(towerLot.x, 7, towerLot.z - 12.08);
        wallPoster2.rotation.y = Math.PI;
        scene.add(wallFest, wallPoster2);
        return;
      }

      // 8b. Downtown Shopping Strip (Armory + Abqarino Tech & Apparel) at (28, 28)
      if (bx === 28 && bz === 28) {
        registerInterior(
          createEnterableInteriorBuilding({
            id: 'moallem-armory',
            kind: 'armory',
            cx: bx - 9,
            cz: bz - 10,
            facing: 'north',
            name: { en: "El-Moallem Armory", ar: 'محل أسلحة المعلم' },
            roleTitle: { en: 'Licensed Arms & Armor Dealer', ar: 'تاجر الأسلحة والدروع الثقيلة' },
            signTitleAr: 'سلاحك · محل أسلحة المعلم',
            signSubAr: 'دروع · ذخيرة · قاذف RPG · ادخل اشتري',
            accentColor: 0xef4444,
            accentHex: '#f87171',
            bgHex: '#09090b',
            wallColor: 0x334155,
            floorColor: 0x1e293b,
            logoSlot: textures.brandAssets.logoA,
            pool,
            options: [
              {
                id: 'buy-armor',
                label: { en: 'Heavy Kevlar Vest', ar: 'درع واقي ثقيل' },
                cost: 120,
                effectLabel: { en: '+100 Armor', ar: '+100 درع' },
              },
              {
                id: 'buy-rpg-equip',
                label: { en: 'Equip RPG + Heavy Pack', ar: 'استلم قاذف RPG وقوة نار' },
                cost: 280,
                effectLabel: { en: 'RPG + 50 Armor', ar: 'RPG + 50 درع' },
              },
            ],
          }),
        );

        registerInterior(
          createEnterableInteriorBuilding({
            id: 'abqarino-tech-shop',
            kind: 'tech',
            cx: bx + 9,
            cz: bz - 10,
            facing: 'north',
            name: { en: "Abqarino Tech & Style", ar: 'متجر عبقرينو للتكنولوجيا واللبس' },
            roleTitle: { en: 'Street Tech, Hacking & Gear', ar: 'عبقرينو ستور · هاك الشرطة ولبس سريع' },
            signTitleAr: 'متجر عبقرينو · تك وستايل',
            signSubAr: 'مسح نجوم الشرطة · جاكيت حماية · سرعة',
            accentColor: 0x14b8a6,
            accentHex: '#2dd4bf',
            bgHex: '#0f172a',
            wallColor: 0xb7ad9e,
            floorColor: 0x3a3630,
            logoSlot: textures.brandAssets.logoE,
            // Abqarino's own sign. The awning goes plain grey so the cold blue
            // board is the only colour on the frontage: this is the one shop on
            // the street that is not a food stall, and it should not look like one.
            signSlot: textures.brandAssets.signAbqarino,
            nightMats: neonMats,
            trimColor: 0x2f3437,
            pool,
            options: [
              {
                id: 'hack-wanted',
                label: { en: 'Police Radar Jammer', ar: 'هكر يمسح نجوم الشرطة فوراً' },
                cost: 180,
                effectLabel: { en: '0 Wanted Stars', ar: 'تصفير المطاردة' },
              },
              {
                id: 'tech-boost',
                label: { en: 'Smart Medkit + Tech Vest', ar: 'باقة شفاء ودرع التكنولوجيا' },
                cost: 140,
                effectLabel: { en: '+80 HP · +60 Armor', ar: '+80 صحة · +60 درع' },
              },
            ],
          }),
        );

        // Out front: the shop's stock, stacked by the door, and a lit display
        // case in the window. No produce, no striped awning: an electronics
        // shop on this street is boxes and a cold light.
        {
          const cartonMat = new THREE.MeshStandardMaterial({ color: 0xb9a184, roughness: 0.92 });
          const cartonDark = new THREE.MeshStandardMaterial({ color: 0x8d7a62, roughness: 0.92 });
          const stack: Array<[number, number, number, number, number, number, THREE.Material]> = [
            [bx + 5.4, 0.44, bz - 14.6, 0.9, 0.62, 0.7, cartonMat],
            [bx + 5.4, 0.44, bz - 13.8, 0.8, 0.62, 0.62, cartonDark],
            [bx + 5.4, 1.06, bz - 14.6, 0.7, 0.54, 0.58, cartonDark],
            [bx + 5.4, 0.44, bz - 15.4, 0.86, 0.62, 0.66, cartonMat],
          ];
          stack.forEach(([sx, sy, sz, bw, bh, bd, mat]) => {
            const box = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
            box.position.set(sx, sy, sz);
            box.castShadow = true;
            box.receiveShadow = true;
            scene.add(box);
          });
          // The lit display case in the window: cold white, driven by the night pass.
          const caseMat = new THREE.MeshStandardMaterial({
            color: 0x1b2733,
            emissive: new THREE.Color(0xbfe9ff),
            emissiveIntensity: 0.45,
            roughness: 0.35,
          });
          const display = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.0), caseMat);
          display.position.set(bx + 2.3, 1.55, bz - 14.44);
          display.rotation.y = Math.PI;
          scene.add(display);
          neonMats.push(caseMat);
        }

        const mallLot = freeLot(bx, bz + 9, 30, 15);
        placeGenerated(30, 28, 15, mallLot.x, mallLot.z, bx * 3 + bz * 13 + 3, 'wallClay', 'apartments');
        addBuilding({ x: mallLot.x, z: mallLot.z, w: 30, d: 15, h: 28, roofY: 28.8 });

        const mallAlarabiya = createWallBanner(textures.brandAssets.alarabiyaAd, 4.4, false);
        mallAlarabiya.position.set(mallLot.x - 7, 10, mallLot.z - 7.6);
        mallAlarabiya.rotation.y = Math.PI;
        const mallFb1 = createWallBanner(textures.brandAssets.fbBanner1, 4.0, false);
        mallFb1.position.set(mallLot.x + 7, 10, mallLot.z - 7.6);
        mallFb1.rotation.y = Math.PI;
        const mallAmazon = createWallBanner(textures.brandAssets.amazonPoster, 4.0, false);
        mallAmazon.position.set(mallLot.x + 15.1, 8, mallLot.z);
        mallAmazon.rotation.y = Math.PI / 2;
        scene.add(mallAlarabiya, mallFb1, mallAmazon);
        return;
      }

      // 8c. Enterable City Hospital ("مستشفى المدينة العام") at (-84, 28)
      if (bx === -84 && bz === 28) {
        const plaza = new THREE.Mesh(
          // 42 wide, not 40: the slab's east edge stopped 2 m short of the lane's
          // carriageway and left a bare strip of district ground along it.
          // Warm grey, not the near-white it was: a forecourt brighter than the
          // sky takes the bottom half of every lane frame.
          new THREE.BoxGeometry(42, 0.08, 40),
          new THREE.MeshStandardMaterial({ color: 0xa19a8d, roughness: 0.7 }),
        );
        plaza.position.set(bx + 1, 0.22, bz);
        plaza.receiveShadow = true;
        scene.add(plaza);

        registerInterior(
          createEnterableInteriorBuilding({
            id: 'city-hospital',
            kind: 'hospital',
            cx: bx,
            cz: bz + 4,
            facing: 'north',
            name: { en: 'City General Hospital', ar: 'مستشفى المدينة العام' },
            roleTitle: { en: 'Emergency ER & Recovery Desk', ar: 'استقبال الطوارئ والإسعافات' },
            signTitleAr: 'مستشفى المدينة العام · طوارئ',
            signSubAr: 'علاج فوري · إنعاش 100% · دروع طبية',
            accentColor: 0xef4444,
            accentHex: '#f87171',
            trimColor: 0x9aa7ae,
            // Reception at the entrance and the ward behind it. The counter
            // used to sit in the middle of the room, which split it in two.
            counterZ: 2.4,
            bgHex: '#0f172a',
            wallColor: 0xf8fafc,
            floorColor: 0xe2e8f0,
            logoSlot: textures.brandAssets.logoE,
            pool,
            options: [
              {
                id: 'hospital-heal',
                label: { en: 'Emergency Full Treatment', ar: 'كشف وعلاج طوارئ كامل' },
                cost: 40,
                effectLabel: { en: '+100% Health', ar: 'شفا 100%' },
              },
              {
                id: 'hospital-pack',
                label: { en: 'ER Trauma Kit + Vest', ar: 'باقة إسعاف كاملة + درع حماية' },
                cost: 110,
                effectLabel: { en: '100% HP + 60 Armor', ar: 'صحة 100% + 60 درع' },
              },
            ],
          }),
        );

        const hospFlag = createEgyptFlagPole(textures.egyptFlag, 1.2, flagUniforms, pool);
        hospFlag.position.set(bx - 13, 0.26, bz - 10);
        const hospWallAd = createWallBanner(textures.brandAssets.bannerSquare, 2.5, true);
        hospWallAd.position.set(bx + 13, 1.7, bz - 12);
        const hospPalm = createPalmTreeLOD(1.0, pool);
        hospPalm.position.set(bx + 14, 0.24, bz + 12);
        scene.add(hospFlag, hospWallAd, hospPalm);
        lods.push(hospPalm);
        addProp('bench', bx - 12, bz - 5, 0);
        addProp('cone', bx + 11, bz - 14, 0);
        // A pair of chairs against the facade beside the hospital entrance,
        // facing out across the plaza.
        // The shell occupies z 12 to 36, so the frontage is the street side of
        // it: the chairs go under the canopy's outer edge, clear of the doors.
        addChair(bx + 8.2, bz - 19.0, Math.PI);
        addChair(bx + 9.7, bz - 19.0, Math.PI);
        return;
      }

      // 8d. Massive 5-Room Enterable Police HQ ("مقر قيادة شرطة المدينة المركزي") at (-28, 84)
      if (bx === -28 && bz === 84) {
        const plaza = new THREE.Mesh(
          new THREE.BoxGeometry(42, 0.08, 42),
          new THREE.MeshStandardMaterial({ color: 0x6f6659, roughness: 0.82 }),
        );
        plaza.position.set(bx, 0.22, bz);
        plaza.receiveShadow = true;
        scene.add(plaza);

        registerInterior(
          createEnterableInteriorBuilding({
            id: 'police-station',
            kind: 'police',
            // The lobby is boxed in by its own walls, so the counter is sized
            // from the clear floor between them, not from the 26 m shell. Its
            // position and width come from the concept plan.
            lobbyClearWidth: POLICE_LOBBY_CLEAR_W,
            counterZ: POLICE_COUNTER.z,
            counterWidth: POLICE_COUNTER.w,
            counterX: POLICE_COUNTER.x,
            // The concept stands the duty officer left of the emblem, not under it.
            vendorOffsetX: -1.9,
            cx: bx,
            cz: bz + 6,
            facing: 'north',
            name: { en: 'Metro Police Headquarters', ar: 'مقر قيادة شرطة المدينة المركزي' },
            roleTitle: { en: '5-Room HQ: Lobby, Cells, Interrogation, Armory & Captain Office', ar: 'مقر ضخم: مكتب الضابط، الزنازين، التحقيق، مخزن السلاح، ومكتب المأمور' },
            signTitleAr: 'مقر قيادة شرطة المدينة المركزي',
            signSubAr: 'استقبال · زنازين · غرفة تحقيق · تسليح · كفالة',
            accentColor: 0x2f6d8c,
            accentHex: '#5d9dba',
            bgHex: '#221d16',
            wallColor: 0x8f8b83,
            floorColor: 0x2b2620,
            logoSlot: textures.brandAssets.logoA,
            pool,
            options: [
              {
                id: 'police-bail',
                label: { en: 'Pay Bail & Clear Record', ar: 'دفع كفالة ومسح نجوم الشرطة' },
                cost: 150,
                effectLabel: { en: '0 Wanted Stars', ar: 'براءة تامة' },
              },
              {
                id: 'police-vest',
                label: { en: 'Tactical Riot Armor', ar: 'شراء درع تكتيكي ثقيل' },
                cost: 130,
                effectLabel: { en: '+100 Armor', ar: '+100 درع' },
              },
            ],
          }),
        );

        const polFlag1 = createEgyptFlagPole(textures.egyptFlag, 1.35, flagUniforms, pool);
        polFlag1.position.set(bx - 16, 0.26, bz - 14);
        const polFlag2 = createEgyptFlagPole(textures.egyptFlag, 1.35, flagUniforms, pool);
        polFlag2.position.set(bx + 16, 0.26, bz - 14);
        const polBanner = createAspectBillboard(textures.brandAssets.ogBanner, 3.2, pool, true);
        polBanner.position.set(bx - 15, 0.24, bz + 19);
        scene.add(polFlag1, polFlag2, polBanner);
        // Two dealers facing each other across the walk up to the station: the
        // steel yard on the west side, the older timber and rope yard opposite.
        // A player coming to the station walks between two men who are rivals.
        addProp('cone', bx - 3.5, bz - 16);
        addProp('cone', bx + 5, bz - 16);
        buildDealerYard({
          x: bx - 9,
          z: bz - 14,
          w: 10,
          d: 8,
          gate: 'east',
          sign: textures.brandAssets.signTamer,
          portrait: textures.brandAssets.portraitTamer,
          portraitH: 1.35,
          stock: 'steel',
          signFrame: 0x3a3f44,
        });
        buildDealerYard({
          x: bx + 10.5,
          z: bz - 14,
          w: 10,
          d: 8,
          gate: 'west',
          sign: textures.brandAssets.signRefai,
          portrait: textures.brandAssets.portraitRefai,
          portraitH: 0.9,
          stock: 'wood',
          signFrame: 0x4a3826,
        });

        return;
      }

      // 8e. Neighbourhood grocery ("بقالة النور") at (-140, -28)
      if (bx === -140 && bz === -28) {
        /**
         * The shop stands 5.3 m west of its block's centre, and that number is a
         * measurement, not a taste. Its east wall was at x -134.9, which put the
         * building across the print works' west stair: the stair's bottom tread
         * is at z -18.2, the shop's back wall was at z -18.2, and the block's own
         * exported stair foot (-137, -17.6) sat inside the shop. The stair's
         * outer stringer is at x -138.06; a player is 1.3 m across, so the shop's
         * east wall has to stand at or west of x -139.4 before the stair can be
         * entered at all. Moving the centre to -145.3 puts that wall at -140.0,
         * which leaves 1.94 m between the shop and the stair - the 1.3 m a body
         * needs plus 0.64 m of margin. Everything on this frontage moves with it,
         * and mission 05's ring and grocer move with the frontage.
         */
        const gx = bx - 5.3;
        const plaza = new THREE.Mesh(
          new THREE.BoxGeometry(15, 0.05, 3.2),
          new THREE.MeshStandardMaterial({ color: 0x8b867e, roughness: 0.9 }),
        );
        plaza.position.set(gx, 0.205, bz + 17.9);
        plaza.receiveShadow = true;
        scene.add(plaza);

        registerInterior(
          createEnterableInteriorBuilding({
            id: 'alnour-market-interior',
            kind: 'market',
            cx: gx,
            cz: bz + 14,
            facing: 'south',
            name: { en: 'Al Nour Market', ar: 'بقالة النور' },
            roleTitle: { en: 'Groceries, Cold Drinks & Bulk Goods', ar: 'بقالة الحارة: بضاعة، مشروبات ساقعة، وعطارة' },
            signTitleAr: 'بقالة النور',
            signSubAr: 'بضاعة · مشروبات ساقعة · عطارة · ادخل اشتري',
            accentColor: 0x16a34a,
            accentHex: '#4ade80',
            bgHex: '#111827',
            wallColor: 0x8a8577,
            floorColor: 0x6b4f3a,
            logoSlot: textures.brandAssets.logoE,
            // The spice merchant's sign. This is the shop on the street that
            // sells عطارة by the bag, so it carries the attar's board.
            signSlot: textures.brandAssets.signAttar,
            nightMats: neonMats,
            pool,
            options: [
              {
                id: 'market-snacks',
                label: { en: 'Snacks & a Cold Drink', ar: 'سندوتشات وبيبسي ساقعة' },
                cost: 15,
                effectLabel: { en: '+30 HP', ar: '+30 صحة' },
              },
              {
                id: 'market-bag',
                label: { en: 'Full Bag of Groceries', ar: 'شنطة بقالة كاملة للبيت' },
                cost: 45,
                effectLabel: { en: '+70 HP', ar: '+70 صحة' },
              },
            ],
          }),
        );

        // Out front: crates of produce and the two plastic chairs the owner
        // sits on between customers.
        const crateMat = new THREE.MeshStandardMaterial({ color: 0xb08a5c, roughness: 0.85 });
        const produceMat = new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 0.8 });
        for (let c = 0; c < 3; c += 1) {
          const crate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.7), crateMat);
          crate.position.set(gx - 4.2 + c * 0.9, 0.36, bz + 17.6);
          crate.castShadow = true;
          const top = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), produceMat);
          top.scale.set(1.2, 0.5, 1);
          top.position.set(gx - 4.2 + c * 0.9, 0.6, bz + 17.6);
          scene.add(crate, top);
        }
        const chairMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7 });
        for (const cxo of [2.6, 3.6]) {
          const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.44), chairMat);
          seat.position.set(gx + cxo, 0.45, bz + 17.8);
          const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.06), chairMat);
          back.position.set(gx + cxo, 0.7, bz + 18.0);
          scene.add(seat, back);
        }
        addProp('cone', gx - 6.5, bz + 19.2);
        addProp('cone', gx + 6.5, bz + 19.2);

        // The attar's frontage: sacks and jars of spice, a hanging scale, and a
        // warm pool on the pavement. This is the one shop on the street that
        // glows after dark, which is what a spice shop does.
        {
          const sackMat = new THREE.MeshStandardMaterial({ color: 0xc9b48c, roughness: 0.95 });
          const jarMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.6 });
          const spiceMat = new THREE.MeshStandardMaterial({ color: 0xb5461f, roughness: 0.85 });
          for (let s = 0; s < 3; s += 1) {
            const sack = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.72, 8), sackMat);
            sack.position.set(gx - 1.9 + s * 0.95, 0.6, bz + 18.6);
            sack.castShadow = true;
            const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.12, 8), spiceMat);
            mouth.position.set(gx - 1.9 + s * 0.95, 0.98, bz + 18.6);
            scene.add(sack, mouth);
          }
          for (let j = 0; j < 4; j += 1) {
            const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.34, 8), jarMat);
            jar.position.set(gx + 1.4 + j * 0.34, 0.5, bz + 18.5);
            const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.05, 8), spiceMat);
            lid.position.set(gx + 1.4 + j * 0.34, 0.69, bz + 18.5);
            scene.add(jar, lid);
          }
          // The hanging scale: a bar under the awning and a pan below it.
          const scaleMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.7 });
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.05), scaleMat);
          bar.position.set(gx + 3.4, 2.6, bz + 18.4);
          const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.05, 12), scaleMat);
          pan.position.set(gx + 3.4, 2.32, bz + 18.4);
          scene.add(bar, pan);
          // Warm light on the pavement: dark by day, lit on the night pass.
          const glowMat = new THREE.MeshStandardMaterial({
            color: 0x2a2018,
            emissive: new THREE.Color(0xffb45a),
            emissiveIntensity: 0.45,
            roughness: 0.9,
            transparent: true,
            opacity: 0.9,
          });
          const pool2 = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 3.0), glowMat);
          pool2.rotation.x = -Math.PI / 2;
          pool2.position.set(gx, 0.245, bz + 17.6);
          scene.add(pool2);
          neonMats.push(glowMat);
        }

        // The chemist, next door to the grocer: grocer, spice, koshary,
        // pharmacy is the row, and this is the pharmacy. A glass front with
        // shelves behind it and the green cross lit over the door.
        {
          const px = gx - 11.2;
          const pave = new THREE.Mesh(
            new THREE.BoxGeometry(12, 0.05, 3.2),
            new THREE.MeshStandardMaterial({ color: 0x8b867e, roughness: 0.9 }),
          );
          pave.position.set(px, 0.205, bz + 17.9);
          pave.receiveShadow = true;
          scene.add(pave);

          registerInterior(
            createEnterableInteriorBuilding({
              id: 'qalalia-pharmacy-interior',
              kind: 'market',
              cx: px,
              cz: bz + 14,
              facing: 'south',
              name: { en: 'El-Qalalia Pharmacy', ar: 'صيدلية القلالية' },
              roleTitle: { en: 'Chemist & Night Counter', ar: 'صيدلي · دواء ورعاية لكل مريض' },
              signTitleAr: 'صيدلية القلالية',
              signSubAr: 'دواء ورعاية لكل مريض',
              accentColor: 0x10b981,
              accentHex: '#6ee7b7',
              bgHex: '#0d3b2e',
              wallColor: 0xe7e5df,
              floorColor: 0xcfd8d3,
              logoSlot: textures.brandAssets.logoE,
              signSlot: textures.brandAssets.signPharmacy,
              nightMats: neonMats,
              // The pharmacist on the wall inside, the way the yard hangs its
              // owner: two faces on one block is what makes it a street.
              interiorPosterSlot: textures.brandAssets.portraitPharmacy,
              pool,
              options: [
                {
                  id: 'pharmacy-kit',
                  label: { en: 'Bandages & Painkillers', ar: 'شاش ومسكنات' },
                  cost: 20,
                  effectLabel: { en: '+40 HP', ar: '+40 صحة' },
                },
                {
                  id: 'pharmacy-full',
                  label: { en: 'Full Course of Treatment', ar: 'علاج كامل من الصيدلية' },
                  cost: 90,
                  effectLabel: { en: '+100 HP + 40 Armor', ar: '+100 صحة و40 درع' },
                },
              ],
            }),
          );

          // The cross: two bars, green, lit on the night pass.
          const crossMat = new THREE.MeshStandardMaterial({
            color: 0x0b3b2e,
            emissive: new THREE.Color(0x3dffa2),
            emissiveIntensity: 0.55,
            roughness: 0.5,
          });
          const cv = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.05, 0.12), crossMat);
          const ch = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.34, 0.12), crossMat);
          cv.position.set(px, 3.75, bz + 18.2);
          ch.position.set(px, 3.75, bz + 18.2);
          scene.add(cv, ch);
          neonMats.push(crossMat);
          addProp('cone', px - 3.4, bz + 19.4);
          addProp('cone', px + 3.4, bz + 19.4);
        }

        // The scrap dealer's yard on the west end of the row: the first of the
        // three yards, and the one whose portrait hangs next to the chemist's.
        buildDealerYard({
          x: gx - 22,
          z: bz + 14,
          w: 9,
          d: 8,
          gate: 'south',
          sign: textures.brandAssets.signBarai,
          portrait: textures.brandAssets.portraitBarai,
          portraitH: 0.8,
          stock: 'scrap',
          signFrame: 0x2a2622,
        });
        {
          const yardPave = new THREE.Mesh(
            new THREE.BoxGeometry(9.4, 0.05, 3.2),
            new THREE.MeshStandardMaterial({ color: 0x827d75, roughness: 0.92 }),
          );
          yardPave.position.set(gx - 22, 0.205, bz + 17.9);
          yardPave.receiveShadow = true;
          scene.add(yardPave);
        }
        return;
      }

      // 9. Downtown High-Rises with Giant Rooftop & Framed Wall Ads (All 14 URLs Featured!)
      const seed = (ix * 7 + iz * 13) % 4;
      const subLayouts = [
        [
          { dx: -9.5, dz: -9.5, w: 15, d: 15, h: 28 + ((ix + iz) % 3) * 8 },
          { dx: 9.5, dz: -9.5, w: 15, d: 15, h: 18 + (ix % 2) * 7 },
          { dx: 0, dz: 9.5, w: 32, d: 14, h: 14 + (iz % 3) * 5 },
        ],
        [
          { dx: -9.5, dz: 0, w: 15, d: 32, h: 22 + (iz % 3) * 9 },
          { dx: 9.5, dz: -9.5, w: 15, d: 15, h: 36 },
          { dx: 9.5, dz: 9.5, w: 15, d: 15, h: 16 },
        ],
        [{ dx: 0, dz: 0, w: 26, d: 26, h: 34 + ((ix * iz) % 3) * 10 }],
        [
          { dx: -9.5, dz: -9.5, w: 15, d: 15, h: 20 },
          { dx: 9.5, dz: 9.5, w: 15, d: 15, h: 26 },
          { dx: -9.5, dz: 9.5, w: 15, d: 15, h: 14 },
          { dx: 9.5, dz: -9.5, w: 15, d: 15, h: 32 },
        ],
      ][seed];

      const wideAdCycle = [
        textures.brandAssets.ogBanner,
        textures.brandAssets.alarabiyaAd,
        textures.brandAssets.rowadAd,
      ];
      const wallAdCycle = [
        textures.brandAssets.fbBanner1,
        textures.brandAssets.fbBanner2,
        textures.brandAssets.amazonPoster,
        textures.brandAssets.bannerSquare,
        textures.brandAssets.poster1,
        textures.brandAssets.poster2,
      ];

      // Block 72 belongs to the print works: world x -151..-113, z -62..-15.
      // Old-town stock that would stand in that plot is not built, so nothing
      // stands through the press room or through the west stair to the roof.
      const PRINT_WORKS_PLOT = { x0: -151, x1: -113, z0: -62, z1: -15 };

      subLayouts.forEach((b, bIdx) => {
        // Block 72 is the print works' plot. Drop any old-town building whose
        // footprint reaches into it, mesh and collider together: the generated
        // path below returns before addBuilding, so no collider is left behind.
        if (
          bx + b.dx + b.w / 2 > PRINT_WORKS_PLOT.x0 && bx + b.dx - b.w / 2 < PRINT_WORKS_PLOT.x1
          && bz + b.dz + b.d / 2 > PRINT_WORKS_PLOT.z0 && bz + b.dz - b.d / 2 < PRINT_WORKS_PLOT.z1
        ) return;
        // Generated low-poly buildings replace the old box primitives in place.
        // The footprint comes from the same layout table, so nothing on the map
        // moves: no checkpoint, road or pavement shifts under a player.
        {
          const genDistrict = districtAt(bx + b.dx, bz + b.dz);
          const genH = Math.max(MIN_BUILDING_HEIGHT, b.h * DISTRICT_HEIGHT_SCALE[genDistrict]);
          const bays = Math.max(2, Math.round(b.w / 3.2));
          const depthBays = Math.max(2, Math.round(b.d / 3.2));
          const floors = Math.max(2, Math.round(genH / 3.05));
          const genSeed = ix * 31 + iz * 17 + bIdx * 7 + 3;
          const tones = ['wallSand', 'wallOchre', 'wallClay', 'wallBone'] as const;
          const styles = ['shops', 'apartments', 'offices'] as const;
          const built = buildLowPolyBuilding({
            bays,
            depth: depthBays,
            floors,
            seed: genSeed,
            front: 'south',
            tone: tones[Math.abs(genSeed) % tones.length],
            style: styles[Math.abs(genSeed) % styles.length],
          });
          const genMesh = new THREE.Mesh(built.geometry, generatedBuildingMat);
          genMesh.position.set(bx + b.dx, 0.2, bz + b.dz);
          genMesh.castShadow = true;
          genMesh.receiveShadow = true;
          scene.add(genMesh);
          // The mesh is solid, so the collider has to be registered before this
          // returns. It used to return here without one, and the generated
          // buildings - every downtown high-rise among them - were the only
          // buildings in the city a player could walk straight through: the
          // box primitives they replaced were collided in the old path below,
          // and that path never ran for them. The extents are the geometry's
          // own (bays and storeys rounded up), not the layout slot's, so the
          // wall he is stopped by is the wall he can see.
          addBuilding({
            x: bx + b.dx,
            z: bz + b.dz,
            w: built.width,
            d: built.depth,
            h: built.height,
            roofY: 0.2 + built.height + 0.6,
          });
          return;
        }
        // District height: the same layout built in the residential streets comes
        // out as a two-storey house, downtown as a mid-rise, on the island as a
        // tower. One multiplier, so nothing else about the block changes.
        const blockDistrict = districtAt(bx + b.dx, bz + b.dz);
        b.h = Math.max(MIN_BUILDING_HEIGHT, b.h * DISTRICT_HEIGHT_SCALE[blockDistrict]);
        const matIdx = (ix * 5 + iz * 3 + bIdx * 7) % buildingMats.length;
        const wallIdx = matIdx % wallMats.length;
        const districtWalls = wallsForDistrict(blockDistrict);
        const mesh = new THREE.Mesh(makeWallBox(b.w, b.h, b.d, wallIdx), districtWalls[wallIdx]);
        mesh.position.set(bx + b.dx, 0.2 + b.h / 2, bz + b.dz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.5, 0.6, b.d + 0.5), roofMat);
        cap.position.set(bx + b.dx, 0.2 + b.h + 0.3, bz + b.dz);
        scene.add(cap);

        const roofY = 0.2 + b.h + 0.6;
        if (b.h >= 30 && bIdx === 0) {
          const helipad = createRooftopHelipad(Math.min(b.w, b.d) * 0.62, pool);
          helipad.position.set(bx + b.dx, roofY, bz + b.dz);
          scene.add(helipad);
        } else {
          const roofProps = createRooftopDetails(b.w, b.d, roofY, pool);
          roofProps.position.set(bx + b.dx, 0, bz + b.dz);
          scene.add(roofProps);
        }

        if (b.h >= 26) {
          const neonColor = neonColors[(ix + iz + bIdx) % neonColors.length];
          const neonMat = pool.trackMat(
            new THREE.MeshStandardMaterial({
              color: neonColor,
              emissive: neonColor,
              emissiveIntensity: 1.1,
              roughness: 0.2,
            }),
          );
          neonMats.push(neonMat);
          const trim = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.65, 0.35, b.d + 0.65), neonMat);
          trim.position.set(bx + b.dx, 0.2 + b.h - 0.3, bz + b.dz);
          scene.add(trim);
        }

        if (bIdx === 0) {
          const storeLogo = (ix + iz) % 2 === 0 ? textures.brandAssets.logoA : textures.brandAssets.logoE;
          const shopSign = createAspectTexturedPlane(storeLogo, 2.5, { polygonOffset: true });
          shopSign.position.set(bx + b.dx, 3.0, bz + b.dz + b.d / 2 + 0.08);
          scene.add(shopSign);

          const wallAd = wallAdCycle[(ix * 3 + iz) % wallAdCycle.length];
          const wallPlane = createWallBanner(wallAd, 4.0, false);
          wallPlane.position.set(bx + b.dx + b.w / 2 + 0.09, 6.5, bz + b.dz);
          wallPlane.rotation.y = Math.PI / 2;
          scene.add(wallPlane);

          if (b.h >= 28) {
            const roofSlot = wideAdCycle[(ix + iz) % wideAdCycle.length];
            const roofOg = createAspectBillboard(roofSlot, 4.2, pool, false);
            roofOg.position.set(bx + b.dx, roofY, bz + b.dz - b.d * 0.22);
            scene.add(roofOg);
          }
        } else if (bIdx === 1) {
          const posterSlot = wallAdCycle[(ix + iz * 2 + 1) % wallAdCycle.length];
          const wallPoster = createWallBanner(posterSlot, 3.8, false);
          wallPoster.position.set(bx + b.dx, 5.2, bz + b.dz - b.d / 2 - 0.09);
          wallPoster.rotation.y = Math.PI;
          scene.add(wallPoster);
        }

        addBuilding({ x: bx + b.dx, z: bz + b.dz, w: b.w, d: b.d, h: b.h, roofY });
      });

      if (bx === 28 && bz === -84) {
        const bb = createAspectBillboard(textures.brandAssets.rowadAd, 3.8, pool, true);
        bb.position.set(bx, 0.24, bz + 18);
        scene.add(bb);
      }
      if (bx === 84 && bz === 28) {
        const bbAmazon = createAspectBillboard(textures.brandAssets.amazonPoster, 4.0, pool, true);
        bbAmazon.position.set(bx, 0.24, bz - 18);
        scene.add(bbAmazon);
      }
      if (bx === 140 && bz === -28) {
        const flagCorniche = createEgyptFlagPole(textures.egyptFlag, 1.35, flagUniforms, pool);
        flagCorniche.position.set(bx + 14, 0.24, bz);
        scene.add(flagCorniche);
      }
    });
  });

  // Filled in by the street-level pass below and handed back to the engine, so
  // the time of day can switch the shop light pools on.
  let shopPoolMat: THREE.MeshBasicMaterial | null = null;

  // ------------------------------------------------------------ street level
  // Every ordinary block gets a shopfront strip along its four edges. Nothing at
  // eye level was the biggest thing missing from the city.
  //
  // A shopfront has to have depth to read as a shop: a doorway recessed into the
  // facade with a frame and a threshold step, an interior behind the glass (back
  // wall, floor, counter, one dim lamp), and a few units closed with the shutter
  // down. All of it is instanced for the whole city, so the fronts cost a dozen
  // draw calls instead of one per shop.
  {
    const LANDMARK_BLOCKS = new Set([
      '-28,-28', '-28,-84', '-84,84', '-84,-28',
      // The hospital block: its own frontage has to stand on the street, so no
      // decorative shop row is generated across the front of it.
      '-84,28',
      '28,84', '84,-28', '28,-28', '-28,28',
      // The grocery block: the shop front has to stand on the street itself.
      '-140,-28',
    ]);
    const MOD_W = 6.6;
    const HALF = 3.05;
    const PLINTH_H = 0.3;
    const GLASS_H = 1.6;
    const GLASS_Y = PLINTH_H + GLASS_H / 2;
    const FRAME_Y = PLINTH_H + GLASS_H + 0.05;
    const BAND_Y = FRAME_Y + 0.1;
    const BACK_H = 2.75;
    const DOOR_W = 1.4;

    type Slot = {
      x: number;
      z: number;
      yaw: number;
      tone: number;
      doorSide: number;
      pier: boolean;
      bandH: number;
      closed: boolean;
      hasCounter: boolean;
      sign: number;
      lit: boolean;
    };
    const SIGN_TEXT: [string, string, string][] = [
      ['بقالة النور', 'AL NOUR MARKET', '#6b5f4f'],
      ['كافيه أصيل', 'ASEEL CAFE', '#5a625e'],
      ['مخبز الحارة', 'NEIGHBOURHOOD BAKERY', '#6d6350'],
      ['صيدلية', 'PHARMACY', '#5f5b57'],
      ['ورشة نجارة', 'CARPENTRY', '#63604f'],
      ['كشري السلطان', 'KOSHARY', '#6a5a52'],
    ];
    const slots: Slot[] = [];
    const planterSlots: { x: number; z: number }[] = [];
    // Worn, painted sign bands: the palette pulled down and greyed, so the band
    // never shouts louder than the building.
    const bandTones = [ // kept for the planters' palette reference

      CITY_PALETTE.brick,
      CITY_PALETTE.seaTeal,
      CITY_PALETTE.ochre,
      CITY_PALETTE.olive,
      CITY_PALETTE.cement,
      CITY_PALETTE.sand,
    ].map((c) =>
      // Paint that has been outside for ten years: dark, and almost grey.
      new THREE.Color(c).multiplyScalar(0.46).lerp(new THREE.Color(0x565450), 0.78).getHex(),
    );

    for (const bx of BLOCK_CENTERS) {
      if (isBlockRemoved(bx)) continue;
      for (const bz of BLOCK_CENTERS) {
        if (LANDMARK_BLOCKS.has(`${bx},${bz}`)) continue;
        const district = districtAt(bx, bz);
        for (let i = 0; i < 5; i++) {
          const t = (i - 2) * MOD_W;
          const h1 = hash01(bx + i, bz);
          const sign = Math.floor(hash01(bx + i * 37, bz + 41) * 6) % 6;
          const slot: Omit<Slot, 'x' | 'z' | 'yaw'> = {
            // The band is painted in the same paint as the sign panel on it.
            // The sign's own dark background is right for the lettering panel,
            // but as the fascia's paint it turned whole rows into navy blocks.
            tone: new THREE.Color(SIGN_TEXT[sign][2])
              .lerp(new THREE.Color(CITY_PALETTE.sand), 0.55)
              .getHex(),
            doorSide: hash01(bx + i * 7, bz + 11) > 0.5 ? 1 : -1,
            pier: hash01(bx + i * 13, bz + 5) > 0.6,
            bandH: 0.42 + hash01(bx + i * 3, bz + 17) * 0.3,
            closed: hash01(bx + i * 19, bz + 23) > 0.72,
            hasCounter: hash01(bx + i * 29, bz + 31) > 0.45,
            sign,
            lit: hash01(bx + i * 43, bz + 47) > 0.45,
          };
          // Every edge faces the street that runs along it.
          slots.push({ ...slot, x: bx + t, z: bz - 21.5, yaw: Math.PI });
          slots.push({ ...slot, x: bx + t, z: bz + 21.5, yaw: 0 });
          slots.push({ ...slot, x: bx - 21.5, z: bz + t, yaw: -Math.PI / 2 });
          slots.push({ ...slot, x: bx + 21.5, z: bz + t, yaw: Math.PI / 2 });
        }
        // Kerb-side dressing: a planter row inside the fronts, so the plaza has
        // an edge and somewhere to stand instead of one open expanse.
        if (district !== 'industrial') {
          for (const o of [-16.5, 0, 16.5]) {
            planterSlots.push({ x: bx + o, z: bz - 19.4 });
            planterSlots.push({ x: bx + o, z: bz + 19.4 });
            planterSlots.push({ x: bx - 19.4, z: bz + o });
            planterSlots.push({ x: bx + 19.4, z: bz + o });
          }
        }
      }
    }

    const frontMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xc9c2b6, roughness: 0.86 }));
    const plinthMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x6f6a61, roughness: 0.92 }));
    const backerMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xa9a296, roughness: 0.9 }));
    const darkMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x33383c, roughness: 0.7 }));
    const doorMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x2b2f31, roughness: 0.55 }));
    const bandMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }));
    const shutterMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0x6d6a63, roughness: 0.72, metalness: 0.25 }));
    // Interiors get a low emissive of their own: there is no bounce light in the
    // renderer, so without it a shop reads as a black hole in daylight.
    const interiorMat = pool.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2b2723, roughness: 0.95, emissive: 0x3a332b, emissiveIntensity: 1.2 }),
    );
    const floorMat = pool.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3b342d, roughness: 0.9, emissive: 0x40382f, emissiveIntensity: 1.0 }),
    );
    const counterMat = pool.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4e4236, roughness: 0.85, emissive: 0x4a3f33, emissiveIntensity: 0.9 }),
    );
    const lampMat = pool.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffc477, emissiveIntensity: 1.7, roughness: 0.4 }),
    );
    // Painted shop signs, drawn here so the row can say something without
    // pulling in artwork: Arabic over Latin, worn, and inside the closed
    // palette. Six variants, reused across the city.
    const makeSignTexture = (variant: number) => {
      const w = 512;
      const h = 96;
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const g = cv.getContext('2d')!;
      const [ar, la, bg] = SIGN_TEXT[variant % SIGN_TEXT.length];
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      // Wear: a few lighter streaks and a dark edge, so the band is not flat.
      const wear = makeRng(900 + variant);
      for (let i = 0; i < 22; i++) {
        g.fillStyle = `rgba(255,255,255,${0.02 + wear() * 0.04})`;
        g.fillRect(wear() * w, wear() * h, 20 + wear() * 90, 1 + wear() * 3);
      }
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(0, 0, w, 4);
      g.fillRect(0, h - 5, w, 5);
      g.textAlign = 'center';
      g.direction = 'rtl';
      g.fillStyle = 'rgba(236, 229, 213, 0.82)';
      g.font = '600 42px "Segoe UI", "Noto Sans Arabic", Arial, sans-serif';
      g.fillText(ar, w / 2, 50);
      g.direction = 'ltr';
      g.fillStyle = 'rgba(228, 221, 205, 0.6)';
      g.font = '500 20px Arial, sans-serif';
      g.fillText(la, w / 2, 80);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    };
    const signMats = SIGN_TEXT.map((_, i) =>
      pool.trackMat(new THREE.MeshStandardMaterial({ map: makeSignTexture(i), roughness: 0.82 })),
    );
    const litMat = pool.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x3a2f24, emissive: 0xffb765, emissiveIntensity: 0.95, roughness: 0.9 }),
    );
    // The light a lit shop throws onto the pavement in front of it. Additive, so
    // it reads as spill and not as a painted patch.
    // A soft round falloff, not a painted rectangle: light spill has no edge.
    const poolCanvas = document.createElement('canvas');
    poolCanvas.width = 128;
    poolCanvas.height = 128;
    const poolCtx = poolCanvas.getContext('2d')!;
    const poolGrad = poolCtx.createRadialGradient(64, 64, 2, 64, 64, 64);
    poolGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
    poolGrad.addColorStop(0.45, 'rgba(255,255,255,0.4)');
    poolGrad.addColorStop(1, 'rgba(255,255,255,0)');
    poolCtx.fillStyle = poolGrad;
    poolCtx.fillRect(0, 0, 128, 128);
    const poolTex = new THREE.CanvasTexture(poolCanvas);
    poolTex.colorSpace = THREE.SRGBColorSpace;
    shopPoolMat = pool.trackMat(
      new THREE.MeshBasicMaterial({
        map: poolTex,
        color: 0xffb765,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    ) as THREE.MeshBasicMaterial;

    // Shop glass is nearly black with a faint cool cast: you are looking into a
    // dim interior and the reflection does the work, not the colour.
    const glassCanvas = document.createElement('canvas');
    glassCanvas.width = 64;
    glassCanvas.height = 128;
    const glassCtx = glassCanvas.getContext('2d')!;
    const glassGrad = glassCtx.createLinearGradient(0, 0, 0, 128);
    glassGrad.addColorStop(0, '#8b9297');
    glassGrad.addColorStop(0.16, '#6b7276');
    glassGrad.addColorStop(0.34, '#4d5457');
    glassGrad.addColorStop(0.6, '#3a4043');
    glassGrad.addColorStop(1, '#2e3335');
    glassCtx.fillStyle = glassGrad;
    glassCtx.fillRect(0, 0, 64, 128);
    const glassTex = new THREE.CanvasTexture(glassCanvas);
    glassTex.colorSpace = THREE.SRGBColorSpace;
    const glassMat = pool.trackMat(
      new THREE.MeshStandardMaterial({
        map: glassTex,
        color: 0xffffff,
        roughness: 0.12,
        metalness: 0.2,
        envMapIntensity: 0.85,
        emissive: 0x3c4348,
        emissiveIntensity: 0.5,
        transparent: true,
        opacity: 0.76,
      }),
    );

    // One unit cube, scaled per instance. Parts differ by material, not geometry.
    // The sign and the lit panel are single quads, so they never smear their
    // texture onto a side face.
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const quad = new THREE.PlaneGeometry(1, 1);
    type Part = { s: Slot; x: number; y: number; z: number; sx: number; sy: number; sz: number; tone?: number };
    const parts: Record<string, Part[]> = {
      plinth: [], pier: [], rail: [], band: [], cornice: [],
      glass: [], jamb: [], lintel: [], panel: [], step: [],
      wall: [], floor: [], counter: [], lamp: [],
      backer: [], shutter: [],
      sign0: [], sign1: [], sign2: [], sign3: [], sign4: [], sign5: [],
      lit: [], pool: [],
    };

    for (const s of slots) {
      const add = (key: string, localX: number, y: number, localZ: number, sx: number, sy: number, sz: number, tone?: number) => {
        parts[key].push({ s, x: localX, y, z: localZ, sx, sy, sz, tone });
      };
      add('plinth', 0, PLINTH_H / 2, 0.12, 6.5, PLINTH_H, 0.6);
      add('rail', 0, FRAME_Y, 0.06, 6.6, 0.1, 0.16);
      add('band', 0, BAND_Y + s.bandH / 2, 0.1, 6.6, s.bandH, 0.62, s.tone);
      add('cornice', 0, BAND_Y + s.bandH + 0.06, 0.14, 6.6, 0.12, 0.72);
      if (s.pier) add('pier', HALF, BACK_H / 2, 0.04, 0.55, BACK_H, 0.64);
      // The sign sits on the front of the band.
      // Fixed aspect: the sign is lettered once and never stretched. The band
      // runs past it in the same paint, so a wide shop has plain paint either
      // side of the sign rather than a smeared one.
      const signW = s.bandH * (512 / 96);
      add(`sign${s.sign}`, 0, BAND_Y + s.bandH / 2, 0.42, signW, s.bandH * 0.92, 1);

      const dx = s.doorSide * 2.0;
      if (s.closed) {
        // Shutter down: the unit is shut, so the front is solid and the glass
        // never appears.
        add('backer', 0, BACK_H / 2, -0.34, 6.5, BACK_H, 0.3);
        add('shutter', 0, 1.05, 0.02, 6.2, 1.72, 0.1);
        add('jamb', dx - DOOR_W / 2 - 0.06, 1.15, 0.1, 0.12, 2.1, 0.5);
        add('jamb', dx + DOOR_W / 2 + 0.06, 1.15, 0.1, 0.12, 2.1, 0.5);
        add('lintel', dx, 2.24, 0.1, DOOR_W + 0.24, 0.16, 0.5);
        add('panel', dx, 1.02, 0.06, DOOR_W - 0.08, 1.95, 0.1);
        add('step', dx, 0.06, 0.34, DOOR_W + 0.2, 0.12, 0.45);
        continue;
      }

      // Two glass panes either side of the doorway, so the door bay is a real
      // opening rather than a dark rectangle drawn on the glass.
      const gapL = dx - DOOR_W / 2;
      const gapR = dx + DOOR_W / 2;
      const panes: [number, number][] = [
        [-HALF, gapL],
        [gapR, HALF],
      ];
      for (const [a, b] of panes) {
        const w = b - a;
        if (w < 0.5) continue;
        add('glass', (a + b) / 2, GLASS_Y, 0.02, w, GLASS_H, 0.1);
      }
      // Doorway: recessed panel, frame proud of the facade, stone threshold.
      add('jamb', gapL - 0.06, 1.15, 0.1, 0.12, 2.1, 0.5);
      add('jamb', gapR + 0.06, 1.15, 0.1, 0.12, 2.1, 0.5);
      add('lintel', dx, 2.24, 0.1, DOOR_W + 0.24, 0.16, 0.5);
      add('panel', dx, 1.02, -0.3, DOOR_W - 0.08, 1.95, 0.08);
      add('step', dx, 0.06, 0.34, DOOR_W + 0.2, 0.12, 0.45);
      // Interior: back wall, floor, and something to see in the gloom.
      add('wall', 0, 1.4, -2.5, 6.4, 2.8, 0.2);
      add('floor', 0, 0.06, -1.3, 6.4, 0.12, 2.4);
      if (s.hasCounter) add('counter', -dx * 0.5, 0.55, -1.5, 2.4, 1.1, 0.7);
      add('lamp', 0, 2.34, -1.2, 1.2, 0.08, 0.3);
      if (s.lit) {
        add('lit', 0, 1.5, -2.36, 4.4, 1.7, 1);
        // Spill on the pavement, just outside the doorway.
        add('pool', 0, 0.035, 0.9, 4.6, 0.02, 1.9);
      }
    }

    const mats: Record<string, THREE.Material> = {
      plinth: plinthMat, pier: plinthMat, rail: darkMat, band: bandMat, cornice: darkMat,
      glass: glassMat, jamb: darkMat, lintel: darkMat, panel: doorMat, step: plinthMat,
      wall: interiorMat, floor: floorMat, counter: counterMat, lamp: lampMat,
      backer: backerMat, shutter: shutterMat,
      sign0: signMats[0], sign1: signMats[1], sign2: signMats[2],
      sign3: signMats[3], sign4: signMats[4], sign5: signMats[5],
      lit: litMat,
      pool: shopPoolMat,
    };

    const dummy = new THREE.Object3D();
    const tmpColour = new THREE.Color();
    for (const [key, list] of Object.entries(parts)) {
      if (!list.length) continue;
      const isQuad = key.startsWith('sign') || key === 'lit';
      const mesh = new THREE.InstancedMesh(isQuad ? quad : unit, mats[key], list.length);
      list.forEach((part, i) => {
        // Each part is stored in its slot's local frame; rotate it into place.
        const sl = part.s;
        dummy.position.set(
          sl.x + Math.sin(sl.yaw) * part.z + Math.cos(sl.yaw) * part.x,
          part.y,
          sl.z + Math.cos(sl.yaw) * part.z - Math.sin(sl.yaw) * part.x,
        );
        dummy.scale.set(part.sx, part.sy, part.sz);
        dummy.rotation.set(0, sl.yaw, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (part.tone != null) mesh.setColorAt(i, tmpColour.setHex(part.tone));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  // --------------------------------------------------------- bare street faces
  // Two walls stand on the old town's streets with nothing at all on them, and
  // neither belongs to a builder that dresses a frontage: the old town's
  // shopfront strip runs on block edges, and both of these walls stand in front
  // of those edges rather than on them.
  //
  //   - The block-87 mission hall (plan section 10) is a closed 86 by 26 m shell
  //     of 12 m cream walls dropped on the grid. Its west face is what closes
  //     the street a player drives east along at z 56, so from that street it is
  //     a blank 12 m wall where a row of shops should be.
  //   - The plan blocks north of the hospital block run a 56 m south wall along
  //     the lane at z 48 with no door, window or band on it.
  //
  // The faces are given as lines, in world metres, and dressed in the same
  // language the block strip already uses: same 6.6 m module, same plinth and
  // glass, the same painted signs and awning paints. Awnings are off on both:
  // the street in front of each is a carriageway or a 3 m lane, with no
  // pavement for one to hang over.
  {
    // The street floors around the shell - its west frontage, the lane along its
    // north side and the cap at the entrance alley - live in streetFloor.ts.
    // Pavement is warm grey, not white: a slab brighter than the sky takes the
    // bottom half of every street frame and reads as a lightbox.
    buildStreetFloor(scene);

    const faces = buildStreetFaces([
      // Block 87's west wall: outer face at x -51, running the shell's 26 m.
      { x: -51.0, z: 52.5, length: 26, height: 12, yaw: -Math.PI / 2, seed: 1101, awnings: true },
      // The plan blocks' south wall along the lane: z 52.6, 56.3 m long.
      { x: -93.5, z: 49.3, length: 56.3, height: 12, yaw: Math.PI, seed: 1103, awnings: false },
    ]);
    scene.add(faces.group);
  }

  // Beach palms & outer perimeter forest using LOD
  for (let z = -170; z <= 170; z += 26) {
    if (Math.abs(Math.abs(z) - 56) < 10) continue; // Keep Suspension Bridge entrances clear!
    const palm = createPalmTreeLOD(0.95 + (Math.abs(z) % 5) * 0.08, pool);
    palm.position.set(176, 0.0, z);
    scene.add(palm);
    lods.push(palm);
  }
  await maybeYield();
  for (let i = -182; i <= 182; i += 28) {
    const pNorth = createParkTreeLOD(1.2, pool);
    pNorth.position.set(i, 0, -182 - (Math.abs(i) % 6));
    const pSouth = createParkTreeLOD(1.25, pool);
    pSouth.position.set(i, 0, 182 + (Math.abs(i) % 6));
    const pWest = createPalmTreeLOD(1.15, pool);
    pWest.position.set(-182 - (Math.abs(i) % 6), 0, i);
    scene.add(pNorth, pSouth, pWest);
    lods.push(pNorth, pSouth, pWest);
  }

  // Pickups (Street + Rooftop + Palm Island!)
  const pickupDefs: Array<{ id: string; kind: WorldPickup['kind']; x: number; z: number; y?: number }> = [
    { id: 'p-hp-1', kind: 'health', x: -28, z: -40 },
    { id: 'p-arm-1', kind: 'armor', x: -28, z: -16 },
    // Off the junction: a pickup at 0,0 stood in the middle of the main crossing,
    // and a cash pickup is a flat emissive yellow slab, so it read as a yellow
    // rectangle lying on the road.
    { id: 'p-cash-1', kind: 'cash', x: 8, z: 8 },
    { id: 'p-cash-2', kind: 'cash', x: 84, z: -28 },
    { id: 'p-cash-3', kind: 'cash', x: 28, z: 84 },
    { id: 'p-want-1', kind: 'wanted', x: -48, z: 48 },
    { id: 'p-hp-2', kind: 'health', x: 56, z: -56, y: 7.35 },
    { id: 'p-arm-2', kind: 'armor', x: 28, z: 68 },
    // Off the carriageway, on the verge. Both sat in the middle of the island
    // road at head height, and an emissive pickup in the road is the brightest
    // thing in a normal player frame.
    { id: 'p-cash-island', kind: 'cash', x: 277, z: 8 },
    { id: 'p-arm-island', kind: 'armor', x: 277, z: 64 },
    { id: 'p-hp-west', kind: 'health', x: -140, z: -28 },
    { id: 'p-cash-bridge', kind: 'cash', x: 216, z: -56, y: 4.5 },
  ];

  await maybeYield();
  pickupDefs.forEach((pd) => {
    const mesh = createPickupMesh(pd.kind);
    mesh.position.set(pd.x, pd.y ?? 1.15, pd.z);
    scene.add(mesh);
    pickups.push({ ...pd, mesh, cooldown: 0 });
  });

  // Story (Aseela) + Co-op Buddy (Abqarino) + Side Missions
  const missionConfigs: Array<Omit<MissionSpot, 'ringMesh'>> = [
    {
      // [new-city] The old-town story ring keeps its place and its job, but not
      // the id: 'story' now belongs to the Corniche ring, which is the one that
      // survives the old town's retirement. This ring becomes the old-town
      // return marker, unlocked once chapter 1 is done.
      id: 'story-oldtown',
      title: { en: 'Story: Meet Aseela', ar: 'القصة: ميعاد مع أصيلة' },
      description: {
        en: 'Meet Aseela at her Corniche Café before the rival gang arrives.',
        ar: 'قابل أصيلة عند كافيه الكورنيش قبل ما العصابة توصل لها.',
      },
      x: -20,
      z: -56,
      reward: 1500,
      color: 0xec4899,
      isStory: true,
    },
    {
      id: 'coop-hack',
      title: { en: 'Co-op with Abqarino: Raid & Hack', ar: 'مهمة مشتركة: عملية عبقرينو' },
      description: {
        en: 'Team up with Abqarino side-by-side to raid the rival gang compound!',
        ar: 'انزل كتف في كتف مع صاحبك عبقرينو، اقتحموا المطبعة وهكروا السيرفر واضربوا العصابة!',
      },
      x: -36,
      z: -56,
      reward: 1850,
      color: 0x06b6d4,
      isCoop: true,
    },
    {
      id: 'delivery',
      title: { en: 'Express Delivery Run', ar: 'توصيلة إكسبريس في الزحمة' },
      description: { en: 'Hit 3 city checkpoints before time runs out.', ar: 'عدي على 3 نقاط توصيل بعربية قبل الوقت ما يخلص.' },
      x: 0,
      z: -56,
      reward: 850,
      color: 0xf59e0b,
    },
    {
      id: 'sweep',
      title: { en: 'Neighborhood Sweep', ar: 'تطهير الحارة' },
      description: { en: 'Take out 5 armed gang troublemakers in the city!', ar: 'خلّص على 5 من بلطجية الشوارع المسلحين!' },
      x: -28,
      z: -12,
      reward: 1100,
      color: 0xef4444,
    },
    {
      id: 'name-in-file',
      title: { en: 'A Name in a File', ar: 'اسم في ملف' },
      description: {
        en: "Get into the officer's office at Metro Police HQ, after dark.",
        ar: 'ادخل مكتب المأمور في مقر قيادة الشرطة بالليل.',
      },
      x: -28,
      z: 76,
      reward: 1600,
      color: 0xf59e0b,
    },
    {
      id: 'stunt',
      title: { en: 'Bay Stunt Show', ar: 'عرض نطات الكورنيش' },
      description: { en: 'Land 2 vehicle ramp jumps at high speed!', ar: 'نط بعربية أو موتوسيكل مرتين من على الرامب!' },
      x: 28,
      z: 62,
      reward: 950,
      color: 0x14b8a6,
    },
    // Campaign mission spots.
    PRELUDE_CAFE.spot,
    MISSION_01.spot,
    MISSION_02.spot,
    MISSION_03.spot,
    // 05 and 06 close the chain behind 04 now that 01-04 all exist; the
    // prerequisite is in MISSION_PREREQUISITE, not here.
    MISSION_05.spot,
    MISSION_06.spot,
    MISSION_07.spot,
    MISSION_08.spot,
    MISSION_10.spot,
    MISSION_11.spot,
    MISSION_12.spot,
    MISSION_04.spot,
  ];

  // Kareem, 31 Dec 2026: the old three-chapter story ring is not part of the
  // game any more - the campaign (prelude, then 01-12) is the story, and the
  // ring was offering its chapters at the same café the campaign opens at.
  // Hidden here rather than deleted: the configs above stay, and flipping the
  // flag puts the ring, its ring mesh and its map blip back as they were.
  const visibleMissionConfigs = legacyStoryRingVisible()
    ? missionConfigs
    : missionConfigs.filter((mc) => !LEGACY_STORY_RING_IDS.includes(mc.id as (typeof LEGACY_STORY_RING_IDS)[number]));

  await maybeYield();
  visibleMissionConfigs.forEach((mc) => {
    const ringGeo = pool.trackGeo(new THREE.RingGeometry(2.4, 3.0, 24));
    const ringMat = pool.trackMat(
      new THREE.MeshBasicMaterial({
        color: mc.color,
        side: THREE.DoubleSide,
        transparent: true,
        // A mission ring is a hint, not a light source. At 0.88 over a basic
        // material it was the hottest thing on the road at any time of day.
        opacity: 0.5,
      }),
    );
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.userData.gameplayMarker = true;
    ringMesh.rotation.x = -Math.PI / 2;
    // A roof ring is drawn on its roof: the height travels with the spot, and
    // the engine only offers the mission at that height.
    ringMesh.position.set(mc.x, (mc.y ?? 0) + 0.14, mc.z);
    scene.add(ringMesh);
    missionSpots.push({ ...mc, ringMesh });
  });


  // ---------------------------------------------------------------------------
  // Windows: instanced quads on every building face, split into unlit glass and
  // lit rooms. This is what gives the facades depth now that the walls are real
  // brick instead of a painted window grid.
  // ---------------------------------------------------------------------------
  {
    const glassMat = pool.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.windowDark,
        color: 0xffffff,
        metalness: 0.45,
        roughness: 0.14,
        envMapIntensity: 1.3,
      }),
    );
    const litMat = pool.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.windowLit,
        emissiveMap: textures.windowLit,
        emissive: new THREE.Color(0xffe3b0),
        emissiveIntensity: 0.55,
        roughness: 0.3,
        metalness: 0.1,
      }),
    );
    windowLitMat = litMat;

    const winGeo = pool.trackGeo(new THREE.PlaneGeometry(1.9, 2.2));
    const placements: Array<{ x: number; y: number; z: number; ry: number; lit: boolean }> = [];
    const hash = (a: number, b: number) => {
      const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
      return v - Math.floor(v);
    };

    buildings.forEach((b, bi) => {
      if (b.h < 4) return;
      const floors = Math.max(1, Math.floor((b.h - 3.2) / 3.4));
      const colsX = Math.max(1, Math.floor((b.w - 1.6) / 2.7));
      const colsZ = Math.max(1, Math.floor((b.d - 1.6) / 2.7));
      for (let f = 0; f < floors; f++) {
        const y = 3.2 + f * 3.4;
        for (let c = 0; c < colsX; c++) {
          const x = b.x - b.w / 2 + 1.5 + c * ((b.w - 3) / Math.max(1, colsX - 1 || 1));
          for (const sign of [1, -1]) {
            placements.push({ x, y, z: b.z + sign * (b.d / 2 + 0.06), ry: sign > 0 ? 0 : Math.PI, lit: hash(bi * 3 + c, f * 5) > 0.42 });
          }
        }
        for (let c = 0; c < colsZ; c++) {
          const z = b.z - b.d / 2 + 1.5 + c * ((b.d - 3) / Math.max(1, colsZ - 1 || 1));
          for (const sign of [1, -1]) {
            placements.push({ x: b.x + sign * (b.w / 2 + 0.06), y, z, ry: sign > 0 ? Math.PI / 2 : -Math.PI / 2, lit: hash(bi + 99, f + c) > 0.45 });
          }
        }
      }
    });

    const lit = placements.filter((p) => p.lit);
    const dark = placements.filter((p) => !p.lit);
    const winDummy = new THREE.Object3D();
    const buildWindows = (list: typeof placements, material: THREE.Material) => {
      if (!list.length) return;
      const inst = new THREE.InstancedMesh(winGeo, material, list.length);
      list.forEach((p, i) => {
        winDummy.position.set(p.x, p.y, p.z);
        winDummy.rotation.set(0, p.ry, 0);
        winDummy.scale.set(1, 1, 1);
        winDummy.updateMatrix();
        inst.setMatrixAt(i, winDummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = false;
      inst.receiveShadow = false;
      scene.add(inst);
    };
    buildWindows(lit, litMat);
    buildWindows(dark, glassMat);
  }

  // ---------------------------------------------------------------------------
  // Road decals: crosswalks, manhole covers, skid marks. One InstancedMesh per
  // decal type so a whole city of paint costs three draw calls.
  // ---------------------------------------------------------------------------
  if (options.decals) {
    const paintMat = pool.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.paintDecal,
        // Worn road paint: never the brightest thing in the frame.
        color: 0xdedad0,
        transparent: true,
        opacity: 0.5,
        roughness: 0.75,
        metalness: 0.0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    const stripeGeo = pool.trackGeo(new THREE.PlaneGeometry(0.62, 3.6));
    const stripesPerCrossing = 5;
    const crossings = ROAD_CENTERS.length * ROAD_CENTERS.length * 4;
    const stripes = new THREE.InstancedMesh(stripeGeo, paintMat, crossings * stripesPerCrossing);
    stripes.receiveShadow = false;
    const dummy = new THREE.Object3D();
    const q = new THREE.Quaternion();
    const qFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    const qFlatY = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, Math.PI / 2, 0, 'XYZ'));
    let si = 0;
    ROAD_CENTERS.forEach((rx) => {
      ROAD_CENTERS.forEach((rz) => {
        for (let side = 0; side < 4; side++) {
          for (let k = 0; k < stripesPerCrossing; k++) {
            const off = -5.0 + k * 2.5;
            let x = rx;
            let z = rz;
            let rot = qFlat;
            if (side === 0) {
              x = rx + off;
              z = rz - (ROAD_WIDTH / 2 - 0.9);
            } else if (side === 1) {
              x = rx + off;
              z = rz + (ROAD_WIDTH / 2 - 0.9);
            } else if (side === 2) {
              x = rx - (ROAD_WIDTH / 2 - 0.9);
              z = rz + off;
              rot = qFlatY;
            } else {
              x = rx + (ROAD_WIDTH / 2 - 0.9);
              z = rz + off;
              rot = qFlatY;
            }
            dummy.position.set(x, 0.045, z);
            dummy.quaternion.copy(rot);
            dummy.scale.setScalar(1);
            dummy.updateMatrix();
            stripes.setMatrixAt(si++, dummy.matrix);
          }
        }
      });
    });
    stripes.instanceMatrix.needsUpdate = true;
    scene.add(stripes);

    // Manhole covers.
    const holeGeo = pool.trackGeo(new THREE.CircleGeometry(0.55, 14));
    const holeMat = pool.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.55, metalness: 0.75, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    const holes = new THREE.InstancedMesh(holeGeo, holeMat, ROAD_CENTERS.length * ROAD_CENTERS.length * 2);
    let hi = 0;
    ROAD_CENTERS.forEach((rx) => {
      ROAD_CENTERS.forEach((rz) => {
        for (let k = 0; k < 2; k++) {
          dummy.position.set(rx + (k === 0 ? 4.4 : -5.6), 0.05, rz + (k === 0 ? -3.1 : 5.4));
          dummy.quaternion.copy(qFlat);
          dummy.scale.setScalar(k === 0 ? 1 : 0.8);
          dummy.updateMatrix();
          holes.setMatrixAt(hi++, dummy.matrix);
        }
      });
    });
    holes.instanceMatrix.needsUpdate = true;
    scene.add(holes);

    // Lane markings: solid edge lines and dashed centre lines, as instances so
    // a whole city of paint costs two draw calls. Worn, so they never look
    // freshly stencilled.
    const laneMat = pool.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.lanePaint,
        color: 0x9ea09a,
        transparent: true,
        opacity: 0.5,
        roughness: 0.97,
        metalness: 0.0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    const unitQuad = pool.trackGeo(new THREE.PlaneGeometry(1, 1));
    const segmentSpan = 44;
    const edgeCount = ROAD_CENTERS.length * BLOCK_CENTERS.length * 2 * 2;
    const dashCount = ROAD_CENTERS.length * BLOCK_CENTERS.length * 2 * 6;
    const edges = new THREE.InstancedMesh(unitQuad, laneMat, edgeCount);
    const dashes = new THREE.InstancedMesh(unitQuad, laneMat, dashCount);
    const lane = new THREE.Object3D();
    let ei = 0;
    let di = 0;
    const half = segmentSpan / 2;
    ROAD_CENTERS.forEach((rc) => {
      BLOCK_CENTERS.forEach((bc) => {
        // A removed row takes its markings with it, and so does a removed road.
        if (isRoadRemoved(rc) || isBlockRemoved(bc)) return;
        // Horizontal roads (run along x at z = rc).
        [-1, 1].forEach((side) => {
          lane.position.set(bc, 0.05, rc + side * 4.86);
          lane.rotation.set(-Math.PI / 2, 0, 0);
          lane.scale.set(segmentSpan, 0.16, 1);
          lane.updateMatrix();
          edges.setMatrixAt(ei++, lane.matrix);
        });
        for (let k = 0; k < 6; k++) {
          lane.position.set(bc - half + 3.6 + k * 7, 0.05, rc);
          lane.rotation.set(-Math.PI / 2, 0, 0);
          lane.scale.set(4.2, 0.16, 1);
          lane.updateMatrix();
          dashes.setMatrixAt(di++, lane.matrix);
        }
        // Vertical roads (run along z at x = rc).
        [-1, 1].forEach((side) => {
          lane.position.set(rc + side * 4.86, 0.05, bc);
          lane.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
          lane.scale.set(segmentSpan, 0.16, 1);
          lane.updateMatrix();
          edges.setMatrixAt(ei++, lane.matrix);
        });
        for (let k = 0; k < 6; k++) {
          lane.position.set(rc, 0.05, bc - half + 3.6 + k * 7);
          lane.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
          lane.scale.set(4.2, 0.16, 1);
          lane.updateMatrix();
          dashes.setMatrixAt(di++, lane.matrix);
        }
      });
    });
    // The arrays were sized for the whole grid, so the instances the guards
    // skipped have to be cut off the end or they draw at the origin.
    edges.count = ei;
    dashes.count = di;
    edges.instanceMatrix.needsUpdate = true;
    dashes.instanceMatrix.needsUpdate = true;
    scene.add(edges, dashes);

    // Burnt rubber on the boulevards.
    const skidGeo = pool.trackGeo(new THREE.PlaneGeometry(0.45, 4.2));
    const skidMat = pool.trackMat(
      // Unlit and near-black read as holes in the road in daylight; keep them
      // soft and warm so they are a scuff, not a streak of paint.
      new THREE.MeshBasicMaterial({ color: 0x3a352f, transparent: true, opacity: 0.13, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
    );
    const rngSkid = makeRng(90210);
    const skids = new THREE.InstancedMesh(skidGeo, skidMat, 48);
    for (let i = 0; i < 48; i++) {
      const alongX = rngSkid() > 0.5;
      const lane = ROAD_CENTERS[Math.floor(rngSkid() * ROAD_CENTERS.length)];
      const pos = -120 + rngSkid() * 240;
      dummy.position.set(alongX ? pos : lane + (rngSkid() - 0.5) * 6, 0.04, alongX ? lane + (rngSkid() - 0.5) * 6 : pos);
      dummy.quaternion.copy(alongX ? qFlatY : qFlat);
      dummy.scale.set(1, 1, 1 + rngSkid() * 1.2);
      dummy.updateMatrix();
      skids.setMatrixAt(i, dummy.matrix);
    }
    skids.instanceMatrix.needsUpdate = true;
    scene.add(skids);
  }

  // ---------------------------------------------------------------------------
  if (lightPoolPositions.length) {
    // Shared radial-gradient texture: warm in the middle, nothing at the rim.
    const pc = document.createElement('canvas');
    pc.width = 128;
    pc.height = 128;
    const pctx = pc.getContext('2d')!;
    const grad = pctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,232,182,0.95)');
    grad.addColorStop(0.3, 'rgba(255,212,148,0.5)');
    grad.addColorStop(0.65, 'rgba(255,196,124,0.16)');
    grad.addColorStop(1, 'rgba(255,190,120,0)');
    pctx.fillStyle = grad;
    pctx.fillRect(0, 0, 128, 128);
    const ptex = new THREE.CanvasTexture(pc);
    ptex.colorSpace = THREE.SRGBColorSpace;

    const makePoolMat = (op: number) =>
      pool.trackMat(
        new THREE.MeshBasicMaterial({
          map: ptex,
          transparent: true,
          opacity: op,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
          polygonOffset: true,
          polygonOffsetFactor: -8,
          polygonOffsetUnits: -8,
        }),
      ) as unknown as THREE.MeshBasicMaterial;

    lightPoolMat = makePoolMat(0);
    roadPoolMat = makePoolMat(0);
    lampGlowMat = makePoolMat(0);

    const placeInstances = (
      mat: THREE.Material,
      items: { x: number; z: number; y: number; sx: number; sz: number }[],
    ) => {
      const geo = pool.trackGeo(new THREE.PlaneGeometry(1, 1));
      const inst = new THREE.InstancedMesh(geo, mat, items.length);
      const dummy = new THREE.Object3D();
      items.forEach((it, i) => {
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(it.sx, it.sz, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.renderOrder = 2;
      scene.add(inst);
    };

    // Pavement pool under each lamp.
    placeInstances(
      lightPoolMat,
      lightPoolPositions.map(([x, z]) => ({ x, z, y: 0.16, sx: 13, sz: 13 })),
    );
    // Elongated pool on the asphalt, longer along the road direction.
    placeInstances(
      roadPoolMat,
      roadPoolPositions.map((p) => ({
        x: p.x,
        z: p.z,
        y: 0.15,
        sx: p.alongX ? 22 : 13,
        sz: p.alongX ? 13 : 22,
      })),
    );

    // Visible source: crossed additive quads at each lamp head.
    const glowGeo = pool.trackGeo(new THREE.PlaneGeometry(2.4, 2.4));
    const glow = new THREE.InstancedMesh(glowGeo, lampGlowMat, lampHeadPositions.length * 2);
    const gd = new THREE.Object3D();
    lampHeadPositions.forEach(([x, z], i) => {
      [0, Math.PI / 2].forEach((ry, j) => {
        gd.position.set(x, 5.34, z);
        gd.rotation.set(0, ry, 0);
        gd.scale.set(1, 1, 1);
        gd.updateMatrix();
        glow.setMatrixAt(i * 2 + j, gd.matrix);
      });
    });
    glow.instanceMatrix.needsUpdate = true;
    glow.renderOrder = 3;
    scene.add(glow);
    lampGlowMesh = glow;
  }

  // Procedural instancing: grass tufts, beach rocks and street clutter are all
  // placed procedurally and drawn as a single instanced buffer per asset.
  // ---------------------------------------------------------------------------
  if (options.instancing) {
    const rng = makeRng(20261229);
    const detailScale = options.detail >= 2 ? 1.35 : 1;
    // Scattered tufts read as burnt weeds sitting on the lawn rather than as
    // grass. The lawn texture and colour carry the ground at this scale, so the
    // scatter stays off until there is a tuft that reads as unevenness.
    const tuftCount = 0;
    const rockCount = Math.round(140 * detailScale);

    // Two crossed alpha planes, built by hand so it is one geometry.
    const tuftGeo = new THREE.BufferGeometry();
    const verts: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const quad = (ax: number, az: number, bx: number, bz: number, base: number) => {
      const start = verts.length / 3;
      verts.push(ax, 0, az, bx, 0, bz, bx, base, bz, ax, base, az);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
    };
    quad(-0.2, 0, 0.2, 0, 0.3);
    quad(0, -0.2, 0, 0.2, 0.3);
    tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    tuftGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    tuftGeo.setIndex(idx);
    tuftGeo.computeVertexNormals();

    const tuftMat = pool.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.grassTuft,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.95,
        metalness: 0,
        color: 0xa8b98c,
        emissive: 0x1d2a16,
        emissiveIntensity: 0.18,
      }),
    );
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
    const dummy2 = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0;
    let guard = 0;
    while (placed < tuftCount && guard < tuftCount * 24) {
      guard++;
      const pick = rng();
      let x: number;
      let z: number;
      if (pick < 0.55) {
        // Park lawn around the fountain square.
        x = -28 + (rng() - 0.5) * 36;
        z = -28 + (rng() - 0.5) * 36;
      } else if (pick < 0.8) {
        // Green verges between the boulevards.
        const bx = BLOCK_CENTERS[Math.floor(rng() * BLOCK_CENTERS.length)];
        const bz = BLOCK_CENTERS[Math.floor(rng() * BLOCK_CENTERS.length)];
        x = bx + (rng() - 0.5) * 40;
        z = bz + (rng() - 0.5) * 40;
      } else {
        // Green verges along the boulevards.
        const bx = BLOCK_CENTERS[Math.floor(rng() * BLOCK_CENTERS.length)];
        const bz = BLOCK_CENTERS[Math.floor(rng() * BLOCK_CENTERS.length)];
        x = bx + (rng() - 0.5) * 40;
        z = bz + (rng() - 0.5) * 40;
      }
      // Scatter around a removed row lands on the beach, not on a verge.
      const nearBlock = BLOCK_CENTERS.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
      if (isBlockRemoved(nearBlock)) continue;
      const blocked = buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + 1 && Math.abs(z - b.z) < b.d / 2 + 1);
      const onRoad = ROAD_CENTERS.some((rc) => Math.abs(x - rc) < ROAD_WIDTH / 2 + 1) || ROAD_CENTERS.some((rc) => Math.abs(z - rc) < ROAD_WIDTH / 2 + 1);
      if (blocked || onRoad) continue;
      // Tufts on pavement were the dark patches growing out of the slabs. They
      // only belong on the park lawn or the beach now.
      const onSand = x > 158;
      if (!onSand && !onLawn(x, z)) continue;
      dummy2.position.set(x, onSand ? ROAD_SURFACE_Y : groundTopAt(x, z), z);
      dummy2.rotation.set(0, rng() * Math.PI, 0);
      const s = 0.45 + rng() * 0.5;
      dummy2.scale.set(s, s * (0.55 + rng() * 0.5), s);
      dummy2.updateMatrix();
      tufts.setMatrixAt(placed, dummy2.matrix);
      color.setHSL(0.24 + rng() * 0.06, 0.22 + rng() * 0.14, 0.42 + rng() * 0.14);
      tufts.setColorAt(placed, color);
      placed++;
    }
    tufts.count = placed;
    tufts.instanceMatrix.needsUpdate = true;
    if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
    tufts.castShadow = false;
    tufts.receiveShadow = false;
    scene.add(tufts);

    const rockGeo = pool.trackGeo(new THREE.DodecahedronGeometry(0.42, 0));
    const rockMat = pool.trackMat(new THREE.MeshStandardMaterial({ color: 0xa8998a, roughness: 0.95, flatShading: true }));
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    for (let i = 0; i < rockCount; i++) {
      const onBeach = rng() > 0.35;
      const x = onBeach ? 165 + rng() * 28 : PARK_X + (rng() - 0.5) * 36;
      const z = onBeach ? -175 + rng() * 350 : PARK_Z + (rng() - 0.5) * 36;
      if (!onBeach && !onLawn(x, z)) continue;
      dummy2.position.set(x, onBeach ? ROAD_SURFACE_Y : groundTopAt(x, z), z);
      dummy2.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      const s = 0.5 + rng() * 1.1;
      dummy2.scale.set(s, s * (0.6 + rng() * 0.5), s);
      dummy2.updateMatrix();
      rocks.setMatrixAt(i, dummy2.matrix);
      color.setHSL(0.08, 0.08 + rng() * 0.08, 0.55 + rng() * 0.18);
      rocks.setColorAt(i, color);
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    scene.add(rocks);
  }

  // ---------------------------------------------------------------------------
  // Static geometry merge. Every static wall box and roof cap that shares a
  // material becomes one mesh, which cuts the draw calls for a city of hundreds
  // of boxes to one per material. Only direct scene children that use one of the
  // static wall/roof materials are touched, so LODs, props, decals, interiors
  // and anything animated stay exactly as they are.
  // ---------------------------------------------------------------------------
  {
    const staticMats = new Set<THREE.Material>([...wallMats, roofMat]);
    const buckets = new Map<THREE.Material, THREE.Mesh[]>();
    scene.children.forEach((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material || Array.isArray(mesh.material)) return;
      if (!staticMats.has(mesh.material as THREE.Material)) return;
      const geo = mesh.geometry as THREE.BufferGeometry;
      if (!geo.attributes.position || !geo.attributes.normal || !geo.attributes.uv) return;
      const list = buckets.get(mesh.material as THREE.Material) ?? [];
      list.push(mesh);
      buckets.set(mesh.material as THREE.Material, list);
    });
    let mergedCount = 0;
    buckets.forEach((list, material) => {
      if (list.length < 2) return;
      const geos: THREE.BufferGeometry[] = [];
      list.forEach((mesh) => {
        mesh.updateMatrixWorld(true);
        const g = mesh.geometry.clone();
        g.applyMatrix4(mesh.matrixWorld);
        // Merge needs identical attribute sets; drop anything extra.
        for (const key of Object.keys(g.attributes)) {
          if (key !== 'position' && key !== 'normal' && key !== 'uv') g.deleteAttribute(key);
        }
        geos.push(g);
      });
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) return;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      list.forEach((old) => {
        scene.remove(old);
        old.geometry.dispose();
      });
      mergedCount += list.length - 1;
    });
    if (mergedCount > 0) console.info(`[city] merged ${mergedCount} static wall/roof meshes`);
    // An InstancedMesh is frustum-culled against its *base* geometry bounds, so a
    // city-wide instanced buffer disappears as soon as the origin piece leaves the
    // view. Disable culling for them; they are few draw calls each.
    scene.traverse((o) => {
      const inst = o as THREE.InstancedMesh;
      if (inst.isInstancedMesh) {
        inst.frustumCulled = false;
        if (!inst.geometry.boundingSphere) inst.geometry.computeBoundingSphere();
      }
    });
  }

  // Kareem's four street posters, placed after the static merge so they keep
  // their own lit faces. Two wide ads on their own posts beside the road, the
  // square one on the grocer's front, the film poster on a shop wall a player
  // walks past - each one where its own shape belongs.
  const boundsOf = (id: string) => interiors.find((i) => i.id === id)?.bounds;
  addStreetAdvertising({
    scene,
    neonMats,
    slots: {
      momtaz: textures.brandAssets.advertElhadMomtaz,
      geely: textures.brandAssets.advertGeely,
      obour: textures.brandAssets.advertObour,
      melhama: textures.brandAssets.advertMelhama,
    },
    grocer: boundsOf('alnour-market-interior'),
    techShop: boundsOf('abqarino-tech-shop'),
  });

  await maybeYield();
  return {
    buildings,
    rooftops,
    bridges,
    ramps,
    pickups,
    restaurants,
    props,
    missionSpots,
    interiors,
    garagePads,
    speedBumps,
    atms,
    lampBulbMats,
    buildingMats,
    neonMats,
    windowLitMat,
    lightPoolMat,
    shopPoolMat,
    roadPoolMat,
    lampGlowMat,
    lampGlowMesh,
    roadMats: [roadMatH, roadMatV, interMat],
    sidewalkMat,
    lods,
    flagUniforms,
    waterMesh,
    waterUniforms: water.uniforms,
    glowMeshes,
    pool,
    // External GLB buildings are placed after the city exists, from the table in
    // glbBuildingTable.ts. Empty table today, so this resolves to an empty list.
    applyGlbBuildings: () => applyGlbBuildings(scene, (c) => addBuilding(c)),
  };
}
