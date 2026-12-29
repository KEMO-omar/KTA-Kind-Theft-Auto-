import * as THREE from 'three';

/**
 * Small hand-written HDR post pipeline: bloom, screen-space god rays, colour
 * grading, vignette, grain and a speed-driven motion blur. Built instead of
 * three's EffectComposer so the whole chain is 4 quarter-res passes plus one
 * full-res composite, which keeps it affordable on phones.
 */

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BRIGHT_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float l = max(c.r, max(c.g, c.b));
  float w = smoothstep(uThreshold, uThreshold + uKnee, l);
  gl_FragColor = vec4(c * w, 1.0);
}
`;

const BLUR_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uDirection;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
  sum += texture2D(tDiffuse, vUv + uDirection * 1.384615).rgb * 0.316216;
  sum += texture2D(tDiffuse, vUv - uDirection * 1.384615).rgb * 0.316216;
  sum += texture2D(tDiffuse, vUv + uDirection * 3.230769).rgb * 0.070270;
  sum += texture2D(tDiffuse, vUv - uDirection * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(sum, 1.0);
}
`;

const RAYS_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uSun;
uniform float uDensity;
varying vec2 vUv;
void main() {
  vec2 delta = (uSun - vUv) * uDensity;
  vec2 uv = vUv;
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  for (int i = 0; i < 12; i++) {
    float t = float(i) / 11.0;
    // Exponential falloff keeps the shafts close to the sun instead of
    // smearing a bright wedge across the whole frame.
    float w = exp(-t * 3.4);
    sum += texture2D(tDiffuse, clamp(uv, vec2(0.001), vec2(0.999))).rgb * w;
    weight += w;
    uv += delta;
  }
  gl_FragColor = vec4(sum / max(weight, 0.0001), 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tRays;
uniform vec2 uSun;
uniform float uSunVisible;
uniform float uExposure;
uniform float uBloom;
uniform float uRays;
uniform float uContrast;
uniform float uSaturation;
uniform float uVignette;
uniform float uGrain;
uniform float uTime;
uniform float uMotionBlur;
uniform float uAspect;
uniform vec3 uLift;
uniform vec3 uGamma;
uniform vec3 uGain;
uniform vec3 uTint;
varying vec2 vUv;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 sampleScene(vec2 uv) {
  return texture2D(tScene, clamp(uv, vec2(0.0015), vec2(0.9985))).rgb;
}

void main() {
  vec2 uv = vUv;
  vec3 color;

  if (uMotionBlur > 0.002) {
    vec2 toCenter = uv - 0.5;
    toCenter.x *= uAspect;
    float amount = uMotionBlur * 0.075;
    vec3 acc = vec3(0.0);
    float wsum = 0.0;
    for (int i = 0; i < 8; i++) {
      float t = float(i) / 7.0;
      float w = 1.0 - t * 0.75;
      acc += sampleScene(uv - toCenter * amount * t) * w;
      wsum += w;
    }
    color = acc / wsum;
  } else {
    color = sampleScene(uv);
  }

  if (uBloom > 0.001) color += texture2D(tBloom, uv).rgb * uBloom;
  if (uRays > 0.001) {
    // Only let shafts sit on bright (sky) pixels, otherwise they smear over the
    // road and read as vertical white bars.
    float skyMask = smoothstep(0.3, 0.85, dot(color, vec3(0.2126, 0.7152, 0.0722)));
    color += texture2D(tRays, uv).rgb * uRays * uSunVisible * skyMask;
  }

  color = acesFilm(color * uExposure);

  color = pow(max(color, vec3(0.0)), vec3(1.0 / max(uGamma.x, 0.05)));
  color = color * uGain + uLift;

  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luma), color, uSaturation);
  color = (color - 0.5) * uContrast + 0.5;
  color *= uTint;

  float d = distance(vUv, vec2(0.5));
  color *= 1.0 - uVignette * smoothstep(0.32, 0.92, d * 1.25);

  float grain = fract(sin(dot(vUv * vec2(1234.5, 9876.5) + uTime, vec2(12.9898, 78.233))) * 43758.5453);
  color += (grain - 0.5) * uGrain;

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  #include <colorspace_fragment>
}
`;

export interface GradeSettings {
  exposure: number;
  bloom: number;
  bloomThreshold: number;
  rays: number;
  contrast: number;
  saturation: number;
  vignette: number;
  grain: number;
  lift: THREE.Color;
  gamma: number;
  gain: THREE.Color;
  tint: THREE.Color;
}

export interface FrameState {
  sunScreen: THREE.Vector2;
  sunVisible: number;
  speed: number;
  time: number;
}

export class PostFx {
  public enabled = true;
  public bloomEnabled = true;
  public raysEnabled = true;
  public motionBlurEnabled = true;
  public grade: GradeSettings = {
    exposure: 1.05,
    bloom: 0.55,
    bloomThreshold: 0.95,
    rays: 0.9,
    contrast: 1.04,
    saturation: 1.06,
    vignette: 0.28,
    grain: 0.02,
    lift: new THREE.Color(0, 0, 0),
    gamma: 1.0,
    gain: new THREE.Color(1, 1, 1),
    tint: new THREE.Color(1, 1, 1),
  };

  private renderer: THREE.WebGLRenderer;
  private sceneRT: THREE.WebGLRenderTarget;
  private bloomA: THREE.WebGLRenderTarget;
  private bloomB: THREE.WebGLRenderTarget;
  private raysRT: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quadScene = new THREE.Scene();
  private brightMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private raysMat: THREE.ShaderMaterial;
  private compositeMat: THREE.ShaderMaterial;
  private width = 1;
  private height = 1;
  private samples = 0;
  private pixelRatio = 1;

  constructor(renderer: THREE.WebGLRenderer, samples = 0) {
    this.renderer = renderer;
    this.samples = samples;

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    };
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, { ...rtOpts, samples });
    this.sceneRT.texture.colorSpace = THREE.NoColorSpace;
    this.bloomA = new THREE.WebGLRenderTarget(1, 1, { ...rtOpts, depthBuffer: false });
    this.bloomB = new THREE.WebGLRenderTarget(1, 1, { ...rtOpts, depthBuffer: false });
    this.raysRT = new THREE.WebGLRenderTarget(1, 1, { ...rtOpts, depthBuffer: false });

    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: BRIGHT_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 0.95 },
        uKnee: { value: 0.45 },
      },
    });

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uDirection: { value: new THREE.Vector2() },
      },
    });

    this.raysMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: RAYS_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uSun: { value: new THREE.Vector2(0.5, 0.6) },
        uDensity: { value: 0.3 },
      },
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: this.sceneRT.texture },
        tBloom: { value: this.bloomA.texture },
        tRays: { value: this.raysRT.texture },
        uSun: { value: new THREE.Vector2(0.5, 0.6) },
        uSunVisible: { value: 1 },
        uExposure: { value: 1.05 },
        uBloom: { value: 0.55 },
        uRays: { value: 0.9 },
        uContrast: { value: 1.04 },
        uSaturation: { value: 1.06 },
        uVignette: { value: 0.28 },
        uGrain: { value: 0.02 },
        uTime: { value: 0 },
        uMotionBlur: { value: 0 },
        uAspect: { value: 1 },
        uLift: { value: new THREE.Color(0, 0, 0) },
        uGamma: { value: new THREE.Color(1, 1, 1) },
        uGain: { value: new THREE.Color(1, 1, 1) },
        uTint: { value: new THREE.Color(1, 1, 1) },
      },
    });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compositeMat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  setMsaa(samples: number) {
    if (samples === this.samples) return;
    this.samples = samples;
    this.sceneRT.dispose();
    const opts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      samples,
    };
    this.sceneRT = new THREE.WebGLRenderTarget(this.width, this.height, opts);
    this.sceneRT.texture.colorSpace = THREE.NoColorSpace;
    (this.compositeMat.uniforms.tScene.value as THREE.Texture) = this.sceneRT.texture;
  }

  setSize(width: number, height: number, pixelRatio: number) {
    this.pixelRatio = pixelRatio;
    this.width = Math.max(2, Math.floor(width * pixelRatio));
    this.height = Math.max(2, Math.floor(height * pixelRatio));
    this.sceneRT.setSize(this.width, this.height);
    const bw = Math.max(2, Math.floor(this.width / 4));
    const bh = Math.max(2, Math.floor(this.height / 4));
    this.bloomA.setSize(bw, bh);
    this.bloomB.setSize(bw, bh);
    this.raysRT.setSize(bw, bh);
    (this.compositeMat.uniforms.uAspect.value as number) = this.width / this.height;
  }

  private blit(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCamera);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, frame: FrameState) {
    const renderer = this.renderer;
    const g = this.grade;

    renderer.setRenderTarget(this.sceneRT);
    renderer.clear();
    renderer.render(scene, camera);

    if (this.bloomEnabled) {
      this.brightMat.uniforms.tDiffuse.value = this.sceneRT.texture;
      this.brightMat.uniforms.uThreshold.value = g.bloomThreshold;
      this.blit(this.brightMat, this.bloomA);

      const bw = this.bloomA.width;
      const bh = this.bloomA.height;
      this.blurMat.uniforms.tDiffuse.value = this.bloomA.texture;
      (this.blurMat.uniforms.uDirection.value as THREE.Vector2).set(1 / bw, 0);
      this.blit(this.blurMat, this.bloomB);

      this.blurMat.uniforms.tDiffuse.value = this.bloomB.texture;
      (this.blurMat.uniforms.uDirection.value as THREE.Vector2).set(0, 1 / bh);
      this.blit(this.blurMat, this.bloomA);
    }

    if (this.raysEnabled) {
      this.raysMat.uniforms.tDiffuse.value = this.bloomEnabled ? this.bloomA.texture : this.sceneRT.texture;
      (this.raysMat.uniforms.uSun.value as THREE.Vector2).copy(frame.sunScreen);
      this.blit(this.raysMat, this.raysRT);
    }

    const u = this.compositeMat.uniforms;
    (u.uSun.value as THREE.Vector2).copy(frame.sunScreen);
    u.uSunVisible.value = this.raysEnabled ? frame.sunVisible : 0;
    u.uExposure.value = g.exposure;
    u.uBloom.value = this.bloomEnabled ? g.bloom : 0;
    u.uRays.value = this.raysEnabled ? g.rays : 0;
    u.uContrast.value = g.contrast;
    u.uSaturation.value = g.saturation;
    u.uVignette.value = g.vignette;
    u.uGrain.value = g.grain;
    u.uTime.value = frame.time;
    u.uMotionBlur.value = this.motionBlurEnabled ? frame.speed : 0;
    (u.uLift.value as THREE.Color).copy(g.lift);
    (u.uGamma.value as THREE.Color).setScalar(g.gamma);
    (u.uGain.value as THREE.Color).copy(g.gain);
    (u.uTint.value as THREE.Color).copy(g.tint);

    this.blit(this.compositeMat, null);
  }

  dispose() {
    this.sceneRT.dispose();
    this.bloomA.dispose();
    this.bloomB.dispose();
    this.raysRT.dispose();
    this.quad.geometry.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
    this.raysMat.dispose();
    this.compositeMat.dispose();
  }
}
