import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Collects the small props of an interior fit-out and merges them per material
 * at the end, so a room dressed with a hundred boxes still costs a handful of
 * draw calls on a phone. Everything added here is static: nothing in a fit-out
 * animates, so merging is free.
 */
export class FitOutBatch {
  private buckets: Array<{ mat: THREE.Material; geos: THREE.BufferGeometry[] }> = [];
  private index = new Map<THREE.Material, number>();

  add(geo: THREE.BufferGeometry, mat: THREE.Material, matrix?: THREE.Matrix4) {
    if (matrix) geo.applyMatrix4(matrix);
    let i = this.index.get(mat);
    if (i === undefined) {
      i = this.buckets.length;
      this.index.set(mat, i);
      this.buckets.push({ mat, geos: [] });
    }
    this.buckets[i].geos.push(geo);
  }

  box(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    this.add(geo, mat);
  }

  /** Vertical cylinder, or a disc when `h` is thin. */
  cyl(
    mat: THREE.Material,
    rTop: number,
    rBot: number,
    h: number,
    seg: number,
    x: number,
    y: number,
    z: number,
    rot?: { x?: number; y?: number; z?: number },
  ) {
    const geo = new THREE.CylinderGeometry(rTop, rBot, h, seg);
    if (rot?.x) geo.rotateX(rot.x);
    if (rot?.z) geo.rotateZ(rot.z);
    if (rot?.y) geo.rotateY(rot.y);
    geo.translate(x, y, z);
    this.add(geo, mat);
  }

  cone(mat: THREE.Material, r: number, h: number, seg: number, x: number, y: number, z: number, rot?: { x?: number; z?: number }) {
    const geo = new THREE.ConeGeometry(r, h, seg);
    if (rot?.x) geo.rotateX(rot.x);
    if (rot?.z) geo.rotateZ(rot.z);
    geo.translate(x, y, z);
    this.add(geo, mat);
  }

  sphere(mat: THREE.Material, r: number, seg: number, x: number, y: number, z: number) {
    const geo = new THREE.SphereGeometry(r, seg, Math.max(3, seg - 2));
    geo.translate(x, y, z);
    this.add(geo, mat);
  }

  /** A quad facing +z, rotated by `ry` about its centre. */
  plane(mat: THREE.Material, w: number, h: number, x: number, y: number, z: number, ry = 0, rx = 0) {
    const geo = new THREE.PlaneGeometry(w, h);
    if (rx) geo.rotateX(rx);
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    this.add(geo, mat);
  }

  flush(group: THREE.Group) {
    for (const bucket of this.buckets) {
      if (bucket.geos.length === 0) continue;
      const merged = mergeGeometries(bucket.geos, false);
      bucket.geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, bucket.mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.buckets = [];
    this.index.clear();
  }
}

/** Builds a canvas texture from a 2D drawing pass. */
export function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
