import * as THREE from 'three';
import { fbm2, valueNoise2 } from './noise';

export interface SkyPalette {
  zenith: number;
  horizon: number;
  ground: number;
  sun: number;
  sunIntensity: number;
  /** Scale on the sun's glow. Daylight wants a small disc, not a bokeh ball. */
  sunHalo?: number;
  cloud: number;
  cloudCoverage: number;
  haze: number;
  /** Exposure used when baking the environment map (keeps reflections readable). */
  envIntensity: number;
  /**
   * How quickly the zenith colour arrives above the horizon. At night the
   * visible sky is only about 20 degrees tall, so a slow ramp leaves the whole
   * frame on the horizon colour and the dome reads flat.
   */
  zenithPower?: number;
}

const DOME_RADIUS = 300;

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w * 0.999999;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunColor;
uniform vec3 uCloudColor;
uniform float uSunIntensity;
uniform float uSunHalo;
uniform float uSunSize;
uniform float uCloudCoverage;
uniform float uHaze;
uniform vec3 uFogColor;
uniform float uZenithPower;
uniform float uTime;
uniform vec3 uSunDir;
uniform sampler2D uCloudTex;
varying vec3 vDir;

const float PI = 3.14159265359;

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y, -1.0, 1.0);

  // Vertical gradient: horizon glow band, zenith above, dull ground below.
  float up = clamp(h, 0.0, 1.0);
  // A slower ramp than 1.35: at eye level the whole upper frame sat within a few
  // degrees of the horizon, so almost all of it took the horizon colour and the
  // sky read as one flat band. 0.8 brings the zenith in sooner without a seam.
  vec3 sky = mix(uHorizon, uZenith, pow(up, uZenithPower));
  sky = mix(sky, uGround, smoothstep(0.0, -0.25, h));

  // Sun disk + halo.
  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  float disk = smoothstep(1.0 - uSunSize, 1.0 - uSunSize * 0.35, sunDot);
  float halo = (pow(sunDot, 24.0) * 0.5 + pow(sunDot, 5.0) * 0.08) * uSunHalo;
  vec3 sunLight = uSunColor * (disk * uSunIntensity + halo);

  // Horizon haze. The old band was 4 degrees tall and 8% brighter than the
  // horizon colour, so out at sea it read as a pale stripe hanging between the
  // water and the sky: a band where the two should meet. Now the haze fades
  // over about 20 degrees and converges on the scene fog colour, which is also
  // what the water fogs to, so the sea meets the sky without a seam.
  // Two parts: a tight seam that pins the waterline to the fog colour, and a
  // gentle broad lift. One broad band alone desaturated the whole sky, because
  // at eye level the visible sky is only about 20 degrees tall.
  float seam = exp(-abs(h) * 22.0) * 0.95;
  float broad = exp(-abs(h) * 3.6) * uHaze;
  sky = mix(sky, uFogColor, clamp(seam + broad * 0.9, 0.0, 0.95));

  // Baked cloud sheet, scrolling slowly.
  vec2 cuv = vec2(atan(dir.z, dir.x) / (2.0 * PI) + 0.5, acos(clamp(dir.y, -1.0, 1.0)) / PI);
  float cloudA = texture2D(uCloudTex, cuv + vec2(uTime * 0.004, 0.0)).r;
  float cloudB = texture2D(uCloudTex, cuv * 1.7 + vec2(uTime * 0.007, 0.02)).r;
  float clouds = smoothstep(0.55, 1.0, cloudA * 0.65 + cloudB * 0.45) * smoothstep(-0.05, 0.25, h) * uCloudCoverage;
  sky = mix(sky, uCloudColor + uSunColor * pow(sunDot, 4.0) * 0.35, clouds * 0.6);

  gl_FragColor = vec4(sky + sunLight, 1.0);
}
`;

function makeCloudTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Wrap horizontally so the seam is invisible.
      const u = (x / w) * Math.PI * 2;
      const nx = Math.cos(u) * 2.2;
      const ny = Math.sin(u) * 2.2;
      const v = y / h;
      let n = fbm2(nx * 1.4 + 11.3, ny * 1.4 + v * 5.5, 5);
      n = n * 0.75 + valueNoise2(nx * 6.0 + 3.1, ny * 6.0 + v * 14.0) * 0.25;
      const band = Math.sin(v * Math.PI);
      const value = Math.max(0, Math.min(255, (n * 0.85 + 0.2) * band * 255));
      const idx = (y * w + x) * 4;
      img.data[idx] = value;
      img.data[idx + 1] = value;
      img.data[idx + 2] = value;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural HDR sky: a camera-locked dome with a real sun disk, plus a PMREM
 * environment map baked from that same dome so reflections and ambient light
 * match what the player sees.
 */
export class SkySystem {
  public readonly dome: THREE.Mesh;
  public envMap: THREE.Texture | null = null;
  private renderer: THREE.WebGLRenderer;
  private pmrem: THREE.PMREMGenerator;
  private material: THREE.ShaderMaterial;
  private cloudTex: THREE.CanvasTexture;
  private cache = new Map<string, THREE.Texture>();
  private lastKey = '';

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.cloudTex = makeCloudTexture();

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x1b3b6f) },
        uHorizon: { value: new THREE.Color(0xd97757) },
        uGround: { value: new THREE.Color(0x1e293b) },
        uSunColor: { value: new THREE.Color(0xffd7a3) },
        uCloudColor: { value: new THREE.Color(0xfff1e0) },
        uSunIntensity: { value: 18 },
        uSunHalo: { value: 1.0 },
        uSunSize: { value: 0.00055 },
        uCloudCoverage: { value: 0.5 },
        uHaze: { value: 0.35 },
        uFogColor: { value: new THREE.Color(0xb2c3d2) },
        uZenithPower: { value: 0.8 },
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.7, 0.3, 0.4) },
        uCloudTex: { value: this.cloudTex },
      },
    });

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_RADIUS, 32, 20), this.material);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1000;
    this.dome.matrixAutoUpdate = true;
  }

  /** Rebuild colours + bake a fresh environment map for this palette. */
  apply(palette: SkyPalette, sunDir: THREE.Vector3, fogColor?: number) {
    const u = this.material.uniforms;
    (u.uZenith.value as THREE.Color).setHex(palette.zenith);
    (u.uHorizon.value as THREE.Color).setHex(palette.horizon);
    (u.uGround.value as THREE.Color).setHex(palette.ground);
    (u.uSunColor.value as THREE.Color).setHex(palette.sun);
    (u.uCloudColor.value as THREE.Color).setHex(palette.cloud);
    u.uSunIntensity.value = palette.sunIntensity;
    u.uSunHalo.value = palette.sunHalo ?? 1.0;
    u.uCloudCoverage.value = palette.cloudCoverage;
    u.uHaze.value = palette.haze;
    if (fogColor !== undefined) (u.uFogColor.value as THREE.Color).setHex(fogColor);
    u.uZenithPower.value = palette.zenithPower ?? 0.8;
    (u.uSunDir.value as THREE.Vector3).copy(sunDir).normalize();

    const key = [
      palette.zenith,
      palette.horizon,
      palette.ground,
      palette.sun,
      palette.sunIntensity,
      palette.sunHalo ?? 1.0,
      palette.cloud,
      palette.cloudCoverage,
      palette.haze,
      sunDir.x.toFixed(3),
      sunDir.y.toFixed(3),
      sunDir.z.toFixed(3),
    ].join('|');

    if (key === this.lastKey && this.envMap) return;
    this.lastKey = key;

    const cached = this.cache.get(key);
    if (cached) {
      this.envMap = cached;
      return;
    }

    try {
      // Bake the dome on its own so the environment is pure sky.
      const tmp = new THREE.Scene();
      const probeDome = new THREE.Mesh(this.dome.geometry, this.material);
      probeDome.frustumCulled = false;
      tmp.add(probeDome);
      const rt = this.pmrem.fromScene(tmp, 0, 1, DOME_RADIUS * 2);
      const tex = rt.texture;
      tex.colorSpace = THREE.LinearSRGBColorSpace;
      this.envMap = tex;
      this.cache.set(key, tex);
      if (this.cache.size > 6) {
        const oldest = this.cache.keys().next().value as string;
        if (oldest && oldest !== key) {
          this.cache.get(oldest)?.dispose();
          this.cache.delete(oldest);
        }
      }
    } catch {
      this.envMap = null;
    }
  }

  update(time: number, cameraPos: THREE.Vector3) {
    this.material.uniforms.uTime.value = time;
    this.dome.position.copy(cameraPos);
  }

  dispose() {
    this.dome.geometry.dispose();
    this.material.dispose();
    this.cloudTex.dispose();
    this.cache.forEach((t) => t.dispose());
    this.cache.clear();
    this.pmrem.dispose();
  }
}
