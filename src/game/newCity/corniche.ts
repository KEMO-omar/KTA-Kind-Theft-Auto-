import * as THREE from 'three';
import { CORNICHE, KIT, cornicheLamps, cornicheLines } from './layout';

/**
 * The Corniche, as geometry.
 *
 * The layout module says where everything is; this builds the ground the
 * buildings stand on: the road, the kerbs, the pavement in front of the
 * frontage, the promenade and seawall on the water side, the water itself, the
 * centre line, and the street lamps at the spacing the layout asks for.
 *
 * Two rules here, both learned from the old map's night pass:
 *
 *  - Lights are expensive and the renderer pays for every one of them on every
 *    lit surface. So the lamps are geometry with an emissive head, and only the
 *    handful nearest the player carry a real point light. The rest still read as
 *    lit at a distance, which is what a street of forty lamps actually looks
 *    like.
 *  - Nothing casts a shadow. The night pass already has one shadow-casting
 *    directional light; a lamp that casts turns a walk down the Corniche into a
 *    re-render of the street from six directions.
 */

const SPAN_TOP = 0.2; // pavement and promenade surface, the city's standing height
const ROAD_TOP = 0.1;
const SEAWALL_TOP = 1.05;
const WATER_Y = -1.0;

export interface CornicheOptions {
  /** Lamps nearest this point get a real point light. Default the middle of the run. */
  focus?: { x: number; z: number };
  /** How many lamps carry a real point light. Default 10. */
  lightBudget?: number;
  /** Lamp height above the promenade, metres. Defaults to the kit's lamp. */
  lampHeight?: number;
}

export interface CornicheStrip {
  group: THREE.Group;
  /** World position of every lamp head, in build order. */
  lampHeads: THREE.Vector3[];
  /** The lamps that carry a real point light. */
  lights: THREE.PointLight[];
  counts: { lamps: number; dashes: number; pointLights: number; bollards: number; benches: number; kiosks: number };
}

function box(w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.receiveShadow = true;
  return mesh;
}

/** One lamp post: pole, arm over the road, head, and a glow behind the glass. */
function buildLamp(height: number, arm: number, materials: { pole: THREE.Material; head: THREE.Material }): THREE.Group {
  const lamp = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, height, 8), materials.pole);
  pole.position.y = height / 2;
  pole.castShadow = false;
  lamp.add(pole);

  const armMesh = new THREE.Mesh(new THREE.BoxGeometry(arm, 0.1, 0.1), materials.pole);
  armMesh.position.set(-arm / 2, height - 0.06, 0);
  lamp.add(armMesh);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.26), materials.head);
  head.position.set(-arm, height - 0.16, 0);
  lamp.add(head);

  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffe2b0 }),
  );
  glow.position.copy(head.position);
  glow.position.y -= 0.1;
  lamp.add(glow);

  return lamp;
}

/**
 * Build the Corniche strip. The group is centred on the world origin like the
 * rest of the city: the road runs along X, the water is on the +Z side.
 */
export function buildCornicheStrip(options: CornicheOptions = {}): CornicheStrip {
  const lines = cornicheLines();
  const fromX = CORNICHE.fromX;
  const toX = CORNICHE.toX;
  const span = toX - fromX;
  const midX = (fromX + toX) / 2;

  const group = new THREE.Group();
  group.name = 'kta-corniche-strip';

  const asphalt = new THREE.MeshStandardMaterial({ color: 0x3d3d45, roughness: 0.78, metalness: 0.06 });
  const paving = new THREE.MeshStandardMaterial({ color: 0x6f6a5f, roughness: 0.92, metalness: 0.02 });
  const kerbMat = new THREE.MeshStandardMaterial({ color: 0xbdb8a9, roughness: 0.85 });
  const seawallMat = new THREE.MeshStandardMaterial({ color: 0x9a958a, roughness: 0.9 });
  const marking = new THREE.MeshStandardMaterial({ color: 0xe8e2c4, emissive: 0x2a2820, emissiveIntensity: 0.5, roughness: 0.7 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.6, metalness: 0.3 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0x3a3128,
    emissive: 0xffd9a0,
    emissiveIntensity: 1.6,
    roughness: 0.5,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x18353f,
    emissive: 0x122a33,
    emissiveIntensity: 1.1,
    roughness: 0.18,
    metalness: 0.55,
    transparent: false,
  });

  // North side: pavement from the frontage line to the road edge.
  const pavementDepth = lines.roadNorth - lines.facadeZ;
  const pavement = box(span, SPAN_TOP, pavementDepth, paving);
  pavement.position.set(midX, SPAN_TOP / 2, (lines.facadeZ + lines.roadNorth) / 2);
  group.add(pavement);

  // The road itself.
  const road = box(span, ROAD_TOP, CORNICHE.roadWidth, asphalt);
  road.position.set(midX, ROAD_TOP / 2, CORNICHE.roadCentreZ);
  group.add(road);

  // Kerbs, one each side, a shade above the road so the edge reads at night.
  for (const z of [lines.roadNorth, lines.roadSouth]) {
    const kerb = box(span, 0.22, 0.35, kerbMat);
    kerb.position.set(midX, 0.11, z);
    group.add(kerb);
  }

  // Water side: promenade from the road edge to the seawall.
  const promenade = box(span, SPAN_TOP, CORNICHE.promenadeWidth, paving);
  promenade.position.set(midX, SPAN_TOP / 2, (lines.roadSouth + lines.seawallZ) / 2);
  group.add(promenade);

  // Paving joints. A twelve metre band of flat colour is the emptiest thing a
  // player can stand on, and at eye height the joints are what say "pavement"
  // rather than "plane". One instanced mesh of thin dark strips across the
  // promenade and one along it.
  const jointMat = new THREE.MeshStandardMaterial({ color: 0x585349, roughness: 1 });
  const jointGap = 1.2;
  const jointCount = Math.floor(span / jointGap);
  const joints = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.02, CORNICHE.promenadeWidth - 0.2), jointMat, jointCount);
  const jointMatrix = new THREE.Matrix4();
  for (let i = 0; i < jointCount; i += 1) {
    jointMatrix.makeTranslation(fromX + i * jointGap, SPAN_TOP + 0.011, (lines.roadSouth + lines.seawallZ) / 2);
    joints.setMatrixAt(i, jointMatrix);
  }
  joints.instanceMatrix.needsUpdate = true;
  group.add(joints);

  // Slabs are 1.2 m square, so the joints run both ways. One line along the
  // promenade was not a grid, it was a seam: at eye height the paving still read
  // as a poured plane with a scratch on it.
  const longCount = Math.max(2, Math.floor((CORNICHE.promenadeWidth - 1) / jointGap));
  const longJoints = new THREE.InstancedMesh(new THREE.BoxGeometry(span, 0.02, 0.06), jointMat, longCount);
  const longMatrix = new THREE.Matrix4();
  for (let i = 0; i < longCount; i += 1) {
    longMatrix.makeTranslation(midX, SPAN_TOP + 0.011, lines.roadSouth + 0.6 + i * jointGap);
    longJoints.setMatrixAt(i, longMatrix);
  }
  longJoints.instanceMatrix.needsUpdate = true;
  group.add(longJoints);

  // The carriageway gets the same treatment: patches where the surface has been
  // dug up and relaid, so the road is not one flat grey plane under the lamps.
  const patchMat = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 1 });
  const patchCount = 46;
  const patches = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), patchMat, patchCount);
  const patchMatrix = new THREE.Matrix4();
  const patchQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  const patchPos = new THREE.Vector3();
  const patchScale = new THREE.Vector3();
  let patchSeed = 4211;
  const patchRand = () => {
    patchSeed = (patchSeed * 1103515245 + 12345) & 0x7fffffff;
    return patchSeed / 0x7fffffff;
  };
  for (let i = 0; i < patchCount; i += 1) {
    patchPos.set(fromX + patchRand() * span, ROAD_TOP + 0.012, lines.roadNorth + 1.5 + patchRand() * (lines.roadSouth - lines.roadNorth - 3));
    patchScale.set(2 + patchRand() * 5, 1.5 + patchRand() * 4, 1);
    patchMatrix.compose(patchPos, patchQuat, patchScale);
    patches.setMatrixAt(i, patchMatrix);
  }
  patches.instanceMatrix.needsUpdate = true;
  group.add(patches);

  // [plan] The river is gone, and everything that existed only because there
  // was water across it has gone with it: the seawall, the two water planes,
  // the far bank with its blocks, embankment and rail, and the decorative
  // bridge. The approved plan puts land from x -581 to the waterline at 186, so
  // what stood here read as a river and, left in place, would read as a 2.65 m
  // wall down the middle of the new city with light smears lying on dirt beside
  // it. The Corniche's own waterfront is rebuilt at x 91 to 186, where the plan
  // puts it. The frontage, road, paving and lamps below are untouched: they
  // stand on ground and need nothing from the river.

  // Frontage line: a lighter paving strip where the building plots begin, so the
  // street reads as a street with plots rather than a road with buildings on it.
  const plotLine = box(span, 0.24, 0.3, kerbMat);
  plotLine.position.set(midX, 0.12, lines.facadeZ - 0.15);
  group.add(plotLine);

  // Centre line, dashed, one instanced mesh rather than a hundred draw calls.
  const dashLength = 3;
  const dashGap = 6;
  const dashCount = Math.floor(span / (dashLength + dashGap));
  const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(dashLength, 0.02, 0.16), marking, dashCount);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < dashCount; i += 1) {
    const x = fromX + (dashLength + dashGap) * i + dashLength / 2;
    matrix.makeTranslation(x, ROAD_TOP + 0.01, CORNICHE.roadCentreZ);
    dashes.setMatrixAt(i, matrix);
  }
  dashes.instanceMatrix.needsUpdate = true;
  group.add(dashes);

  // Street lamps on both kerbs, staggered by half the spacing, arms reaching
  // over the carriageway. One row is not enough: the promenade row is 19 m from
  // the facades, so the building side of the street never gets any light and the
  // walls read as a dark slab with lit windows pasted on it. The near row is what
  // carries colour up the wall.
  const streakSegments: { x: number; seed: number; z0: number }[] = [];
  const lampHeight = options.lampHeight ?? KIT.lamp.h;
  const heads: THREE.Vector3[] = [];
  const lampPositions = cornicheLamps();
  const northZ = lines.roadNorth - 1.6;
  const southZ = lampPositions.length ? lampPositions[0].z : lines.roadSouth + CORNICHE.promenadeWidth * 0.55;

  type LampRow = { x: number; z: number; side: 1 | -1; water: boolean };
  const rows: LampRow[] = [];
  for (const spot of lampPositions) {
    rows.push({ x: spot.x, z: southZ, side: 1, water: true });
    rows.push({ x: spot.x + CORNICHE.lampSpacing / 2, z: northZ, side: -1, water: false });
  }

  for (const spot of rows) {
    const lamp = buildLamp(lampHeight, KIT.lamp.arm, { pole: poleMat, head: headMat });
    // The arm reaches out over the carriageway, not over the pavement: the road
    // is where the player drives and where the light has to land.
    lamp.rotation.y = spot.side === 1 ? -Math.PI / 2 : Math.PI / 2;
    lamp.position.set(spot.x, SPAN_TOP, spot.z);
    group.add(lamp);
    heads.push(new THREE.Vector3(spot.x, SPAN_TOP + lampHeight - 0.16, spot.z - spot.side * KIT.lamp.arm));

    if (!spot.water) continue;

    // The lamp's reflection: a soft warm streak running out from the seawall.
    // Additive and depth-write off, so it reads as light on water and not as a
    // panel lying on it. Uneven, angled, and shorter or longer from lamp to lamp:
    // a row of identical bars reads as a barcode, not as light on moving water.
    const streakSeed = Math.abs(Math.round(spot.x * 7 + spot.z * 13));
    // The smear starts at the wall under its lamp, not out in open water:
    // a reflection that floats away from its light reads as a stray mark.
    streakSegments.push({ x: spot.x, seed: streakSeed, z0: lines.seawallZ + 2.5 + (streakSeed % 3) });
  }

  // The promenade was a runway: 12 m of bare paving between the kerb and the
  // seawall with nothing on it. Bollards at the water edge, benches facing the
  // road, bins between them, and a kiosk every so often with its front lit - the
  // band at eye level is what makes a street read as inhabited, not the tarmac.
  const promenadeStart = lines.roadSouth + 2.2;
  const promenadeEnd = lines.seawallZ - 1.4;
  const bollardGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.85, 6);
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.8 });
  const bollardXs: number[] = [];
  for (let x = CORNICHE.fromX; x <= CORNICHE.toX; x += 6) bollardXs.push(x);
  const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardXs.length);
  const bollardMatrix = new THREE.Matrix4();
  bollardXs.forEach((x, i) => {
    bollardMatrix.makeTranslation(x, SPAN_TOP + 0.42, promenadeEnd);
    bollards.setMatrixAt(i, bollardMatrix);
  });
  bollards.instanceMatrix.needsUpdate = true;
  group.add(bollards);

  const benchWood = new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.85 });
  const benchMetal = new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.7 });
  const kioskBody = new THREE.MeshStandardMaterial({ color: 0x5c6a66, roughness: 0.85 });
  const kioskGlow = new THREE.MeshBasicMaterial({ color: 0xffc98a });
  let benches = 0;
  let kiosks = 0;
  for (let x = CORNICHE.fromX + 12; x <= CORNICHE.toX; x += 36) {
    const bench = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.52), benchWood);
    seat.position.set(0, 0.45, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.42, 0.07), benchWood);
    back.position.set(0, 0.72, -0.22);
    bench.add(seat, back);
    [-0.8, 0.8].forEach((dx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.45, 0.48), benchMetal);
      leg.position.set(dx, 0.22, 0);
      bench.add(leg);
    });
    // Facing the road, back to the water.
    bench.position.set(x, SPAN_TOP, promenadeStart + 1.4);
    group.add(bench);
    benches += 1;
  }
  for (let x = CORNICHE.fromX + 40; x <= CORNICHE.toX; x += 120) {
    const kiosk = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.15, 1.35), kioskBody);
    body.position.y = 1.08;
    const front = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.9), kioskGlow);
    front.position.set(0, 1.20, 0.69);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.09, 1.7), benchMetal);
    roof.position.y = 2.19;
    // A lit edge under the roof on all four sides, so the kiosk is a lit object
    // from the back too instead of a black box on the pavement.
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xffb877 });
    const edge = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.07, 1.43), stripMat);
    edge.position.y = 2.08;
    kiosk.add(body, front, roof, edge);
    kiosk.position.set(x, SPAN_TOP, promenadeStart + 3.2);
    group.add(kiosk);
    kiosks += 1;
  }

  // Real lights only near the player. The rest are emissive heads.
  const focus = options.focus ?? { x: 0, z: CORNICHE.roadCentreZ };
  const budget = options.lightBudget ?? 16;
  // Index into `rows`, not `lampPositions`: the rows array is what `heads` was
  // built from, and since the near row was added the two no longer line up.
  // Indexing the old list put every real light on the wrong head, which is why
  // the asphalt went dark while the pavement stayed lit.
  const nearest = rows
    .map((spot, index) => ({ index, distance: Math.hypot(spot.x - focus.x, spot.z - focus.z) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, budget);

  const lights: THREE.PointLight[] = [];
  // Two lists that have to stay in step: the head list and the light selection.
  // They drifted once, every real light landed on the wrong head, and the street
  // was shot and reported before anyone noticed. Fail loudly instead.
  if (heads.length !== rows.length) {
    throw new Error(`corniche: ${heads.length} lamp heads for ${rows.length} lamps - light selection would land on the wrong head`);
  }
  for (const { index } of nearest) {
    if (index >= heads.length) throw new Error(`corniche: light index ${index} out of ${heads.length} heads`);
    const head = heads[index];
    const light = new THREE.PointLight(0xffd9a0, 150, 34, 2);
    light.position.copy(head);
    light.castShadow = false;
    group.add(light);
    lights.push(light);
  }

  return {
    group,
    lampHeads: heads,
    lights,
    counts: { lamps: rows.length, dashes: dashCount, pointLights: lights.length, bollards: bollardXs.length, benches, kiosks },
  };
}
