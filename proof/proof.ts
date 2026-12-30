// Local render harness for the enterable interiors. Not part of the app build:
// it exists so a room can be looked at without driving the whole game.
import * as THREE from 'three';
import { createEnterableInteriorBuilding, POLICE_LOBBY_CLEAR_W } from '../src/game/models';
import { POLICE_COUNTER } from '../src/game/interiors/police';

const params = new URLSearchParams(location.search);
const view = params.get('view') ?? 'door';
const showStats = params.get('stats') !== '0';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);

// Same key lights the engine runs indoors: hemisphere fill + the sun.
scene.add(new THREE.HemisphereLight(0xfde68a, 0x1e293b, 0.78));
const sun = new THREE.DirectionalLight(0xffd7a3, 1.85);
sun.position.set(40, 70, 30);
scene.add(sun);

const kind = (params.get('kind') ?? 'police') as 'police' | 'cafe';

const interior = createEnterableInteriorBuilding({
  id: kind === 'cafe' ? 'aseela-cafe' : 'police-station',
  kind,
  ...(kind === 'police'
    ? {
        lobbyClearWidth: POLICE_LOBBY_CLEAR_W,
        counterZ: POLICE_COUNTER.z,
        counterWidth: POLICE_COUNTER.w,
        counterX: POLICE_COUNTER.x,
        vendorOffsetX: -1.9,
      }
    : {}),
  cx: 0,
  cz: 0,
  facing: 'south',
  name: kind === 'cafe'
    ? { en: "Aseela's Corniche Café", ar: 'كافيه ومطعم أصيلة على الكورنيش' }
    : { en: 'Metro Police Headquarters', ar: 'مقر قيادة شرطة المدينة المركزي' },
  roleTitle: { en: '5-Room HQ', ar: 'مقر ضخم' },
  signTitleAr: 'مقر قيادة شرطة المدينة المركزي',
  signSubAr: 'استقبال · زنازين · غرفة تحقيق · تسليح · كفالة',
  accentColor: 0x3b82f6,
  accentHex: '#60a5fa',
  bgHex: '#0f172a',
  wallColor: 0x475569,
  floorColor: 0x1e293b,
  options: [],
});
scene.add(interior.group);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.05, 200);
const views: Record<string, { pos: [number, number, number]; look: [number, number, number]; fov?: number }> = {
  door: { pos: [0, 1.95, 10.5], look: [0, 1.5, 1.0] },
  wide: { pos: [-4.6, 3.2, 10.2], look: [1.4, 1.1, 2.0] },
  wide2: { pos: [4.6, 3.2, 10.2], look: [-1.4, 1.1, 2.0] },
  mat: { pos: [0, 2.4, 11.4], look: [0, 0.2, 8.6] },
  counter: { pos: [0, 1.8, 2.8], look: [0, 1.45, -2.4] },
  left: { pos: [2.4, 2.1, 8.6], look: [-4.8, 1.1, 6.2] },
  cell: { pos: [1.4, 1.8, 8.4], look: [5.2, 1.4, 4.2] },
  cells: { pos: [6.2, 1.95, 1.4], look: [10.4, 1.1, 8.8] },
  cell1: { pos: [6.9, 1.85, 3.9], look: [6.9, 1.05, 10.5] },
  backoffice: { pos: [-4.2, 1.9, -1.2], look: [-4.2, 1.2, -9.5] },
  concept: { pos: [0.45, 1.55, 12.15], look: [0.45, 1.42, 2.6], fov: 44 },
  office: { pos: [-5.9, 1.85, 1.2], look: [-10.2, 1.1, 6.2] },
  armory: { pos: [-2.6, 2.0, 1.0], look: [-9.2, 1.1, -8.6] },
  interrogation: { pos: [2.6, 2.0, 1.0], look: [9.2, 1.1, -7.2] },
  signage: { pos: [0.2, 2.45, 6.6], look: [0.2, 2.35, 1.5], fov: 34 },
  cells2: { pos: [-1.9, 1.7, -3.0], look: [-8.0, 1.2, -3.0] },
  armory2: { pos: [1.6, 1.7, -2.2], look: [6.4, 1.3, -3.6] },
  interro2: { pos: [-4.4, 1.7, -5.6], look: [-9.6, 1.3, -7.6] },
  office2: { pos: [2.6, 1.65, -8.2], look: [6.0, 1.1, -6.4] },
  corr: { pos: [-1.4, 1.8, 1.9], look: [-1.4, 1.2, -10.6] },
  left2: { pos: [0.6, 1.8, 9.6], look: [-5.4, 1.1, 6.6] },
  cells3: { pos: [-6.6, 1.8, -1.45], look: [-3.5, 1.9, -1.85] },
  armory3: { pos: [3.2, 1.8, -2.0], look: [0.8, 1.9, -2.35] },
  office3: { pos: [4.5, 1.7, -7.1], look: [3.4, 2.3, -8.7] },
  left3: { pos: [-3.9, 1.7, 5.4], look: [-5.6, 1.2, 2.4] },
  exitv: { pos: [-1.9, 1.75, -4.6], look: [-2.0, 2.4, 1.2] },
  interro4: { pos: [-5.0, 1.6, -6.2], look: [-9.9, 1.6, -5.9] },
  plan: { pos: [0.01, 20.5, 0.01], look: [0, 0, 0] },
};
const cafeViews: Record<string, { pos: [number, number, number]; look: [number, number, number]; fov?: number }> = {
  door: { pos: [0, 1.75, 4.2], look: [0, 1.3, -2.4] },
  counter: { pos: [0, 1.6, 0.6], look: [0, 1.5, -3.6] },
  wide: { pos: [3.6, 2.6, 3.8], look: [-1.6, 1.0, -1.6] },
  wide2: { pos: [-3.6, 2.6, 3.8], look: [1.6, 1.0, -1.6] },
  bar: { pos: [2.2, 1.5, -0.4], look: [-2.4, 1.5, -3.4] },
  tables: { pos: [0.2, 1.6, 3.9], look: [-3.2, 0.9, 1.2] },
  mural: { pos: [0.6, 1.8, 2.4], look: [-5.2, 1.6, 1.4] },
};
const v = (kind === 'cafe' ? cafeViews : views)[view] ?? views.door;
camera.fov = v.fov ?? 58;
camera.updateProjectionMatrix();
camera.position.set(...v.pos);
camera.lookAt(new THREE.Vector3(...v.look));

// ---- stats: triangles and draw calls for the interior group alone
let tris = 0;
let meshes = 0;
interior.group.traverse((o) => {
  const m = o as THREE.Mesh;
  if (!m.isMesh || !m.geometry) return;
  meshes += 1;
  const geo = m.geometry as THREE.BufferGeometry;
  const count = geo.index ? geo.index.count : geo.attributes.position.count;
  tris += count / 3;
});
const statsEl = document.getElementById('stats')!;
statsEl.textContent = showStats
  ? `view=${view}  meshes=${meshes}  tris=${Math.round(tris)}`
  : '';

function loop() {
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();
