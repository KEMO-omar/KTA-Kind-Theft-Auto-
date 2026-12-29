import * as THREE from 'three';

/**
 * Planar reflection for the sea: renders the world once more from a camera
 * mirrored across the water plane into a small render target. Off by default on
 * phones (see quality.ts) because it is a second scene pass.
 */
export class PlanarReflection {
  public texture: THREE.Texture | null = null;
  public enabled = true;

  private renderer: THREE.WebGLRenderer;
  private rt: THREE.WebGLRenderTarget;
  private mirrorCamera = new THREE.PerspectiveCamera();
  private textureMatrix = new THREE.Matrix4();
  private normal = new THREE.Vector3(0, 1, 0);
  private planePoint = new THREE.Vector3(0, 0, 0);
  private cameraPos = new THREE.Vector3();
  private rotation = new THREE.Matrix4();
  private lookAt = new THREE.Vector3();
  private target = new THREE.Vector3();
  private view = new THREE.Vector3();
  private up = new THREE.Vector3();
  private tmpMat = new THREE.Matrix4();
  private width = 1;
  private height = 1;
  private frameSkip = 0;

  constructor(renderer: THREE.WebGLRenderer, scale = 0.5) {
    this.renderer = renderer;
    this.scale = scale;
    this.rt = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    this.rt.texture.colorSpace = THREE.NoColorSpace;
    this.texture = this.rt.texture;
  }

  private scale: number;

  setSize(width: number, height: number) {
    this.width = Math.max(2, Math.floor(width * this.scale));
    this.height = Math.max(2, Math.floor(height * this.scale));
    this.rt.setSize(this.width, this.height);
  }

  /**
   * Renders the mirrored view. `hide` objects (the water itself) are skipped.
   * Returns the matrix that maps world positions into reflection UV space.
   */
  update(scene: THREE.Scene, camera: THREE.PerspectiveCamera, planeY: number, hide: THREE.Object3D[]) {
    if (!this.enabled) return null;

    this.frameSkip = (this.frameSkip + 1) % 2;
    if (this.frameSkip !== 0) return this.textureMatrix;

    this.planePoint.set(0, planeY, 0);
    this.cameraPos.setFromMatrixPosition(camera.matrixWorld);
    this.rotation.extractRotation(camera.matrixWorld);

    this.view.subVectors(this.planePoint, this.cameraPos);
    if (this.view.dot(this.normal) > 0) return null; // camera under the water

    this.view.reflect(this.normal).negate().add(this.planePoint);

    this.lookAt.set(0, 0, -1).applyMatrix4(this.rotation).add(this.cameraPos);
    this.target.subVectors(this.planePoint, this.lookAt);
    this.target.reflect(this.normal).negate().add(this.planePoint);

    this.mirrorCamera.position.copy(this.view);
    this.up.set(0, 1, 0).applyMatrix4(this.rotation).reflect(this.normal);
    this.mirrorCamera.up.copy(this.up);
    this.mirrorCamera.lookAt(this.target);
    this.mirrorCamera.far = camera.far;
    this.mirrorCamera.near = camera.near;
    this.mirrorCamera.fov = camera.fov;
    this.mirrorCamera.aspect = camera.aspect;
    this.mirrorCamera.updateProjectionMatrix();
    this.mirrorCamera.updateMatrixWorld();

    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0,
    );
    this.textureMatrix.multiply(this.mirrorCamera.projectionMatrix);
    this.textureMatrix.multiply(this.mirrorCamera.matrixWorldInverse);

    const visibilities = hide.map((o) => o.visible);
    hide.forEach((o) => (o.visible = false));

    const prevTarget = this.renderer.getRenderTarget();
    const prevShadow = this.renderer.shadowMap.autoUpdate;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.clear();
    this.renderer.render(scene, this.mirrorCamera);
    this.renderer.setRenderTarget(prevTarget);
    this.renderer.shadowMap.autoUpdate = prevShadow;

    hide.forEach((o, i) => (o.visible = visibilities[i]));
    return this.textureMatrix;
  }

  dispose() {
    this.rt.dispose();
  }
}
