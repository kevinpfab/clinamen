import * as THREE from "three";
import { waterFieldSize } from "../config";
import {
  basinMaskShader,
  createFieldTarget,
  fieldVertexShader,
  renderFieldPass,
} from "./field-pass";
import { interactionFieldShader, interactionFieldUniforms } from "./interaction-field";
import { waterUniforms } from "./uniforms";

// The last two steps from water to light, at field resolution:
//   surface = (height, energy), the simulation, ripples, jets, and bowls summed
//   derived = (slopeX, slopeZ, focus), what the water shader reads
// Doing this per texel once is far cheaper than rebuilding it per pixel.
const surfaceTarget = createFieldTarget("Basin water surface", THREE.RGFormat);
const derivedTarget = createFieldTarget("Basin derived wave slope", THREE.RGBAFormat);
waterUniforms.uWaveDerivedMap.value = derivedTarget.texture;

const surfaceMaterial = new THREE.ShaderMaterial({
  uniforms: {
    ...interactionFieldUniforms,
    uHeightMap: waterUniforms.uHeightMap,
    uBowlFieldMap: waterUniforms.uBowlFieldMap,
    uSimWorld: waterUniforms.uSimWorld,
    uPoolData: waterUniforms.uPoolData,
  },
  vertexShader: fieldVertexShader,
  fragmentShader: `
    precision highp float;

    uniform sampler2D uHeightMap;
    uniform sampler2D uBowlFieldMap;
    uniform vec4 uSimWorld;

    varying vec2 vUv;

    ${basinMaskShader}
    ${interactionFieldShader}

    void main() {
      vec2 p = uSimWorld.xy + vUv * uSimWorld.zw;
      float mask = basinMask(p);
      if (mask <= 0.001) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
      }

      vec4 sim = texture2D(uHeightMap, vUv) * mask;
      vec2 interaction = interactionField(p) * mask;
      vec2 bowl = texture2D(uBowlFieldMap, vUv).rg;
      float height = sim.r * 0.360
        + sim.b * 0.007
        + interaction.r * 0.150
        + interaction.g * 0.004
        + bowl.r * 0.056;
      float energy = sim.b * 0.78
        + abs(sim.r) * 0.90
        + interaction.g
        + bowl.g * 0.72;
      gl_FragColor = vec4(height, energy, 0.0, 1.0);
    }
  `,
});

const derivedMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uSurfaceMap: { value: surfaceTarget.texture },
    uSimWorld: waterUniforms.uSimWorld,
  },
  vertexShader: fieldVertexShader,
  fragmentShader: `
    precision highp float;

    uniform sampler2D uSurfaceMap;
    uniform vec4 uSimWorld;

    varying vec2 vUv;

    const float TEXEL = 1.0 / ${waterFieldSize}.0;

    void main() {
      float left = texture2D(uSurfaceMap, vUv - vec2(TEXEL, 0.0)).r;
      float right = texture2D(uSurfaceMap, vUv + vec2(TEXEL, 0.0)).r;
      float down = texture2D(uSurfaceMap, vUv - vec2(0.0, TEXEL)).r;
      float up = texture2D(uSurfaceMap, vUv + vec2(0.0, TEXEL)).r;
      vec2 center = texture2D(uSurfaceMap, vUv).rg;
      vec2 worldTexel = max(uSimWorld.zw * TEXEL, vec2(0.0001));

      vec2 slope = vec2(left - right, down - up) / (worldTexel * 2.0) * 1.62;

      // Light gathers under a crest, where the surface curves downward
      // (negative Laplacian of the height).
      float laplacian = (left + right + down + up - center.r * 4.0)
        / (worldTexel.x * worldTexel.y);
      float focus = max(-laplacian, 0.0) * 0.075;
      focus = clamp(focus * (0.55 + clamp(center.g, 0.0, 1.2) * 0.45), 0.0, 1.4);

      gl_FragColor = vec4(slope, focus, 1.0);
    }
  `,
});

export function updateWaveState() {
  renderFieldPass(surfaceMaterial, surfaceTarget);
  renderFieldPass(derivedMaterial, derivedTarget);
}

export function disposeWaveState() {
  surfaceMaterial.dispose();
  derivedMaterial.dispose();
  surfaceTarget.dispose();
  derivedTarget.dispose();
}
