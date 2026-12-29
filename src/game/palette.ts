import * as THREE from 'three';

/**
 * The city palette, closed. Anything that stands in the street takes its colour
 * from here, so the whole map reads as one place instead of a kit of parts.
 *
 * Orange and teal are reserved for the player and the HUD. They are never used
 * for buildings, ground or props.
 */
export const CITY_PALETTE = {
  offWhite: 0xede6da,
  sand: 0xd9c7a7,
  ochre: 0xd8b76a,
  brick: 0xc95f5b,
  olive: 0xa8af6d,
  seaTeal: 0x7fb3ae,
  cement: 0x9a9a94,
} as const;

export const UI_ACCENT = { orange: 0xf59e0b, teal: 0x0f766e } as const;

/** Wall tints, one per facade family, all inside the closed palette. */
export const WALL_TINTS = [
  CITY_PALETTE.offWhite,
  CITY_PALETTE.sand,
  CITY_PALETTE.cement,
  CITY_PALETTE.offWhite,
] as const;

/** Secondary tints used to break up a row of identical buildings. */
export const WALL_VARIATION = [
  CITY_PALETTE.sand,
  CITY_PALETTE.offWhite,
  CITY_PALETTE.cement,
] as const;

/** Foliage: dry Mediterranean olive, never lawn green. */
export const FOLIAGE = {
  canopy: 0x5c6b3c,
  canopyLight: 0x74814a,
  palm: 0x63713f,
  palmLight: 0x7d8a4f,
  hedge: 0x4d5a34,
  trunk: 0x6b533a,
} as const;

export const ROOF_TINT = 0xd0a48c;

/** Deterministic 0..1 from a world position, so a block looks the same every load. */
export const hash01 = (x: number, z: number): number => {
  const n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

/** Pick a wall tint for a building from its position. */
export const wallTintAt = (x: number, z: number, family: number): number => {
  const base = WALL_TINTS[family % WALL_TINTS.length];
  const h = hash01(x, z);
  if (h < 0.55) return base;
  return WALL_VARIATION[Math.floor(h * 10) % WALL_VARIATION.length];
};

export const colour = (hex: number) => new THREE.Color(hex);
