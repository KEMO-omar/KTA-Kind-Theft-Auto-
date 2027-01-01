import * as THREE from 'three';
import { FitOutBatch, makeCanvasTexture } from './fitout';

/**
 * Fit-outs for the interiors that are still bare rooms.
 *
 * The café, the grocery and the police HQ were dressed when they were built.
 * The hospital, the house, the koshary, the armory and the tech shop were left
 * as a shell with a counter in it: a white box with a doorway, which is what a
 * player walking in actually saw. This file gives each of them the things a
 * person would find in that room - a kitchen, a waiting row, trays of food, a
 * workbench, a server rack - plus the details that stop a room reading as a
 * box: skirting, a cornice, light fittings with a real glow, and something on
 * every wall.
 *
 * Everything is static and merged per material, so a room dressed with two
 * hundred boxes still costs a handful of draw calls on a phone.
 */

export type RoomKind = 'house' | 'hospital' | 'koshary' | 'armory' | 'tech';

export interface RoomFitOutCtx {
  group: THREE.Group;
  /** Registers a world-space collider from interior-local metres. */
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

/** A clean vinyl floor for the clinical rooms: pale tiles with a grout line. */
function makeVinylFloor(base: string, line: string): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = line;
    ctx.lineWidth = 3;
    const n = 4;
    for (let i = 0; i <= n; i += 1) {
      const p = (i / n) * w;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(w, p);
      ctx.stroke();
    }
    // Speckle, so a large floor is not one flat colour under the light.
    for (let i = 0; i < 900; i += 1) {
      ctx.fillStyle = `rgba(0,0,0,${0.02 + Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
}

/** A wall sign on a plate: white or dark board with a line of Arabic text. */
function makeSign(text: string, bg: string, fg: string, accent?: string): THREE.CanvasTexture {
  return makeCanvasTexture(512, 160, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (accent) {
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 14, h);
    }
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 58px "Segoe UI", "Noto Sans Arabic", Arial, sans-serif';
    ctx.fillText(text, w / 2 + (accent ? 7 : 0), h / 2 + 4);
  });
}

/** A framed photograph for a wall: a warm print inside a dark frame. */
function makePhotoFrame(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 192, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#9ec9d8');
    sky.addColorStop(0.6, '#e6d3ae');
    sky.addColorStop(1, '#c39a6b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#5b6b52';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.92, w * 0.7, h * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f3b3a';
    ctx.fillRect(w * 0.18, h * 0.42, 10, h * 0.4);
    ctx.beginPath();
    ctx.arc(w * 0.18 + 5, h * 0.38, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(0, 0, w, 12);
  });
}

/** A tiled floor in two tones, for the rooms that had a flat plane. */
function makeTileFloor(a: string, b: string, tiles: number): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    const s = w / tiles;
    for (let y = 0; y < tiles; y += 1) {
      for (let x = 0; x < tiles; x += 1) {
        ctx.fillStyle = (x + y) % 2 === 0 ? a : b;
        ctx.fillRect(x * s, y * s, s, s);
        ctx.fillStyle = 'rgba(0,0,0,0.10)';
        ctx.fillRect(x * s, y * s + s - 2, s, 2);
        ctx.fillRect(x * s + s - 2, y * s, 2, s);
      }
    }
    for (let i = 0; i < 500; i += 1) {
      ctx.fillStyle = `rgba(0,0,0,${0.015 + Math.random() * 0.04})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
}

/** A wall chart in the game's own flat style: no faces, just a graph. */
function makeChartTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#f7f9fa';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#9fb3bd';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#2f6f8f';
    ctx.fillRect(24, 30, w - 48, 14);
    ctx.strokeStyle = '#5b7c8d';
    ctx.lineWidth = 2;
    for (let i = 0; i < 9; i += 1) {
      const y = 70 + i * 24;
      ctx.beginPath();
      ctx.moveTo(26, y);
      ctx.lineTo(w - 26 - (i % 3) * 30, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#b3382f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(30, h - 60);
    for (let i = 0; i < 8; i += 1) ctx.lineTo(30 + i * 24, h - 60 - Math.sin(i) * 26);
    ctx.stroke();
  });
}

export function fitOutRoom(kind: RoomKind, ctx: RoomFitOutCtx): void {
  const b = new FitOutBatch();
  const { w, d, h, wallThick } = ctx.dims;
  const frontZ = d / 2 - wallThick;
  // The shell's wall boxes are centred on the wall line, so the face a player
  // can see is half a wall thickness further in. Everything that hangs on a
  // wall has to start from that face, or it is buried in the plaster.
  const backZ = -d / 2 + wallThick;
  const leftX = -w / 2 + wallThick;
  const rightX = w / 2 - wallThick;
  const cw = ctx.counter.w;
  const cz = ctx.counter.z;
  const cx = ctx.counter.x;
  const top = 1.29;

  const steel = new THREE.MeshStandardMaterial({ color: 0xa8aeb5, roughness: 0.34, metalness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x25292f, roughness: 0.55, metalness: 0.25 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.62 });
  const paleWood = new THREE.MeshStandardMaterial({ color: 0xb08a5c, roughness: 0.8 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xe7dfcd, roughness: 0.85 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.6 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xfff6df, emissive: 0xffeec4, emissiveIntensity: 1.35, roughness: 0.5 });
  const coldGlow = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0xd6ecff, emissiveIntensity: 1.3, roughness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfe6ef, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.3 });
  const red = new THREE.MeshStandardMaterial({ color: 0xb3382f, roughness: 0.6 });
  const green = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.6 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x2b5c8a, roughness: 0.6 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9a733, roughness: 0.6 });

  // --- What every room gets: skirting, a cornice, and light fittings -------
  const skirtH = 0.14;
  const skirtD = 0.05;
  const corniceH = 0.12;
  const run = (len: number, x: number, z: number, ry: number, y: number, hh: number, dd: number, mat: THREE.Material) => {
    b.box(mat, len, hh, dd, x, y, z, ry);
  };
  // Skirting: back, left, right, and the front in two pieces either side of the door.
  run(w - 0.3, 0, backZ + skirtD / 2, 0, skirtH / 2, skirtH, skirtD, dark);
  run(d - 0.3, leftX + skirtD / 2, 0, Math.PI / 2, skirtH / 2, skirtH, skirtD, dark);
  run(d - 0.3, rightX - skirtD / 2, 0, Math.PI / 2, skirtH / 2, skirtH, skirtD, dark);
  const doorHalf = kind === 'hospital' ? 2.0 : 1.7;
  const frontSeg = (w - doorHalf * 2) / 2;
  run(frontSeg, -w / 2 + frontSeg / 2, frontZ - skirtD / 2, 0, skirtH / 2, skirtH, skirtD, dark);
  run(frontSeg, w / 2 - frontSeg / 2, frontZ - skirtD / 2, 0, skirtH / 2, skirtH, skirtD, dark);
  // Cornice at the ceiling line.
  run(w - 0.2, 0, backZ + 0.04, 0, h - corniceH / 2, corniceH, 0.09, cream);
  run(d - 0.2, leftX + 0.04, 0, Math.PI / 2, h - corniceH / 2, corniceH, 0.09, cream);
  run(d - 0.2, rightX - 0.04, 0, Math.PI / 2, h - corniceH / 2, corniceH, 0.09, cream);

  // Two fittings in the ceiling: a housing, a diffuser, and the light itself.
  // The hospital does not take these: it hangs a suspended ceiling at 3 m and
  // places its own fittings under it, over the things they are there to light.
  if (kind !== 'hospital') {
    const fittings: Array<[number, number]> = [
      [-w * 0.22, -d * 0.12],
      [w * 0.22, -d * 0.12],
    ];
    for (const [fx, fz] of fittings) {
      b.box(dark, 1.5, 0.08, 0.5, fx, h - 0.04, fz);
      b.box(glow, 1.4, 0.06, 0.4, fx, h - 0.1, fz);
    }
    // Bright enough to be the light in the room. The street lamps in this
    // project run at 90-340, and a fitting at 20 was drowned by the sky light,
    // so every room came out evenly lit and flat whatever was in it.
    const lampA = new THREE.PointLight(0xfff0d2, 12, 12, 2);
    lampA.position.set(fittings[0][0], h - 0.5, fittings[0][1]);
    ctx.group.add(lampA);
    const lampB = new THREE.PointLight(0xfff0d2, 12, 12, 2);
    lampB.position.set(fittings[1][0], h - 0.5, fittings[1][1]);
    ctx.group.add(lampB);
  }

  // A floor with a pattern in it. A single flat colour under a flat light is
  // most of why these rooms read as showrooms rather than places.
  const floorTone: Record<RoomKind, [string, string, number]> = {
    hospital: ['#b0b4b8', '#a1a5a9', 6],
    koshary: ['#a8755a', '#8f6149', 4],
    house: ['#b99a78', '#a98a68', 5],
    armory: ['#6b6f6a', '#5f6360', 4],
    tech: ['#3c4148', '#33383e', 4],
  };
  const [fa, fb, fn] = floorTone[kind];
  const floorTex = makeTileFloor(fa, fb, fn);
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(w / 4, d / 4);
  const roomFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.1, d - 0.1),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, metalness: 0.05 }),
  );
  roomFloor.rotation.x = -Math.PI / 2;
  roomFloor.position.set(0, 0.145, 0);
  ctx.group.add(roomFloor);

  // A clock, because every one of these rooms has one on a wall.
  const clockFace = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.7 });
  b.cyl(dark, 0.19, 0.19, 0.05, 16, leftX + 1.5, 2.55, backZ + 0.05, { x: Math.PI / 2 });
  b.cyl(clockFace, 0.16, 0.16, 0.02, 16, leftX + 1.5, 2.55, backZ + 0.08, { x: Math.PI / 2 });
  b.box(dark, 0.015, 0.11, 0.01, leftX + 1.5, 2.6, backZ + 0.1);
  b.box(dark, 0.07, 0.015, 0.01, leftX + 1.53, 2.55, backZ + 0.1);

  if (kind === 'house') {
    // A Cairo flat's living room: a kitchen run along the left wall, shelves
    // of plates and books on the right, a dining table, curtains, and the
    // family photographs every Egyptian wall has.
    const kitchenZ0 = -d / 2 + wallThick + 0.3;
    const runLen = d * 0.55;
    const kx = leftX + 0.34;
    b.box(paleWood, 0.66, 0.86, runLen, kx, 0.45, kitchenZ0 + runLen / 2);
    b.box(cream, 0.7, 0.06, runLen + 0.04, kx, 0.9, kitchenZ0 + runLen / 2);
    // Sink.
    b.box(steel, 0.5, 0.05, 0.6, kx, 0.9, kitchenZ0 + 0.7);
    b.box(dark, 0.44, 0.12, 0.52, kx, 0.85, kitchenZ0 + 0.7);
    b.cyl(steel, 0.02, 0.02, 0.26, 8, kx - 0.14, 1.05, kitchenZ0 + 0.7);
    b.box(steel, 0.16, 0.02, 0.02, kx - 0.08, 1.17, kitchenZ0 + 0.7);
    // Gas stove with four burners and a pot on one.
    b.box(steel, 0.58, 0.06, 0.62, kx, 0.94, kitchenZ0 + 1.55);
    for (let s = 0; s < 4; s += 1) {
      b.cyl(dark, 0.07, 0.07, 0.02, 10, kx - 0.13 + (s % 2) * 0.26, 0.98, kitchenZ0 + 1.38 + Math.floor(s / 2) * 0.3);
    }
    b.cyl(steel, 0.14, 0.12, 0.18, 12, kx + 0.13, 1.06, kitchenZ0 + 1.38);
    // Upper cupboards over the run.
    b.box(paleWood, 0.4, 0.7, runLen * 0.8, kx - 0.1, 2.0, kitchenZ0 + runLen / 2);
    b.box(cream, 0.42, 0.03, runLen * 0.8, kx - 0.1, 1.64, kitchenZ0 + runLen / 2);
    // Fridge at the far end of the run.
    b.box(white, 0.66, 1.7, 0.7, kx, 0.87, kitchenZ0 + runLen + 0.55);
    b.box(steel, 0.03, 0.9, 0.05, kx + 0.34, 1.1, kitchenZ0 + runLen + 0.55);
    ctx.collider(kx, kitchenZ0 + (runLen + 1.2) / 2, 0.72, runLen + 1.2, 1.8);

    // Shelves on the right wall, with plates and books.
    const shelfZ = -d / 2 + 1.2;
    b.box(wood, 0.3, 1.5, 2.2, rightX - 0.16, 1.3, shelfZ);
    for (let s = 0; s < 4; s += 1) {
      b.box(cream, 0.34, 0.04, 2.2, rightX - 0.16, 0.6 + s * 0.42, shelfZ);
      for (let i = 0; i < 6; i += 1) {
        const m = [red, green, blue, yellow][(s + i) % 4];
        b.box(m, 0.16, 0.24, 0.06, rightX - 0.16, 0.74 + s * 0.42, shelfZ - 0.85 + i * 0.3);
      }
      for (let i = 0; i < 3; i += 1) {
        b.cyl(white, 0.12, 0.12, 0.02, 12, rightX - 0.16, 0.66 + s * 0.42, shelfZ + 0.75, { z: Math.PI / 2, x: 0.2 });
      }
    }
    ctx.collider(rightX - 0.2, shelfZ, 0.4, 2.2, 2.1);

    // A dining table with two chairs, on the empty side of the room.
    const tx = w * 0.18;
    const tz = -0.4;
    b.box(paleWood, 1.5, 0.06, 0.95, tx, 0.76, tz);
    for (const [ox, oz] of [[-0.62, -0.36], [0.62, -0.36], [-0.62, 0.36], [0.62, 0.36]]) {
      b.box(wood, 0.07, 0.72, 0.07, tx + ox, 0.38, tz + oz);
    }
    ctx.collider(tx, tz, 1.55, 1.0, 0.85);
    for (const side of [-1, 1]) {
      const chx = tx + side * 0.95;
      b.box(wood, 0.42, 0.05, 0.42, chx, 0.46, tz);
      b.box(cream, 0.42, 0.4, 0.05, chx + side * 0.19, 0.7, tz);
      for (const [lx2, lz2] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
        b.box(wood, 0.045, 0.46, 0.045, chx + lx2, 0.23, tz + lz2);
      }
    }
    // Tea on the table, because it is a house.
    b.cyl(white, 0.06, 0.05, 0.09, 10, tx - 0.2, 0.84, tz + 0.1);
    b.cyl(white, 0.11, 0.11, 0.015, 12, tx - 0.2, 0.8, tz + 0.1);
    b.cyl(steel, 0.14, 0.14, 0.18, 12, tx + 0.3, 0.88, tz - 0.1);

    // Curtains over the two front windows.
    for (const sx of [-w * 0.3, w * 0.3]) {
      b.box(new THREE.MeshStandardMaterial({ color: 0x8a5a4a, roughness: 0.95 }), 0.5, 2.1, 0.08, sx, 1.9, frontZ - 0.16);
      b.box(dark, 2.2, 0.05, 0.05, sx, 2.95, frontZ - 0.2);
    }

    // Photographs on the back wall, over the stash cabinet.
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.46), new THREE.MeshBasicMaterial({ map: makePhotoFrame() }));
    photo.position.set(w * 0.3, 2.5, backZ + 0.09);
    ctx.group.add(photo);
    b.box(wood, 0.7, 0.54, 0.04, w * 0.3, 2.5, backZ + 0.06);
    const photo2 = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.38), new THREE.MeshBasicMaterial({ map: makePhotoFrame() }));
    photo2.position.set(w * 0.3 + 0.85, 2.35, backZ + 0.09);
    ctx.group.add(photo2);
    b.box(wood, 0.58, 0.46, 0.04, w * 0.3 + 0.85, 2.35, backZ + 0.06);

    // A floor lamp by the sofa.
    b.cyl(dark, 0.16, 0.2, 0.04, 12, w * 0.36, 0.16, 0.9);
    b.cyl(steel, 0.025, 0.025, 1.5, 8, w * 0.36, 0.92, 0.9);
    b.cyl(new THREE.MeshStandardMaterial({ color: 0xf3e2c0, roughness: 0.9 }), 0.2, 0.26, 0.3, 14, w * 0.36, 1.72, 0.9);
    const lampC = new THREE.PointLight(0xffd9a0, 9, 7, 2);
    lampC.position.set(w * 0.36, 1.66, 0.9);
    ctx.group.add(lampC);
  }

  if (kind === 'hospital') {
    // A working reception: a counter front that says what it is, a waiting row,
    // a medicine cupboard, an X-ray viewer, a wheelchair and a gurney.
    const counterFront = new THREE.MeshStandardMaterial({ color: 0x929aa1, roughness: 0.55 });
    b.box(counterFront, cw - 0.1, 0.9, 0.06, cx, 0.62, cz + 0.6);
    b.box(new THREE.MeshStandardMaterial({ color: 0x36596b, roughness: 0.5 }), cw - 0.1, 0.1, 0.1, cx, 1.12, cz + 0.62);

    // ---- The room is a ward, not a hall ----------------------------------
    // The shell is 5.6 m tall, which is a hall whatever stands in it: two
    // fittings 5 m up light a volume no one is in and the eye has nothing to
    // stop at. A ward has a suspended ceiling at about 3 m, a tile grid that
    // gives the floor a scale, and fittings directly over the beds.
    const ceilingY = 3.05;
    const ceilingMat = new THREE.MeshStandardMaterial({
      color: 0xe6e9ec,
      roughness: 0.95,
      // A little self-lit, so the ceiling is a pale surface in a dim room
      // rather than the black slab it becomes when only the fittings are
      // lighting it.
      emissive: 0x2b3136,
      emissiveIntensity: 0.62,
    });
    const ceilingTrim = new THREE.MeshStandardMaterial({ color: 0xcdd2d6, roughness: 0.9 });
    b.box(ceilingMat, w - 0.5, 0.12, d - 0.5, 0, ceilingY, 0);
    // A shadow gap round the edge, so the slab reads as hung rather than cast.
    b.box(ceilingTrim, w - 0.45, 0.2, 0.3, 0, ceilingY - 0.12, backZ + 0.2);
    b.box(ceilingTrim, w - 0.45, 0.2, 0.3, 0, ceilingY - 0.12, -backZ - 0.2);
    b.box(ceilingTrim, 0.3, 0.2, d - 0.45, leftX + 0.2, ceilingY - 0.12, 0);
    b.box(ceilingTrim, 0.3, 0.2, d - 0.45, rightX - 0.2, ceilingY - 0.12, 0);
    // The tile grid: a 2.4 m grid across the ceiling, which is the thing that
    // tells the player how big this room is.
    // The grid gives the ceiling a scale, but every 2.4 m across a 13 m room
    // was a dark net over the frame. Fewer lines, and they sit flush.
    for (let gx = -w / 2 + 3.6; gx < w / 2 - 0.6; gx += 3.6) {
      b.box(ceilingTrim, 0.025, 0.012, d - 0.6, gx, ceilingY - 0.06, 0);
    }
    for (let gz = -d / 2 + 3.6; gz < d / 2 - 0.6; gz += 3.6) {
      b.box(ceilingTrim, w - 0.6, 0.012, 0.025, 0, ceilingY - 0.06, gz);
    }

    const rec = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.45), new THREE.MeshBasicMaterial({ map: makeSign('استقبال الطوارئ', '#0f2c3a', '#e6f4ff', '#38bdf8') }));
    // Hung over the reception desk, facing the door: it used to be on the back
    // wall, which is the ward now.
    rec.position.set(cx, 2.62, cz + 0.05);
    ctx.group.add(rec);
    b.box(dark, 2.3, 0.06, 0.06, cx, 2.9, cz + 0.05);
    b.cyl(steel, 0.02, 0.02, 0.32, 6, cx - 1.0, 2.78, cz + 0.05);
    b.cyl(steel, 0.02, 0.02, 0.32, 6, cx + 1.0, 2.78, cz + 0.05);

    // Waiting row along the left wall: five linked seats.
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1f566f, roughness: 0.6 });
    for (let s = 0; s < 5; s += 1) {
      const sz = -d / 2 + 1.5 + s * 0.62;
      b.box(steel, 0.5, 0.06, 0.52, leftX + 0.45, 0.46, sz);
      b.box(seatMat, 0.5, 0.5, 0.08, leftX + 0.22, 0.72, sz);
      b.box(steel, 0.05, 0.46, 0.05, leftX + 0.45, 0.23, sz - 0.2);
      b.box(steel, 0.05, 0.46, 0.05, leftX + 0.45, 0.23, sz + 0.2);
    }
    ctx.collider(leftX + 0.45, -d / 2 + 2.7, 0.6, 3.2, 0.9);

    // Medicine cupboard on the right wall, glass front, shelves of bottles.
    b.box(white, 0.42, 1.6, 1.8, rightX - 0.22, 1.45, -d / 2 + 1.6);
    b.box(glass, 0.03, 1.4, 1.6, rightX - 0.44, 1.45, -d / 2 + 1.6);
    for (let s = 0; s < 4; s += 1) {
      b.box(cream, 0.36, 0.03, 1.7, rightX - 0.22, 0.8 + s * 0.38, -d / 2 + 1.6);
      for (let i = 0; i < 7; i += 1) {
        const m = [white, green, yellow, blue][(s + i) % 4];
        b.cyl(m, 0.045, 0.045, 0.16, 8, rightX - 0.24, 0.9 + s * 0.38, -d / 2 + 0.9 + i * 0.24);
      }
    }
    ctx.collider(rightX - 0.25, -d / 2 + 1.6, 0.5, 1.8, 2.3);

    // X-ray viewer on the back wall, and a poster beside it.
    b.box(dark, 0.9, 0.7, 0.08, -w * 0.3, 2.3, backZ + 0.08);
    b.box(coldGlow, 0.8, 0.6, 0.02, -w * 0.3, 2.3, backZ + 0.13);
    b.box(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.8 }), 0.5, 0.26, 0.01, -w * 0.3, 2.3, backZ + 0.15);
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.8), new THREE.MeshBasicMaterial({ map: makeSign('غسل إيديك', '#ffffff', '#b3382f', '#ef4444') }));
    poster.position.set(leftX + 0.09, 1.9, frontZ - 1.9);
    poster.rotation.y = Math.PI / 2;
    ctx.group.add(poster);

    // A wheelchair by the waiting row, and a gurney on the far side.
    const wcx = leftX + 1.1;
    const wcz = frontZ - 1.4;
    b.cyl(dark, 0.3, 0.3, 0.05, 16, wcx, 0.62, wcz, { z: Math.PI / 2 });
    b.box(steel, 0.06, 0.06, 0.7, wcx - 0.28, 0.62, wcz);
    b.box(steel, 0.06, 0.06, 0.7, wcx + 0.28, 0.62, wcz);
    b.box(steel, 0.6, 0.5, 0.06, wcx, 0.9, wcz - 0.3);
    for (const [ox, oz] of [[-0.28, -0.3], [0.28, -0.3], [-0.28, 0.3], [0.28, 0.3]]) {
      b.cyl(dark, 0.16, 0.16, 0.05, 12, wcx + ox, 0.16, wcz + oz, { z: Math.PI / 2 });
    }
    ctx.collider(wcx, wcz, 0.7, 0.9, 1.0);

    const gx = rightX - 0.6;
    const gz = 1.6;
    b.box(white, 0.9, 0.12, 1.9, gx, 0.72, gz);
    b.box(steel, 0.86, 0.06, 1.8, gx, 0.65, gz);
    b.box(new THREE.MeshStandardMaterial({ color: 0x6f9db3, roughness: 0.8 }), 0.84, 0.08, 0.9, gx, 0.8, gz - 0.35);
    for (const [ox, oz] of [[-0.38, -0.8], [0.38, -0.8], [-0.38, 0.8], [0.38, 0.8]]) {
      b.cyl(steel, 0.05, 0.05, 0.68, 8, gx + ox, 0.34, gz + oz);
      b.cyl(dark, 0.09, 0.09, 0.04, 10, gx + ox, 0.06, gz + oz, { z: Math.PI / 2 });
    }
    ctx.collider(gx, gz, 1.0, 2.0, 0.9);

    // The receptionist's side of the counter: a desk, a terminal and a chair.
    b.box(paleWood, 1.6, 0.06, 0.6, cx + 0.6, 0.78, cz - 0.75);
    for (const [ox, oz] of [[-0.72, -0.24], [0.72, -0.24], [-0.72, 0.24], [0.72, 0.24]]) {
      b.box(dark, 0.05, 0.76, 0.05, cx + 0.6 + ox, 0.4, cz - 0.75 + oz);
    }
    b.box(dark, 0.44, 0.32, 0.06, cx + 0.6, 1.0, cz - 1.0);
    b.box(coldGlow, 0.38, 0.26, 0.02, cx + 0.6, 1.0, cz - 1.04);
    b.box(cream, 0.4, 0.02, 0.16, cx + 0.6, 0.82, cz - 0.7);
    b.box(new THREE.MeshStandardMaterial({ color: 0x1f566f, roughness: 0.7 }), 0.44, 0.06, 0.44, cx - 0.5, 0.5, cz - 1.3);
    b.box(new THREE.MeshStandardMaterial({ color: 0x1f566f, roughness: 0.7 }), 0.44, 0.44, 0.06, cx - 0.5, 0.72, cz - 1.5);
    for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
      b.cyl(steel, 0.02, 0.02, 0.4, 6, cx - 0.5 + ox, 0.28, cz - 1.3 + oz);
    }

    // Vending machine against the left wall, lit from inside. It used to stand
    // on the right, where the bed bays are now.
    b.box(new THREE.MeshStandardMaterial({ color: 0x9c2f2f, roughness: 0.5 }), 0.8, 1.85, 0.7, leftX + 0.42, 1.1, 3.2);
    b.box(glass, 0.03, 1.2, 0.6, leftX + 0.82, 1.35, 3.2);
    for (let s2 = 0; s2 < 3; s2 += 1) {
      for (let i = 0; i < 3; i += 1) {
        b.box([red, green, blue][(s2 + i) % 3], 0.1, 0.16, 0.08, leftX + 0.7, 0.75 + s2 * 0.34, 3.0 + i * 0.18);
      }
    }
    ctx.collider(leftX + 0.42, 3.2, 0.86, 0.76, 2.0);

    // A dressing trolley.
    b.box(steel, 0.7, 0.06, 0.5, -3.3, 0.82, -1.4);
    b.box(white, 0.6, 0.16, 0.4, -3.3, 0.9, -1.4);
    for (const [ox, oz] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) {
      b.cyl(steel, 0.02, 0.02, 0.8, 6, -3.3 + ox, 0.4, -1.4 + oz);
    }
    ctx.collider(-3.3, -1.4, 0.76, 0.56, 1.0);

    // A water cooler by the door.
    b.cyl(white, 0.22, 0.22, 0.9, 12, 2.9, 0.45, frontZ - 1.3);
    b.cyl(glass, 0.16, 0.2, 0.4, 12, 2.9, 1.1, frontZ - 1.3);
    ctx.collider(2.9, frontZ - 1.3, 0.5, 0.5, 1.3);

    // One thing over each bed head, not a row: a wall-mounted patient monitor
    // on a bracket, its screen facing down the bed.
    const screenMat = new THREE.MeshStandardMaterial({
      color: 0x0d1a16,
      emissive: 0x1f6b52,
      emissiveIntensity: 0.42,
      roughness: 0.4,
    });
    for (const mbx of [-1.7, 1.1]) {
      b.box(steel, 0.06, 0.06, 0.34, mbx, 2.02, backZ + 0.2);
      b.box(dark, 0.44, 0.34, 0.12, mbx, 2.02, backZ + 0.36);
      b.box(screenMat, 0.36, 0.26, 0.02, mbx, 2.02, backZ + 0.43);
      b.cyl(steel, 0.015, 0.015, 0.34, 6, mbx, 2.24, backZ + 0.2);
    }
    const erSign = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.55), new THREE.MeshBasicMaterial({ map: makeSign('طوارئ · العناية', '#f2f6f8', '#b3382f', '#ef4444') }));
    erSign.position.set(w * 0.16 + 0.5, 2.8, backZ + 0.09);
    ctx.group.add(erSign);

    // A bench along the right wall, between the cupboard and the gurney.
    b.box(paleWood, 0.5, 0.08, 2.4, rightX - 0.32, 0.46, -1.5);
    for (const oz of [-1.0, 0, 1.0]) {
      b.box(steel, 0.42, 0.42, 0.07, rightX - 0.32, 0.23, -1.5 + oz);
    }
    ctx.collider(rightX - 0.32, -1.5, 0.6, 2.5, 0.9);

    // A clinical band along the walls, so the room is not one white surface.
    // A darker dado to a metre, so the wall has a base instead of being one
    // flat surface from the skirting to the ceiling.
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x66727b, roughness: 0.92 });
    const bandCap = new THREE.MeshStandardMaterial({ color: 0x4d565d, roughness: 0.8 });
    b.box(bandMat, w - 0.4, 0.96, 0.03, 0, 0.62, backZ + 0.02);
    b.box(bandMat, 0.03, 0.96, d - 0.4, leftX + 0.02, 0.62, 0);
    b.box(bandMat, 0.03, 0.96, d - 0.4, rightX - 0.02, 0.62, 0);
    b.box(bandCap, w - 0.4, 0.05, 0.05, 0, 1.12, backZ + 0.03);
    b.box(bandCap, 0.05, 0.05, d - 0.4, leftX + 0.03, 1.12, 0);
    b.box(bandCap, 0.05, 0.05, d - 0.4, rightX - 0.03, 1.12, 0);

    // A nurses' station in the middle of the floor. The room is 13 by 11 m and
    // the middle of it was bare tiles, which reads as a car park with beds in
    // it. It stands off the door-to-gate line, so the way through stays open.
    const nsX = -2.4;
    const nsZ = 0.5;
    b.box(new THREE.MeshStandardMaterial({ color: 0x7f9aa6, roughness: 0.55 }), 2.0, 0.9, 0.75, nsX, 0.55, nsZ);
    b.box(paleWood, 2.1, 0.06, 0.85, nsX, 1.02, nsZ);
    b.box(dark, 0.4, 0.3, 0.05, nsX - 0.5, 1.24, nsZ - 0.1);
    b.box(coldGlow, 0.34, 0.24, 0.02, nsX - 0.5, 1.24, nsZ - 0.13);
    b.box(cream, 0.34, 0.02, 0.14, nsX - 0.5, 1.08, nsZ + 0.18);
    for (let f = 0; f < 4; f += 1) {
      b.box(white, 0.28, 0.05, 0.36, nsX + 0.45, 1.08 + f * 0.05, nsZ);
    }
    ctx.collider(nsX, nsZ, 2.1, 0.9, 1.1);
    // The chair on the working side, and a curtain rail over the bay beside it.
    b.box(dark, 0.44, 0.06, 0.44, nsX, 0.5, nsZ + 0.9);
    b.box(dark, 0.44, 0.44, 0.05, nsX, 0.72, nsZ + 1.12);
    for (const [ox, oz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
      b.cyl(steel, 0.02, 0.02, 0.5, 6, nsX + ox, 0.25, nsZ + 0.9 + oz);
    }
    // ---- Two bed bays, under the ceiling they hang from -------------------
    // A ward's beds are what the room is for. A bed with a curtain track over
    // it and a monitor on a stand beside it is the thing that says hospital.
    // They stand on the right, heads to the wall, where the player walks in and
    // sees them beside the counter rather than behind it.
    const linenMat = new THREE.MeshStandardMaterial({ color: 0xe8ecee, roughness: 0.95 });
    const sheetMat = new THREE.MeshStandardMaterial({ color: 0x7fa6bd, roughness: 0.95 });
    const pillowMat = new THREE.MeshStandardMaterial({ color: 0xedf1f3, roughness: 0.95 });
    const bedFrame = new THREE.MeshStandardMaterial({ color: 0x8b949c, roughness: 0.42, metalness: 0.6 });
    const bed = (bx: number, bz: number) => {
      // A hospital bed is a tube frame with a mattress dropped into it. Built
      // as a deck it read as a dark slab on thin legs.
      const tube = (len: number, x: number, y: number, z: number, alongZ: boolean) => {
        b.cyl(bedFrame, 0.032, 0.032, len, 8, x, y, z, alongZ ? { x: Math.PI / 2 } : { z: Math.PI / 2 });
      };
      // Legs, castors, and the rails that tie them together.
      for (const [ox, oz] of [[-0.5, -0.92], [0.5, -0.92], [-0.5, 0.92], [0.5, 0.92]]) {
        b.cyl(bedFrame, 0.03, 0.03, 0.46, 8, bx + ox, 0.29, bz + oz);
        b.cyl(dark, 0.07, 0.07, 0.05, 8, bx + ox, 0.06, bz + oz, { z: Math.PI / 2 });
      }
      for (const side of [-1, 1]) {
        tube(1.84, bx + side * 0.5, 0.54, bz, true);
        tube(1.84, bx + side * 0.5, 0.28, bz, true);
      }
      tube(1.0, bx, 0.54, bz - 0.92, false);
      tube(1.0, bx, 0.54, bz + 0.92, false);
      // The mattress, a lighter block that sits inside the rails.
      b.box(linenMat, 0.92, 0.22, 1.82, bx, 0.68, bz);
      // The blanket, one colour for both beds, turned down at the head.
      b.box(sheetMat, 0.95, 0.1, 1.28, bx, 0.81, bz + 0.28);
      b.box(white, 0.96, 0.12, 0.2, bx, 0.815, bz - 0.42);
      // A pillow you can see is a pillow: two of them, one behind the other.
      b.box(pillowMat, 0.52, 0.14, 0.32, bx, 0.85, bz - 0.7);
      b.box(pillowMat, 0.5, 0.1, 0.28, bx, 0.93, bz - 0.74);
      // A tube head and foot, not panels.
      for (const oz of [-1.02, 1.02]) {
        b.cyl(bedFrame, 0.032, 0.032, 0.98, 8, bx, oz < 0 ? 1.02 : 0.84, bz + oz);
        tube(1.0, bx, oz < 0 ? 1.5 : 1.08, bz + oz, false);
        b.cyl(bedFrame, 0.03, 0.03, 0.5, 8, bx - 0.49, 0.75, bz + oz);
        b.cyl(bedFrame, 0.03, 0.03, 0.5, 8, bx + 0.49, 0.75, bz + oz);
      }
      // The monitor at the head, on its stand.
      b.cyl(steel, 0.02, 0.02, 1.4, 6, bx + 0.8, 0.7, bz - 0.85);
      b.box(dark, 0.32, 0.24, 0.18, bx + 0.8, 1.48, bz - 0.85);
      b.box(coldGlow, 0.26, 0.18, 0.02, bx + 0.8, 1.48, bz - 0.94);
      // The drip stand, and the locker with a jug on it.
      b.cyl(steel, 0.02, 0.02, 1.6, 6, bx - 0.74, 0.8, bz - 0.55);
      b.cyl(steel, 0.16, 0.16, 0.03, 10, bx - 0.74, 0.16, bz - 0.55);
      b.box(glass, 0.1, 0.22, 0.06, bx - 0.74, 1.5, bz - 0.55);
      b.box(paleWood, 0.46, 0.62, 0.46, bx - 0.84, 0.31, bz + 0.42);
      b.cyl(white, 0.09, 0.09, 0.16, 10, bx - 0.84, 0.7, bz + 0.42);
      ctx.collider(bx, bz, 1.55, 2.2, 0.95);
    };
    bed(-1.7, -4.1);
    bed(1.1, -4.1);

    // Curtain tracks over the bays, and the curtains drawn back at the heads.
    const curtainMat = new THREE.MeshStandardMaterial({ color: 0xa9bcc6, roughness: 0.95 });
    for (const trackX of [-2.55, -0.3, 1.95]) {
      b.box(steel, 0.06, 0.05, 2.7, trackX, ceilingY - 0.11, -3.9);
      // Two leaves to a fold, so a curtain reads as cloth and not as a strip
      // of card, and the run comes further out into the bay.
      for (let c = 0; c < 5; c += 1) {
        b.box(curtainMat, 0.03, 1.9, 0.26, trackX, 1.94, -4.9 + c * 0.5 - 0.1);
        b.box(curtainMat, 0.03, 1.9, 0.26, trackX + 0.04, 1.94, -4.9 + c * 0.5 + 0.1);
      }
    }

    // ---- Light with a reason ---------------------------------------------
    // Each fitting sits over the thing it is there to light, and the station's
    // is the brightest in the room: that is where the staff are, and it is what
    // makes a ward read as a ward at night. The room stays cool; the warmth is
    // the station light, not the walls.
    const fitting = (fx: number, fz: number, mat: THREE.Material, color: number, intensity: number, distance: number) => {
      b.box(dark, 1.15, 0.07, 0.34, fx, ceilingY - 0.1, fz);
      b.box(mat, 1.05, 0.04, 0.26, fx, ceilingY - 0.14, fz);
      const light = new THREE.PointLight(color, intensity, distance, 2);
      light.position.set(fx, ceilingY - 0.4, fz);
      ctx.group.add(light);
    };
    // The station's light is meant to pool on the station. At 11 m of range it
    // was lighting the far wall and turning neutral grey to tan.
    // A pool on the desk and a gradient up the wall, not a hole in the
    // plaster: the range is short enough that the light lands where it is
    // meant to and the wall is left to fall off on its own.
    fitting(nsX, nsZ, glow, 0xfff2e0, 13, 6);
    // Over the feet of the beds, not the heads: a fitting 2 m off the wall puts
    // a white hole in the plaster, and the wall should fall off on its own.
    fitting(-1.7, -2.5, coldGlow, 0xdfeaf5, 6, 4.5);
    fitting(1.1, -2.5, coldGlow, 0xdfeaf5, 6, 4.5);
    fitting(cx, cz + 0.3, coldGlow, 0xe6eef7, 9, 7);

    // The right wall, over the bench: the whiteboard the shift hands over on,
    // and a shelf of folded linen. It was the barest surface in the room.
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f7, roughness: 0.35 });
    b.box(boardMat, 0.04, 0.82, 1.24, rightX - 0.07, 1.62, -2.4);
    b.box(steel, 0.06, 0.04, 1.28, rightX - 0.09, 1.19, -2.4);
    b.box(dark, 0.03, 0.07, 0.18, rightX - 0.12, 1.23, -2.12);
    b.box(paleWood, 0.34, 0.05, 1.3, rightX - 0.2, 1.86, -0.4);
    for (let i = 0; i < 4; i += 1) {
      b.box(linenMat, 0.26, 0.14, 0.28, rightX - 0.2, 1.96, -0.9 + i * 0.32);
    }

    // ---- One composed wall, not a collage --------------------------------
    // A noticeboard with the rota and the safety sheets pinned to it, on the
    // wall the staff walk past. A ward has one, and a blank plane does not read
    // as a room someone works in.
    const cork = new THREE.MeshStandardMaterial({ color: 0xa9855c, roughness: 0.95 });
    b.box(paleWood, 1.9, 1.15, 0.06, -1.9, 1.95, backZ + 0.05);
    b.box(cork, 1.78, 1.03, 0.03, -1.9, 1.95, backZ + 0.09);
    const papers: Array<[number, number, number, number]> = [
      [-0.62, 0.24, 0.3, 0.38],
      [-0.18, 0.26, 0.26, 0.34],
      [0.3, 0.2, 0.34, 0.42],
      [0.72, 0.26, 0.24, 0.3],
      [-0.45, -0.28, 0.3, 0.34],
      [0.05, -0.3, 0.4, 0.26],
      [0.62, -0.24, 0.26, 0.34],
    ];
    papers.forEach(([ox, oy, pw, ph], i) => {
      b.box(i % 3 === 0 ? cream : white, pw, ph, 0.012, -1.9 + ox, 1.95 + oy, backZ + 0.12, ((i % 5) - 2) * 0.03);
    });
    b.box(red, 0.09, 0.09, 0.02, -2.35, 2.34, backZ + 0.13);
    b.box(blue, 0.09, 0.09, 0.02, -1.15, 2.3, backZ + 0.13);

    // A hand-sanitiser stand by the door.
    b.cyl(steel, 0.03, 0.03, 1.2, 8, -1.4, 0.6, frontZ - 0.9);
    b.box(white, 0.2, 0.24, 0.14, -1.4, 1.28, frontZ - 0.9);
    b.box(glow, 0.08, 0.08, 0.02, -1.4, 1.2, frontZ - 0.97);

    // A potted plant, because a waiting room with none reads as a corridor.
    for (const [px, pz] of [[rightX - 0.6, frontZ - 0.8], [leftX + 0.6, backZ + 0.8]] as Array<[number, number]>) {
      b.cyl(new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.9 }), 0.2, 0.16, 0.34, 12, px, 0.3, pz);
      for (let f = 0; f < 7; f += 1) {
        const ang = (f / 7) * Math.PI * 2;
        b.cone(new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.85 }), 0.09, 0.6, 6, px + Math.cos(ang) * 0.1, 0.72, pz + Math.sin(ang) * 0.1, { z: Math.cos(ang) * 0.5, x: Math.sin(ang) * 0.5 });
      }
      ctx.collider(px, pz, 0.44, 0.44, 0.9);
    }
  }

  if (kind === 'koshary') {
    // Sultan Koshary: stainless trays of rice, lentils and pasta under the
    // counter glass, a stove of big pots behind, a menu board, and the round
    // tables the shop's customers actually eat at.
    const trayMat = new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.3, metalness: 0.8 });
    const rice = new THREE.MeshStandardMaterial({ color: 0xe8dcb4, roughness: 0.95 });
    const lentil = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.95 });
    const pasta = new THREE.MeshStandardMaterial({ color: 0xd9b46a, roughness: 0.95 });
    const sauce = new THREE.MeshStandardMaterial({ color: 0xa8331f, roughness: 0.8 });

    // A bain-marie across the counter: four trays in a steel well.
    b.box(trayMat, Math.min(cw - 0.5, 3.4), 0.14, 0.6, cx, top + 0.08, cz - 0.1);
    const trayW = 0.72;
    for (let i = 0; i < 4; i += 1) {
      const tx2 = cx - 1.5 + i * 0.98;
      b.box(trayMat, trayW, 0.12, 0.52, tx2, top + 0.16, cz - 0.1);
      b.box([rice, lentil, pasta, sauce][i], trayW - 0.08, 0.06, 0.44, tx2, top + 0.22, cz - 0.1);
    }
    // A stack of bowls and a ladle rest.
    for (let i = 0; i < 5; i += 1) {
      b.cyl(white, 0.16, 0.13, 0.09, 12, cx + 1.95, top + 0.06 + i * 0.05, cz + 0.1);
    }
    b.cyl(steel, 0.02, 0.02, 0.3, 8, cx + 1.6, top + 0.2, cz + 0.1);

    // The stove behind: three big pots, steam-dark wall behind them.
    b.box(steel, 3.0, 0.9, 0.7, cx, 0.45, backZ + 0.4);
    for (let i = 0; i < 3; i += 1) {
      b.cyl(trayMat, 0.32, 0.3, 0.44, 16, cx - 1.0 + i * 1.0, 1.12, backZ + 0.4);
      b.cyl(dark, 0.33, 0.33, 0.04, 16, cx - 1.0 + i * 1.0, 1.35, backZ + 0.4);
    }
    ctx.collider(cx, backZ + 0.4, 3.1, 0.8, 1.3);

    // Menu board with prices over the counter.
    const menu = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.9), new THREE.MeshBasicMaterial({ map: makeSign('كشري · مكرونة · عدس · صلصة', '#1b1410', '#f6e6b8', '#d9a733') }));
    menu.position.set(cx, h - 0.85, backZ + 0.09);
    ctx.group.add(menu);

    // Sauce bottles and pickle jars on a shelf at the side.
    b.box(paleWood, 1.2, 0.06, 0.3, rightX - 0.7, 1.6, backZ + 0.2);
    for (let i = 0; i < 8; i += 1) {
      b.cyl(i % 2 ? sauce : green, 0.05, 0.05, 0.22, 8, rightX - 1.2 + i * 0.14, 1.75, backZ + 0.2);
    }

    // Round tables with stools in the front half of the shop.
    for (const [tx3, tz3] of [[-2.4, 1.9], [2.4, 1.9], [-2.4, 3.4], [2.4, 3.4]] as Array<[number, number]>) {
      b.cyl(dark, 0.2, 0.22, 0.05, 12, tx3, 0.16, tz3);
      b.cyl(steel, 0.045, 0.045, 0.7, 8, tx3, 0.5, tz3);
      b.cyl(trayMat, 0.42, 0.42, 0.05, 16, tx3, 0.88, tz3);
      ctx.collider(tx3, tz3, 0.9, 0.9, 0.9);
      // Four chairs round each table. Two stools tucked under the top read as
      // nothing at all from the door, and people do not eat koshary standing up.
      for (const [ox, oz, ry] of [[-0.72, 0, 0], [0.72, 0, 0], [0, -0.72, Math.PI / 2], [0, 0.72, Math.PI / 2]] as Array<[number, number, number]>) {
        const chx2 = tx3 + ox;
        const chz2 = tz3 + oz;
        b.box(wood, 0.42, 0.05, 0.42, chx2, 0.45, chz2, ry);
        b.box(wood, 0.42, 0.44, 0.05, chx2 + Math.sin(ry) * 0.2, 0.68, chz2 + Math.cos(ry) * 0.2, ry);
        for (const [lx4, lz4] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
          b.box(dark, 0.04, 0.44, 0.04, chx2 + lx4, 0.22, chz2 + lz4);
        }
      }
    }
    // A drinks fridge in the corner.
    b.box(white, 0.7, 1.7, 0.62, leftX + 0.4, 0.87, frontZ - 1.4);
    b.box(glass, 0.03, 1.4, 0.5, leftX + 0.72, 0.95, frontZ - 1.4);
    for (let s = 0; s < 3; s += 1) {
      for (let i = 0; i < 3; i += 1) {
        b.cyl([red, green, blue][(s + i) % 3], 0.05, 0.05, 0.2, 8, leftX + 0.6, 0.4 + s * 0.42, frontZ - 1.6 + i * 0.2);
      }
    }
    ctx.collider(leftX + 0.4, frontZ - 1.4, 0.76, 0.68, 1.8);

    // Wainscot: the lower half of these shops is tiled, not painted.
    const tileMat = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, roughness: 0.35, metalness: 0.05 });
    b.box(tileMat, w - 0.4, 1.1, 0.04, 0, 0.7, backZ + 0.02);
    b.box(tileMat, 0.04, 1.1, d - 0.4, leftX + 0.02, 0.7, 0);
    b.box(tileMat, 0.04, 1.1, d - 0.4, rightX - 0.02, 0.7, 0);
  }

  if (kind === 'armory') {
    // The Moallem's armory: crates of ammunition, a workbench with the tools
    // out, lockers, sandbags, and a hard light over the counter.
    const crate = new THREE.MeshStandardMaterial({ color: 0x4a5a3a, roughness: 0.85 });
    const ammo = new THREE.MeshStandardMaterial({ color: 0x8a7a3a, roughness: 0.6, metalness: 0.4 });

    for (let s = 0; s < 3; s += 1) {
      b.box(crate, 1.0, 0.42, 0.7, leftX + 0.6, 0.3 + s * 0.44, backZ + 0.9);
      b.box(dark, 1.02, 0.04, 0.72, leftX + 0.6, 0.52 + s * 0.44, backZ + 0.9);
    }
    ctx.collider(leftX + 0.6, backZ + 0.9, 1.1, 0.8, 1.4);
    for (let s = 0; s < 2; s += 1) {
      b.box(crate, 0.8, 0.36, 0.6, leftX + 1.9, 0.27 + s * 0.38, backZ + 0.7);
    }

    // Workbench along the right wall with tools laid out.
    b.box(paleWood, 0.7, 0.08, 3.0, rightX - 0.4, 0.92, -0.6);
    b.box(dark, 0.66, 0.7, 2.9, rightX - 0.4, 0.5, -0.6);
    for (let i = 0; i < 6; i += 1) {
      b.box(steel, 0.06, 0.05, 0.26, rightX - 0.4, 0.98, -1.7 + i * 0.42);
    }
    b.box(steel, 0.3, 0.12, 0.2, rightX - 0.4, 1.02, 0.5);
    b.box(red, 0.24, 0.1, 0.16, rightX - 0.4, 0.99, -1.0);
    ctx.collider(rightX - 0.4, -0.6, 0.8, 3.0, 1.0);

    // A pegboard of parts above the bench, and a hanging light.
    b.box(paleWood, 0.06, 1.0, 2.6, rightX - 0.1, 1.9, -0.6);
    for (let i = 0; i < 9; i += 1) {
      b.cyl(ammo, 0.03, 0.03, 0.14, 6, rightX - 0.16, 1.6 + (i % 3) * 0.24, -1.6 + Math.floor(i / 3) * 0.9);
    }
    b.cyl(dark, 0.02, 0.02, 0.5, 6, cx, h - 0.3, cz + 0.6);
    b.cone(dark, 0.26, 0.22, 14, cx, h - 0.56, cz + 0.6);
    b.sphere(glow, 0.1, 12, cx, h - 0.66, cz + 0.6);
    const hard = new THREE.PointLight(0xffeccc, 18, 10, 2);
    hard.position.set(cx, h - 0.75, cz + 0.6);
    ctx.group.add(hard);

    // Lockers by the door, and sandbags stacked against the front wall.
    for (let i = 0; i < 3; i += 1) {
      b.box(new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.55, metalness: 0.3 }), 0.5, 1.9, 0.5, leftX + 0.35, 1.05, frontZ - 1.2 - i * 0.52);
    }
    ctx.collider(leftX + 0.35, frontZ - 1.7, 0.6, 1.7, 2.0);
    for (let s = 0; s < 2; s += 1) {
      for (let i = 0; i < 3; i += 1) {
        b.box(new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 1 }), 0.7, 0.28, 0.5, rightX - 1.4 + i * 0.72, 0.26 + s * 0.3, frontZ - 0.6);
      }
    }
  }

  if (kind === 'tech') {
    // Abqarino's shop: desks of monitors, a server rack with its lights on,
    // cable trays, boxes of stock and a neon sign.
    const desk = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.5 });
    const screen = new THREE.MeshStandardMaterial({ color: 0x0b2a33, emissive: 0x14b8a6, emissiveIntensity: 0.9, roughness: 0.3 });
    const screen2 = new THREE.MeshStandardMaterial({ color: 0x1a1030, emissive: 0x7c3aed, emissiveIntensity: 0.8, roughness: 0.3 });

    // Two desks along the left wall.
    for (let i = 0; i < 2; i += 1) {
      const dz = -d / 2 + 1.6 + i * 2.0;
      b.box(desk, 0.9, 0.06, 1.8, leftX + 0.6, 0.78, dz);
      for (const [ox, oz] of [[-0.35, -0.8], [0.35, -0.8], [-0.35, 0.8], [0.35, 0.8]]) {
        b.box(dark, 0.06, 0.76, 0.06, leftX + 0.6 + ox, 0.4, dz + oz);
      }
      b.box(dark, 0.06, 0.42, 0.62, leftX + 0.78, 1.06, dz);
      b.box(i ? screen2 : screen, 0.02, 0.34, 0.54, leftX + 0.82, 1.06, dz);
      b.box(dark, 0.28, 0.02, 0.34, leftX + 0.6, 0.82, dz + 0.1);
      b.box(cream, 0.26, 0.015, 0.12, leftX + 0.6, 0.83, dz + 0.1);
      ctx.collider(leftX + 0.6, dz, 1.0, 1.9, 1.2);
    }

    // A server rack against the back wall, with status LEDs.
    b.box(dark, 0.8, 1.9, 0.7, rightX - 0.6, 1.1, backZ + 0.5);
    for (let s = 0; s < 6; s += 1) {
      b.box(steel, 0.7, 0.05, 0.6, rightX - 0.6, 0.5 + s * 0.24, backZ + 0.5);
      for (let i = 0; i < 4; i += 1) {
        b.box(i % 2 ? green : red, 0.03, 0.03, 0.02, rightX - 0.85 + i * 0.12, 0.55 + s * 0.24, backZ + 0.86);
      }
    }
    ctx.collider(rightX - 0.6, backZ + 0.5, 0.9, 0.8, 2.0);

    // Cable tray running along the ceiling to the rack.
    b.box(dark, w * 0.7, 0.06, 0.18, 0, h - 0.35, -0.6);
    for (let i = 0; i < 5; i += 1) {
      b.cyl(blue, 0.03, 0.03, 0.5, 6, -w * 0.25 + i * 0.5, h - 0.62, -0.6, { z: Math.PI / 2 });
    }

    // Boxes of stock stacked by the door and a shelf of phones.
    for (let s = 0; s < 3; s += 1) {
      b.box(paleWood, 0.7, 0.34, 0.6, rightX - 0.6, 0.3 + s * 0.36, frontZ - 1.2);
    }
    b.box(paleWood, 1.4, 0.06, 0.3, 0, 1.7, backZ + 0.2);
    for (let i = 0; i < 7; i += 1) {
      b.box(dark, 0.14, 0.02, 0.24, -0.6 + i * 0.2, 1.74, backZ + 0.2);
    }
    ctx.collider(rightX - 0.6, frontZ - 1.2, 0.8, 0.7, 1.2);

    // Neon sign over the counter.
    const neon = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.5), new THREE.MeshBasicMaterial({ map: makeSign('عبقرينو · تكنولوجي', '#0b1220', '#5eead4') }));
    neon.position.set(cx, h - 0.8, backZ + 0.09);
    ctx.group.add(neon);
    const shopLight = new THREE.PointLight(0x9ff5e6, 12, 9, 2);
    shopLight.position.set(cx, h - 1.0, backZ + 0.8);
    ctx.group.add(shopLight);
  }

  b.flush(ctx.group);
}
