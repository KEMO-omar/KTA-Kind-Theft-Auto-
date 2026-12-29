import * as THREE from 'three';
import { fbm2, ridgedNoise2, valueNoise2 } from './noise';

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

function makeRoadCanvas(vertical: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#22252d';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 900; i++) {
    const v = 28 + ((i * 7) % 20);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  ctx.save();
  if (!vertical) {
    ctx.translate(128, 128);
    ctx.rotate(Math.PI / 2);
    ctx.translate(-128, -128);
  }

  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(10, 0, 4, 256);
  ctx.fillRect(242, 0, 4, 256);

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(123, 0, 4, 256);
  ctx.fillRect(129, 0, 4, 256);

  ctx.fillStyle = '#e2e8f0';
  for (let y = 12; y < 256; y += 44) {
    ctx.fillRect(66, y, 3, 24);
    ctx.fillRect(187, y, 3, 24);
  }
  ctx.restore();
  return c;
}

function makeIntersectionCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#23262f';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#f1f5f9';
  for (let i = 24; i <= 216; i += 24) {
    ctx.fillRect(i, 6, 12, 24);
    ctx.fillRect(i, 226, 12, 24);
    ctx.fillRect(6, i, 24, 12);
    ctx.fillRect(226, i, 24, 12);
  }
  return c;
}

function makeSidewalkCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#858a94';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#646974';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 128; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, x);
    ctx.lineTo(128, x);
    ctx.stroke();
  }
  return c;
}

function makeGrassCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2d5a36';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 650; i++) {
    const g = 75 + (i % 45);
    ctx.fillStyle = `rgb(36, ${g}, 44)`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 3, 3);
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

export function createCityTextures(renderer: THREE.WebGLRenderer): CityTextures {
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy() || 1);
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
  const roadHNormal = finalizeTexture(normalMapFromCanvas(makeRoadCanvas(false), 1.6), aniso, false, 1, 1);
  const roadVNormal = finalizeTexture(normalMapFromCanvas(makeRoadCanvas(true), 1.6), aniso, false, 1, 1);
  const intersectionNormal = finalizeTexture(normalMapFromCanvas(makeIntersectionCanvas(), 1.6), aniso, false, 1, 1);
  const sidewalkNormal = finalizeTexture(normalMapFromCanvas(makeSidewalkCanvas(), 2.4), aniso, false, 4, 4);
  const grassNormal = finalizeTexture(normalMapFromCanvas(makeGrassCanvas(), 2.0), aniso, false, 3, 3);
  const sandNormal = finalizeTexture(normalMapFromCanvas(makeSandCanvas(), 1.8), aniso, false, 8, 8);
  const waterNormalA = finalizeTexture(makeWaterNormalCanvas(0.0), aniso, false, 1, 1);
  const waterNormalB = finalizeTexture(makeWaterNormalCanvas(5.7), aniso, false, 1, 1);
  const grassTuft = new THREE.CanvasTexture(makeGrassTuftCanvas());
  grassTuft.colorSpace = THREE.SRGBColorSpace;
  grassTuft.anisotropy = aniso;
  grassTuft.needsUpdate = true;
  const paintDecal = finalizeTexture(makePaintDecalCanvas(), aniso, true, 1, 1);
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
    billboards,
    facades,
    brandAssets,
    dispose,
  };
}
