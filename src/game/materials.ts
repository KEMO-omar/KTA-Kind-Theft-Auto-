import * as THREE from 'three';

/**
 * Edge wear: a cheap fresnel-driven, noise-modulated brightening of grazing
 * angles. Applied through onBeforeCompile so it works on the existing
 * MeshStandardMaterial instances without swapping shaders or adding a pass.
 */
export function applyEdgeWear(material: THREE.MeshStandardMaterial, strength = 0.5) {
  if (material.userData.edgeWearApplied) return;
  material.userData.edgeWearApplied = true;
  material.userData.wear = { value: strength };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWear = material.userData.wear;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWear;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  // Worn, chipped paint on edges and corners.
  vec3 wearNormal = normalize(vNormal);
  vec3 wearView = normalize(vViewPosition);
  float edge = pow(1.0 - clamp(dot(wearNormal, wearView), 0.0, 1.0), 2.2);
  float speckle = fract(sin(dot(vViewPosition.xy * 0.65, vec2(12.9898, 78.233))) * 43758.5453);
  float wear = edge * uWear * (0.45 + speckle * 0.55);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.45 + 0.035, wear);
}`,
      );
  };
  material.needsUpdate = true;
}
