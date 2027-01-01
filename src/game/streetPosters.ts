import * as THREE from 'three';
import type { BrandAssetSlot } from './textures';
import { buildSignBoard } from './signBoards';

/**
 * Kareem's street advertising.
 *
 * Four posters he drew and sent with the shop signs, and the reason they are
 * their own pass: three of them are not sign-shaped. A sign board is a wide
 * fascia above a door; these are a portrait app ad, a wide car hoarding, a
 * square cheese ad and a portrait film poster. Stretching any of them to fit a
 * shopfront board would be his drawing made to look wrong, which is worse than
 * the blank wall it replaced.
 *
 * So each one goes where its own shape belongs: the two wides stand on their
 * own posts beside a driven road, where a billboard belongs, and the two
 * portraits are mounted flat on a wall a player walks past, at poster height,
 * inside a frame, with the art kept at its own proportions.
 *
 * Everything here is mounted after the city's static-merge pass, so these
 * boards keep their own material and their own lit face for the night pass.
 */

export interface PosterBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface StreetAdOptions {
  scene: THREE.Scene;
  neonMats: THREE.MeshStandardMaterial[];
  slots: {
    momtaz: BrandAssetSlot;
    geely: BrandAssetSlot;
    obour: BrandAssetSlot;
    melhama: BrandAssetSlot;
  };
  /** The neighbourhood grocer, on the market row. The square ad goes on its front. */
  grocer?: PosterBounds;
  /** The electronics shop. The film poster goes on its front, at street level. */
  techShop?: PosterBounds;
}

const POST_MAT = new THREE.MeshStandardMaterial({ color: 0x4a4a48, roughness: 0.62, metalness: 0.35 });

/**
 * A billboard on two posts: the shape a wide ad wants. The board is framed and
 * lit, the posts are plain steel, and the whole thing is 2.4 m to the board's
 * underside so a player walks under it rather than into it.
 */
function roadsideHoarding(
  slot: BrandAssetSlot,
  opts: { x: number; z: number; yaw: number; width: number; height: number; underside?: number },
): THREE.Group {
  const g = new THREE.Group();
  g.name = `hoarding-${slot.key}`;
  g.position.set(opts.x, 0, opts.z);
  g.rotation.y = opts.yaw;

  const underside = opts.underside ?? 2.4;
  const board = buildSignBoard(slot, {
    width: opts.width,
    height: opts.height,
    depth: 0.18,
    frame: 0x2a2a28,
    border: 0.12,
    emissiveIntensity: 0.32,
  });
  board.group.position.set(0, underside + opts.height / 2, 0);
  g.add(board.group);

  const postH = underside + opts.height - 0.2;
  for (const px of [-(opts.width / 2 - 0.5), opts.width / 2 - 0.5]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, postH, 0.18), POST_MAT);
    post.position.set(px, postH / 2, 0);
    post.castShadow = true;
    g.add(post);
  }
  const foot = new THREE.Mesh(
    new THREE.BoxGeometry(opts.width + 0.6, 0.14, 0.5),
    new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.95 }),
  );
  foot.position.set(0, 0.07, 0);
  foot.receiveShadow = true;
  g.add(foot);
  return g;
}

/**
 * A poster on a wall. `side` names which wall of the box it hangs on, and the
 * board stands 6 cm proud of it so the frame is not buried in the render wall.
 */
function wallPoster(
  slot: BrandAssetSlot,
  bounds: PosterBounds,
  opts: { side: 'north' | 'south' | 'east' | 'west'; offset: number; y: number; width: number; height: number },
): THREE.Group {
  const g = new THREE.Group();
  g.name = `poster-${slot.key}`;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  let x = cx;
  let z = cz;
  let yaw = 0;
  // The registered bounds are the room shell; the cladding, awning and window
  // frames stand proud of it, so a board at the shell face is buried inside the
  // wall. 0.45 m clears the deepest shopfront reveal on this street.
  const proud = 0.45;
  if (opts.side === 'south') {
    z = bounds.maxZ + proud;
    x = cx + opts.offset;
    yaw = 0;
  } else if (opts.side === 'north') {
    z = bounds.minZ - proud;
    x = cx + opts.offset;
    yaw = Math.PI;
  } else if (opts.side === 'east') {
    x = bounds.maxX + proud;
    z = cz + opts.offset;
    yaw = Math.PI / 2;
  } else {
    x = bounds.minX - proud;
    z = cz + opts.offset;
    yaw = -Math.PI / 2;
  }
  g.position.set(x, opts.y, z);
  g.rotation.y = yaw;

  const board = buildSignBoard(slot, {
    width: opts.width,
    height: opts.height,
    depth: 0.1,
    frame: 0x24231f,
    border: 0.07,
    // A poster on a wall is lit by the street, not switched on like a fascia.
    emissiveIntensity: 0.22,
  });
  g.add(board.group);
  return g;
}

export function addStreetAdvertising(opts: StreetAdOptions): void {
  const { scene, neonMats, slots } = opts;

  // 1. Geely: a wide hoarding on the market row's pavement, facing the street
  // the shops front onto. The arterial was tried first and rejected: the stretch
  // that looked open on the map is a pavement under a bridge approach with a
  // building wall right behind it, so a board there stands in a slot a player
  // never sees and a camera cannot photograph.
  const geely = roadsideHoarding(slots.geely, {
    x: -152,
    z: -6.0,
    yaw: 0,
    width: 7.2,
    height: 4.0,
    underside: 2.5,
  });
  scene.add(geely);

  // 2. Elhad El Momtaz: portrait art, so a portrait billboard rather than a
  // stretched wide one. Beside the Geely board on the same pavement, so the two
  // read as a pair of street ads rather than two lone boards.
  const momtaz = roadsideHoarding(slots.momtaz, {
    x: -158.5,
    z: -6.0,
    yaw: 0,
    width: 3.4,
    height: 4.4,
    underside: 2.3,
  });
  scene.add(momtaz);

  // 3. Obour Land: square, and a cheese ad belongs on the grocer. Its front
  // wall, to the east of the door, at the height a poster hangs.
  if (opts.grocer) {
    scene.add(
      wallPoster(slots.obour, opts.grocer, { side: 'south', offset: 3.4, y: 1.9, width: 1.8, height: 1.8 }),
    );
  }

  // 4. Melhama El Wakala: portrait film poster, on the wall of a shop a player
  // walks past, at eye height so the cast reads from the pavement.
  if (opts.techShop) {
    scene.add(
      wallPoster(slots.melhama, opts.techShop, { side: 'west', offset: 0, y: 1.75, width: 1.5, height: 2.25 }),
    );
  }
}
