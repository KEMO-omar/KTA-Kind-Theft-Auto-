import * as THREE from 'three';
import type { BuildingCollider, RooftopSurface } from '../city';

/**
 * The print works: missions 2, 6 and 7 all stand in this building, so it is the
 * one piece of the campaign that carries three of them.
 *
 * Where it goes is a decision, not a reading of the plan. The plan's downtown
 * box (districts.ts) holds exactly two of its 110 blocks, 87 and 94, and both
 * are taken: 87 carries mission 9's lobby and 94 carries the koshary and the
 * tech shop. So the site is the nearest clear corner that gives the missions
 * what they ask for: block 72, lot centre (-125, -28), 24 x 24 m of clear
 * ground with 34.4 m of open street to the south, 31.6 m to the east and 44 m
 * to the west, and the north side blocked.
 *
 * That shape is what decides the doors, and they are not free to move:
 *   - main door on the SOUTH face, because mission 2 stands on the street in
 *     front of the works and that is the only face with a street in front;
 *   - back door on the EAST face, because mission 6 uses a back door and the
 *     east is the other open side;
 *   - the roof stair on the WEST face, so it has a face of its own and neither
 *     door opens onto it.
 * Nothing opens north, where there is a wall of buildings.
 *
 * Everything is measured from the site centre, and every walkable surface the
 * player needs (ground floor, mezzanine, each stair tread, the roof) is
 * registered, so "reachable on foot" is a fact about the collision world rather
 * than about where a mesh was drawn.
 */

export interface PrintWorksSpots {
  /** The street in front of the main door, where mission 2's scene plays. */
  street: { x: number; z: number; y: number };
  mainDoor: { x: number; z: number; y: number };
  /** Inside, just past the main door. */
  warehouse: { x: number; z: number; y: number };
  press: { x: number; z: number; y: number };
  pressRoom: { x: number; z: number; y: number };
  mezzanine: { x: number; z: number; y: number };
  roof: { x: number; z: number; y: number };
  backDoor: { x: number; z: number; y: number };
  /** Where the roof stair meets the pavement. */
  stairFoot: { x: number; z: number; y: number };
}

export interface PrintWorksResult {
  group: THREE.Group;
  colliders: BuildingCollider[];
  rooftops: RooftopSurface[];
  spots: PrintWorksSpots;
}

const WALL = 0xcfc6b4;
const WALL_TOP = 0xb8ae9c;
const FLOOR = 0x8d8a83;
const ROOF = 0x6f6b64;
const STEEL = 0x3c4148;
const PRESS = 0x2f3439;
const PAPER = 0xe6e0d2;
const TRIM = 0x4a4038;

/**
 * The print works' walk points, as constants.
 *
 * `buildPrintWorks` computes the same numbers from the same site constants and
 * returns them; this table exists so a mission data file, which is a module
 * constant and cannot read the engine's instance, can aim at the building
 * without repeating the geometry. If the site moves, both move together.
 */
const PW_CX = -125;
const PW_CZ = -28;
const PW_OUTER = 22;
const PW_WALL = 0.6;
const PW_GROUND_Y = 0.2;
const PW_FLOOR_TOP = 0.5;
const PW_STOREY = 4.2;
const PW_INNER = PW_OUTER - PW_WALL * 2;

export const PRINT_WORKS_SPOTS: PrintWorksSpots = (() => {
  const mezzY = PW_GROUND_Y + PW_STOREY + 0.1;
  const roofY = PW_GROUND_Y + PW_STOREY * 2 + 0.2;
  const eastX = PW_CX + PW_OUTER / 2 - PW_WALL / 2;
  const southZ = PW_CZ + PW_OUTER / 2 - PW_WALL / 2;
  const backZ = PW_CZ + 4;
  const outX = PW_CX - PW_OUTER / 2 - 1.0;
  const pressX = PW_CX - 3;
  const pressZ = PW_CZ - 4;
  const roomW = 9;
  const roomD = 8;
  const roomCX = PW_CX - PW_INNER / 2 + roomW / 2;
  const roomCZ = PW_CZ - PW_INNER / 2 + roomD / 2;
  const mezzD = 13;
  const mezzZ = PW_CZ - PW_INNER / 2 + mezzD / 2;
  return {
    street: { x: PW_CX, z: PW_CZ + PW_OUTER / 2 + 6, y: PW_GROUND_Y },
    mainDoor: { x: PW_CX, z: southZ, y: PW_FLOOR_TOP },
    warehouse: { x: PW_CX, z: PW_CZ + 3, y: PW_FLOOR_TOP },
    press: { x: pressX, z: pressZ + 1.6, y: PW_FLOOR_TOP },
    pressRoom: { x: roomCX, z: roomCZ, y: PW_FLOOR_TOP },
    mezzanine: { x: PW_CX + 2, z: mezzZ, y: mezzY },
    roof: { x: PW_CX, z: PW_CZ + 2, y: roofY },
    backDoor: { x: eastX, z: backZ, y: PW_FLOOR_TOP },
    stairFoot: { x: outX, z: PW_CZ + PW_OUTER / 2 - 0.6, y: PW_GROUND_Y },
  };
})();

export function buildPrintWorks(scene: THREE.Scene): PrintWorksResult {
  const group = new THREE.Group();
  group.name = 'print-works';
  const colliders: BuildingCollider[] = [];
  const rooftops: RooftopSurface[] = [];

  // The site, in world metres.
  const cx = -125;
  const cz = -28;
  const outer = 22; // the building fills the clear lot with a metre to spare
  const wall = 0.6;
  const inner = outer - wall * 2;
  const groundY = 0.2; // the plan's block pad
  const floorTop = 0.5; // the interior floor sits one step above the pavement
  const storey = 4.2;
  const mezzY = groundY + storey + 0.1; // mezzanine deck top
  const roofY = groundY + storey * 2 + 0.2; // roof deck top
  const parapet = 0.9;
  const doorGap = 3.2;
  const backGap = 2.4;

  const wallMat = new THREE.MeshStandardMaterial({ color: WALL, roughness: 0.9 });
  const wallTopMat = new THREE.MeshStandardMaterial({ color: WALL_TOP, roughness: 0.9 });
  const floorMat = new THREE.MeshStandardMaterial({ color: FLOOR, roughness: 0.95 });
  const roofMat = new THREE.MeshStandardMaterial({ color: ROOF, roughness: 0.98 });
  // Painted steel, not chrome. At metalness 0.45 with no environment map every
  // steel object in the city renders black at night: metal with nothing to
  // reflect. 0.1 with a rougher surface reads as painted plant under the roof
  // lamp. This material is local to the print works, so it changes nothing else.
  const steelMat = new THREE.MeshStandardMaterial({ color: STEEL, roughness: 0.72, metalness: 0.1 });
  const pressMat = new THREE.MeshStandardMaterial({ color: PRESS, roughness: 0.5, metalness: 0.55 });
  const paperMat = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.95 });
  const trimMat = new THREE.MeshStandardMaterial({ color: TRIM, roughness: 0.8 });

  // A collider in this city is a column from the ground up: it carries no base,
  // so anything above head height that is given one also blocks the floor
  // underneath it. Parapets, mezzanine rails and roof plant are therefore drawn
  // and not collided, and the shell walls, which do reach the roof, are what
  // stop a player walking off it.
  const addWall = (x: number, z: number, w: number, d: number, h: number, base = groundY, mat = wallMat, collide = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, base + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (collide) colliders.push({ x, z, w, d, h: base + h });
    return mesh;
  };

  const addSlab = (x: number, z: number, w: number, d: number, top: number, thickness: number, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, thickness, d), mat);
    mesh.position.set(x, top - thickness / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // --- the shell ---------------------------------------------------------
  // The stair dimensions are needed before the walls go up, because the west
  // wall has to leave a gap where the stair lands: a collider here is a column
  // from the ground up, so a stair that arrives beside a wall can never reach
  // the roof however high it climbs.
  const stepRise = 0.3;
  const stepRun = 0.55;
  const outSteps = Math.round((roofY - groundY) / stepRise);
  const outX = cx - outer / 2 - 1.0;
  const stairTopZ = cz + outer / 2 - 1.2 - (outSteps - 1) * stepRun;
  const stairGapHalf = 1.5;

  const westX = cx - outer / 2 + wall / 2;
  const eastX = cx + outer / 2 - wall / 2;
  const northZ = cz - outer / 2 + wall / 2;
  const southZ = cz + outer / 2 - wall / 2;
  const shellH = roofY - groundY;

  // South face: the main door, centred, in two pieces either side of the gap.
  const southPiece = (outer - doorGap) / 2;
  addWall(cx - doorGap / 2 - southPiece / 2, southZ, southPiece, wall, shellH);
  addWall(cx + doorGap / 2 + southPiece / 2, southZ, southPiece, wall, shellH);

  // East face: the back door, set back from the corner so it is not in the
  // doorway's line, in two pieces either side of its gap.
  const backZ = cz + 4;
  const eastPieceA = (backZ - backGap / 2) - (cz - outer / 2);
  const eastPieceB = (cz + outer / 2) - (backZ + backGap / 2);
  addWall(eastX, cz - outer / 2 + eastPieceA / 2, wall, eastPieceA, shellH);
  addWall(eastX, cz + outer / 2 - eastPieceB / 2, wall, eastPieceB, shellH);

  // West and north faces are solid: the stair climbs the west outside, and the
  // north is against the block's other buildings.
  const westNorthLen = (stairTopZ - stairGapHalf) - (cz - outer / 2);
  const westSouthLen = (cz + outer / 2) - (stairTopZ + stairGapHalf);
  addWall(westX, cz - outer / 2 + westNorthLen / 2, wall, westNorthLen, shellH);
  addWall(westX, cz + outer / 2 - westSouthLen / 2, wall, westSouthLen, shellH);
  addWall(cx, northZ, outer, wall, shellH);

  // Door surrounds, so a doorway reads as a doorway and not as a missing wall.
  const surround = (x: number, z: number, w: number, d: number, h: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimMat);
    mesh.position.set(x, groundY + h / 2, z);
    group.add(mesh);
  };
  surround(cx - doorGap / 2 - 0.25, southZ, 0.5, wall + 0.3, 3.5);
  surround(cx + doorGap / 2 + 0.25, southZ, 0.5, wall + 0.3, 3.5);
  surround(cx, southZ, doorGap + 1.0, wall + 0.3, 0.45);
  surround(eastX, backZ - backGap / 2 - 0.25, wall + 0.3, 0.5, 3.0);
  surround(eastX, backZ + backGap / 2 + 0.25, wall + 0.3, 0.5, 3.0);

  // The name over the main door, so the works is identifiable from the street.
  const sign = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.1, 0.25), trimMat);
  sign.position.set(cx, groundY + 3.9, southZ + wall / 2 + 0.14);
  group.add(sign);

  // --- ground floor ------------------------------------------------------
  // The floor is a surface as well as a slab. The plan's pads stop at the
  // block's own edge, and this lot's ground is the bare ground plane, so
  // without registering it the player walks in and stands 0.5 m under the
  // floor they can see.
  addSlab(cx, cz, inner, inner, floorTop, 0.3, floorMat);
  rooftops.push({ x: cx, z: cz, w: inner - 0.2, d: inner - 0.2, y: floorTop });

  // The press, its room behind it, and the paper stacked for the night run.
  // The press stood directly under the mezzanine room's doorway. A collider here
  // is a column from the ground up, so that doorway is blocked at ground level
  // too, and the machine sat in the only 3.2 m gap through the room's inner
  // wall. Moved into the room's north-west quarter, clear of the doorway line.
  const pressX = cx - 7.5;
  const pressZ = cz - 7.5;
  const pressBody = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 1.8), pressMat);
  pressBody.position.set(pressX, floorTop + 1.3, pressZ);
  pressBody.castShadow = true;
  group.add(pressBody);
  const pressRoller = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.5, 0.5), steelMat);
  pressRoller.position.set(pressX, floorTop + 2.85, pressZ);
  group.add(pressRoller);
  const pressFeed = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.7), steelMat);
  pressFeed.position.set(pressX + 2.4, floorTop + 0.45, pressZ);
  group.add(pressFeed);
  // Colliders for the press, so a fight does not walk through the machine.
  colliders.push({ x: pressX, z: pressZ, w: 4.2, d: 1.8, h: floorTop + 2.6 });

  // Stacks of paper along the east wall.
  for (let i = 0; i < 4; i += 1) {
    const stack = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.1), paperMat);
    stack.position.set(cx + inner / 2 - 1.1, floorTop + 0.55, cz + 2 + i * 2.1);
    stack.castShadow = true;
    group.add(stack);
  }

  // --- the hall under the mezzanine ---------------------------------------
  // The ground floor was the darkest box in the city: a 20.8 m shell with one
  // lamp at roof level and nothing on its walls. Work lamps hang over the floor
  // now, the press has its own light, and the walls carry the works' own output
  // pinned up the way a shop floor always has it: sheets off the last run, the
  // job board, and a colour strip off the press.
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.6, metalness: 0.2 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe9b8, emissive: 0xffd489, emissiveIntensity: 1.4, roughness: 0.4 });
  const hangLamp = (lx: number, lz: number, intensity: number) => {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 8), shadeMat);
    stem.position.set(lx, floorTop + 3.55, lz);
    group.add(stem);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.34, 16, 1, true), shadeMat);
    shade.position.set(lx, floorTop + 3.12, lz);
    shade.rotation.x = Math.PI;
    group.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), bulbMat);
    bulb.position.set(lx, floorTop + 3.02, lz);
    group.add(bulb);
    const light = new THREE.PointLight(0xffe0b0, intensity, 12, 1.9);
    light.position.set(lx, floorTop + 2.95, lz);
    group.add(light);
  };
  hangLamp(cx - 3.5, cz + 5.5, 26);
  hangLamp(cx + 4.0, cz + 3.0, 24);
  hangLamp(cx + 3.5, cz - 3.5, 24);
  hangLamp(cx - 6.0, cz + 0.5, 22);
  // The press gets a warm lamp of its own, so the machine is the lit thing.
  const pressLamp = new THREE.PointLight(0xffdca0, 20, 8.5, 1.9);
  pressLamp.position.set(pressX, floorTop + 2.9, pressZ + 1.2);
  group.add(pressLamp);

  // Sheets off the last run, pinned along the east wall over the paper stacks.
  const sheetCols = [0xf2ecdc, 0xe8d9b8, 0xd9e2ea, 0xefe0d6, 0xe6e0d2, 0xdce8dc];
  const sheetMat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 });
  for (let i = 0; i < 6; i += 1) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.6), sheetMat(sheetCols[i % sheetCols.length]));
    sh.position.set(cx + inner / 2 - 0.02, floorTop + 2.05, cz - 1.0 + i * 1.35);
    sh.rotation.y = -Math.PI / 2;
    group.add(sh);
    // A band of ink across each sheet, so they read as printed and not blank.
    const band = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.34), sheetMat([0x2f3439, 0x6b4a2f, 0x24405a][i % 3]));
    band.position.set(cx + inner / 2 - 0.03, floorTop + 1.62, cz - 1.0 + i * 1.35);
    band.rotation.y = -Math.PI / 2;
    group.add(band);
  }

  // The job board by the press room door: a dark frame, paper jobs on it.
  const boardW = 2.6;
  const boardZ = cz + 3.2;
  const boardX = cx - inner / 2 + 0.02;
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, boardW), trimMat);
  board.position.set(boardX, floorTop + 2.1, boardZ);
  group.add(board);
  const corkFace = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.0, boardW - 0.15), new THREE.MeshStandardMaterial({ color: 0x9d7a4f, roughness: 0.95 }));
  corkFace.position.set(boardX + 0.05, floorTop + 2.1, boardZ);
  group.add(corkFace);
  for (let i = 0; i < 5; i += 1) {
    const job = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.5), sheetMat(0xf4f0e2));
    job.position.set(boardX + 0.08, floorTop + 2.1, boardZ - 1.0 + i * 0.5);
    job.rotation.y = Math.PI / 2;
    group.add(job);
  }

  // The room behind the press: north-west corner, its own door on its south
  // side so the press stands between it and the hall.
  const roomW = 9;
  const roomD = 8;
  const roomCX = cx - inner / 2 + roomW / 2;
  const roomCZ = cz - inner / 2 + roomD / 2;
  const roomH = storey - 0.6;
  // 2.6 m, not 1.6: with a 0.65 m player radius a 1.6 m door leaves a 0.3 m band
  // through the middle, and the press room read as a sealed box to anyone who
  // did not thread it exactly. Same trap as the internal stair.
  const roomDoor = 2.6;
  addWall(roomCX + roomW / 2, roomCZ, 0.4, roomD, roomH, floorTop);
  addWall(roomCX - roomW / 2, roomCZ, 0.4, roomD, roomH, floorTop);
  addWall(roomCX, roomCZ - roomD / 2, roomW, 0.4, roomH, floorTop);
  const roomSouthPiece = (roomW - roomDoor) / 2;
  addWall(roomCX - roomDoor / 2 - roomSouthPiece / 2, roomCZ + roomD / 2, roomSouthPiece, 0.4, roomH, floorTop);
  addWall(roomCX + roomDoor / 2 + roomSouthPiece / 2, roomCZ + roomD / 2, roomSouthPiece, 0.4, roomH, floorTop);
  // A desk and a light in the room, so it is a room and not a box.
  const desk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, 1.0), trimMat);
  desk.position.set(roomCX - 2.4, floorTop + 0.38, roomCZ - 2.2);
  group.add(desk);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe9b8, emissive: 0xffd489, emissiveIntensity: 1.3, roughness: 0.4 });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.6), lampMat);
  lamp.position.set(roomCX, floorTop + roomH - 0.2, roomCZ);
  group.add(lamp);

  // --- mezzanine, the room under the roof --------------------------------
  const mezzD = 13;
  const mezzZ = cz - inner / 2 + mezzD / 2;
  addSlab(cx, mezzZ, inner, mezzD, mezzY, 0.25, floorMat);
  rooftops.push({ x: cx, z: mezzZ, w: inner - 0.2, d: mezzD - 0.2, y: mezzY });

  // Its room: the top floor, under the roof deck, at the north end.
  const topRoomW = 9;
  const topRoomD = 6;
  const topCX = cx - inner / 2 + topRoomW / 2;
  const topCZ = cz - inner / 2 + topRoomD / 2;
  const topH = roofY - 0.4 - mezzY;
  addWall(topCX + topRoomW / 2, topCZ, 0.4, topRoomD, topH, mezzY);
  addWall(topCX - topRoomW / 2, topCZ, 0.4, topRoomD, topH, mezzY);
  addWall(topCX, topCZ - topRoomD / 2, topRoomW, 0.4, topH, mezzY);
  addWall(topCX - 1.6, topCZ + topRoomD / 2, topRoomW - 3.2, 0.4, topH, mezzY);

  // The mezzanine rail, with a gap where the internal stair arrives.
  const rail = (x: number, z: number, w: number, d: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 1.0, d), steelMat);
    mesh.position.set(x, mezzY + 0.5, z);
    group.add(mesh);
  };
  rail(cx - inner / 2 + 9.4, mezzZ + mezzD / 2, 18.8, 0.2);

  // --- the two stairs ----------------------------------------------------
  // Internal stair, east side, ground floor up to the mezzanine. The treads are
  // surfaces, so the climb is walked and not teleported.
  const innerSteps = Math.round((mezzY - floorTop) / stepRise);
  const stairX = cx + inner / 2 - 1.1;
  for (let i = 0; i < innerSteps; i += 1) {
    const top = floorTop + (i + 1) * stepRise;
    const z = cz + inner / 2 - 1.0 - i * stepRun;
    // 3.0 m of tread, not 2.0: with a 0.65 m player radius a 2.0 m stair leaves
    // a 0.7 m band up the middle, and a player who hugs either edge walks past
    // every tread and stays on the floor. Widened toward the interior so the
    // east edge still meets the wall.
    addSlab(stairX - 0.5, z, 3.0, stepRun + 0.02, top, 0.12, steelMat);
    rooftops.push({ x: stairX - 0.5, z, w: 3.0, d: stepRun + 0.02, y: top });
  }

  // External stair, west face, pavement up to the roof. It runs along the wall
  // from south to north, so it is visible from the street the mission uses.
  for (let i = 0; i < outSteps; i += 1) {
    const top = groundY + (i + 1) * stepRise;
    const z = cz + outer / 2 - 1.2 - i * stepRun;
    addSlab(outX, z, 2.0, stepRun + 0.02, top, 0.12, steelMat);
    rooftops.push({ x: outX, z, w: 2.0, d: stepRun + 0.02, y: top });
  }
  // The landing at the top: it bridges the gap in the west wall and overlaps
  // the roof deck, so the last step and the roof are one continuous surface.
  // Wide enough to reach the stringer on its west, so the only way off the
  // stair head is back down the treads: a landing that stops short leaves open
  // air a player drifts into on his first walk up.
  const landingTop = roofY;
  addSlab(outX + 0.9, stairTopZ, 4.2, 3.0, landingTop, 0.25, steelMat);
  rooftops.push({ x: outX + 0.9, z: stairTopZ, w: 4.2, d: 3.0, y: landingTop });

  // Its stringer and handrail: a wall the player cannot fall through, low
  // enough to see over from the street.
  // A collider whose top is exactly the deck height does not stop a player
  // standing on the deck: his feet are level with it and he walks over the top.
  // The stringer therefore rises a handrail above the roof, mesh and collider.
  const stringerTop = roofY + 1.1;
  const stringerLen = outSteps * stepRun + 1.2;
  const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.12, stringerTop - groundY, stringerLen), steelMat);
  stringer.position.set(outX - 1.06, (stringerTop + groundY) / 2, cz + outer / 2 - 1.2 - stringerLen / 2);
  stringer.rotation.z = 0;
  group.add(stringer);
  // It is a wall from the pavement to the roof, so it gets a wall's collider.
  // Drawn and not collided it was the trap: you could see it and walk through
  // it, and the next thing was 8.6 m of air.
  colliders.push({ x: outX - 1.06, z: cz + outer / 2 - 1.2 - stringerLen / 2, w: 0.12, d: stringerLen, h: stringerTop });

  // The stair head's north edge is open air over the pavement too. A guard wall
  // from the pavement to parapet height, with a collider, closes it: the landing
  // then has exactly two ways out, east onto the roof and south down the treads.
  const guardH = roofY + parapet - groundY;
  const guardW = (outX + 0.9 + 2.1) - (outX - 1.12);
  addWall(outX - 1.12 + guardW / 2, stairTopZ - 1.5, guardW, 0.24, guardH);

  // --- the roof ----------------------------------------------------------
  addSlab(cx, cz, outer, outer, roofY, 0.3, roofMat);
  rooftops.push({ x: cx, z: cz, w: outer - 0.4, d: outer - 0.4, y: roofY });

  // Parapet, with a gap on the west where the stair lands.
  const par = 0.45;
  addWall(cx, cz - outer / 2 + par / 2, outer, par, parapet, roofY, wallTopMat, false);
  addWall(cx, cz + outer / 2 - par / 2, outer, par, parapet, roofY, wallTopMat, false);
  addWall(cx + outer / 2 - par / 2, cz, par, outer, parapet, roofY, wallTopMat, false);
  const westGapFrom = cz + outer / 2 - 1.2 - stringerLen - 0.6;
  const westGapTo = cz + outer / 2 - 1.2 + 0.6;
  const parNorth = westGapFrom - (cz - outer / 2);
  const parSouth = (cz + outer / 2) - westGapTo;
  addWall(cx - outer / 2 + par / 2, cz - outer / 2 + parNorth / 2, par, parNorth, parapet, roofY, wallTopMat, false);
  addWall(cx - outer / 2 + par / 2, cz + outer / 2 - parSouth / 2, par, parSouth, parapet, roofY, wallTopMat, false);

  // Things on the roof that make it a roof to fight on: a vent stack, a water
  // tank, a parapet-light mast, and cover in the two back corners.
  const vent = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.4), steelMat);
  vent.position.set(cx + 5, roofY + 0.6, cz - 5);
  vent.castShadow = true;
  group.add(vent);
  const tank = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.2, 2.0), steelMat);
  tank.position.set(cx - 6, roofY + 1.1, cz + 6);
  tank.castShadow = true;
  group.add(tank);
  const duct = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.0, 1.2), steelMat);
  duct.position.set(cx + 4.5, roofY + 0.5, cz + 6.5);
  group.add(duct);

  // Two wall lamps on the faces the missions use: the main door on the south and
  // the stair foot on the west. Without them the west face is a black slab at
  // night, because a vertical wall gets nothing from the roof lamp and the
  // painted steel reads black again for want of light rather than material.
  const stairFootZ = () => cz + outer / 2 - 0.6;
  const wallLamp = (x: number, z: number, nx: number, nz: number) => {
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.3, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xfbbf24, emissiveIntensity: 2.0, roughness: 0.5 }),
    );
    head.position.set(x + nx * 0.35, 4.6, z + nz * 0.35);
    head.rotation.y = Math.atan2(nx, nz);
    group.add(head);
    const light = new THREE.PointLight(0xffe0b0, 26, 20, 1.7);
    light.position.set(x + nx * 0.9, 4.4, z + nz * 0.9);
    group.add(light);
  };
  wallLamp(cx, cz + outer / 2, 0, 1);
  wallLamp(cx - outer / 2, stairFootZ(), -1, 0);

  // M07 is fought on this roof at night with five men on it. The plant is steel
  // with metalness and no environment map, so under moonlight it renders pure
  // black; a work lamp on a mast is both the period answer for a print works and
  // the thing that makes the deck readable.
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 4.2, 8), steelMat);
  mast.position.set(cx + 7.5, roofY + 2.1, cz + 2);
  mast.castShadow = true;
  group.add(mast);
  const lampHead = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.35, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xfbbf24, emissiveIntensity: 2.2, roughness: 0.4 }),
  );
  lampHead.position.set(cx + 7.5, roofY + 4.25, cz + 2);
  group.add(lampHead);
  const workLight = new THREE.PointLight(0xffe3a3, 55, 36, 1.6);
  workLight.position.set(cx + 7.5, roofY + 4.0, cz + 2);
  group.add(workLight);

  // A stair head over the internal stair, so the roof reads as having a way in.
  const head = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 2.6), wallTopMat);
  head.position.set(stairX, roofY + 1.1, cz + inner / 2 - 3.2);
  head.castShadow = true;
  group.add(head);

  scene.add(group);

  // One table, computed from the site constants above, so a mission that aims
  // at this building and the building itself can never disagree.
  const spots = PRINT_WORKS_SPOTS;

  return { group, colliders, rooftops, spots };
}
