import * as THREE from 'three';
import { FitOutBatch, makeCanvasTexture } from './fitout';
import { createMenuBoard } from './menuBoard';

/**
 * Fit-out for مطعم الجيار, Tamer El-Gayyar's grill restaurant.
 *
 * This is the one food room in the city that belongs to a man the player
 * meets, so it is dressed like a working grill house rather than a chain: the
 * charcoal grill and its hood on the back wall with the counter in front of
 * it, a tiled splashback blackened above the coals, trays of kofta and rice in
 * the display case, plastic stools at formica tables, a floor that has been
 * walked on for years, and the printed menu lit on the long right wall where a
 * customer queuing at the counter reads it.
 *
 * Additive, like the café: the shell and the counter are already standing and
 * everything here lines up with the counter it got.
 */
export interface GayyarFitOutCtx {
  group: THREE.Group;
  collider: (lx: number, lz: number, w: number, d: number, h?: number) => void;
  dims: { w: number; d: number; h: number; wallThick: number };
  counter: { w: number; z: number; d: number; x?: number };
  mats: {
    innerWall: THREE.Material;
    glass: THREE.Material;
    wood: THREE.Material;
    dark: THREE.Material;
    accent: THREE.Material;
  };
}

const CEILING_Y = 3.2;

/** Worn quarry tiles: a warm floor with the grease and scuff of a grill room. */
function makeWornFloorTexture(): THREE.CanvasTexture {
  const px = 512;
  return makeCanvasTexture(px, px, (ctx, w, h) => {
    const n = 4;
    const s = w / n;
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const shade = 0.82 + ((x * 7 + y * 13) % 5) * 0.03;
        const r = Math.round(150 * shade);
        const g = Math.round(126 * shade);
        const b = Math.round(102 * shade);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x * s, y * s, s, s);
        // grout, dark with age
        ctx.fillStyle = 'rgba(30,20,12,0.55)';
        ctx.fillRect(x * s, y * s, s, 4);
        ctx.fillRect(x * s, y * s, 4, s);
      }
    }
    // Grease and foot traffic: soft dark blotches, never a repeating pattern.
    for (let i = 0; i < 60; i += 1) {
      const cx = Math.random() * w;
      const cy = Math.random() * h;
      const rad = 8 + Math.random() * 42;
      const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, rad);
      g.addColorStop(0, 'rgba(40,26,14,0.16)');
      g.addColorStop(1, 'rgba(40,26,14,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 30; i += 1) {
      ctx.strokeStyle = `rgba(240,232,214,${0.04 + Math.random() * 0.05})`;
      ctx.lineWidth = 1 + Math.random() * 2;
      ctx.beginPath();
      const sx = Math.random() * w;
      const sy = Math.random() * h;
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (Math.random() - 0.5) * 90, sy + (Math.random() - 0.5) * 90);
      ctx.stroke();
    }
  });
}

/** Small glazed wall tiles for the splashback behind the grill. */
function makeSplashbackTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const n = 8;
    const s = w / n;
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const t = 0.9 + ((x * 5 + y * 11) % 4) * 0.025;
        ctx.fillStyle = `rgb(${Math.round(226 * t)},${Math.round(230 * t)},${Math.round(220 * t)})`;
        ctx.fillRect(x * s, y * s, s, s);
        ctx.fillStyle = 'rgba(120,120,110,0.5)';
        ctx.fillRect(x * s, y * s, s, 2);
        ctx.fillRect(x * s, y * s, 2, s);
      }
    }
    // Soot fanning up the wall from the coals.
    const g = ctx.createLinearGradient(0, h, 0, h * 0.25);
    g.addColorStop(0, 'rgba(28,22,16,0.5)');
    g.addColorStop(1, 'rgba(28,22,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, h * 0.25, w, h * 0.75);
  });
}

/** The order rail: slips of paper clipped above the pass. */
function makeTicketTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(128, 96, (ctx, w, h) => {
    ctx.fillStyle = '#f4efe2';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3b3b3b';
    for (let i = 0; i < 6; i += 1) {
      ctx.fillRect(10, 12 + i * 12, 30 + Math.random() * 70, 3);
    }
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(10, 80, 46, 3);
  });
}

export function fitOutGayyar(ctx: GayyarFitOutCtx): void {
  const b = new FitOutBatch();
  const { w, d, wallThick } = ctx.dims;
  const cx = ctx.counter.x ?? 0;
  const cw = ctx.counter.w;
  const cz = ctx.counter.z;
  const cd = ctx.counter.d;
  const frontZ = d / 2 - wallThick;
  const backZ = -d / 2 + wallThick;
  const leftX = -w / 2 + wallThick;
  const rightX = w / 2 - wallThick;
  const top = 1.29;

  const wood = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.72 });
  const formica = new THREE.MeshStandardMaterial({ color: 0xd9cfb8, roughness: 0.45 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.34, metalness: 0.82 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.55, metalness: 0.3 });
  const plastic = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.6 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08b3c, roughness: 0.35, metalness: 0.85 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xffe9c4, emissive: 0xffca7a, emissiveIntensity: 1.2, roughness: 0.5 });
  const coals = new THREE.MeshStandardMaterial({ color: 0x3a1d10, emissive: 0xff5a14, emissiveIntensity: 1.5, roughness: 0.9 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xdcd3c2, roughness: 0.95, emissive: 0x2a2620, emissiveIntensity: 0.5 });

  // --- Floor -------------------------------------------------------------
  const floorTex = makeWornFloorTexture();
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(w / 2.4, d / 2.4);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.5, metalness: 0.04 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.145, 0);
  ctx.group.add(floor);

  // A drain in the middle of the floor, and a mat at the door: the two things
  // that say a floor gets washed down at the end of the night.
  b.cyl(dark, 0.16, 0.16, 0.02, 12, 1.4, 0.152, 1.9);
  for (let s = 0; s < 4; s += 1) {
    b.box(steel, 0.28, 0.008, 0.03, 1.4, 0.158, 1.78 + s * 0.08);
  }
  b.box(new THREE.MeshStandardMaterial({ color: 0x3f3a33, roughness: 0.95 }), 1.6, 0.02, 0.8, 0, 0.155, frontZ - 0.55);

  // --- Plaster and the tiled splashback ----------------------------------
  const plaster = new THREE.MeshStandardMaterial({ color: 0xd8cbb2, roughness: 0.96 });
  b.box(plaster, w - 0.1, CEILING_Y, 0.02, 0, CEILING_Y / 2, backZ + 0.01);
  b.box(plaster, 0.02, CEILING_Y, d - 0.1, leftX + 0.01, CEILING_Y / 2, 0);
  b.box(plaster, 0.02, CEILING_Y, d - 0.1, rightX - 0.01, CEILING_Y / 2, 0);
  const doorHalfW = 2.0;
  const frontSegW = (w - doorHalfW * 2) / 2;
  b.box(plaster, frontSegW, CEILING_Y, 0.02, -w / 2 + frontSegW / 2, CEILING_Y / 2, frontZ - 0.01);
  b.box(plaster, frontSegW, CEILING_Y, 0.02, w / 2 - frontSegW / 2, CEILING_Y / 2, frontZ - 0.01);

  const splashTex = makeSplashbackTexture();
  splashTex.wrapS = THREE.RepeatWrapping;
  splashTex.wrapT = THREE.RepeatWrapping;
  splashTex.repeat.set(3, 1.6);
  const splash = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 1.7),
    new THREE.MeshStandardMaterial({ map: splashTex, roughness: 0.35 }),
  );
  splash.position.set(-1.1, 2.1, backZ + 0.06);
  ctx.group.add(splash);

  // --- The grill line on the back wall ------------------------------------
  // A brick-and-steel charcoal grill under a stainless hood, with the fire
  // visible through the front so the room has a second light source.
  const grillX = -1.1;
  b.box(dark, 1.9, 0.95, 0.72, grillX, 0.62, backZ + 0.42);
  b.box(coals, 1.62, 0.12, 0.52, grillX, 1.06, backZ + 0.42);
  for (let g2 = 0; g2 < 9; g2 += 1) {
    b.box(dark, 0.03, 0.05, 0.5, grillX - 0.72 + g2 * 0.18, 1.14, backZ + 0.42);
  }
  // Skewers of kofta resting over the coals.
  for (let k = 0; k < 6; k += 1) {
    b.box(new THREE.MeshStandardMaterial({ color: 0x6b3a1f, roughness: 0.85 }), 0.09, 0.07, 0.42, grillX - 0.6 + k * 0.24, 1.2, backZ + 0.42);
  }
  const hoodMat = new THREE.MeshStandardMaterial({ color: 0x8d949c, roughness: 0.3, metalness: 0.9 });
  b.box(hoodMat, 2.2, 0.5, 0.9, grillX, 2.6, backZ + 0.5);
  b.box(hoodMat, 2.2, 0.35, 0.06, grillX, 2.35, backZ + 0.94);
  b.box(hoodMat, 0.9, 0.9, 0.9, grillX, 3.05, backZ + 0.5);
  b.box(steel, 2.1, 0.05, 0.85, grillX, 2.32, backZ + 0.5);
  b.box(glow, 2.0, 0.04, 0.06, grillX, 2.3, backZ + 0.9);

  // Prep bench beside the grill, with trays, knives and a bowl of onion.
  b.box(steel, 2.4, 0.9, 0.62, 1.9, 0.6, backZ + 0.4);
  b.box(steel, 2.5, 0.06, 0.68, 1.9, 1.08, backZ + 0.4);
  for (let t = 0; t < 4; t += 1) {
    b.box(steel, 0.5, 0.08, 0.36, 1.05 + t * 0.58, 1.15, backZ + 0.4);
    b.box(new THREE.MeshStandardMaterial({ color: t % 2 === 0 ? 0x8a4b23 : 0xc9a06a, roughness: 0.85 }), 0.44, 0.07, 0.3, 1.05 + t * 0.58, 1.21, backZ + 0.4);
  }
  b.cyl(steel, 0.16, 0.13, 0.16, 14, 3.05, 1.19, backZ + 0.4);
  b.box(cream, 0.34, 0.02, 0.1, 2.5, 1.13, backZ + 0.55);

  // Gas bottles, a crate of charcoal and a mop bucket in the corner.
  for (const [gx, gz] of [[leftX + 0.55, backZ + 0.6], [leftX + 1.05, backZ + 0.75]] as Array<[number, number]>) {
    b.cyl(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.5, metalness: 0.4 }), 0.19, 0.19, 0.78, 12, gx, 0.53, gz);
    b.cyl(steel, 0.06, 0.06, 0.12, 8, gx, 0.98, gz);
  }
  b.box(wood, 0.62, 0.4, 0.46, leftX + 0.5, 0.34, backZ + 1.7);
  b.box(new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 1 }), 0.56, 0.08, 0.4, leftX + 0.5, 0.57, backZ + 1.7);
  b.cyl(plastic, 0.2, 0.17, 0.34, 12, rightX - 0.55, 0.32, frontZ - 0.6);
  b.cyl(steel, 0.03, 0.03, 1.3, 8, rightX - 0.55, 0.85, frontZ - 0.6, { z: 0.25 });

  // --- The display case on the counter -----------------------------------
  b.box(steel, cw - 0.5, 0.06, 0.6, cx, top + 0.03, cz - 0.02);
  b.box(ctx.mats.glass, cw - 0.5, 0.44, 0.02, cx, top + 0.28, cz + 0.28);
  b.box(ctx.mats.glass, cw - 0.5, 0.02, 0.6, cx, top + 0.5, cz - 0.02);
  for (let p = 0; p < 5; p += 1) {
    const px = cx - cw / 2 + 0.7 + p * 1.1;
    b.box(steel, 0.7, 0.05, 0.44, px, top + 0.09, cz - 0.02);
    // A rim round the tray: without it the food is a pale slab in a glass box.
    b.box(steel, 0.68, 0.03, 0.02, px, top + 0.14, cz - 0.23);
    b.box(steel, 0.68, 0.03, 0.02, px, top + 0.14, cz + 0.19);
    b.box(steel, 0.02, 0.03, 0.42, px - 0.34, top + 0.14, cz - 0.02);
    b.box(steel, 0.02, 0.03, 0.42, px + 0.34, top + 0.14, cz - 0.02);
    const foodColor = [0x8a4b23, 0xd9a441, 0x6b3a1f, 0xe0b060, 0x9a5a28][p];
    b.box(new THREE.MeshStandardMaterial({ color: foodColor, roughness: 0.85 }), 0.62, 0.08, 0.36, px, top + 0.15, cz - 0.02);
    // Skewers or a spoon laid across the tray, so each one is not a flat plane.
    b.box(steel, 0.5, 0.015, 0.03, px, top + 0.2, cz - 0.02);
  }
  // Rice pot and a stack of takeaway boxes at the pass.
  b.cyl(steel, 0.26, 0.22, 0.3, 14, cx + cw / 2 - 0.7, top + 0.18, cz - 0.1);
  b.cyl(glow, 0.24, 0.24, 0.02, 14, cx + cw / 2 - 0.7, top + 0.34, cz - 0.1);
  for (let bx2 = 0; bx2 < 6; bx2 += 1) {
    b.box(cream, 0.3, 0.06, 0.22, cx + cw / 2 - 1.5, top + 0.03 + bx2 * 0.06, cz - 0.05);
  }

  // --- Ticket rail over the pass -----------------------------------------
  b.box(brass, cw - 1.0, 0.03, 0.03, cx, 2.35, cz - 0.3);
  const ticketTex = makeTicketTexture();
  for (let t2 = 0; t2 < 5; t2 += 1) {
    const slip = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 0.12),
      new THREE.MeshBasicMaterial({ map: ticketTex, transparent: true, opacity: 0.95 }),
    );
    slip.position.set(cx - 1.6 + t2 * 0.8, 2.27, cz - 0.3);
    ctx.group.add(slip);
  }

  // --- The menu board on the long right wall ------------------------------
  // 1.12 x 1.5 m at reading distance, on the clear stretch of wall a customer
  // faces while queuing at the counter. Nothing stands in front of it.
  ctx.group.add(
    createMenuBoard({
      imagePath: '/ads/gayyarMenu.jpg',
      width: 1.12,
      height: 1.5,
      x: rightX - 0.02,
      y: 1.55,
      z: 0.9,
      ry: -Math.PI / 2,
      light: { color: 0xffd9a0, intensity: 5, distance: 4 },
    }),
  );

  // --- Tables and stools --------------------------------------------------
  const tables: Array<[number, number]> = [
    [-3.4, 1.5], [-3.4, 3.0], [-0.6, 2.2], [2.2, 2.4],
  ];
  for (const [tx, tz] of tables) {
    b.box(steel, 0.06, 0.72, 0.06, tx, 0.5, tz);
    b.box(steel, 0.5, 0.05, 0.5, tx, 0.16, tz);
    b.box(formica, 0.78, 0.06, 0.78, tx, 0.9, tz);
    b.box(wood, 0.8, 0.02, 0.8, tx, 0.85, tz);
    ctx.collider(tx, tz, 0.95, 0.95, 0.9);
    for (const [sx, sz] of [[-0.62, 0], [0.62, 0], [0, -0.62], [0, 0.62]] as Array<[number, number]>) {
      b.box(plastic, 0.34, 0.04, 0.34, tx + sx, 0.46, tz + sz);
      for (const [lx2, lz2] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]] as Array<[number, number]>) {
        b.box(plastic, 0.03, 0.44, 0.03, tx + sx + lx2, 0.24, tz + sz + lz2);
      }
    }
    // A bottle of water and a napkin holder on each table.
    b.cyl(new THREE.MeshStandardMaterial({ color: 0xd6e6ee, roughness: 0.2, transparent: true, opacity: 0.7 }), 0.05, 0.05, 0.22, 10, tx + 0.18, 1.05, tz - 0.1);
    b.box(steel, 0.12, 0.09, 0.12, tx - 0.2, 0.98, tz + 0.14);
  }

  // --- Drinks fridge, water cooler, extinguisher --------------------------
  b.box(steel, 0.72, 1.9, 0.66, rightX - 0.42, 1.08, frontZ - 1.0);
  b.box(ctx.mats.glass, 0.03, 1.5, 0.54, rightX - 0.78, 1.15, frontZ - 1.0);
  b.box(dark, 0.03, 1.56, 0.6, rightX - 0.75, 1.15, frontZ - 1.0);
  b.box(steel, 0.05, 1.5, 0.04, rightX - 0.78, 1.15, frontZ - 1.28);
  b.box(steel, 0.05, 1.5, 0.04, rightX - 0.78, 1.15, frontZ - 0.72);
  b.box(steel, 0.05, 0.04, 0.58, rightX - 0.78, 1.9, frontZ - 1.0);
  b.box(steel, 0.05, 0.04, 0.58, rightX - 0.78, 0.4, frontZ - 1.0);
  b.box(brass, 0.04, 0.5, 0.04, rightX - 0.82, 1.3, frontZ - 0.78);
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      b.cyl(new THREE.MeshStandardMaterial({ color: [0x2f6b3a, 0xb3382f, 0xd9a733][(row + col) % 3], roughness: 0.45 }), 0.05, 0.05, 0.22, 8, rightX - 0.42, 0.6 + row * 0.42, frontZ - 1.26 + col * 0.14);
    }
  }
  ctx.collider(rightX - 0.42, frontZ - 1.0, 0.8, 0.72, 1.9);
  b.cyl(cream, 0.22, 0.22, 0.9, 14, leftX + 0.4, 0.6, frontZ - 1.4);
  b.cyl(new THREE.MeshStandardMaterial({ color: 0x2f6b9a, roughness: 0.3, transparent: true, opacity: 0.8 }), 0.2, 0.2, 0.34, 14, leftX + 0.4, 1.24, frontZ - 1.4);
  const extMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5 });
  b.box(steel, 0.06, 0.34, 0.16, rightX - 0.05, 1.05, -1.8);
  b.cyl(extMat, 0.09, 0.09, 0.46, 10, rightX - 0.14, 1.05, -1.8);
  b.cyl(dark, 0.035, 0.035, 0.12, 8, rightX - 0.14, 1.33, -1.8);
  b.box(dark, 0.05, 0.03, 0.03, rightX - 0.14, 1.3, -1.74);
  b.box(dark, 0.03, 0.3, 0.03, rightX - 0.14, 1.18, -1.72);

  // --- Ceiling: a dropped board with beams and warm pendants --------------
  b.box(ceilingMat, w - 0.5, 0.1, d - 0.5, 0, CEILING_Y, 0);
  for (let bx3 = -w / 2 + 2.2; bx3 < w / 2 - 0.4; bx3 += 2.4) {
    b.box(wood, 0.14, 0.16, d - 0.5, bx3, CEILING_Y - 0.13, 0);
  }
  for (let l = 0; l < 3; l += 1) {
    const lx3 = -2.6 + l * 2.6;
    b.cyl(dark, 0.012, 0.012, 0.5, 6, lx3, CEILING_Y - 0.3, 1.9);
    b.cone(brass, 0.22, 0.24, 14, lx3, CEILING_Y - 0.66, 1.9);
    b.sphere(glow, 0.085, 12, lx3, CEILING_Y - 0.76, 1.9);
  }

  // --- Light: the fire, the hood strip, one warm pool over the tables -----
  const fire = new THREE.PointLight(0xff7a2a, 9, 4.5, 2);
  fire.position.set(grillX, 1.5, backZ + 0.9);
  ctx.group.add(fire);
  const room = new THREE.PointLight(0xfff0d0, 14, 9, 2);
  room.position.set(0, CEILING_Y - 0.75, 1.6);
  ctx.group.add(room);
  const pass = new THREE.PointLight(0xffd9a0, 8, 5, 2);
  pass.position.set(cx, 2.1, cz + 0.2);
  ctx.group.add(pass);

  b.flush(ctx.group);
}
