/**
 * The city's landmarks, in one place.
 *
 * Missions used to write their own copies of these numbers: mission 11 asked
 * the player to reach the tower roof at a hand-typed 32.8 while the map built
 * the roof from the block's height, and mission 12 started seven metres from
 * the ward it was supposed to be standing in. When a landmark moves, every copy
 * of it that is not here goes stale in silence and the objective stops being
 * reachable with no error anywhere.
 *
 * So: the map and the missions both read from this table. Nothing in here is a
 * guess — each point is copied from the geometry that builds it, with the line
 * it came from named. If the Corniche rebuild moves a landmark, this is the one
 * file that changes.
 */

export interface LandmarkPoint {
  x: number;
  z: number;
  /** Walkable elevation at this point. 0 is the street. */
  y: number;
}

export interface Landmark {
  id: string;
  name: { ar: string; en: string };
  /** The footprint centre the map builds the block around. */
  x: number;
  z: number;
  /** Built height of the block, before the roof pad. */
  height: number;
  /** Walkable roof elevation: `0.2 + height + 0.6`, the map's own formula. */
  roofY: number;
  points: Record<string, LandmarkPoint>;
}

/** The map's roof formula, written once so a roof and its pad cannot disagree. */
export function roofOf(height: number): number {
  return 0.2 + height + 0.6;
}

/**
 * Palm Tower — the campaign's last three missions. The block, the gate on the
 * approach, the recessed entrance in the west face, the service lift in the
 * yard behind the north face, the lobby it opens onto, and the rooftop pad.
 */
const PALM_TOWER_HEIGHT = 32;
const palmTower: Landmark = {
  id: 'palm-tower',
  name: { ar: 'برج النخيل', en: 'Palm Tower' },
  x: 290,
  z: -86,
  height: PALM_TOWER_HEIGHT,
  roofY: roofOf(PALM_TOWER_HEIGHT),
  points: {
    /** The barrier gate the Counsellor stands at (city.ts, towerGate). */
    gate: { x: 268, z: -86, y: 0.28 },
    /** The tower's own door in the west face (city.ts, the entry recess). */
    entrance: { x: 280.86, z: -86, y: 0.28 },
    /** The apron in front of the entrance, where mission 10's guards stand. */
    forecourt: { x: 279, z: -84, y: 0.28 },
    /** The service lift door in the yard behind the north face (TOWER_LIFT). */
    liftDoor: { x: 290, z: -98.9, y: 0.28 },
    /** The lobby the lift opens onto: the 6.2 x 6.4 landing slab at y 30. */
    liftLanding: { x: 290, z: -101.6, y: 30 },
    /** The rooftop helipad (city.ts, createRooftopHelipad on this block). */
    helipad: { x: 290, z: -86, y: roofOf(PALM_TOWER_HEIGHT) },
  },
};

/**
 * City Hospital — mission 12. The ward sits beside the hospital door, and the
 * corridor runs from the ward north to the hospital doors. The bed is where
 * the engine lays Aseela down.
 */
const hospital: Landmark = {
  id: 'city-hospital',
  name: { ar: 'مستشفى المدينة', en: 'City Hospital' },
  x: -84,
  z: 18,
  height: 6,
  roofY: roofOf(6),
  points: {
    /** The corridor floor between the ward and the hospital doors. */
    corridor: { x: -84, z: 22.6, y: 0.32 },
    /** The ward itself (city.ts, hospitalWard at -84, 0.2, 14.3). */
    ward: { x: -84, z: 14.3, y: 0.2 },
    /** Aseela's bed (engine.ts, spawnAseelaInWard). */
    bed: { x: -86.4, z: 14.85, y: 0.98 },
  },
};

/** The police HQ, where mission 9 opens: the office Tamer is standing in. */
const policeHq: Landmark = {
  id: 'police-hq',
  name: { ar: 'قسم الشرطة', en: 'Police HQ' },
  x: -28,
  z: 84,
  height: 6,
  roofY: roofOf(6),
  points: {
    /** The office floor where mission 9's three actors stand. */
    office: { x: -28.4, z: 78.2, y: 0.2 },
  },
};

/** The paper shop and the room behind it, where mission 9 ends. */
const paperShop: Landmark = {
  id: 'paper-shop',
  name: { ar: 'محل الورق', en: 'The paper shop' },
  x: -28,
  z: 76,
  height: 5,
  roofY: roofOf(5),
  points: {
    /** The back room Refa'i and Bilal argue in. */
    backRoom: { x: -28, z: 76.9, y: 0.2 },
  },
};

/** Aseela's café on the Corniche: the story's first marker. */
const cornicheCafe: Landmark = {
  id: 'corniche-cafe',
  name: { ar: 'كافيه الكورنيش', en: 'The Corniche Café' },
  // The café the story means. Chapter 1 drives the player to the one built on
  // the new corniche (engine.ts CORNICHE_CAFE, door -230,-15.6, arrival
  // -230,-12.4), so the landmark has to be that café and not the old-town one
  // at 76,-26. While it pointed at the old town, the prologue and mission 1 sat
  // 300 m from where chapter 1 leaves the player: the first thing the game
  // pointed at after the first chapter was a café he had already left.
  x: -230,
  z: -20,
  height: 4,
  roofY: roofOf(4),
  points: {
    // The apron in front of the door, the same point chapter 1's arrival fires
    // on, so the two cannot drift apart.
    front: { x: -230, z: -12.4, y: 0.2 },
  },
};

export const LANDMARKS = {
  palmTower,
  hospital,
  policeHq,
  paperShop,
  cornicheCafe,
} as const;

export type LandmarkId = keyof typeof LANDMARKS;

/** A named point, for a mission to read. Throws loudly if a name is wrong. */
export function pointOf<L extends LandmarkId>(
  landmark: L,
  point: keyof (typeof LANDMARKS)[L]['points'],
): LandmarkPoint {
  const entry = LANDMARKS[landmark].points[point as string];
  if (!entry) {
    throw new Error(`landmark ${landmark} has no point "${String(point)}"`);
  }
  return entry;
}
