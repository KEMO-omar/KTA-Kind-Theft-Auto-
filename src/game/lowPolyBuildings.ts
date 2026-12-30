import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Modern low-poly buildings, generated rather than assembled.
 *
 * Style rules this file is written to:
 * - Real proportions. A storey is 3.05 m and a bay is 3.2 m, so a floor reads as
 *   a floor and a window as a window.
 * - Clean silhouettes and straight edges. Low polygon count because the form is
 *   deliberate, not because the budget ran out.
 * - Flat shading, one controlled palette, carried as vertex colours so a whole
 *   block is one draw call and one material.
 * - Cairo, not a render: warm dusty walls, a dirty plinth at every base, cloth
 *   awnings over the shops, and a roof silhouette against the sky.
 */

const BAY = 3.2;
const STOREY = 3.05;

export const BUILDING_PALETTE = {
  /** Wall tones, warm and dusty rather than white. */
  wallSand: 0xcfb389,
  wallOchre: 0xc6a068,
  wallClay: 0xbda88b,
  wallBone: 0xd8ccb2,
  /** Every building gets this at the base: the bottom metre of a Cairo facade is dirty. */
  plinth: 0x8d8070,
  trim: 0xe4dbc6,
  concrete: 0xa9a49a,
  glass: 0x24313a,
  glassLit: 0x4e6a77,
  shutter: 0x7d858c,
  metal: 0x6d7075,
  /** Cloth. The street's colour comes from these. */
  awningRust: 0xa8452f,
  awningGreen: 0x2f6b4f,
  awningBlue: 0x35586e,
  awningCream: 0xcfc3a4,
} as const;

type ColorKey = keyof typeof BUILDING_PALETTE;

interface Part {
  geometry: THREE.BufferGeometry;
  color: number;
}

function paint(geometry: THREE.BufferGeometry, color: number): Part {
  return { geometry, color };
}

function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, rotY = 0, rotX = 0): Part {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return paint(g, color);
}

function cylinder(rTop: number, rBottom: number, h: number, segments: number, color: number, x = 0, y = 0, z = 0): Part {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
  g.translate(x, y, z);
  return paint(g, color);
}

export type BuildingStyle = 'shops' | 'apartments' | 'offices';

export interface LowPolyBuildingSpec {
  bays: number;
  depth: number;
  floors: number;
  seed: number;
  front?: 'north' | 'south' | 'east' | 'west';
  tone?: ColorKey;
  style?: BuildingStyle;
}

function rng(seed: number): () => number {
  let s = (seed * 2654435761 + 12345) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function mergeParts(parts: Part[]): THREE.BufferGeometry {
  const geos: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color(part.color);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  merged.computeVertexNormals();
  return merged;
}

export function buildingMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    metalness: 0.02,
  });
}

/**
 * A window: a frame panel a hair proud of the wall, then the glass a hair proud
 * of that. The border is what stops the opening reading as a sticker, and it
 * costs two boxes instead of a hole in the wall.
 */
function windowBay(
  parts: Part[],
  cx: number,
  cy: number,
  cz: number,
  rotY: number,
  width: number,
  height: number,
  glass: number,
  trim: number,
): void {
  const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  const nx = dir.x;
  const nz = dir.z;
  parts.push(box(width + 0.2, height + 0.2, 0.05, trim, cx + nx * 0.025, cy, cz + nz * 0.025, rotY));
  parts.push(box(width, height, 0.05, glass, cx + nx * 0.05, cy, cz + nz * 0.05, rotY));
  parts.push(box(width + 0.28, 0.09, 0.2, trim, cx + nx * 0.08, cy - height / 2 - 0.1, cz + nz * 0.08, rotY));
}

export function buildLowPolyBuilding(spec: LowPolyBuildingSpec): {
  geometry: THREE.BufferGeometry;
  triangles: number;
  height: number;
  width: number;
  depth: number;
} {
  const bays = Math.max(2, Math.round(spec.bays));
  const depthBays = Math.max(2, Math.round(spec.depth));
  const floors = Math.max(1, Math.round(spec.floors));
  const rand = rng(spec.seed);
  const front = spec.front ?? 'south';
  const style: BuildingStyle = spec.style ?? 'apartments';
  const tone = BUILDING_PALETTE[spec.tone ?? 'wallSand'];
  const parts: Part[] = [];

  const W = bays * BAY;
  const D = depthBays * BAY;
  const H = floors * STOREY;
  const groundH = STOREY * 1.12;

  const awnings = [BUILDING_PALETTE.awningRust, BUILDING_PALETTE.awningGreen, BUILDING_PALETTE.awningBlue, BUILDING_PALETTE.awningCream];

  parts.push(box(W, H, D, tone, 0, H / 2, 0));

  // Plinth: the dirty metre at the base of every facade.
  parts.push(box(W + 0.12, 1.0, D + 0.12, BUILDING_PALETTE.plinth, 0, 0.5, 0));

  // Parapet band, proud, so the roofline has an edge against the sky.
  const parapetH = 0.85;
  parts.push(box(W + 0.26, parapetH, D + 0.26, BUILDING_PALETTE.trim, 0, H + parapetH / 2, 0));

  const faces: Array<{ key: 'south' | 'north' | 'east' | 'west'; rotY: number; along: number; offset: number }> = [
    { key: 'south', rotY: 0, along: bays, offset: D / 2 },
    { key: 'north', rotY: Math.PI, along: bays, offset: D / 2 },
    { key: 'east', rotY: Math.PI / 2, along: depthBays, offset: W / 2 },
    { key: 'west', rotY: -Math.PI / 2, along: depthBays, offset: W / 2 },
  ];

  // Which bay of the street face gets the door.
  const doorBay = Math.floor(bays / 2);

  for (const face of faces) {
    const isFront = face.key === front;
    const horizontal = face.key === 'south' || face.key === 'north';
    const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), face.rotY);

    for (let bay = 0; bay < face.along; bay++) {
      const t = (bay - (face.along - 1) / 2) * BAY;
      const cx = horizontal ? t : (face.key === 'east' ? face.offset : -face.offset);
      const cz = horizontal ? (face.key === 'south' ? face.offset : -face.offset) : t;
      const groundY = groundH * 0.5;

      // ---------------- ground floor: shops on the street, plainer round the back
      if (isFront && bay === doorBay) {
        // A doorway that reads as a door: recessed dark panel, frame, step.
        parts.push(box(1.5, 2.45, 0.06, BUILDING_PALETTE.glass, cx + dir.x * 0.03, 1.35, cz + dir.z * 0.03, face.rotY));
        parts.push(box(1.78, 2.72, 0.05, BUILDING_PALETTE.trim, cx + dir.x * 0.012, 1.42, cz + dir.z * 0.012, face.rotY));
        parts.push(box(1.95, 0.16, 0.62, BUILDING_PALETTE.concrete, cx + dir.x * 0.28, 0.08, cz + dir.z * 0.28, face.rotY));
      } else if (isFront) {
        const shutter = rand() > 0.45;
        const paneW = BAY - 0.55;
        // Frame first, then the pane, so every shop bay has a visible edge.
        parts.push(box(paneW + 0.22, groundH * 0.6 + 0.22, 0.05, BUILDING_PALETTE.trim, cx + dir.x * 0.02, groundY + 0.1, cz + dir.z * 0.02, face.rotY));
        parts.push(
          box(paneW, groundH * 0.6, 0.06, shutter ? BUILDING_PALETTE.shutter : BUILDING_PALETTE.glass, cx + dir.x * 0.045, groundY + 0.1, cz + dir.z * 0.045, face.rotY),
        );
        if (shutter) {
          // Corrugation: three thin ribs, which is what makes a shutter read.
          for (let r = -1; r <= 1; r++) {
            parts.push(box(paneW, 0.05, 0.02, BUILDING_PALETTE.metal, cx + dir.x * 0.08, groundY + 0.1 + r * 0.45, cz + dir.z * 0.08, face.rotY));
          }
        }
        // Lintel over the shopfront.
        parts.push(box(BAY - 0.15, 0.3, 0.36, BUILDING_PALETTE.trim, cx + dir.x * 0.1, groundH * 0.92, cz + dir.z * 0.1, face.rotY));
        // Cloth awning, tilted, on most bays: the colour of the street.
        if (rand() > 0.25) {
          const cloth = awnings[Math.floor(rand() * awnings.length)];
          parts.push(
            box(BAY - 0.2, 0.08, 1.5, cloth, cx + dir.x * 0.8, groundH * 0.88, cz + dir.z * 0.8, face.rotY, -0.16),
          );
          parts.push(box(BAY - 0.2, 0.34, 0.06, cloth, cx + dir.x * 1.5, groundH * 0.76, cz + dir.z * 1.5, face.rotY));
        }
        parts.push(box(BAY - 0.6, 0.14, 0.5, BUILDING_PALETTE.concrete, cx + dir.x * 0.24, 0.08, cz + dir.z * 0.24, face.rotY));
      } else {
        windowBay(parts, cx, groundY + 0.25, cz, face.rotY, BAY * 0.4, 1.4, BUILDING_PALETTE.glass, BUILDING_PALETTE.trim);
      }

      // ---------------- upper floors
      const balconyChance = style === 'apartments' ? 0.42 : style === 'offices' ? 0.1 : 0.24;
      const wideWindow = style === 'offices';
      for (let f = 1; f < floors; f++) {
        const floorBase = groundH + (f - 1) * STOREY;
        const wy = floorBase + STOREY * 0.56;
        const roll = rand();
        if (roll < balconyChance) {
          parts.push(box(BAY * 0.82, 0.14, 1.15, BUILDING_PALETTE.concrete, cx + dir.x * 0.52, floorBase + 0.12, cz + dir.z * 0.52, face.rotY));
          parts.push(box(BAY * 0.82, 0.62, 0.06, BUILDING_PALETTE.metal, cx + dir.x * 1.05, floorBase + 0.45, cz + dir.z * 1.05, face.rotY));
          windowBay(parts, cx, wy, cz, face.rotY, BAY * 0.36, 1.8, BUILDING_PALETTE.glassLit, BUILDING_PALETTE.trim);
        } else if (wideWindow) {
          windowBay(parts, cx, wy, cz, face.rotY, BAY * 0.72, 1.55, BUILDING_PALETTE.glass, BUILDING_PALETTE.trim);
        } else {
          windowBay(parts, cx, wy, cz, face.rotY, BAY * 0.36, 1.5, BUILDING_PALETTE.glass, BUILDING_PALETTE.trim);
        }
      }
    }
  }

  // ---------------- roof: silhouette against the sky
  const roofY = H + 0.12;
  const tanks = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < tanks; i++) {
    const tx = (rand() - 0.5) * (W - 2.0);
    const tz = (rand() - 0.5) * (D - 2.0);
    parts.push(cylinder(0.44, 0.44, 1.05, 8, BUILDING_PALETTE.metal, tx, roofY + 0.525, tz));
    parts.push(cylinder(0.26, 0.38, 0.2, 8, BUILDING_PALETTE.metal, tx, roofY + 1.15, tz));
  }
  const headW = Math.min(2.4, W * 0.4);
  const headX = (rand() - 0.5) * (W - headW - 1.2);
  parts.push(box(headW, 1.35, 1.9, tone, headX, roofY + 0.675, (rand() - 0.5) * (D - 2.6)));
  parts.push(box(headW * 0.5, 1.1, 0.07, BUILDING_PALETTE.glass, headX, roofY + 0.62, D * 0.5 - 1.3));
  const acCount = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < acCount; i++) {
    parts.push(box(0.72, 0.52, 0.42, BUILDING_PALETTE.trim, (rand() - 0.5) * (W - 1.4), roofY + 0.26, (rand() - 0.5) * (D - 1.4)));
  }
  // Laundry line: tall enough to break the roofline.
  const lineZ = -D * 0.28;
  parts.push(box(0.07, 1.9, 0.07, BUILDING_PALETTE.metal, -W * 0.28, roofY + 0.95, lineZ));
  parts.push(box(0.07, 1.9, 0.07, BUILDING_PALETTE.metal, W * 0.28, roofY + 0.95, lineZ));
  parts.push(box(W * 0.56, 0.03, 0.03, BUILDING_PALETTE.metal, 0, roofY + 1.86, lineZ));
  for (let i = 0; i < 4; i++) {
    const lx = (i - 1.5) * W * 0.12;
    const cloth = i % 2 === 0 ? BUILDING_PALETTE.awningCream : BUILDING_PALETTE.awningRust;
    parts.push(box(0.6, 0.62, 0.03, cloth, lx, roofY + 1.55, lineZ));
  }
  // A satellite dish: a shallow open cylinder, the one curved silhouette on the roof.
  parts.push(cylinder(0.42, 0.42, 0.05, 10, BUILDING_PALETTE.trim, W * 0.22, roofY + 1.25, D * 0.22));

  const geometry = mergeParts(parts);
  const triangles = geometry.attributes.position.count / 3;
  return { geometry, triangles, height: H + parapetH, width: W, depth: D };
}

/**
 * The sittable chair.
 *
 * Seat surface top is exactly CHAIR_SEAT_TOP above the floor the chair stands
 * on. That number is not a style choice: the sit clip's contact point was
 * measured at 0.460 m with both feet flat, and the character side will re-angle
 * legs and feet in the clip for any other height rather than lower the pelvis.
 * So this is the one dimension of the chair that is fixed by someone else.
 *
 * The rest follows the street's own furniture: a warm wood seat and back, a dark
 * iron frame, no arms (the seated pose rests the hands on the thighs, so an
 * armrest would only clip through them), and a back that leans 6 degrees.
 */
export const CHAIR_SEAT_TOP = 0.46;

export function buildSittableChair(): {
  geometry: THREE.BufferGeometry;
  seatTop: number;
  triangles: number;
  width: number;
  depth: number;
  height: number;
} {
  const seatTop = CHAIR_SEAT_TOP;
  const seatThick = 0.05;
  const seatW = 0.44;
  const seatD = 0.42;
  const legH = seatTop - seatThick;
  const wood = 0x8f4a1e;
  const iron = 0x2a241d;
  const parts: Part[] = [];

  // Four legs, set in from the corners so the frame reads as a frame.
  const insetX = seatW / 2 - 0.045;
  const insetZ = seatD / 2 - 0.045;
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].forEach(([sx, sz]) => {
    parts.push(box(0.042, legH, 0.042, iron, sx * insetX, legH / 2, sz * insetZ));
  });

  // The seat slab. Its top face is the 0.460 m surface.
  parts.push(box(seatW, seatThick, seatD, wood, 0, seatTop - seatThick / 2, 0));

  // Back: two posts continuing up from the rear legs, then a slatted panel.
  const backH = 0.38;
  const lean = -0.105; // about 6 degrees
  [-1, 1].forEach((sx) => {
    parts.push(box(0.042, backH, 0.042, iron, sx * insetX, seatTop + backH / 2, -insetZ - 0.02, 0, lean));
  });
  [0.1, 0.2, 0.3].forEach((dy) => {
    parts.push(box(seatW - 0.04, 0.055, 0.028, wood, 0, seatTop + dy, -insetZ - 0.035 - dy * 0.105));
  });

  // A stretcher across the legs: what stops a chair reading as four sticks.
  parts.push(box(seatW - 0.09, 0.028, 0.028, iron, 0, legH * 0.35, -insetZ));
  parts.push(box(seatW - 0.09, 0.028, 0.028, iron, 0, legH * 0.35, insetZ));

  const geometry = mergeParts(parts);
  return {
    geometry,
    seatTop,
    triangles: Math.round(geometry.attributes.position.count / 3),
    width: seatW,
    depth: seatD,
    height: seatTop + backH,
  };
}
