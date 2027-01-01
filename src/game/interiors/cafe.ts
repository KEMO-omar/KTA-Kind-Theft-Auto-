import * as THREE from 'three';
import { FitOutBatch, makeCanvasTexture } from './fitout';
import { createMenuBoard } from './menuBoard';

/**
 * Fit-out for Aseela's Corniche Café.
 *
 * The café is the place the player walks into most often, so it is dressed like
 * a working Egyptian corniche café: a back bar with the espresso machine and the
 * pastry case on the counter, stools at the bar, round tables with cane chairs
 * under pendant lamps, a tiled floor, and the corniche mural on the side wall.
 *
 * It is additive: the shared builder already stands the shell and the counter,
 * so everything here lines up with whatever counter width it got.
 */
export interface CafeFitOutCtx {
  /** The interior group, in interior-local space. */
  group: THREE.Group;
  /** Registers a world-space wall collider from interior-local metres. */
  collider: (lx: number, lz: number, w: number, d: number, h?: number) => void;
  dims: { w: number; d: number; h: number; wallThick: number };
  /** The shared counter, so the dressing lines up with whatever width it got. */
  counter: { w: number; z: number; d: number; x?: number };
  mats: {
    innerWall: THREE.Material;
    glass: THREE.Material;
    wood: THREE.Material;
    dark: THREE.Material;
    accent: THREE.Material;
  };
}

const BRASS = 0xb99247;
/** The café's own ceiling height: the shell is 4.6 m, which is a hall. */
const CEILING_Y = 3.15;
const TILE = 0.6;

/** The menu board over the counter: a chalkboard with a coffee list. */
function makeMenuTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(1024, 320, (ctx, w, h) => {
    ctx.fillStyle = '#141a17';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8a6a3a';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#f6efe0';
    ctx.textAlign = 'center';
    ctx.font = 'bold 62px system-ui, sans-serif';
    ctx.fillText('أصيلة', w / 2, 92);
    ctx.font = '34px system-ui, sans-serif';
    ctx.fillStyle = '#d8cdb4';
    ctx.fillText('قهوة تركي · إسبريسو · نسكافيه · شاي', w / 2, 156);
    ctx.fillText('كشري · فول وطعمية · مشويات', w / 2, 206);
    ctx.fillText('عصير مانجا · ليمون · سحلب', w / 2, 256);
  });
}

/** Tiled floor, laid in the café's brown-and-cream checker. */
function makeCafeTileTexture(): THREE.CanvasTexture {
  const px = 512;
  return makeCanvasTexture(px, px, (ctx, w, h) => {
    const n = 4;
    const s = w / n;
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#8a6a48' : '#c9b391';
        ctx.fillRect(x * s, y * s, s, s);
        ctx.fillStyle = 'rgba(0,0,0,0.07)';
        ctx.fillRect(x * s, y * s + s - 3, s, 3);
      }
    }
  });
}

/** The corniche mural on the side wall: sea, palms and a café awning. */
function makeMuralTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(512, 768, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.55);
    sky.addColorStop(0, '#f3b169');
    sky.addColorStop(1, '#f7e2c0');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h * 0.55);
    ctx.fillStyle = '#2b5d78';
    ctx.fillRect(0, h * 0.55, w, h * 0.45);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 8; i += 1) ctx.fillRect(20, h * 0.58 + i * 34, w - 40, 5);
    ctx.fillStyle = '#1f2a24';
    for (let p = 0; p < 3; p += 1) {
      const px = 60 + p * 150;
      ctx.fillRect(px, h * 0.34, 12, h * 0.24);
      for (let f = 0; f < 5; f += 1) {
        ctx.beginPath();
        ctx.ellipse(px + 6, h * 0.34 - 6 + f * 12, 46 - f * 5, 9, 0.2 - f * 0.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#b45309';
    ctx.fillRect(0, h * 0.9, w, 10);
  });
}

export function fitOutCafe(ctx: CafeFitOutCtx): void {
  const b = new FitOutBatch();
  const { w, d, h, wallThick } = ctx.dims;
  const cx = ctx.counter.x ?? 0;
  const cw = ctx.counter.w;
  const cz = ctx.counter.z;
  const cd = ctx.counter.d;
  const frontZ = d / 2 - wallThick;
  // The shell's wall boxes are centred on the wall line, so the face a player
  // can see is half a wall thickness further in. Everything that hangs on a
  // wall has to start from that face, or it is buried in the plaster.
  const backZ = -d / 2 + wallThick;
  const leftX = -w / 2 + wallThick;
  const rightX = w / 2 - wallThick;
  const top = 1.29; // counter top surface

  const wood = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.62 });
  const cane = new THREE.MeshStandardMaterial({ color: 0xc9a06a, roughness: 0.85 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.32, metalness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x25292f, roughness: 0.5, metalness: 0.3 });
  const brass = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.3, metalness: 0.9 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xe9dfc9, roughness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfe6ef, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.35 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffe2ab, emissiveIntensity: 1.1, roughness: 0.5 });
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0xe9e1d2,
    roughness: 0.96,
    // A little self-lit: under the indoor cut a ceiling lit only by the lamps
    // becomes the darkest surface in the room.
    emissive: 0x2c2822,
    emissiveIntensity: 0.55,
  });
  const ceilTrim = new THREE.MeshStandardMaterial({ color: 0xc6b9a2, roughness: 0.9 });

  // --- Floor -------------------------------------------------------------
  const tileTex = makeCafeTileTexture();
  tileTex.wrapS = THREE.RepeatWrapping;
  tileTex.wrapT = THREE.RepeatWrapping;
  tileTex.repeat.set(w / (TILE * 4), d / (TILE * 4));
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.35, metalness: 0.08 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.145, 0);
  ctx.group.add(floor);

  // --- Plaster, not the street's slate ------------------------------------
  // The shell is painted the same dark slate inside and out. A café is plaster:
  // the walls get a lining, in the warm cream the room is meant to be.
  const plaster = new THREE.MeshStandardMaterial({ color: 0xe6dbc6, roughness: 0.96 });
  b.box(plaster, w - 0.1, CEILING_Y, 0.02, 0, CEILING_Y / 2, backZ + 0.01);
  b.box(plaster, 0.02, CEILING_Y, d - 0.1, leftX + 0.01, CEILING_Y / 2, 0);
  b.box(plaster, 0.02, CEILING_Y, d - 0.1, rightX - 0.01, CEILING_Y / 2, 0);
  const doorHalfW = 2.0;
  const frontSegW = (w - doorHalfW * 2) / 2;
  b.box(plaster, frontSegW, CEILING_Y, 0.02, -w / 2 + frontSegW / 2, CEILING_Y / 2, frontZ - 0.01);
  b.box(plaster, frontSegW, CEILING_Y, 0.02, w / 2 - frontSegW / 2, CEILING_Y / 2, frontZ - 0.01);

  // --- Back bar behind the counter ---------------------------------------
  b.box(wood, cw + 0.5, 1.9, 0.42, cx, 1.1, backZ + 0.25);
  for (let s = 0; s < 3; s += 1) {
    b.box(wood, cw + 0.3, 0.05, 0.36, cx, 1.42 + s * 0.36, backZ + 0.3);
    for (let c = 0; c < 9; c += 1) {
      b.cyl(cream, 0.055, 0.045, 0.1, 10, cx - cw / 2 + 0.25 + c * (cw / 9), 1.5 + s * 0.36, backZ + 0.3);
    }
  }
  // A mirror strip behind the shelves.
  b.box(steel, cw + 0.2, 0.7, 0.03, cx, 2.42, backZ + 0.12);

  // --- Menu board ---------------------------------------------------------
  const menu = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), new THREE.MeshBasicMaterial({ map: makeMenuTexture() }));
  menu.position.set(cx, 2.86, backZ + 0.46);
  ctx.group.add(menu);
  b.box(wood, 3.36, 1.14, 0.05, cx, 2.86, backZ + 0.43);

  // --- Espresso machine, grinder and pastry case on the counter ----------
  b.box(steel, 0.92, 0.5, 0.5, cx - 1.5, top + 0.25, cz - 0.05);
  b.box(dark, 0.86, 0.12, 0.46, cx - 1.5, top + 0.54, cz - 0.05);
  for (let gph = 0; gph < 2; gph += 1) {
    b.cyl(steel, 0.07, 0.07, 0.16, 12, cx - 1.72 + gph * 0.44, top + 0.1, cz - 0.2);
    b.box(dark, 0.1, 0.06, 0.1, cx - 1.72 + gph * 0.44, top + 0.02, cz - 0.2);
  }
  b.box(steel, 0.04, 0.34, 0.04, cx - 1.06, top + 0.24, cz + 0.18);
  b.cyl(dark, 0.2, 0.12, 0.26, 12, cx - 0.85, top + 0.13, cz - 0.1);
  b.cyl(glass, 0.13, 0.13, 0.2, 12, cx - 0.85, top + 0.36, cz - 0.1);
  // Pastry case: glass box with a tray of baklava.
  b.box(steel, 1.05, 0.06, 0.56, cx + 1.35, top + 0.03, cz - 0.05);
  b.box(glass, 1.05, 0.42, 0.02, cx + 1.35, top + 0.26, cz + 0.22);
  b.box(glass, 0.02, 0.42, 0.56, cx + 0.84, top + 0.26, cz - 0.05);
  b.box(glass, 0.02, 0.42, 0.56, cx + 1.86, top + 0.26, cz - 0.05);
  b.box(glass, 1.05, 0.02, 0.56, cx + 1.35, top + 0.47, cz - 0.05);
  for (let p = 0; p < 6; p += 1) {
    b.box(new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.7 }), 0.12, 0.07, 0.12, cx + 0.95 + p * 0.16, top + 0.1, cz - 0.05);
  }

  // --- Bar stools ---------------------------------------------------------
  for (let s = 0; s < 4; s += 1) {
    const sx = cx - 1.8 + s * 1.2;
    b.cyl(dark, 0.2, 0.22, 0.04, 14, sx, 0.16, cz + 0.95);
    b.cyl(steel, 0.04, 0.04, 0.66, 10, sx, 0.5, cz + 0.95);
    b.cyl(wood, 0.21, 0.21, 0.07, 14, sx, 0.86, cz + 0.95);
    ctx.collider(sx, cz + 0.95, 0.44, 0.44, 0.9);
  }

  // --- Tables and chairs --------------------------------------------------
  const tables: Array<[number, number]> = [
    [-3.5, 1.7], [-3.5, 3.1], [-0.6, 2.4], [2.4, 1.6], [2.4, 3.1],
  ];
  for (const [tx, tz] of tables) {
    b.cyl(dark, 0.24, 0.26, 0.05, 14, tx, 0.16, tz);
    b.cyl(steel, 0.05, 0.05, 0.68, 10, tx, 0.5, tz);
    b.cyl(wood, 0.46, 0.46, 0.06, 18, tx, 0.87, tz);
    ctx.collider(tx, tz, 0.95, 0.95, 0.9);
    for (let c = 0; c < 2; c += 1) {
      const chx = tx + (c === 0 ? -0.72 : 0.72);
      b.box(wood, 0.44, 0.05, 0.44, chx, 0.48, tz);
      b.box(cane, 0.44, 0.42, 0.05, chx + (c === 0 ? -0.2 : 0.2), 0.72, tz);
      b.box(steel, 0.04, 0.44, 0.04, chx - 0.18, 0.24, tz - 0.18);
      b.box(steel, 0.04, 0.44, 0.04, chx + 0.18, 0.24, tz - 0.18);
      b.box(steel, 0.04, 0.44, 0.04, chx - 0.18, 0.24, tz + 0.18);
      b.box(steel, 0.04, 0.44, 0.04, chx + 0.18, 0.24, tz + 0.18);
    }
  }

  // --- Pendant lamps over the bar ----------------------------------------
  for (let l = 0; l < 3; l += 1) {
    const lx2 = cx - 1.6 + l * 1.6;
    b.cyl(dark, 0.012, 0.012, 0.6, 6, lx2, CEILING_Y - 0.3, cz + 0.5);
    b.cone(brass, 0.24, 0.26, 14, lx2, CEILING_Y - 0.72, cz + 0.5);
    b.sphere(glow, 0.09, 12, lx2, CEILING_Y - 0.82, cz + 0.5);
  }
  const barLight = new THREE.PointLight(0xffd9a0, 16, 8.5, 2);
  barLight.position.set(cx, CEILING_Y - 0.95, cz + 0.4);
  ctx.group.add(barLight);

  // --- A wooden dado round the walls -------------------------------------
  // The walls are plaster to the ceiling, which leaves one tall flat surface
  // with nothing to stop the eye. A café has a dado: the wall gets a base.
  const dadoH = 1.02;
  const dado = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.75 });
  const dadoCap = new THREE.MeshStandardMaterial({ color: 0x4a2f19, roughness: 0.6 });
  b.box(dado, w - 0.2, dadoH, 0.05, 0, dadoH / 2 + 0.14, backZ + 0.03);
  b.box(dado, 0.05, dadoH, d - 0.2, leftX + 0.03, dadoH / 2 + 0.14, 0);
  b.box(dado, 0.05, dadoH, d - 0.2, rightX - 0.03, dadoH / 2 + 0.14, 0);
  b.box(dadoCap, w - 0.2, 0.06, 0.08, 0, dadoH + 0.17, backZ + 0.04);
  b.box(dadoCap, 0.08, 0.06, d - 0.2, leftX + 0.04, dadoH + 0.17, 0);
  b.box(dadoCap, 0.08, 0.06, d - 0.2, rightX - 0.04, dadoH + 0.17, 0);

  // --- The till, a stack of cups and the cold cabinet ---------------------
  b.box(dark, 0.36, 0.2, 0.32, cx + cw / 2 - 0.55, top + 0.1, cz + 0.1);
  b.box(glow, 0.22, 0.14, 0.02, cx + cw / 2 - 0.55, top + 0.16, cz + 0.27);
  for (let cup = 0; cup < 5; cup += 1) {
    b.cyl(cream, 0.055, 0.045, 0.08, 10, cx + 0.55, top + 0.04 + cup * 0.075, cz + 0.18);
  }
  // The cold cabinet: a glass door with bottles behind it.
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const bottle = [0x2f6b3a, 0xb3382f, 0xd9a733][(row + col) % 3];
      b.cyl(new THREE.MeshStandardMaterial({ color: bottle, roughness: 0.45 }), 0.045, 0.045, 0.2, 8, rightX - 0.42, 0.62 + row * 0.34, backZ + 0.5 + col * 0.12);
    }
  }

  // --- A bench under the front window, a bin and a mat --------------------
  b.box(wood, 1.8, 0.08, 0.44, w * 0.28, 0.46, frontZ - 0.42);
  b.box(cane, 1.8, 0.42, 0.06, w * 0.28, 0.7, frontZ - 0.2);
  for (const ox of [-0.8, 0.8]) {
    b.box(steel, 0.05, 0.44, 0.4, w * 0.28 + ox, 0.24, frontZ - 0.42);
  }
  ctx.collider(w * 0.28, frontZ - 0.42, 1.9, 0.55, 0.9);
  b.cyl(dark, 0.18, 0.15, 0.5, 12, rightX - 0.45, 0.4, frontZ - 0.5);
  b.box(dark, 1.5, 0.02, 0.9, 0, 0.16, frontZ - 0.9);

  // --- The printed menu, on the bar's left wall ---------------------------
  // Aseela's own menu, hung where a customer at the counter reads it and then
  // looks up to find the woman on it standing behind the bar. It faces into the
  // room from the clear stretch of the left wall, 1.85 m of open floor in front
  // of it, nothing between it and the counter's left end.
  ctx.group.add(
    createMenuBoard({
      imagePath: '/ads/aseelaMenu.jpg',
      width: 1.12,
      height: 1.5,
      x: leftX + 0.02,
      y: 1.55,
      z: -2.2,
      ry: Math.PI / 2,
      light: { color: 0xffd9a0, intensity: 5, distance: 4 },
    }),
  );

  // --- Corniche mural on the left wall -----------------------------------
  const mural = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.25), new THREE.MeshBasicMaterial({ map: makeMuralTexture() }));
  mural.position.set(leftX + 0.04, 1.95, 1.4);
  mural.rotation.y = Math.PI / 2;
  ctx.group.add(mural);

  // --- Fridge and plants --------------------------------------------------
  b.box(steel, 0.7, 1.85, 0.62, rightX - 0.4, 1.06, backZ + 0.7);
  b.box(glass, 0.03, 1.4, 0.5, rightX - 0.76, 1.1, backZ + 0.7);
  ctx.collider(rightX - 0.4, backZ + 0.7, 0.74, 0.66, 1.9);
  for (const [px, pz] of [[leftX + 0.45, backZ + 0.5], [rightX - 0.5, frontZ - 0.9]] as Array<[number, number]>) {
    b.cyl(dark, 0.24, 0.19, 0.34, 12, px, 0.31, pz);
    for (let f = 0; f < 7; f += 1) {
      const ang = (f / 7) * Math.PI * 2;
      b.cone(new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.8 }), 0.1, 0.62, 6, px + Math.cos(ang) * 0.12, 0.75, pz + Math.sin(ang) * 0.12, { z: Math.cos(ang) * 0.5, x: Math.sin(ang) * 0.5 });
    }
    ctx.collider(px, pz, 0.5, 0.5, 0.9);
  }

  // --- A ceiling the room can sit under ----------------------------------
  // The shell is 4.6 m tall: above a café's tables that is a lot of empty air
  // and a wall the eye climbs. A boarded ceiling at 3.15 with beams over it
  // brings the room down to a café's height.
  b.box(ceilingMat, w - 0.5, 0.1, d - 0.5, 0, CEILING_Y, 0);
  for (let bx2 = -w / 2 + 2.2; bx2 < w / 2 - 0.4; bx2 += 2.4) {
    b.box(wood, 0.14, 0.16, d - 0.5, bx2, CEILING_Y - 0.13, 0);
  }
  b.box(ceilTrim, w - 0.45, 0.16, 0.2, 0, CEILING_Y - 0.1, backZ + 0.12);
  b.box(ceilTrim, w - 0.45, 0.16, 0.2, 0, CEILING_Y - 0.1, frontZ - 0.12);
  b.box(ceilTrim, 0.2, 0.16, d - 0.45, leftX + 0.12, CEILING_Y - 0.1, 0);
  b.box(ceilTrim, 0.2, 0.16, d - 0.45, rightX - 0.12, CEILING_Y - 0.1, 0);

  // --- Ceiling fan and light ---------------------------------------------
  b.cyl(dark, 0.06, 0.06, 0.26, 8, 0, CEILING_Y - 0.2, 1.2);
  for (let bl = 0; bl < 3; bl += 1) {
    const ang = (bl / 3) * Math.PI * 2;
    b.box(wood, 0.9, 0.03, 0.18, Math.cos(ang) * 0.45, CEILING_Y - 0.36, 1.2 + Math.sin(ang) * 0.45);
  }
  // One warm pool over the tables, and two sconces on the side walls, instead
  // of one light washing the whole room from the middle of the ceiling.
  const roomLight = new THREE.PointLight(0xfff0d0, 15, 9, 2);
  roomLight.position.set(0, CEILING_Y - 0.7, 1.9);
  ctx.group.add(roomLight);
  for (const [lx3, lz3, sx3] of [[leftX + 0.16, 1.2, 1], [rightX - 0.16, 1.2, -1]] as Array<[number, number, number]>) {
    b.box(brass, 0.12, 0.26, 0.34, lx3, 2.1, lz3);
    b.box(glow, 0.04, 0.18, 0.24, lx3 + sx3 * 0.07, 2.1, lz3);
    const sconce = new THREE.PointLight(0xffdca8, 7, 6, 2);
    sconce.position.set(lx3 + sx3 * 0.25, 2.1, lz3);
    ctx.group.add(sconce);
  }

  b.flush(ctx.group);
}
