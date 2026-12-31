/**
 * Twelve extra street vehicles for the district Corniche.
 *
 * Data only. Nothing here replaces anything: it is an additive list that sits
 * next to the existing traffic table, and the owner wires it by calling
 * createVehicle() once per row, the same way the existing rows are made. Their
 * twenty-four rows stay exactly as they are; with these twelve the set is 36.
 *
 * WHY
 * The player spawns at (-254, 28), on the east kerb of the district Corniche,
 * and the existing set has nothing on that street: the nearest moving vehicle
 * is 86.5 m away, so the road he is standing on is empty and nothing drives
 * past him. These twelve cover that street from z 226 down to z -196 on its
 * lane centres. It is the one street in the city long enough to hold a car for
 * thirty seconds: 900 m at x -260, where the old town's streets are 348 m end
 * to end and run out of asphalt inside 16 s at 11 m/s.
 *
 * WIRING - field names and order
 * The engine's signature is:
 *   createVehicle(id, kind, color, x, z, yaw, isTraffic, dir, brand)
 * Each row supplies every argument except isTraffic, which is true for street
 * traffic (the existing traffic rows pass true the same way):
 *   id     unique vehicle id, string
 *   kind   VehicleKind: 'hatch' | 'minibus' | 'tuktuk' | 'pickup' | 'taxi' |
 *          'suv' | 'muscle' | 'sports' | 'bike' | ...
 *   color  body colour, 0xRRGGBB
 *   x, z   world position in metres
 *   yaw    heading in radians, the engine's convention: +Z is 0, +X is PI/2
 *   dir    the legacy direction code the existing table carries:
 *          0 = +Z, 1 = +X, 2 = -Z, 3 = -X (it matches yaw in every row here)
 *   brand  brand-slot index, which also seeds the palette variation
 *
 * Lane placement: northbound cars sit at x -263.5 and southbound at -256.5,
 * the two lane centres of the 14 m carriageway at x -260. Every heading is
 * along the street, never at an angle, which is what keeps a car off the kerb
 * at birth.
 *
 * MEASURED in the running build with the existing 24 in place (36 total):
 * nearest moving vehicle to the spawn point 13.8 m, four within 60 m, eight
 * within 120 m; before this file the nearest was 86.5 m.
 *
 * Plain data: one row per vehicle, in the order createVehicle() takes its
 * arguments. Nothing here drives, decides or reads the world.
 */
import type { VehicleKind } from '../types/game';

export interface TrafficSpawn {
  id: string;
  kind: VehicleKind;
  /** Body colour, 0xRRGGBB. */
  color: number;
  /** World position in metres. */
  x: number;
  z: number;
  /** Heading in radians, the engine's convention: +Z is 0. */
  yaw: number;
  /** Legacy direction code the existing table carries: 0 +Z, 1 +X, 2 -Z, 3 -X. */
  dir: number;
  /** Brand-slot index, which also seeds the palette variation. */
  brand: number;
}

export const CORNICHE_SPAWNS: TrafficSpawn[] = [
  { id: 'district-0', kind: 'hatch', color: 0xef4444, x: -263.5, z: 38, yaw: 0, dir: 0, brand: 40 },
  { id: 'district-1', kind: 'minibus', color: 0x3b82f6, x: -256.5, z: -18, yaw: Math.PI, dir: 2, brand: 41 },
  { id: 'district-2', kind: 'hatch', color: 0x10b981, x: -263.5, z: -52, yaw: 0, dir: 0, brand: 42 },
  { id: 'district-3', kind: 'tuktuk', color: 0xeab308, x: -256.5, z: 84, yaw: Math.PI, dir: 2, brand: 43 },
  { id: 'district-4', kind: 'pickup', color: 0xa855f7, x: -263.5, z: 118, yaw: 0, dir: 0, brand: 44 },
  { id: 'district-5', kind: 'hatch', color: 0xf8fafc, x: -256.5, z: 4, yaw: Math.PI, dir: 2, brand: 45 },
  { id: 'district-6', kind: 'minibus', color: 0x64748b, x: -263.5, z: 140, yaw: 0, dir: 0, brand: 46 },
  { id: 'district-7', kind: 'taxi', color: 0xef4444, x: -256.5, z: 176, yaw: Math.PI, dir: 2, brand: 47 },
  { id: 'district-8', kind: 'tuktuk', color: 0x3b82f6, x: -263.5, z: -96, yaw: 0, dir: 0, brand: 48 },
  { id: 'district-9', kind: 'suv', color: 0x10b981, x: -256.5, z: -140, yaw: Math.PI, dir: 2, brand: 49 },
  { id: 'district-10', kind: 'hatch', color: 0xeab308, x: -263.5, z: -196, yaw: 0, dir: 0, brand: 50 },
  { id: 'district-11', kind: 'pickup', color: 0xa855f7, x: -256.5, z: 226, yaw: Math.PI, dir: 2, brand: 51 },
];
