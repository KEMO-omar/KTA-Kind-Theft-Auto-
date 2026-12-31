// The shop counter, before and after the vendor gets a real body.
// /proof/vendor.html?detail=0|1&kind=cafe|police
import * as THREE from 'three';
import { createEnterableInteriorBuilding } from '../src/game/models';
import { loadCharacterModel, createCharacterInstance, attachInstanceToRig } from '../src/game/characters';
import { decorateCast } from '../src/game/characterDetail';

const params = new URLSearchParams(location.search);
const detail = params.get('detail') === '1';
const kind = (params.get('kind') ?? 'cafe') as 'cafe' | 'police';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);
scene.add(new THREE.HemisphereLight(0xfde68a, 0x1e293b, 0.78));
const sun = new THREE.DirectionalLight(0xffd7a3, 1.85);
sun.position.set(6, 9, 8);
scene.add(sun);
const fill = new THREE.PointLight(0xfff0d0, 40, 18, 2);
fill.position.set(0, 3, 3);
scene.add(fill);

const interior = createEnterableInteriorBuilding({
  id: kind === 'cafe' ? 'aseela-cafe' : 'police-station',
  kind,
  cx: 0,
  cz: 0,
  facing: 'south',
  name: { en: 'Counter', ar: 'كاونتر' },
  roleTitle: { en: 'Counter', ar: 'كاونتر' },
  signTitleAr: 'كاونتر',
  signSubAr: 'كاونتر',
  accentColor: 0xec4899,
  accentHex: '#f472b6',
  bgHex: '#0f172a',
  wallColor: 0x334155,
  floorColor: 0x78350f,
  options: [{ id: 'one', label: { en: 'One', ar: 'واحد' }, cost: 10, effectLabel: { en: '+1', ar: '+1' } }],
});
scene.add(interior.group);

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.05, 120);

async function main() {
  const rig = interior.vendorRig;
  if (rig && detail) {
    const model = await loadCharacterModel('shopowner');
    const instance = createCharacterInstance(model, 1.72);
    attachInstanceToRig(rig.group, instance, rig.weaponMount);
    await decorateCast(instance, 'shopowner');
    // one idle frame so the pose is the delivered idle, not the bind pose
    for (let i = 0; i < 40; i++) instance.update(1 / 60, 0);
  }
  scene.updateMatrixWorld(true);
  const focus = new THREE.Vector3();
  if (rig) rig.group.getWorldPosition(focus); else focus.set(0, 1.1, 0);
  camera.position.set(focus.x + 1.4, focus.y + 1.55, focus.z + 3.6);
  camera.lookAt(focus.x, focus.y + 0.55, focus.z);
  renderer.render(scene, camera);
  const el = document.getElementById('stats');
  if (el) el.textContent = `vendor ${detail ? 'model' : 'primitive'} kind ${kind} calls ${renderer.info.render.calls} tris ${renderer.info.render.triangles}`;
  (window as unknown as { __ready: boolean }).__ready = true;
  document.title = 'ready';
}
void main();
