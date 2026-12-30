import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * External GLB buildings.
 *
 * The city's own blocks are built in code, which means every new building is a
 * code change. This path lets a building arrive as a file instead: drop a GLB in
 * `public/models/buildings/` and place it by position, target height and
 * rotation. The importer does the four things a hand-built block does for free:
 *
 *  - scale. A GLB has whatever units its author used. The model is scaled so its
 *    own bounding box is exactly the requested height, so a 9 m school is 9 m
 *    whatever the file says.
 *  - grounding. The model is dropped so the bottom of its bounding box sits on
 *    the surface under it, not at its authored origin.
 *  - shadows. Every mesh casts and receives, so it lights like the rest of the
 *    street instead of reading as a flat cut-out.
 *  - collision. The footprint comes back in metres and the caller registers it,
 *    so the player cannot walk through it and cars do not drive into it.
 *
 * One copy of each file is kept in memory; repeats are clones, which share
 * geometry and materials, so a hundred copies of one building are cheap.
 */

export interface GlbBuildingSpec {
  /** URL under the site root, e.g. '/models/buildings/school.glb'. */
  url: string;
  x: number;
  z: number;
  /** Height in metres. The model is scaled to exactly this. */
  height: number;
  /**
   * Use the file's own scale instead of scaling to `height`. Set for assets that
   * are already authored in metres; scaling those to a bounding-box height would
   * shrink a building by its rooftop props.
   */
  scale?: number;
  /** Rotation about Y in radians. Default 0. */
  rotationY?: number;
  /** Y of the surface the building stands on. Default 0.2, the city's pavement. */
  groundY?: number;
  /**
   * Collision as a union of boxes in metres of the finished building, in the
   * asset's local space. An L is two boxes, a U is three. Not scaled with the
   * mesh: metres are metres, whatever units the file was authored in.
   * Omitted: the importer falls back to one box around the whole bounding box.
   */
  colliders?: GlbBoxCollider[];
  /** Metres the mesh sits below the surface, for anything modelled below grade. */
  groundOffset?: number;
  /**
   * LOD levels that live as named nodes inside the one GLB. Each entry is the
   * node name and the distance at which it takes over. When present the importer
   * builds a THREE.LOD, so exactly one level is visible at a time and the switch
   * happens with distance instead of by hand.
   */
  lod?: Array<{ node: string; distance: number }>;
  /**
   * Walkable roof deck height above the ground, when it differs from the top of
   * the body collider (a parapet is 0.55 m above the deck a player stands on).
   */
  deck?: number;
  /**
   * Facade tint, applied to the building's own materials so a street is not one
   * colour. Multiplies the vertex colours; it does not touch emissive, so lit
   * windows keep their light.
   */
  tint?: number;
  /**
   * Night windows. Set false to leave the asset's own materials alone. Omitted
   * lights whatever the asset names as a window, which is nothing until the
   * asset side does the naming pass.
   */
  windows?: WindowLighting | false;
}

/** One collision box in the asset's local space, in metres of the finished building. */
export interface GlbBoxCollider {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Box bottom above the ground, for rooftop boxes. Default 0, i.e. on the ground. */
  y?: number;
}

/** How the engine lights an imported building's windows at night. */
export interface WindowLighting {
  /** Fraction of window meshes that come out lit. Default 0.55. */
  litFraction?: number;
  /** Emissive colour of a lit window. Default warm sodium. */
  color?: number;
  /** Emissive intensity of a lit window. Default 1.1. */
  intensity?: number;
  /** Share of windows that are lit at all, 0-1. Default 0.38. */
  occupied?: number;
}

/** What counts as a window. The asset side names the quads; we light what they name. */
const WINDOW_NAME = /^(window|shopglass|windowpane|glazing)/i;

/** A stable small hash of a name, so the same pane lights the same way every load. */
function nameHash(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i += 1) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * The four kinds of window a street has at night. Every pane lands in one of
 * them, and each bucket is one merged mesh with one material, so a building of
 * 57 panes costs four draw calls instead of 57.
 */
const WINDOW_BUCKETS: Array<{ key: string; emissive: number; intensity: number; roughness: number; metalness: number }> = [
  // Dark glass is not a hole: it keeps a sheen so it catches the lamp opposite.
  { key: 'off', emissive: 0x000000, intensity: 0, roughness: 0.32, metalness: 0.3 },
  // A television on in the next flat: cool, weak, nothing like a lamp.
  { key: 'dim', emissive: 0x9fb6cc, intensity: 0.32, roughness: 0.55, metalness: 0.1 },
  // Ordinary domestic light, about 2700 K.
  { key: 'warm', emissive: 0xffab5e, intensity: 0.85, roughness: 0.6, metalness: 0.08 },
  // A bright room, still amber rather than white, and held below clipping.
  { key: 'bright', emissive: 0xffa64d, intensity: 1.15, roughness: 0.6, metalness: 0.08 },
  // Shop glass: a lit interior behind glass, not a light panel. Dimmer and
  // flatter than a window, because the eye reads area and a big slab at window
  // brightness is the thing that looks like paper on the wall.
  { key: 'shop', emissive: 0xd89a55, intensity: 0.42, roughness: 0.35, metalness: 0.15 },
];

/**
 * Which bucket a pane falls in.
 *
 * Weights are deliberately lopsided: most windows are dark, a fifth are dim, and
 * only a twentieth are bright, because a floor of flats at night is one neighbour
 * up and the next asleep. Shop glass always takes the shop bucket, and a very
 * large pane is capped at warm however the hash falls - a big slab at bright
 * intensity is what made the first pass look like paper on the wall.
 */
function bucketFor(hash: number, name: string, area: number, occupied = 0.38): number {
  if (/^shopglass/i.test(name)) return 4;
  const roll = (hash % 1000) / 1000;
  // How many windows are lit is a property of the building, not of the street:
  // a block of flats with two families up is not the same as an office with the
  // cleaners in. `occupied` is that building's share of lit windows, and the
  // rest of the roll is shared out between dim, warm and bright.
  let bucket: number;
  if (roll < 1 - occupied) bucket = 0;
  else {
    const lit = (roll - (1 - occupied)) / Math.max(0.01, occupied);
    bucket = lit < 0.45 ? 1 : lit < 0.85 ? 2 : 3;
  }
  if (area > 2.5 && bucket > 2) bucket = 2;
  return bucket;
}

export interface WindowLightingResult {
  /** Panes the asset named. */
  panes: number;
  /** Buckets actually built, i.e. the draw calls this building pays for windows. */
  buckets: number;
  /** Panes in each bucket, in WINDOW_BUCKETS order. */
  perBucket: number[];
}

/**
 * Light the windows the asset names.
 *
 * The panes arrive as one node each, which is lovely to identify and ruinous to
 * draw: 23 to 57 draw calls per building. So they are sorted into four buckets
 * by a hash of their name, merged per bucket, and drawn as four meshes. The
 * merged meshes go into the same parent the panes came from, so the LOD system
 * still hides them with the full-detail level.
 */
export function lightImportedWindows(group: THREE.Object3D, options: WindowLighting = {}): WindowLightingResult {
  const panes: THREE.Mesh[] = [];
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && WINDOW_NAME.test(mesh.name || '')) panes.push(mesh);
  });
  const perBucket = [0, 0, 0, 0, 0];
  if (!panes.length) return { panes: 0, buckets: 0, perBucket };

  const intensityScale = options.intensity ?? 1;
  // One merge set per (parent, bucket), so a building whose panes hang off two
  // nodes still keeps its transforms right.
  const sets = new Map<string, { parent: THREE.Object3D; bucket: number; geos: THREE.BufferGeometry[]; material: THREE.Material }>();

  for (const pane of panes) {
    const parent = pane.parent ?? group;
    parent.updateMatrixWorld(true);
    const inverse = new THREE.Matrix4().copy(parent.matrixWorld).invert();
    const local = new THREE.Matrix4().multiplyMatrices(inverse, pane.matrixWorld);
    pane.geometry.computeBoundingBox();
    const box = pane.geometry.boundingBox;
    const size = box ? box.getSize(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1);
    const dims = [size.x, size.y, size.z].sort((a, b) => b - a);
    const area = dims[0] * dims[1];
    const bucket = bucketFor(nameHash(pane.name), pane.name, area, options.occupied ?? 0.38);
    perBucket[bucket] += 1;
    const key = `${parent.uuid}:${bucket}`;
    const set = sets.get(key) ?? {
      parent,
      bucket,
      geos: [],
      material: (pane.material as THREE.Material),
    };
    const geometry = pane.geometry.clone();
    geometry.applyMatrix4(local);
    set.geos.push(geometry);
    sets.set(key, set);
    pane.removeFromParent();
  }

  let built = 0;
  sets.forEach((set) => {
    const merged = mergeGeometries(set.geos, false);
    set.geos.forEach((g) => g.dispose());
    if (!merged) return;
    const spec = WINDOW_BUCKETS[set.bucket];
    const material = (set.material as THREE.MeshStandardMaterial).clone();
    material.emissive = new THREE.Color(spec.emissive);
    material.emissiveIntensity = spec.intensity * intensityScale;
    // Dark glass should still catch the lamps rather than swallow them.
    material.roughness = spec.roughness;
    material.metalness = spec.metalness;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `windows-${spec.key}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    set.parent.add(mesh);
    built += 1;
  });

  return { panes: panes.length, buckets: built, perBucket };
}

export interface GlbBuildingResult {
  group: THREE.Group;
  /** Footprint width and depth after scaling, in metres. */
  width: number;
  depth: number;
  height: number;
  triangles: number;
  /** Every triangle in the file, all LOD levels and props included. */
  trianglesTotal: number;
  meshes: number;
  /** Materials the model brought with it. */
  materials: number;
  /** Window panes the asset named, 0 when it does not name any. */
  windowsLit: number;
  /** Draw calls those windows cost after bucketing. */
  windowDraws: number;
}

export interface GlbCollider {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  roofY?: number;
  isHouse?: boolean;
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Group>>();

function loadOnce(url: string): Promise<THREE.Group> {
  const hit = cache.get(url);
  if (hit) return hit;
  const job = new Promise<THREE.Group>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => resolve(gltf.scene as THREE.Group),
      undefined,
      (err) => reject(err),
    );
  });
  cache.set(url, job);
  return job;
}

/**
 * Start a building's download now and place it later.
 *
 * The city places buildings one at a time and each placement awaits its own
 * file, so without this the second building is not even requested until the
 * first one has arrived: fourteen files in a nine-second serial window that
 * gates first paint. `loadOnce` caches the in-flight promise, so the placement
 * loop's own `await loadOnce(url)` returns the download already in progress and
 * placement still happens in the authored order, one building as each file
 * lands. Nothing here parses: the parse happens inside placeGlbBuilding, so
 * firing the whole set does not put a decode block on the main thread.
 */
export function prefetchGlbBuilding(url: string): void {
  void loadOnce(url).catch(() => undefined);
}

/** Drop a cached GLB into the scene at a spec. Resolves with its real size. */
export async function placeGlbBuilding(
  spec: GlbBuildingSpec,
  scene: THREE.Scene,
  register?: (collider: GlbCollider) => void,
): Promise<GlbBuildingResult> {
  const source = await loadOnce(spec.url);
  const group = source.clone(true);
  // Light the windows before the LOD levels are detached: the window quads are
  // children of whichever level holds them.
  const windowLighting: WindowLightingResult =
    spec.windows === false ? { panes: 0, buckets: 0, perBucket: [0, 0, 0, 0] } : lightImportedWindows(group, spec.windows ?? {});
  const windowsLit = windowLighting.panes;

  // LOD levels that live as nodes in the same file. Detach each into a THREE.LOD
  // so the renderer switches them by distance; without this all three draw at
  // once and every measurement is the sum of the three.
  if (spec.lod?.length) {
    const lod = new THREE.LOD();
    for (const level of spec.lod) {
      const node = group.getObjectByName(level.node);
      if (!node) continue;
      node.removeFromParent();
      lod.addLevel(node, level.distance);
    }
    if (lod.levels.length) group.add(lod);
  }

  // Measure before scaling: the file's own units.
  group.updateMatrixWorld(true);
  const raw = new THREE.Box3().setFromObject(group);
  const rawSize = new THREE.Vector3();
  raw.getSize(rawSize);
  const scale = spec.scale ?? spec.height / (rawSize.y || 1);
  group.scale.setScalar(scale);

  // Re-measure at the new scale so the footprint handed back is in metres.
  group.updateMatrixWorld(true);
  const scaled = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  scaled.getSize(size);

  const groundY = spec.groundY ?? 0.2;
  group.position.set(spec.x, groundY - scaled.min.y - (spec.groundOffset ?? 0), spec.z);
  if (spec.rotationY) group.rotation.y = spec.rotationY;

  // Tint the facades before measuring: one cloned material per mesh, so two
  // copies of the same building on one street can be two different colours.
  // A tint of 0 is a mistake, not a colour: it multiplies every vertex colour to
  // black. Treat it as "no tint" so a bad call site cannot black out an asset.
  if (spec.tint !== undefined && spec.tint > 0) {
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const paint = (material: THREE.Material) => {
        const next = (material as THREE.MeshStandardMaterial).clone();
        next.color = new THREE.Color(spec.tint as number);
        return next;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(paint) : paint(mesh.material);
    });
  }

  let triangles = 0; // the level that actually draws (LOD0), never the sum of levels
  let trianglesTotal = 0; // everything in the file, props and all
  let meshes = 0;
  const mats = new Set<string>();
  // Count the whole file first, then the level that draws. The difference is the
  // LOD levels and props the renderer never shows at once, and reporting the
  // total as "triangles" is how a 5,538-triangle building gets quoted at 6,604.
  const countTriangles = (root: THREE.Object3D) => {
    let sum = 0;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry as THREE.BufferGeometry;
      sum += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
    });
    return sum;
  };
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes += 1;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const m = mesh.material as THREE.Material | THREE.Material[];
    (Array.isArray(m) ? m : [m]).forEach((mm) => mats.add(mm.uuid));
  });
  trianglesTotal = countTriangles(group);
  let lodNode: THREE.LOD | null = null;
  group.traverse((o) => {
    if ((o as THREE.LOD).isLOD && !lodNode) lodNode = o as THREE.LOD;
  });
  triangles = lodNode && (lodNode as THREE.LOD).levels.length ? countTriangles((lodNode as THREE.LOD).levels[0].object) : trianglesTotal;

  scene.add(group);

  const width = Math.round(size.x * 100) / 100;
  const depth = Math.round(size.z * 100) / 100;
  const height = Math.round(size.y * 100) / 100;
  // Collision. A union of boxes from the sidecar when the asset is not a plain
  // rectangle, one box around the bounding box otherwise.
  const ry = spec.rotationY ?? 0;
  const cos = Math.cos(ry);
  const sin = Math.sin(ry);
  if (spec.colliders?.length) {
    for (const c of spec.colliders) {
      const cx = c.x;
      const cz = c.z;
      const cw = c.w;
      const cd = c.d;
      const base = c.y ?? 0;
      const ch = c.h;
      // The engine's collider height is the absolute top of the box, and roofY is
      // the surface the player stands on. A body box that reaches the parapet
      // (13.70) still lets the player stand on the deck (13.15) below it.
      const top = base + ch;
      const isBody = base === 0;
      register?.({
        x: spec.x + cx * cos + cz * sin,
        z: spec.z - cx * sin + cz * cos,
        w: Math.abs(cw * cos) + Math.abs(cd * sin),
        d: Math.abs(cw * sin) + Math.abs(cd * cos),
        h: top,
        roofY: groundY + (isBody && spec.deck !== undefined ? spec.deck : top),
        isHouse: true,
      });
    }
  } else {
    register?.({
      x: spec.x,
      z: spec.z,
      w: width,
      d: depth,
      h: height,
      roofY: groundY + height,
      isHouse: true,
    });
  }

  return { group, width, depth, height, triangles: Math.round(triangles), trianglesTotal: Math.round(trianglesTotal), meshes, materials: mats.size, windowsLit, windowDraws: windowLighting.buckets };
}

/**
 * Read an asset's sidecar manifest. The manifest is the contract: height,
 * colliders, ground offset and LOD urls live there so the GLB stays a mesh.
 */
export async function loadBuildingManifest(url: string): Promise<Partial<GlbBuildingSpec>> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`manifest ${url} -> ${res.status}`);
  return manifestToSpec(await res.json());
}

/**
 * Read a sidecar into an import spec.
 *
 * The asset side's sidecars describe a building in metres: dimensions, the
 * walkable roof level, a collider list in the file's own space, and a LOD object
 * keyed by level. That is richer than the spec, so this is where it is folded
 * down. A sidecar in the older flat shape passes through unchanged.
 */
export function manifestToSpec(json: unknown): Partial<GlbBuildingSpec> {
  const manifest = json as Record<string, unknown> & {
    dimensions?: { wallHeight?: number; roofLevel?: number };
    colliders?: Array<{ x: number; z: number; w: number; d: number; h: number; y?: number }>;
    lod?: Record<string, { node?: string; minDistance?: number }>;
    groundOffset?: number;
    scale?: number;
  };
  if (!manifest?.dimensions?.wallHeight) return manifest as Partial<GlbBuildingSpec>;

  const lodEntries = manifest.lod && !Array.isArray(manifest.lod) ? Object.values(manifest.lod) : null;
  const lod = lodEntries
    ? lodEntries
        .filter((level) => typeof level?.node === 'string')
        .map((level) => ({ node: level.node as string, distance: level.minDistance ?? 0 }))
        .sort((a, b) => a.distance - b.distance)
    : undefined;

  return {
    // Authored in metres: keep the file's own scale, never scale to a bbox height.
    scale: manifest.scale ?? 1,
    groundOffset: manifest.groundOffset ?? 0,
    deck: manifest.dimensions.roofLevel,
    lod,
    colliders: manifest.colliders?.map((c) => ({ x: c.x, z: c.z, w: c.w, d: c.d, h: c.h, y: c.y ?? 0 })),
  };
}

/** Forget cached files, so a rebuilt asset is picked up without a reload. */
export function clearGlbBuildingCache(): void {
  cache.clear();
}
