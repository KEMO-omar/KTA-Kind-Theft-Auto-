import * as THREE from 'three';
import { maybeYield } from './cooperative';
import { fbm2, makeRng, ridgedNoise2, valueNoise2 } from './noise';

// GitHub Pages serves the app from /<repo>/, so every asset path has to carry
// the build base. A root-absolute '/tex/...' would 404 on the deployed site.
const BASE = import.meta.env.BASE_URL || '/';
const asset = (p: string) => BASE.replace(/\/$/, '') + p;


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
  | 'fbBanner2'
  // Kareem's own sign artwork. One key per sign, added as the art arrives: the
  // key is the shop's, not the file's, so a redraw replaces the picture without
  // touching the code that places it.
  | 'signAseelaCafe'
  | 'signKoshary'
  | 'signAbqarino'
  | 'signAttar'
  | 'signBarai'
  | 'signPharmacy'
  | 'signTamer'
  // The portraits the sign art carries. Each is cropped out of its own sign and
  // hung inside the shop: the first human faces on the street.
  | 'signRefai'
  // Street advertising: two posters of Kareem's own, one portrait, one wide.
  | 'advertElhadMomtaz'
  | 'advertGeely'
  | 'advertObour'
  | 'advertMelhama'
  | 'portraitBarai'
  | 'portraitPharmacy'
  | 'portraitTamer'
  | 'portraitRefai';

export interface BrandAssetSlot {
  key: BrandAssetKey;
  texture: THREE.Texture;
  aspect: number;
  isTransparent: boolean;
  onAspectReady: Array<(actualAspect: number) => void>;
  onTextureReady: Array<(tex: THREE.Texture, actualAspect: number) => void>;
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
  ctx.fillStyle = '#5c584f';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) {
    const w = 60 + rng() * 220;
    const h = 40 + rng() * 180;
    const v = 80 + rng() * 18;
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 2},${0.1 + rng() * 0.12})`;
    ctx.fillRect(rng() * size, rng() * size, w, h);
  }

  // Aggregate speckle.
  for (let i = 0; i < 5200; i++) {
    const v = 78 + Math.floor(rng() * 54);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
    const s2 = rng() > 0.85 ? 2.4 : 1.4;
    ctx.fillRect(rng() * size, rng() * size, s2, s2);
  }

  // A few barely-there tone shifts, as if the surface was laid in bays. No dark
  // islands and no hard edges: at gameplay distance the road should read as one
  // uniform surface with aggregate in it.
  for (let i = 0; i < 5; i++) {
    const w = 90 + rng() * 160;
    const h = 70 + rng() * 130;
    const x = rng() * (size - w);
    const y = rng() * (size - h);
    const v = 84 + rng() * 12;
    ctx.fillStyle = `rgba(${v}, ${v - 2}, ${v - 6}, 0.12)`;
    ctx.fillRect(x, y, w, h);
  }

  // Very light grime so nothing looks freshly painted.
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(70, 68, 64, ${0.04 + rng() * 0.06})`;
    ctx.beginPath();
    ctx.ellipse(rng() * size, rng() * size, 24 + rng() * 70, 14 + rng() * 40, rng() * 3, 0, Math.PI * 2);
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
  // Same asphalt as the road, so the crossings do not come out navy against it.
  ctx.fillStyle = '#5c584f';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = 88 + Math.floor(rng() * 22);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 1})`;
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
  // Worn, grey-white paint: bright enough to read as a marking, never the
  // brightest thing on the road.
  ctx.fillStyle = '#c2c6c4';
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

  // Concrete slabs. Uniform is the goal: the pavement should never draw the
  // eye. A narrow tone range per slab and one faint joint, nothing else.
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = 170 + Math.floor(rng() * 12);
      ctx.fillStyle = `rgb(${v},${v - 3},${v - 9})`;
      ctx.fillRect(x * slab, y * slab, slab, slab);
      for (let i = 0; i < 140; i++) {
        const g = v - 5 + Math.floor(rng() * 10);
        ctx.fillStyle = `rgba(${g},${g - 3},${g - 8},0.45)`;
        ctx.fillRect(x * slab + rng() * slab, y * slab + rng() * slab, 1.4, 1.4);
      }
    }
  }

  // One faint joint between slabs. The normal map is built from this same
  // canvas, so the joint still catches the light without a drawn line.
  ctx.strokeStyle = 'rgba(132, 128, 120, 0.28)';
  ctx.lineWidth = 1.5;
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

  // No stains and no cracks. A dark blotch reads as a splotch at gameplay
  // distance and a drawn squiggle reads as a pen scratch, not concrete.
  return c;
}

function makeGrassCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Dry Mediterranean grass: olive and khaki, not lawn green. The city palette
  // sits around #A8AF6D, so the ground reads dusty in the sun instead of vivid.
  ctx.fillStyle = '#6b6f47';
  ctx.fillRect(0, 0, 256, 256);
  // Broad tonal patches so the lawn is not one flat colour. Kept few and weak:
  // at 22 repeats over 38 m these were the part that banded into long diagonal
  // streaks at a grazing angle, and the fine speckle below does the real work.
  for (let i = 0; i < 28; i++) {
    const r = 14 + Math.random() * 26;
    const g = ctx.createRadialGradient(Math.random() * 256, Math.random() * 256, 0, 0, 0, r);
    const tone = Math.random();
    const col = tone > 0.55 ? '124,124,82' : tone > 0.25 ? '84,88,56' : '146,142,96';
    g.addColorStop(0, `rgba(${col},0.16)`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  // Individual blades: short strokes in olive and dry straw, never black.
  // Drawn at every angle, not all upright: upright blades gave the map a strong
  // directional structure, and at a grazing angle the mip chain turned that into
  // long diagonal streaks across the whole lawn. Scattered blades average out.
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const len = 2 + Math.random() * 4;
    const ang = Math.random() * Math.PI * 2;
    const t = Math.random();
    const r = Math.round(104 + t * 46);
    const g = Math.round(106 + t * 40);
    const b = Math.round(62 + t * 34);
    ctx.strokeStyle = `rgba(${r},${g},${b},0.7)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  // Fine speckle: at distance this is what keeps the surface reading as ground
  // rather than as a smooth sheet with a pattern on it.
  for (let i = 0; i < 5200; i++) {
    const t = Math.random();
    const r = Math.round(96 + t * 62);
    const g = Math.round(98 + t * 54);
    const b = Math.round(58 + t * 40);
    ctx.fillStyle = `rgba(${r},${g},${b},0.5)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 1);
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
  // Fired clay, muted: terracotta and dust rather than postcard orange.
  ctx.fillStyle = '#8a5544';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    ctx.fillStyle = '#71463a';
    ctx.fillRect(0, y, 128, 3);
    for (let x = y % 32 === 0 ? 0 : 8; x < 128; x += 16) {
      ctx.fillStyle = '#a9694f';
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

/**
 * Cut the flat bands a sign image is exported with.
 *
 * A sign drawn on a canvas comes out with a solid band above and below the art.
 * Mapped flat onto a signboard those bands become part of the sign and the art
 * shrinks into the middle of it. This walks in from each edge while the edge
 * row (or column) is one flat colour, and returns the art alone, so the texture
 * is the sign and its proportions are the sign's own.
 */
function trimUniformBars(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return canvas;
  }
  const at = (x: number, y: number) => (y * w + x) * 4;
  const FLAT = 8;
  const rowFlat = (y: number) => {
    const i0 = at(0, y);
    const r = data[i0];
    const g = data[i0 + 1];
    const b = data[i0 + 2];
    for (let x = 4; x < w; x += 4) {
      const i = at(x, y);
      if (Math.abs(data[i] - r) > FLAT || Math.abs(data[i + 1] - g) > FLAT || Math.abs(data[i + 2] - b) > FLAT) {
        return false;
      }
    }
    return true;
  };
  const colFlat = (x: number) => {
    const i0 = at(x, 0);
    const r = data[i0];
    const g = data[i0 + 1];
    const b = data[i0 + 2];
    for (let y = 4; y < h; y += 4) {
      const i = at(x, y);
      if (Math.abs(data[i] - r) > FLAT || Math.abs(data[i + 1] - g) > FLAT || Math.abs(data[i + 2] - b) > FLAT) {
        return false;
      }
    }
    return true;
  };
  let top = 0;
  while (top < h * 0.45 && rowFlat(top)) top += 1;
  let bottom = h - 1;
  while (bottom > h * 0.55 && rowFlat(bottom)) bottom -= 1;
  let left = 0;
  while (left < w * 0.45 && colFlat(left)) left += 1;
  let right = w - 1;
  while (right > w * 0.55 && colFlat(right)) right -= 1;
  const cw = right - left + 1;
  const ch = bottom - top + 1;
  if (cw < 32 || ch < 32 || (cw === w && ch === h)) return canvas;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const octx = out.getContext('2d');
  if (!octx) return canvas;
  octx.drawImage(canvas, left, top, cw, ch, 0, 0, cw, ch);
  return out;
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

export async function createCityTextures(renderer: THREE.WebGLRenderer): Promise<CityTextures> {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
  const anisoHigh = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 1);
  await maybeYield();
  let disposed = false;

  await maybeYield();
  const facadeConfigs = [
    { wall: '#334155', trim: '#1e293b', lits: ['#fef08a', '#bae6fd', '#fde68a'], cols: 4, rows: 10 },
    { wall: '#9a6b53', trim: '#7c523e', lits: ['#fde68a', '#fed7aa', '#fef3c7'], cols: 4, rows: 8 },
    { wall: '#475569', trim: '#0f172a', lits: ['#67e8f9', '#fef08a', '#f9a8d4'], cols: 5, rows: 12 },
    { wall: '#c29b70', trim: '#9c7853', lits: ['#fef08a', '#fde047', '#fffbeb'], cols: 3, rows: 7 },
  ];

  await maybeYield();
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

  await maybeYield();
  const billboards = [
    finalizeTexture(makeBillboardCanvas('معرض كيمو موتورز', 'أحدث العربيات والموتوسيكلات', '#09090b', '#f59e0b', 512, 192), aniso, true, 1, 1),
    finalizeTexture(makeBillboardCanvas('كافيه أصيلة على الكورنيش', 'أجمد قهوة وقاعدة بحر', '#0f172a', '#14b8a6', 512, 192), aniso, true, 1, 1),
    finalizeTexture(makeBillboardCanvas('ورشة عبقرينو للتعديل', 'تزويد سرعة · رشاشات · RPG', '#18181b', '#ef4444', 512, 192), aniso, true, 1, 1),
  ];

  await maybeYield();
  const externalSpecs: Array<{
    key: BrandAssetKey;
    url: string;
    defaultAspect: number;
    isTransparent: boolean;
    fallbackTitle: string;
    fallbackSub: string;
    bg: string;
    accent: string;
    /** Cut the flat bands a sign image is exported with, before it is mapped. */
    trimLetterbox?: boolean;
  }> = [
    {
      key: 'bannerSquare',
      url: asset('/ads/bannerSquare.jpg'),
      defaultAspect: 1.0,
      isTransparent: false,
      fallbackTitle: 'الحد الممتاز',
      fallbackSub: 'أقوى العروض في المدينة',
      bg: '#0f172a',
      accent: '#f59e0b',
    },
    {
      key: 'ogBanner',
      url: asset('/ads/ogBanner.jpg'),
      defaultAspect: 1.78,
      isTransparent: false,
      fallbackTitle: 'الحد الممتاز',
      fallbackSub: 'الأصل والجودة في كل شارع',
      bg: '#111827',
      accent: '#14b8a6',
    },
    {
      key: 'poster1',
      url: asset('/ads/poster1.jpg'),
      defaultAspect: 0.8,
      isTransparent: false,
      fallbackTitle: 'بوستر 1',
      fallbackSub: 'أقوى الفعاليات',
      bg: '#1e1b4b',
      accent: '#f59e0b',
    },
    {
      key: 'poster2',
      url: asset('/ads/poster2.jpg'),
      defaultAspect: 0.7,
      isTransparent: false,
      fallbackTitle: 'بوستر 2',
      fallbackSub: 'حفلات الشارع',
      bg: '#1f2937',
      accent: '#ec4899',
    },
    {
      key: 'eidBanner',
      url: asset('/ads/eidBanner.png'),
      defaultAspect: 1.0,
      isTransparent: true,
      fallbackTitle: 'عيد سعيد',
      fallbackSub: 'فرحة الحارة ولمة الصحاب',
      bg: '#064e3b',
      accent: '#facc15',
    },
    {
      key: 'festiveBanner',
      url: asset('/ads/festiveBanner.jpg'),
      defaultAspect: 1.0,
      isTransparent: false,
      fallbackTitle: 'احتفالات عبقرينو',
      fallbackSub: 'فرحة وأجواء مصرية أصيلة',
      bg: '#312e81',
      accent: '#38bdf8',
    },
    {
      key: 'logoA',
      url: asset('/ads/logoA.png'),
      defaultAspect: 0.75,
      isTransparent: true,
      fallbackTitle: 'A',
      fallbackSub: 'KAREEM',
      bg: '#09090b',
      accent: '#f59e0b',
    },
    {
      key: 'logoE',
      url: asset('/ads/logoE.png'),
      defaultAspect: 0.98,
      isTransparent: true,
      fallbackTitle: 'E',
      fallbackSub: 'KAREEM',
      bg: '#09090b',
      accent: '#14b8a6',
    },
    {
      key: 'alarabiyaAd',
      url: asset('/ads/alarabiyaAd.jpg'),
      defaultAspect: 1.78,
      isTransparent: false,
      fallbackTitle: 'أخبار الكورنيش',
      fallbackSub: 'تغطية حصرية على مدار الساعة',
      bg: '#1e1b4b',
      accent: '#f59e0b',
    },
    {
      key: 'rowadAd',
      url: asset('/ads/rowadAd.jpg'),
      defaultAspect: 2.0,
      isTransparent: false,
      fallbackTitle: 'رواد الأعمال',
      fallbackSub: 'استثمر في قلب المدينة',
      bg: '#0f172a',
      accent: '#38bdf8',
    },
    {
      key: 'fbBanner1',
      url: asset('/ads/fbBanner1.jpg'),
      defaultAspect: 0.8,
      isTransparent: false,
      fallbackTitle: 'عروض المدينة',
      fallbackSub: 'أقوى تخفيضات الشهر',
      bg: '#18181b',
      accent: '#f59e0b',
    },
    {
      key: 'amazonPoster',
      url: asset('/ads/amazonPoster.jpg'),
      defaultAspect: 1.0,
      isTransparent: false,
      fallbackTitle: 'متجر الإلكترونيات',
      fallbackSub: 'أحدث الأجهزة والإكسسوارات',
      bg: '#0c4a6e',
      accent: '#facc15',
    },
    {
      key: 'sisiPortrait',
      url: asset('/ads/sisiPortrait.jpg'),
      defaultAspect: 0.79,
      isTransparent: false,
      fallbackTitle: 'تحيا مصر',
      fallbackSub: 'الجمهورية الجديدة',
      bg: '#111827',
      accent: '#facc15',
    },
    {
      key: 'fbBanner2',
      url: asset('/ads/fbBanner2.jpg'),
      defaultAspect: 0.8,
      isTransparent: false,
      fallbackTitle: 'إعلانات وسط البلد',
      fallbackSub: 'كل اللي تحتاجه في مكان واحد',
      bg: '#312e81',
      accent: '#14b8a6',
    },
    {
      key: 'signAseelaCafe',
      url: asset('/ads/signAseelaCafe.jpg'),
      defaultAspect: 2.58,
      isTransparent: false,
      // The artwork arrives with a flat grey band above and below the sign.
      // Mapped flat, those bands become part of the signboard.
      trimLetterbox: true,
      fallbackTitle: 'أصيلة',
      fallbackSub: 'كافيه',
      bg: '#26221d',
      accent: '#c9a06a',
    },
    {
      key: 'signKoshary',
      url: asset('/ads/signKoshary.jpg'),
      defaultAspect: 2.58,
      isTransparent: false,
      trimLetterbox: true,
      fallbackTitle: 'المجهزون',
      fallbackSub: 'كشري',
      bg: '#3b1d12',
      accent: '#e8a33d',
    },
    {
      key: 'signAbqarino',
      url: asset('/ads/signAbqarino.jpg'),
      defaultAspect: 2.58,
      isTransparent: false,
      trimLetterbox: true,
      fallbackTitle: 'عبقرينو',
      fallbackSub: 'للإلكترونيات',
      bg: '#0b1b2b',
      accent: '#38e1ff',
    },
    {
      key: 'signAttar',
      url: asset('/ads/signAttar.jpg'),
      defaultAspect: 2.58,
      isTransparent: false,
      trimLetterbox: true,
      fallbackTitle: 'الحاج أحمد العطار',
      fallbackSub: 'للبقالة والعطارة',
      bg: '#123322',
      accent: '#d8b56a',
    },
    {
      key: 'signBarai',
      url: asset('/ads/signBarai.jpg'),
      // Already cropped to the board: the export's surround was cut away with it.
      defaultAspect: 2.344,
      isTransparent: false,
      fallbackTitle: 'وكالة الحاج عبد الغفور البرعي',
      fallbackSub: 'لتجارة الخردة والمواد المستعملة',
      bg: '#1c2430',
      accent: '#d4af5a',
    },
    {
      key: 'signPharmacy',
      url: asset('/ads/signPharmacy.jpg'),
      defaultAspect: 2.51,
      isTransparent: false,
      trimLetterbox: true,
      fallbackTitle: 'صيدلية القلالية',
      fallbackSub: 'دواء ورعاية لكل مريض',
      bg: '#0d3b2e',
      accent: '#6ee7b7',
    },
    {
      key: 'signTamer',
      url: asset('/ads/signTamer.jpg'),
      defaultAspect: 2.52,
      isTransparent: false,
      trimLetterbox: true,
      fallbackTitle: 'المعلم تامر الجيار',
      fallbackSub: 'لتجارة حديد الخردة والمقاومة',
      bg: '#232a33',
      accent: '#cbd5e1',
    },
    {
      key: 'portraitBarai',
      url: asset('/ads/portraitBarai.jpg'),
      defaultAspect: 0.564,
      isTransparent: false,
      fallbackTitle: 'الحاج عبد الغفور',
      fallbackSub: 'صاحب الوكالة',
      bg: '#1c2430',
      accent: '#d4af5a',
    },
    {
      key: 'portraitPharmacy',
      url: asset('/ads/portraitPharmacy.jpg'),
      defaultAspect: 0.673,
      isTransparent: false,
      fallbackTitle: 'د. القلالية',
      fallbackSub: 'صيدلي',
      bg: '#0d3b2e',
      accent: '#6ee7b7',
    },
    {
      key: 'advertElhadMomtaz',
      url: asset('/ads/advertElhadMomtaz.jpg'),
      defaultAspect: 0.75,
      isTransparent: false,
      fallbackTitle: 'الحد الممتاز',
      fallbackSub: 'مكتبتك الكاملة',
      bg: '#1c2a3a',
      accent: '#d9b463',
    },
    {
      key: 'advertGeely',
      url: asset('/ads/advertGeely.jpg'),
      defaultAspect: 1.778,
      isTransparent: false,
      fallbackTitle: 'جيلي',
      fallbackSub: 'انطلق بلا حدود',
      bg: '#101a26',
      accent: '#8ab4d8',
    },
    {
      key: 'advertObour',
      url: asset('/ads/advertObour.jpg'),
      defaultAspect: 1.0,
      isTransparent: false,
      fallbackTitle: 'عبور لاند',
      fallbackSub: 'جبنة فيتا',
      bg: '#1c3a5a',
      accent: '#f0c75e',
    },
    {
      key: 'advertMelhama',
      url: asset('/ads/advertMelhama.jpg'),
      defaultAspect: 0.667,
      isTransparent: false,
      fallbackTitle: 'ملحمة الوكالة',
      fallbackSub: 'صراع الهيبة والنفوذ',
      bg: '#141a24',
      accent: '#d8a23a',
    },
    {
      key: 'signRefai',
      url: asset('/ads/signRefai.jpg'),
      defaultAspect: 2.5,
      isTransparent: false,
      trimLetterbox: true,
      fallbackTitle: 'المعلم رفاعي',
      fallbackSub: 'لتجارة الخردة والمقاولات العامة',
      bg: '#2b2118',
      accent: '#c9a061',
    },
    {
      key: 'portraitRefai',
      url: asset('/ads/portraitRefai.jpg'),
      defaultAspect: 0.72,
      isTransparent: false,
      fallbackTitle: 'المعلم رفاعي',
      fallbackSub: 'صاحب الورشة',
      bg: '#2b2118',
      accent: '#c9a061',
    },
    {
      key: 'portraitTamer',
      url: asset('/ads/portraitTamer.jpg'),
      defaultAspect: 0.735,
      isTransparent: false,
      fallbackTitle: 'المعلم تامر الجيار',
      fallbackSub: 'صاحب الورشة',
      bg: '#232a33',
      accent: '#cbd5e1',
    },
  ];

  await maybeYield();
  const brandAssets = {} as Record<BrandAssetKey, BrandAssetSlot>;
  await maybeYield();
  const loadedTextures: THREE.Texture[] = [];

  await maybeYield();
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
      onTextureReady: [],
    };
    brandAssets[spec.key] = slot;

    // Load local optimized asset & create a fresh THREE.Texture so WebGL never hits immutable-dimension issues
    const img = new Image();
    img.onload = () => {
      if (disposed || !img.naturalWidth || !img.naturalHeight) return;

      let source: HTMLCanvasElement | null = null;
      try {
        source = compressImageToCanvas(img);
        if (spec.trimLetterbox) source = trimUniformBars(source);
      } catch {
        source = null;
      }
      const actualAspect = source
        ? THREE.MathUtils.clamp(source.width / source.height, 0.35, 3.6)
        : THREE.MathUtils.clamp(img.naturalWidth / img.naturalHeight, 0.35, 3.6);
      slot.aspect = actualAspect;

      let loadedTex: THREE.Texture;
      try {
        loadedTex = new THREE.CanvasTexture(source ?? compressImageToCanvas(img));
      } catch {
        loadedTex = new THREE.Texture(img);
      }
      loadedTex.colorSpace = THREE.SRGBColorSpace;
      loadedTex.anisotropy = aniso;
      loadedTex.wrapS = THREE.ClampToEdgeWrapping;
      loadedTex.wrapT = THREE.ClampToEdgeWrapping;
      loadedTex.generateMipmaps = true;
      loadedTex.minFilter = THREE.LinearMipmapLinearFilter;
      loadedTex.needsUpdate = true;

      loadedTextures.push(loadedTex);
      slot.texture = loadedTex;

      slot.onTextureReady.forEach((cb) => cb(loadedTex, actualAspect));
      slot.onAspectReady.forEach((cb) => cb(actualAspect));
    };
    img.src = spec.url;
  });

  await maybeYield();
  const roadH = finalizeTexture(makeRoadCanvas(false), aniso, true, 1, 1);
  await maybeYield();
  const roadV = finalizeTexture(makeRoadCanvas(true), aniso, true, 1, 1);
  await maybeYield();
  const intersection = finalizeTexture(makeIntersectionCanvas(), aniso, true, 1, 1);
  await maybeYield();
  const sidewalk = finalizeTexture(makeSidewalkCanvas(), aniso, true, 4, 4);
  await maybeYield();
  const grass = finalizeTexture(makeGrassCanvas(), anisoHigh, true, 3, 3);
  await maybeYield();
  const water = finalizeTexture(makeWaterCanvas(), aniso, true, 16, 16);
  await maybeYield();
  const sand = finalizeTexture(makeSandCanvas(), aniso, true, 8, 8);
  await maybeYield();
  const roofTile = finalizeTexture(makeRoofTileCanvas(), aniso, true, 3, 3);
  await maybeYield();
  const houseWall = finalizeTexture(makeHouseWallCanvas(), aniso, true, 2, 2);
  await maybeYield();
  const roadHNormal = finalizeTexture(normalMapFromCanvas(makeRoadCanvas(false), 2.2), aniso, false, 1, 1);
  await maybeYield();
  const roadVNormal = finalizeTexture(normalMapFromCanvas(makeRoadCanvas(true), 2.2), aniso, false, 1, 1);
  await maybeYield();
  const intersectionNormal = finalizeTexture(normalMapFromCanvas(makeIntersectionCanvas(), 1.6), aniso, false, 1, 1);
  await maybeYield();
  const sidewalkNormal = finalizeTexture(normalMapFromCanvas(makeSidewalkCanvas(), 1.9), aniso, false, 4, 4);
  await maybeYield();
  const grassNormal = finalizeTexture(normalMapFromCanvas(makeGrassCanvas(), 2.0), anisoHigh, false, 3, 3);
  await maybeYield();
  const sandNormal = finalizeTexture(normalMapFromCanvas(makeSandCanvas(), 1.8), aniso, false, 8, 8);
  await maybeYield();
  const waterNormalA = finalizeTexture(makeWaterNormalCanvas(0.0), aniso, false, 1, 1);
  await maybeYield();
  const waterNormalB = finalizeTexture(makeWaterNormalCanvas(5.7), aniso, false, 1, 1);
  await maybeYield();
  const grassTuft = new THREE.CanvasTexture(makeGrassTuftCanvas());
  await maybeYield();
  grassTuft.colorSpace = THREE.SRGBColorSpace;
  await maybeYield();
  grassTuft.anisotropy = aniso;
  await maybeYield();
  grassTuft.needsUpdate = true;
  await maybeYield();
  const paintDecal = finalizeTexture(makePaintDecalCanvas(), aniso, true, 1, 1);
  // Wall material sets: real brick/stone textures when present, procedural
  // brick as the fallback. UVs are scaled per building, so repeat stays 1.
  const wallSpecs: Array<{ file: string; base: string; mortar: string; seed: number; tile: number }> = [
    { file: asset('/tex/walls/brick-wall-red'), base: '#8a3a2a', mortar: '#c9b8a4', seed: 11, tile: 1.389 },
    { file: asset('/tex/walls/brick-wall-aged'), base: '#6b4030', mortar: '#b9a894', seed: 23, tile: 1.389 },
    { file: asset('/tex/walls/stone-floor'), base: '#9a9488', mortar: '#6f6a60', seed: 37, tile: 2.0 },
    { file: asset('/tex/walls/brick-pavers-grey'), base: '#8c8f92', mortar: '#b6b8ba', seed: 51, tile: 1.6 },
  ];
  await maybeYield();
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

  await maybeYield();
  const lanePaint = finalizeTexture(makeLanePaintCanvas(), aniso, true, 1, 1);
  await maybeYield();
  const windowLit = finalizeTexture(makeWindowCanvas(true), aniso, true, 1, 1);
  await maybeYield();
  const windowDark = finalizeTexture(makeWindowCanvas(false), aniso, true, 1, 1);
  await maybeYield();
  windowLit.wrapS = THREE.ClampToEdgeWrapping;
  await maybeYield();
  windowLit.wrapT = THREE.ClampToEdgeWrapping;
  await maybeYield();
  windowDark.wrapS = THREE.ClampToEdgeWrapping;
  await maybeYield();
  windowDark.wrapT = THREE.ClampToEdgeWrapping;
  await maybeYield();
  lanePaint.wrapS = THREE.ClampToEdgeWrapping;
  await maybeYield();
  lanePaint.wrapT = THREE.ClampToEdgeWrapping;
  await maybeYield();
  const makeRough = (canvas: HTMLCanvasElement) =>
    finalizeTexture(roughnessFromCanvas(canvas, 0.55, 0.95), aniso, false, 1, 1);
  await maybeYield();
  const roadHRough = makeRough(makeRoadCanvas(false));
  await maybeYield();
  const roadVRough = makeRough(makeRoadCanvas(true));
  await maybeYield();
  const intersectionRough = makeRough(makeIntersectionCanvas());
  await maybeYield();
  const sidewalkRough = makeRough(makeSidewalkCanvas());
  await maybeYield();
  sidewalkRough.repeat.set(4, 4);
  // Real photo textures where they matter most; the procedural canvas stays as
  // the fallback and the low-tier look.
  const asphalt = asset('/tex/asphalt/asphalt-01');
  await maybeYield();
  const pavement = asset('/tex/pavement/concrete-pavement');
  await maybeYield();
  const roadSpec = (tex: THREE.Texture, suffix: string) =>
    attachFileTexture(tex, {
      url: `${asphalt}-${suffix}.jpg`,
      tileMeters: 3.4,
      surface: [44, 12],
      fallbackRepeat: [1, 1],
    });
  await maybeYield();
  roadSpec(roadH, 'diffuse');
  await maybeYield();
  roadSpec(roadHNormal, 'normal');
  await maybeYield();
  roadSpec(roadHRough, 'roughness');
  await maybeYield();
  roadSpec(roadV, 'diffuse');
  await maybeYield();
  roadSpec(roadVNormal, 'normal');
  await maybeYield();
  roadSpec(roadVRough, 'roughness');
  [roadH, roadV, intersection, roadHNormal, roadVNormal, intersectionNormal, roadHRough, roadVRough, intersectionRough, sidewalk, sidewalkNormal].forEach(
    (t) => (t.anisotropy = anisoHigh),
  );
  await maybeYield();
  attachFileTexture(intersection, {
    url: `${asphalt}-diffuse.jpg`,
    tileMeters: 3.4,
    surface: [12, 12],
    fallbackRepeat: [1, 1],
  });
  await maybeYield();
  attachFileTexture(intersectionNormal, {
    url: `${asphalt}-normal.jpg`,
    tileMeters: 3.4,
    surface: [12, 12],
    fallbackRepeat: [1, 1],
  });
  await maybeYield();
  attachFileTexture(intersectionRough, {
    url: `${asphalt}-roughness.jpg`,
    tileMeters: 3.4,
    surface: [12, 12],
    fallbackRepeat: [1, 1],
  });
  await maybeYield();
  attachFileTexture(sidewalk, {
    url: `${pavement}-diffuse.jpg`,
    tileMeters: 1.8,
    surface: [44, 44],
    fallbackRepeat: [4, 4],
  });
  await maybeYield();
  attachFileTexture(sidewalkNormal, {
    url: `${pavement}-normal.jpg`,
    tileMeters: 1.8,
    surface: [44, 44],
    fallbackRepeat: [4, 4],
  });
  await maybeYield();
  attachFileTexture(sidewalkRough, {
    url: `${pavement}-roughness.jpg`,
    tileMeters: 1.8,
    surface: [44, 44],
    fallbackRepeat: [4, 4],
  });

  await maybeYield();
  const egyptFlag = finalizeTexture(makeEgyptFlagCanvas(), aniso, true, 1, 1);
  await maybeYield();
  egyptFlag.wrapS = THREE.ClampToEdgeWrapping;
  await maybeYield();
  egyptFlag.wrapT = THREE.ClampToEdgeWrapping;

  await maybeYield();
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
    loadedTextures.forEach((t) => t.dispose());
    Object.values(brandAssets).forEach((s) => {
      s.onAspectReady.length = 0;
      s.onTextureReady.length = 0;
      s.texture.dispose();
    });
  };

  await maybeYield();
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
