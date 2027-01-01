import * as THREE from 'three';
import { FitOutBatch, makeCanvasTexture } from './fitout';

/**
 * Fit-out for the police headquarters.
 *
 * The lobby is the room the player judges the station by, so it is built at the
 * proportions of the approved concept: 11.6 x 9.4 x 3.8, the counter 1.4 m off
 * the back wall and ~5.2 m from the door, the navy feature wall carrying the
 * state emblem cut straight out of the concept image, the holding cell in the
 * right corner and the waiting side along the left wall.
 *
 * Behind the lobby the rest of the 22 m shell is a lit back-of-house corridor
 * with real doors, and the cells, armory, interrogation room and the captain's
 * office open off it.
 *
 * Everything is built as boxes, cylinders and cones into a FitOutBatch and
 * merged per material, so the whole dressing costs a dozen draw calls.
 */
export interface PoliceFitOutCtx {
  /** The interior group, in interior-local space. */
  group: THREE.Group;
  /** Registers a world-space wall collider from interior-local metres. */
  collider: (lx: number, lz: number, w: number, d: number, h?: number) => void;
  dims: { w: number; d: number; h: number; wallThick: number; partitionX: number };
  /** The shared counter, so the dressing lines up with whatever width it got. */
  counter: { w: number; z: number; d: number; x?: number };
  /** Materials the shared builder already owns. */
  mats: {
    innerWall: THREE.Material;
    glass: THREE.Material;
    wood: THREE.Material;
    dark: THREE.Material;
    accent: THREE.Material;
  };
}
/** Navy of the feature wall and the entrance mat. */
const NAVY = 0x18253d;
/** The gold of the emblem, the stanchions and the door plates. */
const BRASS = 0xb99247;

const BASE = (((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ?? '/').replace(/\/$/, '');

/** A texture from the game's public folder (the concept crops live in /tex). */
function loadTex(path: string): THREE.Texture {
  const tex = new THREE.TextureLoader().load(`${BASE}${path}`);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

/**
 * The floor plan, in interior-local metres. Local +z is the street door and
 * local -z is the back of the building, so the lobby is the front 9.4 m of the
 * 22 m shell and the rest is a back-of-house corridor the rooms open off.
 *
 * The lobby is 11.6 x 9.4 x 3.8, the counter stands 1.4 m off its back wall and
 * ~5.2 m from the door: the proportions of the concept, measured off it.
 */
export const POLICE_PLAN = {
  lobby: { x0: -5.8, x1: 5.8, z0: 1.375, z1: 10.775, h: 3.8 },
  corridor: { x0: -3.4, x1: 0.6, z0: -10.775, z1: 1.225, h: 3.8 },
  wall: 0.3,
};

/** The open staff doorway from the lobby into the corridor. */
const STAFF_DOOR = { x0: -2.9, x1: -1.1, h: 2.25 };

/** Counter position and width the shared builder is asked for (review separately). */
export const POLICE_COUNTER = { z: 3.5, w: 6.6, x: -0.4 };

/** The holding cell that opens off the lobby's right side, as in the concept. */
export const POLICE_LOBBY_CELL = { x0: 3.4, x1: 5.65, z0: 1.6, z1: 5.2, front: 3.4 };

// ---------------------------------------------------------------------------
// Shell: lobby walls, ceiling, corridor and its doors
// ---------------------------------------------------------------------------

export function buildPolicePlan(ctx: PoliceFitOutCtx): void {
  const b = new FitOutBatch();
  const L = POLICE_PLAN.lobby;
  const C = POLICE_PLAN.corridor;
  const T = POLICE_PLAN.wall;

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd3cfc7, roughness: 0.94 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.97 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2b313a, roughness: 0.42, metalness: 0.65 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x5f5546, roughness: 0.26, metalness: 0.2 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.45, metalness: 0.6 });
  const brassMat = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.28, metalness: 0.9 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.6 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.6 });

  const wall = (x: number, z: number, w: number, d: number, h: number, mat = wallMat) => {
    b.box(mat, w, h, d, x, h / 2, z);
    ctx.collider(x, z, w, d, h);
  };

  // Lobby side walls.
  wall(L.x0, (L.z0 + L.z1) / 2, T, L.z1 - L.z0, L.h);
  wall(L.x1, (L.z0 + L.z1) / 2, T, L.z1 - L.z0, L.h);

  // Lobby back wall, broken by the staff doorway.
  const bz = L.z0;
  const leftW = STAFF_DOOR.x0 - (L.x0 - T / 2);
  wall(L.x0 - T / 2 + leftW / 2, bz, leftW, T, L.h);
  const rightW = L.x1 + T / 2 - STAFF_DOOR.x1;
  wall(STAFF_DOOR.x1 + rightW / 2, bz, rightW, T, L.h);
  const headW = STAFF_DOOR.x1 - STAFF_DOOR.x0;
  b.box(wallMat, headW, L.h - STAFF_DOOR.h, T, (STAFF_DOOR.x0 + STAFF_DOOR.x1) / 2, (L.h + STAFF_DOOR.h) / 2, bz);
  // The staff door, standing open into the corridor.
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.06, STAFF_DOOR.h - 0.06, headW - 0.08), steelMat);
  leaf.position.set(STAFF_DOOR.x0 + 0.03, STAFF_DOOR.h / 2, bz - T / 2 - (headW - 0.08) / 2);
  ctx.group.add(leaf);
  b.box(steelMat, 0.1, STAFF_DOOR.h, 0.1, STAFF_DOOR.x0, STAFF_DOOR.h / 2, bz);
  b.box(steelMat, 0.1, STAFF_DOOR.h, 0.1, STAFF_DOOR.x1, STAFF_DOOR.h / 2, bz);

  // Lobby ceiling and stone floor.
  b.box(ceilMat, L.x1 - L.x0 + T, 0.08, L.z1 - L.z0 + T, (L.x0 + L.x1) / 2, L.h, (L.z0 + L.z1) / 2);
  const marble = makeMarbleTexture();
  marble.wrapS = THREE.RepeatWrapping;
  marble.wrapT = THREE.RepeatWrapping;
  marble.repeat.set(8, 6.5);
  const marbleMat = new THREE.MeshStandardMaterial({ map: marble, roughness: 0.14, metalness: 0.45, color: 0xffffff });
  const lobbyFloor = new THREE.Mesh(new THREE.PlaneGeometry(L.x1 - L.x0, L.z1 - L.z0), marbleMat);
  lobbyFloor.rotation.x = -Math.PI / 2;
  lobbyFloor.position.set((L.x0 + L.x1) / 2, 0.135, (L.z0 + L.z1) / 2);
  lobbyFloor.receiveShadow = true;
  ctx.group.add(lobbyFloor);

  // Corridor: two long walls with two doorways each, a back wall with one.
  const doors = [-3.0, -7.0];
  const buildRun = (x: number, z0: number, z1: number) => {
    // A wall along z at `x`, broken by a 1.3 m doorway at each of `doors`.
    let cursor = z1;
    for (const dz of doors) {
      const d0 = dz - 0.65;
      const d1 = dz + 0.65;
      if (cursor > d1) {
        wall(x, (d1 + cursor) / 2, T, cursor - d1, C.h);
      }
      // Frame and an open leaf, so the room behind is reachable.
      b.box(steelMat, T + 0.02, C.h - 2.2, 0.08, x, 2.2 + (C.h - 2.2) / 2, d1);
      b.box(steelMat, 0.08, 2.2, 0.08, x, 1.1, d1);
      b.box(steelMat, 0.08, 2.2, 0.08, x, 1.1, d0);
      const lf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.12, 1.22), steelMat);
      lf.position.set(x + (x < 0 ? -0.62 : 0.62), 1.06, d0 + 0.61);
      lf.rotation.y = Math.PI / 2;
      ctx.group.add(lf);
      cursor = d0;
    }
    if (cursor > C.z0 + T / 2) wall(x, (C.z0 + cursor) / 2, T, cursor - C.z0, C.h);
  };
  buildRun(C.x0, C.z0, C.z1);
  buildRun(C.x1, C.z0, C.z1);
  // Corridor back wall: solid, the rooms all open off the sides.
  const bdC = (C.x0 + C.x1) / 2;
  wall(bdC, C.z0, C.x1 - C.x0 + T * 2, T, C.h);
  b.box(ceilMat, C.x1 - C.x0 + T, 0.08, C.z1 - C.z0 + T, (C.x0 + C.x1) / 2, C.h, (C.z0 + C.z1) / 2);
  const corrFloor = new THREE.Mesh(new THREE.PlaneGeometry(C.x1 - C.x0, C.z1 - C.z0), floorMat);
  corrFloor.rotation.x = -Math.PI / 2;
  corrFloor.position.set((C.x0 + C.x1) / 2, 0.135, (C.z0 + C.z1) / 2);
  ctx.group.add(corrFloor);

  // Corridor lighting: two strips and a warm point light.
  const stripMat = new THREE.MeshStandardMaterial({ color: 0xf6f2e6, emissive: 0xfff3d6, emissiveIntensity: 0.9, roughness: 0.6 });
  for (const z of [-2.4, -6.4, -9.8]) {
    b.box(stripMat, 0.24, 0.05, 2.6, bdC, C.h - 0.06, z);
  }
  const corridorLight = new THREE.PointLight(0xffe7bd, 26, 16, 2);
  corridorLight.position.set(bdC, C.h - 0.5, -5.4);
  ctx.group.add(corridorLight);
  // Exit sign over the staff doorway back into the lobby.
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.2), new THREE.MeshBasicMaterial({ map: makePlateTexture('مخرج', undefined, true) }));
  exitSign.position.set(-2.0, 2.55, C.z1 - 0.02);
  exitSign.rotation.y = Math.PI;
  ctx.group.add(exitSign);
  b.box(steelMat, 0.62, 0.26, 0.03, -2.0, 2.55, C.z1 - 0.005);

  // Room signage over each doorway, so the corridor says where it goes.
  const signs: { x: number; z: number; text: string; flip: boolean }[] = [
    { x: C.x0, z: -3.0, text: 'الزنازين', flip: false },
    { x: C.x0, z: -7.0, text: 'التحقيق', flip: false },
    { x: C.x1, z: -3.0, text: 'التسليح', flip: true },
    { x: C.x1, z: -7.0, text: 'مكتب المأمور', flip: true },
  ];
  for (const sg of signs) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.26), new THREE.MeshBasicMaterial({ map: makePlateTexture(sg.text) }));
    pl.position.set(sg.x + (sg.flip ? -T / 2 - 0.01 : T / 2 + 0.01), 2.62, sg.z);
    pl.rotation.y = sg.flip ? -Math.PI / 2 : Math.PI / 2;
    ctx.group.add(pl);
    // A thin steel backer so the plate does not float on the plaster.
    b.box(steelMat, 0.02, 0.32, 0.8, sg.x + (sg.flip ? -T / 2 - 0.005 : T / 2 + 0.005), 2.62, sg.z);
  }
  // Painted dado band down both walls, at hand height.
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x1f3b63, roughness: 0.85 });
  for (const x of [C.x0 + T / 2 + 0.005, C.x1 - T / 2 - 0.005]) {
    b.box(bandMat, 0.01, 0.12, C.z1 - C.z0, x, 1.06, (C.z0 + C.z1) / 2);
  }
  // A chair in the corridor, outside the far rooms.
  b.box(new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.6 }), 0.42, 0.05, 0.42, C.x1 - 0.4, 0.45, -5.5);
  b.box(darkSteel, 0.04, 0.42, 0.04, C.x1 - 0.6, 0.22, -5.7);
  b.box(darkSteel, 0.04, 0.42, 0.04, C.x1 - 0.2, 0.22, -5.7);
  b.box(darkSteel, 0.04, 0.42, 0.04, C.x1 - 0.6, 0.22, -5.3);
  b.box(darkSteel, 0.04, 0.42, 0.04, C.x1 - 0.2, 0.22, -5.3);
  b.box(darkSteel, 0.05, 0.5, 0.42, C.x1 - 0.16, 0.72, -5.5);

  // Back wall: fire hose cabinet, a bench, and a clock.
  const benchWood = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.6 });
  const hoseMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5, metalness: 0.2 });
  b.box(hoseMat, 0.9, 1.0, 0.2, -2.5, 1.4, C.z0 + T / 2 + 0.1);
  b.box(new THREE.MeshStandardMaterial({ color: 0xcfe6ef, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.55 }), 0.7, 0.72, 0.03, -2.5, 1.45, C.z0 + T / 2 + 0.21);
  b.cyl(steelMat, 0.16, 0.16, 0.06, 14, -2.5, 1.45, C.z0 + T / 2 + 0.24, { x: Math.PI / 2 });
  b.box(steelMat, 0.06, 1.2, 0.06, -0.6, 0.75, C.z0 + T / 2 + 0.22);
  b.box(benchWood, 0.5, 0.06, 1.5, -0.6, 1.36, C.z0 + T / 2 + 0.22);
  b.box(benchWood, 0.5, 0.06, 1.5, -0.6, 0.5, C.z0 + T / 2 + 0.22);
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshStandardMaterial({ color: 0xf4f2ea, roughness: 0.8 }));
  clockFace.position.set(0.0, 2.3, C.z0 + T / 2 + 0.02);
  ctx.group.add(clockFace);

  b.flush(ctx.group);
}
/** Polished marble: warm cream tiles with veins and a darker grout, as in the concept. */
function makeMarbleTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#a1917a';
    ctx.fillRect(0, 0, w, h);
    const tiles = 3;
    const step = w / tiles;
    for (let ty = 0; ty < tiles; ty += 1) {
      for (let tx = 0; tx < tiles; tx += 1) {
        const x = tx * step;
        const y = ty * step;
        const shade = 0.84 + ((tx * 7 + ty * 13) % 5) * 0.035;
        ctx.fillStyle = `rgb(${Math.round(168 * shade)},${Math.round(152 * shade)},${Math.round(128 * shade)})`;
        ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
        // A few veins per tile.
        for (let v = 0; v < 3; v += 1) {
          ctx.strokeStyle = `rgba(${120 + v * 10},${106 + v * 8},${86 + v * 8},0.16)`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + 8, y + ((v * 61 + 30) % (step - 16)));
          ctx.bezierCurveTo(
            x + step * 0.35, y + ((v * 97 + 80) % (step - 16)),
            x + step * 0.65, y + ((v * 53 + 140) % (step - 16)),
            x + step - 8, y + ((v * 79 + 60) % (step - 16)),
          );
          ctx.stroke();
        }
      }
    }
    // Grout lines.
    ctx.strokeStyle = 'rgba(125,111,91,0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= tiles; i += 1) {
      ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * step); ctx.lineTo(w, i * step); ctx.stroke();
    }
  });
}

/** "شرطة مصر" under the plaque: real type, so it reads at gameplay distance. */
function makePoliceLetteringTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(1024, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 150px Cairo, "Noto Kufi Arabic", "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText('شرطة مصر', w / 2 + 4, h / 2 + 10);
    const g = ctx.createLinearGradient(0, h * 0.2, 0, h * 0.85);
    g.addColorStop(0, '#f6e3ad');
    g.addColorStop(0.45, '#dcb768');
    g.addColorStop(1, '#a97f36');
    ctx.fillStyle = g;
    ctx.fillText('شرطة مصر', w / 2, h / 2);
  });
}

function makePlateTexture(text: string, sub?: string, light = false): THREE.CanvasTexture {
  return makeCanvasTexture(256, 96, (ctx, w, h) => {
    ctx.fillStyle = light ? '#eef0ef' : '#0b0f14';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = light ? '#b8bcbb' : '#2a3442';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = light ? '#111417' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Fit the type to the plate: a long Arabic name must not run off the edge.
    let size = sub ? 40 : 46;
    const font = (px: number) => `bold ${px}px Cairo, "Noto Kufi Arabic", "Segoe UI", Arial, sans-serif`;
    ctx.font = font(size);
    while (ctx.measureText(text).width > w - 26 && size > 12) {
      size -= 2;
      ctx.font = font(size);
    }
    ctx.fillText(text, w / 2, sub ? h * 0.4 : h * 0.52);
    if (sub) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 22px Cairo, system-ui, sans-serif';
      ctx.fillText(sub, w / 2, h * 0.75);
    }
  });
}

/** Wall clock face: white dial, black numerals and hands. */
function makeClockTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(256, 256, (ctx, w) => {
    const c = w / 2;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(c, c, c - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 30px system-ui, sans-serif';
    for (let i = 1; i <= 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.fillText(String(i), c + Math.cos(a) * (c - 34), c + Math.sin(a) * (c - 34));
    }
    ctx.strokeStyle = '#0f172a';
    ctx.lineCap = 'round';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + 52, c - 26);
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c - 16, c - 76);
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + 58, c + 30);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(c, c, 8, 0, Math.PI * 2);
    ctx.fill();
  });
}

/** The "أمن · خدمة · مواطن" poster: a dusk skyline, as on the lobby's side wall. */
function makeLobbyPosterTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(320, 448, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#1b2740');
    sky.addColorStop(0.45, '#3d3550');
    sky.addColorStop(0.7, '#7a4a3a');
    sky.addColorStop(1, '#141c2b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Skyline: a tower and a bank of blocks over the river.
    ctx.fillStyle = '#0d1420';
    ctx.fillRect(0, h * 0.62, w, h * 0.38);
    ctx.fillRect(30, h * 0.5, 34, h * 0.2);
    ctx.fillRect(74, h * 0.55, 26, h * 0.15);
    ctx.beginPath();
    ctx.moveTo(150, h * 0.62);
    ctx.lineTo(150, h * 0.2);
    ctx.lineTo(168, h * 0.13);
    ctx.lineTo(186, h * 0.2);
    ctx.lineTo(186, h * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(200, h * 0.44, 40, h * 0.26);
    ctx.fillRect(250, h * 0.52, 44, h * 0.18);

    // Water reflection.
    ctx.fillStyle = '#5b3c34';
    ctx.fillRect(0, h * 0.78, w, h * 0.22);

    // A palm at the left edge, the way the poster frames the view.
    ctx.strokeStyle = '#0b1119';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(24, h);
    ctx.quadraticCurveTo(30, h * 0.7, 44, h * 0.42);
    ctx.stroke();
    for (let i = 0; i < 5; i += 1) {
      ctx.save();
      ctx.translate(44, h * 0.42);
      ctx.rotate(-1.0 + i * 0.42);
      ctx.beginPath();
      ctx.ellipse(34, 0, 36, 9, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#0b1119';
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = '#f4f1e6';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = 'bold 44px Cairo, system-ui, sans-serif';
    ctx.fillText('أمن', w - 22, 34);
    ctx.fillText('خدمة', w - 22, 90);
    ctx.fillText('مواطن', w - 22, 146);
  });
}

// ---------------------------------------------------------------------------
// Lobby dressing
// ---------------------------------------------------------------------------

/** Notice board: a wooden frame with printed forms pinned in rows. */
function makeNoticeBoardTexture(): THREE.CanvasTexture {
  return makeCanvasTexture(512, 384, (ctx, w, h) => {
    ctx.fillStyle = '#6b4a2c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8a6134';
    ctx.fillRect(10, 10, w - 20, h - 20);
    const sheet = (x: number, y: number, sw: number, sh: number, lines: number) => {
      ctx.fillStyle = '#f7f4ea';
      ctx.fillRect(x, y, sw, sh);
      ctx.fillStyle = '#9aa3ad';
      for (let i = 0; i < lines; i += 1) ctx.fillRect(x + 6, y + 10 + i * ((sh - 16) / lines), sw - 12, 2);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(x + sw / 2 - 3, y - 3, 6, 6);
    };
    sheet(28, 26, 140, 190, 9);
    sheet(186, 22, 150, 210, 10);
    sheet(352, 30, 132, 176, 8);
    sheet(40, 236, 160, 120, 6);
    sheet(214, 250, 140, 108, 5);
    sheet(370, 222, 118, 136, 7);
  });
}

/**
 * Dresses the lobby at concept scale: the navy feature wall with the cropped
 * eagle plaque and lettering, the reception counter with its glass screens, the
 * duty desk for the lawyers, the holding cell in the right corner, and the
 * waiting side along the left wall.
 */
export function fitOutPoliceLobby(ctx: PoliceFitOutCtx): void {
  const b = new FitOutBatch();
  const L = POLICE_PLAN.lobby;
  const cw = ctx.counter.w;
  const cz = ctx.counter.z;
  const cd = ctx.counter.d;
  const cx = ctx.counter.x ?? 0;

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd3cfc7, roughness: 0.94 });
  const navyMat = new THREE.MeshStandardMaterial({ color: NAVY, roughness: 0.82, metalness: 0.05 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xe8e6e1, roughness: 0.97 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x8f959c, roughness: 0.3, metalness: 0.85 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.45, metalness: 0.6 });
  const brassMat = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.28, metalness: 0.9 });
  const navySeat = new THREE.MeshStandardMaterial({ color: 0x1d2f52, roughness: 0.7 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.62 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.7 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.6 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.75 });
  const stripMat = new THREE.MeshStandardMaterial({ color: 0xf7f3e7, emissive: 0xfff2d2, emissiveIntensity: 1.15, roughness: 0.5 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdbe6ef, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.28 });

  const frontZ = L.z1;          // the street door
  const backZ = L.z0;           // the wall behind the counter
  const panelZ = backZ + POLICE_PLAN.wall / 2 + 0.012;

  // --- Feature wall -------------------------------------------------------
  const nLeft = STAFF_DOOR.x0 - -4.0;
  b.box(navyMat, nLeft, L.h, 0.04, -4.0 + nLeft / 2, L.h / 2, panelZ);
  const nRight = 3.7 - STAFF_DOOR.x1;
  b.box(navyMat, nRight, L.h, 0.04, STAFF_DOOR.x1 + nRight / 2, L.h / 2, panelZ);
  b.box(navyMat, STAFF_DOOR.x1 - STAFF_DOOR.x0, L.h - STAFF_DOOR.h, 0.04, (STAFF_DOOR.x0 + STAFF_DOOR.x1) / 2, (L.h + STAFF_DOOR.h) / 2, panelZ);
  // Steel door frame and the plate beside it.
  b.box(darkSteel, 0.06, STAFF_DOOR.h, 0.1, STAFF_DOOR.x0, STAFF_DOOR.h / 2, panelZ + 0.02);
  b.box(darkSteel, 0.06, STAFF_DOOR.h, 0.1, STAFF_DOOR.x1, STAFF_DOOR.h / 2, panelZ + 0.02);
  b.box(darkSteel, STAFF_DOOR.x1 - STAFF_DOOR.x0 + 0.12, 0.06, 0.1, (STAFF_DOOR.x0 + STAFF_DOOR.x1) / 2, STAFF_DOOR.h, panelZ + 0.02);
  const staffPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.2), new THREE.MeshBasicMaterial({ map: makePlateTexture('الموظفين فقط', undefined, true) }));
  staffPlate.position.set((STAFF_DOOR.x0 + STAFF_DOOR.x1) / 2, 2.42, panelZ + 0.06);
  ctx.group.add(staffPlate);
  // Skirting and a brass reveal at the panel edges.
  b.box(darkSteel, 7.7, 0.09, 0.06, -0.15, 0.045, panelZ + 0.01);
  for (const px of [-4.0, 3.7]) b.box(brassMat, 0.05, L.h, 0.05, px, L.h / 2, panelZ + 0.01);

  const emblemMat = new THREE.MeshBasicMaterial({ map: loadTex('/tex/police-emblem.png'), transparent: true, alphaTest: 0.35, depthWrite: false });
  const emblem = new THREE.Mesh(new THREE.PlaneGeometry(1.23, 1.5), emblemMat);
  emblem.position.set(0.15, 3.0, panelZ + 0.04);
  ctx.group.add(emblem);
  const letterMat = new THREE.MeshBasicMaterial({ map: makePoliceLetteringTexture(), transparent: true, depthWrite: false });
  const lettering = new THREE.Mesh(new THREE.PlaneGeometry(1.78, 0.46), letterMat);
  lettering.position.set(0.15, 1.88, panelZ + 0.04);
  ctx.group.add(lettering);

  // --- Reception counter --------------------------------------------------
  const counterFront = cz + cd / 2;
  // White stone top over the shared slab, a thin stainless reveal, and a
  // dark kick at the floor.
  b.box(whiteMat, cw + 0.2, 0.13, cd + 0.2, cx, 1.235, cz);
  b.box(new THREE.MeshStandardMaterial({ color: 0xb5aea0, roughness: 0.55, metalness: 0.05 }), cw - 0.04, 1.02, 0.05, cx, 0.66, counterFront + 0.02);
  b.box(steelMat, cw - 0.02, 0.1, 0.03, cx, 1.22, counterFront + 0.015);
  b.box(steelMat, cw - 0.02, 0.1, 0.03, cx, 0.14, counterFront + 0.015);
  // Raised transaction top and its lip.
  b.box(whiteMat, cw - 0.3, 0.07, 0.34, cx, 1.42, cz + cd / 2 - 0.16);
  // Glass screens between brass posts.
  const screens = 3;
  const screenW = (cw - 0.6) / screens;
  for (let i = 0; i <= screens; i += 1) {
    const px = cx - cw / 2 + 0.3 + i * screenW;
    b.box(brassMat, 0.055, 0.26, 0.055, px, 1.43, cz + cd / 2 - 0.16);
  }
  for (let i = 0; i < screens; i += 1) {
    const px = cx - cw / 2 + 0.3 + screenW * (i + 0.5);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(screenW - 0.08, 0.2), glassMat);
    gl.position.set(px, 1.43, cz + cd / 2 - 0.16);
    ctx.group.add(gl);
  }
  // Counter clutter: forms, a tray, a monitor turned to the staff side.
  for (let i = 0; i < 5; i += 1) b.box(whiteMat, 0.32, 0.02, 0.24, cx - cw / 2 + 0.55 + i * 0.16, 1.37 + i * 0.02, cz + cd / 2 - 0.5);
  b.box(darkSteel, 0.5, 0.32, 0.05, cx + 1.3, 1.62, cz + cd / 2 - 0.45);
  b.box(darkSteel, 0.06, 0.22, 0.06, cx + 1.3, 1.45, cz + cd / 2 - 0.45);

  // --- Duty desk (المحامين) ------------------------------------------------
  const deskX0 = 1.3;
  const deskX1 = 2.55;
  const deskZ = 7.2;
  const deskCX = (deskX0 + deskX1) / 2;
  const deskWood = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.55 });
  b.box(new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.35 }), deskX1 - deskX0, 0.05, 1.35, deskCX, 0.76, deskZ);
  b.box(deskWood, deskX1 - deskX0 - 0.04, 0.6, 0.05, deskCX, 0.43, deskZ - 0.64);
  b.box(darkSteel, 0.06, 0.72, 0.06, deskX0 + 0.05, 0.38, deskZ + 0.64);
  b.box(darkSteel, 0.06, 0.72, 0.06, deskX1 - 0.05, 0.38, deskZ + 0.64);
  ctx.collider(deskCX, deskZ, deskX1 - deskX0, 1.4, 0.9);
  // Plate on the desk front.
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.14), new THREE.MeshBasicMaterial({ map: makePlateTexture('المحامين') }));
  plate.position.set(deskCX, 0.86, deskZ + 0.7);
  ctx.group.add(plate);
  // Desk lamp, radio and a stack of files.
  b.cyl(darkSteel, 0.09, 0.11, 0.02, 12, deskX0 + 0.18, 0.8, deskZ - 0.55);
  b.box(darkSteel, 0.03, 0.42, 0.03, deskX0 + 0.18, 1.0, deskZ - 0.55);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.18, 12, 1, true), darkSteel);
  shade.position.set(deskX0 + 0.2, 1.22, deskZ - 0.62);
  shade.rotation.z = 0.5;
  ctx.group.add(shade);
  const lampGlow = new THREE.PointLight(0xffd9a0, 6, 3.2, 2);
  lampGlow.position.set(deskX0 + 0.26, 1.16, deskZ - 0.66);
  ctx.group.add(lampGlow);
  b.box(darkSteel, 0.22, 0.1, 0.16, deskX1 - 0.2, 0.85, deskZ - 0.5);
  for (let i = 0; i < 3; i += 1) b.box(whiteMat, 0.3, 0.03, 0.22, deskCX, 0.8 + i * 0.035, deskZ + 0.2);
  // Chair behind the desk.
  b.cyl(darkSteel, 0.28, 0.3, 0.05, 14, 2.92, 0.06, deskZ);
  b.box(darkSteel, 0.07, 0.4, 0.07, 2.92, 0.3, deskZ);
  b.box(navySeat, 0.46, 0.1, 0.46, 2.92, 0.52, deskZ);
  b.box(navySeat, 0.1, 0.52, 0.44, 3.15, 0.82, deskZ);

  // --- Holding cell in the lobby's right corner ---------------------------
  const C = POLICE_LOBBY_CELL;
  const cellZ0 = C.z0;
  const cellZ1 = C.z1;
  const cellW = cellZ1 - cellZ0;
  // Frame and bars facing the lobby.
  b.box(darkSteel, 0.1, 2.4, 0.1, C.front, 1.2, cellZ0);
  b.box(darkSteel, 0.1, 2.4, 0.1, C.front, 1.2, cellZ1);
  b.box(darkSteel, 0.1, 0.1, cellW, C.front, 2.4, (cellZ0 + cellZ1) / 2);
  b.box(wallMat, 0.18, L.h - 2.4, cellW, C.front, (L.h + 2.4) / 2, (cellZ0 + cellZ1) / 2);
  b.box(darkSteel, 0.1, 0.1, cellW, C.front, 0.1, (cellZ0 + cellZ1) / 2);
  b.box(darkSteel, 0.08, 0.08, cellW, C.front, 1.05, (cellZ0 + cellZ1) / 2);
  const bars = Math.round(cellW / 0.16);
  for (let i = 1; i < bars; i += 1) {
    const bz2 = cellZ0 + (cellW * i) / bars;
    b.cyl(darkSteel, 0.022, 0.022, 2.4, 8, C.front, 1.2, bz2);
  }
  ctx.collider(C.front, (cellZ0 + cellZ1) / 2, 0.14, cellW, 2.4);
  // The cage's return wall, closing it off from the rest of the lobby.
  b.box(wallMat, C.x1 - C.front, 3.8, 0.2, (C.front + C.x1) / 2, 1.9, cellZ1);
  ctx.collider((C.front + C.x1) / 2, cellZ1, C.x1 - C.front, 0.2, 3.8);
  // Inside: a concrete bench and the cell number plate.
  b.box(stoneMat, C.x1 - C.front - 0.3, 0.42, 0.5, (C.front + C.x1) / 2 + 0.15, 0.21, cellZ0 + 0.5);
  b.box(stoneMat, C.x1 - C.front - 0.3, 0.5, 0.22, (C.front + C.x1) / 2 + 0.15, 1.0, cellZ0 + 0.18);
  const cellSign = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.23), new THREE.MeshBasicMaterial({ map: makePlateTexture('الحجز') }));
  cellSign.position.set(C.x1 - 0.02, 2.05, cellZ1 - 1.0);
  cellSign.rotation.y = -Math.PI / 2;
  ctx.group.add(cellSign);
  const cellLight = new THREE.PointLight(0xfff0cf, 22, 7, 2);
  cellLight.position.set((C.front + C.x1) / 2, 3.1, (cellZ0 + cellZ1) / 2);
  ctx.group.add(cellLight);

  // --- Notice board on the right wall, above the desk ---------------------
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.15), new THREE.MeshBasicMaterial({ map: makeNoticeBoardTexture() }));
  board.position.set(C.front - 0.05, 2.55, 4.2);
  board.rotation.y = -Math.PI / 2;
  ctx.group.add(board);
  b.box(woodMat, 0.03, 1.22, 1.76, C.front - 0.015, 2.55, 4.2);

  // --- Left wall: poster, bench, cabinets, cooler, clock, extinguisher ----
  const lx = L.x0 + POLICE_PLAN.wall / 2;
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.6), new THREE.MeshBasicMaterial({ map: makeLobbyPosterTexture() }));
  poster.position.set(lx + 0.02, 2.4, 7.9);
  poster.rotation.y = Math.PI / 2;
  ctx.group.add(poster);

  // Notice board: a cork board with real paper on it, between the cabinets and
  // the cooler. The left wall was the emptiest run in the room and a station
  // lobby always has one.
  const corkMat = new THREE.MeshStandardMaterial({ color: 0xa8845a, roughness: 0.95 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.6 });
  const boardZ = 6.55;
  const boardW = 1.95;
  const boardH = 1.08;
  const boardY = 2.12;
  b.box(frameMat, 0.05, boardH + 0.08, boardW + 0.08, lx + 0.03, boardY, boardZ);
  b.box(corkMat, 0.03, boardH, boardW, lx + 0.06, boardY, boardZ);
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xf4f1e6, roughness: 0.9 });
  const notices: Array<[number, number, number, number]> = [
    [-0.62, 0.26, 0.34, 0.46], [-0.18, 0.3, 0.28, 0.36], [0.24, 0.27, 0.3, 0.44], [0.64, 0.3, 0.26, 0.34],
    [-0.48, -0.2, 0.4, 0.3], [0.06, -0.22, 0.34, 0.28], [0.52, -0.2, 0.32, 0.32],
  ];
  for (const [dz, dy, w, h] of notices) {
    b.box(paperMat, 0.012, h, w, lx + 0.08, boardY + dy, boardZ + dz);
    // A pin at the top corner of each sheet.
    b.box(brassMat, 0.016, 0.03, 0.03, lx + 0.09, boardY + dy + h / 2 - 0.04, boardZ + dz - w / 2 + 0.05);
  }
  // The header plate over the board.
  const boardSign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.24), new THREE.MeshBasicMaterial({ map: makePlateTexture('إعلانات') }));
  boardSign.position.set(lx + 0.09, boardY + boardH / 2 + 0.26, boardZ);
  boardSign.rotation.y = Math.PI / 2;
  ctx.group.add(boardSign);

  // Floor guide line from the door to the counter, worn navy.
  const guide = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 4.6), new THREE.MeshStandardMaterial({ color: 0x22304a, roughness: 0.9 }));
  guide.rotation.x = -Math.PI / 2;
  guide.position.set(0, 0.142, frontZ - 3.0);
  ctx.group.add(guide);

  // Three-seat waiting bench.
  const benchZ = 8.4;
  b.box(darkSteel, 0.5, 0.06, 2.6, lx + 0.45, 0.42, benchZ);
  for (const dz of [-1.2, 0, 1.2]) {
    b.box(navySeat, 0.46, 0.1, 0.72, lx + 0.45, 0.5, benchZ + dz);
    b.box(navySeat, 0.08, 0.46, 0.68, lx + 0.19, 0.76, benchZ + dz);
    b.box(darkSteel, 0.04, 0.24, 0.04, lx + 0.62, 0.6, benchZ + dz + 0.34);
  }
  for (const dz of [-1.3, 0, 1.3]) b.box(darkSteel, 0.06, 0.42, 0.06, lx + 0.45, 0.2, benchZ + dz);
  ctx.collider(lx + 0.42, benchZ, 0.55, 2.7, 1.0);

  // Filing cabinets.
  for (let i = 0; i < 2; i += 1) {
    const cz2 = 4.3 + i * 0.62;
    b.box(darkSteel, 0.5, 1.5, 0.58, lx + 0.28, 0.75, cz2);
    for (let d = 0; d < 3; d += 1) b.box(steelMat, 0.02, 0.4, 0.5, lx + 0.54, 0.32 + d * 0.46, cz2);
  }
  ctx.collider(lx + 0.28, 4.6, 0.55, 1.2, 1.5);

  // Queue ticket machine on the left wall, before the cabinets.
  b.box(whiteMat, 0.34, 1.3, 0.42, lx + 0.24, 0.65, 2.6);
  b.box(darkSteel, 0.02, 0.34, 0.28, lx + 0.42, 1.05, 2.6);
  b.box(steelMat, 0.02, 0.04, 0.14, lx + 0.42, 0.78, 2.6);
  b.box(brassMat, 0.26, 0.05, 0.34, lx + 0.24, 1.32, 2.6);
  ctx.collider(lx + 0.24, 2.6, 0.4, 0.46, 1.35);

  // Fire alarm call point and a bin, both on the left wall.
  b.box(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55 }), 0.09, 0.2, 0.16, lx + 0.05, 1.35, 1.9);
  b.cyl(new THREE.MeshStandardMaterial({ color: 0xf3f4f2, roughness: 0.7 }), 0.05, 0.05, 0.04, 10, lx + 0.1, 1.35, 1.9, { z: Math.PI / 2 });
  b.cyl(darkSteel, 0.19, 0.16, 0.5, 14, lx + 0.42, 0.25, 2.1);

  // Water cooler.
  b.box(whiteMat, 0.42, 1.0, 0.4, lx + 0.26, 0.5, 5.7);
  b.cyl(glassMat, 0.17, 0.17, 0.44, 14, lx + 0.26, 1.22, 5.7);
  ctx.collider(lx + 0.26, 5.7, 0.44, 0.42, 1.4);

  // Split AC unit high on the left wall.
  b.box(whiteMat, 0.26, 0.62, 1.15, lx + 0.16, 3.05, 5.0);
  for (let av = 0; av < 5; av += 1) b.box(steelMat, 0.02, 0.05, 1.0, lx + 0.3, 2.84 + av * 0.06, 5.0);

  // Clock, extinguisher, plants.
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.21, 24), new THREE.MeshBasicMaterial({ map: makeClockTexture() }));
  clock.position.set(lx + 0.02, 3.15, 3.9);
  clock.rotation.y = Math.PI / 2;
  ctx.group.add(clock);
  b.cyl(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5 }), 0.09, 0.09, 0.55, 12, lx + 0.12, 1.05, 3.2);
  b.box(whiteMat, 0.12, 0.16, 0.02, lx + 0.14, 1.2, 3.32);
  const plant = (px: number, pz: number, s: number) => {
    b.cyl(stoneMat, 0.24 * s, 0.19 * s, 0.42 * s, 12, px, 0.21 * s, pz);
    b.cyl(new THREE.MeshStandardMaterial({ color: 0x3f2a1c, roughness: 0.9 }), 0.2 * s, 0.2 * s, 0.04, 10, px, 0.43 * s, pz);
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * Math.PI * 2;
      const r = 0.1 * s + (i % 3) * 0.06 * s;
      b.cone(leafMat, 0.13 * s, 0.85 * s + (i % 4) * 0.14 * s, 6, px + Math.cos(a) * r, 0.85 * s + (i % 4) * 0.07 * s, pz + Math.sin(a) * r, { z: Math.cos(a) * 0.34, x: Math.sin(a) * 0.34 });
    }
    ctx.collider(px, pz, 0.5 * s, 0.5 * s, 1.6 * s);
  };
  plant(lx + 0.42, 9.9, 1.0);
  plant(L.x1 - POLICE_PLAN.wall / 2 - 0.42, 9.6, 1.0);

  // Right wall: the duty roster and the service charter, so the side the duty
  // desk faces is not a blank white run.
  const rx = L.x1 - POLICE_PLAN.wall / 2;
  b.box(frameMat, 0.05, 1.0, 1.5, rx - 0.03, 2.05, 6.6);
  b.box(whiteMat, 0.03, 0.9, 1.4, rx - 0.06, 2.05, 6.6);
  for (let rr = 0; rr < 5; rr += 1) {
    b.box(paperMat, 0.012, 0.11, 1.2, rx - 0.08, 2.36 - rr * 0.16, 6.6);
  }
  const rosterSign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.24), new THREE.MeshBasicMaterial({ map: makePlateTexture('جدول الخدمة') }));
  rosterSign.position.set(rx - 0.09, 2.66, 6.6);
  rosterSign.rotation.y = -Math.PI / 2;
  ctx.group.add(rosterSign);
  // Two framed certificates over the duty desk.
  for (const [fz, fw, fh] of [[4.5, 0.62, 0.78], [5.35, 0.5, 0.62]] as Array<[number, number, number]>) {
    b.box(frameMat, 0.04, fh, fw, rx - 0.02, 2.3, fz);
    b.box(paperMat, 0.02, fh - 0.1, fw - 0.1, rx - 0.05, 2.3, fz);
  }

  // --- Queue rail ---------------------------------------------------------
  const railPts: Array<[number, number]> = [[-1.5, 8.9], [-1.9, 7.4], [-2.3, 5.9]];
  for (const [px, pz] of railPts) {
    b.cyl(brassMat, 0.19, 0.21, 0.04, 14, px, 0.02, pz);
    b.cyl(brassMat, 0.045, 0.045, 0.95, 10, px, 0.48, pz);
    b.cyl(brassMat, 0.05, 0.05, 0.06, 10, px, 0.96, pz);
    ctx.collider(px, pz, 0.4, 0.4, 1.0);
  }
  for (let i = 0; i < railPts.length - 1; i += 1) {
    const [x0, z0] = railPts[i];
    const [x1, z1] = railPts[i + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.02), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }));
    belt.position.set((x0 + x1) / 2, 0.88, (z0 + z1) / 2);
    belt.rotation.y = Math.atan2(-dz, dx);
    ctx.group.add(belt);
  }

  // --- Ceiling ------------------------------------------------------------
  // The slab was the brightest surface in the room because seven lamps sat 30 cm
  // under a white ceiling. The tiles are a warm grey and seam every 0.6 m, and
  // the light comes from recessed troughs so the fittings glow, not the whole
  // plane.
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x9b968d, roughness: 0.95 });
  const ceilY = L.h - 0.04;
  for (let sx = L.x0 + 0.6; sx < L.x1 - 0.3; sx += 0.6) b.box(seamMat, 0.014, 0.012, L.z1 - L.z0 - 0.1, sx, ceilY, (L.z0 + L.z1) / 2);
  for (let sz2 = L.z0 + 0.6; sz2 < L.z1 - 0.3; sz2 += 0.6) b.box(seamMat, L.x1 - L.x0 - 0.1, 0.012, 0.014, (L.x0 + L.x1) / 2, ceilY, sz2);
  for (const sz of [3.2, 6.4, 9.4]) {
    // A recessed trough with the strip sitting up inside it.
    b.box(darkSteel, 5.66, 0.1, 0.42, -0.4, L.h - 0.05, sz);
    b.box(ceilMat, 5.4, 0.04, 0.26, -0.4, L.h - 0.09, sz);
    b.box(stripMat, 5.32, 0.05, 0.2, -0.4, L.h - 0.11, sz);
    b.box(darkSteel, 5.5, 0.05, 0.3, -0.4, L.h - 0.02, sz);
  }
  for (const dx of [-4.2, 2.6]) {
    for (const dz of [3.0, 5.6, 8.2]) b.cyl(whiteMat, 0.11, 0.11, 0.04, 12, dx, L.h - 0.03, dz);
  }
  // Dome camera over the counter.
  b.cyl(whiteMat, 0.12, 0.13, 0.06, 12, -2.0, L.h - 0.04, 2.8);
  b.sphere(new THREE.MeshStandardMaterial({ color: 0x0b0f14, roughness: 0.2, metalness: 0.4 }), 0.09, 12, -2.0, L.h - 0.12, 2.8);

  // --- Entrance mat -------------------------------------------------------
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.5), new THREE.MeshStandardMaterial({ color: NAVY, roughness: 0.95 }));
  mat.rotation.x = -Math.PI / 2;
  mat.position.set(0, 0.145, frontZ - 0.85);
  ctx.group.add(mat);
  // The eagle printed on the mat, the way the concept has it.
  const matEmblem = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 1.1),
    new THREE.MeshBasicMaterial({ map: loadTex('/tex/police-emblem.png'), transparent: true, alphaTest: 0.35, depthWrite: false, opacity: 0.55 }),
  );
  matEmblem.rotation.x = -Math.PI / 2;
  matEmblem.rotation.z = Math.PI;
  matEmblem.position.set(0, 0.152, frontZ - 0.85);
  ctx.group.add(matEmblem);
  const matRing = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 1.25), new THREE.MeshStandardMaterial({ color: 0x22304a, roughness: 0.95 }));
  matRing.rotation.x = -Math.PI / 2;
  matRing.position.set(0, 0.146, frontZ - 0.85);
  ctx.group.add(matRing);

  // --- Light --------------------------------------------------------------
  // Hanging 0.28 m under the fittings lit the ceiling more than the room. They
  // sit down at head height for a tall room (3.3 m) with a short range, so the
  // floor and the counter pool instead of the whole room washing out.
  for (const [px, pz, intensity] of [
    [-3.4, 8.6, 15], [2.6, 8.8, 13], [-0.4, 9.0, 12],
    [-3.2, 5.2, 14], [2.4, 5.4, 12], [-0.4, 4.2, 13], [0.2, 2.6, 10],
  ] as Array<[number, number, number]>) {
    const pl = new THREE.PointLight(0xffe8c4, intensity, 7.2, 2);
    pl.position.set(px, L.h - 0.55, pz);
    ctx.group.add(pl);
  }
  // A wash down the navy wall so the emblem reads from the door.
  const wallWash = new THREE.PointLight(0xfff0d8, 9, 6.5, 2);
  wallWash.position.set(0.15, L.h - 0.6, backZ + 1.5);
  ctx.group.add(wallWash);

  b.flush(ctx.group);
}

// ---------------------------------------------------------------------------
// Holding cells (the west wing, off the lobby's right-hand doorway)
// ---------------------------------------------------------------------------

/** Cells wing in interior-local metres. The lobby's barred window looks into cell 1. */
export const POLICE_CELLS = {
  x0: 5.575,
  x1: 12.775,
  z0: 0.375,
  z1: 10.775,
  /** Cell fronts run along this z; the cells are the strip behind it. */
  front: 7.9,
  dividers: [7.95, 10.35],
  barTop: 3.2,
};

export function fitOutPoliceCells(ctx: PoliceFitOutCtx) {
  const { group, collider } = ctx;
  const h = ctx.dims.h;
  const batch = new FitOutBatch();
  const c = POLICE_CELLS;

  const steel = new THREE.MeshStandardMaterial({ color: 0x6f767f, roughness: 0.5, metalness: 0.7 });
  const bars = new THREE.MeshStandardMaterial({ color: 0x6b737c, roughness: 0.42, metalness: 0.65 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.9 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xa7aeb6, roughness: 0.85 });
  const floor = new THREE.MeshStandardMaterial({ color: 0x7d848b, roughness: 0.75 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x8b9299, roughness: 0.7 });
  const cool = new THREE.MeshBasicMaterial({ color: 0xe8f4ff });
  const dark = ctx.mats.dark as THREE.Material;

  // Floor and a painted band at dado height, so the wing is not the same grey
  // as the lobby it opens off.
  batch.box(floor, c.x1 - c.x0, 0.03, c.z1 - c.z0, (c.x0 + c.x1) / 2, 0.145, (c.z0 + c.z1) / 2);
  batch.box(paint, 0.04, 1.1, c.z1 - c.z0, c.x1 - 0.02, 0.75, (c.z0 + c.z1) / 2);

  // Dividers between the three cells.
  c.dividers.forEach((x) => {
    batch.box(concrete, 0.18, 3.6, c.z1 - c.front, x, 1.8, (c.front + c.z1) / 2);
    collider(x, (c.front + c.z1) / 2, 0.18, c.z1 - c.front, 3.6);
  });

  const cells: Array<[number, number]> = [
    [c.x0, c.dividers[0]],
    [c.dividers[0], c.dividers[1]],
    [c.dividers[1], c.x1],
  ];

  cells.forEach(([x0, x1], idx) => {
    const w = x1 - x0;
    const cx = (x0 + x1) / 2;
    // Barred front: vertical bars, two rails, and the header above them.
    for (let x = x0 + 0.1; x <= x1 - 0.09; x += 0.235) {
      batch.cyl(bars, 0.032, 0.032, c.barTop, 6, x, c.barTop / 2, c.front);
    }
    batch.box(bars, w, 0.06, 0.07, cx, 1.02, c.front);
    batch.box(bars, w, 0.06, 0.07, cx, 2.62, c.front);
    batch.box(steel, w, 0.2, 0.16, cx, c.barTop + 0.1, c.front);
    batch.box(steel, w, h - c.barTop - 0.2, 0.14, cx, (c.barTop + 0.2 + h) / 2, c.front);
    // The door: a hinged leaf inside the bars, with its lock box.
    const doorX = cx + w * 0.22;
    batch.box(steel, 0.9, 2.1, 0.08, doorX, 1.05, c.front - 0.06);
    batch.box(dark, 0.3, 0.24, 0.1, doorX, 1.6, c.front - 0.06);
    batch.box(dark, 0.12, 0.16, 0.1, doorX + 0.34, 1.1, c.front - 0.06);
    collider(cx, c.front, w, 0.14, h);

    // Inside: a concrete bunk along the back wall, a toilet in the corner, a
    // cool strip in the ceiling.
    batch.box(benchMat, w - 0.3, 0.42, 0.55, cx, 0.21, c.z1 - 0.32);
    collider(cx, c.z1 - 0.32, w - 0.3, 0.55, 0.45);
    batch.box(benchMat, 0.36, 0.4, 0.36, x1 - 0.32, 0.2, c.z1 - 1.05);
    batch.box(cool, w - 0.7, 0.05, 0.18, cx, 3.42, c.z1 - 0.6);
    if (idx === 0) {
      // The lettering the concept puts inside the cell, on the wall the lobby
      // window looks at.
      batch.plane(new THREE.MeshBasicMaterial({ map: makePlateTexture('الحجز') }), 1.0, 0.38, cx, 2.1, c.z1 - 0.02, Math.PI);
    }
  });

  // Guard's desk in the wing.
  batch.box(ctx.mats.wood as THREE.Material, 0.95, 0.07, 0.62, 9.9, 0.84, 2.3);
  batch.box(steel, 0.06, 0.8, 0.06, 9.5, 0.42, 2.05);
  batch.box(steel, 0.06, 0.8, 0.06, 10.3, 0.42, 2.05);
  batch.box(steel, 0.06, 0.8, 0.06, 9.5, 0.42, 2.55);
  batch.box(steel, 0.06, 0.8, 0.06, 10.3, 0.42, 2.55);
  batch.box(dark, 0.32, 0.04, 0.24, 9.85, 0.89, 2.3);
  collider(9.9, 2.3, 1.0, 0.7, 0.9);

  const wingLight = new THREE.PointLight(0xdbeafe, 44, 19, 2);
  wingLight.position.set(9.2, 3.8, 4.2);
  const cellLight = new THREE.PointLight(0xeaf4ff, 18, 8, 2);
  cellLight.position.set(6.8, 2.7, 9.2);
  group.add(wingLight, cellLight);

  batch.flush(group);
}

// ---------------------------------------------------------------------------
// The rooms off the corridor
// ---------------------------------------------------------------------------

/** The four rooms behind the lobby, opening off the corridor's doorways. */
export function buildPoliceRooms(ctx: PoliceFitOutCtx): void {
  const b = new FitOutBatch();
  const C = POLICE_PLAN.corridor;
  const T = POLICE_PLAN.wall;
  const H = 3.4;

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd3cfc7, roughness: 0.94 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xe8e6e1, roughness: 0.97 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.45, metalness: 0.6 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.3, metalness: 0.85 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.7 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.6 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1efe8, roughness: 0.6 });
  const stripMat = new THREE.MeshStandardMaterial({ color: 0xf7f3e7, emissive: 0xfff2d2, emissiveIntensity: 1.0, roughness: 0.5 });
  const brassMat = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.28, metalness: 0.9 });

  const wall = (x: number, z: number, w: number, d: number) => {
    b.box(wallMat, w, H, d, x, H / 2, z);
    ctx.collider(x, z, w, d, H);
  };

  /** Outer walls, ceiling and floor for a room; the corridor side already exists. */
  const shell = (x0: number, x1: number, z0: number, z1: number, inner: number) => {
    const outer = inner < 0 ? x0 : x1;
    wall(outer, (z0 + z1) / 2, T, z1 - z0 + T, );
    wall((x0 + x1) / 2, z0, x1 - x0, T);
    wall((x0 + x1) / 2, z1, x1 - x0, T);
    b.box(ceilMat, x1 - x0 + T, 0.08, z1 - z0 + T, (x0 + x1) / 2, H, (z0 + z1) / 2);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), stoneMat);
    fl.rotation.x = -Math.PI / 2;
    fl.position.set((x0 + x1) / 2, 0.135, (z0 + z1) / 2);
    ctx.group.add(fl);
    b.box(stripMat, 1.6, 0.05, 0.2, (x0 + x1) / 2, H - 0.05, (z0 + z1) / 2);
    const pl = new THREE.PointLight(0xfff0cf, 18, 10, 2);
    pl.position.set((x0 + x1) / 2, H - 0.4, (z0 + z1) / 2);
    ctx.group.add(pl);
  };

  // --- Holding cells, left of the corridor ---------------------------------
  const cx0 = -10.4;
  const cx1 = -3.55;
  shell(cx0, cx1, -4.8, -1.2, -1);
  // Two barred cells against the outer wall, opening into the room.
  for (let i = 0; i < 2; i += 1) {
    const z0 = -4.6 + i * 1.75;
    const z1 = z0 + 1.65;
    const front = -7.2;
    b.box(darkSteel, 0.08, 2.3, 0.08, front, 1.15, z0);
    b.box(darkSteel, 0.08, 2.3, 0.08, front, 1.15, z1);
    b.box(darkSteel, 0.08, 0.08, z1 - z0, front, 2.28, (z0 + z1) / 2);
    b.box(darkSteel, 0.08, 0.08, z1 - z0, front, 0.08, (z0 + z1) / 2);
    for (let k = 1; k < 11; k += 1) {
      b.cyl(darkSteel, 0.02, 0.02, 2.2, 6, front, 1.1, z0 + ((z1 - z0) * k) / 11);
    }
    ctx.collider(front, (z0 + z1) / 2, 0.12, z1 - z0, 2.3);
    // Divider between the two cells.
    if (i === 0) {
      b.box(wallMat, cx0 - front < 0 ? front - cx0 : front - cx0, 2.4, 0.1, (front + cx0) / 2, 1.2, z1 + 0.05);
      ctx.collider((front + cx0) / 2, z1 + 0.05, front - cx0, 0.1, 2.4);
    }
    // Bunk and toilet inside.
    b.box(stoneMat, cx0 - front < 0 ? 2.0 : 2.0, 0.16, 0.8, cx0 + 1.2, 0.5, z0 + 0.5);
    b.box(darkSteel, 0.1, 0.5, 0.1, cx0 + 0.35, 0.25, z0 + 0.5);
    b.cyl(new THREE.MeshStandardMaterial({ color: 0xe5e7e9, roughness: 0.4 }), 0.19, 0.19, 0.4, 10, cx0 + 0.4, 0.34, z1 - 0.4);
  }
  // Cell doors with a hatch and a lock box, and the cell numbers.
  for (let i = 0; i < 2; i += 1) {
    const z0 = -4.6 + i * 1.75;
    b.box(darkSteel, 0.06, 1.9, 0.9, -7.15, 0.95, z0 + 0.45);
    b.box(steelMat, 0.05, 0.28, 0.4, -7.1, 1.45, z0 + 0.45);
    b.box(brassMat, 0.04, 0.16, 0.1, -7.08, 1.0, z0 + 1.28);
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), new THREE.MeshBasicMaterial({ map: makePlateTexture(String(i + 1)) }));
    num.position.set(-7.05, 2.05, z0 + 0.45);
    num.rotation.y = Math.PI / 2;
    ctx.group.add(num);
  }
  // Keys board and a guard chair.
  b.box(woodMat, 0.05, 0.7, 0.9, -4.0, 1.7, -4.3);
  for (let k = 0; k < 6; k += 1) b.box(brassMat, 0.03, 0.12, 0.03, -3.97, 1.9, -4.65 + k * 0.14);
  b.box(darkSteel, 0.46, 0.09, 0.46, -4.6, 0.5, -3.0);
  b.box(darkSteel, 0.09, 0.5, 0.42, -4.85, 0.78, -3.0);
  b.cyl(darkSteel, 0.24, 0.26, 0.05, 10, -4.6, 0.06, -3.0);
  const cellsSign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.3), new THREE.MeshBasicMaterial({ map: makePlateTexture('الحجز') }));
  cellsSign.position.set(-6.9, 2.75, -1.35);
  ctx.group.add(cellsSign);

  // Guard desk in the room.
  b.box(woodMat, 1.4, 0.06, 0.7, -4.6, 0.76, -2.4);
  b.box(darkSteel, 0.06, 0.72, 0.06, -4.0, 0.38, -2.1);
  b.box(darkSteel, 0.06, 0.72, 0.06, -5.2, 0.38, -2.1);
  ctx.collider(-4.6, -2.4, 1.4, 0.7, 0.9);

  // --- Armory, right of the corridor --------------------------------------
  const ax0 = 0.75;
  const ax1 = 7.6;
  shell(ax0, ax1, -4.8, -1.2, 1);
  // Two racks of weapons on the outer wall, plus a cage counter.
  for (let r = 0; r < 2; r += 1) {
    const rz = -4.2 + r * 2.0;
    b.box(darkSteel, 0.2, 2.2, 1.5, ax1 - 0.35, 1.5, rz);
    for (let w = 0; w < 5; w += 1) {
      const wz = rz - 0.6 + w * 0.3;
      // Body, barrel and stock, so the rack reads as rifles rather than bars.
      b.box(darkSteel, 0.1, 0.13, 0.62, ax1 - 0.5, 1.5, wz);
      b.box(steelMat, 0.06, 0.06, 0.4, ax1 - 0.5, 1.56, wz - 0.45);
      b.box(darkSteel, 0.08, 0.1, 0.24, ax1 - 0.5, 1.46, wz + 0.42);
      b.box(steelMat, 0.05, 0.22, 0.1, ax1 - 0.5, 1.32, wz - 0.1);
    }
    // A peg board of pistols beside the rack.
    b.box(woodMat, 0.08, 0.9, 1.4, ax1 - 0.12, 1.9, rz);
    for (let pz2 = 0; pz2 < 4; pz2 += 1) {
      b.box(darkSteel, 0.07, 0.14, 0.22, ax1 - 0.2, 2.0, rz - 0.45 + pz2 * 0.3);
      b.box(darkSteel, 0.06, 0.1, 0.08, ax1 - 0.2, 1.9, rz - 0.4 + pz2 * 0.3);
    }
    ctx.collider(ax1 - 0.35, rz, 0.5, 1.6, 2.2);
  }
  b.box(steelMat, 2.6, 1.05, 0.12, 4.2, 0.52, -1.45);
  b.box(darkSteel, 2.6, 0.08, 0.5, 4.2, 1.09, -1.45);
  ctx.collider(4.2, -1.45, 2.6, 0.4, 1.1);
  b.box(darkSteel, 1.2, 1.8, 0.6, 1.5, 0.9, -4.4);
  // Ammunition crates and a cleaning bench.
  for (let c = 0; c < 4; c += 1) {
    b.box(new THREE.MeshStandardMaterial({ color: 0x4b5a3c, roughness: 0.85 }), 0.55, 0.32, 0.4, 1.4 + (c % 2) * 0.6, 0.16 + Math.floor(c / 2) * 0.33, -1.9);
  }
  b.box(steelMat, 2.0, 0.06, 0.7, 4.4, 0.9, -4.4);
  b.box(darkSteel, 0.06, 0.9, 0.06, 3.5, 0.45, -4.4);
  b.box(darkSteel, 0.06, 0.9, 0.06, 5.3, 0.45, -4.4);
  const armSign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.32), new THREE.MeshBasicMaterial({ map: makePlateTexture('التسليح') }));
  armSign.position.set(4.2, 2.6, -1.5);
  ctx.group.add(armSign);
  // First-aid box on the corridor-side wall of the armory.
  b.box(new THREE.MeshStandardMaterial({ color: 0xece9e2, roughness: 0.8 }), 0.14, 0.32, 0.34, ax0 + 0.08, 1.6, -3.5);
  b.box(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 }), 0.02, 0.2, 0.07, ax0 + 0.16, 1.6, -3.5);
  b.box(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 }), 0.02, 0.07, 0.2, ax0 + 0.16, 1.6, -3.5);

  // Mop and bucket in the corner.
  b.cyl(darkSteel, 0.17, 0.15, 0.34, 12, cx0 + 0.45, 0.17, -1.55);
  b.cyl(brassMat, 0.02, 0.02, 1.3, 8, cx0 + 0.45, 0.85, -1.55, { z: 0.14 });
  b.box(whiteMat, 0.16, 0.08, 0.14, cx0 + 0.54, 1.45, -1.55);

  // Duty board in the cells room, on the corridor-side wall.
  const duty = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), new THREE.MeshBasicMaterial({ map: makeNoticeBoardTexture() }));
  duty.position.set(cx1 - 0.035, 2.05, -1.7);
  duty.rotation.y = -Math.PI / 2;
  ctx.group.add(duty);
  b.box(woodMat, 0.03, 0.98, 1.48, cx1 - 0.015, 2.05, -1.7);

  const wingClock = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({ map: makeClockTexture() }));
  wingClock.position.set(cx1 - 0.03, 2.95, -2.7);
  wingClock.rotation.y = -Math.PI / 2;
  ctx.group.add(wingClock);

  // Weapon issue board in the armory, with its key row.
  const issue = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.8), new THREE.MeshBasicMaterial({ map: makeNoticeBoardTexture() }));
  issue.position.set(ax0 + 0.035, 1.95, -2.3);
  issue.rotation.y = Math.PI / 2;
  ctx.group.add(issue);
  b.box(woodMat, 0.03, 0.88, 1.18, ax0 + 0.015, 1.95, -2.3);
  for (let k = 0; k < 5; k += 1) {
    b.box(steelMat, 0.02, 0.16, 0.02, ax0 + 0.06, 1.36, -2.74 + k * 0.22);
    b.box(brassMat, 0.03, 0.06, 0.04, ax0 + 0.06, 1.24, -2.74 + k * 0.22);
  }

  // Steel weapon safe against the corridor-side wall.
  b.box(darkSteel, 0.75, 1.7, 0.62, ax0 + 0.55, 0.85, -1.75);
  b.box(steelMat, 0.03, 1.5, 0.26, ax0 + 0.93, 0.9, -1.62);
  b.box(steelMat, 0.03, 1.5, 0.26, ax0 + 0.93, 0.9, -1.88);
  b.cyl(steelMat, 0.08, 0.08, 0.05, 14, ax0 + 0.96, 1.0, -1.75, { z: Math.PI / 2 });
  b.box(brassMat, 0.04, 0.28, 0.04, ax0 + 0.95, 1.0, -1.55);
  ctx.collider(ax0 + 0.55, -1.75, 0.8, 0.66, 1.7);

  // --- Interrogation room, far left ---------------------------------------
  shell(cx0, cx1, -8.8, -5.2, -1);
  b.box(stoneMat, 1.8, 0.06, 0.9, -6.6, 0.76, -7.0);
  b.box(darkSteel, 0.08, 0.72, 0.08, -7.4, 0.38, -7.4);
  b.box(darkSteel, 0.08, 0.72, 0.08, -5.8, 0.38, -7.4);
  ctx.collider(-6.6, -7.0, 1.8, 0.9, 0.9);
  b.box(darkSteel, 0.45, 0.5, 0.45, -6.6, 0.25, -6.0);
  b.box(darkSteel, 0.45, 0.5, 0.45, -6.6, 0.25, -8.0);
  // Hanging lamp over the table, a recorder, and the suspect's chair.
  b.cyl(darkSteel, 0.02, 0.02, 0.5, 6, -6.6, H - 0.3, -7.0);
  const iShade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.22, 14, 1, true), darkSteel);
  iShade.position.set(-6.6, H - 0.58, -7.0);
  ctx.group.add(iShade);
  const iLamp = new THREE.PointLight(0xffe0b0, 14, 6, 2);
  iLamp.position.set(-6.6, H - 0.66, -7.0);
  ctx.group.add(iLamp);
  b.box(darkSteel, 0.22, 0.06, 0.16, -6.2, 0.83, -7.0);
  const iSign = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.3), new THREE.MeshBasicMaterial({ map: makePlateTexture('التحقيق') }));
  iSign.position.set(-6.6, 2.75, -5.35);
  ctx.group.add(iSign);
  // One-way mirror on the far wall.
  b.box(new THREE.MeshPhysicalMaterial({ color: 0x1b2733, roughness: 0.05, metalness: 0.9 }), 0.06, 1.1, 2.4, cx0 + 0.2, 1.9, -7.0);
  b.box(steelMat, 0.06, 1.22, 2.52, cx0 + 0.16, 1.9, -7.0);

  // Intercom beside the mirror, and the room's plate inside the door.
  b.box(darkSteel, 0.06, 0.16, 0.22, cx0 + 0.2, 1.45, -5.62);
  b.box(steelMat, 0.02, 0.1, 0.14, cx0 + 0.24, 1.45, -5.62);
  const irPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.28), new THREE.MeshBasicMaterial({ map: makePlateTexture('غرفة التحقيق') }));
  irPlate.position.set(cx1 - 0.035, 2.5, -6.4);
  irPlate.rotation.y = -Math.PI / 2;
  ctx.group.add(irPlate);
  b.box(woodMat, 0.03, 0.34, 0.88, cx1 - 0.015, 2.5, -6.4);

  // Corner camera, watching the table.
  b.box(darkSteel, 0.16, 0.16, 0.16, cx1 - 0.2, H - 0.22, -5.45);
  b.cyl(darkSteel, 0.07, 0.07, 0.12, 12, cx1 - 0.2, H - 0.24, -5.45, { x: Math.PI / 2 });

  // --- Room 1: the captain's office, far right ----------------------------
  shell(ax0, ax1, -8.8, -5.2, 1);
  b.box(woodMat, 2.0, 0.07, 1.0, 4.2, 0.76, -6.6);
  b.box(woodMat, 1.9, 0.6, 0.06, 4.2, 0.44, -7.05);
  b.box(woodMat, 0.5, 0.16, 0.06, 4.2, 0.62, -6.12);
  b.box(darkSteel, 0.08, 0.72, 0.08, 3.3, 0.38, -6.2);
  b.box(darkSteel, 0.08, 0.72, 0.08, 5.1, 0.38, -6.2);
  ctx.collider(4.2, -6.6, 2.0, 1.0, 0.9);
  // Desk drawer (the one the mission opens), the file on the desk, the lamp.
  b.box(woodMat, 0.46, 0.18, 0.5, 4.9, 0.66, -6.6);
  b.box(steelMat, 0.1, 0.03, 0.03, 4.9, 0.66, -6.36);
  b.box(new THREE.MeshStandardMaterial({ color: 0xf3e6c8, roughness: 0.9 }), 0.3, 0.02, 0.22, 4.0, 0.81, -6.5);
  b.cyl(darkSteel, 0.09, 0.11, 0.02, 12, 3.5, 0.81, -6.9);
  b.box(darkSteel, 0.03, 0.4, 0.03, 3.5, 1.0, -6.9);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.16, 12, 1, true), darkSteel);
  shade.position.set(3.52, 1.2, -6.95);
  shade.rotation.z = 0.5;
  ctx.group.add(shade);
  const lamp = new THREE.PointLight(0xffd9a0, 7, 3.5, 2);
  lamp.position.set(3.56, 1.14, -6.98);
  ctx.group.add(lamp);
  // Chair, cabinet, and the ceiling alarm bulb from the dialogue.
  b.box(darkSteel, 0.5, 0.1, 0.5, 4.2, 0.52, -5.7);
  b.box(darkSteel, 0.1, 0.6, 0.46, 4.2, 0.85, -5.5);
  b.cyl(darkSteel, 0.26, 0.28, 0.05, 12, 4.2, 0.06, -5.7);
  b.box(darkSteel, 0.6, 1.4, 0.5, 6.9, 0.7, -5.7);
  ctx.collider(6.9, -5.7, 0.6, 0.5, 1.4);
  // Bookshelf, rug and blinds.
  b.box(woodMat, 0.06, 2.12, 1.6, 7.5, 1.06, -7.6);
  b.box(woodMat, 0.34, 2.12, 0.05, 7.33, 1.06, -8.38);
  b.box(woodMat, 0.34, 2.12, 0.05, 7.33, 1.06, -6.82);
  for (let sh = 0; sh < 4; sh += 1) {
    b.box(woodMat, 0.34, 0.04, 1.56, 7.33, 0.45 + sh * 0.45, -7.6);
    for (let bk = 0; bk < 7; bk += 1) {
      b.box(new THREE.MeshStandardMaterial({ color: [0x7f1d1d, 0x1e3a5f, 0x3f2a1c, 0x2f4f2f][(sh + bk) % 4], roughness: 0.8 }), 0.2, 0.3, 0.06, 7.3, 0.63 + sh * 0.45, -8.25 + bk * 0.2);
    }
  }
  ctx.collider(7.35, -7.6, 0.4, 1.6, 2.1);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.8), new THREE.MeshStandardMaterial({ color: 0x2a3547, roughness: 0.95 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(4.2, 0.14, -6.6);
  ctx.group.add(rug);
  for (let bl = 0; bl < 8; bl += 1) b.box(new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.8 }), 0.02, 0.07, 1.8, 0.8, 2.2 + bl * 0.09, -7.0);
  for (let fr = 0; fr < 2; fr += 1) {
    b.box(woodMat, 0.5, 0.62, 0.04, 3.2 + fr * 0.66, 2.35, -8.68);
    b.box(new THREE.MeshStandardMaterial({ color: 0xcbb98f, roughness: 0.95 }), 0.38, 0.5, 0.02, 3.2 + fr * 0.66, 2.35, -8.65);
  }
  const offSign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.3), new THREE.MeshBasicMaterial({ map: makePlateTexture('مكتب المأمور') }));
  offSign.position.set(4.2, 2.75, -5.35);
  ctx.group.add(offSign);
  b.cyl(new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0x7f1d1d, emissiveIntensity: 0.6, roughness: 0.4 }), 0.11, 0.11, 0.16, 12, 4.2, H - 0.1, -7.0);
  b.cyl(darkSteel, 0.13, 0.13, 0.05, 12, 4.2, H - 0.02, -7.0);

  b.flush(ctx.group);
}
