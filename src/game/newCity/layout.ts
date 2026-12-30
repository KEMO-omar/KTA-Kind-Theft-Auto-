/**
 * The new city's layout, as data.
 *
 * Nothing here builds geometry or touches the running map: it is the plan, in
 * metres, that the new map will be assembled from. Keeping it as data means the
 * zones can be measured, drawn and argued about before a single mesh exists, and
 * that the building slots line up with the asset kit instead of the kit being
 * squeezed into whatever shapes a builder happened to make.
 *
 * The kit is modular, so the grid comes first and everything is a whole number
 * of modules:
 *   - 4.0 m across (one shopfront, one bay)
 *   - 3.0 m deep (one room depth)
 *   - 3.05 m per storey
 *
 * Axes: +X runs east along the Corniche, +Z runs south toward the water. The
 * water is south of the Corniche; the city is north of it.
 */

export const MODULE = { across: 4.0, deep: 3.0, storey: 3.05 } as const;

export type ZoneId = 'corniche' | 'island' | 'downtown' | 'hara' | 'market' | 'cafe';

export interface ZoneRect {
  id: ZoneId;
  name: string;
  /** Centre of the zone, metres. */
  x: number;
  z: number;
  /** Extent, metres. */
  w: number;
  d: number;
}

/** Kit pieces, with the footprints the reference sheets imply. */
export const KIT = {
  block5: { w: 16.0, d: 12.0, h: 16.75 }, // ground 4.00 + 4 x 3.05 + 0.55 parapet
  block3: { w: 12.0, d: 9.0, h: 10.65 }, // ground 4.00 + 2 x 3.05 + 0.55 parapet
  narrow: { w: 8.0, d: 9.0, h: 10.65 }, // two bays: Hara frontage and Corniche infill
  stairCore: { w: 2.5, d: 3.0, h: 12.2 },
  shopfront: { w: 4.0, d: 0.6, h: 3.6 },
  wallGate: { w: 6.0, d: 0.35, h: 2.4 },
  railing: { w: 4.0, d: 0.2, h: 1.05 },
  lamp: { h: 4.6, arm: 1.3 },
  palm: { h: 7.0, canopy: 2.6 },
  minaret: { w: 3.0, d: 3.0, h: 17.0 },
} as const;

/** The Corniche: one straight run, road, promenade, seawall, water. */
export const CORNICHE = {
  /** Road centreline runs along X from west to east. */
  fromX: -450,
  toX: 450,
  roadCentreZ: 0,
  roadWidth: 14, // four 3.5 m lanes
  /** Promenade and seawall on the water side. */
  promenadeWidth: 12,
  /** Facade setback from the road edge, four modules. */
  setback: 16,
  /** Water starts at the seawall and runs this far out. */
  waterDepth: 220,
  /** Lamp spacing along the promenade, six modules. */
  lampSpacing: 24,
  /** Cafe sits at the east end, where the Corniche stops. */
  cafe: { x: 432, z: -10 },
} as const;

/** Derived lines of the Corniche, all in metres. */
export function cornicheLines() {
  const roadNorth = CORNICHE.roadCentreZ - CORNICHE.roadWidth / 2;
  const roadSouth = CORNICHE.roadCentreZ + CORNICHE.roadWidth / 2;
  const seawallZ = roadSouth + CORNICHE.promenadeWidth;
  const facadeZ = roadNorth - CORNICHE.setback;
  return {
    roadNorth,
    roadSouth,
    seawallZ,
    facadeZ,
    waterNearZ: seawallZ,
    waterFarZ: seawallZ + CORNICHE.waterDepth,
  };
}

export type SlotKind = 'block5' | 'block3' | 'narrow' | 'core';

export interface BuildingSlot {
  kind: SlotKind;
  /** Centre of the footprint. */
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Which way the front faces, in radians about Y. 0 faces +Z (the water). */
  rotation: number;
}

/**
 * Building slots along the Corniche frontage, on the module grid.
 *
 * A 16 m block, a 12 m block and a 2.5 m stair core all sit inside a 16 m
 * module run, so every slot starts on a multiple of four metres and the facade
 * is continuous. The pattern repeats every three modules: 5-storey, 3-storey,
 * 3-storey with a core between them, which is what makes a street read as a
 * street rather than a wall of one building.
 */
export function cornicheSlots(): BuildingSlot[] {
  const lines = cornicheLines();
  const slots: BuildingSlot[] = [];
  // The frontage is a continuous run: each piece is placed end to end and the
  // cursor advances by that piece's own width. Pieces are not one per module -
  // a 16 m block spans four modules, so a fixed stride would overlap them.
  // The rhythm repeats every 48 m: 16, 12, 8, 12. The 8 m infill is what stops
  // the street reading as one repeated block.
  const pattern: SlotKind[] = ['block5', 'block3', 'narrow', 'block3'];
  let cursor = CORNICHE.fromX;
  let i = 0;
  while (cursor < CORNICHE.toX) {
    const kind = pattern[i % pattern.length];
    const piece = kind === 'core' ? KIT.stairCore : KIT[kind];
    if (cursor + piece.w > CORNICHE.toX) break;
    slots.push({
      kind,
      x: cursor + piece.w / 2,
      z: lines.facadeZ + piece.d / 2,
      w: piece.w,
      d: piece.d,
      h: piece.h,
      rotation: 0,
    });
    cursor += piece.w;
    i += 1;
  }
  return slots;
}

/** Lamp positions along the promenade. */
export function cornicheLamps(): Array<{ x: number; z: number }> {
  const lines = cornicheLines();
  const out: Array<{ x: number; z: number }> = [];
  const z = lines.roadSouth + CORNICHE.promenadeWidth * 0.55;
  for (let x = CORNICHE.fromX; x <= CORNICHE.toX; x += CORNICHE.lampSpacing) out.push({ x, z });
  return out;
}

/**
 * The zones, in the fixed order of the labelled map. Sizes are the working
 * assumption from the reference sheets: the Hara's alleys are one module plus a
 * metre so they read as canyons, and the market's warehouses are tall enough to
 * dwarf a 1.8 m person.
 */
export const ZONES: ZoneRect[] = [
  { id: 'corniche', name: 'Corniche and water', x: 0, z: 0, w: 900, d: 60 },
  { id: 'island', name: 'Palm Island and the tower', x: 120, z: 380, w: 320, d: 180 },
  { id: 'downtown', name: 'Old downtown', x: -160, z: -260, w: 500, d: 400 },
  { id: 'hara', name: 'The Hara', x: 260, z: -240, w: 400, d: 300 },
  { id: 'market', name: 'Beni Suef traders agency', x: -120, z: -640, w: 400, d: 350 },
  { id: 'cafe', name: 'Asila cafe', x: CORNICHE.cafe.x, z: CORNICHE.cafe.z, w: 40, d: 30 },
];

/** The iron bridge from the Corniche across to Palm Island. */
export const BRIDGE = {
  from: { x: 120, z: cornicheLines().seawallZ },
  to: { x: 120, z: 380 - 90 },
  deckWidth: 9,
  clearance: 9,
} as const;

/** Alley width in the Hara: one module plus a metre, as the sheets imply. */
export const HARA_ALLEY = MODULE.across + 1;

/**
 * The east end of the Corniche.
 *
 * A street that runs straight to the horizon dies into fog, and the eye goes
 * straight to that hole. So the run closes on a cross-block: three buildings
 * standing across the road at right angles to the frontage, the middle one
 * wider than the road, leaving the carriageway to turn rather than end. It is
 * placed at the point where the fog has already eaten most of the detail, so it
 * reads as the next corner of the city and not as a wall.
 */
export const CORNICHE_TERMINUS = {
  /** Where the cross-street meets the Corniche, metres along X. */
  x: 150,
  /**
   * A road that runs 900 m and stops at a block reads as a dead end from a long
   * way off, and the player will drive straight at it. So the Corniche does not
   * tee: it meets a cross-street that runs north into downtown and south toward
   * the island bridge. The cross-street is what closes the vista, not a wall.
   */
  crossStreet: { width: 12, fromZ: -60, toZ: cornicheLines().seawallZ },
  /** The plots either side of the cross-street, in Z from the road centre. */
  plots: [
    { z: -14, kind: 'block5' as Exclude<SlotKind, 'core'> },
    { z: 16, kind: 'block5' as Exclude<SlotKind, 'core'> },
    { z: 30, kind: 'block5' as Exclude<SlotKind, 'core'> },
  ],
} as const;

/** Slots for the terminus, rotated a quarter turn so they face down the street. */
export function cornicheTerminusSlots(): BuildingSlot[] {
  return CORNICHE_TERMINUS.plots.map((plot) => {
    const piece = KIT[plot.kind];
    return {
      kind: plot.kind,
      x: CORNICHE_TERMINUS.x,
      z: plot.z,
      // The plot is turned: its width now runs along Z and its depth along X.
      w: piece.d,
      d: piece.w,
      h: piece.h,
      rotation: Math.PI / 2,
    };
  });
}
