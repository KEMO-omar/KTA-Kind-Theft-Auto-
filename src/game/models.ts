import * as THREE from 'three';
import { FOLIAGE } from './palette';
import { ShopOption, VehicleKind, WeaponId } from '../types/game';
import { attachWeaponModel } from './weaponModels';
import { BrandAssetSlot, makeShopSignTexture } from './textures';
import { buildSignBoard } from './signBoards';
import { applyEdgeWear } from './materials';
import { buildPolicePlan, buildPoliceRooms, fitOutPoliceLobby } from './interiors/police';
import { fitOutCafe } from './interiors/cafe';
import { fitOutGayyar } from './interiors/gayyar';
import { attachInstanceToRig, createCharacterInstance, loadCharacterModel } from './characters';
import { fitOutMarket } from './interiors/market';
import { fitOutRoom } from './interiors/rooms';

/** Geometry detail multiplier: 1 on phones, 2 on strong devices ("high poly"). */
let MODEL_DETAIL = 1;
export function setModelDetail(detail: number) {
  MODEL_DETAIL = Math.max(1, Math.min(3, Math.round(detail)));
}
export function getModelDetail() {
  return MODEL_DETAIL;
}

export interface VehicleRig {
  group: THREE.Group;
  wheels: THREE.Group[];
  frontSteerPivots: THREE.Group[];
  headlights: THREE.MeshStandardMaterial;
  taillights: THREE.MeshStandardMaterial;
  bodyMat: THREE.MeshPhysicalMaterial;
  sirenRed?: THREE.MeshStandardMaterial;
  sirenBlue?: THREE.MeshStandardMaterial;
  riderMount?: THREE.Group;
  driverMount?: THREE.Group;
  passengerMount?: THREE.Group;
  /** Steering wheel the driver's hands are supposed to reach; spin it with `steeringSpin`. */
  steeringWheel?: THREE.Group;
  steeringSpin?: THREE.Group;
  tankTurret?: THREE.Group;
  tankBarrel?: THREE.Group;
  heliMainRotor?: THREE.Group;
  heliTailRotor?: THREE.Group;
}

export interface HelicopterRig {
  group: THREE.Group;
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
  sirenRed: THREE.MeshStandardMaterial;
  sirenBlue: THREE.MeshStandardMaterial;
  spotlightBeam: THREE.Mesh;
  bodyMat: THREE.MeshPhysicalMaterial;
}

export interface CharacterRig {
  group: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  head: THREE.Group;
  weaponMount: THREE.Group;
  weaponMeshes: Record<WeaponId, THREE.Group>;
}

/**
 * Shared Geometry & Material Pool so repeated trees, lamps, traffic lights,
 * wheels, contact shadows, and props share GPU buffers & draw state for 60+ FPS.
 */
export class ModelAssetPool {
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  public tireMat: THREE.MeshStandardMaterial;
  public rimMat: THREE.MeshStandardMaterial;
  public caliperMat: THREE.MeshStandardMaterial;
  public chromeMat: THREE.MeshStandardMaterial;
  public darkMetalMat: THREE.MeshStandardMaterial;
  public shadowMat: THREE.MeshBasicMaterial;
  public trunkMat: THREE.MeshStandardMaterial;
  public palmLeafMat: THREE.MeshStandardMaterial;
  public palmLeafLightMat: THREE.MeshStandardMaterial;
  public canopyMat: THREE.MeshStandardMaterial;
  public redHydrantMat: THREE.MeshStandardMaterial;
  public trashMat: THREE.MeshStandardMaterial;
  public coneOrangeMat: THREE.MeshStandardMaterial;
  public coneWhiteMat: THREE.MeshStandardMaterial;
  public woodMat: THREE.MeshStandardMaterial;
  public billboardFrameMat: THREE.MeshStandardMaterial;

  public shadowGeo: THREE.CircleGeometry;
  public sphere8Geo: THREE.SphereGeometry;
  public lampBaseGeo: THREE.CylinderGeometry;
  public lampPoleGeo: THREE.CylinderGeometry;
  public lampArmGeo: THREE.BoxGeometry;
  public lampHeadGeo: THREE.BoxGeometry;
  public lampBulbGeo: THREE.BoxGeometry;
  public parkTrunkGeo: THREE.CylinderGeometry;
  public parkCanopy1Geo: THREE.DodecahedronGeometry;
  public parkCanopy2Geo: THREE.DodecahedronGeometry;
  public palmLowTrunkGeo: THREE.CylinderGeometry;
  public palmLowCrownGeo: THREE.ConeGeometry;

  constructor() {
    this.tireMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88, metalness: 0.08 }));
    this.rimMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.92 }));
    this.caliperMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.6 }));
    this.chromeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.92 }));
    this.darkMetalMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 }));
    this.shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x050507,
        map: getContactShadowTexture(),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    this.trunkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x78553a, roughness: 0.9 }));
    this.palmLeafMat = this.trackMat(new THREE.MeshStandardMaterial({ color: FOLIAGE.palm, roughness: 0.65, side: THREE.DoubleSide }));
    this.canopyMat = this.trackMat(new THREE.MeshStandardMaterial({ color: FOLIAGE.canopy, roughness: 0.78 }));
    this.palmLeafLightMat = this.trackMat(new THREE.MeshStandardMaterial({ color: FOLIAGE.palmLight, roughness: 0.6 }));
    this.redHydrantMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.4 }));
    this.trashMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.65 }));
    this.coneOrangeMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 }));
    this.coneWhiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
    this.woodMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 }));
    this.billboardFrameMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.75 }));

    this.shadowGeo = this.trackGeo(new THREE.CircleGeometry(1, 16));
    this.shadowGeo.rotateX(-Math.PI / 2);
    this.sphere8Geo = this.trackGeo(new THREE.SphereGeometry(0.09, 6, 6));

    this.lampBaseGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 0.6, 6));
    this.lampPoleGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 6));
    this.lampArmGeo = this.trackGeo(new THREE.BoxGeometry(1.3, 0.1, 0.1));
    this.lampHeadGeo = this.trackGeo(new THREE.BoxGeometry(0.45, 0.14, 0.28));
    this.lampBulbGeo = this.trackGeo(new THREE.BoxGeometry(0.36, 0.08, 0.22));

    this.parkTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 2.4, 6));
    this.parkCanopy1Geo = this.trackGeo(new THREE.DodecahedronGeometry(1.5, 0));
    this.parkCanopy2Geo = this.trackGeo(new THREE.DodecahedronGeometry(1.15, 0));
    this.palmLowTrunkGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 6.2, 6));
    this.palmLowCrownGeo = this.trackGeo(new THREE.ConeGeometry(2.1, 1.8, 6));
  }

  public trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  public trackMat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  public dispose() {
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
    this.geos = [];
    this.mats = [];
  }
}

let contactShadowTexture: THREE.CanvasTexture | null = null;

function getContactShadowTexture(): THREE.CanvasTexture {
  if (contactShadowTexture) return contactShadowTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.5)');
  grad.addColorStop(0.78, 'rgba(0,0,0,0.16)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  contactShadowTexture = new THREE.CanvasTexture(canvas);
  contactShadowTexture.needsUpdate = true;
  return contactShadowTexture;
}

export function createContactShadow(rx: number, rz: number, pool?: ModelAssetPool): THREE.Mesh {
  const geo =
    pool?.shadowGeo ??
    (() => {
      const g = new THREE.CircleGeometry(1, 16);
      g.rotateX(-Math.PI / 2);
      return g;
    })();
  const mat =
    pool?.shadowMat ??
    new THREE.MeshBasicMaterial({
      color: 0x050507,
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(rx, 1, rz);
  m.position.y = 0.04;
  return m;
}

function makeWheel(radius: number, width: number, pool?: ModelAssetPool): THREE.Group {
  const radialSegments = 10 * MODEL_DETAIL;
  const wheel = new THREE.Group();
  const tireMat = pool?.tireMat ?? new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88, metalness: 0.08 });
  const rimMat = pool?.rimMat ?? new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.92 });
  const caliperMat = pool?.caliperMat ?? new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.6 });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
  tire.rotation.z = Math.PI / 2;

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 12), rimMat);
  rim.rotation.z = Math.PI / 2;

  const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, radius * 1.12, 0.055), rimMat);
  const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, 0.055, radius * 1.12), rimMat);

  const caliper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, radius * 0.34, radius * 0.34), caliperMat);
  caliper.position.set(0, radius * 0.15, radius * 0.18);

  wheel.add(tire, rim, spoke1, spoke2, caliper);
  return wheel;
}

export function createWeaponMesh(id: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.85 });
  const gunSteel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.25, metalness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.68, metalness: 0.05 });
  const oliveMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.55, metalness: 0.35 });

  if (id === 'melee') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.24, 8), darkMetal);
    handle.position.y = 0.12;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.024, 0.56, 8), woodMat);
    barrel.position.y = 0.5;
    g.add(handle, barrel);
  } else if (id === 'pistol') {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.13, 0.07), darkMetal);
    grip.position.set(0, -0.04, 0);
    grip.rotation.x = 0.2;
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.065, 0.24), gunSteel);
    slide.position.set(0, 0.04, 0.08);
    g.add(grip, slide);
  } else if (id === 'smg') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.09, 0.3), darkMetal);
    body.position.set(0, 0.03, 0.08);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.19, 0.055), gunSteel);
    mag.position.set(0, -0.09, 0.1);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.15, 6), gunSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.28);
    g.add(body, mag, barrel);
  } else if (id === 'shotgun') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.26), woodMat);
    stock.position.set(0, 0.01, -0.05);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.095, 0.28), darkMetal);
    receiver.position.set(0, 0.03, 0.15);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.44, 6), gunSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.06, 0.44);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.18, 6), woodMat);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, 0.02, 0.4);
    g.add(stock, receiver, barrel, pump);
  } else if (id === 'rifle') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.1, 0.42), darkMetal);
    body.position.set(0, 0.03, 0.15);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 6), gunSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, 0.48);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.075), darkMetal);
    mag.position.set(0, -0.08, 0.2);
    mag.rotation.x = 0.22;
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.16, 6), gunSteel);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.105, 0.15);
    g.add(body, barrel, mag, scope);
  } else if (id === 'rpg') {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.05, 8), oliveMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.12, 0.25);
    const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 8), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }));
    warhead.rotation.x = Math.PI / 2;
    warhead.position.set(0, 0.12, 0.85);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.06), darkMetal);
    grip.position.set(0, 0.01, 0.28);
    g.add(tube, warhead, grip);
  }
  // The low-poly GLB replaces these primitives as soon as it loads (weaponModels.ts);
  // the primitives stay as the synchronous fallback and for the far LOD.
  attachWeaponModel(id, g);
  return g;
}

/**
 * Helper: Creates an aspect-ratio locked Plane mesh bound to a BrandAssetSlot.
 * When the remote texture finishes loading, width scales automatically to preserve naturalWidth / naturalHeight.
 */
export function createAspectTexturedPlane(
  slot: BrandAssetSlot,
  height: number,
  options?: { doubleSided?: boolean; polygonOffset?: boolean },
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: slot.texture,
    transparent: slot.isTransparent,
    alphaTest: slot.isTransparent ? 0.12 : 0,
    side: options?.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    polygonOffset: Boolean(options?.polygonOffset),
    polygonOffsetFactor: options?.polygonOffset ? -1 : 0,
    polygonOffsetUnits: options?.polygonOffset ? -1 : 0,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.scale.set(height * slot.aspect, height, 1);

  slot.onTextureReady.push((newTex, actualAspect) => {
    mat.map = newTex;
    mat.needsUpdate = true;
    mesh.scale.x = height * actualAspect;
  });

  slot.onAspectReady.push((actualAspect) => {
    mesh.scale.x = height * actualAspect;
  });

  return mesh;
}

let paintRoughTex: THREE.CanvasTexture | null = null;
/** Fine roughness noise so car paint breaks up instead of reading as one flat colour. */
function getPaintRoughnessTexture(): THREE.CanvasTexture {
  if (paintRoughTex) return paintRoughTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    // Mostly smooth paint with occasional duller patches.
    const v = 120 + Math.random() * 90;
    const blotch = Math.random() > 0.94 ? -45 : 0;
    img.data[i * 4] = Math.max(0, Math.min(255, v + blotch));
    img.data[i * 4 + 1] = Math.max(0, Math.min(255, v + blotch));
    img.data[i * 4 + 2] = Math.max(0, Math.min(255, v + blotch));
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  paintRoughTex = new THREE.CanvasTexture(c);
  paintRoughTex.wrapS = THREE.RepeatWrapping;
  paintRoughTex.wrapT = THREE.RepeatWrapping;
  return paintRoughTex;
}

/** Pull a box's top face in so a slab reads as a tapered body instead of a brick. */
function taperBox(
  geo: THREE.BufferGeometry,
  opts: { topX?: number; topZ?: number; topShiftZ?: number; bottomX?: number },
) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const { topX = 1, topZ = 1, topShiftZ = 0, bottomX = 1 } = opts;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = y > 0 ? 1 : 0;
    const sx = t ? topX : bottomX;
    pos.setX(i, x * sx);
    pos.setZ(i, z * (t ? topZ : 1) + (t ? topShiftZ : 0));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export function createVehicleMesh(
  kind: VehicleKind,
  primaryColor: number,
  pool?: ModelAssetPool,
  brandSlot?: BrandAssetSlot,
): VehicleRig {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: kind === 'police' ? 0x0f172a : kind === 'taxi' ? 0xfacc15 : primaryColor,
    roughness: 0.24,
    metalness: 0.38,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.15,
    reflectivity: 1.0,
  });

  bodyMat.roughnessMap = getPaintRoughnessTexture();
  bodyMat.roughnessMap.repeat.set(2.5, 2.5);
  applyEdgeWear(bodyMat as unknown as THREE.MeshStandardMaterial, 0.4);

  const sillMat = new THREE.MeshStandardMaterial({
    color: 0x1f2226,
    roughness: 0.62,
    metalness: 0.35,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: kind === 'police' ? 0xf8fafc : 0x18181b,
    roughness: 0.42,
    metalness: 0.45,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x090d16,
    roughness: 0.06,
    metalness: 0.2,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.44,
  });

  const chromeMat = pool?.chromeMat ?? new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.94 });
  const headlights = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 0.8,
    roughness: 0.18,
  });
  const taillights = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  // Superbike 2-wheel build
  if (kind === 'bike') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 1.55), bodyMat);
    frame.position.set(0, 0.65, 0);
    frame.castShadow = true;

    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.65), bodyMat);
    tank.position.set(0, 0.94, 0.18);
    tank.rotation.x = 0.15;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.72), secondaryMat);
    seat.position.set(0, 0.88, -0.38);

    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.38, 0.55), bodyMat);
    cowl.position.set(0, 0.95, 0.68);
    cowl.rotation.x = -0.35;

    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.06), glassMat);
    screen.position.set(0, 1.14, 0.62);
    screen.rotation.x = -0.45;

    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.85, 6), chromeMat);
    fork.position.set(0, 0.68, 0.78);
    fork.rotation.x = 0.28;

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.78, 6), secondaryMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.05, 0.52);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.75, 8), chromeMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0.24, 0.42, -0.45);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), headlights);
    hl.position.set(0, 0.9, 0.95);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.08), taillights);
    tl.position.set(0, 0.86, -0.82);

    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, 0.34, 0.88);
    const fw = makeWheel(0.34, 0.16, pool);
    frontPivot.add(fw);

    const rearPivot = new THREE.Group();
    rearPivot.position.set(0, 0.34, -0.78);
    const rw = makeWheel(0.34, 0.2, pool);
    rearPivot.add(rw);

    // Superbike extra realism: fuel cap, speedometer dash, bike mirrors, footpegs, rear fender
    const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 8), chromeMat);
    fuelCap.position.set(0, 1.09, 0.18);
    const speedo = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.05), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    speedo.position.set(0, 1.13, 0.56);
    speedo.rotation.x = -0.65;
    const mirrorL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.04), secondaryMat);
    mirrorL.position.set(-0.36, 1.15, 0.54);
    const mirrorR = mirrorL.clone();
    mirrorR.position.x = 0.36;
    const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.36), secondaryMat);
    rearFender.position.set(0, 0.72, -0.82);
    rearFender.rotation.x = 0.38;

    const riderMount = new THREE.Group();
    riderMount.position.set(0, 0.18, -0.34);

    const passengerMount = new THREE.Group();
    passengerMount.position.set(0, 0.24, -0.78);

    group.add(createContactShadow(0.5, 1.25, pool));
    group.add(
      frame,
      tank,
      seat,
      cowl,
      screen,
      fork,
      handlebar,
      exhaust,
      hl,
      tl,
      fuelCap,
      speedo,
      mirrorL,
      mirrorR,
      rearFender,
      frontPivot,
      rearPivot,
      riderMount,
      passengerMount,
    );
    return {
      group,
      wheels: [fw, rw],
      frontSteerPivots: [frontPivot],
      headlights,
      taillights,
      bodyMat,
      riderMount,
      driverMount: riderMount,
      passengerMount,
    };
  }

  // Heavy Battle Tank ("دبابة قتالية") with rotating turret & elevating cannon
  if (kind === 'tank') {
    const armorMat = bodyMat;
    armorMat.color.setHex(primaryColor || 0x4d5d38);
    armorMat.roughness = 0.55;
    armorMat.metalness = 0.45;
    armorMat.clearcoat = 0.15;

    const treadMat = pool?.tireMat ?? new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
    const darkMetal = pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.8 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.88, 5.1), armorMat);
    hull.position.set(0, 0.9, 0);
    hull.castShadow = true;
    hull.receiveShadow = true;

    const glacis = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.42, 1.1), armorMat);
    glacis.position.set(0, 1.15, 2.25);
    glacis.rotation.x = 0.35;

    const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 1.4), darkMetal);
    rearDeck.position.set(0, 1.38, -1.65);

    const wheels: THREE.Group[] = [];
    [-1.42, 1.42].forEach((tx) => {
      const trackBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 5.25), treadMat);
      trackBox.position.set(tx, 0.56, 0);
      trackBox.castShadow = true;
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 5.1), armorMat);
      skirt.position.set(tx > 0 ? tx + 0.3 : tx - 0.3, 0.84, 0);
      group.add(trackBox, skirt);
      for (let wz = -1.9; wz <= 1.91; wz += 0.95) {
        const rw = makeWheel(0.34, 0.45, pool);
        rw.position.set(tx, 0.36, wz);
        group.add(rw);
        wheels.push(rw);
      }
    });

    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), headlights);
    hlL.position.set(-0.92, 1.05, 2.58);
    const hlR = hlL.clone();
    hlR.position.x = 0.92;
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), taillights);
    tlL.position.set(-0.92, 1.02, -2.58);
    const tlR = tlL.clone();
    tlR.position.x = 0.92;

    const tankTurret = new THREE.Group();
    tankTurret.position.set(0, 1.46, -0.05);
    const turretBody = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.76, 2.65), armorMat);
    turretBody.position.set(0, 0.38, -0.15);
    turretBody.castShadow = true;
    const turretCheek = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 0.75), armorMat);
    turretCheek.position.set(0, 0.36, 1.25);
    turretCheek.rotation.x = -0.3;
    const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.28, 10), darkMetal);
    cupola.position.set(-0.48, 0.84, -0.35);
    const hatchRight = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.22, 10), darkMetal);
    hatchRight.position.set(0.52, 0.82, -0.35);

    const tankBarrel = new THREE.Group();
    tankBarrel.position.set(0, 0.42, 1.35);
    const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.55), darkMetal);
    const barrelTube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.15, 10), darkMetal);
    barrelTube.rotation.x = Math.PI / 2;
    barrelTube.position.set(0, 0, 1.65);
    const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.34), darkMetal);
    muzzleBrake.position.set(0, 0, 3.22);
    tankBarrel.add(mantlet, barrelTube, muzzleBrake);

    const driverMount = new THREE.Group();
    driverMount.position.set(-0.48, 0.05, -0.35);
    const passengerMount = new THREE.Group();
    passengerMount.position.set(0.52, 0.05, -0.35);

    tankTurret.add(turretBody, turretCheek, cupola, hatchRight, tankBarrel, driverMount, passengerMount);
    group.add(hull, glacis, rearDeck, hlL, hlR, tlL, tlR, tankTurret, createContactShadow(1.85, 2.8, pool));

    return {
      group,
      wheels,
      frontSteerPivots: [],
      headlights,
      taillights,
      bodyMat: armorMat,
      driverMount,
      passengerMount,
      tankTurret,
      tankBarrel,
    };
  }

  // Flyable Armed Helicopter ("طيارة هليكوبتر")
  if (kind === 'heli') {
    const hRig = createPoliceHelicopterMesh(pool);
    hRig.bodyMat.color.setHex(primaryColor || 0x0f172a);
    hRig.spotlightBeam.visible = false;
    hRig.group.add(createContactShadow(1.6, 2.8, pool));

    const driverMount = new THREE.Group();
    driverMount.position.set(0.45, 0.45, 1.4);
    const passengerMount = new THREE.Group();
    passengerMount.position.set(-0.45, 0.45, 1.4);
    hRig.group.add(driverMount, passengerMount);

    return {
      group: hRig.group,
      wheels: [],
      frontSteerPivots: [],
      headlights,
      taillights,
      bodyMat: hRig.bodyMat,
      sirenRed: hRig.sirenRed,
      sirenBlue: hRig.sirenBlue,
      driverMount,
      passengerMount,
      heliMainRotor: hRig.mainRotor,
      heliTailRotor: hRig.tailRotor,
    };
  }

  // ---------------------------------------------------------------------------
  // Street traffic that is not a sports car. Cairo's streets are mostly small
  // hatchbacks, pickups with a load in the bed, minibuses packed with people and
  // tuk-tuks weaving between them, so those are the shapes the city was missing.
  // ---------------------------------------------------------------------------
  if (kind === 'hatch') {
    const bodyW = 1.76;
    const bodyL = 3.66;
    const bodyH = 0.6;
    const chassisY = 0.54;

    const chassis = new THREE.Mesh(
      taperBox(new THREE.BoxGeometry(bodyW, bodyH, bodyL), { topX: 0.95, topZ: 0.95, bottomX: 0.9 }),
      bodyMat,
    );
    chassis.position.y = chassisY;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    const sill = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.99, bodyH * 0.3, bodyL * 0.95), sillMat);
    sill.position.set(0, chassisY - bodyH * 0.42, 0);
    group.add(sill);

    // One tall box for the cabin, chopped at the back: that silhouette is what
    // makes a hatchback read as a hatchback and not as a short saloon.
    const cabin = new THREE.Mesh(
      taperBox(new THREE.BoxGeometry(bodyW * 0.9, 0.76, bodyL * 0.58), {
        topX: 0.9,
        topZ: 0.8,
        topShiftZ: -0.08,
      }),
      bodyMat,
    );
    cabin.position.set(0, chassisY + bodyH * 0.5 + 0.36, -bodyL * 0.06);
    cabin.castShadow = true;
    group.add(cabin);

    const glassBand = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.93, 0.36, bodyL * 0.56), glassMat);
    glassBand.position.set(0, chassisY + bodyH * 0.5 + 0.42, -bodyL * 0.06);
    group.add(glassBand);

    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.96, 0.24, 0.2), sillMat);
    frontBumper.position.set(0, chassisY - bodyH * 0.28, bodyL * 0.5 - 0.02);
    const rearBumper = frontBumper.clone();
    rearBumper.position.z = -bodyL * 0.5 + 0.02;
    group.add(frontBumper, rearBumper);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.1), headlights);
    hl.position.set(bodyW * 0.3, chassisY + 0.04, bodyL * 0.5 - 0.03);
    const hl2 = hl.clone();
    hl2.position.x = -bodyW * 0.3;
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.08), taillights);
    tl.position.set(bodyW * 0.34, chassisY + 0.16, -bodyL * 0.5 + 0.01);
    const tl2 = tl.clone();
    tl2.position.x = -bodyW * 0.34;
    group.add(hl, hl2, tl, tl2);

    const wheelR = 0.31;
    const wheels: THREE.Group[] = [];
    const frontSteerPivots: THREE.Group[] = [];
    [
      { x: -bodyW * 0.52, z: bodyL * 0.31, front: true },
      { x: bodyW * 0.52, z: bodyL * 0.31, front: true },
      { x: -bodyW * 0.52, z: -bodyL * 0.31, front: false },
      { x: bodyW * 0.52, z: -bodyL * 0.31, front: false },
    ].forEach((pos) => {
      const pivot = new THREE.Group();
      pivot.position.set(pos.x, wheelR, pos.z);
      const w = makeWheel(wheelR, 0.22, pool);
      pivot.add(w);
      group.add(pivot);
      wheels.push(w);
      if (pos.front) frontSteerPivots.push(pivot);
    });

    const driverMount = new THREE.Group();
    driverMount.position.set(bodyW * 0.24, chassisY - 0.5, cabin.position.z + 0.05);
    const passengerMount = new THREE.Group();
    passengerMount.position.set(-bodyW * 0.24, chassisY - 0.5, cabin.position.z + 0.05);
    group.add(driverMount, passengerMount);
    group.add(createContactShadow(bodyW * 0.62, bodyL * 0.55, pool));

    return {
      group,
      wheels,
      frontSteerPivots,
      headlights,
      taillights,
      bodyMat,
      driverMount,
      passengerMount,
    };
  }

  if (kind === 'pickup') {
    const bodyW = 2.08;
    const bodyL = 5.24;
    const bodyH = 0.66;
    const chassisY = 0.72;

    const chassis = new THREE.Mesh(
      taperBox(new THREE.BoxGeometry(bodyW, bodyH, bodyL), { topX: 0.96, topZ: 0.98, bottomX: 0.9 }),
      bodyMat,
    );
    chassis.position.y = chassisY;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    const sill = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.99, bodyH * 0.34, bodyL * 0.94), sillMat);
    sill.position.set(0, chassisY - bodyH * 0.44, 0);
    group.add(sill);

    // Cab forward, bed behind: the load bed is open, with three walls and a
    // floor, so a pickup reads from above as well as from the side.
    const cab = new THREE.Mesh(
      taperBox(new THREE.BoxGeometry(bodyW * 0.94, 0.8, bodyL * 0.3), { topX: 0.92, topZ: 0.86 }),
      bodyMat,
    );
    cab.position.set(0, chassisY + bodyH * 0.5 + 0.38, bodyL * 0.16);
    cab.castShadow = true;
    group.add(cab);

    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.9, 0.36, bodyL * 0.28), glassMat);
    cabGlass.position.set(0, chassisY + bodyH * 0.5 + 0.44, bodyL * 0.16);
    group.add(cabGlass);

    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.9, 0.08, bodyL * 0.42), sillMat);
    bedFloor.position.set(0, chassisY + bodyH * 0.5 + 0.06, -bodyL * 0.24);
    group.add(bedFloor);
    [-1, 1].forEach((sx) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, bodyL * 0.42), bodyMat);
      wall.position.set(sx * bodyW * 0.45, chassisY + bodyH * 0.5 + 0.27, -bodyL * 0.24);
      group.add(wall);
    });
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.9, 0.42, 0.08), bodyMat);
    tailgate.position.set(0, chassisY + bodyH * 0.5 + 0.27, -bodyL * 0.45);
    group.add(tailgate);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.1), headlights);
    hl.position.set(bodyW * 0.32, chassisY + 0.06, bodyL * 0.5 - 0.02);
    const hl2 = hl.clone();
    hl2.position.x = -bodyW * 0.32;
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.08), taillights);
    tl.position.set(bodyW * 0.36, chassisY + 0.2, -bodyL * 0.5 + 0.01);
    const tl2 = tl.clone();
    tl2.position.x = -bodyW * 0.36;
    group.add(hl, hl2, tl, tl2);

    const wheelR = 0.42;
    const wheels: THREE.Group[] = [];
    const frontSteerPivots: THREE.Group[] = [];
    [
      { x: -bodyW * 0.52, z: bodyL * 0.31, front: true },
      { x: bodyW * 0.52, z: bodyL * 0.31, front: true },
      { x: -bodyW * 0.52, z: -bodyL * 0.3, front: false },
      { x: bodyW * 0.52, z: -bodyL * 0.3, front: false },
    ].forEach((pos) => {
      const pivot = new THREE.Group();
      pivot.position.set(pos.x, wheelR, pos.z);
      const w = makeWheel(wheelR, 0.3, pool);
      pivot.add(w);
      group.add(pivot);
      wheels.push(w);
      if (pos.front) frontSteerPivots.push(pivot);
    });

    const driverMount = new THREE.Group();
    driverMount.position.set(bodyW * 0.24, chassisY - 0.44, cab.position.z + 0.05);
    const passengerMount = new THREE.Group();
    passengerMount.position.set(-bodyW * 0.24, chassisY - 0.44, cab.position.z + 0.05);
    group.add(driverMount, passengerMount);
    group.add(createContactShadow(bodyW * 0.66, bodyL * 0.55, pool));

    return {
      group,
      wheels,
      frontSteerPivots,
      headlights,
      taillights,
      bodyMat,
      driverMount,
      passengerMount,
    };
  }

  if (kind === 'minibus') {
    // The Egyptian microbus: a tall white box with a window band, a painted
    // stripe along the side and a roof rack. Long, so it fills a lane.
    const bodyW = 2.16;
    const bodyL = 5.96;
    const bodyH = 1.5;
    const chassisY = 1.02;

    const shell = new THREE.Mesh(
      taperBox(new THREE.BoxGeometry(bodyW, bodyH, bodyL), { topX: 0.97, topZ: 0.97, bottomX: 0.94 }),
      bodyMat,
    );
    shell.position.y = chassisY;
    shell.castShadow = true;
    shell.receiveShadow = true;
    group.add(shell);

    const sill = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.99, 0.3, bodyL * 0.97), sillMat);
    sill.position.set(0, chassisY - bodyH * 0.52, 0);
    group.add(sill);

    const windowBand = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 1.005, 0.56, bodyL * 0.86), glassMat);
    windowBand.position.set(0, chassisY + bodyH * 0.2, -bodyL * 0.02);
    group.add(windowBand);

    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.5, metalness: 0.2 });
    [-1, 1].forEach((sx) => {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, bodyL * 0.94), stripeMat);
      stripe.position.set(sx * bodyW * 0.503, chassisY - 0.28, 0);
      group.add(stripe);
    });

    const roofRack = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.8, 0.1, bodyL * 0.6), secondaryMat);
    roofRack.position.set(0, chassisY + bodyH * 0.5 + 0.06, -bodyL * 0.06);
    group.add(roofRack);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.1), headlights);
    hl.position.set(bodyW * 0.32, chassisY - 0.34, bodyL * 0.5 - 0.02);
    const hl2 = hl.clone();
    hl2.position.x = -bodyW * 0.32;
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.4, 0.08), taillights);
    tl.position.set(bodyW * 0.4, chassisY - 0.2, -bodyL * 0.5 + 0.01);
    const tl2 = tl.clone();
    tl2.position.x = -bodyW * 0.4;
    group.add(hl, hl2, tl, tl2);

    const wheelR = 0.4;
    const wheels: THREE.Group[] = [];
    const frontSteerPivots: THREE.Group[] = [];
    [
      { x: -bodyW * 0.5, z: bodyL * 0.32, front: true },
      { x: bodyW * 0.5, z: bodyL * 0.32, front: true },
      { x: -bodyW * 0.5, z: -bodyL * 0.3, front: false },
      { x: bodyW * 0.5, z: -bodyL * 0.3, front: false },
    ].forEach((pos) => {
      const pivot = new THREE.Group();
      pivot.position.set(pos.x, wheelR, pos.z);
      const w = makeWheel(wheelR, 0.26, pool);
      pivot.add(w);
      group.add(pivot);
      wheels.push(w);
      if (pos.front) frontSteerPivots.push(pivot);
    });

    const driverMount = new THREE.Group();
    driverMount.position.set(bodyW * 0.26, chassisY - 0.34, bodyL * 0.34);
    const passengerMount = new THREE.Group();
    passengerMount.position.set(-bodyW * 0.26, chassisY - 0.34, bodyL * 0.34);
    group.add(driverMount, passengerMount);
    group.add(createContactShadow(bodyW * 0.7, bodyL * 0.58, pool));

    return {
      group,
      wheels,
      frontSteerPivots,
      headlights,
      taillights,
      bodyMat,
      driverMount,
      passengerMount,
    };
  }

  if (kind === 'tuktuk') {
    // Three wheels, a scooter front end and a canvas canopy over a bench.
    const wheelR = 0.26;
    const frameW = 1.28;
    const bodyL = 2.62;

    const floorPan = new THREE.Mesh(new THREE.BoxGeometry(frameW * 0.86, 0.14, bodyL * 0.62), sillMat);
    floorPan.position.set(0, 0.42, -bodyL * 0.14);
    group.add(floorPan);

    const nose = new THREE.Mesh(
      taperBox(new THREE.BoxGeometry(frameW * 0.62, 0.66, bodyL * 0.34), { topX: 0.8, topZ: 0.7 }),
      bodyMat,
    );
    nose.position.set(0, 0.72, bodyL * 0.34);
    nose.castShadow = true;
    group.add(nose);

    const screen = new THREE.Mesh(new THREE.BoxGeometry(frameW * 0.56, 0.42, 0.06), glassMat);
    screen.position.set(0, 1.12, bodyL * 0.22);
    screen.rotation.x = -0.16;
    group.add(screen);

    // Bench and back panel.
    const bench = new THREE.Mesh(new THREE.BoxGeometry(frameW * 0.82, 0.18, bodyL * 0.34), secondaryMat);
    bench.position.set(0, 0.66, -bodyL * 0.2);
    group.add(bench);
    const backPanel = new THREE.Mesh(new THREE.BoxGeometry(frameW * 0.86, 0.72, 0.1), bodyMat);
    backPanel.position.set(0, 0.98, -bodyL * 0.44);
    group.add(backPanel);

    // Canopy on four thin posts: open sides are what make it read as a tuk-tuk.
    [-1, 1].forEach((sx) => {
      [-1, 1].forEach((sz) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 5), chromeMat);
        post.position.set(sx * frameW * 0.44, 1.32, sz * bodyL * 0.34);
        group.add(post);
      });
    });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(frameW * 0.98, 0.08, bodyL * 0.76), secondaryMat);
    canopy.position.set(0, 1.84, -bodyL * 0.02);
    canopy.castShadow = true;
    group.add(canopy);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.08), headlights);
    hl.position.set(0, 0.86, bodyL * 0.5);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.06), taillights);
    tl.position.set(0, 0.8, -bodyL * 0.5);
    group.add(hl, tl);

    const wheels: THREE.Group[] = [];
    const frontSteerPivots: THREE.Group[] = [];
    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, wheelR, bodyL * 0.42);
    const fw = makeWheel(wheelR, 0.14, pool);
    frontPivot.add(fw);
    group.add(frontPivot);
    wheels.push(fw);
    frontSteerPivots.push(frontPivot);
    [-1, 1].forEach((sx) => {
      const pivot = new THREE.Group();
      pivot.position.set(sx * frameW * 0.52, wheelR, -bodyL * 0.28);
      const w = makeWheel(wheelR, 0.16, pool);
      pivot.add(w);
      group.add(pivot);
      wheels.push(w);
    });

    const driverMount = new THREE.Group();
    driverMount.position.set(frameW * 0.2, 0.5, bodyL * 0.16);
    const passengerMount = new THREE.Group();
    passengerMount.position.set(-frameW * 0.2, 0.56, -bodyL * 0.18);
    group.add(driverMount, passengerMount);
    group.add(createContactShadow(frameW * 0.6, bodyL * 0.5, pool));

    return {
      group,
      wheels,
      frontSteerPivots,
      headlights,
      taillights,
      bodyMat,
      driverMount,
      passengerMount,
    };
  }

  const isSuv = kind === 'suv';
  const isSports = kind === 'sports';
  const isMuscle = kind === 'muscle';

  const bodyW = isSuv ? 2.18 : 2.04;
  const bodyL = isSports ? 4.45 : isSuv ? 4.6 : 4.48;
  const bodyH = isSuv ? 0.82 : isSports ? 0.52 : 0.64;
  const chassisY = isSuv ? 0.78 : 0.56;

  // Main Chassis & Sculpted Hood
  const chassisGeo = taperBox(new THREE.BoxGeometry(bodyW, bodyH, bodyL), {
    topX: 0.94,
    topZ: 0.92,
    bottomX: 0.86,
  });
  const chassis = new THREE.Mesh(chassisGeo, bodyMat);
  chassis.position.y = chassisY;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  const hoodGeo = taperBox(new THREE.BoxGeometry(bodyW * 0.9, 0.1, bodyL * 0.34), {
    topX: 0.86,
    topZ: 0.9,
    topShiftZ: -0.06,
  });
  const hood = new THREE.Mesh(hoodGeo, bodyMat);
  hood.position.set(0, chassisY + bodyH * 0.5 + 0.02, bodyL * 0.3);
  hood.rotation.x = 0.05;
  group.add(hood);

  // Dark rocker panel: a low body line stops the paint reading as one slab.
  const sill = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.98, bodyH * 0.22, bodyL * 0.94), sillMat);
  sill.position.set(0, chassisY - bodyH * 0.42, 0);
  group.add(sill);

  // Cabin + Pillars
  const cabinW = bodyW * 0.85;
  const cabinL = isSuv ? 2.65 : isSports ? 1.88 : 2.18;
  const cabinH = isSuv ? 0.72 : isSports ? 0.48 : 0.56;
  const cabinGeo = taperBox(new THREE.BoxGeometry(cabinW, cabinH, cabinL), {
    topX: 0.78,
    topZ: 0.72,
    topShiftZ: -0.12,
  });
  const cabin = new THREE.Mesh(cabinGeo, kind === 'police' ? secondaryMat : bodyMat);
  cabin.position.set(0, chassisY + bodyH * 0.5 + cabinH * 0.45, isSports ? -0.18 : -0.1);
  cabin.castShadow = true;
  group.add(cabin);

  // Police doors or Muscle stripes
  if (kind === 'police') {
    const doorBand = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.03, bodyH * 0.92, 1.9), secondaryMat);
    doorBand.position.set(0, chassisY, 0);
    group.add(doorBand);
  } else if (isMuscle) {
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 });
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, bodyL - 0.12), stripeMat);
    s1.position.set(-0.22, chassisY + bodyH * 0.5 + 0.08, 0);
    const s2 = s1.clone();
    s2.position.x = 0.22;
    group.add(s1, s2);
  }

  // Brand decals (A.png / E.png) on doors & hood for non-police vehicles
  if (brandSlot && kind !== 'police') {
    const decalL = createAspectTexturedPlane(brandSlot, bodyH * 0.75, { polygonOffset: true });
    decalL.position.set(-bodyW * 0.5 - 0.015, chassisY, 0.1);
    decalL.rotation.y = -Math.PI / 2;

    const decalR = createAspectTexturedPlane(brandSlot, bodyH * 0.75, { polygonOffset: true });
    decalR.position.set(bodyW * 0.5 + 0.015, chassisY, 0.1);
    decalR.rotation.y = Math.PI / 2;

    const hoodDecal = createAspectTexturedPlane(brandSlot, 0.78, { polygonOffset: true });
    hoodDecal.position.set(0, chassisY + bodyH * 0.5 + 0.085, bodyL * 0.31);
    hoodDecal.rotation.x = -Math.PI / 2 + 0.05;

    group.add(decalL, decalR, hoodDecal);
  }

  // Front Grille & License Plate
  const grille = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.56, bodyH * 0.45, 0.08), secondaryMat);
  grille.position.set(0, chassisY - 0.05, bodyL * 0.5 + 0.02);
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.16, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 }),
  );
  plate.position.set(0, chassisY - 0.16, -bodyL * 0.5 - 0.03);
  group.add(grille, plate);

  // Interior cabin headrests + dash silhouette + antenna & door handles
  const seatL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.14), secondaryMat);
  seatL.position.set(-cabinW * 0.24, chassisY + bodyH * 0.45, cabin.position.z - 0.15);
  const seatR = seatL.clone();
  seatR.position.x = cabinW * 0.24;
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.38, 6), chromeMat);
  antenna.position.set(-cabinW * 0.32, cabin.position.y + cabinH * 0.5 + 0.18, cabin.position.z - cabinL * 0.38);
  antenna.rotation.x = -0.25;
  const handleL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.18), chromeMat);
  handleL.position.set(-bodyW * 0.5 - 0.02, chassisY + 0.12, 0.18);
  const handleR = handleL.clone();
  handleR.position.x = bodyW * 0.5 + 0.02;
  group.add(seatL, seatR, antenna, handleL, handleR);

  // Side Mirrors
  const mirrorL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.14), bodyMat);
  mirrorL.position.set(-bodyW * 0.54, chassisY + bodyH * 0.5 + 0.1, cabin.position.z + cabinL * 0.35);
  const mirrorR = mirrorL.clone();
  mirrorR.position.x = bodyW * 0.54;
  group.add(mirrorL, mirrorR);

  // Windshields & Side Glass
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.88, cabinH * 0.78, 0.08), glassMat);
  frontGlass.position.set(0, cabin.position.y + 0.02, cabin.position.z + cabinL * 0.5 + 0.01);
  frontGlass.rotation.x = -0.32;
  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.88, cabinH * 0.78, 0.08), glassMat);
  rearGlass.position.set(0, cabin.position.y + 0.02, cabin.position.z - cabinL * 0.5 - 0.01);
  rearGlass.rotation.x = 0.28;
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(cabinW + 0.03, cabinH * 0.65, cabinL * 0.78), glassMat);
  sideGlass.position.copy(cabin.position);
  group.add(frontGlass, rearGlass, sideGlass);

  // Bumpers & Dual Exhausts
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.06, 0.2, 0.16), chromeMat);
  frontBumper.position.set(0, chassisY - bodyH * 0.28, bodyL * 0.5 + 0.05);
  const rearBumper = frontBumper.clone();
  rearBumper.position.z = -bodyL * 0.5 - 0.05;
  const exL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 6), chromeMat);
  exL.rotation.x = Math.PI / 2;
  exL.position.set(-0.55, chassisY - bodyH * 0.35, -bodyL * 0.5 - 0.08);
  const exR = exL.clone();
  exR.position.x = 0.55;
  group.add(frontBumper, rearBumper, exL, exR);

  // Headlights & Taillights
  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.08), headlights);
  hlL.position.set(-bodyW * 0.34, chassisY + 0.04, bodyL * 0.5 + 0.02);
  const hlR = hlL.clone();
  hlR.position.x = bodyW * 0.34;
  const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.15, 0.08), taillights);
  tlL.position.set(-bodyW * 0.34, chassisY + 0.06, -bodyL * 0.5 - 0.02);
  const tlR = tlL.clone();
  tlR.position.x = bodyW * 0.34;
  group.add(hlL, hlR, tlL, tlR);

  let sirenRed: THREE.MeshStandardMaterial | undefined;
  let sirenBlue: THREE.MeshStandardMaterial | undefined;

  if (isSports) {
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.14), secondaryMat);
    pL.position.set(-0.66, chassisY + bodyH * 0.5 + 0.13, -bodyL * 0.44);
    const pR = pL.clone();
    pR.position.x = 0.66;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.94, 0.06, 0.36), bodyMat);
    wing.position.set(0, chassisY + bodyH * 0.5 + 0.27, -bodyL * 0.45);
    group.add(pL, pR, wing);
  } else if (isMuscle) {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.16, 0.95), chromeMat);
    scoop.position.set(0, chassisY + bodyH * 0.5 + 0.09, 1.12);
    group.add(scoop);
  } else if (kind === 'taxi') {
    const signMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.34), signMat);
    sign.position.set(0, cabin.position.y + cabinH * 0.5 + 0.11, 0.1);
    group.add(sign);
  } else if (kind === 'police') {
    sirenRed = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    sirenBlue = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x3b82f6,
      emissiveIntensity: 0.2,
      roughness: 0.2,
    });
    const barCenter = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.28), secondaryMat);
    barCenter.position.set(0, cabin.position.y + cabinH * 0.5 + 0.08, 0);
    const barR = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.28), sirenRed);
    barR.position.set(-0.38, barCenter.position.y, 0);
    const barB = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.28), sirenBlue);
    barB.position.set(0.38, barCenter.position.y, 0);
    const pushBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.4, 0.2), secondaryMat);
    pushBar.position.set(0, chassisY - 0.04, bodyL * 0.5 + 0.14);
    group.add(barCenter, barR, barB, pushBar);
  } else if (isSuv) {
    const rackL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, cabinL * 0.85), secondaryMat);
    rackL.position.set(-cabinW * 0.4, cabin.position.y + cabinH * 0.5 + 0.05, cabin.position.z);
    const rackR = rackL.clone();
    rackR.position.x = cabinW * 0.4;
    const spare = makeWheel(0.36, 0.22, pool);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, chassisY + 0.18, -bodyL * 0.5 - 0.14);
    group.add(rackL, rackR, spare);
  }

  // Wheels
  const wheelR = isSuv ? 0.44 : 0.36;
  const wheelW = isSuv ? 0.3 : 0.25;
  const wheelX = bodyW * 0.5 + 0.02;
  const frontZ = bodyL * 0.32;
  const rearZ = -bodyL * 0.32;

  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];

  [
    { x: -wheelX, z: frontZ, front: true },
    { x: wheelX, z: frontZ, front: true },
    { x: -wheelX, z: rearZ, front: false },
    { x: wheelX, z: rearZ, front: false },
  ].forEach((pos) => {
    const pivot = new THREE.Group();
    pivot.position.set(pos.x, wheelR, pos.z);
    const w = makeWheel(wheelR, wheelW, pool);
    pivot.add(w);
    group.add(pivot);
    wheels.push(w);
    if (pos.front) frontSteerPivots.push(pivot);
  });

  const driverMount = new THREE.Group();
  driverMount.position.set(cabinW * 0.24, chassisY - 0.56, cabin.position.z + 0.05);
  const passengerMount = new THREE.Group();
  passengerMount.position.set(-cabinW * 0.24, chassisY - 0.56, cabin.position.z + 0.05);
  group.add(driverMount, passengerMount);

  // Steering wheel. The cars were built without one, so a driver's hands had
  // nothing to grip. Its place is measured off the driving clip, not invented:
  // the clip's palms sit 0.29 m apart, 0.84 m above the car's floor plane and
  // 0.53 m ahead of its centre, so the rim is centred between them and its
  // radius matches that 0.29 m grip.
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(
    driverMount.position.x,
    chassisY + (isSuv ? 0.34 : 0.28),
    cabin.position.z + (isSuv ? 0.69 : 0.63),
  );
  steeringWheel.rotation.x = -0.36;
  const steeringSpin = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x2c313a, roughness: 0.5, metalness: 0.1 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.019, 8, 24), rimMat);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.06, 10), rimMat);
  hub.rotation.x = Math.PI / 2;
  steeringSpin.add(rim, hub);
  [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach((a) => {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.17, 0.018), rimMat);
    spoke.position.set(Math.sin(a) * 0.072, Math.cos(a) * 0.072, 0);
    spoke.rotation.z = -a;
    steeringSpin.add(spoke);
  });
  steeringWheel.add(steeringSpin);
  group.add(steeringWheel);

  group.add(createContactShadow(bodyW * 0.65, bodyL * 0.56, pool));
  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    taillights,
    bodyMat,
    sirenRed,
    sirenBlue,
    driverMount,
    passengerMount,
    steeringWheel,
    steeringSpin,
  };
}

export function createCharacterMesh(cfg: {
  jacket: number;
  shirt: number;
  pants: number;
  skin: number;
  hair: number;
  sunglasses?: boolean;
  isPolice?: boolean;
  isHostile?: boolean;
  beard?: boolean;
  hat?: 'cap' | 'hardhat' | 'beret' | 'none';
  vest?: boolean;
  tie?: boolean;
  scale?: number;
  castShadow?: boolean;
}): CharacterRig {
  const group = new THREE.Group();
  if (cfg.scale && cfg.scale !== 1) {
    group.scale.setScalar(cfg.scale);
  }
  const useShadow = cfg.castShadow ?? false;

  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skin, roughness: 0.62 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: cfg.jacket, roughness: 0.52, metalness: 0.08 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: cfg.shirt, roughness: 0.68 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: cfg.pants, roughness: 0.78 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
  const shoeSoleMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ color: cfg.hair, roughness: 0.82 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.85 });

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.22, 0.22, 10), pantsMat);
  pelvis.position.y = 0.88;
  group.add(pelvis);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.21, 0.56, 10), jacketMat);
  torso.scale.set(1.14, 1, 0.66);
  torso.position.y = 1.24;
  torso.castShadow = useShadow;
  group.add(torso);

  // Collar lapels, shirt front & belt buckle for realistic silhouette
  const chestV = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.46, 0.28), shirtMat);
  chestV.position.set(0, 1.25, 0.045);
  const collarL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.14), jacketMat);
  collarL.position.set(-0.1, 1.48, 0.11);
  collarL.rotation.z = -0.25;
  const collarR = collarL.clone();
  collarR.position.x = 0.1;
  collarR.rotation.z = 0.25;
  const pocketBadge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.03), silverMat);
  pocketBadge.position.set(-0.14, 1.33, 0.175);
  group.add(chestV, collarL, collarR, pocketBadge);

  if (cfg.tie) {
    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.32, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 }),
    );
    tie.position.set(0, 1.24, 0.19);
    group.add(tie);
  }
  if (cfg.vest) {
    const vestMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xeab308,
      emissiveIntensity: 0.25,
      roughness: 0.5,
    });
    const vestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.44, 0.31), vestMat);
    vestMesh.position.set(0, 1.24, 0);
    group.add(vestMesh);
  }

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.06, 10), shoeSoleMat);
  belt.scale.set(1.08, 1, 0.68);
  belt.position.y = 0.96;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.04), silverMat);
  buckle.position.set(0, 0.96, 0.16);
  group.add(belt, buckle);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.14, 8), skinMat);
  neck.position.y = 1.56;
  group.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 1.72, 0);
  // A face is read at a metre in these shops, so the head is built to be read
  // there: a shade under the skin tone breaks up a flat ball, the eyes sit on
  // the surface instead of being buried in it, and the brow and nose stand off
  // far enough to cast their own shadow.
  const skinShade = new THREE.Color(cfg.skin).multiplyScalar(0.86);
  const skinShadeMat = new THREE.MeshStandardMaterial({ color: skinShade, roughness: 0.66 });
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.175, 12, 10), skinMat);
  skull.scale.set(0.92, 1.08, 0.96);
  skull.castShadow = useShadow;

  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.095, 0.14, 8), skinShadeMat);
  jaw.position.set(0, -0.09, 0.02);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.072, 0.058), skinMat);
  nose.position.set(0, -0.005, 0.163);
  nose.castShadow = useShadow;
  // The shadow the nose throws on the lip, as its own thin shape: cheap, and it
  // is what stops the middle of the face reading as one flat panel.
  const earL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 6), skinShadeMat);
  earL.position.set(-0.158, -0.002, 0);
  const earR = earL.clone();
  earR.position.x = 0.158;

  // Brow ridge, then the hair line above it. The ridge is skin, not hair, so it
  // carries a shadow over the eye instead of painting a black bar on the face.
  const browRidgeL = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.018, 0.03), skinShadeMat);
  browRidgeL.position.set(-0.058, 0.055, 0.152);
  const browRidgeR = browRidgeL.clone();
  browRidgeR.position.x = 0.058;
  const browL = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.013, 0.02), hairMat);
  browL.position.set(-0.058, 0.069, 0.156);
  const browR = browL.clone();
  browR.position.x = 0.058;
  const mouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.058, 0.009, 0.018),
    new THREE.MeshStandardMaterial({ color: 0x4a1d14, roughness: 0.72 }),
  );
  // In front of the jaw and clear of the beard's top edge: the first version sat
  // behind the beard, so a bearded man read as a mask with no mouth at all.
  mouth.position.set(0, -0.064, 0.164);
  const lowerLip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.01, 0.012), skinShadeMat);
  lowerLip.position.set(0, -0.078, 0.161);

  head.add(skull, jaw, nose, earL, earR, browRidgeL, browRidgeR, browL, browR, mouth, lowerLip);

  if (cfg.isPolice) {
    const capMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 });
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 0.1, 10), capMat);
    capTop.position.set(0, 0.14, 0);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.14), shoeSoleMat);
    visor.position.set(0, 0.1, 0.16);
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.03), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8 }));
    badge.position.set(0, 0.15, 0.18);
    head.add(capTop, visor, badge);
  } else {
    // Two pieces, not one cap over the whole ball: the old single cap ran 104
    // degrees down every side, so it covered the eyes and the face read as a
    // black head with two white dots poking through it.
    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.181, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), hairMat);
    hairTop.position.set(0, 0.035, -0.006);
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.178, 10, 8, Math.PI, Math.PI, 0, Math.PI * 0.66), hairMat);
    hairBack.position.set(0, 0.012, -0.004);
    head.add(hairTop, hairBack);
    if (cfg.hat === 'hardhat') {
      const hardMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.3 });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.195, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), hardMat);
      dome.position.set(0, 0.05, 0);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.025, 10), hardMat);
      brim.position.set(0, 0.06, 0.03);
      head.add(dome, brim);
    } else if (cfg.hat === 'cap') {
      const capMat = new THREE.MeshStandardMaterial({ color: cfg.jacket, roughness: 0.55 });
      const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), capMat);
      capDome.position.set(0, 0.05, 0);
      const peak = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.14), capMat);
      peak.position.set(0, 0.06, 0.16);
      head.add(capDome, peak);
    } else if (cfg.hat === 'beret') {
      const beretMat = new THREE.MeshStandardMaterial({ color: 0xbe185d, roughness: 0.65 });
      const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.07, 10), beretMat);
      beret.position.set(0.03, 0.14, -0.01);
      beret.rotation.z = -0.18;
      head.add(beret);
    }
  }

  if (cfg.sunglasses) {
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.12, metalness: 0.85 });
    const lensL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.04), shadeMat);
    lensL.position.set(-0.06, 0.03, 0.16);
    const lensR = lensL.clone();
    lensR.position.x = 0.06;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.03), shadeMat);
    bridge.position.set(0, 0.04, 0.165);
    head.add(lensL, lensR, bridge);
  } else {
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf6f1e7, roughness: 0.32 });
    const irisMat = new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.25 });
    const scL = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), scleraMat);
    scL.scale.set(1, 0.82, 0.52);
    scL.position.set(-0.057, 0.022, 0.146);
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.011, 7, 6), irisMat);
    eyeL.scale.set(1, 1, 0.6);
    eyeL.position.set(-0.057, 0.021, 0.156);
    const scR = scL.clone();
    scR.position.x = 0.057;
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.057;
    // An upper lid over each eye: the line that turns two dots into a look.
    const lidL = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.013, 0.03), skinShadeMat);
    lidL.position.set(-0.057, 0.04, 0.148);
    lidL.rotation.z = -0.09;
    const lidR = lidL.clone();
    lidR.position.x = 0.057;
    lidR.rotation.z = 0.09;
    head.add(scL, scR, eyeL, eyeR, lidL, lidR);
  }

  if (cfg.isHostile) {
    const bandana = new THREE.Mesh(
      new THREE.CylinderGeometry(0.155, 0.14, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 }),
    );
    bandana.position.set(0, -0.07, 0.02);
    head.add(bandana);
  } else if (cfg.beard) {
    const beardMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.116, 0.086, 0.062, 8), hairMat);
    beardMesh.position.set(0, -0.128, 0.03);
    // A moustache over the lip, so the beard reads as hair on a face rather
    // than as a band across the mouth.
    const tache = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.02, 0.026), hairMat);
    tache.position.set(0, -0.05, 0.158);
    head.add(beardMesh, tache);
  }
  group.add(head);

  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.31, 1.46, 0);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.28, 8), jacketMat);
    upper.position.y = -0.14;
    upper.castShadow = useShadow;

    const forearmPivot = new THREE.Group();
    forearmPivot.position.y = -0.28;
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.048, 0.25, 8), jacketMat);
    forearm.position.y = -0.125;

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), skinMat);
    hand.position.y = -0.27;

    if (side === -1) {
      const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.03, 8), silverMat);
      watch.position.y = -0.22;
      forearmPivot.add(watch);
    }

    forearmPivot.add(forearm, hand);
    shoulder.add(upper, forearmPivot);
    group.add(shoulder);
    return { shoulder, forearmPivot };
  };

  const armL = makeArm(-1);
  const armR = makeArm(1);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.27, 0.04);
  armR.forearmPivot.add(weaponMount);

  const weaponMeshes: Record<WeaponId, THREE.Group> = {
    melee: createWeaponMesh('melee'),
    pistol: createWeaponMesh('pistol'),
    smg: createWeaponMesh('smg'),
    shotgun: createWeaponMesh('shotgun'),
    rifle: createWeaponMesh('rifle'),
    rpg: createWeaponMesh('rpg'),
  };
  (Object.keys(weaponMeshes) as WeaponId[]).forEach((wid) => {
    weaponMeshes[wid].visible = false;
    weaponMount.add(weaponMeshes[wid]);
  });

  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.12, 0.84, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.08, 0.38, 8), pantsMat);
    thigh.position.y = -0.19;
    thigh.castShadow = useShadow;

    const knee = new THREE.Group();
    knee.position.y = -0.38;

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.065, 0.36, 8), pantsMat);
    shin.position.y = -0.18;

    const sneaker = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.26), shoeMat);
    sneaker.position.set(0, -0.4, 0.04);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.035, 0.27), shoeSoleMat);
    sole.position.set(0, -0.44, 0.04);

    knee.add(shin, sneaker, sole);
    hip.add(thigh, knee);
    group.add(hip);
    return { hip, knee };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return {
    group,
    leftArm: armL.shoulder,
    rightArm: armR.shoulder,
    leftForearm: armL.forearmPivot,
    rightForearm: armR.forearmPivot,
    leftLeg: legL.hip,
    rightLeg: legR.hip,
    leftKnee: legL.knee,
    rightKnee: legR.knee,
    head,
    weaponMount,
    weaponMeshes,
  };
}

/**
 * LOD House Builder:
 * Level 0 (<68m): Full villa with roof, door, porch, garage, glowing windows, garden hedge
 * Level 1 (68m-155m): Lightweight 2-mesh box + hip roof proxy
 * Level 2 (>155m): Culled empty Group
 */
export function createHouseLOD(
  wallTex: THREE.CanvasTexture,
  roofTex: THREE.CanvasTexture,
  tintColor: number,
  twoStory = true,
  pool?: ModelAssetPool,
): THREE.LOD {
  const lod = new THREE.LOD();
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, color: tintColor, roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.65 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: FOLIAGE.hedge, roughness: 0.88 });
  if (pool) {
    pool.trackMat(wallMat);
    pool.trackMat(roofMat);
    pool.trackMat(trimMat);
    pool.trackMat(doorMat);
    pool.trackMat(winMat);
    pool.trackMat(hedgeMat);
  }

  const w = 11.5;
  const d = 10.0;
  const h = twoStory ? 6.6 : 4.0;
  const bodyGeo = new THREE.BoxGeometry(w, h, d);
  const roofGeo = new THREE.ConeGeometry(8.6, 2.8, 4);
  if (pool) {
    pool.trackGeo(bodyGeo);
    pool.trackGeo(roofGeo);
  }

  // LOD 0: High Detail
  const high = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, wallMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  high.add(body);

  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = h + 1.4;
  high.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.18), doorMat);
  door.position.set(-1.5, 1.2, d / 2 + 0.05);
  const porch = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 1.8), trimMat);
  porch.position.set(-1.5, 2.7, d / 2 + 0.8);
  high.add(door, porch);

  const garage = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.5, 0.16), trimMat);
  garage.position.set(2.8, 1.25, d / 2 + 0.06);
  high.add(garage);

  [-3.8, 0.5].forEach((wx) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 0.15), winMat);
    win.position.set(wx, 1.7, d / 2 + 0.06);
    high.add(win);
    if (twoStory) {
      const win2 = win.clone();
      win2.position.y = 4.6;
      high.add(win2);
    }
  });
  const hedgeL = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.8, 0.7), hedgeMat);
  hedgeL.position.set(-3.8, 0.4, d / 2 + 1.4);
  high.add(hedgeL);

  // LOD 1: Low Detail Proxy
  const med = new THREE.Group();
  const mBody = new THREE.Mesh(bodyGeo, wallMat);
  mBody.position.y = h / 2;
  const mRoof = new THREE.Mesh(roofGeo, roofMat);
  mRoof.rotation.y = Math.PI / 4;
  mRoof.position.y = h + 1.4;
  med.add(mBody, mRoof);

  lod.addLevel(high, 0);
  lod.addLevel(med, 68);
  // The last level used to be an empty Group at 155 m, which does not coarsen a
  // house - it deletes it. A player thirty metres inland was standing in front
  // of a row of houses that had stopped existing: no coarse stand-in, no
  // silhouette, nothing, and the field they walked into was the city they had
  // just left. The coarsest level now carries the house to the far plane.
  lod.addLevel(med, 520);
  return lod;
}

export function createTrafficLight(pool: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const metal = pool.darkMetalMat;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 4.8, 6), metal);
  pole.position.y = 2.4;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.12), metal);
  arm.position.set(1.1, 4.7, 0);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.9, 0.3), metal);
  box.position.set(2.1, 4.5, 0);

  const red = new THREE.Mesh(pool.sphere8Geo, pool.trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
  red.position.set(2.1, 4.76, 0.15);
  const amber = new THREE.Mesh(pool.sphere8Geo, pool.trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b })));
  amber.position.set(2.1, 4.5, 0.15);
  const green = new THREE.Mesh(pool.sphere8Geo, pool.trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e })));
  green.position.set(2.1, 4.24, 0.15);

  g.add(pole, arm, box, red, amber, green);
  return g;
}

/**
 * Giant Roadside / Rooftop Billboard synchronized cleanly to BrandAssetSlot aspect ratio.
 */
export function createAspectBillboard(
  slot: BrandAssetSlot,
  displayHeight = 3.8,
  pool?: ModelAssetPool,
  withPoles = true,
): THREE.Group {
  const g = new THREE.Group();
  const frameMat = pool?.billboardFrameMat ?? new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.8 });
  const trimMat = pool?.chromeMat ?? new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.85 });
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const cy = withPoles ? 6.4 : displayHeight / 2 + 0.3;

  const frame = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.36), frameMat);
  frame.position.y = cy;
  frame.scale.set(displayHeight * slot.aspect + 0.56, displayHeight + 0.52, 1);

  // Subtle metallic outer border trim + bottom catwalk & floodlights
  const outerBorder = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.26), trimMat);
  outerBorder.position.y = cy;
  outerBorder.scale.set(displayHeight * slot.aspect + 0.66, displayHeight + 0.62, 1);

  const catwalk = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 0.9), frameMat);
  catwalk.position.set(0, cy - displayHeight / 2 - 0.3, 0.32);
  catwalk.scale.x = displayHeight * slot.aspect + 0.5;

  const lightArm1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.35), ledMat);
  lightArm1.position.set(-1.3, cy - displayHeight / 2 - 0.22, 0.65);
  const lightArm2 = lightArm1.clone();
  lightArm2.position.x = 1.3;

  const face = createAspectTexturedPlane(slot, displayHeight);
  face.position.set(0, cy, 0.21);

  const faceBack = createAspectTexturedPlane(slot, displayHeight);
  faceBack.rotation.y = Math.PI;
  faceBack.position.set(0, cy, -0.21);

  slot.onAspectReady.push((actualAspect) => {
    frame.scale.x = displayHeight * actualAspect + 0.56;
    outerBorder.scale.x = displayHeight * actualAspect + 0.66;
    catwalk.scale.x = displayHeight * actualAspect + 0.5;
  });

  if (withPoles) {
    const pGeo = new THREE.CylinderGeometry(0.2, 0.25, cy - displayHeight / 2, 8);
    const p1 = new THREE.Mesh(pGeo, frameMat);
    p1.position.set(-2.2, (cy - displayHeight / 2) / 2, 0);
    const p2 = p1.clone();
    p2.position.x = 2.2;
    const crossBrace = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.2, 0.2), trimMat);
    crossBrace.position.set(0, (cy - displayHeight / 2) * 0.55, 0);
    g.add(p1, p2, crossBrace);
  }

  g.add(outerBorder, frame, catwalk, lightArm1, lightArm2, face, faceBack);
  return g;
}

/**
 * Framed Street Poster / Wall Banner with metallic bezel, corner caps & top lightbox strip.
 */
export function createWallBanner(slot: BrandAssetSlot, targetHeight: number, doubleSided = false): THREE.Group {
  const g = new THREE.Group();
  const darkFrameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.42, metalness: 0.65 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.8 });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.12), darkFrameMat);
  frame.scale.set(targetHeight * slot.aspect + 0.24, targetHeight + 0.24, 1);

  const outerRim = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.08), trimMat);
  outerRim.scale.set(targetHeight * slot.aspect + 0.34, targetHeight + 0.34, 1);

  const topLampBar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.09, 0.22), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
  topLampBar.scale.x = Math.max(0.6, targetHeight * slot.aspect * 0.72);
  topLampBar.position.set(0, targetHeight / 2 + 0.14, 0.12);

  const front = createAspectTexturedPlane(slot, targetHeight, { polygonOffset: true });
  front.position.z = 0.075;
  g.add(outerRim, frame, topLampBar, front);

  if (doubleSided) {
    const back = createAspectTexturedPlane(slot, targetHeight, { polygonOffset: true });
    back.rotation.y = Math.PI;
    back.position.z = -0.075;
    g.add(back);
  }

  slot.onAspectReady.push((actualAspect) => {
    frame.scale.x = targetHeight * actualAspect + 0.24;
    outerRim.scale.x = targetHeight * actualAspect + 0.34;
    topLampBar.scale.x = Math.max(0.6, targetHeight * actualAspect * 0.72);
  });

  return g;
}

/**
 * Festive Street Banner Arch (e.g. عيد.png & festive street sign) spanning boulevard walkways.
 */
export function createStreetFestiveBanner(slot: BrandAssetSlot, widthSpan = 9.5, bannerHeight = 2.6, pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const poleMat = pool?.chromeMat ?? new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.25 });
  const poleH = 6.2;
  const pGeo = new THREE.CylinderGeometry(0.1, 0.13, poleH, 6);
  const pL = new THREE.Mesh(pGeo, poleMat);
  pL.position.set(-widthSpan / 2, poleH / 2, 0);
  const pR = new THREE.Mesh(pGeo, poleMat);
  pR.position.set(widthSpan / 2, poleH / 2, 0);

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, widthSpan + 0.3, 6), poleMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = poleH - 0.15;

  const face = createAspectTexturedPlane(slot, bannerHeight, { doubleSided: true });
  face.position.set(0, poleH - bannerHeight * 0.5 - 0.2, 0);

  g.add(pL, pR, bar, face);
  return g;
}

/**
 * Animated Waving Egyptian Flag Pole (GPU Vertex Shader on MeshStandardMaterial -> 0% CPU cost).
 */
export function createEgyptFlagPole(
  flagTex: THREE.CanvasTexture,
  scale = 1,
  flagUniformsOut: Array<{ value: number }>,
  pool?: ModelAssetPool,
): THREE.Group {
  const g = new THREE.Group();
  const poleMat = pool?.chromeMat ?? new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.9 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.22, metalness: 0.88 });
  const baseMat = pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });

  const poleH = 8.6;
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.45, 8), baseMat);
  plinth.position.y = 0.225;

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, poleH, 8), poleMat);
  pole.position.y = poleH / 2;

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), goldMat);
  finial.position.y = poleH + 0.1;

  // Subdivided flag fabric anchored at x = 0 (uv.x = 0)
  const flagW = 3.3;
  const flagH = 2.15;
  const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 12, 4);
  flagGeo.translate(flagW / 2 + 0.08, 0, 0);

  const timeUniform = { value: 0 };
  flagUniformsOut.push(timeUniform);

  const flagMat = new THREE.MeshStandardMaterial({
    map: flagTex,
    roughness: 0.65,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  flagMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlagTime = timeUniform;
    shader.vertexShader = 'uniform float uFlagTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float pinWeight = clamp(uv.x, 0.0, 1.0);
      float wave = sin(uv.x * 7.5 - uFlagTime * 4.6) * 0.22 + cos(uv.y * 4.0 - uFlagTime * 3.0) * 0.06;
      transformed.z += wave * pinWeight;
      transformed.y += sin(uv.x * 5.0 - uFlagTime * 3.8) * 0.08 * pinWeight;
      `,
    );
  };

  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(0, poleH - flagH / 2 - 0.25, 0);

  g.add(plinth, pole, finial, flagMesh);
  g.scale.setScalar(scale);
  return g;
}

export function createCafeSet(umbrellaColor: number): THREE.Group {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.3 });
  const tableMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const umbMat = new THREE.MeshStandardMaterial({ color: umbrellaColor, roughness: 0.65, side: THREE.DoubleSide });

  // A bistro table has to stand on something. The old set was a disc at knee
  // height on a hair-thin pole, which read as a table top floating in the air
  // with a separate umbrella hovering above it.
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.06, 12), poleMat);
  base.position.y = 0.03;
  base.castShadow = true;
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.76, 8), poleMat);
  pedestal.position.y = 0.38;
  pedestal.castShadow = true;
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.08, 10), tableMat);
  table.position.y = 0.78;
  table.castShadow = true;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.7, 6), poleMat);
  shaft.position.y = 1.62;
  const umb = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.65, 7), umbMat);
  umb.position.y = 2.4;
  g.add(base, pedestal, table, shaft, umb);
  return g;
}

/**
 * LOD Palm Tree:
 * 0-52m: 5 trunk segs + 7 fronds
 * 52-130m: 2-mesh simplified palm
 * 130m+: hidden
 */
export function createPalmTreeLOD(scale = 1, pool?: ModelAssetPool): THREE.LOD {
  const lod = new THREE.LOD();
  const trunkMat = pool?.trunkMat ?? new THREE.MeshStandardMaterial({ color: 0x78553a, roughness: 0.9 });
  const leafMat = pool?.palmLeafMat ?? new THREE.MeshStandardMaterial({ color: FOLIAGE.palm, roughness: 0.65, side: THREE.DoubleSide });

  const high = new THREE.Group();
  const segs = 5;
  let y = 0;
  let leanX = 0;
  for (let i = 0; i < segs; i++) {
    const rBottom = 0.26 - i * 0.025;
    const rTop = 0.23 - i * 0.025;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, 1.35, 6), trunkMat);
    seg.position.set(leanX, y + 0.65, 0);
    seg.rotation.z = -0.05 * i;
    high.add(seg);
    y += 1.25;
    leanX += 0.11 * i;
  }

  const frondCount = 9;
  for (let i = 0; i < frondCount; i++) {
    const angle = (i / frondCount) * Math.PI * 2;
    const frondPivot = new THREE.Group();
    frondPivot.position.set(leanX, y, 0);
    frondPivot.rotation.y = angle;
    // Alternate fronds point up and droop, which reads as volume from any angle.
    const droop = i % 2 === 0 ? 0.6 : 0.72;
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.9 - (i % 3) * 0.25, 5), leafMat);
    frond.rotation.x = Math.PI * droop;
    frond.position.set(0, -0.15 + (i % 2) * 0.22, 1.3);
    frond.scale.set(1, 1, 0.22);
    frondPivot.add(frond);
    high.add(frondPivot);
  }
  // A second, lighter layer of fronds for depth.
  const lightLeafMat = pool?.palmLeafLightMat ?? leafMat;
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.4;
    const frondPivot = new THREE.Group();
    frondPivot.position.set(leanX, y + 0.18, 0);
    frondPivot.rotation.y = angle;
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.3, 5), lightLeafMat);
    frond.rotation.x = Math.PI * 0.52;
    frond.position.set(0, 0, 1.05);
    frond.scale.set(1, 1, 0.2);
    frondPivot.add(frond);
    high.add(frondPivot);
  }

  const med = new THREE.Group();
  const mTrunk = new THREE.Mesh(pool?.palmLowTrunkGeo ?? new THREE.CylinderGeometry(0.18, 0.28, 6.2, 6), trunkMat);
  mTrunk.position.y = 3.1;
  const mCrown = new THREE.Mesh(pool?.palmLowCrownGeo ?? new THREE.ConeGeometry(2.1, 1.8, 6), leafMat);
  mCrown.position.y = 6.2;
  med.add(mTrunk, mCrown);

  high.add(createContactShadow(1.5 * scale, 1.5 * scale, pool));

  lod.addLevel(high, 0);
  lod.addLevel(med, 52);
  lod.addLevel(new THREE.Group(), 132);
  lod.scale.setScalar(scale);
  return lod;
}

/**
 * LOD Park Tree:
 * 0-52m: trunk + 2 dodecahedrons
 * 52-130m: low-poly 1-sphere canopy
 * 130m+: hidden
 */
export function createParkTreeLOD(scale = 1, pool?: ModelAssetPool): THREE.LOD {
  const lod = new THREE.LOD();
  const trunkMat = pool?.trunkMat ?? new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
  const canopyMat = pool?.canopyMat ?? new THREE.MeshStandardMaterial({ color: FOLIAGE.canopy, roughness: 0.78 });

  const high = new THREE.Group();
  const trunk = new THREE.Mesh(pool?.parkTrunkGeo ?? new THREE.CylinderGeometry(0.24, 0.34, 2.4, 6), trunkMat);
  trunk.position.y = 1.2;
  high.add(trunk);
  // Canopy built from overlapping lobes so the silhouette is leafy rather than
  // one faceted ball. Two greens alternate for depth.
  const leafLight = pool?.palmLeafLightMat ?? canopyMat;
  const lobes: [number, number, number, number, boolean][] = [
    [0, 3.25, 0, 1.35, false],
    [0.85, 3.5, 0.35, 1.05, true],
    [-0.8, 3.45, 0.3, 1.0, true],
    [0.25, 3.45, -0.85, 1.0, false],
    [-0.35, 3.9, 0.5, 0.85, true],
    [0.55, 3.95, -0.35, 0.8, false],
  ];
  lobes.forEach(([x, y, z, r, light]) => {
    const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), light ? leafLight : canopyMat);
    lobe.position.set(x, y, z);
    lobe.rotation.set(x * 0.6, y * 0.4, z * 0.5);
    high.add(lobe);
  });

  const med = new THREE.Group();
  const mTrunk = new THREE.Mesh(pool?.parkTrunkGeo ?? new THREE.CylinderGeometry(0.24, 0.34, 2.4, 6), trunkMat);
  mTrunk.position.y = 1.2;
  const mCanopy = new THREE.Mesh(pool?.parkCanopy1Geo ?? new THREE.DodecahedronGeometry(1.5, 0), canopyMat);
  mCanopy.position.y = 3.2;
  med.add(mTrunk, mCanopy);
  high.add(createContactShadow(1.7 * scale, 1.7 * scale, pool));

  lod.addLevel(high, 0);
  lod.addLevel(med, 52);
  lod.addLevel(new THREE.Group(), 132);
  lod.scale.setScalar(scale);
  return lod;
}

/**
 * LOD Street Lamp with optional Poster attached on the pole.
 */
export function createStreetLampLOD(
  pool: ModelAssetPool,
  posterSlot?: BrandAssetSlot,
): { lod: THREE.LOD; bulbMat: THREE.MeshStandardMaterial } {
  const lod = new THREE.LOD();
  const poleMat = pool.darkMetalMat;
  const bulbMat = pool.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    }),
  );

  const high = new THREE.Group();
  const base = new THREE.Mesh(pool.lampBaseGeo, poleMat);
  base.position.y = 0.3;
  const pole = new THREE.Mesh(pool.lampPoleGeo, poleMat);
  pole.position.y = 2.9;
  const arm = new THREE.Mesh(pool.lampArmGeo, poleMat);
  arm.position.set(0.55, 5.45, 0);
  const head = new THREE.Mesh(pool.lampHeadGeo, poleMat);
  head.position.set(1.1, 5.42, 0);
  const bulb = new THREE.Mesh(pool.lampBulbGeo, bulbMat);
  bulb.position.set(1.1, 5.34, 0);
  high.add(base, pole, arm, head, bulb);
  high.add(createContactShadow(0.85, 0.85, pool));

  if (posterSlot) {
    const poster = createWallBanner(posterSlot, 1.35, true);
    poster.position.set(0, 2.8, 0.14);
    high.add(poster);
  }

  const med = new THREE.Group();
  const mPole = new THREE.Mesh(pool.lampPoleGeo, poleMat);
  mPole.position.y = 2.9;
  med.add(mPole);

  lod.addLevel(high, 0);
  lod.addLevel(med, 55);
  lod.addLevel(new THREE.Group(), 125);
  return { lod, bulbMat };
}

export function createStuntRamp(): THREE.Group {
  const group = new THREE.Group();
  const rampMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.3 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.25,
    roughness: 0.5,
  });

  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(7.5, 0);
  shape.lineTo(7.5, 2.3);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: 5.5, bevelEnabled: false });
  geo.center();
  const wedge = new THREE.Mesh(geo, rampMat);
  wedge.rotation.y = -Math.PI / 2;
  wedge.position.y = 1.15;
  wedge.receiveShadow = true;

  const arrow = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 4.6), stripeMat);
  arrow.position.set(0, 1.28, 0.1);
  arrow.rotation.x = -0.3;

  group.add(wedge, arrow);
  return group;
}

export function createPickupMesh(kind: 'health' | 'armor' | 'cash' | 'wanted'): THREE.Group {
  const group = new THREE.Group();
  // Muted, and only lightly emissive. At full saturation with a strong emissive
  // the pickups read as UI icons lying on the grass rather than as objects in
  // the world: the green health cross was the most saturated thing in any frame.
  const colorMap = {
    health: 0x2f9155,
    armor: 0x3d76b8,
    cash: 0xd4ad3a,
    wanted: 0x8c56b8,
  };
  const mat = new THREE.MeshStandardMaterial({
    color: colorMap[kind],
    emissive: colorMap[kind],
    emissiveIntensity: 0.28,
    roughness: 0.35,
    metalness: 0.3,
  });

  if (kind === 'health') {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.0, 0.3), mat);
    const h = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.35, 0.3), mat);
    group.add(v, h);
  } else if (kind === 'cash') {
    const coin = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.22, 0.42), mat);
    group.add(coin);
  } else if (kind === 'armor') {
    const shield = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), mat);
    group.add(shield);
  } else {
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), mat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.07, 6, 16), mat);
    group.add(star, ring);
  }
  return group;
}

export function createRestaurantMesh(
  accentColor: number,
  labelText: string,
  shopLogoSlot?: BrandAssetSlot,
): THREE.Group {
  const g = new THREE.Group();
  // A shop wall is stucco, not slate: dark walls turned the whole row into
  // black blocks in daylight. Warm off-white, with the dark kept for trim.
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd9c7a7, roughness: 0.82 });
  const awningMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 0.75,
    roughness: 0.2,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.4, 6.5), wallMat);
  body.position.y = 2.2;
  body.castShadow = true;
  body.receiveShadow = true;

  const glass = new THREE.Mesh(new THREE.BoxGeometry(6.6, 2.2, 0.2), glassMat);
  glass.position.set(0, 1.4, 3.28);

  const awning = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.35, 2.2), awningMat);
  awning.position.set(0, 2.85, 4.1);
  awning.rotation.x = 0.22;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 22px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(labelText, 128, 40);
  const signTex = new THREE.CanvasTexture(c);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.3), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 3.8, 3.3);

  if (shopLogoSlot) {
    const logoLeft = createAspectTexturedPlane(shopLogoSlot, 1.4, { polygonOffset: true });
    logoLeft.position.set(-4.3, 2.4, 0);
    logoLeft.rotation.y = -Math.PI / 2;
    const logoRight = createAspectTexturedPlane(shopLogoSlot, 1.4, { polygonOffset: true });
    logoRight.position.set(4.3, 2.4, 0);
    logoRight.rotation.y = Math.PI / 2;
    g.add(logoLeft, logoRight);
  }

  const cafe1 = createCafeSet(accentColor);
  cafe1.position.set(-2.4, 0, 5.4);
  const cafe2 = createCafeSet(accentColor);
  cafe2.position.set(2.4, 0, 5.4);

  g.add(body, glass, awning, sign, cafe1, cafe2);
  return g;
}

export function createBreakableProp(kind: 'hydrant' | 'trash' | 'cone' | 'bench', pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'hydrant') {
    const red = pool?.redHydrantMat ?? new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.4 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.72, 8), red);
    body.position.y = 0.36;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), red);
    cap.position.y = 0.74;
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.48, 6), red);
    nozzle.rotation.z = Math.PI / 2;
    nozzle.position.y = 0.5;
    g.add(body, cap, nozzle);
  } else if (kind === 'trash') {
    const mat = pool?.trashMat ?? new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.65 });
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.9, 8), mat);
    bin.position.y = 0.45;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 8), mat);
    lid.position.y = 0.92;
    g.add(bin, lid);
  } else if (kind === 'cone') {
    const orange = pool?.coneOrangeMat ?? new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
    const white = pool?.coneWhiteMat ?? new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), orange);
    base.position.y = 0.03;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.62, 8), orange);
    cone.position.y = 0.34;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.14, 8), white);
    stripe.position.y = 0.34;
    g.add(base, cone, stripe);
  } else {
    const wood = pool?.woodMat ?? new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 });
    const iron = pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.55), wood);
    seat.position.y = 0.48;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 0.08), wood);
    back.position.set(0, 0.75, -0.24);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.5), iron);
    legL.position.set(-0.7, 0.24, 0);
    const legR = legL.clone();
    legR.position.x = 0.7;
    g.add(seat, back, legL, legR);
  }
  return g;
  g.add(createContactShadow(kind === 'bench' ? 1.1 : 0.62, kind === 'bench' ? 0.5 : 0.62, pool));
}

/**
 * The Counsellor's disc. Missions 10 and 11 both turn on a CD changing hands,
 * and there was nothing in the world to hand over: this is that object, at the
 * size a jewel case really is (142 mm square, 10 mm thick), so it sits in a
 * hand and on a desk without being scaled by the scene that uses it.
 *
 * It reads as a disc rather than a grey square because the tray is dark, the
 * disc is bright metal, and the lid over both is clear enough to see through.
 */
export function createCdCase(): THREE.Group {
  const g = new THREE.Group();
  const W = 0.142;
  const D = 0.125;
  const clear = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    roughness: 0.06,
    metalness: 0,
    transparent: true,
    opacity: 0.22,
  });
  const tray = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.55, metalness: 0.1 });
  const disc = new THREE.MeshStandardMaterial({ color: 0xcfd8e3, roughness: 0.12, metalness: 1 });
  const label = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 });

  // Bottom to top: the tray, the printed insert that shows behind the disc, the
  // disc, the hub it clips onto, and the clear lid over all of it. The insert
  // stays under the disc: a card over the top hides the one thing that makes a
  // CD a CD.
  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(W, 0.003, D), tray);
  backPlate.position.y = 0.0015;
  const card = new THREE.Mesh(new THREE.BoxGeometry(W - 0.010, 0.0012, D - 0.012), label);
  card.position.y = 0.0036;
  const band = new THREE.Mesh(new THREE.BoxGeometry(W - 0.010, 0.0016, 0.02), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 }));
  band.position.set(0, 0.0038, -0.026);
  const discMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.0012, 28), disc);
  discMesh.position.y = 0.0048;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.0018, 12), tray);
  hub.position.y = 0.0052;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(W, 0.004, D), clear);
  lid.position.y = 0.0105;
  // The spine: the one opaque edge, so the case has a top and a bottom.
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.012, D), tray);
  spine.position.set(-W / 2 + 0.003, 0.006, 0);
  g.add(backPlate, discMesh, hub, card, band, lid, spine);
  return g;
}

/**
 * The bag. Mission 8 is built around it - it stands on the pavement beside the
 * armoured van and ends the scene in Kimo's hand - and mission 12's briefcase
 * uses the same holdall. 62 x 32 x 30 cm, the size a cash holdall really is,
 * with the handles, the webbing and the lock that say it is worth carrying.
 */
export function createHeistBag(): THREE.Group {
  const g = new THREE.Group();
  const W = 0.62;
  const H = 0.30;
  const D = 0.32;
  const canvas = new THREE.MeshStandardMaterial({ color: 0x3f3a33, roughness: 0.88, metalness: 0.04 });
  const webbing = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.8, metalness: 0.05 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.85 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08d3c, roughness: 0.34, metalness: 0.7 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), canvas);
  body.position.y = H / 2;
  // The lid: a slightly wider slab, so the bag has a seam instead of one box.
  const lid = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.05, D + 0.02), canvas);
  lid.position.y = H + 0.015;
  // The zip along the lid, and the pull that hangs off it.
  const zip = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, 0.008, 0.014), steel);
  zip.position.set(0, H + 0.038, D / 2 - 0.045);
  const pull = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.003, 0.03), steel);
  pull.position.set(0.11, H + 0.036, D / 2 - 0.032);
  g.add(body, lid, zip, pull);

  // Two webbing bands down the body, the handles they carry, and the lock
  // between them.
  [-0.17, 0.17].forEach((x) => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.05, H, D + 0.008), webbing);
    band.position.set(x, H / 2, 0);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.011, 6, 14, Math.PI), webbing);
    handle.position.set(x, H + 0.05, 0);
    g.add(band, handle);
  });
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.016), brass);
  lock.position.set(0, H, D / 2 + 0.012);
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 6, 10, Math.PI), steel);
  shackle.position.set(0, H + 0.022, D / 2 + 0.012);
  // A stencilled panel on the front: the one bright thing on a dark bag.
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.09, 0.004), new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.75 }));
  panel.position.set(-0.03, H / 2 + 0.03, D / 2 + 0.003);
  g.add(lock, shackle, panel);
  return g;
}

export type InteriorKind = 'house' | 'armory' | 'tech' | 'cafe' | 'koshary' | 'police' | 'hospital' | 'market' | 'printworks' | 'grill';

// The police lobby is the one enterable interior whose walkable floor is not the
// whole building: two partitions at x = +-5.4 box the hall in. The layout and the
// reception counter both read these, so the desk cannot drift into the side rooms.
export const POLICE_PARTITION_X = 5.4;
export const POLICE_PARTITION_THICK = 0.35;
/** Clear floor between the police partitions' inner faces. */
export const POLICE_LOBBY_CLEAR_W = POLICE_PARTITION_X * 2 - POLICE_PARTITION_THICK;

// Walkable gap kept between each end of a counter and whatever bounds the room.
const COUNTER_END_GAP = 1.0;

/**
 * The hospital's suspended ceiling: a 5.6 m shell with a ward hung inside it.
 * Exported so the room's fit-out and the camera agree on one number.
 */
export const KTA_HOSPITAL_CEILING_Y = 3.05;

export interface EnterableInteriorResult {
  id: string;
  kind: InteriorKind;
  name: { en: string; ar: string };
  roleTitle: { en: string; ar: string };
  isSafehouse?: boolean;
  /**
   * A building the player can be inside that is not a shop: the print works has
   * no counter to walk up to, so entering it should set the indoor state without
   * telling him to pick something at a counter.
   */
  noWelcome?: boolean;
  group: THREE.Group;
  wallColliders: Array<{ x: number; z: number; w: number; d: number; h: number; isHouse?: boolean }>;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /**
   * How high the room actually is inside, which is not the height of its walls:
   * the hospital hangs a suspended ceiling under the shell, and the camera has
   * to stay under it or it looks at the top of the slab.
   */
  ceilingY?: number;
  /**
   * The walkable floor's height. A building with a mezzanine or a first floor
   * has more than one, and the camera's ceiling clamp has to ride up with the
   * player instead of holding him under the deck he is standing on.
   */
  floorY?: number;
  interactPoint: { x: number; z: number };
  doorSpot: { x: number; z: number };
  vendorRig?: CharacterRig;
  vendorBaseYaw?: number;
  options: ShopOption[];
}

export function createEnterableInteriorBuilding(cfg: {
  id: string;
  kind: InteriorKind;
  cx: number;
  cz: number;
  facing: 'south' | 'north';
  name: { en: string; ar: string };
  roleTitle: { en: string; ar: string };
  signTitleAr: string;
  signSubAr: string;
  accentColor: number;
  // Trim overrides the accent for the awning and the entrance mat. A hospital
  // does not have a red awning, and the awning is what the ward corridor looks
  // up at, so its trim is clinical grey while its sign stays red.
  trimColor?: number;
  accentHex: string;
  bgHex: string;
  wallColor: number;
  floorColor: number;
  options: ShopOption[];
  /**
   * Clear width of the open floor the counter stands on, in metres, when fixed
   * partitions narrow the room. Omit for a one-room interior: the counter then
   * takes 0.58 of the building width. Where it is given, the counter is capped
   * to it (minus a walkway at each end) so it can never run through a partition.
   */
  lobbyClearWidth?: number;
  /**
   * Where the counter stands, in interior-local z, and how wide it is. The
   * police lobby is planned to a concept and sets both; every other interior
   * leaves them out and keeps the default counter.
   */
  counterZ?: number;
  counterWidth?: number;
  /** Sideways offset of the counter's vendor rig, in metres. */
  vendorOffsetX?: number;
  /** Where the counter stands across the room, in interior-local x. */
  counterX?: number;
  /**
   * The counter top's stone. Every room's counter used to be painted in the
   * room's accent with a little emissive, which is why the café's came out hot
   * pink and the grill's bright orange: a bar lit like a sign, across the middle
   * of the room. Dark honed stone is the default now - the accent stays on the
   * awning and the fascia where it belongs - and a room can name its own.
   */
  counterTopColor?: number;
  /** How polished that stone is. Default 0.35, honed rather than glossy. */
  counterTopRoughness?: number;
  logoSlot?: BrandAssetSlot;
  interiorPosterSlot?: BrandAssetSlot;
  /**
   * Real sign artwork for the storefront board. Where it is given the board
   * carries the picture at the picture's own proportions; where it is not, the
   * code-drawn sign stays. The art arrives a shop at a time, so both paths live
   * side by side and a shop without art is unaffected.
   */
  signSlot?: BrandAssetSlot;
  /** The city's neon material list, so the sign face lights up at night. */
  nightMats?: THREE.MeshStandardMaterial[];
  pool?: ModelAssetPool;
}): EnterableInteriorResult {
  const g = new THREE.Group();
  const baseY = 0.22;
  const isPolice = cfg.kind === 'police';
  const isHospital = cfg.kind === 'hospital';
  const w = cfg.kind === 'house' ? 11.6 : isPolice ? 26.0 : isHospital ? 8.6 : 10.6;
  const d = cfg.kind === 'house' ? 9.6 : isPolice ? 22.0 : isHospital ? 11.2 : 8.8;
  const h = isPolice ? 6.2 : isHospital ? 5.6 : 4.6;
  const wallThick = 0.45;
  const doorW = isPolice ? 4.6 : isHospital ? 3.8 : 3.2;
  const dirZ = cfg.facing === 'south' ? 1 : -1;

  g.position.set(cfg.cx, baseY, cfg.cz);
  if (cfg.facing === 'north') {
    g.rotation.y = Math.PI;
  }

  const wallMat = new THREE.MeshStandardMaterial({ color: cfg.wallColor, roughness: 0.75 });
  const innerWallMat = new THREE.MeshStandardMaterial({
    // The hospital's walls are neutral cool grey and rough: at 0.8 roughness a
    // point light a few metres away put a hard white patch on them.
    color: cfg.kind === 'house' ? 0xe4d9c8 : cfg.kind === 'hospital' ? 0xc4cdd4 : cfg.kind === 'police' ? 0xcfc4ad : 0xe2e8f0,
    roughness: cfg.kind === 'hospital' ? 0.97 : 0.8,
  });
  const floorMat = new THREE.MeshStandardMaterial({ color: cfg.floorColor, roughness: 0.55 });
  const roofMat = new THREE.MeshStandardMaterial({
    color: cfg.kind === 'house' ? 0x9a3412 : cfg.kind === 'hospital' ? 0xf1f5f9 : cfg.kind === 'police' ? 0x3a332a : 0x1e293b,
    roughness: 0.7,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const woodMat = cfg.pool?.woodMat ?? new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.72 });
  const darkMat = cfg.pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.75 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: cfg.accentColor,
    emissive: cfg.accentColor,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });

  // Interior Floor & Ceiling Roof
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.12, d - 0.1), floorMat);
  floor.position.y = 0.06;
  floor.receiveShadow = true;
  g.add(floor);

  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.36, d + 0.5), roofMat);
  ceiling.position.y = h + 0.18;
  ceiling.castShadow = true;
  g.add(ceiling);

  if (cfg.kind === 'house') {
    const hipRoof = new THREE.Mesh(new THREE.ConeGeometry(8.5, 2.2, 4), roofMat);
    hipRoof.rotation.y = Math.PI / 4;
    hipRoof.position.y = h + 1.45;
    g.add(hipRoof);
  } else if (cfg.kind === 'police') {
    // Police Rooftop Beacons (Blue + Red Emergency Glow Bars)
    const blueBeacon = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.65, 0.7),
      new THREE.MeshBasicMaterial({ color: 0x3b82f6 }),
    );
    blueBeacon.position.set(-1.3, h + 0.68, d / 2 - 0.7);
    const redBeacon = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.65, 0.7),
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    redBeacon.position.set(1.3, h + 0.68, d / 2 - 0.7);
    g.add(blueBeacon, redBeacon);
  } else if (cfg.kind === 'hospital') {
    // Glowing Giant Medical Red Cross (+) on Hospital Roof & Facade
    const crossMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const cV = new THREE.Mesh(new THREE.BoxGeometry(0.75, 2.6, 0.35), crossMat);
    cV.position.set(0, h + 1.6, d / 2 - 0.35);
    const cH = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.75, 0.35), crossMat);
    cH.position.set(0, h + 1.6, d / 2 - 0.35);
    g.add(cV, cH);
  }

  // Interior Ceiling Light Bar (brightens room visually)
  const lightBar = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.55, 0.08, 0.45),
    new THREE.MeshBasicMaterial({ color: 0xfef9c3 }),
  );
  lightBar.position.set(0, h - 0.06, -0.4);
  g.add(lightBar);

  // Back wall
  // The hospital is the one interior a mission crosses rather than enters: M12's
  // car waits on the street behind it. Every other interior keeps its single
  // front door, so this gate is cut for the hospital kind only.
  const backGateW = cfg.kind === 'hospital' ? 2.5 : 0;
  if (backGateW > 0) {
    const backSegW = (w - backGateW) / 2;
    const backL = new THREE.Mesh(new THREE.BoxGeometry(backSegW, h, wallThick), wallMat);
    backL.position.set(-w / 2 + backSegW / 2, h / 2, -d / 2 + wallThick / 2);
    const backR = new THREE.Mesh(new THREE.BoxGeometry(backSegW, h, wallThick), wallMat);
    backR.position.set(w / 2 - backSegW / 2, h / 2, -d / 2 + wallThick / 2);
    backL.castShadow = backR.castShadow = true;
    backL.receiveShadow = backR.receiveShadow = true;
    g.add(backL, backR);
    // Piers and a lintel, so the gap reads as a service gate from the street and
    // not as a seam where two walls failed to meet.
    const pierMat = wallMat;
    [-backGateW / 2 - 0.25, backGateW / 2 + 0.25].forEach((px) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, wallThick + 0.24), pierMat);
      pier.position.set(px, h / 2, -d / 2 + wallThick / 2);
      pier.castShadow = true;
      g.add(pier);
    });
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(backGateW + 1.0, 0.55, wallThick + 0.24), wallMat);
    lintel.position.set(0, h - 0.28, -d / 2 + wallThick / 2);
    lintel.castShadow = true;
    g.add(lintel);
  } else {
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallThick), wallMat);
    backWall.position.set(0, h / 2, -d / 2 + wallThick / 2);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    g.add(backWall);
  }

  // Left & Right side walls
  const sideWallL = new THREE.Mesh(new THREE.BoxGeometry(wallThick, h, d), wallMat);
  sideWallL.position.set(-w / 2 + wallThick / 2, h / 2, 0);
  sideWallL.castShadow = true;
  const sideWallR = sideWallL.clone();
  sideWallR.position.x = w / 2 - wallThick / 2;
  g.add(sideWallL, sideWallR);

  // Front Left & Front Right wall sections
  const frontSegW = (w - doorW) / 2;
  const frontL = new THREE.Mesh(new THREE.BoxGeometry(frontSegW, h, wallThick), wallMat);
  frontL.position.set(-w / 2 + frontSegW / 2, h / 2, d / 2 - wallThick / 2);
  const frontR = new THREE.Mesh(new THREE.BoxGeometry(frontSegW, h, wallThick), wallMat);
  frontR.position.set(w / 2 - frontSegW / 2, h / 2, d / 2 - wallThick / 2);

  // Transom above doorway + Glass storefront windows
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, h - 3.1, wallThick), wallMat);
  lintel.position.set(0, 3.1 + (h - 3.1) / 2, d / 2 - wallThick / 2);
  const winL = new THREE.Mesh(new THREE.BoxGeometry(frontSegW * 0.65, 1.9, 0.08), glassMat);
  winL.position.set(frontL.position.x, 1.85, d / 2 + 0.04);
  const winR = winL.clone();
  winR.position.x = frontR.position.x;
  g.add(frontL, frontR, lintel, winL, winR);
  // A glazed shopfront has a frame. Without mullions the two panes read as
  // sheets of glowing paper pasted on the wall.
  const mullionMat = new THREE.MeshStandardMaterial({ color: 0x2b2622, roughness: 0.55, metalness: 0.35 });
  for (const wx of [frontL.position.x, frontR.position.x]) {
    const paneW = frontSegW * 0.65;
    for (const off of [-paneW / 2, 0, paneW / 2]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.9, 0.1), mullionMat);
      bar.position.set(wx + off, 1.85, d / 2 + 0.06);
      g.add(bar);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(paneW + 0.08, 0.06, 0.1), mullionMat);
    rail.position.set(wx, 1.85, d / 2 + 0.06);
    g.add(rail);
  }

  // Storefront Illuminated Signboard ("يافطة المحل") + Awning
  if (cfg.signSlot) {
    const board = buildSignBoard(cfg.signSlot, { width: w * 0.84, height: 1.3 });
    board.group.position.set(0, h - 0.55, d / 2 + 0.18);
    g.add(board.group);
    cfg.nightMats?.push(board.material);
  } else {
    const signTex = makeShopSignTexture(cfg.signTitleAr, cfg.signSubAr, cfg.bgHex, cfg.accentHex);
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.84, 1.3, 0.24),
      new THREE.MeshBasicMaterial({ map: signTex }),
    );
    signBoard.position.set(0, h - 0.55, d / 2 + 0.18);
    g.add(signBoard);
  }

  const trimColor = cfg.trimColor ?? cfg.accentColor;
  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.88, 0.16, 1.5),
    new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.55 }),
  );
  awning.position.set(0, 3.2, d / 2 + 0.72);
  awning.rotation.x = 0.2;
  g.add(awning);

  // Side logos + Framed Interior Ad Poster on back wall
  if (cfg.logoSlot) {
    const logoL = createAspectTexturedPlane(cfg.logoSlot, 1.5, { polygonOffset: true });
    logoL.position.set(-w / 2 - 0.05, 2.5, 0);
    logoL.rotation.y = -Math.PI / 2;
    const logoR = createAspectTexturedPlane(cfg.logoSlot, 1.5, { polygonOffset: true });
    logoR.position.set(w / 2 + 0.05, 2.5, 0);
    logoR.rotation.y = Math.PI / 2;
    g.add(logoL, logoR);
  }
  if (cfg.interiorPosterSlot) {
    const poster = createWallBanner(cfg.interiorPosterSlot, 1.9, false);
    poster.position.set(-w * 0.28, 2.55, -d / 2 + wallThick + 0.08);
    g.add(poster);
  }

  // Interior Ring Trigger near Counter/Bed
  const interactLocalZ = cfg.counterZ !== undefined
    ? cfg.counterZ + 1.2
    : cfg.kind === 'house' ? -1.1 : -0.7;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.28, 20),
    new THREE.MeshBasicMaterial({ color: cfg.accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(cfg.counterX ?? 0, 0.14, interactLocalZ + 1.1);
  // A gameplay affordance, not scenery: it says "you can use this counter", and
  // a film is not a player. Tagged so the engine can take every marker out of
  // the frame while a film runs.
  ring.userData.gameplayMarker = true;
  g.add(ring);

  // Door Entrance Mat outside
  const matMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.05, 1.2),
    new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.8 }),
  );
  matMesh.position.set(0, 0.05, d / 2 + 0.55);
  g.add(matMesh);

  let vendorRig: CharacterRig | undefined;
  let vendorBaseYaw: number | undefined;
  // The counter as built, so a fit-out can line its dressing up with it. A
  // house has no counter, and gets zeroes.
  const counterAsBuilt = { w: 0, d: 1.15, z: -1.7, x: 0 };
  const wallColliders: Array<{ x: number; z: number; w: number; d: number; h: number; isHouse?: boolean }> = [];

  const pushLocalCollider = (lx: number, lz: number, cw: number, cd: number, ch = h) => {
    wallColliders.push({
      x: cfg.cx + lx * dirZ,
      z: cfg.cz + lz * dirZ,
      w: cw,
      d: cd,
      h: ch,
      isHouse: true,
    });
  };

  // Perimeter Wall Colliders leaving center front doorway open
  if (backGateW > 0) {
    const backSegW = (w - backGateW) / 2;
    pushLocalCollider(-w / 2 + backSegW / 2, -d / 2 + wallThick / 2, backSegW, wallThick);
    pushLocalCollider(w / 2 - backSegW / 2, -d / 2 + wallThick / 2, backSegW, wallThick);
  } else {
    pushLocalCollider(0, -d / 2 + wallThick / 2, w, wallThick);
  }
  pushLocalCollider(-w / 2 + wallThick / 2, 0, wallThick, d);
  pushLocalCollider(w / 2 - wallThick / 2, 0, wallThick, d);
  pushLocalCollider(-w / 2 + frontSegW / 2, d / 2 - wallThick / 2, frontSegW, wallThick);
  pushLocalCollider(w / 2 - frontSegW / 2, d / 2 - wallThick / 2, frontSegW, wallThick);

  if (cfg.kind === 'house') {
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.04, 3.2),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 }),
    );
    rug.position.set(0, 0.14, 0.6);
    g.add(rug);

    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.45, 3.0), woodMat);
    bedFrame.position.set(-w / 2 + 1.8, 0.35, -d / 2 + 2.1);
    const mattress = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.25, 2.7),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 }),
    );
    mattress.position.set(-w / 2 + 1.8, 0.68, -d / 2 + 2.1);
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(2.14, 0.27, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.75 }),
    );
    blanket.position.set(-w / 2 + 1.8, 0.69, -d / 2 + 2.55);
    g.add(bedFrame, mattress, blanket);
    pushLocalCollider(-w / 2 + 1.8, -d / 2 + 2.1, 2.3, 3.0, 1.0);

    const sofa = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, 0.85, 1.0),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 }),
    );
    sofa.position.set(2.2, 0.52, -d / 2 + 1.3);
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 0.9), woodMat);
    table.position.set(2.2, 0.34, -d / 2 + 2.8);
    const tvStand = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 0.5), darkMat);
    tvStand.position.set(w / 2 - 1.5, 0.42, 0.5);
    // A television: a 55-inch panel on the wall over the stand, with a dark
    // screen. It used to be a 2 m wide sheet of flat cyan that stood taller
    // than the sofa and read as a bug in the room.
    const tvScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.74, 1.3),
      new THREE.MeshStandardMaterial({ color: 0x0b1220, emissive: 0x16303f, emissiveIntensity: 0.75, roughness: 0.32, metalness: 0.15 }),
    );
    tvScreen.position.set(w / 2 - 1.44, 1.42, 0.5);
    const tvBezel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.82, 1.38), darkMat);
    tvBezel.position.set(w / 2 - 1.4, 1.42, 0.5);
    g.add(sofa, table, tvStand, tvBezel, tvScreen);
    pushLocalCollider(2.2, -d / 2 + 1.3, 3.0, 1.0, 1.0);

    const stashCabinet = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.3, 0.75), darkMat);
    stashCabinet.position.set(0, 1.25, -d / 2 + 0.9);
    const stashGlow = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.1), accentMat);
    stashGlow.position.set(0, 2.1, -d / 2 + 1.3);
    g.add(stashCabinet, stashGlow);
  } else {
    // Counter Desk + Salesperson / Officer / Doctor NPC behind counter!
    // Size the desk from the floor it actually stands on: 0.58 of the room for a
    // one-room shop, capped to the clear lobby width with a walkway at each end
    // where partitions narrow it, so it never runs through a wall.
    const counterW = cfg.counterWidth ?? (cfg.lobbyClearWidth === undefined
      ? w * 0.58
      : Math.min(w * 0.58, cfg.lobbyClearWidth - COUNTER_END_GAP * 2));
    counterAsBuilt.w = counterW;
    counterAsBuilt.z = cfg.counterZ ?? -1.7;
    counterAsBuilt.x = cfg.counterX ?? 0;
    const counterD = 1.15;
    const counterX = cfg.counterX ?? 0;
    // The police counter stands 1.4 m off the lobby's back wall, at the concept's
    // depth; every other interior keeps the default it has always had.
    const counterZ = cfg.counterZ ?? -1.7;
    // The counter body used to be the inner-wall material, which made every
    // shop desk a white slab in a white room. A counter is wood or painted
    // panel over a dark kick, and the accent top reads better against it.
    const counterBodyMat = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.62, metalness: 0.04 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(counterW, 1.08, counterD), counterBodyMat);
    counter.position.set(counterX, 0.66, counterZ);
    const counterKick = new THREE.Mesh(
      new THREE.BoxGeometry(counterW - 0.1, 0.16, counterD - 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1c1712, roughness: 0.8 }),
    );
    counterKick.position.set(counterX, 0.2, counterZ);
    g.add(counterKick);
    // The counter is the last red thing a ward corridor sees through its far
    // doorway; it takes the trim colour with the rest of the fit-out.
    // A bullnose: the top overhangs the body by 7 cm a side and its edge is a
    // separate thin band, so it reads as a worktop rather than a painted lid.
    const counterTopMat = cfg.trimColor !== undefined
      ? new THREE.MeshStandardMaterial({ color: cfg.trimColor, roughness: 0.55 })
      : new THREE.MeshStandardMaterial({
        color: cfg.counterTopColor ?? 0x4a4a48,
        roughness: cfg.counterTopRoughness ?? 0.35,
        metalness: 0.06,
      });
    const counterTop = new THREE.Mesh(
      new THREE.BoxGeometry(counterW + 0.14, 0.06, counterD + 0.14),
      counterTopMat,
    );
    const counterNose = new THREE.Mesh(
      new THREE.BoxGeometry(counterW + 0.14, 0.04, counterD + 0.16),
      counterTopMat,
    );
    counterNose.position.set(counterX, 1.18, counterZ);
    counterTop.position.set(counterX, 1.22, counterZ);
    g.add(counter, counterNose, counterTop);
    pushLocalCollider(counterX, counterZ, counterW, counterD, 1.3);

    if (cfg.kind === 'hospital') {
      // M12 crosses this room to the back gate, and a 7.9 m counter across the
      // middle of it walled the route off. Two runs with a 2.6 m gap on the gate
      // line keep the reception and open the way through.
      counter.visible = false;
      counterTop.visible = false;
      wallColliders.pop();
      const gateGap = 2.6;
      const segW = (counterW - gateGap) / 2;
      [-1, 1].forEach((side) => {
        const cxLocal = counterX + side * (gateGap / 2 + segW / 2);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(segW, 1.08, counterD), counterBodyMat);
        seg.position.set(cxLocal, 0.66, counterZ);
        const segTop = new THREE.Mesh(new THREE.BoxGeometry(segW + 0.14, 0.06, counterD + 0.14), counterTopMat);
        segTop.position.set(cxLocal, 1.22, counterZ);
        g.add(seg, segTop);
        pushLocalCollider(cxLocal, counterZ, segW, counterD, 1.3);
      });
    }

    const vendorJacket =
      cfg.kind === 'armory'
        ? 0x3f6212
        : cfg.kind === 'tech'
          ? 0x0f766e
          : cfg.kind === 'cafe'
            ? 0xbe185d
            : cfg.kind === 'market'
              ? 0x475569
            : cfg.kind === 'police'
              ? 0x1e3a8a
              : cfg.kind === 'hospital'
                ? 0xf8fafc
                : 0xd97706;
    vendorRig = createCharacterMesh({
      jacket: vendorJacket,
      shirt: cfg.kind === 'hospital' ? 0x0284c7 : 0xf8fafc,
      pants: cfg.kind === 'hospital' ? 0x0ea5e9 : 0x1e293b,
      skin: 0xd49a6a,
      hair: 0x111827,
      sunglasses: cfg.kind === 'armory',
      isPolice: cfg.kind === 'police',
      beard: cfg.kind === 'police' || cfg.kind === 'koshary' || cfg.kind === 'market',
    });
    vendorRig.group.position.set(cfg.vendorOffsetX ?? 0, 0.12, counterZ - 1.15);
    g.add(vendorRig.group);

    // The grill house's vendor is Tamer El-Gayyar, and the primitive body is a
    // stand-in: a player stands a metre from that counter, where a blank head
    // with two painted eyes does not read as the man whose name is on the sign.
    // His textured model takes over as soon as it lands, the same way the
    // player's body does; the primitive stays underneath as the far fallback.
    if (cfg.kind === 'grill') {
      const rig = vendorRig;
      void loadCharacterModel('tamer')
        .then((model) => {
          const instance = createCharacterInstance(model, 1.737);
          attachInstanceToRig(rig.group, instance);
          // One tick, so the body settles into its idle pose rather than the
          // bind pose. A man behind a counter does not need to walk.
          instance.update(0.016, 0);
        })
        .catch(() => {
          // No model: the primitive vendor stays, which is what shipped before.
        });
    }
    vendorBaseYaw = cfg.facing === 'south' ? 0 : Math.PI;

    if (cfg.kind === 'armory') {
      const rackPanel = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.1, 0.18), darkMat);
      rackPanel.position.set(1.6, 2.2, -d / 2 + wallThick + 0.14);
      g.add(rackPanel);
      (['pistol', 'smg', 'shotgun', 'rifle', 'rpg'] as WeaponId[]).forEach((wid, wi) => {
        const wm = createWeaponMesh(wid);
        wm.position.set(-0.3 + wi * 0.95, 2.1, -d / 2 + wallThick + 0.3);
        wm.rotation.y = Math.PI / 2;
        wm.scale.setScalar(1.35);
        g.add(wm);
      });
    } else if (cfg.kind === 'tech') {
      const screenWall = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 1.7, 0.15),
        new THREE.MeshBasicMaterial({ color: 0x14b8a6 }),
      );
      screenWall.position.set(1.5, 2.35, -d / 2 + wallThick + 0.14);
      const displayStandL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, 1.1), darkMat);
      displayStandL.position.set(-w / 2 + 1.5, 0.77, 0.8);
      const displayStandR = displayStandL.clone();
      displayStandR.position.x = w / 2 - 1.5;
      g.add(screenWall, displayStandL, displayStandR);
    } else if (cfg.kind === 'cafe') {
      // Aseela's café: back bar, espresso machine, pastry case, stools, tables
      // and pendant lamps, all lined up with the shared counter.
      fitOutCafe({
        group: g,
        collider: pushLocalCollider,
        dims: { w, d, h, wallThick },
        counter: { w: counterW, z: counterZ, d: counterD, x: counterX },
        mats: { innerWall: innerWallMat, glass: glassMat, wood: woodMat, dark: darkMat, accent: accentMat },
      });
    } else if (cfg.kind === 'grill') {
      // مطعم الجيار: Tamer's grill house. The grill line and its hood on the back
      // wall, the display case on the counter, and his printed menu lit on the
      // long right wall where a customer queuing reads it.
      fitOutGayyar({
        group: g,
        collider: pushLocalCollider,
        dims: { w, d, h, wallThick },
        counter: { w: counterW, z: counterZ, d: counterD, x: counterX },
        mats: { innerWall: innerWallMat, glass: glassMat, wood: woodMat, dark: darkMat, accent: accentMat },
      });
    } else if (cfg.kind === 'market') {
      // Al Nour grocery: goods stacked behind the counter, two gondola aisles,
      // cold cases by the door and crates of vegetables on the other wall.
      fitOutMarket({
        group: g,
        collider: pushLocalCollider,
        dims: { w, d, h, wallThick },
        counter: { w: counterW, z: counterZ, d: counterD, x: counterX },
        mats: { innerWall: innerWallMat, glass: glassMat, wood: woodMat, dark: darkMat, accent: accentMat },
      });
    } else if (cfg.kind === 'police') {
      // Police HQ, built to the concept: the lobby at concept scale, then a lit
      // back-of-house corridor with the cells, armory, interrogation room and the
      // captain's office opening off it.
      buildPolicePlan({
        group: g,
        collider: pushLocalCollider,
        dims: { w, d, h, wallThick, partitionX: POLICE_PARTITION_X },
        counter: { w: counterW, z: counterZ, d: counterD, x: counterX },
        mats: { innerWall: innerWallMat, glass: glassMat, wood: woodMat, dark: darkMat, accent: accentMat },
      });
      buildPoliceRooms({
        group: g,
        collider: pushLocalCollider,
        dims: { w, d, h, wallThick, partitionX: POLICE_PARTITION_X },
        counter: { w: counterW, z: counterZ, d: counterD, x: counterX },
        mats: { innerWall: innerWallMat, glass: glassMat, wood: woodMat, dark: darkMat, accent: accentMat },
      });
      fitOutPoliceLobby({
        group: g,
        collider: pushLocalCollider,
        dims: { w, d, h, wallThick, partitionX: POLICE_PARTITION_X },
        counter: { w: counterW, z: counterZ, d: counterD, x: counterX },
        mats: { innerWall: innerWallMat, glass: glassMat, wood: woodMat, dark: darkMat, accent: accentMat },
      });
    } else if (cfg.kind === 'hospital') {
      // Recovery Beds + Heart Monitor Screens inside City Hospital
      const bedMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
      const sheetMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.6 });
      const monMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
      [-w / 2 + 2.0, w / 2 - 2.0].forEach((bxSide) => {
        const bed = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 2.7), bedMat);
        bed.position.set(bxSide, 0.45, 1.2);
        const sheet = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.18, 1.6), sheetMat);
        sheet.position.set(bxSide, 0.65, 1.65);
        const monStand = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.4, 0.5), darkMat);
        monStand.position.set(bxSide, 0.85, -0.5);
        const monScreen = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.08), monMat);
        monScreen.position.set(bxSide, 1.35, -0.22);
        g.add(bed, sheet, monStand, monScreen);
      });
    } else {
      const machine = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.85, 0.7), cfg.pool?.chromeMat ?? darkMat);
      machine.position.set(1.4, 1.7, counterZ);
      g.add(machine);
      [-w / 2 + 1.8, w / 2 - 1.8].forEach((tx) => {
        const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.08, 10), woodMat);
        tbl.position.set(tx, 0.86, 1.1);
        const tblLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.8, 6), darkMat);
        tblLeg.position.set(tx, 0.45, 1.1);
        g.add(tbl, tblLeg);
      });
    }
  }

  // The rooms that were still a shell with a counter in it. Each one gets the
  // things a person would find in it: a kitchen, a waiting row, trays of food,
  // a workbench, a server rack, and something on every wall.
  if (cfg.kind === 'house' || cfg.kind === 'hospital' || cfg.kind === 'koshary' || cfg.kind === 'armory' || cfg.kind === 'tech') {
    fitOutRoom(cfg.kind, {
      group: g,
      collider: pushLocalCollider,
      dims: { w, d, h, wallThick },
      counter: counterAsBuilt,
      mats: { innerWall: innerWallMat, glass: glassMat, wood: woodMat, dark: darkMat, accent: accentMat },
    });
  }

  return {
    id: cfg.id,
    kind: cfg.kind,
    name: cfg.name,
    roleTitle: cfg.roleTitle,
    isSafehouse: cfg.kind === 'house',
    group: g,
    wallColliders,
    bounds: {
      minX: cfg.cx - w / 2 + 0.35,
      maxX: cfg.cx + w / 2 - 0.35,
      minZ: cfg.cz - d / 2 + 0.35,
      maxZ: cfg.cz + d / 2 - 0.35,
    },
    // Rooms that hang a ceiling under the shell report it, so the camera stays
    // under it instead of looking at the back of the slab.
    ceilingY: isHospital ? KTA_HOSPITAL_CEILING_Y : cfg.kind === 'cafe' || cfg.kind === 'market' ? 3.15 : h,
    interactPoint: {
      x: cfg.cx,
      z: cfg.cz + (interactLocalZ + 1.0) * dirZ,
    },    doorSpot: {
      x: cfg.cx,
      z: cfg.cz + (d / 2 + 1.6) * dirZ,
    },
    vendorRig,
    vendorBaseYaw,
    options: cfg.options,
  };
}

export function createAutoGarageBay(pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const metalMat = pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.75 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.4,
    roughness: 0.35,
  });

  // Roof Canopy + Steel Pillars (wide open front & back drive-through!)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.35, 9.0), metalMat);
  roof.position.y = 4.5;
  roof.castShadow = true;
  g.add(roof);

  const pGeo = new THREE.BoxGeometry(0.4, 4.5, 0.4);
  [
    [-4.4, -4.1],
    [4.4, -4.1],
    [-4.4, 4.1],
    [4.4, 4.1],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(pGeo, accentMat);
    p.position.set(px, 2.25, pz);
    g.add(p);
  });

  const signTex = makeShopSignTexture('جراج الحريف · صيانة ونيترو', 'صيانة فورية · دهان سيارات · تيربو', '#09090b', '#f59e0b');
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(8.2, 1.2, 0.25),
    new THREE.MeshBasicMaterial({ map: signTex }),
  );
  sign.position.set(0, 4.9, 4.55);
  const signBack = sign.clone();
  signBack.position.z = -4.55;
  signBack.rotation.y = Math.PI;
  g.add(sign, signBack);

  const pad = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 3.2, 24),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.06;
  g.add(pad);

  return g;
}

export function createBusStopShelter(posterSlot: BrandAssetSlot, pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const metalMat = pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.08,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });

  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 1.9), metalMat);
  roof.position.set(0, 2.75, 0);
  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.3, 0.08), glassMat);
  backGlass.position.set(-0.2, 1.4, -0.75);
  const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.7, 0.14), metalMat);
  p1.position.set(-2.05, 1.35, -0.75);
  const p2 = p1.clone();
  p2.position.x = 2.05;

  const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.55), pool?.woodMat ?? metalMat);
  bench.position.set(-0.25, 0.52, -0.35);

  // Lightbox Illuminated Ad Panel on right side of Bus Shelter
  const adBox = createWallBanner(posterSlot, 1.85, true);
  adBox.position.set(1.98, 1.45, 0.1);
  adBox.rotation.y = Math.PI / 2;

  g.add(roof, backGlass, p1, p2, bench, adBox);
  return g;
}

export function createSpeedBump(width = 11.2, pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  // A speed bump is the road, raised: the same grey as the asphalt, never a
  // black slab. The stripes are worn paint, not neon.
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x4a4a48, roughness: 0.95, metalness: 0 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xb8a86a, roughness: 0.92, metalness: 0 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.18, 1.4), asphalt);
  base.position.y = 0.06;
  g.add(base);

  for (let x = -width / 2 + 1.0; x <= width / 2 - 0.8; x += 2.0) {
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 1.44), stripe);
    mark.position.set(x, 0.06, 0);
    g.add(mark);
  }
  return g;
}

export function createAtmKiosk(pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const metal = pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.75 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.45 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.15, 0.85), metal);
  body.position.y = 1.08;
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.5, 0.06), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  screen.position.set(0, 1.38, 0.43);
  const topSign = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.28, 0.88), trim);
  topSign.position.set(0, 2.02, 0.02);
  g.add(body, screen, topSign);
  return g;
}

export function createRooftopDetails(w: number, d: number, yTop: number, pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const metal = pool?.chromeMat ?? new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.6 });
  const dark = pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });

  const ac1 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 1.8), metal);
  ac1.position.set(-w * 0.24, yTop + 0.55, -d * 0.2);
  const ac2 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 1.5), dark);
  ac2.position.set(w * 0.24, yTop + 0.45, d * 0.18);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.7, 10), metal);
  tank.position.set(w * 0.22, yTop + 0.85, -d * 0.22);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 3.6, 6), metal);
  mast.position.set(-w * 0.28, yTop + 1.8, d * 0.24);
  g.add(ac1, ac2, tank, mast);
  return g;
}

export function createRooftopHelipad(size = 8.5, pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const padMat = pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const paintMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

  const circle = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.5, size * 0.5, 0.12, 24), padMat);
  circle.position.y = 0.06;
  const ring = new THREE.Mesh(new THREE.RingGeometry(size * 0.4, size * 0.46, 24), paintMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.14;

  const hBarL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, size * 0.46), paintMat);
  hBarL.position.set(-size * 0.14, 0.14, 0);
  const hBarR = hBarL.clone();
  hBarR.position.x = size * 0.14;
  const hMid = new THREE.Mesh(new THREE.BoxGeometry(size * 0.28, 0.04, 0.55), paintMat);
  hMid.position.set(0, 0.14, 0);

  g.add(circle, ring, hBarL, hBarR, hMid);
  return g;
}

export function createPoliceHelicopterMesh(pool?: ModelAssetPool): HelicopterRig {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.24,
    metalness: 0.55,
    clearcoat: 0.8,
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.25 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0284c7,
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.72,
  });
  const chromeMat = pool?.chromeMat ?? new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
  const darkMat = pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 });

  // Main Fuselage & Cockpit Canopy
  const fuselage = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.7, 4.6), bodyMat);
  fuselage.position.set(0, 1.35, 0);
  fuselage.castShadow = true;

  const whiteStripe = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.45, 3.2), whiteMat);
  whiteStripe.position.set(0, 1.1, -0.1);

  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), glassMat);
  cockpit.scale.set(0.92, 0.78, 1.18);
  cockpit.position.set(0, 1.4, 2.0);

  // Tail Boom & Stabilizer Fin
  const tailBoom = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 4.4), bodyMat);
  tailBoom.position.set(0, 1.65, -4.1);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.45, 0.85), whiteMat);
  tailFin.position.set(0, 2.25, -6.05);
  tailFin.rotation.x = -0.22;

  // Twin Landing Skids
  [-1.05, 1.05].forEach((sx) => {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 6), chromeMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, 0.12, 0.15);
    const strutF = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), chromeMat);
    strutF.position.set(sx * 0.82, 0.48, 1.1);
    strutF.rotation.z = sx > 0 ? 0.35 : -0.35;
    const strutR = strutF.clone();
    strutR.position.z = -1.0;
    group.add(skid, strutF, strutR);
  });

  // Side Gun/Search Pods
  const podL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 1.35), darkMat);
  podL.position.set(-1.28, 1.05, 0.55);
  const podR = podL.clone();
  podR.position.x = 1.28;

  // Main 4-Blade Rotor
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 2.48, 0.1);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.45, 8), chromeMat);
  const blade1 = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.05, 0.32), darkMat);
  blade1.position.y = 0.2;
  const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 9.6), darkMat);
  blade2.position.y = 0.2;
  mainRotor.add(hub, blade1, blade2);

  // Tail Rotor
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.36, 2.35, -6.15);
  const tBlade1 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.75, 0.18), whiteMat);
  const tBlade2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 1.75), whiteMat);
  tailRotor.add(tBlade1, tBlade2);

  // Flashing Red/Blue Sirens
  const sirenRed = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 2.0,
  });
  const sirenBlue = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    emissive: 0x3b82f6,
    emissiveIntensity: 0.2,
  });
  const strobeL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), sirenRed);
  strobeL.position.set(-0.65, 2.25, 1.1);
  const strobeR = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), sirenBlue);
  strobeR.position.set(0.65, 2.25, 1.1);

  // Volumetric Searchlight Beam pointing down/forward
  const beamGeo = new THREE.ConeGeometry(4.2, 26, 12, 1, true);
  beamGeo.translate(0, -13, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const spotlightBeam = new THREE.Mesh(beamGeo, beamMat);
  spotlightBeam.position.set(0, 0.65, 1.85);
  spotlightBeam.rotation.x = -0.22;

  group.add(
    fuselage,
    whiteStripe,
    cockpit,
    tailBoom,
    tailFin,
    podL,
    podR,
    mainRotor,
    tailRotor,
    strobeL,
    strobeR,
    spotlightBeam,
  );

  return { group, mainRotor, tailRotor, sirenRed, sirenBlue, spotlightBeam, bodyMat };
}

/**
 * Iconic Suspension Bridge ("كوبري البحر المعلق") spanning across the sea channel to Palm Island.
 */
export function createSuspensionBridge(
  centerX: number,
  centerZ: number,
  totalLength = 84,
  width = 12,
  deckY = 3.4,
  pool?: ModelAssetPool,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(centerX, 0, centerZ);

  const asphaltMat = pool?.tireMat ?? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const steelMat = pool?.chromeMat ?? new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.6 });
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.55 });
  const cableMat = pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.8 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

  const rampLen = 16;
  const flatLen = totalLength - rampLen * 2;
  const halfFlat = flatLen / 2;

  // Flat Center Deck
  const flatDeck = new THREE.Mesh(new THREE.BoxGeometry(flatLen, 0.55, width), asphaltMat);
  flatDeck.position.set(0, deckY - 0.27, 0);
  flatDeck.receiveShadow = true;
  g.add(flatDeck);

  // Centerline Stripes
  const line = new THREE.Mesh(new THREE.BoxGeometry(flatLen - 2, 0.04, 0.28), stripeMat);
  line.position.set(0, deckY + 0.03, 0);
  g.add(line);

  // Guardrails along flat deck
  [-width / 2 + 0.25, width / 2 - 0.25].forEach((rz) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(flatLen, 0.85, 0.35), steelMat);
    rail.position.set(0, deckY + 0.42, rz);
    g.add(rail);
  });

  // Entry & Exit Ramps with Guardrails
  const rampHyp = Math.hypot(rampLen, deckY);
  const rampAngle = Math.atan2(deckY, rampLen);
  [-1, 1].forEach((side) => {
    const rMesh = new THREE.Mesh(new THREE.BoxGeometry(rampHyp, 0.48, width), asphaltMat);
    rMesh.position.set(side * (halfFlat + rampLen / 2), deckY / 2 - 0.24, 0);
    rMesh.rotation.z = side === -1 ? rampAngle : -rampAngle;
    rMesh.receiveShadow = true;
    g.add(rMesh);

    const rLine = new THREE.Mesh(new THREE.BoxGeometry(rampHyp - 1.5, 0.04, 0.28), stripeMat);
    rLine.position.set(side * (halfFlat + rampLen / 2), deckY / 2 + 0.03, 0);
    rLine.rotation.z = side === -1 ? rampAngle : -rampAngle;
    g.add(rLine);

    [-width / 2 + 0.25, width / 2 - 0.25].forEach((rz) => {
      const rRail = new THREE.Mesh(new THREE.BoxGeometry(rampHyp, 0.72, 0.32), steelMat);
      rRail.position.set(side * (halfFlat + rampLen / 2), deckY / 2 + 0.34, rz);
      rRail.rotation.z = side === -1 ? rampAngle : -rampAngle;
      g.add(rRail);
    });
  });

  // Twin Iconic Suspension Towers + Cables + Underwater Piers
  [-halfFlat * 0.55, halfFlat * 0.55].forEach((tx) => {
    [-width / 2 - 0.35, width / 2 + 0.35].forEach((tz) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.0, deckY + 3.5, 1.8), cableMat);
      pier.position.set(tx, (deckY - 2.5) / 2, tz);
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 13.5, 1.1), towerMat);
      pylon.position.set(tx, deckY + 6.75, tz);
      pylon.castShadow = true;
      g.add(pier, pylon);

      // Diagonal Stay Cables anchored cleanly from deck to tower crown
      [-12, -6, 6, 12].forEach((offX) => {
        const len = Math.hypot(offX, 11.5);
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 5), cableMat);
        cable.position.set(tx + offX * 0.5, deckY + 5.8, tz);
        cable.rotation.z = Math.atan2(offX, 11.5);
        g.add(cable);
      });
    });
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.1, width + 1.2), towerMat);
    crossbar.position.set(tx, deckY + 12.2, 0);
    g.add(crossbar);
  });

  return g;
}

/**
 * Elevated City Overpass / Flyover ("كوبري علوي داخل المدينة")
 * Drivable/walkable on top AND completely open underneath (pillars stay clear of crossroad).
 */
export function createCityOverpass(
  centerX: number,
  centerZ: number,
  axis: 'x' | 'z',
  flatLen = 36,
  rampLen = 28,
  width = 11,
  deckY = 6.2,
  pool?: ModelAssetPool,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(centerX, 0, centerZ);
  if (axis === 'z') g.rotation.y = Math.PI / 2;

  const asphaltMat = pool?.tireMat ?? new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  // Warm concrete, not the old blue-grey: the piers were catching sky and reading blue.
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x8f8b83, roughness: 0.82 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  // Dark steel, not neon. At 0x38bdf8 with an emissive the guard rails read as a
  // pale blue slab dropped into the street from a low camera.
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x59636e,
    emissive: 0x1b232b,
    emissiveIntensity: 0.15,
    roughness: 0.55,
    metalness: 0.35,
  });

  const halfFlat = flatLen / 2;
  const flatDeck = new THREE.Mesh(new THREE.BoxGeometry(flatLen, 0.6, width), asphaltMat);
  flatDeck.position.set(0, deckY - 0.3, 0);
  flatDeck.castShadow = true;
  flatDeck.receiveShadow = true;
  g.add(flatDeck);

  // Soffit: the underside of the deck. Without it the deck read as a slab with a
  // face that caught sky colour on the wrong side.
  // The underside is in shadow all day, so it needs its own light: a shade-lit
  // concrete tone rather than black. At 0.55 emissive it still read as a hole.
  const soffitMat = new THREE.MeshStandardMaterial({ color: 0xb3ada1, roughness: 0.95, emissive: 0x4c473f, emissiveIntensity: 0.55 });
  const soffit = new THREE.Mesh(new THREE.BoxGeometry(flatLen - 0.4, 0.1, width - 0.25), soffitMat);
  soffit.position.set(0, deckY - 0.66, 0);
  g.add(soffit);

  const flatLine = new THREE.Mesh(new THREE.BoxGeometry(flatLen - 1.5, 0.04, 0.26), stripeMat);
  flatLine.position.set(0, deckY + 0.03, 0);
  g.add(flatLine);

  [-width / 2 + 0.22, width / 2 - 0.22].forEach((rz) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(flatLen, 0.72, 0.32), railMat);
    rail.position.set(0, deckY + 0.36, rz);
    g.add(rail);
    // Solid parapet edge under the rail, so the deck has a drawn edge instead of
    // a slab that stops.
    // Covers the whole side of the deck slab, which was bare asphalt and read
    // as a black stripe along the top of the bridge.
    const edge = new THREE.Mesh(new THREE.BoxGeometry(flatLen, 0.95, 0.24), soffitMat);
    edge.position.set(0, deckY - 0.18, rz);
    g.add(edge);
    // Beam line: the girder the deck sits on. This is what makes it read as a
    // bridge from underneath rather than a floating slab.
    const beam = new THREE.Mesh(new THREE.BoxGeometry(flatLen, 0.46, 0.5), soffitMat);
    beam.position.set(0, deckY - 0.83, rz * 0.92);
    g.add(beam);
  });
  // Cross beams at a rhythm, so the soffit has structure when a car drives under.
  for (let bx = -halfFlat + 3; bx <= halfFlat - 3; bx += 6) {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, width - 0.4), soffitMat);
    cross.position.set(bx, deckY - 0.8, 0);
    g.add(cross);
  }

  // Support Pillars positioned outside the 12m crossroad (clear of traffic underneath!)
  [-halfFlat * 0.78, halfFlat * 0.78].forEach((px) => {
    [-width / 2 + 0.65, width / 2 - 0.65].forEach((pz) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.58, deckY - 0.3, 8), concreteMat);
      col.position.set(px, (deckY - 0.3) / 2, pz);
      g.add(col);
      // Capital: a wider head on each pier, so the piers have a rhythm rather
      // than reading as bare sticks holding a slab.
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 1.5), soffitMat);
      cap.position.set(px, deckY - 0.5, pz);
      g.add(cap);
    });
  });

  const rampHyp = Math.hypot(rampLen, deckY);
  const rampAngle = Math.atan2(deckY, rampLen);
  [-1, 1].forEach((side) => {
    // The ramp is a tilted slab, so its underside used to be the same near-black
    // tyre material as the driving surface. From the road, walking under the
    // ramp from the east, that read as a solid black wedge hanging over the
    // street. Give each ramp the same concrete soffit the flat deck has.
    const rampGroup = new THREE.Group();
    rampGroup.position.set(side * (halfFlat + rampLen / 2), deckY / 2 - 0.28, 0);
    rampGroup.rotation.z = side === -1 ? rampAngle : -rampAngle;

    const rMesh = new THREE.Mesh(new THREE.BoxGeometry(rampHyp, 0.55, width), asphaltMat);
    rMesh.receiveShadow = true;
    rampGroup.add(rMesh);

    const rSoffit = new THREE.Mesh(new THREE.BoxGeometry(rampHyp - 1.0, 0.1, width - 0.8), soffitMat);
    rSoffit.position.set(0, -0.33, 0);
    rampGroup.add(rSoffit);

    // Fascia along the ramp edges: without it the ramp's side is bare asphalt and
    // reads as a black stripe running up the bridge.
    [-width / 2 + 0.14, width / 2 - 0.14].forEach((rz) => {
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(rampHyp, 0.62, 0.2), soffitMat);
      fascia.position.set(0, -0.06, rz);
      rampGroup.add(fascia);
    });

    g.add(rampGroup);

    const rLine = new THREE.Mesh(new THREE.BoxGeometry(rampHyp - 1.5, 0.04, 0.26), stripeMat);
    rLine.position.set(side * (halfFlat + rampLen / 2), deckY / 2 + 0.02, 0);
    rLine.rotation.z = side === -1 ? rampAngle : -rampAngle;
    g.add(rLine);

    [-width / 2 + 0.22, width / 2 - 0.22].forEach((rz) => {
      const rRail = new THREE.Mesh(new THREE.BoxGeometry(rampHyp, 0.65, 0.3), concreteMat);
      rRail.position.set(side * (halfFlat + rampLen / 2), deckY / 2 + 0.3, rz);
      rRail.rotation.z = side === -1 ? rampAngle : -rampAngle;
      g.add(rRail);
    });
  });

  return g;
}



/** The tower gate: two pillars, a crossbar and a closed barrier arm. */
export function createTowerGate(pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const postMat =
    pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.55 });
  const barMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.55, metalness: 0.35 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });

  [-3.4, 3.4].forEach((x) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3.8, 0.8), postMat);
    post.position.set(x, 1.9, 0);
    post.castShadow = true;
    g.add(post);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.18, 1.0), barMat);
    cap.position.set(x, 3.86, 0);
    g.add(cap);
  });

  const beam = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.42, 0.5), barMat);
  beam.position.set(0, 3.55, 0);
  beam.castShadow = true;
  g.add(beam);

  // The arm is down: a barrier closed across the entrance at waist height,
  // hanging from the pillar on a small counterweight housing.
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.62), postMat);
  housing.position.set(-3.4, 1.35, 0.62);
  g.add(housing);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 0.18), redMat);
  arm.position.set(0, 1.28, 0.62);
  arm.castShadow = true;
  g.add(arm);

  // Reflective bands so the arm is not one flat red line.
  for (let i = -2; i <= 2; i++) {
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.17, 0.19),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, emissive: 0x1f2937, emissiveIntensity: 0.1 }),
    );
    band.position.set(i * 1.3, 1.28, 0.62);
    g.add(band);
  }

  return g;
}

/** The guard booth (الكشك): a person-sized cabin with a lit window and a door. */
export function createGuardBooth(pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xdbe3ea, roughness: 0.85 });
  const trimMat =
    pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.55 });
  const innerMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  const deskMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.8 });

  // Concrete pad, then the cabin walls built around a real window opening.
  const pad = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 2.8), trimMat);
  pad.position.y = 0.08;
  g.add(pad);

  const W = 2.6;
  const D = 2.3;
  const H = 2.5;
  const sill = 1.05;
  const head = 2.0;

  // West face: window opening from x -W/2, cut into four strips.
  const face = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  // The west wall is built as sill, lintel and two jambs, leaving a window.
  face(0.16, sill, D, -W / 2, sill / 2, 0);
  face(0.16, H - head, D, -W / 2, (H + head) / 2, 0);
  face(0.16, head - sill, 0.35, -W / 2, (sill + head) / 2, -D / 2 + 0.175);
  face(0.16, head - sill, 0.35, -W / 2, (sill + head) / 2, D / 2 - 0.175);

  // East, north and south walls; the south face takes the door.
  face(0.16, H, D, W / 2, H / 2, 0);
  face(W, H, 0.16, 0, H / 2, -D / 2);
  face(W, H, 0.16, 0, H / 2, D / 2);

  // Interior: dark back wall, a lit panel, and the guard's counter under the window.
  const back = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.3, H - 0.3), innerMat);
  back.position.set(W / 2 - 0.09, H / 2, 0);
  back.rotation.y = -Math.PI / 2;
  g.add(back);
  const lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), glowMat);
  lamp.position.set(W / 2 - 0.1, 1.75, 0);
  lamp.rotation.y = -Math.PI / 2;
  g.add(lamp);
  const desk = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 1.6), deskMat);
  desk.position.set(-W / 2 + 0.35, 0.95, 0);
  g.add(desk);

  // Window glass in the opening, slightly warm from the light inside.
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(D - 0.7, head - sill),
    new THREE.MeshStandardMaterial({
      color: 0xfff7ed,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.0,
      transparent: true,
      opacity: 0.55,
    }),
  );
  glass.position.set(-W / 2 - 0.01, (sill + head) / 2, 0);
  glass.rotation.y = -Math.PI / 2;
  g.add(glass);

  // Door on the south face with a handle.
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.05, 0.07), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55, metalness: 0.4 }));
  door.position.set(0.45, 1.03, D / 2 + 0.02);
  g.add(door);
  const handle = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), trimMat);
  handle.position.set(0.12, 1.02, D / 2 + 0.08);
  g.add(handle);

  // Roof with an overhang, a sign board over the window, and the ceiling light
  // a guard post actually has on.
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.16, D + 0.5), trimMat);
  roof.position.y = H + 0.08;
  roof.castShadow = true;
  g.add(roof);
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.3, 1.8),
    new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.6 }),
  );
  signBoard.position.set(-W / 2 - 0.04, head + 0.2, 0);
  g.add(signBoard);
  const signStripe = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.09), new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
  signStripe.position.set(-W / 2 - 0.1, head + 0.2, 0);
  signStripe.rotation.y = -Math.PI / 2;
  g.add(signStripe);
  const ceilLamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.55), glowMat);
  ceilLamp.position.set(0, H - 0.07, 0);
  g.add(ceilLamp);
  const boothLight = new THREE.PointLight(0xfff2d8, 7, 5.5, 2);
  boothLight.position.set(0, H - 0.3, 0);
  g.add(boothLight);

  return g;
}

/** One of the four drones that watch the gate. */
export function createWatchDrone(pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const bodyMat =
    pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45, metalness: 0.6 });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    roughness: 0.7,
    transparent: true,
    opacity: 0.5,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.18, 0.66), bodyMat);
  body.castShadow = true;
  g.add(body);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), bodyMat);
  dome.position.y = 0.12;
  g.add(dome);

  const armGeo = new THREE.BoxGeometry(0.78, 0.05, 0.05);
  const rotorGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.02, 12);
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i;
    const arm = new THREE.Mesh(armGeo, bodyMat);
    arm.rotation.y = a;
    arm.position.y = 0.02;
    g.add(arm);
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.set(Math.cos(a) * 0.38, 0.09, Math.sin(a) * 0.38);
    g.add(rotor);
  }

  // A pale underside plate: from the ground a drone is seen from below, and a
  // flat black lozenge reads as debris.
  const belly = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.06, 0.44),
    new THREE.MeshStandardMaterial({ color: 0xb8c0c8, roughness: 0.6, metalness: 0.2 }),
  );
  belly.position.y = -0.1;
  g.add(belly);

  const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  led.position.set(0, -0.14, 0.32);
  g.add(led);

  return g;
}

/** The Palm Tower service lift: a shaft on the west face with steel doors. */
export function createServiceLift(height = 32): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6f7a86, roughness: 0.88, metalness: 0.1 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xb8c0c8, roughness: 0.32, metalness: 0.8 });

  const shaft = new THREE.Mesh(new THREE.BoxGeometry(2.6, height, 3.2), wallMat);
  shaft.position.y = height / 2;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  // Panel seams every four metres and a darker base course, so the shaft reads
  // as a shaft running up the tower and not as a plain column.
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.7, metalness: 0.2 });
  for (let y = 4; y < height; y += 4) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(2.66, 0.08, 3.26), seamMat);
    seam.position.y = y;
    g.add(seam);
  }
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.72, 1.4, 3.32), seamMat);
  base.position.y = 0.7;
  g.add(base);

  // Machine room on the roof of the shaft.
  const machine = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.2, 3.4), wallMat);
  machine.position.y = height + 0.6;
  machine.castShadow = true;
  g.add(machine);
  const machineCap = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.1, 3.5), wallMat);
  machineCap.position.y = height + 1.25;
  g.add(machineCap);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.7, 2.3), trimMat);
  frame.position.set(-1.36, 1.35, 0);
  g.add(frame);

  [-0.53, 0.53].forEach((off) => {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.32, 0.98), doorMat);
    leaf.position.set(-1.44, 1.2, off);
    g.add(leaf);
  });

  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.3), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  sign.position.set(-1.49, 2.92, 0);
  sign.rotation.y = -Math.PI / 2;
  g.add(sign);

  return g;
}

/** Mission 12's hospital ward: a two-bed bay, the window opposite the door. */
export function createHospitalWard(pool?: ModelAssetPool): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x86948d, roughness: 0.92, emissive: 0xa8bcb0, emissiveIntensity: 0.03 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x6b6660, roughness: 0.8 });
  const steelMat =
    pool?.darkMetalMat ?? new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.7 });
  const linenMat = new THREE.MeshStandardMaterial({ color: 0xd8dee2, roughness: 0.98 });
  const sheetMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.9 });
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x8f9aa0, roughness: 0.85 });

  // A bay, not a hall: 5m across, 4.2m deep, 3m to the ceiling.
  const W = 5.0;
  const D = 4.2;
  const H = 3.0;
  const T = 0.2;

  const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, D), floorMat);
  floor.position.y = 0.06;
  floor.receiveShadow = true;
  g.add(floor);

  const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, y, z);
    m.castShadow = true;
    // Interior walls do not receive the sun's shadow map: inside a roofed room
    // it turned every face away from the window a flat brown.
    m.receiveShadow = false;
    g.add(m);
  };

  // North wall (+z), with the doorway the player walks in through.
  wall(1.95, H, T, -1.525, H / 2, D / 2);
  wall(1.95, H, T, 1.525, H / 2, D / 2);
  wall(1.1, H - 2.2, T, 0, (H + 2.2) / 2, D / 2);
  // South wall (-z), built around the window: 1.8 wide, sill 0.95, head 2.25.
  wall(W, 0.95, T, 0, 0.475, -D / 2);
  wall(W, H - 2.25, T, 0, (H + 2.25) / 2, -D / 2);
  wall((W - 1.8) / 2, 1.3, T, -(1.8 + (W - 1.8) / 2) / 2, 1.6, -D / 2);
  wall((W - 1.8) / 2, 1.3, T, (1.8 + (W - 1.8) / 2) / 2, 1.6, -D / 2);
  // Side walls.
  wall(T, H, D, -W / 2, H / 2, 0);
  wall(T, H, D, W / 2, H / 2, 0);

  // Skirting line where the wall meets the floor.
  [
    { w: W - 0.2, d: 0.05, x: 0, z: -D / 2 + 0.08 },
    { w: W - 0.2, d: 0.05, x: 0, z: D / 2 - 0.08 },
    { w: 0.05, d: D - 0.2, x: -W / 2 + 0.08, z: 0 },
    { w: 0.05, d: D - 0.2, x: W / 2 - 0.08, z: 0 },
  ].forEach((sk) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sk.w, 0.14, sk.d), skirtMat);
    m.position.set(sk.x, 0.13, sk.z);
    g.add(m);
  });

  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(W, 0.16, D), new THREE.MeshStandardMaterial({ color: 0xb9c2c8, roughness: 0.95 }));
  ceiling.position.set(0, H + 0.02, 0);
  ceiling.receiveShadow = true;
  g.add(ceiling);

  // The light the room runs on. Same lamps, same intensities, kept off the
  // ceiling and off the walls of the smaller bay.
  const roomLight = new THREE.PointLight(0xfff2d8, 30, 18, 2);
  roomLight.position.set(-0.8, 2.45, 0.3);
  g.add(roomLight);
  const roomLight2 = new THREE.PointLight(0xfff2d8, 16, 16, 2);
  roomLight2.position.set(1.6, 2.4, -1.2);
  g.add(roomLight2);

  // Corridor beyond the doorway, so the door leads somewhere.
  const corrMat = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, roughness: 0.9 });
  const corrFloor = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 3.0), corrMat);
  corrFloor.position.set(0, 0.05, D / 2 + 1.5);
  g.add(corrFloor);
  const corrCeil = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 3.0), corrMat);
  corrCeil.position.set(0, H - 0.1, D / 2 + 1.5);
  g.add(corrCeil);
  [-1.2, 1.2].forEach((cx) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, H, 3.0), corrMat);
    m.position.set(cx, H / 2, D / 2 + 1.5);
    g.add(m);
  });
  const corrLight = new THREE.PointLight(0xdbeafe, 50, 12, 2);
  corrLight.position.set(0, 2.6, D / 2 + 1.2);
  g.add(corrLight);

  // Fluorescent tube on the ceiling.
  const tube = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.3), new THREE.MeshBasicMaterial({ color: 0xf1f5f9 }));
  tube.position.set(-0.6, H - 0.05, 0.4);
  g.add(tube);

  // Bed one: head against the west wall, on the far side of the room from the
  // door, so the daylight from the window crosses the floor to reach it.
  const bedX = -1.4;
  const bedZ = 0.55;
  const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.2, 1.0), steelMat);
  bedFrame.position.set(bedX, 0.42, bedZ);
  bedFrame.castShadow = true;
  g.add(bedFrame);
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.2, 0.94), linenMat);
  mattress.position.set(bedX, 0.62, bedZ);
  g.add(mattress);
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.98), sheetMat);
  sheet.position.set(bedX + 0.35, 0.72, bedZ);
  g.add(sheet);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.66), linenMat);
  pillow.position.set(bedX - 0.7, 0.74, bedZ);
  g.add(pillow);
  const headboard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 1.0), steelMat);
  headboard.position.set(-W / 2 + 0.1, 0.85, bedZ);
  g.add(headboard);
  [
    [-2.3, 0.15],
    [-2.3, 0.95],
    [-0.5, 0.15],
    [-0.5, 0.95],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), steelMat);
    leg.position.set(lx, 0.21, lz);
    g.add(leg);
  });

  // Bedside table at the head, with a chart on it.
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), steelMat);
  tableTop.position.set(-W / 2 + 0.45, 0.62, 1.35);
  g.add(tableTop);
  const tableLeg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.1), steelMat);
  tableLeg.position.set(-W / 2 + 0.45, 0.3, 1.35);
  g.add(tableLeg);
  const chartPad = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.03, 0.32),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.9 }),
  );
  chartPad.position.set(-W / 2 + 0.45, 0.67, 1.35);
  g.add(chartPad);

  // Drip stand beside the bed, feeding the line over the pillow.
  const ivPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.75, 8), steelMat);
  ivPole.position.set(-W / 2 + 0.35, 0.88, -0.1);
  g.add(ivPole);
  const ivHook = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.03), steelMat);
  ivHook.position.set(-W / 2 + 0.5, 1.72, -0.1);
  g.add(ivHook);
  const ivBag = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.24, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xc9bda0, roughness: 0.6, transparent: true, opacity: 0.72 }),
  );
  ivBag.position.set(-W / 2 + 0.62, 1.42, -0.1);
  const ivShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.08, 0.1, 10),
    new THREE.MeshStandardMaterial({ color: 0xd6c9a6, roughness: 0.85 }),
  );
  ivShade.position.set(-W / 2 + 0.62, 1.58, -0.1);
  g.add(ivBag);
  const ivLine = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.012, 0.012), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
  ivLine.position.set(-W / 2 + 0.9, 1.34, -0.1);
  ivLine.rotation.z = -0.25;
  g.add(ivLine);

  // Chair someone has been sitting in, pulled up beside the bed and turned in.
  const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.48), steelMat);
  chairSeat.position.set(-0.7, 0.46, -0.45);
  chairSeat.rotation.y = 2.55;
  g.add(chairSeat);
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.55, 0.07), steelMat);
  chairBack.position.set(-0.86, 0.74, -0.55);
  chairBack.rotation.y = 2.55;
  g.add(chairBack);
  [
    [-0.85, -0.3],
    [-0.55, -0.3],
    [-0.85, -0.6],
    [-0.55, -0.6],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), steelMat);
    leg.position.set(lx, 0.21, lz);
    g.add(leg);
  });

  // Bed two, against the east wall, behind the curtain.
  const bed2 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.2, 1.0), steelMat);
  bed2.position.set(1.4, 0.42, -0.75);
  g.add(bed2);
  const mattress2 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.2, 0.94), linenMat);
  mattress2.position.set(1.4, 0.62, -0.75);
  g.add(mattress2);
  const pillow2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.66), linenMat);
  pillow2.position.set(2.1, 0.74, -0.75);
  g.add(pillow2);

  // The curtain between the bays: rail across the ceiling, curtain drawn back
  // so it is in the doorway view without hiding the second bed.
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.0, 8), steelMat);
  rail.position.set(0.9, 2.62, 0.05);
  rail.rotation.z = Math.PI / 2;
  g.add(rail);
  const curtain = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 2.1),
    new THREE.MeshStandardMaterial({ color: 0x9fd3d8, roughness: 0.95, side: THREE.DoubleSide }),
  );
  curtain.position.set(1.9, 1.55, 0.05);
  g.add(curtain);

  // Something on the floor at the edge of the room.
  const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.42, 10), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7 }));
  bin.position.set(-W / 2 + 0.35, 0.33, -1.55);
  g.add(bin);
  const bag = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.26, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 }),
  );
  bag.position.set(1.95, 0.25, 0.55);
  bag.rotation.y = 0.3;
  g.add(bag);

  // Dawn outside the window, on the south wall opposite the door.
  // Dawn behind the window: a gradient from deep blue to a warm horizon, the sun
  // coming up behind the skyline, and the city sitting on it. Painted into a
  // canvas so it is one image with no hard seams.
  const dawnCanvas = document.createElement('canvas');
  dawnCanvas.width = 256;
  dawnCanvas.height = 176;
  const dctx = dawnCanvas.getContext('2d');
  if (dctx) {
    const sky = dctx.createLinearGradient(0, 0, 0, 176);
    sky.addColorStop(0, '#14304c');
    sky.addColorStop(0.38, '#3f6b96');
    sky.addColorStop(0.62, '#8f9db0');
    sky.addColorStop(0.76, '#e09163');
    sky.addColorStop(0.87, '#f7c98a');
    sky.addColorStop(1, '#fde6bd');
    dctx.fillStyle = sky;
    dctx.fillRect(0, 0, 256, 176);
    const glow = dctx.createRadialGradient(168, 132, 1, 168, 132, 78);
    glow.addColorStop(0, 'rgba(255,246,214,0.98)');
    glow.addColorStop(0.45, 'rgba(255,214,150,0.55)');
    glow.addColorStop(1, 'rgba(255,190,120,0)');
    dctx.fillStyle = glow;
    dctx.fillRect(0, 30, 256, 146);
    // Skyline on the horizon: uneven widths and heights, some blocks touching
    // and overlapping so it reads as a city and not as a bar chart, with a
    // scatter of lit windows in the taller ones.
    let bx = -6;
    let seed = 13;
    const towers: Array<{ x: number; w: number; h: number }> = [];
    while (bx < 256) {
      seed = (seed * 73 + 29) % 101;
      const bw = 4 + (seed % 23);
      seed = (seed * 41 + 11) % 89;
      const bh = 8 + (seed % 52);
      towers.push({ x: bx, w: bw, h: bh });
      bx += bw - 1 + (seed % 4);
    }
    // Back row first, slightly lighter, so the front row has depth behind it.
    dctx.fillStyle = '#26313f';
    towers.forEach((t) => dctx.fillRect(t.x + 2, 176 - t.h - 4, t.w, t.h + 4));
    dctx.fillStyle = '#141d28';
    towers.forEach((t) => dctx.fillRect(t.x, 176 - t.h, t.w, t.h));
    // Lit windows in the taller blocks.
    dctx.fillStyle = 'rgba(255,214,150,0.85)';
    towers.forEach((t, i) => {
      if (t.h < 22) return;
      const cols = Math.max(1, Math.floor(t.w / 5));
      const rows = Math.max(1, Math.floor(t.h / 7));
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          if (((i * 7 + c * 3 + r * 5) % 5) !== 0) continue;
          dctx.fillRect(t.x + 2 + c * 5, 176 - t.h + 3 + r * 7, 2, 3);
        }
      }
    });
  }
  const dawnTex = new THREE.CanvasTexture(dawnCanvas);
  dawnTex.colorSpace = THREE.SRGBColorSpace;
  dawnTex.needsUpdate = true;
  const dawn = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.36), new THREE.MeshBasicMaterial({ map: dawnTex }));
  dawn.position.set(0, 1.61, -D / 2 - 0.16);
  g.add(dawn);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.6 });
  [
    { w: 0.1, h: 1.4, d: 0.1, x: -0.9, y: 1.6, z: -D / 2 - 0.08 },
    { w: 0.1, h: 1.4, d: 0.1, x: 0.9, y: 1.6, z: -D / 2 - 0.08 },
    { w: 1.9, h: 0.1, d: 0.1, x: 0, y: 2.28, z: -D / 2 - 0.08 },
    { w: 1.9, h: 0.1, d: 0.1, x: 0, y: 0.92, z: -D / 2 - 0.08 },
  ].forEach((f) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(f.w, f.h, f.d), frameMat);
    m.position.set(f.x, f.y, f.z);
    g.add(m);
  });

  // Wall clock over bed one, and a chart board on the east wall.
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  clockFace.position.set(-W / 2 + 0.12, 2.35, 0.55);
  clockFace.rotation.y = Math.PI / 2;
  g.add(clockFace);
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.01), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
  hourHand.position.set(-W / 2 + 0.11, 2.38, 0.55);
  hourHand.rotation.y = Math.PI / 2;
  g.add(hourHand);
  const chart = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.58), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.9 }));
  chart.position.set(W / 2 - 0.12, 1.6, -1.2);
  chart.rotation.y = -Math.PI / 2;
  g.add(chart);

  return g;
}
