import * as THREE from "three";
import { waterFieldSize } from "../config";
import {
  basinMaskShader,
  createFieldTarget,
  fieldVertexShader,
  renderFieldPass,
} from "./field-pass";
import { jetFieldShader, jetFieldUniforms } from "./jet-field";
import { waterUniforms } from "./uniforms";

// The last two steps from water to light, at field resolution:
//   surface = height, the simulation and the jets summed
//   derived = (slopeX, slopeZ, focus), what the water shader reads
// Doing this per texel once is far cheaper than rebuilding it per pixel.
const surfaceTarget = createFieldTarget("Basin water surface", THREE.RedFormat);
const derivedTarget = createFieldTarget("Basin derived wave slope", THREE.RGBAFormat);
waterUniforms.uWaveDerivedMap.value = derivedTarget.texture;

const surfaceMaterial = new THREE.ShaderMaterial({
  uniforms: {
    ...jetFieldUniforms,
    uHeightMap: waterUniforms.uHeightMap,
    uSimWorld: waterUniforms.uSimWorld,
    uPoolData: waterUniforms.uPoolData,
  },
  vertexShader: fieldVertexShader,
  fragmentShader: `
    precision highp float;

    uniform sampler2D uHeightMap;
    uniform vec4 uSimWorld;

    varying vec2 vUv;

    ${basinMaskShader}
    ${jetFieldShader}

    void main() {
      vec2 p = uSimWorld.xy + vUv * uSimWorld.zw;
      float mask = basinMask(p);
      if (mask <= 0.001) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
      }

      float ripples = texture2D(uHeightMap, vUv).r * mask;
      vec2 jets = jetField(p) * mask;
      float height = ripples * 0.360 + jets.r * 0.150 + jets.g * 0.004;
      gl_FragColor = vec4(height, 0.0, 0.0, 1.0);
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
      float center = texture2D(uSurfaceMap, vUv).r;
      vec2 worldTexel = max(uSimWorld.zw * TEXEL, vec2(0.0001));

      vec2 slope = vec2(left - right, down - up) / (worldTexel * 2.0) * 1.62;

      // The water is a lens: light gathers under a crest, where the surface
      // curves downward (negative Laplacian of the height), and thins out under
      // a trough. This is the share gained or lost on the floor, a little more
      // than the pool's depth gives, and it stops short of a burning line.
      float laplacian = (left + right + down + up - center * 4.0)
        / (worldTexel.x * worldTexel.y);
      float bend = -laplacian * 0.25;
      float focus = bend > 0.0
        ? 2.0 * (1.0 - exp(-bend * 0.5))
        : 1.0 / (1.0 - bend) - 1.0;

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
