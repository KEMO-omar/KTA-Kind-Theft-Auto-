import { MODULE } from './layout';

/**
 * Old downtown.
 *
 * The Corniche is one street with a frontage; downtown is a grid. So it is
 * described as streets first and blocks second: the blocks are whatever is left
 * between two streets, and the buildings stand on their edges facing out. That
 * way a change to a street width moves the buildings with it instead of leaving
 * them standing in the road.
 *
 * The grid is deliberately not square. Cairo's old centre is a set of long
 * narrow blocks with a few wide streets cutting through, and a square grid reads
 * as a plan drawing rather than a city.
 */

export const DOWNTOWN = {
  /** Streets running north-south (constant X). */
  northSouth: [-120, -40, 40, 120, 200],
  /** Streets running east-west (constant Z). */
  eastWest: [-60, -130, -200],
  /** Carriageway width, metres. */
  streetWidth: 12,
  /** Footway between the carriageway and the building line. */
  footway: 3.4,
  /** Where the district starts and ends, metres. */
  z0: -240,
  z1: -20,
  x0: -140,
  x1: 280,
} as const;

export interface DowntownPlot {
  /** Centre of the footprint. */
  x: number;
  z: number;
  /** Frontage allotted to this plot, metres. A wider building must be fitted. */
  width: number;
  /** Facing, radians about Y: the building's front points this way. */
  rotation: number;
  /** Which street it fronts. */
  street: string;
}

/**
 * The plots, one row per block edge.
 *
 * A building is 12.6 or 16.6 m wide, so each edge is filled with as many as fit
 * and the remainder is left as a gap - which is what makes a block read as a
 * row of separate buildings rather than one extruded slab.
 */
export function downtownPlots(): DowntownPlot[] {
  const plots: DowntownPlot[] = [];
  const half = DOWNTOWN.streetWidth / 2;
  const offset = half + DOWNTOWN.footway;
  const widths = [12.6, 16.6, 8.6, 12.6, 16.6];

  const zLines = [...DOWNTOWN.eastWest, DOWNTOWN.z0, DOWNTOWN.z1].sort((a, b) => a - b);
  const xLines = [...DOWNTOWN.northSouth, DOWNTOWN.x0, DOWNTOWN.x1].sort((a, b) => a - b);

  let w = 0;
  const nextWidth = () => widths[w++ % widths.length];

  // Frontages along the north-south streets, both sides of each street.
  for (const streetX of DOWNTOWN.northSouth) {
    for (const side of [-1, 1]) {
      const x = streetX + side * offset;
      // The building's front (+Z) has to point at the street: a plot on the west
      // side of the street faces east, i.e. a quarter turn.
      const rotation = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      let z = DOWNTOWN.z0 + 6;
      while (z < DOWNTOWN.z1 - 6) {
        const width = nextWidth();
        plots.push({ x, z: z + width / 2, rotation, street: `ns:${streetX}`, width });
        z += width + 1.6;
      }
    }
  }

  // Frontages along the east-west streets.
  for (const streetZ of DOWNTOWN.eastWest) {
    for (const side of [-1, 1]) {
      const z = streetZ + side * offset;
      const rotation = side > 0 ? 0 : Math.PI;
      let x = DOWNTOWN.x0 + 6;
      while (x < DOWNTOWN.x1 - 6) {
        const width = nextWidth();
        plots.push({ x: x + width / 2, z, rotation, street: `ew:${streetZ}`, width });
        x += width + 1.6;
      }
    }
  }

  // Keep the plots out of the streets they cross.
  return plots.filter((p) => {
    for (const sx of DOWNTOWN.northSouth) {
      if (Math.abs(p.x - sx) < half + 1) return false;
    }
    for (const sz of DOWNTOWN.eastWest) {
      if (Math.abs(p.z - sz) < half + 1) return false;
    }
    return true;
  });
}

/** The carriageways, as rectangles, for the ground pass. */
export function downtownStreets(): Array<{ x: number; z: number; w: number; d: number }> {
  const out: Array<{ x: number; z: number; w: number; d: number }> = [];
  const spanZ = DOWNTOWN.z1 - DOWNTOWN.z0;
  const spanX = DOWNTOWN.x1 - DOWNTOWN.x0;
  for (const sx of DOWNTOWN.northSouth) {
    out.push({ x: sx, z: (DOWNTOWN.z0 + DOWNTOWN.z1) / 2, w: DOWNTOWN.streetWidth, d: spanZ });
  }
  for (const sz of DOWNTOWN.eastWest) {
    out.push({ x: (DOWNTOWN.x0 + DOWNTOWN.x1) / 2, z: sz, w: spanX, d: DOWNTOWN.streetWidth });
  }
  return out;
}

/** Lamp positions along every street, staggered on both kerbs. */
export function downtownLamps(): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  const spacing = MODULE.across * 6;
  const kerb = DOWNTOWN.streetWidth / 2 - 0.6;
  for (const sx of DOWNTOWN.northSouth) {
    for (let z = DOWNTOWN.z0; z <= DOWNTOWN.z1; z += spacing) {
      out.push({ x: sx - kerb, z });
      out.push({ x: sx + kerb, z: z + spacing / 2 });
    }
  }
  for (const sz of DOWNTOWN.eastWest) {
    for (let x = DOWNTOWN.x0; x <= DOWNTOWN.x1; x += spacing) {
      out.push({ x, z: sz - kerb });
      out.push({ x: x + spacing / 2, z: sz + kerb });
    }
  }
  return out;
}
