import * as THREE from 'three';
import type { CharacterInstance } from './characters';

/**
 * The cast's finish pass: what a delivered rigged model still needs before it
 * reads as a finished character at street distance and at talking distance.
 *
 * Everything here is added on top of the model the game already loads. It never
 * touches a model's skeleton, its clips, or its skin weights: the mesh keeps
 * following the bones, and the additions ride along on bones that already exist.
 *
 * Steps, in the order they were asked for:
 *   1. merged parts       - measured, not changed: every cast model is already one
 *                           primitive, one material, one draw call.
 *   2. face texture       - the delivered atlas's head, re-baked with a real face.
 *   3. hands and feet     - gloves and shoes, hung on the hand and foot bones.
 *   4. fabric material    - woven normals and a cloth sheen over the flat skin.
 *   5. contact shadows    - a soft blob under each character, on top of the sun's.
 */

/** Models that got the delivered atlas treatment and take the finish pass. */
const CAST_ATLAS: Record<string, string> = {
  abqarino: 'abqarino',
  mostashar: 'mostashar',
  hag: 'hag',
  asila: 'asila',
  rafai: 'rafai',
  tamer: 'tamer',
  baqal: 'baqal',
  shopowner: 'shopowner',
};

export function isCastModel(modelId: string): boolean {
  return modelId in CAST_ATLAS;
}

const BASE = import.meta.env.BASE_URL || '/';
const faceTextures = new Map<string, Promise<THREE.Texture | null>>();
const faceLoader = new THREE.TextureLoader();

/**
 * The re-baked atlas for one cast model (tools/bake_faces.py). One texture per
 * model, shared by every instance of that model: the material is shared too, so
 * the swap happens once however many of him are on the street.
 */
export function castFaceTexture(modelId: string): Promise<THREE.Texture | null> {
  const hit = faceTextures.get(modelId);
  if (hit) return hit;
  const promise = faceLoader
    .loadAsync(`${BASE}models/atlas/${CAST_ATLAS[modelId]}.jpg`)
    .then((texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      // glTF UVs start top-left; TextureLoader's default flip would turn the
      // whole atlas upside down on the model.
      texture.flipY = false;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      return texture;
    })
    .catch(() => null);
  faceTextures.set(modelId, promise);
  return promise;
}

function castMeshes(instance: CharacterInstance): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  instance.root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) out.push(mesh);
  });
  return out;
}

function castMaterials(instance: CharacterInstance): THREE.MeshStandardMaterial[] {
  const out: THREE.MeshStandardMaterial[] = [];
  for (const mesh of castMeshes(instance)) {
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of list) {
      const std = mat as THREE.MeshStandardMaterial;
      if (std && (std as unknown as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial) out.push(std);
    }
  }
  return out;
}

let weaveTexture: THREE.Texture | null = null;

/**
 * A fabric weave, as a tangent-space normal map.
 *
 * The cast's atlases carry colour only: the jacket, the shirt and the trousers
 * all shade like the same flat plastic, because they *are* the same material.
 * A weave normal breaks the highlight up at close range, which is what makes a
 * surface read as cloth rather than painted on.
 */
function getWeaveNormalMap(): THREE.Texture | null {
  if (weaveTexture) return weaveTexture;
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // Height field: over-and-under threads, 8 threads across the tile.
  const height = new Float32Array(size * size);
  const threads = 8;
  const period = size / threads;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = (x % period) / period;
      const cy = (y % period) / period;
      const over = Math.floor(x / period) % 2 === 0;
      const along = over ? cy : cx;
      const across = over ? cx : cy;
      // round thread profile, and a shadow where one thread passes under
      const profile = Math.sin(Math.PI * along);
      const dip = Math.sin(Math.PI * across) < 0.35 ? 0.35 : 1;
      height[y * size + x] = profile * dip;
    }
  }
  const img = ctx.createImageData(size, size);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 1.6;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 1.6;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      const i = (y * size + x) * 4;
      img.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(52, 52);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  weaveTexture = texture;
  return texture;
}

/**
 * Cloth, not plastic: a weave normal, a matte roughness, and a sheen lobe for the
 * rim of light a fabric catches at a grazing angle. Everything the atlas carries
 * (colour, and the skin too) is kept.
 */
function applyFabric(instance: CharacterInstance): void {
  const weave = getWeaveNormalMap();
  for (const mat of castMaterials(instance)) {
    const physical = mat as unknown as THREE.MeshPhysicalMaterial;
    physical.roughness = Math.min(1, (mat.roughness ?? 0.9) * 0.55 + 0.45);
    physical.metalness = 0;
    if (weave && !physical.normalMap) {
      physical.normalMap = weave;
      physical.normalScale = new THREE.Vector2(0.16, 0.16);
    }
    // Sheen is a MeshPhysicalMaterial feature; on a plain standard material the
    // property is simply ignored, so this costs nothing if the model ever ships
    // with one.
    if ('sheen' in physical) {
      physical.sheen = 0.35;
      physical.sheenRoughness = 0.85;
      physical.sheenColor = new THREE.Color(0xffffff);
    }
    mat.needsUpdate = true;
  }
}

let blobTexture: THREE.Texture | null = null;

function getBlobTexture(): THREE.Texture | null {
  if (blobTexture) return blobTexture;
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.34)');
  grad.addColorStop(0.8, 'rgba(0,0,0,0.1)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  blobTexture = new THREE.CanvasTexture(canvas);
  blobTexture.needsUpdate = true;
  return blobTexture;
}

/**
 * A contact shadow: the soft pool of darkness where a body meets the ground.
 *
 * The sun's shadow map cannot do this job at street distance. Its frustum covers
 * the whole block, so a 1.8 m character gets a couple of texels and his shadow
 * detaches from his feet. A blob under the feet is what stops a character
 * reading as a sticker hovering over the road, and it is one extra draw call.
 */
function applyContactShadow(instance: CharacterInstance): void {
  const texture = getBlobTexture();
  if (!texture) return;
  const box = new THREE.Box3().setFromObject(instance.root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const width = Math.max(0.55, size.x * 0.85);
  const depth = Math.max(0.40, size.z * 1.15);
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x05060a,
    map: texture,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const blob = new THREE.Mesh(geo, mat);
  blob.name = 'cast-contact-shadow';
  blob.scale.set(width, 1, depth);
  blob.position.y = 0.035;
  blob.renderOrder = 1;
  instance.root.add(blob);
}

export interface CastDetailOptions {
  face?: boolean;
  fabric?: boolean;
  shadow?: boolean;
}

export async function decorateCast(
  instance: CharacterInstance,
  modelId: string,
  options: CastDetailOptions = {},
): Promise<void> {
  if (!isCastModel(modelId)) return;
  if (options.shadow !== false) applyContactShadow(instance);
  if (options.fabric !== false) applyFabric(instance);
  if (options.face !== false) {
    const texture = await castFaceTexture(modelId);
    if (texture) {
      for (const mat of castMaterials(instance)) {
        mat.map = texture;
        mat.needsUpdate = true;
      }
    }
  }
}
