import * as THREE from 'three';
import type { BuildingCollider } from '../city';

/**
 * The inland edge of the built city.
 *
 * The district is a corniche: a street with a frontage on one side, and on the
 * other side a beach band, and past that the plan's ground slab. The slab is
 * real ground with real blocks on it, but the blocks are sparse - the plan puts
 * 110 buildings over 668 by 790 m - so a player who walks off the promenade
 * crosses twenty metres of paving and then stands in a field with the city
 * behind him. That is the recording: «اللعبة مفيهاش الا اخطاء مفيش لعبة».
 *
 * So the built district gets an edge: one continuous line of buildings along
 * the back of the promenade band, at the same height and in the same palette as
 * the plan's blocks, closing the street off the way a real block closes it. It
 * is not a fence and it is not an invisible wall - it is a row of buildings the
 * player can see, walk up to and be stopped by, and the plan's taller blocks
 * stand behind it, so the skyline reads as a city that carries on rather than as
 * the end of the world.
 *
 * What it does not do: it does not add a district, move a single plan block, or
 * change the ground. It is one row of geometry, one collider, and the world the
 * player already had stops having a hole in it.
 */

export const CITY_EDGE = {
  /** The line the row stands on, in world x: the back of the promenade band. */
  x: -276,
  /** The row runs the length of the district's street. */
  fromZ: -450,
  toZ: 450,
  /** How deep the row is, along x. */
  depth: 8,
  /** One building every this many metres along z. */
  stride: 12,
} as const;

// Section 9's own palette, so the edge belongs to the plan and not to a fence.
const WALL_TONES = [0xead7bc, 0xdcc6a6, 0xe3cbaa] as const;
const ROOF_TONES = [0xe8b37b, 0xe9d7bc, 0xa05535] as const;
const FRAME = 0xf2e6d2;
const GLASS = 0x243141;

export interface CityEdgeResult {
  group: THREE.Group;
  /** Buildings in the row. */
  count: number;
  /** Slots left empty because a plan block already stands on the line. */
  skipped: number;
  colliders: BuildingCollider[];
}

/**
 * @param existing The colliders already in the city. A slot a plan block already
 *   fills is left alone: the block is the edge there, and two buildings in one
 *   place is how a wall ends up with a roof through it.
 */
export function buildCityEdge(
  scene: THREE.Scene,
  existing: readonly BuildingCollider[] = [],
): CityEdgeResult {
  const group = new THREE.Group();
  group.name = 'plan-city-edge';

  const wallGeos = new Map<number, THREE.BufferGeometry[]>();
  const roofGeos = new Map<number, THREE.BufferGeometry[]>();
  const frameGeos: THREE.BufferGeometry[] = [];
  const glassGeos: THREE.BufferGeometry[] = [];
  const colliders: BuildingCollider[] = [];

  // No gap between neighbours: a gap is a way through, and the whole point of
  // the row is that there is not one. The seam is kept by staggering the depth
  // and the height instead, which is what makes a terrace read as houses rather
  // than as a slab.
  const width = CITY_EDGE.stride;
  const centreX = CITY_EDGE.x;
  let index = 0;
  let skipped = 0;

  for (let z = CITY_EDGE.fromZ + CITY_EDGE.stride / 2; z < CITY_EDGE.toZ; z += CITY_EDGE.stride) {
    const step = index % 4;
    const height = 10 + step * 2;
    const depth = CITY_EDGE.depth + (index % 3) * 0.6;
    const halfDepth = depth / 2;

    const clash = existing.some(
      (b) =>
        Math.abs(b.x - centreX) < (b.w + depth) / 2 - 0.5 &&
        Math.abs(b.z - z) < (b.d + width) / 2 - 0.5,
    );
    if (clash) {
      skipped += 1;
      index += 1;
      continue;
    }

    const wallColour = WALL_TONES[index % WALL_TONES.length];
    const roofColour = ROOF_TONES[index % ROOF_TONES.length];

    const body = new THREE.BoxGeometry(depth, height, width);
    body.translate(centreX, height / 2 + 0.02, z);
    if (!wallGeos.has(wallColour)) wallGeos.set(wallColour, []);
    wallGeos.get(wallColour)!.push(body);

    const roof = new THREE.BoxGeometry(depth + 0.5, 0.4, width + 0.5);
    roof.translate(centreX, height + 0.22, z);
    if (!roofGeos.has(roofColour)) roofGeos.set(roofColour, []);
    roofGeos.get(roofColour)!.push(roof);

    // One face, the one the player sees: the east side, toward the street.
    // Openings are what stop a box reading as a box, and this row is close
    // enough to the road that a blank wall would be the most visible thing in
    // the district. Nothing is put on the far face, which nothing can reach.
    const faceX = centreX + halfDepth;
    const floors = 2 + Math.round((height - 10) / 2);
    const floorH = height / floors;
    const paneW = 1.4;
    const paneH = Math.min(2.0, floorH * 0.5);

    // Ground floor: a glazed band with piers between the bays.
    const bays = 3;
    const pier = 0.7;
    const usable = width - 2.0;
    const bayW = (usable - pier * (bays - 1)) / bays;
    if (bayW > 1.2) {
      const bandH = Math.min(2.6, floorH * 0.72);
      for (let b = 0; b < bays; b += 1) {
        const along = -usable / 2 + bayW / 2 + b * (bayW + pier);
        const pane = new THREE.PlaneGeometry(bayW, bandH);
        pane.rotateY(Math.PI / 2);
        pane.translate(faceX + 0.06, bandH / 2 + 0.06, z + along);
        glassGeos.push(pane);
      }
    }

    // Upper floors: framed windows.
    const cols = Math.max(1, Math.floor(width / 3.2));
    const colStep = width / cols;
    for (let row = 1; row < floors; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const along = -width / 2 + colStep * (col + 0.5);
        const y = floorH * (row + 0.55);
        const frame = new THREE.PlaneGeometry(paneW + 0.34, paneH + 0.34);
        frame.rotateY(Math.PI / 2);
        frame.translate(faceX + 0.05, y, z + along);
        frameGeos.push(frame);
        const pane = new THREE.PlaneGeometry(paneW, paneH);
        pane.rotateY(Math.PI / 2);
        pane.translate(faceX + 0.07, y, z + along);
        glassGeos.push(pane);
      }
    }

    colliders.push({ x: centreX, z, w: depth, d: width, h: height });
    index += 1;
  }

  for (const [colour, geos] of wallGeos) {
    const mesh = new THREE.Mesh(
      mergeAll(geos),
      new THREE.MeshStandardMaterial({ color: colour, roughness: 0.88 }),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const [colour, geos] of roofGeos) {
    const mesh = new THREE.Mesh(
      mergeAll(geos),
      new THREE.MeshStandardMaterial({ color: colour, roughness: 0.8 }),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (frameGeos.length) {
    group.add(
      new THREE.Mesh(mergeAll(frameGeos), new THREE.MeshStandardMaterial({ color: FRAME, roughness: 0.9 })),
    );
  }
  if (glassGeos.length) {
    group.add(
      new THREE.Mesh(
        mergeAll(glassGeos),
        new THREE.MeshStandardMaterial({ color: GLASS, roughness: 0.35, metalness: 0.1 }),
      ),
    );
  }

  scene.add(group);
  return { group, count: colliders.length, skipped, colliders };
}

/** Merge indexed box and plane geometries into one, the same helper the rest uses. */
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
