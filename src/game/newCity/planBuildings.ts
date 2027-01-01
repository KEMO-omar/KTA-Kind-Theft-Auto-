import * as THREE from 'three';
import { PLAN_ARTERIAL, PLAN_BLOCKS, planToWorld, worldToPlan } from '../planFrame';
import type { BuildingCollider } from '../city';
import { buildBlockFurniture, type FurnitureFace, type FurnitureRoof } from './blockFurniture';

/**
 * The buildings on the plan's 110 blocks.
 *
 * Heights are the one thing the plan does not give per block. Section 11 item 1
 * sets a single rule for the whole city: 2 to 4 floors, 10 to 14 m, and the
 * island wing is the only tall building (section 8, its roof at 32.8 m). The
 * wing is not built here.
 *
 * So every height below comes from MY rule and not from the file, and the rule
 * is written here so it can be checked:
 *
 *   floors = 2 + ((blockNumber + floor(area / 700)) % 3)   -> 2, 3 or 4
 *   height = 10 + (floors - 2) * 2                        -> 10, 12 or 14 m
 *
 * The earlier version multiplied the block number by 7 before the modulo, which
 * cycles 0, 1, 2 in lockstep with the block number and left 50 of the 110 blocks
 * at the lowest height. This one spreads them 35 / 36 / 39, and the area term
 * still leans the bigger blocks upward.
 *
 * blockNumber is the block's number in section 3, so a block's height never
 * moves between runs. None of these numbers is a plan figure.
 *
 * The plan's own numbers used here: the footprints (section 3), the courtyards
 * that stay open (section 4), the landmark colours (section 6) and the colours
 * themselves (section 9).
 */

/**
 * Section 4: the courtyards, plan coords, centre then size. The section's
 * heading says 44; its table has 22 rows, and these are the 22 it lists.
 */
const COURTYARDS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-76, 333, 75, 67], // 1
  [-203, 32, 66, 107], // 2
  [-362, 246, 63, 63], // 3
  [-332, 331, 55, 55], // 4
  [-253, 2, 38, 62], // 5
  [-192, 103, 45, 40], // 6
  [45, 355, 34, 79], // 7
  [-1, 196, 45, 55], // 8
  [-141, 101, 43, 39], // 9
  [-42, 442, 27, 48], // 10
  [-227, 467, 39, 41], // 11
  [-140, 55, 42, 40], // 12
  [-297, 614, 22, 47], // 13
  [223, 214, 21, 44], // 14
  [-65, 612, 20, 51], // 15
  [-274, 625, 22, 27], // 16
  [79, 355, 45, 17], // 17
  [22, 50, 21, 28], // 18
  [-16, 455, 21, 34], // 19
  [115, -502, 39, 28], // 20
  [-473, 590, 26, 22], // 21
  [-55, -499, 23, 23], // 22
];

// Section 9, measured off the image.
const WALL = 0xead7bc;
const ROOF_TERRACOTTA = 0xe8b37b;
const ROOF_CREAM = 0xe9d7bc;
const ROOF_RED = 0xa05535;
const ORANGE = 0xe58a54;
const GLASS_TONES = [0x1f2937, 0x243141, 0x1b2531];
const FRAME = 0xf2e6d2;
const DOOR = 0x3f2d1e;

/** The waterfront band's inland edge in world x: the Corniche road starts here. */
const WATERFRONT_INLAND_X = 91;
/** The waterline in world x. Past it is the island and the sea, not the shore. */
const WATERFRONT_WATERLINE_X = 186;

/** Section 6: the blocks the plan names by colour. Plan coords. */
const RED_ROOFS = { x: -405, z: 24, w: 67, d: 44 };
const ORANGE_BLOCK = { x: 167, z: 118, w: 39, d: 37 };
const WHITE_CROSS = { x: -250, z: 202, w: 47, d: 48 };
const BIG_WHITE = { x: -370, z: 513, w: 93, d: 126 };

const inside = (x: number, z: number, r: { x: number; z: number; w: number; d: number }) =>
  Math.abs(x - r.x) <= r.w / 2 && Math.abs(z - r.z) <= r.d / 2;

function heightFor(blockNumber: number, area: number): number {
  const floors = 2 + ((blockNumber + Math.floor(area / 700)) % 3);
  return 10 + (floors - 2) * 2;
}

export interface PlanBuildingsResult {
  group: THREE.Group;
  count: number;
  /** Lots left empty because an old-town building stands on them. */
  skipped: number;
  colliders: BuildingCollider[];
  /** Blocks that ended up with no building at all, by PLAN_BLOCKS index. */
  emptyBlocks: number[];
  /** Street furniture placed on the blocks' faces and roofs. */
  furniture: Record<string, number>;
}

/** Top of a block plot: the surface a building stands on and its props stand on. */
const PLOT_TOP = 0.16;

/**
 * Cream, four ways.
 *
 * The plan measures one wall colour off its image, and a city built from one
 * colour in one shape reads as a copy-paste: a row of thirty identical cream
 * boxes. These are that same cream at four shades, so a street has neighbours
 * that differ without a new colour entering the palette. The plan's own orange
 * block keeps its own colour and is not shaded.
 */
const WALL_SHADES = [1.0, 0.93, 1.06, 0.87];

function shade(hex: number, factor: number): number {
  const r = Math.min(255, Math.round(((hex >> 16) & 0xff) * factor));
  const g = Math.min(255, Math.round(((hex >> 8) & 0xff) * factor));
  const b = Math.min(255, Math.round((hex & 0xff) * factor));
  return (r << 16) | (g << 8) | b;
}

/**
 * @param existing The colliders already in the city. The old town stands inside
 *   the plan's footprint, and its removal is a later commit, so a block that
 *   would put a building through one of its buildings is left empty for now.
 *   Those blocks fill in when the old town comes down.
 * @param keepClear Points that must stay reachable: pickups, mission spots,
 *   restaurant and interior entrances. A building is not put on top of one.
 */
export function buildPlanBuildings(
  scene: THREE.Scene,
  existing: readonly BuildingCollider[] = [],
  keepClear: ReadonlyArray<{ x: number; z: number }> = [],
): PlanBuildingsResult {
  const group = new THREE.Group();
  group.name = 'plan-buildings';

  const wallGeos = new Map<number, THREE.BufferGeometry[]>();
  const roofGeos = new Map<number, THREE.BufferGeometry[]>();
  const glassGeos: THREE.BufferGeometry[] = [];
  const frameGeos: THREE.BufferGeometry[] = [];
  const doorGeos: THREE.BufferGeometry[] = [];
  const corniceGeos: THREE.BufferGeometry[] = [];
  const colliders: BuildingCollider[] = [];
  const emptyBlocks: number[] = [];
  const faces: FurnitureFace[] = [];
  const roofs: FurnitureRoof[] = [];
  let skipped = 0;

  PLAN_BLOCKS.forEach(([px, pz, wPlan, dPlan], index) => {
    // Blocks 87 and 95 carry the plan's own mission interiors (section 10):
    // mission 9's lobby and corridor and mission 12's room. A block building
    // here would bury them, which is exactly what it did to block 95 until the
    // player was stopped 0.9 m inside its door.
    if (index + 1 === 87 || index + 1 === 95) { skipped += 1; emptyBlocks.push(index); return; }
    let placedAny = false;
    const area = wPlan * dPlan;
    const height = heightFor(index + 1, area);
    const { x, z } = planToWorld(px, pz);
    // Plan X runs along world z and plan Z along world x, so the plan's width
    // is the world's depth.
    const wWorld = dPlan;
    const dWorld = wPlan;
    const inset = 1.4;
    const innerW = wWorld - inset * 2;
    const innerD = dWorld - inset * 2;
    if (innerW < 5 || innerD < 5) { emptyBlocks.push(index); return; }

    // A long block gets two buildings with an alley between them; a square one
    // gets one. The plan's alleys are the gaps between blocks, so the gap inside
    // a long block is kept at alley width rather than invented per block.
    const alongX = innerW >= innerD;
    const long = alongX ? innerW : innerD;
    const count = long > 42 ? 2 : 1;
    const gap = 2.6;
    const piece = (long - gap * (count - 1)) / count;

    for (let k = 0; k < count; k += 1) {
      const offset = (k - (count - 1) / 2) * (piece + gap);
      let lx = alongX ? x + offset : x;
      const lz = alongX ? z : z + offset;
      let lw = alongX ? piece : innerW;
      let ld = alongX ? innerD : piece;

      // The plan's block sizes are the bounding rectangle of a hand-drawn block,
      // so an edge can spill into the waterfront. Section 11 item 4: where a
      // block fights the street grid, the street grid wins. Nothing is built
      // over the Corniche's carriageway, which starts at world x 91.
      const inland = WATERFRONT_INLAND_X - 2;
      const eastEdge = lx + lw / 2;
      const westEdgeNow = lx - lw / 2;
      // Only the mainland has a waterfront; the island's blocks are past it.
      if (eastEdge > inland && westEdgeNow < WATERFRONT_WATERLINE_X) {
        const westEdge = lx - lw / 2;
        if (inland - westEdge < 5) continue;
        lw = inland - westEdge;
        lx = (westEdge + inland) / 2;
      }

      // The district's own carriageway runs the length of the Corniche at world
      // x -267 to -253, and the plan was drawn in a different frame, so nothing
      // above stops a plan block from being laid across it. Six of them were:
      // a driver going north from the spawn hit a fourteen-metre building at
      // z -59.5 after seventy-three metres of road, and four more stood in the
      // lane further along, one of them across the junction itself. The street
      // grid wins here exactly as it does at the waterfront: a lot that reaches
      // into the carriageway keeps the part west of it, and is dropped when what
      // is left is not a building.
      const LANE_WEST_EDGE = -267;
      const LANE_EAST_EDGE = -253;
      const LANE_CLEAR_X = -268;
      {
        const west = lx - lw / 2;
        const east = lx + lw / 2;
        if (east > LANE_WEST_EDGE && west < LANE_EAST_EDGE) {
          if (LANE_CLEAR_X - west < 5) { skipped += 1; continue; }
          lw = LANE_CLEAR_X - west;
          lx = (west + LANE_CLEAR_X) / 2;
        }
      }

      // The courtyards in section 4 stay open ground. Tested as an overlap, not
      // as "is the centre inside": a lot whose centre sits in the street can
      // still hang a corner over a courtyard, and three buildings did.
      // Plan X runs along world z, so the lot's plan width is its world depth.
      const plan = worldToPlan(lx, lz);
      const inCourt = COURTYARDS.some(([cx, cz, cw, cd]) =>
        Math.abs(cx - plan.x) < (cw + ld) / 2 && Math.abs(cz - plan.z) < (cd + lw) / 2);
      if (inCourt) { skipped += 1; continue; }

      // The arterial is the plan's own diagonal road (section 2, 12 m wide) and
      // it crosses blocks: a building on its line stops the traffic dead, which
      // is how this was found. Anything within the carriageway plus a metre of
      // the centre line is left open.
      const planForRoad = worldToPlan(lx, lz);
      let roadClear = false;
      for (let s = 0; s < PLAN_ARTERIAL.length - 1; s += 1) {
        const [ax, az] = PLAN_ARTERIAL[s];
        const [bx, bz] = PLAN_ARTERIAL[s + 1];
        const vx = bx - ax;
        const vz = bz - az;
        const len2 = vx * vx + vz * vz || 1;
        const tt = Math.max(0, Math.min(1, ((planForRoad.x - ax) * vx + (planForRoad.z - az) * vz) / len2));
        const dx = planForRoad.x - (ax + vx * tt);
        const dz = planForRoad.z - (az + vz * tt);
        if (Math.hypot(dx, dz) < 6 + 1 + Math.max(lw, ld) / 2) { roadClear = true; break; }
      }
      if (roadClear) { skipped += 1; continue; }

      // Nothing is built through a building that is already standing.
      const clashes = existing.some((b) =>
        Math.abs(b.x - lx) < (b.w + lw) / 2 + 0.3 && Math.abs(b.z - lz) < (b.d + ld) / 2 + 0.3);
      if (clashes) { skipped += 1; continue; }

      // Nothing is built on top of a pickup, a mission spot or a door.
      const covers = keepClear.some((q) =>
        Math.abs(q.x - lx) < lw / 2 + 1 && Math.abs(q.z - lz) < ld / 2 + 1);
      if (covers) { skipped += 1; continue; }

      const body = new THREE.BoxGeometry(lw, height, ld);
      body.translate(lx, height / 2 + 0.02, lz);
      const wallColour = inside(plan.x, plan.z, ORANGE_BLOCK)
        ? ORANGE
        : shade(WALL, WALL_SHADES[index % WALL_SHADES.length]);
      if (!wallGeos.has(wallColour)) wallGeos.set(wallColour, []);
      wallGeos.get(wallColour)!.push(body);

      // Section 9's measured palette, spread rather than repeated: the plan's
      // two roof colours alternate block by block, and the blocks it names in
      // section 6 keep their own colour. A street of thirty buildings is not
      // one colour.
      // Three roof colours by hash rather than strict alternation: alternation
      // is still a pattern, and two colours over 110 blocks is a checkerboard.
      const roofRoll = (index * 5) % 7;
      let roofColour = roofRoll < 3 ? ROOF_TERRACOTTA : roofRoll < 6 ? ROOF_CREAM : ROOF_RED;
      if (inside(plan.x, plan.z, RED_ROOFS)) roofColour = ROOF_RED;
      else if (inside(plan.x, plan.z, ORANGE_BLOCK)) roofColour = ORANGE;
      else if (inside(plan.x, plan.z, WHITE_CROSS) || inside(plan.x, plan.z, BIG_WHITE)) roofColour = ROOF_CREAM;

      // The parapet varies in thickness and overhang, which is what breaks a
      // roofline that would otherwise be one long straight edge.
      const roofThickness = 0.3 + (index % 3) * 0.12;
      const roofOverhang = 0.35 + (index % 4) * 0.12;
      const roof = new THREE.BoxGeometry(lw + roofOverhang, roofThickness, ld + roofOverhang);
      roof.translate(lx, height + 0.02 + roofThickness / 2, lz);
      if (!roofGeos.has(roofColour)) roofGeos.set(roofColour, []);
      roofGeos.get(roofColour)!.push(roof);

      // Openings, so a wall reads as a facade rather than a slab. Two things
      // only: a glazed band at street level and framed windows above it. The
      // plan does not mark which streets are commercial, so every street face
      // gets the band rather than inventing a commercial map.
      const floors = 2 + Math.round((height - 10) / 2);
      const floorH = height / floors;
      const paneW = 1.3 + ((index * 3) % 3) * 0.1;
      const paneH = Math.min(2.0, floorH * 0.55);
      const faceList: Array<[number, number, number, number, number]> = [
        // [face centre x, face centre z, face width, rotation y, outward sign]
        [lx, lz + ld / 2, lw, 0, 1],
        [lx, lz - ld / 2, lw, Math.PI, -1],
        [lx + lw / 2, lz, ld, Math.PI / 2, 1],
        [lx - lw / 2, lz, ld, -Math.PI / 2, -1],
      ];
      faceList.forEach(([fx, fz, faceW, rotY], fi) => {
        if (faceW < 6) return;
        // The face's own furniture, in the face's own frame. A block has four
        // street faces, so this is what turns an alley between two flat walls
        // into a street: awnings, ACs, a dish, a bin, a pot, a step.
        faces.push({
          x: fx,
          z: fz,
          width: faceW,
          rotation: rotY,
          wallHeight: height,
          groundY: PLOT_TOP,
          seed: index * 31 + fi * 7 + 1,
          door: fi === 0,
        });
        const place = (geo: THREE.PlaneGeometry, along: number, y: number, out: number) => {
          geo.rotateY(rotY);
          if (rotY === 0) geo.translate(fx + along, y, fz + out);
          else if (rotY === Math.PI) geo.translate(fx - along, y, fz - out);
          else if (rotY === Math.PI / 2) geo.translate(fx + out, y, fz + along);
          else geo.translate(fx - out, y, fz - along);
        };

        // Ground floor: shopfront bays with piers between them, not one
        // continuous band. The bay count and the pier width both vary with the
        // block, so no two neighbouring buildings read the same, and the bay in
        // the middle of the street face is a door.
        const bandH = Math.min(2.6, floorH * 0.72);
        const usable = faceW - 2.4;
        if (usable > 2) {
          const bays = Math.max(2, Math.min(5, Math.round(usable / 4.2)));
          const pier = 0.6 + ((index * 3) % 3) * 0.25;
          const bayW = (usable - pier * (bays - 1)) / bays;
          if (bayW > 1.2) {
            for (let b = 0; b < bays; b += 1) {
              const along = -usable / 2 + bayW / 2 + b * (bayW + pier);
              const isDoor = fi === 0 && b === Math.floor(bays / 2);
              const h = isDoor ? Math.min(2.4, floorH * 0.7) : bandH;
              if (isDoor) {
                const frame = new THREE.PlaneGeometry(bayW + 0.4, h + 0.3);
                place(frame, along, h / 2 + 0.04, 0.05);
                frameGeos.push(frame);
                const door = new THREE.PlaneGeometry(bayW, h);
                place(door, along, h / 2 + 0.02, 0.07);
                doorGeos.push(door);
              } else {
                const pane = new THREE.PlaneGeometry(bayW, h);
                place(pane, along, h / 2 + 0.06, 0.05);
                glassGeos.push(pane);
              }
            }
          }
        }

        // Upper floors: framed windows, laid out to the face's width.
        const cols = Math.max(1, Math.floor(faceW / 3.4));
        const step = faceW / cols;
        for (let row = 1; row < floors; row += 1) {
          for (let col = 0; col < cols; col += 1) {
            const along = -faceW / 2 + step * (col + 0.5);
            const y = floorH * (row + 0.55);
            const frame = new THREE.PlaneGeometry(paneW + 0.34, paneH + 0.34);
            place(frame, along, y, 0.05);
            frameGeos.push(frame);
            const pane = new THREE.PlaneGeometry(paneW, paneH);
            place(pane, along, y, 0.07);
            glassGeos.push(pane);
          }
        }
      });

      // A cornice line under the parapet on about half the buildings: the one
      // horizontal detail that stops a flat box reading as an untextured slab.
      if (index % 2 === 0) {
        const cornice = new THREE.BoxGeometry(lw + 0.16, 0.22, ld + 0.16);
        cornice.translate(lx, height - 0.35, lz);
        corniceGeos.push(cornice);
      }

      colliders.push({ x: lx, z: lz, w: lw, d: ld, h: height });
      roofs.push({ x: lx, z: lz, w: lw, d: ld, h: height, groundY: 0.02 + roofThickness, seed: index * 13 + 5 });
      placedAny = true;
    }
    // A block whose every lot was skipped keeps no plot: the ground takes it
    // back instead of leaving a bare cream platform in the middle of the block.
    if (!placedAny) emptyBlocks.push(index);
  });

  // Street furniture for the blocks. Same props, same materials, same sizes as
  // the Corniche frontage - instanced, so all of it is nine draw calls for the
  // whole district instead of nine per building.
  const furniture = buildBlockFurniture({ faces, roofs });
  group.add(furniture.group);

  for (const [colour, geos] of wallGeos) {
    const walls = new THREE.Mesh(
      mergeAll(geos),
      new THREE.MeshStandardMaterial({ color: colour, roughness: 0.88 }),
    );
    walls.castShadow = true;
    walls.receiveShadow = true;
    group.add(walls);
  }

  for (const [colour, geos] of roofGeos) {
    const roofs = new THREE.Mesh(
      mergeAll(geos),
      new THREE.MeshStandardMaterial({ color: colour, roughness: 0.8 }),
    );
    roofs.castShadow = true;
    roofs.receiveShadow = true;
    group.add(roofs);
  }

  if (frameGeos.length) {
    const frames = new THREE.Mesh(
      mergeAll(frameGeos),
      new THREE.MeshStandardMaterial({ color: FRAME, roughness: 0.9 }),
    );
    group.add(frames);
  }
  if (glassGeos.length) {
    // One mesh for every pane in the city: cheap, and the frames do the work.
    const glass = new THREE.Mesh(
      mergeAll(glassGeos),
      new THREE.MeshStandardMaterial({ color: GLASS_TONES[0], roughness: 0.35, metalness: 0.1 }),
    );
    group.add(glass);
  }
  if (corniceGeos.length) {
    const cornices = new THREE.Mesh(
      mergeAll(corniceGeos),
      new THREE.MeshStandardMaterial({ color: FRAME, roughness: 0.9 }),
    );
    group.add(cornices);
  }
  if (doorGeos.length) {
    const doors = new THREE.Mesh(
      mergeAll(doorGeos),
      new THREE.MeshStandardMaterial({ color: DOOR, roughness: 0.8 }),
    );
    group.add(doors);
  }

  scene.add(group);
  return { group, count: colliders.length, skipped, colliders, emptyBlocks, furniture: furniture.counts };
}

/** Merge indexed box geometries into one, the same helper the ground uses. */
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
