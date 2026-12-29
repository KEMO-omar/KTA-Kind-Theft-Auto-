import * as THREE from 'three';
import { CityTextures } from './textures';

const VERT = /* glsl */ `
uniform float uTime;
uniform float uDisplacement;
uniform float uWaveHeight;
uniform mat4 uTextureMatrix;
uniform float uHasReflect;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec4 vReflectCoord;
varying float vCrest;

#include <fog_pars_vertex>

float waveHeight(vec2 p, float t) {
  float h = 0.0;
  h += sin(p.x * 0.085 + t * 1.05) * 0.62;
  h += sin(p.y * 0.128 - t * 1.35) * 0.38;
  h += sin((p.x + p.y) * 0.061 + t * 0.72) * 0.46;
  h += sin((p.x - p.y * 0.6) * 0.145 + t * 1.9) * 0.16;
  // Ridged chop: sharp crests instead of smooth sine hills.
  float r = 1.0 - abs(sin(p.x * 0.17 + p.y * 0.11 + t * 0.95));
  h += r * r * 0.55;
  return h;
}

void main() {
  vec3 pos = position;
  float h = 0.0;
  if (uDisplacement > 0.5) {
    h = waveHeight(pos.xy, uTime) * uWaveHeight;
    pos.z += h;
  }

  float e = 0.9;
  float h0 = waveHeight(pos.xy, uTime);
  float hx = waveHeight(pos.xy + vec2(e, 0.0), uTime);
  float hy = waveHeight(pos.xy + vec2(0.0, e), uTime);
  vec3 nLocal = normalize(vec3(-(hx - h0) / e, -(hy - h0) / e, 1.0));
  vNormalW = normalize(mat3(modelMatrix) * nLocal);
  vCrest = clamp(h * 0.5 + 0.5, 0.0, 1.0);

  vec4 world = modelMatrix * vec4(pos, 1.0);
  vWorldPos = world.xyz;
  vReflectCoord = uTextureMatrix * world;

  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;

  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform sampler2D tWaterColor;
uniform sampler2D tNormalA;
uniform sampler2D tNormalB;
uniform sampler2D tReflect;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uSkyColor;
uniform float uTime;
uniform float uReflectionStrength;
uniform float uHasReflect;
varying vec3 vWorldPos;
varying vec3 vNormalW;
varying vec4 vReflectCoord;
varying float vCrest;

#include <fog_pars_fragment>

void main() {
  vec2 uv = vWorldPos.xz * 0.22;
  vec3 nA = texture2D(tNormalA, uv + vec2(uTime * 0.012, uTime * 0.007)).xyz * 2.0 - 1.0;
  vec3 nB = texture2D(tNormalB, uv * 1.63 - vec2(uTime * 0.009, uTime * 0.015)).xyz * 2.0 - 1.0;
  vec2 detail = (nA.xy + nB.xy) * 0.5;

  vec3 N = normalize(vNormalW + vec3(detail.x, 0.0, detail.y) * 1.15);
  vec3 V = normalize(cameraPosition - vWorldPos);

  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  fresnel = mix(0.35, 1.0, fresnel);

  vec2 ruv = vReflectCoord.xy / max(vReflectCoord.w, 0.0001);
  ruv += detail * 0.05;
  vec3 reflection = uSkyColor;
  if (uHasReflect > 0.5) {
    reflection = texture2D(tReflect, clamp(ruv, vec2(0.002), vec2(0.998))).rgb;
  }

  vec3 base = mix(uDeep, uShallow, clamp(vCrest * 0.55 + 0.45, 0.0, 1.0));
  base *= 0.55 + texture2D(tWaterColor, uv * 0.35).rgb * 1.4;

  // The mirrored render is a hard, dark mirror at grazing angles, so pull it
  // toward the sky tint: water reads as water instead of a black void.
  reflection = mix(reflection, uSkyColor * 1.1, 0.45);
  vec3 color = mix(base * 1.15, reflection, clamp(fresnel * uReflectionStrength, 0.0, 1.0));

  vec3 H = normalize(normalize(uSunDir) + V);
  float spec = pow(max(dot(N, H), 0.0), 240.0);
  color += uSunColor * spec * 4.0;

  // Foam on the crests near the shore.
  float foam = smoothstep(0.72, 0.95, vCrest) * 0.35;
  color += vec3(foam) * 0.6;

  gl_FragColor = vec4(color, 1.0);
  #include <fog_fragment>
}
`;

export interface WaterUniforms {
  uTime: { value: number };
  uDisplacement: { value: number };
  uWaveHeight: { value: number };
  uTextureMatrix: { value: THREE.Matrix4 };
  uHasReflect: { value: number };
  uReflect: { value: THREE.Texture | null };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uShallow: { value: THREE.Color };
  uDeep: { value: THREE.Color };
  uSkyColor: { value: THREE.Color };
  uReflectionStrength: { value: number };
}

export function createWaterMaterial(textures: CityTextures): {
  material: THREE.ShaderMaterial;
  uniforms: WaterUniforms;
} {
  const uniforms: WaterUniforms = {
    uTime: { value: 0 },
    uDisplacement: { value: 1 },
    uWaveHeight: { value: 0.22 },
    uTextureMatrix: { value: new THREE.Matrix4() },
    uHasReflect: { value: 0 },
    uReflect: { value: null },
    uSunDir: { value: new THREE.Vector3(0.7, 0.4, 0.3) },
    uSunColor: { value: new THREE.Color(0xffd7a3) },
    uShallow: { value: new THREE.Color(0x1a7f8c) },
    uDeep: { value: new THREE.Color(0x08313f) },
    uSkyColor: { value: new THREE.Color(0x9fc4d8) },
    uReflectionStrength: { value: 0.75 },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: true,
    uniforms: {
      ...uniforms,
      tWaterColor: { value: textures.water },
      tNormalA: { value: textures.waterNormalA },
      tNormalB: { value: textures.waterNormalB },
    },
  });

  // ShaderMaterial with fog:true needs these slots present for three's
  // refreshFogUniforms(); the renderer fills them from scene.fog each frame.
  material.uniforms.fogColor = { value: new THREE.Color(0xffffff) };
  material.uniforms.fogDensity = { value: 0.003 };
  material.uniforms.fogNear = { value: 1 };
  material.uniforms.fogFar = { value: 1000 };

  return { material, uniforms };
}
