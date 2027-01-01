import * as THREE from 'three';
import { FitOutBatch, makeCanvasTexture } from './fitout';

/**
 * Fit-out for the neighbourhood grocery ("بقالة النور").
 *
 * A Cairene corner shop: goods stacked to the ceiling on the wall behind the
 * counter, two short gondola aisles you squeeze past, a chest freezer of cold
 * drinks by the door, crates of vegetables and open sacks of rice and lentils
 * on the other side, and a strip light down the middle because the shutters are
 * half down most of the day.
 */
export interface MarketFitOutCtx {
  group: THREE.Group;
  collider: (lx: number, lz: number, w: number, d: number, h?: number) => void;
  dims: { w: number; d: number; h: number; wallThick: number };
  counter: { w: number; d: number; z: number; x: number };
  mats: {
    innerWall: THREE.Material;
    glass: THREE.Material;
    wood: THREE.Material;
    dark: THREE.Material;
    accent: THREE.Material;
  };
}

/** Worn terracotta floor tiles, laid in a running bond. */
function makeFloorTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8d6b52';
    ctx.fillRect(0, 0, w, h);
    const tw = w / 4;
    const th = h / 8;
    for (let row = 0; row < 8; row += 1) {
      const off = row % 2 === 0 ? 0 : tw / 2;
      for (let col = -1; col < 5; col += 1) {
        const x = col * tw + off;
        const y = row * th;
        const shade = 0.82 + ((row * 7 + col * 3) % 5) * 0.035;
        const r = Math.round(0xb0 * shade);
        const g = Math.round(0x7f * shade);
        const b = Math.round(0x60 * shade);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x + 1, y + 1, tw - 2, th - 2);
        // Scuff and a chip or two.
        ctx.fillStyle = 'rgba(0,0,0,0.06)';
        ctx.fillRect(x + 2, y + th - 4, tw - 6, 2);
      }
    }
  });
}

/** A small printed price card: red numeral on a cream card. */
function makePriceTexture(label: string): THREE.CanvasTexture {
  return makeCanvasTexture(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f6efdc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#b91c1c';
    ctx.font = '700 34px "Segoe UI", "Noto Sans Arabic", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2 + 2);
  });
}

/** The market's own ceiling: the shell is 4.6 m, which is a barn. */
const CEILING_Y = 3.15;

export function fitOutMarket(ctx: MarketFitOutCtx): void {
  const b = new FitOutBatch();
  const { w, d, h, wallThick } = ctx.dims;
  const frontZ = d / 2;
  // The shell's wall boxes are centred on the wall line, so the face a player
  // can see is half a wall thickness further in. Everything that hangs on a
  // wall has to start from that face, or it is buried in the plaster.
  const backZ = -d / 2 + wallThick;
  const leftX = -w / 2 + wallThick;
  const rightX = w / 2 - wallThick;
  const cx = ctx.counter.x;
  const cz = ctx.counter.z;
  const cw = ctx.counter.w;

  const steel = new THREE.MeshStandardMaterial({ color: 0xa8aeb5, roughness: 0.34, metalness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.55, metalness: 0.25 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x7c5a3a, roughness: 0.72 });
  const paleWood = new THREE.MeshStandardMaterial({ color: 0xb08a5c, roughness: 0.8 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xe7dfcd, roughness: 0.85 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xfff6df, emissive: 0xffeec4, emissiveIntensity: 1.3, roughness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfe6ef, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.32 });
  const burlap = new THREE.MeshStandardMaterial({ color: 0xb59a72, roughness: 0.95 });
  // Product colours: four paints stand in for a whole shop's packaging.
  const red = new THREE.MeshStandardMaterial({ color: 0xb3382f, roughness: 0.6 });
  const green = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.6 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x2b5c8a, roughness: 0.6 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9a733, roughness: 0.6 });
  const packs = [red, green, blue, yellow];

  // --- Floor -------------------------------------------------------------
  const floorTex = makeFloorTexture();
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(w / 3.2, d / 3.2);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.5, metalness: 0.05 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.145, 0);
  ctx.group.add(floor);

  // --- Tiled walls and a ceiling at shop height ---------------------------
  // The shell is painted the street's olive inside and out, and its ceiling is
  // 4.6 m up: a barn with a counter in it. A grocer's is white tile to shoulder
  // height, paint above, and a boarded ceiling with strip lights in it.
  const tileMat = new THREE.MeshStandardMaterial({ color: 0xe9edee, roughness: 0.55 });
  const paintMat = new THREE.MeshStandardMaterial({ color: 0xe4dcc8, roughness: 0.95 });
  const tileTop = 2.0;
  const liner = (len: number, x: number, z: number, ry: number) => {
    b.box(tileMat, len, tileTop, 0.03, x, tileTop / 2 + 0.14, z, ry);
    b.box(paintMat, len, CEILING_Y - tileTop, 0.03, x, tileTop + (CEILING_Y - tileTop) / 2 + 0.14, z, ry);
  };
  liner(w - 0.1, 0, backZ + 0.02, 0);
  liner(d - 0.1, leftX + 0.02, 0, Math.PI / 2);
  liner(d - 0.1, rightX - 0.02, 0, Math.PI / 2);
  const doorHalfW = 2.0;
  const frontSegW = (w - doorHalfW * 2) / 2;
  liner(frontSegW, -w / 2 + frontSegW / 2, frontZ - 0.02, 0);
  liner(frontSegW, w / 2 - frontSegW / 2, frontZ - 0.02, 0);
  // The ceiling, with a shadow gap at the wall.
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0xece7da,
    roughness: 0.95,
    emissive: 0x2a2822,
    emissiveIntensity: 0.5,
  });
  b.box(ceilingMat, w - 0.3, 0.1, d - 0.3, 0, CEILING_Y, 0);
  b.box(new THREE.MeshStandardMaterial({ color: 0xc9c1ae, roughness: 0.9 }), w - 0.25, 0.14, 0.16, 0, CEILING_Y - 0.1, backZ + 0.1);
  b.box(new THREE.MeshStandardMaterial({ color: 0xc9c1ae, roughness: 0.9 }), w - 0.25, 0.14, 0.16, 0, CEILING_Y - 0.1, frontZ - 0.1);

  // --- Wall of goods behind the counter ----------------------------------
  const wallW = Math.min(cw + 1.6, w - 1.0);
  b.box(paleWood, wallW, 2.5, 0.3, cx, 1.4, backZ + 0.18);
  for (let s = 0; s < 5; s += 1) {
    const sy = 0.42 + s * 0.5;
    b.box(wood, wallW, 0.05, 0.44, cx, sy, backZ + 0.34);
    // Two rows of packets per shelf, each bay a different product.
    const bays = 7;
    for (let bay = 0; bay < bays; bay += 1) {
      const bx2 = cx - wallW / 2 + 0.34 + bay * ((wallW - 0.68) / (bays - 1));
      const mat = packs[(bay + s) % packs.length];
      b.box(mat, 0.3, 0.3, 0.2, bx2, sy + 0.2, backZ + 0.44);
      b.box(mat, 0.3, 0.14, 0.2, bx2, sy + 0.42, backZ + 0.44);
      // A tin or a bottle on top of some bays.
      if ((bay + s) % 3 === 0) b.cyl(steel, 0.06, 0.06, 0.16, 10, bx2, sy + 0.12, backZ + 0.44);
    }
  }
  // Sacks and a crate stacked on the floor at the end of the wall.
  for (let s = 0; s < 3; s += 1) {
    b.cyl(burlap, 0.22, 0.26, 0.5, 12, rightX - 0.75, 0.37, backZ + 0.55 + s * 0.55);
  }
  ctx.collider(rightX - 0.75, backZ + 1.05, 0.7, 1.7, 1.0);

  // --- Gondola aisles ----------------------------------------------------
  const gondolas: Array<[number, number, number]> = [
    [-1.9, 0.55, 3.4],
    [-1.9, 2.65, 3.4],
  ];
  for (const [gx, gz, gw] of gondolas) {
    b.box(wood, gw, 0.12, 0.72, gx, 0.18, gz);
    b.box(cream, gw, 0.62, 0.6, gx, 0.52, gz);
    b.box(wood, gw, 0.06, 0.72, gx, 0.86, gz);
    b.box(wood, gw, 0.05, 0.62, gx, 1.24, gz);
    b.box(cream, gw, 0.3, 0.52, gx, 1.02, gz);
    for (let i = 0; i < 8; i += 1) {
      const ix = gx - gw / 2 + 0.24 + i * ((gw - 0.48) / 7);
      const m1 = packs[i % packs.length];
      const m2 = packs[(i + 2) % packs.length];
      // Bottom shelf, top shelf, and a facing pair so it reads from both sides.
      b.box(m1, 0.22, 0.22, 0.26, ix, 0.32, gz);
      b.box(m1, 0.22, 0.16, 0.26, ix, 0.95, gz);
      b.box(m2, 0.22, 0.2, 0.2, ix, 1.2, gz + 0.16);
      b.box(m2, 0.22, 0.2, 0.2, ix, 1.2, gz - 0.16);
    }
    // Price cards clipped to the shelf edge.
    for (let pc = 0; pc < 2; pc += 1) {
      const tex = makePriceTexture(pc === 0 ? '٥ ج' : '١٢ ج');
      const card = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.13), new THREE.MeshBasicMaterial({ map: tex }));
      card.position.set(gx - gw / 2 + 1.0 + pc * 1.4, 0.9, gz + 0.37);
      ctx.group.add(card);
    }
    ctx.collider(gx, gz, gw, 0.78, 1.4);
  }

  // --- Chest freezer of cold drinks, just inside the door on the left -----
  const fz = frontZ - 0.78;
  const fx = -3.3;
  b.box(steel, 2.3, 0.78, 0.94, fx, 0.53, fz);
  b.box(dark, 2.24, 0.06, 0.9, fx, 0.94, fz);
  b.box(glass, 2.16, 0.03, 0.86, fx, 0.99, fz);
  for (let i = 0; i < 9; i += 1) {
    const bx3 = fx - 0.9 + i * 0.225;
    b.cyl(packs[i % packs.length], 0.05, 0.05, 0.2, 8, bx3, 1.1, fz - 0.2);
    b.cyl(packs[(i + 1) % packs.length], 0.05, 0.05, 0.2, 8, bx3, 1.1, fz + 0.2);
  }
  ctx.collider(fx, fz, 2.4, 1.0, 1.0);
  // A second, upright fridge case beside it.
  b.box(steel, 0.8, 1.9, 1.2, leftX + 0.44, 1.1, -1.4);
  b.box(glass, 0.06, 1.7, 1.1, leftX + 0.86, 1.1, -1.4);
  for (let s = 0; s < 4; s += 1) {
    for (let i = 0; i < 4; i += 1) {
      b.cyl(packs[(s + i) % packs.length], 0.06, 0.06, 0.22, 8, leftX + 0.6, 0.45 + s * 0.42, -1.85 + i * 0.3);
    }
  }
  ctx.collider(leftX + 0.5, -1.4, 0.9, 1.3, 1.9);

  // --- Vegetables in crates, right wall ---------------------------------
  for (let c = 0; c < 3; c += 1) {
    const cz2 = 0.2 + c * 0.95;
    b.box(paleWood, 0.86, 0.34, 0.82, rightX - 0.5, 0.31, cz2);
    b.box(paleWood, 0.86, 0.34, 0.82, rightX - 0.5, 0.68, cz2);
    const m = packs[c % packs.length];
    for (let i = 0; i < 6; i += 1) {
      b.sphere(m, 0.075, 8, rightX - 0.72 + (i % 3) * 0.22, 0.85, cz2 - 0.2 + Math.floor(i / 3) * 0.36);
    }
    for (let i = 0; i < 5; i += 1) {
      b.sphere(packs[(c + 2) % packs.length], 0.08, 8, rightX - 0.7 + (i % 3) * 0.2, 0.48, cz2 - 0.16 + Math.floor(i / 3) * 0.34);
    }
  }
  ctx.collider(rightX - 0.5, 1.15, 0.9, 3.1, 0.9);

  // --- Open sacks of rice, lentils and beans ----------------------------
  for (let s = 0; s < 3; s += 1) {
    const sx = rightX - 0.62;
    const sz = -0.9 - s * 0.0;
    b.cyl(burlap, 0.26, 0.3, 0.44, 12, sx, 0.34, sz - s * 0.62);
    b.cyl(cream, 0.22, 0.22, 0.06, 12, sx, 0.55, sz - s * 0.62);
    // A scoop standing in the grain.
    b.box(steel, 0.06, 0.26, 0.03, sx + 0.1, 0.7, sz - s * 0.62);
  }
  ctx.collider(rightX - 0.62, -1.52, 0.7, 1.9, 0.8);

  // --- Counter top: scale, baskets, bags, cigarette rack -----------------
  const top = 1.29;
  b.box(steel, 0.5, 0.1, 0.4, cx - cw / 2 + 0.55, top + 0.05, cz);
  b.box(dark, 0.34, 0.16, 0.06, cx - cw / 2 + 0.55, top + 0.16, cz - 0.14);
  b.box(cream, 0.24, 0.1, 0.02, cx - cw / 2 + 0.55, top + 0.17, cz - 0.1);
  for (let s = 0; s < 3; s += 1) {
    b.box(red, 0.42, 0.2, 0.34, cx + cw / 2 - 0.6, top + 0.1 + s * 0.16, cz);
  }
  b.cyl(steel, 0.05, 0.05, 0.3, 8, cx + cw / 2 - 1.15, top + 0.15, cz - 0.2);
  b.cyl(cream, 0.12, 0.12, 0.26, 10, cx + cw / 2 - 1.15, top + 0.14, cz - 0.2);
  // Cigarettes and phone cards on a stepped rack behind the counter.
  for (let s = 0; s < 3; s += 1) {
    for (let i = 0; i < 7; i += 1) {
      b.box(packs[(s + i) % packs.length], 0.1, 0.16, 0.03, cx - 1.6 + i * 0.14, top + 0.2 + s * 0.2, backZ + 0.46);
    }
  }
  // A hand basket rack by the door.
  for (let s = 0; s < 4; s += 1) {
    b.box(red, 0.52, 0.16, 0.36, 2.6, 0.24 + s * 0.17, frontZ - 1.1);
  }
  ctx.collider(2.6, frontZ - 1.1, 0.56, 0.4, 0.9);

  // --- Strip lights down the middle -------------------------------------
  for (const lz of [-2.6, 0.5, 3.2]) {
    b.box(glow, 2.6, 0.08, 0.26, 0.2, CEILING_Y - 0.16, lz);
    b.box(steel, 2.7, 0.06, 0.32, 0.2, CEILING_Y - 0.09, lz);
    const pl = new THREE.PointLight(0xfff0cf, 13, 8, 2);
    pl.position.set(0.2, CEILING_Y - 0.45, lz);
    ctx.group.add(pl);
  }
  // A cool light over the cold cases, so the steel and the bottles read.
  const coldLight = new THREE.PointLight(0xdbeafe, 9, 6, 2);
  coldLight.position.set(leftX + 1.2, CEILING_Y - 0.7, 0.6);
  ctx.group.add(coldLight);

  // --- A wall clock and a hand-written "عروض" card -----------------------
  b.cyl(dark, 0.2, 0.2, 0.05, 16, rightX - 1.4, 2.7, backZ + 0.04, { x: Math.PI / 2 });
  b.cyl(cream, 0.16, 0.16, 0.02, 16, rightX - 1.4, 2.7, backZ + 0.07, { x: Math.PI / 2 });
  const offerTex = makePriceTexture('عرض');
  const offer = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35), new THREE.MeshBasicMaterial({ map: offerTex }));
  offer.position.set(leftX + 1.9, 2.55, backZ + 0.04);
  ctx.group.add(offer);

  // A mat inside the door, and a stack of delivery crates by the entrance.
  b.box(new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.95 }), 1.9, 0.02, 0.9, 0, 0.16, frontZ - 1.0);
  for (let s = 0; s < 3; s += 1) {
    b.box(paleWood, 0.8, 0.3, 0.7, 4.3, 0.3 + s * 0.3, frontZ - 1.2);
  }
  ctx.collider(4.3, frontZ - 1.2, 0.86, 0.76, 1.0);

  b.flush(ctx.group);
}
