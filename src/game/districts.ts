import { CITY_PALETTE } from './palette';

/**
 * The five districts of the city, and what makes each one look like itself.
 *
 * The grid is one uniform network of roads, so the difference has to come from
 * what stands on the blocks: the wall colour a district builds in, how tall it
 * goes, and how much life is on its pavements.
 */
export type DistrictId = 'corniche' | 'downtown' | 'residential' | 'industrial' | 'island';

export interface District {
  id: DistrictId;
  /** Wall tints this district builds in, lightest first. */
  tints: number[];
  /** Ground-floor use, for signage and shop fronts. */
  groundFloor: 'cafe' | 'shop' | 'workshop' | 'warehouse' | 'villa';
  /** Pedestrians and moving cars visible at once, day. */
  pedestrians: [number, number];
  cars: [number, number];
}

export const DISTRICTS: Record<DistrictId, District> = {
  corniche: {
    id: 'corniche',
    tints: [CITY_PALETTE.offWhite, CITY_PALETTE.sand],
    groundFloor: 'cafe',
    pedestrians: [20, 25],
    cars: [8, 10],
  },
  downtown: {
    id: 'downtown',
    tints: [CITY_PALETTE.cement, CITY_PALETTE.brick],
    groundFloor: 'shop',
    pedestrians: [12, 18],
    cars: [4, 6],
  },
  residential: {
    id: 'residential',
    tints: [CITY_PALETTE.sand, CITY_PALETTE.ochre],
    groundFloor: 'workshop',
    pedestrians: [6, 10],
    cars: [2, 3],
  },
  industrial: {
    id: 'industrial',
    tints: [CITY_PALETTE.cement],
    groundFloor: 'warehouse',
    pedestrians: [2, 4],
    cars: [0, 1],
  },
  island: {
    id: 'island',
    tints: [CITY_PALETTE.offWhite],
    groundFloor: 'villa',
    pedestrians: [4, 8],
    cars: [2, 3],
  },
};

/**
 * Which district a world position belongs to. The sea is to the east (+x), the
 * port and warehouses to the south (-z), the palm island to the west (-x), and
 * the dense downtown sits on the middle of the map.
 */
export function districtAt(x: number, z: number): DistrictId {
  if (x >= 96) return 'corniche';
  if (x <= -120) return 'island';
  if (z <= -120) return 'industrial';
  if (Math.abs(x) <= 56 && Math.abs(z) <= 56) return 'downtown';
  return 'residential';
}

export const districtOf = (x: number, z: number): District => DISTRICTS[districtAt(x, z)];

/**
 * Height multiplier per district, applied to the block layout's base heights so
 * the skyline changes across the map instead of every block going as tall as the
 * one next to it: 3-5 storeys on the corniche, 4-6 downtown, 2-3 in the
 * residential streets, 1-2 in the port, towers only on the island.
 */
export const DISTRICT_HEIGHT_SCALE: Record<DistrictId, number> = {
  corniche: 0.4,
  downtown: 0.5,
  residential: 0.25,
  industrial: 0.18,
  island: 1.0,
};

/** Nothing in the city is shorter than a two-storey building. */
export const MIN_BUILDING_HEIGHT = 6.4;
