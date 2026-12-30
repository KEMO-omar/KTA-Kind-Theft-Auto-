/**
 * The approved city plan, converted into the engine's metres.
 *
 * Kareem approved the big plan on 30 Dec: the whole city replaced, the pier
 * instead of the two bridges, the island twice the size. The plan sheet and its
 * table are in plan pixels and plan metres; this file is the one place that
 * turns them into world coordinates, so the build never re-derives them and the
 * reviewer can check the arithmetic in one screen.
 *
 * The transform is a quarter turn and a shift, with one metre per plan metre:
 *
 *   x_engine = -Z_plan + 101
 *   z_engine =  X_plan + 131.5
 *
 * so plan +X (east, along the Corniche) runs north up our shore as +Z, plan +Z
 * (inland) runs west as -X, and plan -Z (seaward) runs east as +X.
 *
 * Ox is 101, not 183. The plan's waterline is Z_plan = -85, and our shoreline
 * is x = 186, so 186 = 85 + Ox. Anchoring on the Corniche road line instead
 * (Z_plan = -3) would put the road on the waterline, the whole 82 m waterfront
 * band out to sea, and the pier's root 82 m offshore.
 *
 * Oz centres the plan's Corniche run on our z = 0: the run is X_plan -522 to
 * 259, centre -131.5, so the pier root (X_plan 0) sits at z 131.5.
 */

export const PLAN_OX = 101;
export const PLAN_OZ = 131.5;

export interface PlanPoint {
  x: number;
  z: number;
}

/** Plan metres to world metres. */
export function planToWorld(xPlan: number, zPlan: number): PlanPoint {
  return { x: -zPlan + PLAN_OX, z: xPlan + PLAN_OZ };
}

/** World metres back to plan metres. */
export function worldToPlan(x: number, z: number): PlanPoint {
  return { x: z - PLAN_OZ, z: -(x - PLAN_OX) };
}

export interface PlanRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const rect = (minX: number, maxX: number, minZ: number, maxZ: number): PlanRect => ({ minX, maxX, minZ, maxZ });

/**
 * Everything on the sheet: land, sea and the island, 1231 by 923 m.
 * Plan X -557 to 366, Z -549 to 682.
 */
export const PLAN_WORLD = rect(-581, 650, -425.5, 497.5);

/**
 * The built city without its desert margin: 790 m along the Corniche, 668 m
 * inland. Plan X -531 to 259, Z -3 to 665.
 */
export const PLAN_CITY = rect(-564, 104, -399.5, 390.5);

/**
 * The Corniche, the one straight line the whole plan hangs from: the road
 * centre runs along world z at x 104, from z -390.5 to 390.5, 781 m. The
 * carriageway is 17 m across.
 */
export const PLAN_CORNICHE = {
  roadCentreX: 104,
  fromZ: -390.5,
  toZ: 390.5,
  length: 781,
  carriageway: 17,
} as const;

/**
 * The waterfront, from the road inland edge to the water, in world x. The band
 * is 95 m deep where the old town's was 12, which is the design Kareem
 * approved: a beach you can see from the road.
 */
export const PLAN_WATERFRONT = {
  roadFromX: 91,
  roadToX: 116,
  kiosksFromX: 116,
  kiosksToX: 133,
  promenadeFromX: 133,
  promenadeToX: 152,
  sandFromX: 152,
  waterAtX: 186,
} as const;

/**
 * The pier: 258 m from the waterline to the island's near edge, 11 m wide, on
 * the plan's axis at z 131.5. It replaces the two suspension bridges.
 */
export const PLAN_PIER = {
  rootX: 186,
  tipX: 444,
  centreZ: 131.5,
  width: 11,
  length: 258,
} as const;

/**
 * The island: 314 m along the shore by 189 m out, sitting 258 m off the beach.
 * It is not the old 64 m island moved: the old one cannot hold the plan's.
 */
export const PLAN_ISLAND = rect(444, 633, -29.5, 284.5);

/** The dome on the island: octagonal, 51 m across, on the pier's axis. */
export const PLAN_DOME = { x: 517, z: 131.5, diameter: 51, sides: 8 } as const;

/** Where the plan's tower plot lands: block 63, centre (-4, 254) on the sheet. */
export const PLAN_TOWER = { x: -153, z: 127.5 } as const;

/** The sea: everything east of the waterline. */
export const PLAN_SEA = rect(186, 650, -425.5, 497.5);
