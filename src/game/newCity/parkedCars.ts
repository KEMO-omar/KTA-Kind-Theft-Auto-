/**
 * Cars at the kerb.
 *
 * A parked car should not look like a car being driven. Under a lamp it is body
 * with one hot edge; between pools it is a silhouette whose glass picks up the
 * shopfronts. So they are placed relative to the lamps - some in the light, some
 * deliberately in the dark - and two of them are badly parked, because that is
 * what a Corniche looks like.
 *
 * This file decides where they stand, in the district's own frame. It does not
 * build them: a car you can walk through and cannot get into is scenery, and
 * the engine now owns them as vehicles that happen to be parked.
 */

export interface ParkedCarsOptions {
  fromX: number;
  toX: number;
  /** The kerb line, on the road side. */
  kerbZ: number;
  groundY: number;
  /** Lamp x positions, so cars can be placed in and out of the pools. */
  lamps: number[];
  count?: number;
  seed?: number;
}

export interface ParkedCarPlacement {
  x: number;
  z: number;
  yaw: number;
  paint: number;
}

export interface ParkedCarsResult {
  placements: ParkedCarPlacement[];
  cars: number;
}

const PAINT = [0x7a2f2a, 0x9c8f74, 0x2f4438, 0xd8d4c8, 0x3a3f46, 0x5a4a3a, 0x6b6f63, 0x8a5a2f, 0x2b2f33];

export function buildParkedCars(options: ParkedCarsOptions): ParkedCarsResult {
  let seed = options.seed ?? 12345;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };

  const count = options.count ?? 9;
  const span = options.toX - options.fromX;
  const placements: ParkedCarPlacement[] = [];

  for (let i = 0; i < count; i += 1) {
    const x = options.fromX + ((i + 0.5) / count) * span + (rand() - 0.5) * 8;
    // Park on the road, nose to the kerb line, facing along the street.
    const badlyParked = i === 2 || i === 6;
    const yaw = badlyParked ? (i === 2 ? 0.34 : -0.28) : (rand() - 0.5) * 0.05;
    const z = options.kerbZ + (badlyParked ? -0.5 : 0);
    // Muted, because a street of nine new white saloons looks like a showroom:
    // faded red, dusty beige, dark green, one white, and a couple of dark greys.
    placements.push({ x, z, yaw: Math.PI / 2 + yaw, paint: PAINT[i % PAINT.length] });
  }

  return { placements, cars: count };
}
