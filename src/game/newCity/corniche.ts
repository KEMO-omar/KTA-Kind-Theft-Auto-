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

  // Seawall: stands above the promenade and drops below the water.
  const seawall = box(span, SEAWALL_TOP + 1.6, 0.8, seawallMat);
  seawall.position.set(midX, (SEAWALL_TOP - 1.6) / 2 + 0.0, lines.seawallZ + 0.4);
  group.add(seawall);

  // The Nile, in two bands. A real reflection pass is not worth it at this
  // distance; what the eye wants is a band of city haze near the seawall that
  // darkens as it runs out, which is two planes and no shader.
  const nearDepth = 24;
  const nearWater = new THREE.Mesh(new THREE.PlaneGeometry(span, nearDepth), waterMat);
  nearWater.rotation.x = -Math.PI / 2;
  nearWater.position.set(midX, WATER_Y, lines.seawallZ + nearDepth / 2);
  group.add(nearWater);

  const farWater = new THREE.Mesh(
    new THREE.PlaneGeometry(span, CORNICHE.waterDepth - nearDepth),
    new THREE.MeshStandardMaterial({
      color: 0x142c35,
      emissive: 0x0e2029,
      emissiveIntensity: 0.8,
      roughness: 0.2,
      metalness: 0.5,
    }),
  );
  farWater.rotation.x = -Math.PI / 2;
  farWater.position.set(midX, WATER_Y - 0.01, lines.seawallZ + nearDepth + (CORNICHE.waterDepth - nearDepth) / 2);
  group.add(farWater);

  // The far bank. A river reads as a river because of what is across it: a dark
  // landmass with blocks on it, window clusters that give those blocks their
  // height, a lit embankment along the water, a bridge with traffic on it, and
  // haze in between. Without this the water is a canal that stops at nothing.
  //
  // All of it is scenery: dimmer than the near side, no real lights, four
  // instanced meshes and a few boxes. It exists to be looked at from the
  // Corniche and never to be walked to, so it costs almost nothing.
  const farBankZ = lines.waterFarZ;
  const farBank = new THREE.Mesh(
    new THREE.BoxGeometry(span, 7, 26),
    new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 1, metalness: 0 }),
  );
  farBank.position.set(midX, 0.0, farBankZ + 13);
  group.add(farBank);

  let farSeed = 9176;
  const farRand = () => {
    farSeed = (farSeed * 1103515245 + 12345) & 0x7fffffff;
    return farSeed / 0x7fffffff;
  };

  // Blocks behind the embankment. Heights vary, so the skyline is a skyline and
  // not a wall; the blocks stay dark and it is the windows that give them scale.
  const farBlockMats = [
    new THREE.MeshStandardMaterial({ color: 0x11151a, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0x0d1014, roughness: 1 }),
    // Unlit is not absent: a dark building still stands a value step above the
    // sky behind it, and without that step a dead block reads as a hole.
    new THREE.MeshStandardMaterial({ color: 0x1b2129, roughness: 1 }),
  ];
  const farBlocks: { x: number; w: number; h: number; faceZ: number; dead: boolean }[] = [];
  {
    let cursor = fromX + 6;
    while (cursor < fromX + span - 12) {
      const w = 14 + farRand() * 20;
      // Every fifth block is a landmark tower. An even skyline reads as a wall
      // no matter how many windows it has; two or three tall masses give the far
      // bank a shape you can name from the Corniche.
      const landmark = farBlocks.length % 5 === 3;
      const h = landmark ? 34 + farRand() * 18 : 10 + farRand() * 22;
      const depth = landmark ? 18 + farRand() * 8 : 14 + farRand() * 10;
      const frontZ = farBankZ + 3 + farRand() * 5;
      // Some blocks are working and some are dark; decided here, not later, so
      // the dark ones can also be built out of the lighter dead-block material.
      const dead = farRand() < 0.32;
      const blockMat = dead ? farBlockMats[3] : farBlockMats[farBlocks.length % 3];
      const block = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), blockMat);
      block.position.set(cursor + w / 2, 3.2 + h / 2, frontZ + depth / 2);
      group.add(block);
      farBlocks.push({ x: cursor + w / 2, w, h, faceZ: frontZ, dead });
      cursor += w + 3 + farRand() * 7;
    }
  }

  // Windows on the water-facing faces. Clusters, not a scatter: a distant city
  // reads as bands of lit floors, so a floor is either lit or dark, and the
  // panes in a lit floor line up. Dimmer than the near side on purpose.
  const paneGeo = new THREE.PlaneGeometry(1.5, 2.0);
  const paneMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const panes: { x: number; y: number; z: number; warm: boolean; dim: number }[] = [];
  for (const block of farBlocks) {
    const floors = Math.max(2, Math.floor(block.h / 3.4));
    const cols = Math.max(2, Math.floor(block.w / 3.2));
    // A skyline with the same window density on every block has no contrast to
    // read: every tower is the same grey. Some blocks are working, some are dark.
    const dead = block.dead;
    const floorSkip = dead ? 0.78 : 0.14;
    const paneSkip = dead ? 0.72 : 0.36;
    for (let f = 0; f < floors; f += 1) {
      if (farRand() < floorSkip) continue;
      for (let col = 0; col < cols; col += 1) {
        if (farRand() < paneSkip) continue;
        panes.push({
          x: block.x - block.w / 2 + 2 + col * 3.2,
          y: 3.2 + 2.2 + f * 3.4,
          z: block.faceZ - 0.06,
          warm: farRand() > 0.78,
          dim: (dead ? 0.5 : 0.7) + farRand() * 0.3,
        });
      }
    }
  }
  const paneMesh = new THREE.InstancedMesh(paneGeo, paneMat, panes.length);
  const paneMatrix = new THREE.Matrix4();
  const paneColour = new THREE.Color();
  panes.forEach((pane, i) => {
    paneMatrix.makeTranslation(pane.x, pane.y, pane.z);
    paneMesh.setMatrixAt(i, paneMatrix);
    paneColour.setHex(pane.warm ? 0xd8a86a : 0x9fb4c8).multiplyScalar(pane.dim);
    paneMesh.setColorAt(i, paneColour);
  });
  paneMesh.instanceMatrix.needsUpdate = true;
  if (paneMesh.instanceColor) paneMesh.instanceColor.needsUpdate = true;

  // Floors that are lit throw a little light onto their own facade. Without it
  // the far bank is only two values - black mass and bright pane - and the
  // skyline has no contrast to read: the eye needs the band of a lit floor
  // between them. Dim on purpose: this is spill, not a light.
  const floorGeo = new THREE.PlaneGeometry(1, 1);
  const floorMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  const floorsLit: { x: number; y: number; z: number; w: number; warm: boolean; dim: number }[] = [];
  for (const block of farBlocks) {
    const floors = Math.max(2, Math.floor(block.h / 3.4));
    for (let f = 0; f < floors; f += 1) {
      if (farRand() < 0.28) continue;
      floorsLit.push({
        x: block.x,
        y: 3.2 + 2.2 + f * 3.4,
        z: block.faceZ - 0.05,
        w: Math.max(3, block.w - 3),
        warm: farRand() > 0.5,
        dim: 0.3 + farRand() * 0.22,
      });
    }
  }
  const floorMesh = new THREE.InstancedMesh(floorGeo, floorMat, Math.max(1, floorsLit.length));
  const floorMatrix = new THREE.Matrix4();
  const floorScale = new THREE.Vector3();
  const floorPos = new THREE.Vector3();
  const floorColour = new THREE.Color();
  floorsLit.forEach((band, i) => {
    floorPos.set(band.x, band.y, band.z);
    floorScale.set(band.w, 3.2, 1);
    floorMatrix.compose(floorPos, new THREE.Quaternion(), floorScale);
    floorMesh.setMatrixAt(i, floorMatrix);
    floorColour.setHex(band.warm ? 0x8a6a3a : 0x4a5c6e).multiplyScalar(band.dim);
    floorMesh.setColorAt(i, floorColour);
  });
  floorMesh.count = floorsLit.length;
  floorMesh.instanceMatrix.needsUpdate = true;
  if (floorMesh.instanceColor) floorMesh.instanceColor.needsUpdate = true;
  group.add(floorMesh);
  group.add(paneMesh);

  // The embankment: a lit strip along the water's edge and a string of lamps.
  // This is what makes the far shore read as somewhere someone walks.
  const embankment = new THREE.Mesh(
    new THREE.BoxGeometry(span, 0.35, 1.2),
    new THREE.MeshBasicMaterial({ color: 0x8a6d42, transparent: true, opacity: 0.7 }),
  );
  embankment.position.set(midX, 3.25, farBankZ + 0.6);
  group.add(embankment);
  // A rail above it, so the shore reads as a place with a parapet and not as a
  // painted line: two thin strips, the upper one dimmer, is all it takes at this
  // distance.
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(span, 0.16, 0.35),
    new THREE.MeshBasicMaterial({ color: 0x9c8455, transparent: true, opacity: 0.55 }),
  );
  rail.position.set(midX, 4.35, farBankZ + 0.45);
  group.add(rail);

  const edgeCount = 44;
  const edgeGeo = new THREE.PlaneGeometry(2.2, 1.0);
  const edgeMesh = new THREE.InstancedMesh(edgeGeo, paneMat, edgeCount);
  for (let i = 0; i < edgeCount; i += 1) {
    const x = fromX + ((i + 0.5) / edgeCount) * span;
    paneMatrix.makeTranslation(x, 4.1, farBankZ - 0.2);
    edgeMesh.setMatrixAt(i, paneMatrix);
    paneColour.setHex(0xffcf94).multiplyScalar(0.55 + (i % 3) * 0.12);
    edgeMesh.setColorAt(i, paneColour);
  }
  edgeMesh.instanceMatrix.needsUpdate = true;
  if (edgeMesh.instanceColor) edgeMesh.instanceColor.needsUpdate = true;
  group.add(edgeMesh);

  // One bridge crossing in the distance, so the far bank has a landmark. The
  // deck lights and the traffic are the point: a dark span with two towers
  // reads as a silhouette, and a silhouette at night is nothing.
  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0x151a1f, roughness: 0.9 });
  const bridge = new THREE.Group();
  const bridgeX = midX + 120;
  const deckZ = lines.seawallZ + CORNICHE.waterDepth / 2;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(26, 1.2, CORNICHE.waterDepth), bridgeMat);
  deck.position.set(bridgeX, 7, deckZ);
  bridge.add(deck);
  for (const side of [-1, 1]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4, 26, 5), bridgeMat);
    tower.position.set(bridgeX, 12, lines.seawallZ + (side < 0 ? 4 : CORNICHE.waterDepth - 4));
    bridge.add(tower);
  }
  for (let i = 0; i < 4; i += 1) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3, 12, 3), bridgeMat);
    pier.position.set(bridgeX, 1, lines.seawallZ + 40 + i * 50);
    bridge.add(pier);
  }
  // Deck lamps: two rows along the span, one instanced mesh.
  const deckLampGeo = new THREE.PlaneGeometry(1.6, 0.9);
  const deckLamps = new THREE.InstancedMesh(deckLampGeo, paneMat, 28);
  for (let i = 0; i < 14; i += 1) {
    const z = lines.seawallZ + 6 + (i / 13) * (CORNICHE.waterDepth - 12);
    paneMatrix.makeTranslation(bridgeX - 12.5, 7.9, z);
    deckLamps.setMatrixAt(i * 2, paneMatrix);
    paneColour.setHex(0xffd9a8).multiplyScalar(0.75);
    deckLamps.setColorAt(i * 2, paneColour);
    paneMatrix.makeTranslation(bridgeX + 12.5, 7.9, z);
    deckLamps.setMatrixAt(i * 2 + 1, paneMatrix);
    deckLamps.setColorAt(i * 2 + 1, paneColour);
  }
  deckLamps.instanceMatrix.needsUpdate = true;
  if (deckLamps.instanceColor) deckLamps.instanceColor.needsUpdate = true;
  bridge.add(deckLamps);
  // Traffic: headlights one way, tail lights the other. On a bridge this far
  // out the cars themselves are invisible and only the lights read.
  const trafficGeo = new THREE.PlaneGeometry(1.1, 0.7);
  const traffic = new THREE.InstancedMesh(trafficGeo, paneMat, 22);
  for (let i = 0; i < 11; i += 1) {
    const z = lines.seawallZ + 8 + (i / 10) * (CORNICHE.waterDepth - 16);
    paneMatrix.makeTranslation(bridgeX - 7.5, 7.9, z);
    traffic.setMatrixAt(i * 2, paneMatrix);
    paneColour.setHex(0xfff2d0).multiplyScalar(0.95);
    traffic.setColorAt(i * 2, paneColour);
    paneMatrix.makeTranslation(bridgeX + 7.5, 7.9, z + 3);
    traffic.setMatrixAt(i * 2 + 1, paneMatrix);
    paneColour.setHex(0xff5a3c).multiplyScalar(0.85);
    traffic.setColorAt(i * 2 + 1, paneColour);
  }
  traffic.instanceMatrix.needsUpdate = true;
  if (traffic.instanceColor) traffic.instanceColor.needsUpdate = true;
  bridge.add(traffic);
  group.add(bridge);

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

  // Reflections are broken, not solid. One bar per lamp reads as a barcode, so
  // each lamp gets four to six segments of different lengths with water gaps
  // between them, and they shorten and dim as they run out from the wall. One
  // instanced mesh for all of it: about 300 quads, one draw call.
  const streakPieces: { x: number; z: number; w: number; l: number; tilt: number; bright: number }[] = [];
  for (const streak of streakSegments) {
    const pieces = 4 + (streak.seed % 2);
    let z = streak.z0;
    for (let i = 0; i < pieces; i += 1) {
      const t = i / pieces;
      const l = (6.0 + ((streak.seed + i * 7) % 4)) * (1 - t * 0.35);
      const w = (0.95 + ((streak.seed + i * 3) % 3) * 0.22) * (1 - t * 0.3);
      // A smear a few metres from the viewer has to be smaller and dimmer than
      // one forty metres out, or it reads as a wedge of paint instead of light.
      const near = Math.min(1, Math.max(0.18, (z - lines.seawallZ) / 40));
      streakPieces.push({
        x: streak.x + (((streak.seed + i) % 5) - 2) * 0.12,
        z: z + l / 2,
        w: w * (0.28 + 0.72 * near),
        l: l * (0.45 + 0.55 * near),
        tilt: (((streak.seed + i) % 9) - 4) * 0.012,
        bright: (0.13 + (1 - t) * 0.09) * (0.3 + 0.7 * near),
      });
      z += l + 0.7 + ((streak.seed + i * 11) % 3) * 0.5;
    }
  }
  // A reflection is a smear that narrows and dies as it runs away from its
  // light, not a rectangle lying on the water. So the geometry is a trapezoid
  // with vertex colours that fade to nothing at the far end, and the additive
  // blend does the rest. A flat quad at grazing angle reads as a painted slab;
  // this reads as light.
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.5, 0, 0, 0.5, 0, 0, -0.22, 1, 0, 0.22, 1, 0,
  ], 3));
  streakGeo.setAttribute('color', new THREE.Float32BufferAttribute([
    1, 1, 1, 1, 1, 1, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02,
  ], 3));
  streakGeo.setIndex([0, 1, 2, 2, 1, 3]);
  const streakMat = new THREE.MeshBasicMaterial({
    color: 0xffd9a0,
    transparent: true,
    opacity: 1,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const streaks = new THREE.InstancedMesh(streakGeo, streakMat, streakPieces.length);
  const streakMatrix = new THREE.Matrix4();
  const streakPos = new THREE.Vector3();
  const streakScale = new THREE.Vector3();
  const streakCol = new THREE.Color();
  streakPieces.forEach((piece, i) => {
    // The plane is authored in XY, so it is laid flat by rotating -90 about X:
    // local +Y then runs away from the wall along +Z.
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, piece.tilt));
    streakPos.set(piece.x, WATER_Y + 0.02, piece.z - piece.l / 2);
    streakScale.set(piece.w, piece.l, 1);
    streakMatrix.compose(streakPos, quat, streakScale);
    streaks.setMatrixAt(i, streakMatrix);
    streakCol.setHex(0xffd9a0).multiplyScalar(piece.bright);
    streaks.setColorAt(i, streakCol);
  });
  streaks.instanceMatrix.needsUpdate = true;
  if (streaks.instanceColor) streaks.instanceColor.needsUpdate = true;
  group.add(streaks);

  // The far bank's light on the water: one broken band, not a streak per block.
  // Measured, not guessed: three different streak configurations (width 5.2 vs
  // capped 9.5, brightness 0.17 vs 0.34, six vs seven pieces per block) produced
  // the same band mean to one decimal, because at 220 m the far half of the river
  // is a few dozen rows tall and a 30 m smear cannot resolve there. What the eye
  // reads instead is a band of light under the towers that cast it, dark in the
  // gaps between them, brightest at the bank and gone inside about 40 m.
  const bandCols = 120;
  const bandOut = 196;
  const bandPos: number[] = [];
  const bandCol: number[] = [];
  const bandIdx: number[] = [];
  const bankLight = (x: number) => {
    let lit = 0;
    for (const block of farBlocks) {
      const reach = block.w / 2 + 6;
      const d = Math.abs(block.x - x);
      if (d > reach) continue;
      const fall = 1 - d / reach;
      lit += (0.1 + Math.min(0.42, block.h / 110)) * fall * fall;
    }
    return Math.min(0.62, lit);
  };
  for (let i = 0; i <= bandCols; i += 1) {
    const x = -span / 2 + (span * i) / bandCols;
    const lit = bankLight(x);
    // The outer edge is ragged: a straight line across the river reads as a quad.
    const wobble = ((Math.abs(Math.round(x * 3)) % 7) - 3) * 1.8;
    bandPos.push(x, 0, 0, x, 0, -(bandOut + wobble));
    bandCol.push(lit, lit * 0.93, lit * 0.74, lit * 0.07, lit * 0.07, lit * 0.06);
  }
  for (let i = 0; i < bandCols; i += 1) {
    const a = i * 2;
    bandIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const bandGeo = new THREE.BufferGeometry();
  bandGeo.setAttribute('position', new THREE.Float32BufferAttribute(bandPos, 3));
  bandGeo.setAttribute('color', new THREE.Float32BufferAttribute(bandCol, 3));
  bandGeo.setIndex(bandIdx);
  const farBand = new THREE.Mesh(bandGeo, new THREE.MeshBasicMaterial({
    color: 0xffd9a0,
    transparent: true,
    opacity: 0.9,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  farBand.position.set(midX, WATER_Y + 0.06, farBankZ - 3);
  group.add(farBand);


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
