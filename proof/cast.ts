// Local render harness for the character cast. Not part of the app build: it
// exists so one character (or the whole lineup) can be looked at from a fixed
// camera, so two builds can be compared frame for frame.
//
//   /proof/cast.html?models=abqarino&view=face&pose=idle&detail=1
//
// Every camera is computed from the model's own bounding box or from a bone, so
// the same query renders the same framing whatever build answers it.
import * as THREE from 'three';
import { loadCharacterModel, createCharacterInstance } from '../src/game/characters';
import type { CharacterInstance } from '../src/game/characters';
import { decorateCast } from '../src/game/characterDetail';

const params = new URLSearchParams(location.search);
const view = params.get('view') ?? 'front';
const pose = params.get('pose') ?? 'idle';
const detail = params.get('detail') !== '0';
// Which finish steps to run: `steps=all` (default), `steps=none`, or a list such
// as `steps=shadow,fabric`.
const stepList = (params.get('steps') ?? 'all').split(',').map((s) => s.trim());
const wantStep = (name: string) => detail && (stepList.includes('all') || stepList.includes(name));
const models = (params.get('models') ?? 'abqarino,mostashar,hag,asila,rafai,tamer,baqal')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const showStats = params.get('stats') !== '0';
const yaw = Number(params.get('yaw') ?? '0');
const width = Number(params.get('w') ?? '0');
const shadows = params.get('shadows') !== '0';
const flat = params.get('flat') === '1';
const height = Number(params.get('h') ?? '0');

const W = width || window.innerWidth;
const H = height || window.innerHeight;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x141c24);

// The engine's own outdoor key: a warm hemisphere fill plus the low sun, so a
// frame here reads the way the street does.
const hemi = new THREE.HemisphereLight(0xfde68a, 0x1e293b, 0.78);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd7a3, 1.85);
sun.position.set(4.5, 7.5, 5.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 30;
sun.shadow.camera.left = -5;
sun.shadow.camera.right = 5;
sun.shadow.camera.top = 5;
sun.shadow.camera.bottom = -5;
sun.shadow.bias = -0.0002;
sun.shadow.radius = 3.5;
sun.shadow.normalBias = 0.018;
scene.add(sun);
scene.add(sun.target);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshStandardMaterial({ color: 0x6b6f72, roughness: 0.92, metalness: 0 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(30, W / H, 0.02, 200);

function boneOf(root: THREE.Object3D, ...names: string[]): THREE.Object3D | undefined {
  for (const name of names) {
    let hit: THREE.Object3D | undefined;
    root.traverse((o) => {
      if (hit) return;
      if (o.name === name) hit = o;
    });
    if (hit) return hit;
  }
  return undefined;
}

async function main() {
  const instances: CharacterInstance[] = [];
  for (const id of models) {
    const model = await loadCharacterModel(id as never);
    const instance = createCharacterInstance(model, model.height);
    instances.push(instance);
    scene.add(instance.root);
  }

  // Deterministic pose: a fixed number of fixed steps, so two builds land on
  // the same frame of the clip.
  const step = 1 / 60;
  const speed = pose === 'walk' ? 1.5 : pose === 'run' ? 5 : 0;
  for (const instance of instances) instance.setPose(pose as never);
  for (let i = 0; i < 40; i++) for (const instance of instances) instance.update(step, speed);

  if (detail) {
    await Promise.all(
      instances.map((instance, i) =>
        decorateCast(instance, models[i], {
          face: wantStep('face'),
          fabric: wantStep('fabric'),
          shadow: wantStep('shadow'),
        }),
      ),
    );
  }
  if (flat) {
    for (const instance of instances) {
      instance.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial | undefined;
        if (mat && mat.map) {
          mat.map = null;
          mat.color.set(0xffffff);
          mat.needsUpdate = true;
        }
      });
    }
  }

  for (const instance of instances) instance.root.rotation.y = yaw;

  scene.updateMatrixWorld(true);

  const boxes = instances.map((i) => new THREE.Box3().setFromObject(i.root));
  const target = new THREE.Vector3();

  if (view === 'lineup') {
    const spacing = 1.05;
    instances.forEach((instance, i) => {
      instance.root.position.x = (i - (instances.length - 1) / 2) * spacing;
    });
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3();
    instances.forEach((instance) => box.expandByObject(instance.root));
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const span = Math.max(size.x, size.y * (W / H));
    const dist = (span / 2) / Math.tan((camera.fov * Math.PI) / 360) * 1.12;
    camera.position.set(center.x, center.y + size.y * 0.06, center.z + dist);
    camera.lookAt(center.x, center.y, center.z);
    target.copy(center);
  } else {
    const box = boxes[0];
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const root = instances[0].root;
    const anchor = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    if (view === 'face') {
      const head = boneOf(root, 'head', 'Head', 'mixamorigHead');
      const p = head ? anchor(head) : new THREE.Vector3(0, size.y * 0.9, 0);
      target.set(p.x, p.y + 0.03, p.z);
      camera.position.set(p.x + 0.12, p.y + 0.06, p.z + 0.62);
      camera.lookAt(target);
    } else if (view === 'hands') {
      const hand = boneOf(root, 'hand_l', 'hand_r', 'Hand.L');
      const p = hand ? anchor(hand) : new THREE.Vector3(0, size.y * 0.45, 0);
      target.copy(p);
      camera.position.set(p.x + 0.18, p.y + 0.1, p.z + 0.42);
      camera.lookAt(target);
    } else if (view === 'feet') {
      const foot = boneOf(root, 'foot_l', 'ball_l', 'Foot.L');
      const p = foot ? anchor(foot) : new THREE.Vector3(0, 0.06, 0);
      target.set(p.x, p.y + 0.03, p.z);
      camera.position.set(p.x + 0.3, p.y + 0.26, p.z + 0.62);
      camera.lookAt(target);
    } else if (view === 'three') {
      const dist = (size.y / 2) / Math.tan((camera.fov * Math.PI) / 360) * 1.25;
      camera.position.set(dist * 0.62, center.y + size.y * 0.05, dist * 0.78);
      camera.lookAt(center.x, center.y, center.z);
      target.copy(center);
    } else if (view === 'back') {
      const dist = (size.y / 2) / Math.tan((camera.fov * Math.PI) / 360) * 1.15;
      camera.position.set(0, center.y + size.y * 0.05, center.z - dist);
      camera.lookAt(center.x, center.y, center.z);
      target.copy(center);
    } else {
      const dist = (size.y / 2) / Math.tan((camera.fov * Math.PI) / 360) * 1.15;
      camera.position.set(center.x, center.y + size.y * 0.05, center.z + dist);
      camera.lookAt(center.x, center.y, center.z);
      target.copy(center);
    }
  }

  sun.target.position.copy(target);
  sun.position.set(target.x + 4.5, target.y + 7.5, target.z + 5.5);

  renderer.render(scene, camera);

  const stats = document.getElementById('stats');
  if (stats) {
    if (!showStats) stats.style.display = 'none';
    else {
      const info = renderer.info.render;
      const maps = instances.map((instance) => {
        let src = 'none';
        instance.root.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          const img = m?.map?.image as HTMLImageElement | undefined;
          if (img?.src) src = img.src.split('/').slice(-1)[0];
        });
        return src;
      });
      stats.textContent = [
        `models ${models.join(' ')}`,
        `view ${view} pose ${pose} detail ${detail ? 1 : 0}`,
        `calls ${info.calls} tris ${info.triangles}`,
        `maps ${maps.join(' ')}`,
      ].join('\n');
    }
  }
  (window as unknown as { __ready: boolean }).__ready = true;
  document.title = 'ready';
}

void main();
