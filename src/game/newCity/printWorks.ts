import * as THREE from 'three';
import type { BuildingCollider, RooftopSurface } from '../city';
import { makeCanvasTexture } from '../interiors/fitout';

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
  // Painted cast iron, not chrome: at 0.55 metalness with no environment map
  // the machine rendered as a black slab from every angle, which is the same
  // trap the steel material above already documents.
  const pressMat = new THREE.MeshStandardMaterial({ color: 0x3d4a57, roughness: 0.62, metalness: 0.12 });
  const paperMat = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.95 });
  const inkMat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.15 });
  const inkCols = [0x1c1f24, 0x1b3a5c, 0x6d1f26, 0x1f4a33, 0xb08a2e];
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
  // The machine reads as a press only with its stations on it: a feeder pile at
  // one end, a delivery table at the other with the run coming off, guards over
  // the rollers, and a control panel on the side the operator stands.
  const guardMat = new THREE.MeshStandardMaterial({ color: 0xc4a13c, roughness: 0.6, metalness: 0.1 });
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x23282e, roughness: 0.5, metalness: 0.2 });
  const workLampMat = new THREE.MeshStandardMaterial({ color: 0xffe9b8, emissive: 0xffd489, emissiveIntensity: 1.3, roughness: 0.4 });
  // Feeder pile: unwrapped paper going in at the west end.
  const feedPile = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.75, 1.5), paperMat);
  feedPile.position.set(pressX - 2.6, floorTop + 0.38, pressZ);
  group.add(feedPile);
  // Delivery table at the east end, with the run stacked on it.
  const delivery = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 1.5), steelMat);
  delivery.position.set(pressX + 2.9, floorTop + 0.9, pressZ);
  group.add(delivery);
  for (const dl of [-0.6, 0.6]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), steelMat);
    leg.position.set(pressX + 2.9 + dl, floorTop + 0.45, pressZ);
    group.add(leg);
  }
  const runOut = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 1.3), paperMat);
  runOut.position.set(pressX + 2.9, floorTop + 1.05, pressZ);
  group.add(runOut);
  // The sheet coming off the rollers, bridging machine and table.
  const web = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.02, 1.1), paperMat);
  web.position.set(pressX + 2.1, floorTop + 1.18, pressZ);
  web.rotation.z = 0.06;
  group.add(web);
  // Guards over the roller line and a colour bar on the machine's face.
  for (let gi = 0; gi < 4; gi += 1) {
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 1.9), guardMat);
    guard.position.set(pressX - 1.35 + gi * 0.9, floorTop + 2.72, pressZ);
    group.add(guard);
  }
  for (let ci = 0; ci < 4; ci += 1) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.02), new THREE.MeshStandardMaterial({ color: [0x1c1f24, 0x1b3a5c, 0x6d1f26, 0xb08a2e][ci], roughness: 0.6 }));
    bar.position.set(pressX - 1.35 + ci * 0.9, floorTop + 1.5, pressZ + 0.91);
    group.add(bar);
  }
  // Control panel on the operator's side, with the stack light above it.
  const panel = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.12), panelMat);
  panel.position.set(pressX + 1.2, floorTop + 1.7, pressZ + 0.95);
  group.add(panel);
  for (let bi = 0; bi < 3; bi += 1) {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10), new THREE.MeshStandardMaterial({ color: [0x3f8f4a, 0xc4a13c, 0xb5352f][bi], emissive: [0x1d4a24, 0x5a4a12, 0x5a1a16][bi], emissiveIntensity: 0.6, roughness: 0.5 }));
    btn.rotation.x = Math.PI / 2;
    btn.position.set(pressX + 0.95 + bi * 0.24, floorTop + 1.62, pressZ + 1.02);
    group.add(btn);
  }
  // A strip of light along the machine's top edge, so from the hall it reads as
  // the lit object past the threshold and not as furniture in a lit room.
  const edgeStrip = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.05, 0.06), new THREE.MeshBasicMaterial({ color: 0xffeecb }));
  edgeStrip.position.set(pressX, floorTop + 2.62, pressZ + 0.92);
  group.add(edgeStrip);
  // The machine's own work lamp, on a short arm over the delivery end.
  const machineLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.12, 0.2, 12), workLampMat);
  machineLamp.position.set(pressX + 1.9, floorTop + 2.9, pressZ + 0.4);
  group.add(machineLamp);

  // Colliders for the press, so a fight does not walk through the machine.
  colliders.push({ x: pressX, z: pressZ, w: 4.2, d: 1.8, h: floorTop + 2.6 });
  colliders.push({ x: pressX + 2.9, z: pressZ, w: 1.6, d: 1.5, h: floorTop + 1.0 });
  colliders.push({ x: pressX - 2.6, z: pressZ, w: 1.3, d: 1.5, h: floorTop + 0.8 });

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
  const pressLamp = new THREE.PointLight(0xffdca0, 42, 10, 1.9);
  pressLamp.position.set(pressX, floorTop + 2.9, pressZ + 1.2);
  group.add(pressLamp);
  // A second lamp straight over the machine, so it is the brightest object past
  // the opening from the hall rather than a shape in a lit room.
  const pressKey = new THREE.PointLight(0xffe6b8, 46, 8.5, 1.8);
  pressKey.position.set(pressX - 0.4, floorTop + 3.3, pressZ - 0.4);
  group.add(pressKey);
  // A dull warm bounce off the press room's back wall, so the machine has a
  // background instead of open dark.
  const pressWall = new THREE.PointLight(0xffcf94, 10, 6, 2);
  pressWall.position.set(pressX - 1.6, floorTop + 1.7, pressZ - 2.2);
  group.add(pressWall);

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
  // The press room opens onto the hall through a 5.6 m opening rather than a
  // 2.6 m door: the machine is what the room exists for and it has to be what
  // you see past the threshold from the hall. The opening is floor to 2.9 m
  // with a header above it, and the header is drawn and not collided so the
  // floor through it stays walkable. Nothing inside the room moves: the press
  // stays where PRINT_WORKS_SPOTS says it is, because missions 2, 6, 7 and 8
  // aim at that spot.
  const roomDoor = 5.6;
  const roomHead = 2.9;
  // The east wall opens too, and that is the opening the hall actually looks
  // through: the press stands in the room's north-west quarter, so a viewer at
  // the main door sees it past this threshold and not past the south one.
  const roomEastGap = 4.6;
  const roomEastPiece = (roomD - roomEastGap) / 2;
  addWall(roomCX + roomW / 2, roomCZ - roomEastGap / 2 - roomEastPiece / 2, 0.4, roomEastPiece, roomH, floorTop);
  addWall(roomCX + roomW / 2, roomCZ + roomEastGap / 2 + roomEastPiece / 2, 0.4, roomEastPiece, roomH, floorTop);
  addWall(roomCX + roomW / 2, roomCZ, 0.4, roomEastGap, roomH - roomHead, floorTop + roomHead, trimMat, false);
  addWall(roomCX - roomW / 2, roomCZ, 0.4, roomD, roomH, floorTop);
  addWall(roomCX, roomCZ - roomD / 2, roomW, 0.4, roomH, floorTop);
  const roomSouthPiece = (roomW - roomDoor) / 2;
  addWall(roomCX - roomDoor / 2 - roomSouthPiece / 2, roomCZ + roomD / 2, roomSouthPiece, 0.4, roomH, floorTop);
  addWall(roomCX + roomDoor / 2 + roomSouthPiece / 2, roomCZ + roomD / 2, roomSouthPiece, 0.4, roomH, floorTop);
  // The header over the opening, and the jambs that make it read as an opening
  // and not as a missing wall.
  addWall(roomCX, roomCZ + roomD / 2, roomDoor, 0.4, roomH - roomHead, floorTop + roomHead, trimMat, false);
  for (const sx of [-1, 1]) {
    addWall(roomCX + sx * (roomDoor / 2 + 0.09), roomCZ + roomD / 2, 0.18, 0.5, roomHead, floorTop, trimMat, false);
  }
  // The room is open to the hall now, so its walls are on show: a shelf of ink
  // tins on the north wall, paper at the west, and the room's own plate.
  for (let t = 0; t < 2; t += 1) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 0.34), trimMat);
    shelf.position.set(roomCX - 1.4, floorTop + 1.35 + t * 0.62, roomCZ - roomD / 2 + 0.25);
    group.add(shelf);
    for (let k = 0; k < 7; k += 1) {
      const tin = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.24, 10), steelMat);
      tin.position.set(roomCX - 2.5 + k * 0.34, floorTop + 1.5 + t * 0.62, roomCZ - roomD / 2 + 0.25);
      group.add(tin);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.04, 10), inkMat(inkCols[(k + t) % inkCols.length]));
      cap.position.set(roomCX - 2.5 + k * 0.34, floorTop + 1.63 + t * 0.62, roomCZ - roomD / 2 + 0.25);
      group.add(cap);
    }
  }
  for (let i = 0; i < 3; i += 1) {
    const pile = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.9), paperMat);
    pile.position.set(roomCX - roomW / 2 + 0.9, floorTop + 0.25 + i * 0.52, roomCZ + 1.6 - i * 1.0);
    group.add(pile);
  }
  const roomPlate = makeCanvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = '#1d2836';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2ecdc';
    g.font = 'bold 64px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('قاعة الطباعة', w / 2, h / 2);
  });
  const roomPlateMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.48), new THREE.MeshBasicMaterial({ map: roomPlate }));
  roomPlateMesh.position.set(roomCX + 1.6, floorTop + 2.5, roomCZ - roomD / 2 + 0.21);
  group.add(roomPlateMesh);

  // A desk and a light in the room, so it is a room and not a box.
  const desk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, 1.0), trimMat);
  desk.position.set(roomCX - 2.4, floorTop + 0.38, roomCZ - 2.2);
  group.add(desk);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe9b8, emissive: 0xffd489, emissiveIntensity: 1.3, roughness: 0.4 });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.6), lampMat);
  lamp.position.set(roomCX, floorTop + roomH - 0.2, roomCZ);
  group.add(lamp);

  // --- what the works is, in the hall -------------------------------------
  // The room has to say what happens in it from the doorway, and a lamp does
  // not. Paper comes in on pallets, ink in drums, the run comes off the press
  // and hangs on a rack to dry, and the counter by the door is where a job is
  // taken in and a cut is made.
  // Ink drums along the south wall, lids colour-coded to the ink inside.
  for (let i = 0; i < 5; i += 1) {
    const dx = cx - 7.4 + i * 1.15;
    const dz = cz + 8.6;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.95, 14), steelMat);
    drum.position.set(dx, floorTop + 0.48, dz);
    drum.castShadow = true;
    group.add(drum);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.06, 14), inkMat(inkCols[i]));
    lid.position.set(dx, floorTop + 0.97, dz);
    group.add(lid);
    // The ink itself, wiped down the side of the drum.
    const smear = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.5), inkMat(inkCols[i]));
    smear.position.set(dx, floorTop + 0.55, dz + 0.345);
    group.add(smear);
    colliders.push({ x: dx, z: dz, w: 0.7, d: 0.7, h: floorTop + 1.0 });
  }
  // Paper in on pallets: wrapped reams, banded, stacked waist high.
  for (let i = 0; i < 3; i += 1) {
    const px = cx + 6.2;
    const pz = cz + 6.0 - i * 2.2;
    const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 1.2), trimMat);
    pallet.position.set(px, floorTop + 0.08, pz);
    group.add(pallet);
    for (let r = 0; r < 3; r += 1) {
      const ream = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.34, 1.05), paperMat);
      ream.position.set(px, floorTop + 0.34 + r * 0.36, pz);
      ream.castShadow = true;
      group.add(ream);
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.27, 0.08, 0.16), trimMat);
      band.position.set(px, floorTop + 0.34 + r * 0.36, pz);
      group.add(band);
    }
    colliders.push({ x: px, z: pz, w: 1.5, d: 1.3, h: floorTop + 1.3 });
  }
  // The drying rack: a steel frame with the last run hanging off it.
  const rackX = cx + 1.6;
  const rackZ = cz + 1.4;
  const rackW = 4.4;
  for (const sxe of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.95, 0.1), steelMat);
    leg.position.set(rackX + sxe * rackW / 2, floorTop + 0.98, rackZ);
    group.add(leg);
  }
  const rackTop = new THREE.Mesh(new THREE.BoxGeometry(rackW + 0.2, 0.1, 0.1), steelMat);
  rackTop.position.set(rackX, floorTop + 1.95, rackZ);
  group.add(rackTop);
  for (let i = 0; i < 7; i += 1) {
    const shx = rackX - rackW / 2 + 0.35 + i * 0.62;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 1.2), sheetMat(sheetCols[i % sheetCols.length]));
    sheet.position.set(shx, floorTop + 1.33, rackZ);
    group.add(sheet);
    const ink = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.28), inkMat(inkCols[(i + 2) % inkCols.length]));
    ink.position.set(shx, floorTop + 0.9, rackZ + 0.006);
    group.add(ink);
  }
  colliders.push({ x: rackX, z: rackZ, w: rackW, d: 0.2, h: floorTop + 1.95 });

  // The counter by the door: a job is taken in here and a cut is made here.
  // The counter sits on the east side of the door. It was on the west, in the
  // sightline from the door to the press room's opening, and it blocked the one
  // thing the room exists for.
  const counterX = cx + 3.2;
  const counterZ = cz + 7.4;
  const counterBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.95, 0.85), trimMat);
  counterBody.position.set(counterX, floorTop + 0.48, counterZ);
  counterBody.castShadow = true;
  group.add(counterBody);
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.07, 0.95), new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.4, metalness: 0.3 }));
  counterTop.position.set(counterX, floorTop + 0.99, counterZ);
  group.add(counterTop);
  colliders.push({ x: counterX, z: counterZ, w: 3.5, d: 0.9, h: floorTop + 1.0 });
  // The guillotine cutter on the counter, and a stack waiting to be cut.
  const cutter = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.7), steelMat);
  cutter.position.set(counterX - 0.9, floorTop + 1.28, counterZ);
  group.add(cutter);
  const cutterArm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.08), pressMat);
  cutterArm.position.set(counterX - 0.5, floorTop + 1.5, counterZ - 0.28);
  cutterArm.rotation.z = 0.5;
  group.add(cutterArm);
  for (let i = 0; i < 2; i += 1) {
    const jobStack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26 + i * 0.1, 0.32), paperMat);
    jobStack.position.set(counterX + 0.9 + i * 0.55, floorTop + 1.15, counterZ);
    group.add(jobStack);
  }
  // The docket rail over the counter: the jobs in, in order.
  const railBar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.05, 0.05), steelMat);
  railBar.position.set(counterX, floorTop + 1.9, counterZ);
  group.add(railBar);
  for (let i = 0; i < 6; i += 1) {
    const docket = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.36), sheetMat(0xf6f2e4));
    docket.position.set(counterX - 1.35 + i * 0.52, floorTop + 1.7, counterZ);
    group.add(docket);
  }

  // --- floor bays and the sign over the hall -------------------------------
  // The middle of the hall was an empty grey run. A works has its floor marked:
  // a walkway in from the door, bays round the pallets, the drums and the rack.
  const bayMat = new THREE.MeshStandardMaterial({ color: 0xb9a05a, roughness: 0.9 });
  const lineZ = (x: number, z0: number, z1: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.09, Math.abs(z1 - z0)), bayMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, floorTop + 0.006, (z0 + z1) / 2);
    group.add(m);
  };
  const lineX = (z: number, x0: number, x1: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0), 0.09), bayMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, floorTop + 0.006, z);
    group.add(m);
  };
  // Walkway in from the main door to the counter.
  lineZ(cx + 2.2, cz + 9.9, cz + 5.6);
  lineZ(cx + 4.2, cz + 9.9, cz + 5.6);
  // Bay round the paper pallets.
  lineZ(cx + 5.1, cz + 7.2, cz + 3.5);
  lineZ(cx + 7.3, cz + 7.2, cz + 3.5);
  lineX(cz + 7.2, cx + 5.1, cx + 7.3);
  lineX(cz + 3.5, cx + 5.1, cx + 7.3);
  // Bay round the ink drums.
  lineZ(cx - 8.0, cz + 9.3, cz + 8.1);
  lineZ(cx - 2.5, cz + 9.3, cz + 8.1);
  lineX(cz + 9.3, cx - 8.0, cx - 2.5);
  // Bay round the drying rack, kept clear.
  lineZ(cx - 0.8, cz + 2.4, cz + 0.4);
  lineZ(cx + 4.0, cz + 2.4, cz + 0.4);
  lineX(cz + 2.4, cx - 0.8, cx + 4.0);
  lineX(cz + 0.4, cx - 0.8, cx + 4.0);

  // The sign over the hall, on the north wall facing the door: the works' name
  // and what it does, so the room says what it is from the threshold.
  const worksSign = makeCanvasTexture(1024, 256, (g, w, h) => {
    g.fillStyle = '#1d2836';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#b99247';
    g.lineWidth = 10;
    g.strokeRect(14, 14, w - 28, h - 28);
    g.fillStyle = '#f2ecdc';
    g.font = 'bold 108px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('مطبعة النور', w / 2, h * 0.42);
    g.fillStyle = '#c9bda4';
    g.font = '54px system-ui, sans-serif';
    g.fillText('أوفست · تجليد · لوحات', w / 2, h * 0.76);
  });
  const worksSignMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.15),
    new THREE.MeshBasicMaterial({ map: worksSign }),
  );
  // High on the wall, so the drying rack does not sit in front of it from the door.
  worksSignMesh.position.set(cx + 4.5, floorTop + 2.95, cz - inner / 2 + 0.02);
  group.add(worksSignMesh);

  // --- mezzanine, the room under the roof --------------------------------
  const mezzD = 13;
  const mezzZ = cz - inner / 2 + mezzD / 2;
  addSlab(cx, mezzZ, inner, mezzD, mezzY, 0.25, floorMat);
  rooftops.push({ x: cx, z: mezzZ, w: inner - 0.2, d: mezzD - 0.2, y: mezzY });
  // The slab underside was the darkest surface in the hall: a black band across
  // the top of every frame. A soffit hangs 0.1 m under it, lighter than the
  // walls and inset so there is a shadow gap at its edge rather than a hard
  // joint with the deck.
  const soffitMat = new THREE.MeshStandardMaterial({ color: 0xdedacf, roughness: 0.95 });
  addSlab(cx, mezzZ, inner - 0.5, mezzD - 0.5, mezzY - 0.25 - 0.02, 0.1, soffitMat);
  // The front of the hall had the roof's underside for a ceiling, and that is
  // the dark band that sat across the top of every frame from the door. A
  // ceiling at the soffit's height closes the hall into one room.
  const hallCeilZ0 = mezzZ + mezzD / 2;
  const hallCeilD = (cz + outer / 2) - hallCeilZ0;
  addSlab(cx, hallCeilZ0 + hallCeilD / 2, inner - 0.5, hallCeilD - 0.4, mezzY - 0.25, 0.12, soffitMat);
  for (const bz3 of [hallCeilZ0 + hallCeilD * 0.35, hallCeilZ0 + hallCeilD * 0.7]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(inner - 0.6, 0.14, 0.16), soffitMat);
    beam.position.set(cx, mezzY - 0.25 - 0.13, bz3);
    group.add(beam);
  }
  for (let i = 0; i < 5; i += 1) {
    const bz2 = mezzZ - mezzD / 2 + 1.4 + i * 2.6;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(inner - 0.6, 0.14, 0.16), soffitMat);
    beam.position.set(cx, mezzY - 0.25 - 0.14, bz2);
    group.add(beam);
  }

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

  // --- the mezzanine floor itself -----------------------------------------
  // The upper floor is where the works keeps its paper and does its trimming.
  // Nothing up here gets a collider: a collider in this city is a column from
  // the ground up, so furniture up here would block the hall underneath it.
  const upperDeck = mezzY;
  const deckLampMat = new THREE.MeshStandardMaterial({ color: 0xffe9b8, emissive: 0xffd489, emissiveIntensity: 1.2, roughness: 0.4 });
  const stockMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.95 });
  // Paper storage down the east half. A ream is not a white box: it is a stack
  // of sheets with a visible edge, two straps round it, and every ream off the
  // same pallet is a slightly different tone because they are different runs.
  const reamTones = [0xefe9da, 0xe6dfcd, 0xf3eee2, 0xded6c2, 0xeae3d1, 0xf1ebdd];
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x3a3227, roughness: 0.85 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xc9c0aa, roughness: 0.95 });
  let reamIndex = 0;
  const ream = (sx: number, sy: number, sz: number, w: number, d: number, tone: number, lean = 0) => {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 0.34, d), new THREE.MeshStandardMaterial({ color: tone, roughness: 0.95 }));
    body.position.set(sx, sy, sz);
    if (lean) body.rotation.z = lean;
    group.add(body);
    // The sheet edges: a thin band of a different tone at the top and bottom.
    for (const dy of [0.175, -0.175]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(w * 1.005, 0.022, d * 1.005), edgeMat);
      edge.position.set(sx + (lean ? -dy * lean * 1.6 : 0), sy + dy, sz);
      if (lean) edge.rotation.z = lean;
      group.add(edge);
    }
    // Two straps, one across the short side and one along it.
    for (const ox of [-w * 0.28, w * 0.28]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.35, d * 1.01), strapMat);
      strap.position.set(sx + ox, sy, sz);
      if (lean) strap.rotation.z = lean;
      group.add(strap);
    }
    const strap2 = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, 0.35, 0.05), strapMat);
    strap2.position.set(sx, sy, sz + d * 0.3);
    if (lean) strap2.rotation.z = lean;
    group.add(strap2);
  };
  for (let r = 0; r < 3; r += 1) {
    for (let k = 0; k < 2; k += 1) {
      const sx = cx + 2.2 + k * 2.0;
      const sz = cz - 6.6 + r * 2.1;
      const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 1.25), trimMat);
      pallet.position.set(sx, upperDeck + 0.08, sz);
      group.add(pallet);
      // Slats, so the pallet reads as timber and not as a plinth.
      for (let sl = 0; sl < 3; sl += 1) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.04, 0.22), trimMat);
        slat.position.set(sx, upperDeck + 0.17, sz - 0.45 + sl * 0.45);
        group.add(slat);
      }
      // One pallet is opened: two reams and a fan of loose sheets on top.
      const layers = r === 1 && k === 0 ? 2 : 3;
      for (let h = 0; h < layers; h += 1) {
        const lean = r === 2 && k === 1 && h === 2 ? 0.09 : 0;
        ream(sx, upperDeck + 0.34 + h * 0.36, sz, 1.35, 1.1, reamTones[reamIndex % reamTones.length], lean);
        reamIndex += 1;
      }
      if (r === 1 && k === 0) {
        for (let ls = 0; ls < 5; ls += 1) {
          const loose = new THREE.Mesh(new THREE.BoxGeometry(1.28 - ls * 0.02, 0.012, 1.02), new THREE.MeshStandardMaterial({ color: reamTones[(ls + 2) % reamTones.length], roughness: 0.95 }));
          loose.position.set(sx + ls * 0.03, upperDeck + 1.05 + ls * 0.016, sz - ls * 0.02);
          loose.rotation.y = ls * 0.035;
          group.add(loose);
        }
      }
    }
  }
  // A stack leaning on the wall, the way a stack that is being unloaded sits.
  for (let h = 0; h < 3; h += 1) {
    ream(cx + 6.4, upperDeck + 0.22 + h * 0.36, cz + 1.6, 1.3, 1.05, reamTones[(h + 3) % reamTones.length], 0.13);
  }
  // Stock shelving against the east wall, loaded.
  for (let sh = 0; sh < 3; sh += 1) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 5.0), steelMat);
    shelf.position.set(cx + 9.6, upperDeck + 0.7 + sh * 0.7, cz - 1.0);
    group.add(shelf);
    for (let b = 0; b < 6; b += 1) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.6), stockMat);
      box.position.set(cx + 9.6, upperDeck + 0.95 + sh * 0.7, cz - 3.2 + b * 0.85);
      group.add(box);
    }
  }
  for (const sz of [-3.4, 1.4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 0.1), steelMat);
    post.position.set(cx + 9.6, upperDeck + 1.1, cz + sz);
    group.add(post);
  }
  // The trimming table near the rail, with a job sheet on it and a knife.
  const tableX = cx - 0.6;
  const tableZ = mezzZ + 3.4;
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 1.1), trimMat);
  tableTop.position.set(tableX, upperDeck + 0.92, tableZ);
  group.add(tableTop);
  for (const dx of [-1.15, 1.15]) {
    for (const dz of [-0.4, 0.4]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), steelMat);
      leg.position.set(tableX + dx, upperDeck + 0.45, tableZ + dz);
      group.add(leg);
    }
  }
  const sheetOnTable = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.82), new THREE.MeshStandardMaterial({ color: 0xf6f2e4, roughness: 0.9 }));
  sheetOnTable.rotation.x = -Math.PI / 2;
  sheetOnTable.position.set(tableX - 0.7, upperDeck + 0.965, tableZ);
  group.add(sheetOnTable);
  const knife = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.06), steelMat);
  knife.position.set(tableX + 0.5, upperDeck + 0.98, tableZ + 0.1);
  group.add(knife);
  const offcut = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.4), stockMat);
  offcut.position.set(tableX + 0.9, upperDeck + 1.12, tableZ - 0.2);
  group.add(offcut);
  // A hand truck by the stair gap.
  const truckX = cx - 6.4;
  const truckZ = mezzZ + 4.2;
  const truckBack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.5, 0.5), steelMat);
  truckBack.position.set(truckX, upperDeck + 0.8, truckZ);
  truckBack.rotation.z = 0.12;
  group.add(truckBack);
  const truckBase = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.5), steelMat);
  truckBase.position.set(truckX + 0.32, upperDeck + 0.08, truckZ);
  group.add(truckBase);
  for (const wz of [-0.18, 0.18]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 10), trimMat);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(truckX + 0.3, upperDeck + 0.12, truckZ + wz);
    group.add(wheel);
  }
  // Light at head height on the deck, not one lamp in the middle of the roof.
  for (const [lx2, lz2] of [[cx + 3.0, cz - 4.5], [cx + 3.0, cz + 1.5], [cx - 5.0, cz + 1.0]]) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.8, 8), steelMat);
    stem.position.set(lx2, upperDeck + 3.4, lz2);
    group.add(stem);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.28, 14, 1, true), steelMat);
    shade.position.set(lx2, upperDeck + 3.05, lz2);
    shade.rotation.x = Math.PI;
    group.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), deckLampMat);
    bulb.position.set(lx2, upperDeck + 2.96, lz2);
    group.add(bulb);
    const dl = new THREE.PointLight(0xffe0b0, 27, 10, 1.9);
    dl.position.set(lx2, upperDeck + 2.9, lz2);
    group.add(dl);
  }
  // A ceiling over the deck. The roof's underside was the dark surface up here
  // the same way it was in the hall, and a floor with a black sky over it does
  // not read as a floor.
  addSlab(cx, mezzZ, inner - 0.5, mezzD - 0.5, roofY - 0.4, 0.12, soffitMat);
  for (let i = 0; i < 5; i += 1) {
    const cb = new THREE.Mesh(new THREE.BoxGeometry(inner - 0.6, 0.14, 0.16), soffitMat);
    cb.position.set(cx, roofY - 0.4 - 0.13, mezzZ - mezzD / 2 + 1.4 + i * 2.6);
    group.add(cb);
  }
  // The deck's own plate, on the wall it faces from the stair.
  const deckPlate = makeCanvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = '#1d2836';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2ecdc';
    g.font = 'bold 56px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('مخزن الورق', w / 2, h / 2);
  });
  // It goes on the east face of the top room, which is the wall the deck looks
  // at from the stair and the one in frame from the pallets.
  const deckPlateMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.48), new THREE.MeshBasicMaterial({ map: deckPlate }));
  deckPlateMesh.position.set(topCX + topRoomW / 2 + 0.21, upperDeck + 2.35, topCZ + 1.2);
  deckPlateMesh.rotation.y = Math.PI / 2;
  group.add(deckPlateMesh);

  // The deck's walls: skirting, the stock board, the switch by the doorway, and
  // a frame round the doorway itself so it reads as a way through and not a gap.
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x6a6355, roughness: 0.9 });
  const skirt = (x: number, z: number, w: number, d: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), skirtMat);
    m.position.set(x, upperDeck + 0.07, z);
    group.add(m);
  };
  skirt(cx, cz - inner / 2 + 0.22, inner - 0.5, 0.06);
  skirt(cx + inner / 2 - 0.22, cz, 0.06, mezzD - 0.5);
  skirt(cx - inner / 2 + 0.22, mezzZ + 1.5, 0.06, mezzD - 3.0);
  // Scuffs where the pallets get dragged in, low on the north wall.
  const scuffMat = new THREE.MeshStandardMaterial({ color: 0x4b453b, roughness: 0.95, transparent: true, opacity: 0.35 });
  for (let i = 0; i < 7; i += 1) {
    const scuff = new THREE.Mesh(new THREE.PlaneGeometry(0.7 + (i % 3) * 0.4, 0.16), scuffMat);
    scuff.position.set(cx + 0.4 + i * 1.35, upperDeck + 0.32, cz - inner / 2 + 0.26);
    group.add(scuff);
  }
  // The stock board: what is up here and how much of it.
  const boardPanel = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.25, 0.07), trimMat);
  boardPanel.position.set(cx + 2.6, upperDeck + 1.95, cz - inner / 2 + 0.24);
  group.add(boardPanel);
  const boardFace = new THREE.Mesh(new THREE.BoxGeometry(2.14, 1.1, 0.03), new THREE.MeshStandardMaterial({ color: 0x1d2836, roughness: 0.9 }));
  boardFace.position.set(cx + 2.6, upperDeck + 1.95, cz - inner / 2 + 0.29);
  group.add(boardFace);
  for (let i = 0; i < 6; i += 1) {
    const row = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 0.1), new THREE.MeshStandardMaterial({ color: i % 2 ? 0xd8d2c2 : 0xeee8d8, roughness: 0.9 }));
    row.position.set(cx + 2.6, upperDeck + 2.32 - i * 0.16, cz - inner / 2 + 0.31);
    group.add(row);
  }
  const boardTitle = makeCanvasTexture(512, 96, (g, w, h) => {
    g.fillStyle = '#1d2836';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2ecdc';
    g.font = 'bold 44px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('جرد المخزن', w / 2, h / 2);
  });
  const boardTitleMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.28), new THREE.MeshBasicMaterial({ map: boardTitle }));
  boardTitleMesh.position.set(cx + 2.6, upperDeck + 2.62, cz - inner / 2 + 0.31);
  group.add(boardTitleMesh);
  // The light switch beside the top room's doorway.
  const switchPlate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.03), new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.6 }));
  switchPlate.position.set(topCX + 2.1, upperDeck + 1.25, topCZ + topRoomD / 2 + 0.22);
  group.add(switchPlate);
  const switchNub = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.02), new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.6 }));
  switchNub.position.set(topCX + 2.1, upperDeck + 1.25, topCZ + topRoomD / 2 + 0.24);
  group.add(switchNub);
  // A frame round the doorway, so it is a door and not a missing wall.
  for (const sx of [-1, 1]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.3, 0.16), trimMat);
    jamb.position.set(topCX + sx * 1.62, upperDeck + 1.15, topCZ + topRoomD / 2);
    group.add(jamb);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.18), trimMat);
  lintel.position.set(topCX, upperDeck + 2.33, topCZ + topRoomD / 2);
  group.add(lintel);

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
