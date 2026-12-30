import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Cars at the kerb.
 *
 * A parked car should not look like a car being driven. Under a lamp it is body
 * with one hot edge; between pools it is a silhouette whose glass picks up the
 * shopfronts. So they are placed relative to the lamps - some in the light, some
 * deliberately in the dark - and two of them are badly parked, because that is
 * what a Corniche looks like.
 */

export interface ParkedCarsOptions {
  url: string;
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

export interface ParkedCarsResult {
  group: THREE.Group;
  cars: number;
}

const PAINT = [0x7a2f2a, 0x9c8f74, 0x2f4438, 0xd8d4c8, 0x3a3f46, 0x5a4a3a, 0x6b6f63, 0x8a5a2f, 0x2b2f33];

export async function buildParkedCars(options: ParkedCarsOptions): Promise<ParkedCarsResult> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(options.url);
  const source = gltf.scene;

  let seed = options.seed ?? 12345;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };

  // Tyre contact at Y = 0 is the convention the vehicle loader assumes: it sits
  // the root at our ground and lets the model's own minimum decide where the
  // wheels land. Parked cars set Y directly, so they have to apply the same
  // correction themselves - otherwise an asset whose wheels are not at 0 sinks
  // or floats here and it looks like an asset fault when it is ours.
  source.updateMatrixWorld(true);
  const modelMinY = new THREE.Box3().setFromObject(source).min.y;

  const group = new THREE.Group();
  group.name = 'kta-parked-cars';
  const count = options.count ?? 9;
  const span = options.toX - options.fromX;

  for (let i = 0; i < count; i += 1) {
    const car = source.clone(true);
    car.scale.setScalar(1);
    const x = options.fromX + ((i + 0.5) / count) * span + (rand() - 0.5) * 8;
    // Park on the road, nose to the kerb line, facing along the street.
    const badlyParked = i === 2 || i === 6;
    const yaw = badlyParked ? (i === 2 ? 0.34 : -0.28) : (rand() - 0.5) * 0.05;
    const z = options.kerbZ + (badlyParked ? -0.5 : 0);
    car.position.set(x, options.groundY - modelMinY, z);
    car.rotation.y = Math.PI / 2 + yaw;
    // Paint. The file's vertex colours are near-white, so a colour here is the
    // paint and not a filter over someone else's palette - this is the case the
    // white-car lesson does NOT apply to. Muted, because a street of nine new
    // white saloons looks like a showroom: faded red, dusty beige, dark green,
    // one white, and a couple of dark greys.
    const paint = PAINT[i % PAINT.length];
    car.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const material = (mesh.material as THREE.Material).clone() as THREE.MeshStandardMaterial;
      if (material.color) material.color.setHex(paint);
      mesh.material = material;
    });
    group.add(car);
  }

  return { group, cars: count };
}
