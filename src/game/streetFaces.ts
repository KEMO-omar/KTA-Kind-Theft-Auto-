import * as THREE from 'three';
import { CITY_PALETTE } from './palette';

/**
 * A street face for a wall that has none.
 *
 * Two walls stand on the old town's streets with nothing on them at all:
 *
 *   - the block-87 mission hall, a closed 86 by 26 m shell of 12 m cream walls
 *     dropped on the old town's grid (plan section 10's interior). Its west
 *     face closes the street the player drives east along, and the road that
 *     runs through it is a bare corridor between two bare walls;
 *   - the pair of plan blocks north of the hospital block, whose south wall
 *     runs 56 m along the lane with no door, window or band on it.
 *
 * Neither belongs to a builder that dresses a frontage: the plan's own pass
 * dresses plan blocks and skips block 87, and the old town's shopfront strip
 * runs on block edges that both of these walls stand in front of.
 *
 * So this is one pass that puts the old town's own shopfront language on a wall
 * given as a line: plinth, glass, doorway with a step, a painted fascia, and
 * above it the windows, air conditioners, dishes and downpipes a Cairene street
 * has. It borrows the old town's proportions and palette rather than inventing
 * a second look: same 6.6 m module, same 0.3 m plinth, same 1.6 m glass, the
 * same three awning colours and the same painted sign variants.
 *
 * Everything is instanced, one mesh per kind, so four faces cost about a dozen
 * draw calls however many bays they carry.
 */

export interface StreetFace {
  /** Centre of the wall's base line, world metres. */
  x: number;
  z: number;
  /** How far the face runs along its own axis. */
  length: number;
  /** Height of the wall, from the pavement to the top. */
  height: number;
  /** Which way the face looks: 0 = +z, PI/2 = +x, PI = -z, -PI/2 = -x. */
  yaw: number;
  /** The surface the face stands on. Default 0.2, the pavement. */
  groundY?: number;
  /** Spans that must stay clear, in metres from the face's centre along its axis. */
  gaps?: ReadonlyArray<readonly [number, number]>;
  /** Awnings over the pavement. Off where there is no room for one. */
  awnings?: boolean;
  /** Upper-floor windows, ACs and dishes above the shopfronts. */
  upperFloors?: boolean;
  /** Stable seed, so a face's shops never move between loads. */
  seed: number;
}

export interface StreetFacesResult {
  group: THREE.Group;
  counts: Record<string, number>;
}

/** The old town's own module, from the block shopfront strip. */
const BAY = 6.6;
const HALF = 3.05;
const PLINTH_H = 0.3;
const GLASS_H = 1.6;
const GLASS_Y = PLINTH_H + GLASS_H / 2;
const BACK_H = 2.75;
const DOOR_W = 1.4;

/** The three awning paints the old town already uses on its own fronts. */
const AWNING_COLOURS = [0x8f3b2c, 0x2f5d4a, 0x9c7328];

/**
 * The same six shop names the block strip paints, so the two passes read as one
 * city's shops and not as two kits. Arabic over Latin, worn, inside the palette.
 */
const SIGN_TEXT: ReadonlyArray<readonly [string, string, string]> = [
  ['ورشة نجارة', 'CARPENTRY', '#6b5f4f'],
  ['مخبز الحارة', 'BAKERY', '#5a625e'],
  ['كشري السلطان', 'KOSHARY', '#6d6350'],
  ['ترزي الحارة', 'TAILOR', '#5f5b57'],
  ['محل موبايلات', 'MOBILE', '#63604f'],
  ['بقالة النور', 'GROCER', '#6a5a52'],
  ['صيدلية', 'PHARMACY', '#565049'],
  ['قهوة بلدي', 'AHWA', '#615a4c'],
  ['فول وطعمية', 'FOUL', '#6d5f4a'],
  ['سباك وكهربا', 'PLUMBER', '#5b5d52'],
];

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

interface Part {
  /** Local x along the face, y up, local z out of the wall. */
  lx: number;
  y: number;
  lz: number;
  sx: number;
  sy: number;
  sz: number;
  tone?: number;
  /** Which face this part belongs to, by index into the faces array. */
  face?: number;
}

export function buildStreetFaces(faces: readonly StreetFace[]): StreetFacesResult {
  const group = new THREE.Group();
  group.name = 'old-town-street-faces';

  const parts: Record<string, Part[]> = {
    stone: [], // plinth, piers, lintels, steps, sills: the grey stone trim
    band: [], // painted fascia, per-instance paint
    glass: [],
    shutter: [],
    window: [],
    lit: [],
    awning: [],
    ac: [],
    dish: [],
    pipe: [],
    bin: [],
    pot: [],
  };
  const signs: Part[][] = SIGN_TEXT.map(() => []);

  // A street where each shop chose its own paint: seven worn paints, taken from
  // the old town's palette and pulled down the way its own sign bands are, then
  // handed out so two neighbours never land on the same one.
  const PAINTS = [
    CITY_PALETTE.brick, CITY_PALETTE.seaTeal, CITY_PALETTE.ochre, CITY_PALETTE.olive,
    CITY_PALETTE.cement, CITY_PALETTE.sand, CITY_PALETTE.brick,
  ].map((c) => new THREE.Color(c).multiplyScalar(0.62).lerp(new THREE.Color(0x565450), 0.55).getHex());
  const paintFor = (index: number) => PAINTS[index % PAINTS.length];

  faces.forEach((face, faceIndex) => {
    const before: Record<string, number> = {};
    for (const k of Object.keys(parts)) before[k] = parts[k].length;
    const signBefore = signs.map((l) => l.length);
    const groundY = face.groundY ?? 0.2;
    const rand = rng(face.seed);
    const bays = Math.max(1, Math.round(face.length / BAY));
    const bayW = face.length / bays;
    const inGap = (lx: number) =>
      (face.gaps ?? []).some(([a, b]) => lx > a - 0.2 && lx < b + 0.2);

    for (let i = 0; i < bays; i += 1) {
      const cx = -face.length / 2 + bayW * (i + 0.5);
      if (inGap(cx)) continue;

      const sign = (i + faceIndex * 3) % SIGN_TEXT.length;
      const bandH = 0.42 + rand() * 0.3;
      const bandY = BACK_H + 0.05 + bandH / 2;
      const closed = rand() > 0.85;
      const doorSide = rand() > 0.5 ? 1 : -1;
      const lit = rand() > 0.22;

      // Plinth and the bay's stone rail, both flush with the wall.
      parts.stone.push({ lx: cx, y: groundY + PLINTH_H / 2, lz: 0.12, sx: bayW - 0.1, sy: PLINTH_H, sz: 0.6 });
      parts.stone.push({ lx: cx, y: groundY + BACK_H + 0.02, lz: 0.08, sx: bayW - 0.1, sy: 0.12, sz: 0.4 });

      // The painted fascia, and the sign lettered on it.
      parts.band.push({ lx: cx, y: groundY + bandY, lz: 0.1, sx: bayW - 0.1, sy: bandH, sz: 0.62, tone: paintFor(i + faceIndex) });
      parts.stone.push({ lx: cx, y: groundY + bandY + bandH / 2 + 0.06, lz: 0.14, sx: bayW - 0.1, sy: 0.12, sz: 0.72 });
      const signW = bandH * (512 / 96);
      signs[sign].push({ lx: cx, y: groundY + bandY, lz: 0.42, sx: signW, sy: bandH * 0.92, sz: 1 });

      const dx = doorSide * Math.min(2.0, bayW * 0.3);

      if (closed) {
        // Shutter down: the unit is shut for the day, so the front is solid.
        parts.shutter.push({ lx: cx, y: groundY + 1.05, lz: 0.02, sx: bayW - 0.4, sy: 1.72, sz: 0.1 });
      } else {
        // Glass either side of the doorway, so the door is a real opening.
        const gapL = dx - DOOR_W / 2;
        const gapR = dx + DOOR_W / 2;
        for (const [a, b] of [[-HALF, gapL], [gapR, HALF]] as Array<[number, number]>) {
          const w = Math.min(b, bayW / 2) - Math.max(a, -bayW / 2);
          if (w < 0.5) continue;
          parts.glass.push({ lx: cx + (a + b) / 2, y: groundY + GLASS_Y, lz: 0.02, sx: w, sy: GLASS_H, sz: 0.1 });
          if (lit) parts.lit.push({ lx: cx + (a + b) / 2, y: groundY + 1.5, lz: -0.5, sx: w - 0.2, sy: 1.5, sz: 0.06 });
        }
      }

      // Doorway: jambs, lintel, and the stone threshold a Cairo shop always has.
      parts.stone.push({ lx: cx + dx - DOOR_W / 2 - 0.06, y: groundY + 1.15, lz: 0.1, sx: 0.12, sy: 2.1, sz: 0.5 });
      parts.stone.push({ lx: cx + dx + DOOR_W / 2 + 0.06, y: groundY + 1.15, lz: 0.1, sx: 0.12, sy: 2.1, sz: 0.5 });
      parts.stone.push({ lx: cx + dx, y: groundY + 2.24, lz: 0.1, sx: DOOR_W + 0.24, sy: 0.16, sz: 0.5 });
      parts.stone.push({ lx: cx + dx, y: groundY + 0.06, lz: 0.34, sx: DOOR_W + 0.2, sy: 0.12, sz: 0.45 });

      // Awning over some bays, tilted out over the pavement.
      if (face.awnings !== false && !closed && rand() > 0.2) {
        parts.awning.push({
          lx: cx,
          y: groundY + 3.05,
          lz: 0.62,
          sx: Math.min(3.6, bayW * 0.8) / 3.6,
          sy: 1,
          sz: 1,
          tone: AWNING_COLOURS[Math.floor(rand() * AWNING_COLOURS.length)],
        });
      }

      if (face.upperFloors !== false) {
        // Windows above the shopfront, one row per storey, dark against the wall.
        for (let y = groundY + 4.6; y < groundY + face.height - 1.4; y += 3.05) {
          const cols = bayW > 5.4 ? 2 : 1;
          for (let c = 0; c < cols; c += 1) {
            const off = cols === 1 ? 0 : (c - 0.5) * bayW * 0.42;
            const w = 1.5;
            parts.window.push({ lx: cx + off, y: y + 0.75, lz: 0.04, sx: w, sy: 1.5, sz: 0.12 });
            parts.stone.push({ lx: cx + off, y: y - 0.06, lz: 0.12, sx: w + 0.3, sy: 0.14, sz: 0.34 });
          }
          // An air conditioner on the upper wall, never evenly spaced.
          if (rand() > 0.45) {
            parts.ac.push({
              lx: cx + (rand() - 0.5) * (bayW - 1.4),
              y: y + 1.9,
              lz: 0.28,
              sx: 0.72,
              sy: 0.5,
              sz: 0.34,
            });
          }
        }
        // A dish bolted above the fascia, on some bays.
        if (rand() > 0.6) {
          parts.dish.push({ lx: cx + (rand() - 0.5) * (bayW - 1.6), y: groundY + 7.0 + rand() * 1.6, lz: 0.5, sx: 1, sy: 1, sz: 1 });
        }
      }

      // Downpipe at the joint between bays, every other bay.
      if (i % 2 === 0) {
        parts.pipe.push({ lx: cx - bayW / 2, y: groundY + face.height / 2 - 0.3, lz: 0.16, sx: 0.15, sy: face.height - 0.6, sz: 0.15 });
      }

      // Something on the pavement: a bin, a pot, both clear of the doorway.
      if (rand() > 0.35) {
        parts.bin.push({ lx: cx - bayW / 2 + 1.0, y: groundY + 0.42, lz: 1.05, sx: 1, sy: 1, sz: 1 });
      }
      if (rand() > 0.55) {
        parts.pot.push({ lx: cx + bayW / 2 - 1.0, y: groundY + 0.3, lz: 0.95, sx: 0.85 + rand() * 0.4, sy: 1, sz: 1 });
      }
    }

    // Stamp this face's index on everything the bay loop just added, so the
    // placement below can put each instance in the face's own frame.
    for (const k of Object.keys(parts)) {
      for (let i = before[k]; i < parts[k].length; i += 1) parts[k][i].face = faceIndex;
    }
    signs.forEach((list, si) => {
      for (let i = signBefore[si]; i < list.length; i += 1) list[i].face = faceIndex;
    });
  });

  // --- materials, in the old town's palette ---------------------------------
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6f6a61, roughness: 0.92 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x2e3335,
    roughness: 0.12,
    metalness: 0.2,
    emissive: 0x3c4348,
    emissiveIntensity: 0.8,
  });
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x6d6a63, roughness: 0.72, metalness: 0.25 });
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x1b232b, roughness: 0.35, metalness: 0.1 });
  const litMat = new THREE.MeshStandardMaterial({
    color: 0x3a2f24,
    emissive: 0xffb765,
    emissiveIntensity: 0.85,
    roughness: 0.9,
  });
  const awningMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x9a9c98, roughness: 0.6, metalness: 0.35 });
  const plasticMat = new THREE.MeshStandardMaterial({ color: 0x3a3f3a, roughness: 0.8 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: 0xa4613f, roughness: 0.85 });

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const quad = new THREE.PlaneGeometry(1, 1);
  const awningGeo = new THREE.BoxGeometry(3.6, 0.08, 1.5);
  awningGeo.rotateX(-0.22);

  const makeSignTexture = (variant: number) => {
    const w = 512;
    const h = 96;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d')!;
    const [ar, la, bg] = SIGN_TEXT[variant % SIGN_TEXT.length];
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const wear = rng(900 + variant);
    for (let i = 0; i < 22; i += 1) {
      g.fillStyle = `rgba(255,255,255,${0.02 + wear() * 0.04})`;
      g.fillRect(wear() * w, wear() * h, 20 + wear() * 90, 1 + wear() * 3);
    }
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.fillRect(0, 0, w, 4);
    g.fillRect(0, h - 5, w, 5);
    g.textAlign = 'center';
    g.direction = 'rtl';
    g.fillStyle = 'rgba(236, 229, 213, 0.82)';
    g.font = '600 42px "Segoe UI", "Noto Sans Arabic", Arial, sans-serif';
    g.fillText(ar, w / 2, 50);
    g.direction = 'ltr';
    g.fillStyle = 'rgba(228, 221, 205, 0.6)';
    g.font = '500 20px Arial, sans-serif';
    g.fillText(la, w / 2, 80);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };
  const signMats = SIGN_TEXT.map((_, i) => new THREE.MeshStandardMaterial({ map: makeSignTexture(i), roughness: 0.82 }));

  // A part is stored in its face's own frame; this is where it becomes a world
  // position. `yaw` 0 faces +z, and local +x runs along the face, so the same
  // arithmetic the block strip uses places every face on any heading.
  const world = new THREE.Matrix4();
  const rotate = new THREE.Matrix4();
  const translate = new THREE.Matrix4();
  const place = (mesh: THREE.InstancedMesh, list: Part[]) => {
    list.forEach((p, i) => {
      const face = faces[p.face ?? 0];
      rotate.makeRotationY(face.yaw);
      translate.makeTranslation(face.x, 0, face.z);
      world.copy(translate).multiply(rotate);
      // The part's own offset, in the face's frame.
      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(p.lx, p.y, p.lz),
        new THREE.Quaternion(),
        new THREE.Vector3(p.sx, p.sy, p.sz),
      );
      world.multiply(local);
      mesh.setMatrixAt(i, world);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };

  const add = (
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    list: Part[],
    tint = false,
  ) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const colour = new THREE.Color();
    if (tint) {
      list.forEach((p, i) => {
        if (p.tone === undefined) return;
        colour.setHex(p.tone);
        mesh.setColorAt(i, colour);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    group.add(mesh);
    place(mesh, list);
  };

  add('face-stone', unit, stoneMat, parts.stone);
  add('face-band', unit, bandMat, parts.band, true);
  add('face-glass', unit, glassMat, parts.glass);
  add('face-shutter', unit, shutterMat, parts.shutter);
  add('face-window', unit, windowMat, parts.window);
  add('face-lit', unit, litMat, parts.lit);
  add('face-awning', awningGeo, awningMat, parts.awning, true);
  add('face-ac', unit, metalMat, parts.ac);
  add('face-dish', new THREE.CylinderGeometry(0.42, 0.42, 0.08, 10), metalMat, parts.dish);
  add('face-pipe', unit, metalMat, parts.pipe);
  add('face-bin', new THREE.CylinderGeometry(0.28, 0.24, 0.84, 8), plasticMat, parts.bin);
  add('face-pot', new THREE.CylinderGeometry(0.3, 0.22, 0.6, 8), terracottaMat, parts.pot);
  signs.forEach((list, i) => add(`face-sign${i}`, quad, signMats[i], list));

  return {
    group,
    counts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v.length])),
  };
}
