import * as THREE from 'three';
import type { BrandAssetSlot } from './textures';

/**
 * Real sign artwork on a shop's signboard.
 *
 * Every shop in this city draws its sign in code: an Arabic title, a Latin line
 * under it, on a painted fascia. That is fine as a placeholder and it is what
 * the city has had, but Kareem is drawing the real signs now, so the boards have
 * to be able to carry a picture instead.
 *
 * This is that path, built once and used a shop at a time: give it a brand-asset
 * slot (which already loads, downsizes and falls back to a drawn canvas) and the
 * box the art has to fit inside, and it returns a framed board whose face is the
 * artwork at the artwork's own proportions. Nothing is cropped and nothing is
 * stretched: the frame takes up the slack, the way a real fascia does.
 *
 * The face is lit rather than merely coloured. The city runs a night pass that
 * takes every registered neon material from 0.45 to 1.8, so a sign pushed into
 * that list stays readable after dark - which is the whole point of a sign.
 */

export interface SignBoardOptions {
  /** Widest the board may be, in metres. The board narrows to the art. */
  width: number;
  /** Height of the board, frame included. */
  height: number;
  /** How deep the frame box is. Default 0.24, the shopfront board's depth. */
  depth?: number;
  /** Colour of the frame behind and around the art. */
  frame?: number;
  /** Frame width around the art, in metres. Default 0.11, a shopfront fascia. */
  border?: number;
  /**
   * How hard the face is lit at rest. Default 0.45, which is a sign. A framed
   * portrait on a wall wants less: it is lit, not switched on.
   */
  emissiveIntensity?: number;
}

export interface SignBoardResult {
  group: THREE.Group;
  /** The lit face, for the night pass to brighten. */
  material: THREE.MeshStandardMaterial;
  /** The art panel as it ended up, after fitting. Updated when the image loads. */
  art: { width: number; height: number };
}

export function buildSignBoard(slot: BrandAssetSlot, opts: SignBoardOptions): SignBoardResult {
  const group = new THREE.Group();
  group.name = `sign-board-${slot.key}`;
  const depth = opts.depth ?? 0.24;

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: opts.frame ?? 0x1b1a18, roughness: 0.72, metalness: 0.15 }),
  );
  frame.receiveShadow = true;
  group.add(frame);

  const material = new THREE.MeshStandardMaterial({
    map: slot.texture,
    emissiveMap: slot.texture,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: opts.emissiveIntensity ?? 0.45,
    roughness: 0.62,
    metalness: 0.05,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  face.name = 'sign-art';
  group.add(face);

  const art = { width: 0, height: 0 };
  const fit = () => {
    // The board is the art plus a frame, never the art stretched to a box: a
    // 2.4:1 sign on a 6:1 fascia would otherwise float in the middle of a dark
    // band. The frame takes 0.11 m all round, and the board narrows to suit.
    const border = opts.border ?? 0.11;
    const aspect = Math.max(0.2, slot.aspect);
    let artH = Math.max(0.3, opts.height - border * 2);
    let artW = artH * aspect;
    if (artW + border * 2 > opts.width) {
      artW = Math.max(0.3, opts.width - border * 2);
      artH = artW / aspect;
    }
    frame.scale.set(artW + border * 2, artH + border * 2, depth);
    face.scale.set(artW, artH, 1);
    face.position.set(0, 0, depth / 2 + 0.005);
    art.width = artW;
    art.height = artH;
  };
  fit();

  // The image arrives after the city is built, and its proportions are only
  // known then - the artwork is 2.4:1 and the board it goes on is 6:1, so the
  // panel has to be re-fitted rather than guessed from the default aspect.
  slot.onTextureReady.push((tex, aspect) => {
    material.map = tex;
    material.emissiveMap = tex;
    material.needsUpdate = true;
    slot.aspect = aspect;
    fit();
  });

  return { group, material, art };
}
