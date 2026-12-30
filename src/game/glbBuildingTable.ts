import * as THREE from 'three';
import { placeGlbBuilding, type GlbCollider, type GlbBuildingSpec } from './glbBuildings';

/**
 * The city's GLB building table.
 *
 * Buildings that arrive as files live here as data: a URL, where it stands, how
 * tall it is and which way it faces. Swapping a street over to external assets
 * is then an edit to this list, not a code change, and the block loop keeps
 * building whatever is not listed.
 *
 * Empty by design until the assets land. An empty table is a no-op.
 */
export interface GlbBuildingEntry extends GlbBuildingSpec {
  /** Optional label for the build log and for finding a building later. */
  name?: string;
}

export const GLB_BUILDINGS: GlbBuildingEntry[] = [];

export interface GlbBuildingLoadReport {
  name: string;
  url: string;
  width: number;
  depth: number;
  height: number;
  triangles: number;
  meshes: number;
}

/**
 * Place every building in the table. Call once, after the ground and roads
 * exist, so each building can sit on the surface under it.
 */
export async function applyGlbBuildings(
  scene: THREE.Scene,
  register: (collider: GlbCollider) => void,
): Promise<GlbBuildingLoadReport[]> {
  const reports: GlbBuildingLoadReport[] = [];
  for (const entry of GLB_BUILDINGS) {
    try {
      const placed = await placeGlbBuilding(entry, scene, register);
      reports.push({
        name: entry.name ?? entry.url,
        url: entry.url,
        width: placed.width,
        depth: placed.depth,
        height: placed.height,
        triangles: placed.triangles,
        meshes: placed.meshes,
      });
    } catch (err) {
      // A missing or broken file must not take the city down with it.
      console.warn('[glbBuildings] could not place', entry.url, err);
    }
  }
  return reports;
}
