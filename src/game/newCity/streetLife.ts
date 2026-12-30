import * as THREE from 'three';

/**
 * People on the street, and cars at the kerb.
 *
 * A lit street with nobody on it reads as a film set, and Kareem noticed that
 * before he noticed the lighting. These are deliberately coarse - a body, a
 * head, two legs - because at gameplay distance a person is a silhouette with a
 * walk, and detail here would cost frames that the street needs elsewhere.
 *
 * Everything is instanced: three instanced meshes for the whole crowd, so the
 * crowd costs three draw calls no matter how many people stand in it.
 */

export interface StreetLifeOptions {
  /** The run of street to populate. */
  fromX: number;
  toX: number;
  /** Where people walk, on the water side. */
  promenadeNearZ: number;
  promenadeFarZ: number;
  /** The pavement in front of the buildings. */
  buildingPavementZ: number;
  groundY: number;
  /** Positions along the run where the lamps are. People gather under them. */
  lampX?: number[];
  count?: number;
  seed?: number;
}

export interface StreetLifeResult {
  group: THREE.Group;
  people: number;
}

export function buildStreetLife(options: StreetLifeOptions): StreetLifeResult {
  const count = options.count ?? 26;
  let seed = options.seed ?? 48271;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };

  const group = new THREE.Group();
  group.name = 'kta-street-life';

  const span = options.toX - options.fromX;
  const bodyGeo = new THREE.BoxGeometry(0.40, 0.92, 0.24);
  const headGeo = new THREE.SphereGeometry(0.115, 6, 5);
  const legGeo = new THREE.BoxGeometry(0.13, 0.80, 0.16);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, vertexColors: false });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x8a6a52, roughness: 0.9 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.95 });

  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const heads = new THREE.InstancedMesh(headGeo, headMat, count);
  const legs = new THREE.InstancedMesh(legGeo, legMat, count * 2);
  bodies.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);

  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const pos = new THREE.Vector3();
  const colour = new THREE.Color();
  // One step off black. Under a lamp pool the old palette read as people; on a
  // district street with eight lights over 261 buildings it read as holes cut in
  // the frame. This is not emissive - it is the same cloth under a weaker light.
  const palette = [0x46566a, 0x6b5444, 0x9a8c7c, 0x515d68, 0x7f6a79, 0xac9873, 0x474745, 0xbcb2a2];

  for (let i = 0; i < count; i += 1) {
    const onPromenade = rand() > 0.34;
    // A person under a lamp reads as a person at any ambient; a person standing
    // in the gap between two lamps needs the whole world brighter to be seen. So
    // most of the crowd stands within a lamp's reach.
    let x = options.fromX + rand() * span;
    const lamps = options.lampX;
    if (lamps && lamps.length && rand() < 0.68) {
      const pick = lamps[Math.floor(rand() * lamps.length)];
      x = pick + (rand() - 0.5) * 3.6;
    }
    const z = onPromenade
      ? options.promenadeNearZ + rand() * (options.promenadeFarZ - options.promenadeNearZ)
      : options.buildingPavementZ + rand() * 2.2;
    const height = 0.92 + rand() * 0.22; // a crowd is not one height
    const facing = rand() * Math.PI * 2;
    quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), facing);

    pos.set(x, options.groundY + 0.80 * height + 0.80 * height * 0.0 + 0.80, z);
    // body sits above the legs: legs 0.80 tall, body centred at 0.80 + 0.46
    pos.y = options.groundY + 0.80 + 0.46 * height;
    scale.set(1, height, 1);
    matrix.compose(pos, quat, scale);
    bodies.setMatrixAt(i, matrix);
    colour.setHex(palette[Math.floor(rand() * palette.length)]);
    bodies.setColorAt(i, colour);

    pos.y = options.groundY + 0.80 + 0.92 * height + 0.10;
    scale.set(1, 1, 1);
    matrix.compose(pos, quat, scale);
    heads.setMatrixAt(i, matrix);

    for (let leg = 0; leg < 2; leg += 1) {
      const side = leg === 0 ? -0.11 : 0.11;
      const stride = (rand() - 0.5) * 0.22;
      const offset = new THREE.Vector3(side, 0, stride).applyQuaternion(quat);
      pos.set(x + offset.x, options.groundY + 0.40 * height, z + offset.z);
      scale.set(1, height, 1);
      matrix.compose(pos, quat, scale);
      legs.setMatrixAt(i * 2 + leg, matrix);
    }
  }
  bodies.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  legs.instanceMatrix.needsUpdate = true;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;

  group.add(bodies, heads, legs);
  return { group, people: count };
}
