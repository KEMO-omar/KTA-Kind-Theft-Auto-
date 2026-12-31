import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { VehicleRig } from './models';

/**
 * The kerbside cars, as vehicles.
 *
 * They used to be a static group: nine painted clones of the sedan dropped into
 * the new city's scene. Nothing could touch them - the player walked through
 * them, the ride prompt did not know they existed, and a car that looks parked
 * but cannot be entered reads as scenery, not as a car.
 *
 * So the same body is built as a VehicleRig instead, and the engine owns it as
 * a vehicle that happens to be parked. The look is the delivered GLB, unchanged:
 * one material, vertex colours near white, so the colour here is the paint.
 */

const BASE = import.meta.env.BASE_URL || '/';

export interface ParkedCarTemplate {
  scene: THREE.Group;
  /** Lowest point of the body, so a car can be sat on the ground it stands on. */
  minY: number;
  /** Cushion top from the sidecar's interior block, for the seat mounts. */
  seatTop: number;
}

let template: Promise<ParkedCarTemplate | null> | null = null;

/**
 * The body file.
 *
 * The vehicle animation pass renames the sedan to `sedan-1978.glb`; before that
 * pass lands the same bytes are in the tree as `sedan-1978 (2).glb`. Try the
 * canonical name first so this file needs no edit when the two meet.
 */
const SEDAN_FILES = ['sedan-1978', 'sedan-1978 (2)'];

export function loadParkedCarTemplate(): Promise<ParkedCarTemplate | null> {
  if (template) return template;
  template = (async () => {
    const loader = new GLTFLoader();
    for (const name of SEDAN_FILES) {
      try {
        const encoded = encodeURIComponent(name);
        const [gltf, sidecar] = await Promise.all([
          loader.loadAsync(`${BASE}models/vehicles/${encoded}.glb`),
          fetch(`${BASE}models/vehicles/${encoded}.json`)
            .then((res) => (res.ok ? (res.json() as Promise<{ interior?: { seatTopHeight?: number } }>) : null))
            .catch(() => null),
        ]);
        const scene = gltf.scene;
        scene.updateMatrixWorld(true);
        return {
          scene,
          minY: new THREE.Box3().setFromObject(scene).min.y,
          seatTop: sidecar?.interior?.seatTopHeight ?? 0.511,
        };
      } catch {
        // next candidate
      }
    }
    console.warn('[parked-cars] no sedan body in public/models/vehicles');
    return null;
  })();
  return template;
}

/**
 * One parked car's rig. No wheels to spin and no steering pivots: it is parked,
 * and the engine only ever drives these after it has been entered, at which
 * point it is a vehicle like any other.
 */
export function createParkedCarRig(tpl: ParkedCarTemplate, paint: number): VehicleRig {
  const group = new THREE.Group();
  const body = tpl.scene.clone(true);
  let painted = false;
  body.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const source = mesh.material as THREE.MeshStandardMaterial;
    if (!painted && source && source.isMeshStandardMaterial) {
      const material = source.clone();
      material.color.setHex(paint);
      mesh.material = material;
      painted = true;
    }
  });
  group.add(body);

  const bodyMat = new THREE.MeshPhysicalMaterial({ color: paint, roughness: 0.28, metalness: 0.4 });

  // The rig contract wants lamp materials; a parked car does not light them.
  const headlights = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 0.4 });
  const taillights = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 0.3 });

  const driverMount = new THREE.Group();
  driverMount.position.set(-0.36, tpl.seatTop, 0.14);
  const passengerMount = new THREE.Group();
  passengerMount.position.set(0.36, tpl.seatTop, 0.14);
  group.add(driverMount, passengerMount);

  return {
    group,
    wheels: [],
    frontSteerPivots: [],
    headlights,
    taillights,
    bodyMat,
    driverMount,
    passengerMount,
  };
}
