import * as THREE from 'three';
import {
  ARTERIAL_WIDTH,
  PLAN_ARTERIAL,
  PLAN_BLOCKS,
  PLAN_CITY,
  PLAN_CORNICHE,
  PLAN_WATERFRONT,
  planToWorld,
} from '../planFrame';

/**
 * The approved plan's street surface, laid on the ground.
 *
 * This is the streets and nothing else: the carriageway of the Corniche, the
 * diagonal arterial as a smooth ribbon through the plan's five bend points, and
 * the alley network, which is not drawn as alleys at all. The plan's alleys are
 * the gaps between its 110 blocks, so the way to get them right is to lay the
 * block footprints as raised plots on a road-coloured slab: every gap is then
 * exactly the alley the table implies, at 6.5 m or whatever the two neighbouring
 * blocks leave, and no alley is invented.
 *
 * What is deliberately not here: buildings, kerbs, lane paint, lamps, and the
 * waterfront bands. They belong to their own commits, and the block plots are
 * the slots the buildings will stand in.
 *
 * Colours are the plan's own, section 9.
 */

const ROAD = 0x868175;
const PLOT = 0xe9d7bc;
const ARTERIAL = 0x7d786d;
// Section 9 of the plan: the waterfront's own colours.
const PROMENADE = 0x786e63;
const SAND = 0xe99e70;

export interface PlanGroundResult {
  group: THREE.Group;
  blocks: number;
  arterialLength: number;
  /**
   * Hide the plot of one plan block, by its index in PLAN_BLOCKS.
   *
   * A plot is the raised cream footprint of a block, and it is only right when
   * a building stands on it. Thirty-two blocks are skipped (courtyards, the
   * arterial, blocks that clash with the old town), and each one was leaving a
   * bare cream platform up to forty metres across standing 16 cm proud in the
   * middle of a block - a car park with nothing in it. The buildings are planned
   * after the ground is laid, so the ground offers this and the planner calls it
   * for every block it leaves empty.
   */
  hidePlot: (blockIndex: number) => void;
}

/** The built city's footprint in world metres, from the plan's own box. */
export const PLAN_GROUND_BOX = PLAN_CITY;

export function buildPlanGround(scene: THREE.Scene): PlanGroundResult {
  const group = new THREE.Group();
  group.name = 'plan-ground';

  const spanX = PLAN_GROUND_BOX.maxX - PLAN_GROUND_BOX.minX;
  const spanZ = PLAN_GROUND_BOX.maxZ - PLAN_GROUND_BOX.minZ;
  const midX = (PLAN_GROUND_BOX.minX + PLAN_GROUND_BOX.maxX) / 2;
  const midZ = (PLAN_GROUND_BOX.minZ + PLAN_GROUND_BOX.maxZ) / 2;

  // The slab the alleys are cut out of. Two centimetres proud of the base
  // ground so it reads as paving rather than as the same dirt the desert is.
  const slab = new THREE.Mesh(
    new THREE.PlaneGeometry(spanX, spanZ),
    new THREE.MeshStandardMaterial({ color: ROAD, roughness: 0.95 }),
  );
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(midX, 0.02, midZ);
  slab.receiveShadow = true;
  group.add(slab);

  // One geometry for every block plot: 110 boxes in ONE instanced draw call,
  // each one its footprint from the table. Instanced rather than merged so a
  // block that ends up with no building on it can be taken back out again
  // (hidePlot below); a merged mesh cannot lose one box without being rebuilt.
  const plotMat = new THREE.MeshStandardMaterial({ color: PLOT, roughness: 0.9 });
  const plotBox = new THREE.BoxGeometry(1, 0.16, 1);
  const plots = new THREE.InstancedMesh(plotBox, plotMat, PLAN_BLOCKS.length);
  plots.name = 'plan-plots';
  plots.receiveShadow = true;
  plots.castShadow = false;
  // block index -> instance index, or -1 where the block has no plot at all.
  const instanceByBlock: number[] = new Array(PLAN_BLOCKS.length).fill(-1);
  const plotMatrix = new THREE.Matrix4();
  let plotCount = 0;
  for (let blockIndex = 0; blockIndex < PLAN_BLOCKS.length; blockIndex += 1) {
    const [px, pz, wPlan, dPlan] = PLAN_BLOCKS[blockIndex];
    const c = planToWorld(px, pz);
    // A quarter turn: the plan's width becomes the world's Z extent.
    //
    // A plot is a raised box, 16 cm tall, so it sits 6 cm PROUD of the
    // district's carriageway (0.1) and pavement (0.2) wherever the two overlap.
    // That is not a detail: with a building on the plot nobody could see it, and
    // the moment the building was clipped out of the road the plot stayed
    // behind as a cream slab lying across the asphalt - a player stood on it at
    // (-262,-60) and the road simply was not there. The plots are clipped away
    // from the carriageway by the same rule the buildings are, so the surface
    // and the thing that stands on it always agree.
    const LANE_WEST_EDGE = -267;
    const LANE_EAST_EDGE = -253;
    const LANE_CLEAR_X = -268;
    let width = dPlan;
    let centreX = c.x;
    if (c.x + width / 2 > LANE_WEST_EDGE && c.x - width / 2 < LANE_EAST_EDGE) {
      const west = c.x - width / 2;
      if (LANE_CLEAR_X - west < 1) continue;
      width = LANE_CLEAR_X - west;
      centreX = (west + LANE_CLEAR_X) / 2;
    }
    plotMatrix.makeScale(width, 1, wPlan);
    plotMatrix.setPosition(centreX, 0.08, c.z);
    plots.setMatrixAt(plotCount, plotMatrix);
    instanceByBlock[blockIndex] = plotCount;
    plotCount += 1;
  }
  plots.count = plotCount;
  plots.instanceMatrix.needsUpdate = true;
  group.add(plots);

  // The diagonal arterial. Catmull-Rom through the plan's points, then a ribbon
  // of ARTERIAL_WIDTH either side of the sampled centreline.
  const points = PLAN_ARTERIAL.map(([px, pz]) => {
    const p = planToWorld(px, pz);
    return new THREE.Vector3(p.x, 0.09, p.z);
  });
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const divisions = 160;
  const positions: number[] = [];
  const indices: number[] = [];
  const half = ARTERIAL_WIDTH / 2;
  let length = 0;
  let prev: THREE.Vector3 | null = null;
  for (let i = 0; i <= divisions; i += 1) {
    const t = i / divisions;
    const p = curve.getPoint(t);
    const tangent = curve.getTangent(t);
    // Perpendicular in the ground plane.
    const nx = -tangent.z;
    const nz = tangent.x;
    const inv = 1 / Math.max(1e-6, Math.hypot(nx, nz));
    positions.push(p.x + nx * inv * half, p.y, p.z + nz * inv * half);
    positions.push(p.x - nx * inv * half, p.y, p.z - nz * inv * half);
    if (prev) length += p.distanceTo(prev);
    prev = p;
    if (i < divisions) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const ribbon = new THREE.BufferGeometry();
  ribbon.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  ribbon.setIndex(indices);
  ribbon.computeVertexNormals();
  const arterial = new THREE.Mesh(ribbon, new THREE.MeshStandardMaterial({ color: ARTERIAL, roughness: 0.95 }));
  arterial.receiveShadow = true;
  group.add(arterial);

  // The waterfront bands, section 7: carriageway 91 to 116, kiosk row 116 to
  // 133, promenade 133 to 152, sand 152 to the waterline at 186. One strip per
  // band over the Corniche's length, each a centimetre apart in height so no two
  // coplanar surfaces fight.
  const bandZ = PLAN_CORNICHE.toZ - PLAN_CORNICHE.fromZ;
  const bandMidZ = (PLAN_CORNICHE.fromZ + PLAN_CORNICHE.toZ) / 2;
  const bands: Array<[number, number, number, number]> = [
    [PLAN_WATERFRONT.roadFromX, PLAN_WATERFRONT.roadToX, 0.045, ROAD],
    [PLAN_WATERFRONT.kiosksFromX, PLAN_WATERFRONT.kiosksToX, 0.05, PROMENADE],
    [PLAN_WATERFRONT.promenadeFromX, PLAN_WATERFRONT.promenadeToX, 0.055, PROMENADE],
    [PLAN_WATERFRONT.sandFromX, PLAN_WATERFRONT.waterAtX, 0.035, SAND],
  ];
  for (const [fromX, toX, y, colour] of bands) {
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(toX - fromX, 0.08, bandZ),
      new THREE.MeshStandardMaterial({ color: colour, roughness: 0.92 }),
    );
    band.position.set((fromX + toX) / 2, y, bandMidZ);
    band.receiveShadow = true;
    group.add(band);
  }

  // The Corniche carriageway: one straight run at the plan's line, 17 m wide.
  const corniche = new THREE.Mesh(
    new THREE.BoxGeometry(PLAN_CORNICHE.carriageway, 0.1, PLAN_CORNICHE.toZ - PLAN_CORNICHE.fromZ),
    new THREE.MeshStandardMaterial({ color: ROAD, roughness: 0.95 }),
  );
  corniche.position.set(
    PLAN_CORNICHE.roadCentreX,
    0.06,
    (PLAN_CORNICHE.fromZ + PLAN_CORNICHE.toZ) / 2,
  );
  corniche.receiveShadow = true;
  group.add(corniche);

  scene.add(group);

  // Take a plot back out when no building stands on its block. Scale zero rather
  // than a new instance count: the instance keeps its slot, so a block index
  // never has to be looked up twice.
  const hidden = new Set<number>();
  const hidePlot = (blockIndex: number) => {
    const instance = instanceByBlock[blockIndex];
    if (instance === undefined || instance < 0 || hidden.has(blockIndex)) return;
    hidden.add(blockIndex);
    plotMatrix.makeScale(0, 0, 0);
    plotMatrix.setPosition(0, -10, 0);
    plots.setMatrixAt(instance, plotMatrix);
    plots.instanceMatrix.needsUpdate = true;
  };

  return { group, blocks: PLAN_BLOCKS.length, arterialLength: Math.round(length), hidePlot };
}

/** Merge indexed box geometries into one, without pulling in the examples' util. */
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
