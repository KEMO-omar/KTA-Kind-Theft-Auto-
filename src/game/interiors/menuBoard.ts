import * as THREE from 'three';

// GitHub Pages serves the app from /<repo>/, so asset paths carry the build base.
const BASE = import.meta.env.BASE_URL || '/';
const assetUrl = (p: string) => BASE.replace(/\/$/, '') + p;

/**
 * A lit menu board for a food interior.
 *
 * This is the one texture in the game that has to survive a player standing a
 * metre away and reading a price. The shared brand-asset loader caps every ad
 * at 512 px on its long side (textures.ts, MAX_EXTERNAL_TEX_DIM), which turns a
 * 864x1152 menu into 384x512 and smears the small type. This loader keeps the
 * source resolution, so the board is sharp where the player actually stops.
 *
 * Until the image lands, the face is a drawn board, not a blank plane: a white
 * rectangle on a wall reads as a missing texture, not a menu.
 */
export interface MenuBoardOpts {
  /** Path under the public folder, e.g. '/ads/aseelaMenu.jpg'. */
  imagePath: string;
  /** Board face size in metres. */
  width: number;
  height: number;
  /** Interior-local centre of the face. */
  x: number;
  y: number;
  z: number;
  /** Rotation about Y so the board faces into the room (+z face rotated by ry). */
  ry?: number;
  /** Warm light in front of the board; omit for a board on a lit wall. */
  light?: { color?: number; intensity?: number; distance?: number };
}

function makePlaceholderTexture(w: number, h: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#2a1c10');
  bg.addColorStop(1, '#1a1109');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#a9822f';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.fillStyle = '#e8c979';
  ctx.textAlign = 'center';
  ctx.font = `bold ${Math.round(w * 0.1)}px "Segoe UI", "Noto Sans Arabic", Arial, sans-serif`;
  ctx.fillText('قائمة الطعام', w / 2, h * 0.34);
  ctx.fillStyle = '#c8a86a';
  ctx.font = `${Math.round(w * 0.055)}px "Segoe UI", "Noto Sans Arabic", Arial, sans-serif`;
  for (let i = 0; i < 6; i += 1) {
    ctx.fillRect(w * 0.18, h * (0.46 + i * 0.08), w * 0.64, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Loads the menu at its own resolution, with mipmaps and anisotropy. */
function loadNativeTexture(imagePath: string, onReady: (tex: THREE.Texture) => void): void {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    if (!img.naturalWidth || !img.naturalHeight) return;
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    onReady(tex);
  };
  img.src = assetUrl(imagePath);
}

/** A soft warm wash on the plaster around the board, so the wall reads lit. */
function makeGlowTexture(): THREE.CanvasTexture {
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,206,140,0.55)');
  g.addColorStop(0.55, 'rgba(255,186,110,0.18)');
  g.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createMenuBoard(opts: MenuBoardOpts): THREE.Group {
  const { width, height } = opts;
  const g = new THREE.Group();
  g.position.set(opts.x, opts.y, opts.z);
  if (opts.ry) g.rotation.y = opts.ry;

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a2413, roughness: 0.55, metalness: 0.25 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xb08b3c, roughness: 0.32, metalness: 0.85 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe0a3 });

  // Frame and a brass lip, standing off the wall so the board reads as an object.
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.14, height + 0.14, 0.09), frameMat);
  frame.position.z = 0.045;
  const lip = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, height + 0.06, 0.03), trimMat);
  lip.position.z = 0.095;
  const faceMat = new THREE.MeshBasicMaterial({ map: makePlaceholderTexture(432, 576) });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMat);
  face.position.z = 0.115;

  // The strip that lights it, tucked under the frame's top edge.
  const lampBar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.05, 0.12), lampMat);
  lampBar.position.set(0, height / 2 + 0.1, 0.14);
  const shade = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.06, 0.2), frameMat);
  shade.position.set(0, height / 2 + 0.15, 0.1);

  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 1.55, height * 1.4),
    new THREE.MeshBasicMaterial({
      map: makeGlowTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.75,
    }),
  );
  glow.position.z = 0.01;

  g.add(glow, frame, lip, face, shade, lampBar);

  if (opts.light) {
    const light = new THREE.PointLight(opts.light.color ?? 0xffd9a0, opts.light.intensity ?? 5, opts.light.distance ?? 4, 2);
    light.position.set(0, height / 2 - 0.15, 0.75);
    g.add(light);
  }

  loadNativeTexture(opts.imagePath, (tex) => {
    const old = faceMat.map;
    faceMat.map = tex;
    faceMat.needsUpdate = true;
    old?.dispose();
  });

  return g;
}
