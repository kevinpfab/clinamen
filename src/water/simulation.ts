import * as THREE from "three";
import {
  debugSettings,
  maxWaterImpulses,
  waterFieldSize,
  waterSimulationStep,
  waterWaveSpeed,
} from "../config";
import { renderer } from "../core/stage";
import {
  basinMaskShader,
  createFieldTarget,
  disposeFieldPass,
  fieldVertexShader,
  renderFieldPass,
} from "./field-pass";
import { waterUniforms } from "./uniforms";
import { WaterImpulseQueue } from "./impulses";

// The water as a height field, stepped on the GPU in ping-pong float targets of
// (height, velocity). Ripples push it in one place and it carries them on from
// there; the wave state reads the height each frame.
let readTarget = createFieldTarget("Basin water simulation A", THREE.RGFormat);
let writeTarget = createFieldTarget("Basin water simulation B", THREE.RGFormat);
waterUniforms.uHeightMap.value = readTarget.texture;

const pendingImpulses = new WaterImpulseQueue(maxWaterImpulses);
const waterSimulationUniforms = {
  uState: waterUniforms.uHeightMap,
  uSimWorld: waterUniforms.uSimWorld,
  uPoolData: waterUniforms.uPoolData,
  uImpulseData: { value: pendingImpulses.slots },
  uImpulseCount: { value: 0 },
  uWaveKick: { value: 0 },
  uWallReflectance: { value: debugSettings.wallReflectance },
};
const waterSimulationMaterial = new THREE.ShaderMaterial({
  uniforms: waterSimulationUniforms,
  vertexShader: fieldVertexShader,
  fragmentShader: `
    precision highp float;

    uniform sampler2D uState;
    uniform vec4 uSimWorld;
    uniform vec4 uImpulseData[${maxWaterImpulses}];
    uniform int uImpulseCount;
    uniform float uWaveKick;
    uniform float uWallReflectance;

    varying vec2 vUv;

    const float TEXEL = 1.0 / ${waterFieldSize}.0;
    ${basinMaskShader}

    float basinWall(vec2 p) {
      float radius = max(uPoolData.z, 0.001);
      float maskSoftness = clamp(uPoolData.w * 0.22, 0.060, 0.180);
      float softness = max(uPoolData.w * 0.62, maskSoftness * 2.0);
      float d = length(p - uPoolData.xy);
      return smoothstep(radius - softness, radius - maskSoftness * 0.30, d);
    }

    float sampledHeight(vec2 uv, float fallbackHeight) {
      vec2 safeUv = clamp(uv, 0.001, 0.999);
      vec2 p = uSimWorld.xy + safeUv * uSimWorld.zw;
      float mask = basinMask(p);
      float neighbor = texture2D(uState, safeUv).r;
      return mix(fallbackHeight * 0.82, neighbor, mask);
    }

    void main() {
      vec2 p = uSimWorld.xy + vUv * uSimWorld.zw;
      float mask = basinMask(p);
      // A fifth of the square lies outside the round pool and stays still.
      if (mask <= 0.0) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
      }

      vec2 state = texture2D(uState, vUv).rg;
      float height = state.r;
      float velocity = state.g;

      float leftHeight = sampledHeight(vUv + vec2(-TEXEL, 0.0), height);
      float rightHeight = sampledHeight(vUv + vec2(TEXEL, 0.0), height);
      float downHeight = sampledHeight(vUv + vec2(0.0, -TEXEL), height);
      float upHeight = sampledHeight(vUv + vec2(0.0, TEXEL), height);
      float downLeftHeight = sampledHeight(vUv + vec2(-TEXEL, -TEXEL), height);
      float downRightHeight = sampledHeight(vUv + vec2(TEXEL, -TEXEL), height);
      float upLeftHeight = sampledHeight(vUv + vec2(-TEXEL, TEXEL), height);
      float upRightHeight = sampledHeight(vUv + vec2(TEXEL, TEXEL), height);
      float cardinal = leftHeight + rightHeight + downHeight + upHeight;
      float diagonal = downLeftHeight + downRightHeight + upLeftHeight + upRightHeight;
      float laplacian = cardinal * 0.8 + diagonal * 0.2 - height * 4.0;

      velocity += laplacian * uWaveKick;
      for (int i = 0; i < ${maxWaterImpulses}; i++) {
        if (i >= uImpulseCount) {
          break;
        }

        vec4 impulse = uImpulseData[i];
        vec2 offset = (p - impulse.xy) / impulse.z;
        float q = dot(offset, offset);
        if (q > 12.0) {
          continue;
        }
        // Sums to zero, so a push moves water without adding any.
        velocity += impulse.w * (1.0 - q) * exp(-q);
      }
      // Sets how far a ring travels: it is down to a third after two seconds.
      velocity *= 0.985;
      height += velocity;
      height *= 0.998;

      // The wall band absorbs incident waves; reflectance dials the
      // absorption back so part of each wavefront rebounds off the rim and
      // crosses later rings instead of dying at the edge.
      float wall = basinWall(p);
      velocity -= height * wall * mix(0.0272, 0.0095, uWallReflectance);
      velocity *= mix(1.0, mix(0.70, 0.995, uWallReflectance), wall);
      height *= mix(1.0, mix(0.82, 0.998, uWallReflectance), wall);

      height *= mask;
      velocity *= mask;

      gl_FragColor = vec4(height, velocity, 0.0, 1.0);
    }
  `,
});

// Pushes the water up by strength per step within about this radius, and down by
// as much in all in the ring around it.
export function queueWaterImpulse(x: number, z: number, radius: number, strength: number) {
  // One bad number would spread over the whole pool and never leave it.
  if (![x, z, radius, strength].every(Number.isFinite)) {
    return;
  }
  pendingImpulses.enqueue(x, z, radius, strength);
}

export function clearWaterSimulation() {
  pendingImpulses.clear();
  // The clear color is black: still water. The write target needs no clearing,
  // every step redraws it whole.
  renderer.setRenderTarget(readTarget);
  renderer.clear(true, false, false);
  renderer.setRenderTarget(null);
}

// Advances the water by one fixed step. The damping constants in the shader are
// per step.
export function updateWaterSimulation() {
  waterSimulationUniforms.uImpulseCount.value = pendingImpulses.count;

  // How far a wave gets in one step, in texels. The 9-point sum in the shader is
  // 1.2 times the Laplacian, and steps stay stable up to a reach of 0.86; the
  // finest grid on the smallest pool comes to 0.66.
  const texelWorldSize = waterUniforms.uSimWorld.value.z / waterFieldSize;
  const reach = (waterWaveSpeed * waterSimulationStep) / texelWorldSize;
  waterSimulationUniforms.uWaveKick.value = (reach * reach) / 1.2;
  waterSimulationUniforms.uWallReflectance.value = THREE.MathUtils.clamp(
    debugSettings.wallReflectance,
    0,
    1,
  );
  renderFieldPass(waterSimulationMaterial, writeTarget);
  [readTarget, writeTarget] = [writeTarget, readTarget];
  waterUniforms.uHeightMap.value = readTarget.texture;
  pendingImpulses.clear();
}

export function disposeWaterSimulation() {
  waterSimulationMaterial.dispose();
  readTarget.dispose();
  writeTarget.dispose();
  disposeFieldPass();
}
