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
 * The pier: 258 m from the waterline to the island's near edge, 11 m wide.
 *
 * Its axis is X_plan -1, so z 130.5 - one metre south of the dome's 131.5, not
 * on it. The table is explicit ("from (X=-1, Z=-85) to (X=-1, Z=-343)") and it
 * is the number that counts: an earlier version of this file put the pier on
 * 131.5 by assuming X_plan 0, which is where the DOME sits, not the pier. One
 * metre on an 11 m deck is invisible, but it is the difference between reading
 * the table and rounding it.
 */
export const PLAN_PIER = {
  rootX: 186,
  tipX: 444,
  centreZ: 130.5,
  width: 11,
  length: 258,
} as const;

/**
 * The island: 314 m along the shore by 189 m out, sitting 258 m off the beach.
 * It is not the old 64 m island moved: the old one cannot hold the plan's.
 */
export const PLAN_ISLAND = rect(444, 633, -29.5, 284.5);

/** The dome on the island: octagonal, 51 m across, at X_plan 0 (z 131.5). */
export const PLAN_DOME = { x: 517, z: 131.5, diameter: 51, sides: 8 } as const;

/** Where the plan's tower plot lands: block 63, centre (-4, 254) on the sheet. */
export const PLAN_TOWER = { x: -153, z: 127.5 } as const;

/** The sea: everything east of the waterline. */
export const PLAN_SEA = rect(186, 650, -425.5, 497.5);

/**
 * The 110 blocks of the built city, in the plan frame: [X, Z, width along plan
 * X, length along plan Z], all in metres, straight from the approved table.
 * A block's plan width runs along world Z and its plan length along world X,
 * because the transform is a quarter turn.
 */
export const PLAN_BLOCKS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-291, 664, 46, 19], // 1
  [-74, 659, 88, 30], // 2
  [-393, 629, 39, 28], // 3
  [-323, 655, 15, 22], // 4
  [-224, 657, 56, 39], // 5
  [-168, 654, 63, 43], // 6
  [-106, 628, 34, 24], // 7
  [19, 615, 21, 23], // 8
  [-342, 605, 50, 67], // 9
  [-246, 599, 17, 69], // 10
  [-219, 608, 16, 25], // 11
  [-144, 568, 49, 94], // 12
  [-99, 595, 23, 28], // 13
  [-45, 569, 13, 33], // 14
  [12, 574, 24, 40], // 15
  [-426, 554, 23, 21], // 16
  [-399, 530, 21, 24], // 17
  [-371, 524, 92, 147], // 18
  [-279, 558, 40, 11], // 19
  [-278, 530, 30, 20], // 20
  [-229, 548, 54, 45], // 21
  [-176, 557, 36, 25], // 22
  [-38, 531, 31, 21], // 23
  [-431, 498, 33, 39], // 24
  [-270, 478, 42, 43], // 25
  [-248, 507, 20, 19], // 26
  [-175, 499, 45, 32], // 27
  [-47, 500, 53, 23], // 28
  [1, 483, 17, 31], // 29
  [40, 483, 27, 41], // 30
  [-193, 429, 38, 22], // 31
  [-183, 458, 44, 36], // 32
  [-69, 447, 17, 64], // 33
  [66, 434, 34, 27], // 34
  [-228, 392, 17, 44], // 35
  [-193, 402, 31, 31], // 36
  [-161, 406, 23, 25], // 37
  [-64, 383, 20, 21], // 38
  [-30, 408, 44, 21], // 39
  [11, 405, 36, 112], // 40
  [147, 414, 28, 39], // 41
  [217, 402, 23, 22], // 42
  [-377, 377, 36, 64], // 43
  [-191, 366, 14, 32], // 44
  [-164, 370, 17, 28], // 45
  [-131, 374, 25, 82], // 46
  [142, 354, 36, 67], // 47
  [-512, 312, 22, 19], // 48
  [-470, 309, 50, 45], // 49
  [-419, 292, 38, 43], // 50
  [-417, 319, 37, 29], // 51
  [-284, 316, 17, 50], // 52
  [-223, 317, 108, 43], // 53
  [-136, 293, 17, 34], // 54
  [29, 292, 44, 19], // 55
  [112, 289, 30, 25], // 56
  [154, 295, 35, 22], // 57
  [180, 312, 24, 30], // 58
  [249, 287, 30, 26], // 59
  [-483, 257, 33, 42], // 60
  [-418, 247, 29, 41], // 61
  [-308, 265, 33, 31], // 62
  [-4, 254, 73, 40], // 63
  [57, 260, 39, 34], // 64
  [103, 260, 46, 62], // 65
  [148, 259, 19, 37], // 66
  [216, 261, 60, 27], // 67
  [-487, 218, 27, 34], // 68
  [-308, 209, 20, 21], // 69
  [-250, 203, 45, 47], // 70
  [-212, 193, 22, 19], // 71
  [-170, 233, 47, 38], // 72
  [-74, 224, 19, 118], // 73
  [105, 219, 53, 38], // 74
  [159, 225, 35, 16], // 75
  [193, 228, 14, 22], // 76
  [194, 196, 14, 37], // 77
  [-513, 162, 22, 28], // 78
  [-477, 174, 39, 54], // 79
  [-241, 164, 20, 23], // 80
  [48, 189, 38, 60], // 81
  [245, 183, 45, 20], // 82
  [-445, 126, 22, 14], // 83
  [-382, 116, 26, 47], // 84
  [-341, 122, 44, 50], // 85
  [-251, 102, 39, 74], // 86
  [-78, 109, 25, 85], // 87
  [14, 137, 94, 32], // 88
  [124, 106, 17, 41], // 89
  [172, 112, 42, 39], // 90
  [232, 131, 59, 77], // 91
  [-477, 91, 34, 22], // 92
  [-349, 70, 14, 29], // 93
  [-109, 81, 36, 62], // 94
  [-29, 64, 22, 39], // 95
  [135, 55, 38, 56], // 96
  [237, 58, 27, 24], // 97
  [241, 91, 38, 25], // 98
  [-489, 32, 21, 69], // 99
  [-432, 13, 22, 25], // 100
  [-430, 37, 28, 28], // 101
  [-396, 20, 51, 48], // 102
  [-308, 8, 23, 15], // 103
  [-300, 34, 31, 32], // 104
  [-172, 19, 52, 34], // 105
  [-119, 16, 47, 35], // 106
  [-69, 16, 27, 31], // 107
  [88, 22, 32, 34], // 108
  [141, 8, 49, 19], // 109
  [240, 16, 33, 25], // 110
];

/**
 * The diagonal arterial: five bend points from the plan, 12 m wide, and a
 * deliberate bend at the fourth. The table asks for a smooth curve through the
 * points rather than a polyline, so the road is sampled from a Catmull-Rom
 * through them; the first leg runs at 0.43 and the second at 0.56.
 */
export const PLAN_ARTERIAL: ReadonlyArray<readonly [number, number]> = [
  [-424, 414],
  [-356, 385],
  [-281, 357],
  [-184, 314],
  [-49, 238],
];

export const ARTERIAL_WIDTH = 12;
