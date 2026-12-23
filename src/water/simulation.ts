import * as THREE from "three";
import {
  debugSettings,
  maxWaterImpulses,
  waterFieldSize,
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
import type { WaterSimulationUniforms } from "./types";
import { WaterImpulseQueue } from "./impulses";

// A GPGPU height-field simulation rendered to ping-pong float targets. Bowl
// drags, collisions, and flow jets push impulses in; the wave state reads the
// resulting height/velocity/energy texture each frame.
let readTarget = createFieldTarget("Basin water simulation A", THREE.RGBAFormat);
let writeTarget = createFieldTarget("Basin water simulation B", THREE.RGBAFormat);
waterUniforms.uHeightMap.value = readTarget.texture;

const pendingImpulses = new WaterImpulseQueue(maxWaterImpulses);
const waterSimulationUniforms: WaterSimulationUniforms = {
  uState: waterUniforms.uHeightMap,
  uSimWorld: waterUniforms.uSimWorld,
  uPoolData: waterUniforms.uPoolData,
  uImpulseData: { value: pendingImpulses.slots },
  uImpulseCount: { value: 0 },
  uStepScale: { value: 1 },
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
    uniform float uStepScale;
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

      vec4 state = texture2D(uState, vUv);
      float height = state.r;
      float velocity = state.g;
      float energy = state.b;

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
      float gradientEnergy = abs(leftHeight - rightHeight) + abs(downHeight - upHeight);

      velocity += laplacian * uWaveKick * uStepScale;
      velocity -= height * 0.018 * uStepScale;
      velocity *= pow(0.982, uStepScale);
      height += velocity * 0.34 * uStepScale;
      height *= pow(0.998, uStepScale);
      energy += (abs(laplacian) * 0.092 + gradientEnergy * 0.034 + abs(velocity) * 0.018) * uStepScale;
      energy *= pow(0.956, uStepScale);

      float wall = basinWall(p);
      for (int i = 0; i < ${maxWaterImpulses}; i++) {
        if (i >= uImpulseCount) {
          break;
        }

        vec4 impulse = uImpulseData[i];
        float radius = max(impulse.z, 0.001);
        vec2 scaledOffset = (p - impulse.xy) / radius;
        float distanceSquared = dot(scaledOffset, scaledOffset);
        // Every term has decayed below 1e-5 by three radii. Jets pulse some
        // forty impulses into a single step, so skipping the far ones keeps
        // that step from costing more than its neighbors.
        if (distanceSquared > 9.0) {
          continue;
        }
        float distance = sqrt(distanceSquared);
        float shoulderScaled = (distance - 0.76) / 0.42;
        float troughScaled = (distance - 1.34) / 0.48;
        float core = exp(-distanceSquared * 2.35);
        float shoulder = exp(-(shoulderScaled * shoulderScaled));
        float outerTrough = exp(-(troughScaled * troughScaled));
        float displacement = core * 0.78 - outerTrough * 0.34;
        float pressure = core * 1.10 + shoulder * 0.46 - outerTrough * 0.22;
        height += displacement * impulse.w * 0.30;
        velocity += pressure * impulse.w * 0.62;
        energy += (core * 0.36 + shoulder * 0.22 + outerTrough * 0.12) * abs(impulse.w);
      }

      // The wall band absorbs incident waves; reflectance dials the
      // absorption back so part of each wavefront rebounds off the rim and
      // interferes with later rings instead of dying at the edge.
      velocity -= height * wall * mix(0.080, 0.028, uWallReflectance) * uStepScale;
      velocity *= pow(mix(1.0, mix(0.70, 0.995, uWallReflectance), wall), uStepScale);
      height *= mix(1.0, mix(0.82, 0.998, uWallReflectance), wall * uStepScale);
      energy *= mix(1.0, mix(0.58, 0.92, uWallReflectance), wall * uStepScale);

      height *= mask;
      velocity *= mask;
      energy *= mask;

      gl_FragColor = vec4(
        clamp(height, -2.0, 2.0),
        clamp(velocity, -2.0, 2.0),
        clamp(energy, 0.0, 2.0),
        1.0
      );
    }
  `,
});

export function queueWaterImpulse(x: number, z: number, radius: number, strength: number) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || !Number.isFinite(strength)) {
    return;
  }

  const clampedRadius = THREE.MathUtils.clamp(radius, 0.045, 2.2);
  const clampedStrength = THREE.MathUtils.clamp(strength, -0.42, 0.42);
  if (Math.abs(clampedStrength) < 0.001) {
    return;
  }

  pendingImpulses.enqueue(x, z, clampedRadius, clampedStrength);
}

export function queueDirectionalWaterImpulse(
  x: number,
  z: number,
  directionX: number,
  directionZ: number,
  radius: number,
  strength: number,
) {
  const directionLength = Math.hypot(directionX, directionZ);
  if (directionLength < 0.0001) {
    queueWaterImpulse(x, z, radius, strength);
    return;
  }

  const flowDirectionX = directionX / directionLength;
  const flowDirectionZ = directionZ / directionLength;
  const tangentX = -flowDirectionZ;
  const tangentZ = flowDirectionX;
  const leadingRadius = radius * 0.72;
  const shoulderRadius = radius * 0.56;
  const shoulderOffset = radius * 0.68;
  queueWaterImpulse(
    x + flowDirectionX * radius * 0.48,
    z + flowDirectionZ * radius * 0.48,
    leadingRadius,
    strength * 0.72,
  );
  queueWaterImpulse(
    x - flowDirectionX * radius * 0.42,
    z - flowDirectionZ * radius * 0.42,
    radius * 0.92,
    -strength * 0.44,
  );
  queueWaterImpulse(
    x + tangentX * shoulderOffset,
    z + tangentZ * shoulderOffset,
    shoulderRadius,
    strength * 0.18,
  );
  queueWaterImpulse(
    x - tangentX * shoulderOffset,
    z - tangentZ * shoulderOffset,
    shoulderRadius,
    strength * 0.18,
  );
  queueWaterImpulse(
    x - flowDirectionX * radius * 1.20,
    z - flowDirectionZ * radius * 1.20,
    radius * 1.34,
    -strength * 0.16,
  );
}

export function clearWaterSimulation() {
  pendingImpulses.clear();
  // The clear color is black: still water. The write target needs no clearing,
  // every step redraws it whole.
  renderer.setRenderTarget(readTarget);
  renderer.clear(true, false, false);
  renderer.setRenderTarget(null);
}

export function updateWaterSimulation(delta: number) {
  waterSimulationUniforms.uImpulseCount.value = pendingImpulses.count;
  const clampedDelta = Math.min(delta, 0.04);

  // Derive the integration constant from the wave speed in world units so
  // ring propagation matches the analytic ripple layers on every device.
  // courant2 = (c * dt / dx)^2; the shader applies uWaveKick * uStepScale to
  // velocity and 0.34 * uStepScale to height, so fold both factors back out.
  // The clamp keeps the scheme inside the 9-point stencil stability limit
  // (~0.625 for 0.8/0.2 weights) with margin.
  const texelWorldSize = waterUniforms.uSimWorld.value.z / waterFieldSize;
  const stepScale = THREE.MathUtils.clamp(clampedDelta * 60, 0.35, 1.65);
  const courant2 = Math.min(
    ((waterWaveSpeed * clampedDelta) / Math.max(texelWorldSize, 0.0001)) ** 2,
    0.5,
  );
  waterSimulationUniforms.uStepScale.value = stepScale;
  waterSimulationUniforms.uWaveKick.value = courant2 / (0.34 * stepScale * stepScale);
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
