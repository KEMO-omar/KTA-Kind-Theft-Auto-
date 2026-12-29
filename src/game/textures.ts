import * as THREE from 'three';
import { fbm2, makeRng, ridgedNoise2, valueNoise2 } from './noise';

export type BrandAssetKey =
  | 'bannerSquare'
  | 'ogBanner'
  | 'poster1'
  | 'poster2'
  | 'eidBanner'
  | 'festiveBanner'
  | 'logoA'
  | 'logoE'
  | 'alarabiyaAd'
  | 'rowadAd'
  | 'fbBanner1'
  | 'amazonPoster'
  | 'sisiPortrait'
  | 'fbBanner2';

export interface BrandAssetSlot {
  key: BrandAssetKey;
  texture: THREE.Texture;
  aspect: number;
  isTransparent: boolean;
  onAspectReady: Array<(actualAspect: number) => void>;
}

export interface CityTextures {
  roadH: THREE.CanvasTexture;
  roadV: THREE.CanvasTexture;
  intersection: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  houseWall: THREE.CanvasTexture;
  egyptFlag: THREE.CanvasTexture;
  billboards: THREE.CanvasTexture[];
  facades: Array<{
    map: THREE.CanvasTexture;
    emissiveMap: THREE.CanvasTexture;
    normalMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  }>;
  roadHNormal: THREE.CanvasTexture;
  roadVNormal: THREE.CanvasTexture;
  intersectionNormal: THREE.CanvasTexture;
  sidewalkNormal: THREE.CanvasTexture;
  grassNormal: THREE.CanvasTexture;
  sandNormal: THREE.CanvasTexture;
  waterNormalA: THREE.CanvasTexture;
  waterNormalB: THREE.CanvasTexture;
  grassTuft: THREE.CanvasTexture;
  paintDecal: THREE.CanvasTexture;
  lanePaint: THREE.CanvasTexture;
  windowLit: THREE.CanvasTexture;
  windowDark: THREE.CanvasTexture;
  walls: Array<{ map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture }>;
  roadHRough: THREE.CanvasTexture;
  roadVRough: THREE.CanvasTexture;
  intersectionRough: THREE.CanvasTexture;
  sidewalkRough: THREE.CanvasTexture;
  brandAssets: Record<BrandAssetKey, BrandAssetSlot>;
  dispose: () => void;
}

const MAX_EXTERNAL_TEX_DIM = 512;

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor = true,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}


/** Clone a texture with a different tiling without re-uploading the image. */
export function withRepeat(tex: THREE.CanvasTexture, repeatX: number, repeatY: number): THREE.CanvasTexture {
  const clone = tex.clone();
  clone.needsUpdate = true;
  clone.wrapS = THREE.RepeatWrapping;
  clone.wrapT = THREE.RepeatWrapping;
  clone.repeat.set(repeatX, repeatY);
  return clone;
}

/** Per-pixel luminance of a canvas, 0..1. */
function luminanceOf(canvas: HTMLCanvasElement): Float32Array {
  const ctx = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  const data = ctx.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    out[i] = (data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114) / 255;
  }
  return out;
}

/**
 * Convert a colour canvas into a tangent-space normal map by treating luminance
 * as height and running a Sobel filter. This is what turns the flat painted
 * road / brick / sand canvases into surfaces that catch the light.
 */
export function normalMapFromCanvas(
  canvas: HTMLCanvasElement,
  strength = 2.2,
  size = 0,
): HTMLCanvasElement {
  const w = size || canvas.width;
  const h = size || canvas.height;
  const lum = luminanceOf(canvas);
  const sw = canvas.width;
  const sh = canvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  const img = ctx.createImageData(w, h);

  const at = (x: number, y: number) => lum[((y + sh) % sh) * sw + ((x + sw) % sw)];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.floor((x / w) * sw);
      const sy = Math.floor((y / h) * sh);
      const dx =
        at(sx - 1, sy - 1) + 2 * at(sx - 1, sy) + at(sx - 1, sy + 1) -
        (at(sx + 1, sy - 1) + 2 * at(sx + 1, sy) + at(sx + 1, sy + 1));
      const dy =
        at(sx - 1, sy - 1) + 2 * at(sx, sy - 1) + at(sx + 1, sy - 1) -
        (at(sx - 1, sy + 1) + 2 * at(sx, sy + 1) + at(sx + 1, sy + 1));
      let nx = dx * strength;
      let ny = dy * strength;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      const idx = (y * w + x) * 4;
      img.data[idx] = (nx * 0.5 + 0.5) * 255;
      img.data[idx + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[idx + 2] = (nz / len * 0.5 + 0.5) * 255;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/** Roughness painted from luminance: dark grime reads rougher than paint. */
function roughnessFromCanvas(canvas: HTMLCanvasElement, min = 0.45, max = 0.95): HTMLCanvasElement {
  const w = canvas.width;
  const h = canvas.height;
  const lum = luminanceOf(canvas);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = min + (1 - lum[i]) * (max - min);
    const c = Math.round(v * 255);
    img.data[i * 4] = c;
    img.data[i * 4 + 1] = c;
    img.data[i * 4 + 2] = c;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/** Seamless ridged-noise normal map for the sea surface. */
function makeWaterNormalCanvas(seed: number): HTMLCanvasElement {
  const size = 256;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Sample noise on a torus so the tile is seamless.
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const nx = Math.cos(u) * 2.4 + seed;
      const ny = Math.sin(u) * 2.4;
      const nz = Math.cos(v) * 2.4;
      const nw = Math.sin(v) * 2.4;
      const a = fbm2(nx + nz * 0.5, ny + nw * 0.5, 3);
      const b = ridgedNoise2(nx * 1.7 + nz * 0.3, ny * 1.7 + nw * 0.3, 3);
      height[y * size + x] = a * 0.45 + b * 0.55;
    }
  }
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const ctx = out.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const strength = 3.4;
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const len = Math.hypot(dx, dy, 1) || 1;
      const idx = (y * size + x) * 4;
      img.data[idx] = ((dx / len) * 0.5 + 0.5) * 255;
      img.data[idx + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[idx + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/** Alpha-tested grass blade tuft used by the instanced ground detail. */
function makeGrassTuftCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 26; i++) {
    const baseX = 16 + (i / 25) * 96;
    const lean = (valueNoise2(i * 3.1, 1.7) - 0.5) * 46;
    const hgt = 62 + valueNoise2(i * 1.7, 5.2) * 58;
    const g = 88 + Math.floor(valueNoise2(i * 2.3, 9.1) * 70);
    ctx.strokeStyle = `rgb(${Math.floor(g * 0.55)}, ${g}, ${Math.floor(g * 0.5)})`;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(baseX, 128);
    ctx.quadraticCurveTo(baseX + lean * 0.4, 128 - hgt * 0.55, baseX + lean, 128 - hgt);
    ctx.stroke();
  }
  return c;
}

/** White road paint with worn edges, used for crosswalk decals. */
function makePaintDecalCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 64, 128);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 260; i++) {
    const a = valueNoise2(i * 1.3, 4.4);
    if (a > 0.55) continue;
    ctx.fillStyle = `rgba(0,0,0,${0.25 + a})`;
    ctx.fillRect(valueNoise2(i, 2.2) * 64, valueNoise2(i, 7.7) * 128, 3 + a * 7, 3 + a * 9);
  }
  return c;
}

/** Grime, streaks and edge wear baked into a facade so buildings read as old. */
function addFacadeWear(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  // Vertical rain streaks.
  for (let i = 0; i < 90; i++) {
    const x = valueNoise2(i * 2.7, 3.3) * w;
    const len = 30 + valueNoise2(i * 1.9, 6.1) * h * 0.7;
    const a = 0.03 + valueNoise2(i * 4.1, 8.2) * 0.07;
    const grad = ctx.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0, `rgba(8,10,14,${a})`);
    grad.addColorStop(1, 'rgba(8,10,14,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, valueNoise2(i, 1.1) * h * 0.4, 2 + valueNoise2(i, 2.2) * 5, len);
  }
  // Dirt at the base of the wall.
  const base = ctx.createLinearGradient(0, h * 0.72, 0, h);
  base.addColorStop(0, 'rgba(6,8,10,0)');
  base.addColorStop(1, 'rgba(6,8,10,0.45)');
  ctx.fillStyle = base;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);
  // Worn, lighter edges (paint chipping off the corners).
  const edge = ctx.createLinearGradient(0, 0, w * 0.14, 0);
  edge.addColorStop(0, 'rgba(255,255,255,0.10)');
  edge.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w * 0.14, h);
  const edge2 = ctx.createLinearGradient(w, 0, w * 0.86, 0);
  edge2.addColorStop(0, 'rgba(255,255,255,0.10)');
  edge2.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = edge2;
  ctx.fillRect(w * 0.86, 0, w * 0.14, h);
  ctx.restore();
}

function drawCrack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  angle: number,
  width: number,
  depth: number,
  rng: () => number,
) {
  let cx = x;
  let cy = y;
  let a = angle;
  const steps = Math.max(3, Math.floor(len / 9));
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  for (let i = 0; i < steps; i++) {
    a += (rng() - 0.5) * 0.9;
    cx += Math.cos(a) * 9;
    cy += Math.sin(a) * 9;
    ctx.lineTo(cx, cy);
  }
  ctx.strokeStyle = `rgba(9, 10, 13, ${0.35 + rng() * 0.35})`;
  ctx.lineWidth = width;
  ctx.stroke();
  if (depth > 0) {
    for (let b = 0; b < 2; b++) {
      drawCrack(ctx, cx - Math.cos(a) * len * 0.35, cy - Math.sin(a) * len * 0.35, len * 0.5, a + (rng() - 0.5) * 2.2, width * 0.7, depth - 1, rng);
    }
  }
}

function makeRoadCanvas(vertical: boolean): HTMLCanvasElement {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(vertical ? 4242 : 9191);

  // Base asphalt with large tonal blotches (old and fresh paving).
  ctx.fillStyle = '#23262d';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) {
    const w = 60 + rng() * 220;
    const h = 40 + rng() * 180;
    const v = 26 + rng() * 16;
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},${0.25 + rng() * 0.3})`;
    ctx.fillRect(rng() * size, rng() * size, w, h);
  }

  // Aggregate speckle.
  for (let i = 0; i < 5200; i++) {
    const v = 30 + Math.floor(rng() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    const s2 = rng() > 0.85 ? 2.4 : 1.4;
    ctx.fillRect(rng() * size, rng() * size, s2, s2);
  }

  // Repair patches: rectangles of newer, darker asphalt with a tar border.
  for (let i = 0; i < 4; i++) {
    const w = 60 + rng() * 130;
    const h = 50 + rng() * 110;
    const x = rng() * (size - w);
    const y = rng() * (size - h);
    ctx.fillStyle = `rgba(${16 + rng() * 8}, ${17 + rng() * 8}, ${20 + rng() * 8}, 0.85)`;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(10, 10, 12, 0.75)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    for (let k = 0; k < 90; k++) {
      const v = 22 + Math.floor(rng() * 20);
      ctx.fillStyle = `rgb(${v},${v},${v + 3})`;
      ctx.fillRect(x + rng() * w, y + rng() * h, 1.6, 1.6);
    }
  }

  // Tar seams: long wavy snakes of sealant.
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    let x = rng() * size;
    let y = 0;
    ctx.moveTo(x, y);
    while (y < size) {
      y += 18;
      x += (rng() - 0.5) * 26;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(8, 8, 10, 0.55)';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }

  // Cracks.
  for (let i = 0; i < 9; i++) {
    drawCrack(ctx, rng() * size, rng() * size, 60 + rng() * 130, rng() * Math.PI * 2, 1.6 + rng(), 2, rng);
  }

  // Grime over everything so nothing looks freshly painted.
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(12, 13, 16, ${0.05 + rng() * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(rng() * size, rng() * size, 20 + rng() * 70, 10 + rng() * 40, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  return c;
}

function makeIntersectionCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(3131);
  ctx.fillStyle = '#23262f';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = 30 + Math.floor(rng() * 30);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(rng() * 256, rng() * 256, 1.6, 1.6);
  }
  return c;
}

/** Window: dark frame, glass with a soft sky gradient and a mullion cross. */
function makeWindowCanvas(lit: boolean): HTMLCanvasElement {
  const w = 64;
  const h = 96;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2a2622';
  ctx.fillRect(0, 0, w, h);
  const glass = ctx.createLinearGradient(0, 0, 0, h);
  if (lit) {
    glass.addColorStop(0, '#fff3d0');
    glass.addColorStop(0.55, '#ffd89a');
    glass.addColorStop(1, '#c98b4a');
  } else {
    glass.addColorStop(0, '#5b7387');
    glass.addColorStop(0.45, '#2c3a48');
    glass.addColorStop(1, '#131a22');
  }
  ctx.fillStyle = glass;
  ctx.fillRect(5, 5, w - 10, h - 10);
  ctx.fillStyle = '#2a2622';
  ctx.fillRect(w / 2 - 1.5, 5, 3, h - 10);
  ctx.fillRect(5, h * 0.42, w - 10, 3);
  // Sill highlight.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(4, h - 6, w - 8, 2);
  return c;
}

/** Lane paint: white road marking with the paint scrubbed away in places. */
function makeLanePaintCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(5150);
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, 0, 64, 128);
  // Edges of real lane paint crumble first: chip the two long borders so the
  // line never has a razor-straight silhouette.
  ctx.globalCompositeOperation = 'destination-out';
  for (let y = 0; y < 128; y += 2) {
    const l = 1 + rng() * 4;
    const r = 1 + rng() * 4;
    ctx.fillStyle = `rgba(0,0,0,${0.55 + rng() * 0.45})`;
    ctx.fillRect(0, y, l, 2);
    ctx.fillRect(64 - r, y, r, 2);
  }
  // Chunks bitten out of the line and general scuffing.
  for (let i = 0; i < 220; i++) {
    const r = 1 + rng() * 6;
    ctx.fillStyle = `rgba(0,0,0,${0.2 + rng() * 0.8})`;
    ctx.beginPath();
    ctx.arc(rng() * 64, rng() * 128, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  // Tyre grime and old patch shadow on top.
  for (let i = 0; i < 34; i++) {
    ctx.fillStyle = `rgba(30,30,34,${0.05 + rng() * 0.14})`;
    ctx.fillRect(rng() * 64, rng() * 128, 2 + rng() * 8, 2 + rng() * 26);
  }
  return c;
}

function makeSidewalkCanvas(): HTMLCanvasElement {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(777);
  const slab = size / 4;

  // Concrete slabs, each with its own tone.
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = 124 + Math.floor(rng() * 26);
      ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
      ctx.fillRect(x * slab, y * slab, slab, slab);
      for (let i = 0; i < 220; i++) {
        const g = v - 12 + Math.floor(rng() * 26);
        ctx.fillStyle = `rgba(${g},${g + 2},${g + 5},0.7)`;
        ctx.fillRect(x * slab + rng() * slab, y * slab + rng() * slab, 1.6, 1.6);
      }
    }
  }

  // Deep joints between slabs (they catch the light through the normal map).
  ctx.strokeStyle = 'rgba(52, 56, 64, 0.9)';
  ctx.lineWidth = 4;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * slab, 0);
    ctx.lineTo(i * slab, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * slab);
    ctx.lineTo(size, i * slab);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(196, 200, 206, 0.35)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * slab + 2.5, 0);
    ctx.lineTo(i * slab + 2.5, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * slab + 2.5);
    ctx.lineTo(size, i * slab + 2.5);
    ctx.stroke();
  }

  // Stains, gum, and the odd crack.
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(40, 40, 44, ${0.05 + rng() * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(rng() * size, rng() * size, 6 + rng() * 26, 4 + rng() * 18, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 5; i++) {
    drawCrack(ctx, rng() * size, rng() * size, 40 + rng() * 70, rng() * Math.PI * 2, 1.2, 1, rng);
  }
  return c;
}

function makeGrassCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Base: mown turf, mid green with a slight yellow cast.
  ctx.fillStyle = '#4a6b3a';
  ctx.fillRect(0, 0, 256, 256);
  // Broad tonal patches so the lawn is not one flat colour.
  for (let i = 0; i < 90; i++) {
    const r = 18 + Math.random() * 40;
    const g = ctx.createRadialGradient(Math.random() * 256, Math.random() * 256, 0, 0, 0, r);
    const tone = Math.random();
    const col = tone > 0.55 ? '91,122,62' : tone > 0.25 ? '62,88,48' : '108,133,70';
    g.addColorStop(0, `rgba(${col},0.35)`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  // Individual blades: short strokes, lighter and darker greens, never black.
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const len = 2 + Math.random() * 4;
    const t = Math.random();
    const r = Math.round(58 + t * 52);
    const g = Math.round(88 + t * 58);
    const b = Math.round(40 + t * 34);
    ctx.strokeStyle = `rgba(${r},${g},${b},0.75)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 1.6, y - len);
    ctx.stroke();
  }
  return c;
}

function makeWaterCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#0c4a6e');
  grad.addColorStop(0.5, '#0369a1');
  grad.addColorStop(1, '#0284c7');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
  ctx.lineWidth = 2;
  for (let y = 16; y < 128; y += 32) {
    ctx.beginPath();
    for (let x = 0; x <= 128; x += 16) {
      const wy = y + Math.sin((x / 128) * Math.PI * 4) * 3;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
  return c;
}

function makeSandCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d6b683';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) {
    const r = 200 + (i % 25);
    const g = 170 + (i % 22);
    const b = 120 + (i % 18);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  return c;
}

function makeRoofTileCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9a3412';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(0, y, 128, 3);
    for (let x = y % 32 === 0 ? 0 : 8; x < 128; x += 16) {
      ctx.fillStyle = '#c2410c';
      ctx.fillRect(x + 2, y + 4, 12, 10);
    }
  }
  return c;
}

function makeBrickCanvas(base: string, mortar: string, seed: number): HTMLCanvasElement {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = makeRng(seed);
  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, size, size);
  const rows = 8;
  const bh = size / rows;
  const bw = size / 4;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw / 2;
    for (let b = -1; b < 5; b++) {
      const x = b * bw + offset;
      const y = r * bh;
      const shade = 0.85 + rng() * 0.3;
      ctx.fillStyle = base;
      ctx.globalAlpha = 1;
      ctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      ctx.fillStyle = `rgba(0,0,0,${0.05 + rng() * 0.18})`;
      ctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      ctx.fillStyle = `rgba(255,255,255,${0.03 + rng() * 0.06})`;
      ctx.fillRect(x + 1.5, y + 1.5, bw - 3, 2);
      ctx.globalAlpha = shade > 1.05 ? 0.06 : 0;
      ctx.fillStyle = '#000';
      ctx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      ctx.globalAlpha = 1;
    }
  }
  return c;
}

function makeHouseWallCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#efe5d8';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 360; i++) {
    const v = 225 + (i % 18);
    ctx.fillStyle = `rgb(${v},${v - 10},${v - 22})`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  return c;
}

function makeEgyptFlagCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 200;
  const ctx = c.getContext('2d')!;

  // Red, White, Black stripes
  ctx.fillStyle = '#ce1126';
  ctx.fillRect(0, 0, 300, 67);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 67, 300, 66);
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 133, 300, 67);

  // Stylized Golden Eagle of Saladin centered on the white stripe
  ctx.save();
  ctx.translate(150, 100);
  ctx.fillStyle = '#c09300';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.5;

  // Wings
  ctx.beginPath();
  ctx.moveTo(-22, -12);
  ctx.lineTo(-6, -16);
  ctx.lineTo(0, -24);
  ctx.lineTo(6, -16);
  ctx.lineTo(22, -12);
  ctx.lineTo(18, 12);
  ctx.lineTo(7, 8);
  ctx.lineTo(4, 22);
  ctx.lineTo(-4, 22);
  ctx.lineTo(-7, 8);
  ctx.lineTo(-18, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner shield highlight
  ctx.fillStyle = '#facc15';
  ctx.fillRect(-5, -10, 10, 20);
  ctx.fillStyle = '#ce1126';
  ctx.fillRect(-3, -8, 6, 16);
  ctx.restore();

  return c;
}

function makeBillboardCanvas(title: string, subtitle: string, bg: string, accent: string, w = 512, h = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, w - 16, h - 16);
  ctx.fillStyle = accent;
  ctx.font = `bold ${Math.round(h * 0.22)}px Cairo, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, h * 0.48);
  ctx.fillStyle = '#f8fafc';
  ctx.font = `bold ${Math.round(h * 0.12)}px Cairo, sans-serif`;
  ctx.fillText(subtitle, w / 2, h * 0.72);
  return c;
}

function makeFacadePair(
  wallColor: string,
  trimColor: string,
  litColors: string[],
  cols: number,
  rows: number,
): { colorCanvas: HTMLCanvasElement; emissiveCanvas: HTMLCanvasElement } {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 256;
  colorCanvas.height = 512;
  const ctx = colorCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = 256;
  emissiveCanvas.height = 512;
  const eCtx = emissiveCanvas.getContext('2d')!;

  ctx.fillStyle = wallColor;
  ctx.fillRect(0, 0, 256, 512);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = trimColor;
  const rowH = 512 / rows;
  const colW = 256 / cols;
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, r * rowH, 256, 4);
  }

  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = c * colW + 8;
      const wy = r * rowH + 10;
      const ww = colW - 16;
      const wh = rowH - 18;
      const isLit = (r * 7 + c * 11) % 3 !== 0;
      const litColor = litColors[(r + c) % litColors.length];

      ctx.fillStyle = isLit ? litColor : '#1e293b';
      ctx.fillRect(wx, wy, ww, wh);
      ctx.strokeStyle = trimColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(wx, wy, ww, wh);

      if (isLit) {
        eCtx.fillStyle = litColor;
        eCtx.fillRect(wx, wy, ww, wh);
      }
    }
  }

  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 512 - rowH, 256, rowH);
  ctx.fillStyle = litColors[0];
  ctx.fillRect(18, 512 - rowH + 10, 220, rowH - 16);
  eCtx.fillStyle = litColors[0];
  eCtx.fillRect(18, 512 - rowH + 10, 220, rowH - 16);

  addFacadeWear(ctx, 256, 512);

  return { colorCanvas, emissiveCanvas };
}

function compressImageToCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const nw = img.naturalWidth || 256;
  const nh = img.naturalHeight || 256;
  const scale = Math.min(1, MAX_EXTERNAL_TEX_DIM / Math.max(nw, nh));
  const w = Math.max(32, Math.round(nw * scale));
  const h = Math.max(32, Math.round(nh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

export function makeShopSignTexture(
  titleAr: string,
  subtitleAr: string,
  bgHex: string,
  accentHex: string,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 118);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 38px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(titleAr, 256, 58);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px Cairo, sans-serif';
  ctx.fillText(subtitleAr, 256, 98);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Optional real texture files. Each entry points at a file under /public/tex/.
 * The procedural canvas stays as the instant placeholder and the fallback: if a
 * file is missing (or fails to load on a slow phone) nothing breaks, and once
 * the image arrives it is swapped into the same texture object, so materials
 * never have to be rebuilt.
 */
interface FileTextureSpec {
  url: string;
  /** Real-world size one tile covers, in metres (from the asset manifest). */
  tileMeters: number;
  /** Surface size in metres, used to derive the repeat. */
  surface: [number, number];
  /** Repeat to fall back to when the file is missing. */
  fallbackRepeat: [number, number];
}

function attachFileTexture(tex: THREE.Texture, spec: FileTextureSpec) {
  const [sw, sh] = spec.surface;
  const rx = Math.max(1, Math.round(sw / spec.tileMeters));
  const ry = Math.max(1, Math.round(sh / spec.tileMeters));
  tex.repeat.set(rx, ry);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    tex.image = img;
    tex.needsUpdate = true;
  };
  img.onerror = () => {
    // Keep the procedural canvas, and its own designed tiling.
    tex.repeat.set(spec.fallbackRepeat[0], spec.fallbackRepeat[1]);
  };
  img.src = spec.url;
}

export function createCityTextures(renderer: THREE.WebGLRenderer): CityTextures {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
  const anisoHigh = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 1);
  let disposed = false;

  const facadeConfigs = [
    { wall: '#334155', trim: '#1e293b', lits: ['#fef08a', '#bae6fd', '#fde68a'], cols: 4, rows: 10 },
    { wall: '#9a6b53', trim: '#7c523e', lits: ['#fde68a', '#fed7aa', '#fef3c7'], cols: 4, rows: 8 },
    { wall: '#475569', trim: '#0f172a', lits: ['#67e8f9', '#fef08a', '#f9a8d4'], cols: 5, rows: 12 },
    { wall: '#c29b70', trim: '#9c7853', lits: ['#fef08a', '#fde047', '#fffbeb'], cols: 3, rows: 7 },
  ];

  const facades = facadeConfigs.map((cfg) => {
    const { colorCanvas, emissiveCanvas } = makeFacadePair(cfg.wall, cfg.trim, cfg.lits, cfg.cols, cfg.rows);
    const normalCanvas = normalMapFromCanvas(colorCanvas, 2.6, 256);
    const roughnessCanvas = roughnessFromCanvas(colorCanvas, 0.52, 0.94);
    return {
      map: finalizeTexture(colorCanvas, aniso, true, 1, 1),
      emissiveMap: finalizeTexture(emissiveCanvas, aniso, true, 1, 1),
      normalMap: finalizeTexture(normalCanvas, aniso, false, 1, 1),
      roughnessMap: finalizeTexture(roughnessCanvas, aniso, false, 1, 1),
    };
  });

  const billboards = [
    finalizeTexture(makeBillboardCanvas('معرض كيمو موتورز', 'أحدث العربيات والموتوسيكلات', '#09090b', '#f59e0b', 512, 192), aniso, true, 1, 1),
    finalizeTexture(makeBillboardCanvas('كافيه أصيلة على الكورنيش', 'أجمد قهوة وقاعدة بحر', '#0f172a', '#14b8a6', 512, 192), aniso, true, 1, 1),
    finalizeTexture(makeBillboardCanvas('ورشة عبقرينو للتعديل', 'تزويد سرعة · رشاشات · RPG', '#18181b', '#ef4444', 512, 192), aniso, true, 1, 1),
  ];

  const externalSpecs: Array<{
    key: BrandAssetKey;
    url: string;
    defaultAspect: number;
    isTransparent: boolean;
    fallbackTitle: string;
    fallbackSub: string;
    bg: string;
    accent: string;
  }> = [
    {
      key: 'bannerSquare',
      url: 'https://elhad-elmomtaz.vercel.app/banner-square.jpg',
      defaultAspect: 1.0,
      isTransparent: false,
      fallbackTitle: 'الحد الممتاز',
      fallbackSub: 'أقوى العروض في المدينة',
      bg: '#0f172a',
      accent: '#f59e0b',
    },
    {
      key: 'ogBanner',
      url: 'https://elhad-elmomtaz.vercel.app/og-banner.jpg',
      defaultAspect: 1.9,
      isTransparent: false,
      fallbackTitle: 'الحد الممتاز',
      fallbackSub: 'الأصل والجودة في كل شارع',
      bg: '#111827',
      accent: '#14b8a6',
    },
    {
      key: 'poster1',
      url: 'https://elhad-elmomtaz.vercel.app/poster-1.jpg',
      defaultAspect: 0.75,
      isTransparent: false,
      fallbackTitle: 'بوستر 1',
      fallbackSub: 'أقوى الفعاليات',
      bg: '#1e1b4b',
      accent: '#f59e0b',
    },
    {
      key: 'poster2',
      url: 'https://elhad-elmomtaz.vercel.app/poster-2.jpg',
      defaultAspect: 0.75,
      isTransparent: false,
      fallbackTitle: 'بوستر 2',
      fallbackSub: 'حفلات الشارع',
      bg: '#1f2937',
      accent: '#ec4899',
    },
    {
      key: 'eidBanner',
      url: encodeURI('https://kemo-omar.github.io/abqarino/عيد.png'),
      defaultAspect: 1.6,
      isTransparent: true,
      fallbackTitle: 'عيد سعيد',
      fallbackSub: 'فرحة الحارة ولمة الصحاب',
      bg: '#064e3b',
      accent: '#facc15',
    },
    {
      key: 'festiveBanner',
      url: 'https://kemo-omar.github.io/abqarino/673742557_932429899680884_3278553830736109598_n.jpg',
      defaultAspect: 1.33,
      isTransparent: false,
      fallbackTitle: 'احتفالات عبقرينو',
      fallbackSub: 'فرحة وأجواء مصرية أصيلة',
      bg: '#312e81',
      accent: '#38bdf8',
    },
    {
      key: 'logoA',
      url: 'https://kemo-omar.github.io/Kareem/A.png',
      defaultAspect: 1.0,
      isTransparent: true,
      fallbackTitle: 'A',
      fallbackSub: 'KAREEM',
      bg: '#09090b',
      accent: '#f59e0b',
    },
    {
      key: 'logoE',
      url: 'https://kemo-omar.github.io/Kareem/E.png',
      defaultAspect: 1.0,
      isTransparent: true,
      fallbackTitle: 'E',
      fallbackSub: 'KAREEM',
      bg: '#09090b',
      accent: '#14b8a6',
    },
    {
      key: 'alarabiyaAd',
      url: 'https://vid.alarabiya.net/images/2026/06/21/74979adc-730f-4b3f-a3b2-4fa116962d43/74979adc-730f-4b3f-a3b2-4fa116962d43_16x9_1200x676.jpeg?width=1120',
      defaultAspect: 1.77,
      isTransparent: false,
      fallbackTitle: 'أخبار الكورنيش',
      fallbackSub: 'تغطية حصرية على مدار الساعة',
      bg: '#1e1b4b',
      accent: '#f59e0b',
    },
    {
      key: 'rowadAd',
      url: 'https://www.rowadalaamal.com/wp-content/uploads/2020/09/web-in4-23-1536x769.jpg',
      defaultAspect: 2.0,
      isTransparent: false,
      fallbackTitle: 'رواد الأعمال',
      fallbackSub: 'استثمر في قلب المدينة',
      bg: '#0f172a',
      accent: '#38bdf8',
    },
    {
      key: 'fbBanner1',
      url: 'https://scontent.fcai19-1.fna.fbcdn.net/v/t39.30808-6/489273120_963976535891244_2210292476621953698_n.jpg?stp=dst-jpg_tt6&cstp=mx1600x2000&ctp=s960x960&_nc_cat=107&_nc_map=urlgen_bucketless&ccb=1-7&_nc_sid=127cfc&_nc_eui2=AeFyeqld7QSzWpPsTCO8SLsbnY9M_KZZXRedj0z8plldF6ypmi2wv8XXw3oFbFed5ohfPg8bf3QN1hlgqRWPjJXM&_nc_ohc=E-FnGWHtb_cQ7kNvwEnY3iJ&_nc_oc=AdrWgp0LHjb_WEEgG8AbH24zXHAmZAINo_ex_d-5SR06f24uOsqMmgrGB59OuYfeIq0&_nc_zt=23&_nc_ht=scontent.fcai19-1.fna&_nc_gid=arB3o-vEJg63g2vtHrwGUQ&_nc_ss=7b2a8&oh=00_AQT0qMNuu9VthrYRJdpx1c809DebFLlJV7YNm1MuNSXzhQ&oe=6B048B44',
      defaultAspect: 1.0,
      isTransparent: false,
      fallbackTitle: 'عروض المدينة',
      fallbackSub: 'أقوى تخفيضات الشهر',
      bg: '#18181b',
      accent: '#f59e0b',
    },
    {
      key: 'amazonPoster',
      url: 'https://m.media-amazon.com/images/I/51awVZzwW6L._AC_AIweblab1392912,T4_FMavif_SF385,879_PQ70_.jpg?aicid=detailPage-mediaBlock',
      defaultAspect: 0.72,
      isTransparent: false,
      fallbackTitle: 'متجر الإلكترونيات',
      fallbackSub: 'أحدث الأجهزة والإكسسوارات',
      bg: '#0c4a6e',
      accent: '#facc15',
    },
    {
      key: 'sisiPortrait',
      url: 'https://upload.wikimedia.org/wikipedia/commons/a/a2/Abdel_Fattah_el-Sisi_%282%29_-_2023.jpg?utm_source=ar.wikipedia.org&utm_campaign=parser&utm_content=thumbnail_unscaled',
      defaultAspect: 0.8,
      isTransparent: false,
      fallbackTitle: 'تحيا مصر',
      fallbackSub: 'الجمهورية الجديدة',
      bg: '#111827',
      accent: '#facc15',
    },
    {
      key: 'fbBanner2',
      url: 'https://scontent.fcai19-1.fna.fbcdn.net/v/t39.30808-6/713644456_122129066667096634_3056601059212660685_n.jpg?stp=dst-jpg_tt6&cstp=mx1080x1350&ctp=s1080x1350&_nc_cat=109&_nc_map=urlgen_bucketless&ccb=1-7&_nc_sid=833d8c&_nc_eui2=AeEXAXshY6iov-HvPLl0pOd4MAB5fdxsEL0wAHl93GwQvWWXYtODEJ8HxWS8hAIHKCWV4R76kU8kgkuDEqovFRTE&_nc_ohc=AzzaCX86SvIQ7kNvwF5rs2-&_nc_oc=AdqQA_yLAUvZE7dbd4kngimQAck_NcSZaAhNVuk5TEVfex_hXioO4o6Yg5SpcDNDnHc&_nc_zt=23&_nc_ht=scontent.fcai19-1.fna&_nc_gid=G3AJBg_Rfuv8zsn_RVkA3g&_nc_ss=7b2a8&oh=00_AQQKaPH98lwJkf6WhD7kG2xXD10b6k4LWr7kZ13Ni6umjw&oe=6B04800C',
      defaultAspect: 0.8,
      isTransparent: false,
      fallbackTitle: 'إعلانات وسط البلد',
      fallbackSub: 'كل اللي تحتاجه في مكان واحد',
      bg: '#312e81',
      accent: '#14b8a6',
    },
  ];

  const brandAssets = {} as Record<BrandAssetKey, BrandAssetSlot>;

  externalSpecs.forEach((spec) => {
    const fw = Math.round(256 * Math.min(2, Math.max(0.65, spec.defaultAspect)));
    const fh = 256;
    const fallbackCanvas = makeBillboardCanvas(spec.fallbackTitle, spec.fallbackSub, spec.bg, spec.accent, fw, fh);
    const tex = new THREE.CanvasTexture(fallbackCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = aniso;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;

    const slot: BrandAssetSlot = {
      key: spec.key,
      texture: tex,
      aspect: spec.defaultAspect,
      isTransparent: spec.isTransparent,
      onAspectReady: [],
    };
    brandAssets[spec.key] = slot;

    // Async background load with downscale compression & exact aspect sync
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (disposed || !img.naturalWidth || !img.naturalHeight) return;
      const actualAspect = THREE.MathUtils.clamp(img.naturalWidth / img.naturalHeight, 0.35, 3.6);
      slot.aspect = actualAspect;

      try {
        const compressed = compressImageToCanvas(img);
        tex.image = compressed;
      } catch {
        tex.image = img;
      }
      tex.needsUpdate = true;

      slot.onAspectReady.forEach((cb) => cb(actualAspect));
    };
    img.onerror = () => {
      // Keep clean procedural fallback canvas without breaking WebGL
    };
    img.src = spec.url;
  });

  const roadH = finalizeTexture(makeRoadCanvas(false), aniso, true, 1, 1);
  const roadV = finalizeTexture(makeRoadCanvas(true), aniso, true, 1, 1);
  const intersection = finalizeTexture(makeIntersectionCanvas(), aniso, true, 1, 1);
  const sidewalk = finalizeTexture(makeSidewalkCanvas(), aniso, true, 4, 4);
  const grass = finalizeTexture(makeGrassCanvas(), aniso, true, 3, 3);
  const water = finalizeTexture(makeWaterCanvas(), aniso, true, 16, 16);
  const sand = finalizeTexture(makeSandCanvas(), aniso, true, 8, 8);
  const roofTile = finalizeTexture(makeRoofTileCanvas(), aniso, true, 3, 3);
  const houseWall = finalizeTexture(makeHouseWallCanvas(), aniso, true, 2, 2);
  const roadHNormal = finalizeTexture(normalMapFromCanvas(makeRoadCanvas(false), 2.2), aniso, false, 1, 1);
  const roadVNormal = finalizeTexture(normalMapFromCanvas(makeRoadCanvas(true), 2.2), aniso, false, 1, 1);
  const intersectionNormal = finalizeTexture(normalMapFromCanvas(makeIntersectionCanvas(), 1.6), aniso, false, 1, 1);
  const sidewalkNormal = finalizeTexture(normalMapFromCanvas(makeSidewalkCanvas(), 1.9), aniso, false, 4, 4);
  const grassNormal = finalizeTexture(normalMapFromCanvas(makeGrassCanvas(), 2.0), aniso, false, 3, 3);
  const sandNormal = finalizeTexture(normalMapFromCanvas(makeSandCanvas(), 1.8), aniso, false, 8, 8);
  const waterNormalA = finalizeTexture(makeWaterNormalCanvas(0.0), aniso, false, 1, 1);
  const waterNormalB = finalizeTexture(makeWaterNormalCanvas(5.7), aniso, false, 1, 1);
  const grassTuft = new THREE.CanvasTexture(makeGrassTuftCanvas());
  grassTuft.colorSpace = THREE.SRGBColorSpace;
  grassTuft.anisotropy = aniso;
  grassTuft.needsUpdate = true;
  const paintDecal = finalizeTexture(makePaintDecalCanvas(), aniso, true, 1, 1);
  // Wall material sets: real brick/stone textures when present, procedural
  // brick as the fallback. UVs are scaled per building, so repeat stays 1.
  const wallSpecs: Array<{ file: string; base: string; mortar: string; seed: number; tile: number }> = [
    { file: '/tex/walls/brick-wall-red', base: '#8a3a2a', mortar: '#c9b8a4', seed: 11, tile: 1.389 },
    { file: '/tex/walls/brick-wall-aged', base: '#6b4030', mortar: '#b9a894', seed: 23, tile: 1.389 },
    { file: '/tex/walls/stone-floor', base: '#9a9488', mortar: '#6f6a60', seed: 37, tile: 2.0 },
    { file: '/tex/walls/brick-pavers-grey', base: '#8c8f92', mortar: '#b6b8ba', seed: 51, tile: 1.6 },
  ];
  const walls = wallSpecs.map((spec) => {
    const canvas = makeBrickCanvas(spec.base, spec.mortar, spec.seed);
    const map = finalizeTexture(canvas, aniso, true, 1, 1);
    const normalMap = finalizeTexture(normalMapFromCanvas(canvas, 2.4), aniso, false, 1, 1);
    const roughnessMap = finalizeTexture(roughnessFromCanvas(canvas, 0.6, 0.95), aniso, false, 1, 1);
    const suffix = (name: string) => `${spec.file}-${name}.jpg`;
    attachFileTexture(map, { url: suffix('diffuse'), tileMeters: spec.tile, surface: [spec.tile, spec.tile], fallbackRepeat: [1, 1] });
    attachFileTexture(normalMap, { url: suffix('normal'), tileMeters: spec.tile, surface: [spec.tile, spec.tile], fallbackRepeat: [1, 1] });
    attachFileTexture(roughnessMap, { url: suffix('roughness'), tileMeters: spec.tile, surface: [spec.tile, spec.tile], fallbackRepeat: [1, 1] });
    map.repeat.set(1, 1);
    normalMap.repeat.set(1, 1);
    roughnessMap.repeat.set(1, 1);
    return { map, normalMap, roughnessMap };
  });

  const lanePaint = finalizeTexture(makeLanePaintCanvas(), aniso, true, 1, 1);
  const windowLit = finalizeTexture(makeWindowCanvas(true), aniso, true, 1, 1);
  const windowDark = finalizeTexture(makeWindowCanvas(false), aniso, true, 1, 1);
  windowLit.wrapS = THREE.ClampToEdgeWrapping;
  windowLit.wrapT = THREE.ClampToEdgeWrapping;
  windowDark.wrapS = THREE.ClampToEdgeWrapping;
  windowDark.wrapT = THREE.ClampToEdgeWrapping;
  lanePaint.wrapS = THREE.ClampToEdgeWrapping;
  lanePaint.wrapT = THREE.ClampToEdgeWrapping;
  const makeRough = (canvas: HTMLCanvasElement) =>
    finalizeTexture(roughnessFromCanvas(canvas, 0.55, 0.95), aniso, false, 1, 1);
  const roadHRough = makeRough(makeRoadCanvas(false));
  const roadVRough = makeRough(makeRoadCanvas(true));
  const intersectionRough = makeRough(makeIntersectionCanvas());
  const sidewalkRough = makeRough(makeSidewalkCanvas());
  sidewalkRough.repeat.set(4, 4);
  // Real photo textures where they matter most; the procedural canvas stays as
  // the fallback and the low-tier look.
  const asphalt = '/tex/asphalt/asphalt-01';
  const pavement = '/tex/pavement/concrete-pavement';
  const roadSpec = (tex: THREE.Texture, suffix: string) =>
    attachFileTexture(tex, {
      url: `${asphalt}-${suffix}.jpg`,
      tileMeters: 3.4,
      surface: [44, 12],
      fallbackRepeat: [1, 1],
    });
  roadSpec(roadH, 'diffuse');
  roadSpec(roadHNormal, 'normal');
  roadSpec(roadHRough, 'roughness');
  roadSpec(roadV, 'diffuse');
  roadSpec(roadVNormal, 'normal');
  roadSpec(roadVRough, 'roughness');
  [roadH, roadV, intersection, roadHNormal, roadVNormal, intersectionNormal, roadHRough, roadVRough, intersectionRough, sidewalk, sidewalkNormal].forEach(
    (t) => (t.anisotropy = anisoHigh),
  );
  attachFileTexture(intersection, {
    url: `${asphalt}-diffuse.jpg`,
    tileMeters: 3.4,
    surface: [12, 12],
    fallbackRepeat: [1, 1],
  });
  attachFileTexture(intersectionNormal, {
    url: `${asphalt}-normal.jpg`,
    tileMeters: 3.4,
    surface: [12, 12],
    fallbackRepeat: [1, 1],
  });
  attachFileTexture(intersectionRough, {
    url: `${asphalt}-roughness.jpg`,
    tileMeters: 3.4,
    surface: [12, 12],
    fallbackRepeat: [1, 1],
  });
  attachFileTexture(sidewalk, {
    url: `${pavement}-diffuse.jpg`,
    tileMeters: 1.8,
    surface: [44, 44],
    fallbackRepeat: [4, 4],
  });
  attachFileTexture(sidewalkNormal, {
    url: `${pavement}-normal.jpg`,
    tileMeters: 1.8,
    surface: [44, 44],
    fallbackRepeat: [4, 4],
  });
  attachFileTexture(sidewalkRough, {
    url: `${pavement}-roughness.jpg`,
    tileMeters: 1.8,
    surface: [44, 44],
    fallbackRepeat: [4, 4],
  });

  const egyptFlag = finalizeTexture(makeEgyptFlagCanvas(), aniso, true, 1, 1);
  egyptFlag.wrapS = THREE.ClampToEdgeWrapping;
  egyptFlag.wrapT = THREE.ClampToEdgeWrapping;

  const dispose = () => {
    disposed = true;
    roadH.dispose();
    roadV.dispose();
    intersection.dispose();
    sidewalk.dispose();
    grass.dispose();
    water.dispose();
    sand.dispose();
    roofTile.dispose();
    houseWall.dispose();
    egyptFlag.dispose();
    roadHNormal.dispose();
    roadVNormal.dispose();
    intersectionNormal.dispose();
    sidewalkNormal.dispose();
    grassNormal.dispose();
    sandNormal.dispose();
    waterNormalA.dispose();
    waterNormalB.dispose();
    grassTuft.dispose();
    paintDecal.dispose();
    lanePaint.dispose();
    windowLit.dispose();
    windowDark.dispose();
    walls.forEach((w) => {
      w.map.dispose();
      w.normalMap.dispose();
      w.roughnessMap.dispose();
    });
    roadHRough.dispose();
    roadVRough.dispose();
    intersectionRough.dispose();
    sidewalkRough.dispose();
    billboards.forEach((b) => b.dispose());
    facades.forEach((f) => {
      f.map.dispose();
      f.emissiveMap.dispose();
      f.normalMap.dispose();
      f.roughnessMap.dispose();
    });
    Object.values(brandAssets).forEach((s) => {
      s.onAspectReady.length = 0;
      s.texture.dispose();
    });
  };

  return {
    roadH,
    roadV,
    intersection,
    sidewalk,
    grass,
    water,
    sand,
    roofTile,
    houseWall,
    egyptFlag,
    roadHNormal,
    roadVNormal,
    intersectionNormal,
    sidewalkNormal,
    grassNormal,
    sandNormal,
    waterNormalA,
    waterNormalB,
    grassTuft,
    paintDecal,
    lanePaint,
    windowLit,
    windowDark,
    walls,
    roadHRough,
    roadVRough,
    intersectionRough,
    sidewalkRough,
    billboards,
    facades,
    brandAssets,
    dispose,
  };
}
