import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Lamp spill on the facades.
 *
 * A street lamp 6 m up and 12 m off the wall does not light the wall: the real
 * point light dies long before it gets there, and the facade reads as a flat
 * dark plane while the road under the lamp reads as lit. So each lamp paints a
 * soft warm patch on the wall in front of it - additive, fading upward and out,
 * with the wall left dark between lamps.
 *
 * This is deliberately not a wash: the darkness between the pools is what makes
 * the lit part read as light, and the patch carries the wall's own colour up
 * into the light instead of replacing it.
 */

export interface SpillBuilding {
  x: number;
  z: number;
  w: number;
  h: number;
  frontZ: number;
}

export interface SpillOptions {
  buildings: SpillBuilding[];
  lamps: THREE.Vector3[];
  /** How far past a building's own width a lamp still spills on it, metres. */
  reach?: number;
  /** Strength at the bottom of the patch. */
  strength?: number;
  /** How high the patch climbs, metres. */
  height?: number;
  /** How many lamps may paint one wall. Default 2. */
  perBuilding?: number;
}

export interface SpillResult {
  group: THREE.Group;
  patches: number;
  /** Patches that got a real point light behind them (nearest to the player). */
  lights: number;
}

const WARM = new THREE.Color(0xffb066);

function gradientQuadGeometry(width: number, height: number, strength: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height, 6, 6);
  const position = geometry.attributes.position;
  const colours = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i);
    // 1 at the bottom of the patch, 0 at the top, with a slight curve so the
    // light pools where the lamp throws it rather than fading linearly.
    const x = position.getX(i);
    const t = 1 - (y + height / 2) / height;
    // Horizontal falloff as well as vertical: without it the patch is a bright
    // rectangle pasted on the wall and the run reads as one continuous wash. The
    // wall has to stay dark at the edges of every pool.
    const across = 1 - Math.min(1, Math.abs(x) / (width / 2));
    const alpha = strength * Math.pow(Math.max(0, t), 1.6) * Math.pow(Math.max(0, across), 0.9);
    colours[i * 4] = WARM.r;
    colours[i * 4 + 1] = WARM.g;
    colours[i * 4 + 2] = WARM.b;
    colours[i * 4 + 3] = alpha;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 4));
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  return geometry;
}

export function buildFacadeSpill(options: SpillOptions): SpillResult {
  const group = new THREE.Group();
  group.name = 'kta-facade-spill';
  const reach = options.reach ?? 7;
  const strength = options.strength ?? 0.5;
  const height = options.height ?? 7.5;

  let patches = 0;
  const quads: THREE.BufferGeometry[] = [];
  const perBuilding = options.perBuilding ?? 2;
  for (const building of options.buildings) {
    const halfW = building.w / 2;
    // Only the nearest few lamps light a given wall. Without this cap a dense
    // district stacks every patch that can reach the building and the additive
    // blend saturates to white - which is what a downtown canyon looked like.
    const near = options.lamps
      .map((lamp) => ({ lamp, dx: lamp.x - building.x }))
      .filter((entry) => Math.abs(entry.dx) <= halfW + reach)
      .sort((a, b) => Math.abs(a.dx) - Math.abs(b.dx))
      .slice(0, perBuilding);
    for (const entry of near) {
      const lamp = entry.lamp;
      const dx = entry.dx;
      const patchWidth = 8.0;
      const patchHeight = Math.min(height, building.h - 1.5);
      const geometry = gradientQuadGeometry(patchWidth, patchHeight, strength);
      // Lamp further along the run reaches less far round the corner.
      const falloff = 1 - Math.min(1, Math.abs(dx) / (halfW + reach));
      const scale = 0.45 + 0.55 * falloff;
      const colours = geometry.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < colours.count; i += 1) {
        colours.setW(i, colours.getW(i) * scale);
      }
      // Sit the patch on the wall the player sees, 6 cm proud so it never
      // z-fights with the facade.
      geometry.translate(lamp.x, patchHeight / 2 + 0.9, building.frontZ + 0.06);
      quads.push(geometry);
      patches += 1;
    }
  }

  // One mesh for the whole district. Three thousand separate quads is three
  // thousand draw calls, which is how a lit street stops being playable.
  if (quads.length) {
    const merged = mergeGeometries(quads, false);
    quads.forEach((g) => g.dispose());
    if (merged) {
      const material = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(merged, material);
      mesh.renderOrder = 2;
      mesh.name = 'facade-spill';
      group.add(mesh);
    }
  }

  return { group, patches, lights: 0 };
}
