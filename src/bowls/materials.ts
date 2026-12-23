import * as THREE from "three";
import {
  bowlImpactColorIntensity,
  bowlImpactInwardReachScale,
  bowlImpactRimInnerRadius,
  waterSimulationSize,
} from "../config";
import { waterUniforms } from "../water/uniforms";

// Porcelain bowl materials plus the water-reflection and resonance-pulse shaders.
export const porcelainBaseColor = new THREE.Color(0xf4efe3);
export const porcelainPulseWarmColor = new THREE.Color(0xff9f72);
export const porcelainPulseCoolColor = new THREE.Color(0x70f4ff);
export const porcelainBaseRoughness = 0.54;
export const porcelainBaseClearcoat = 0.42;
export const bowlResonancePulseLifetime = 0.68;
const bowlPulseEnvelopeLimit = 1.25 * bowlImpactColorIntensity;
const bowlPulseMixLimit = THREE.MathUtils.clamp(0.64 * bowlImpactColorIntensity, 0.64, 0.92);
const bowlPulseEmissiveBase = 0.18 * bowlImpactColorIntensity;
const bowlPulseEmissiveContact = 0.22 * bowlImpactColorIntensity;
const bowlPulseRoughnessLift = 0.155 * bowlImpactColorIntensity;
const bowlRimInnerFeatherEnd = Math.min(0.96, bowlImpactRimInnerRadius + 0.035);
const bowlRimPulseStrengthLimit = 1.4 * bowlImpactColorIntensity;
const reflectionRefractionOffsetLimit = 0.115;
const reflectionEdgeFeatherMin = 0.055;
const reflectionEdgeFeatherMax = 0.135;

export const porcelainMaterial = new THREE.MeshPhysicalMaterial({
  color: porcelainBaseColor,
  roughness: porcelainBaseRoughness,
  metalness: 0,
  clearcoat: porcelainBaseClearcoat,
  clearcoatRoughness: 0.28,
  emissive: 0x000000,
  emissiveIntensity: 1,
  reflectivity: 0.48,
  ior: 1.48,
  side: THREE.DoubleSide,
});

export function createInstancedPorcelainMaterial() {
  const material = porcelainMaterial.clone();
  material.color.copy(porcelainBaseColor);
  material.emissive.set(0x000000);
  material.roughness = porcelainBaseRoughness;
  material.clearcoat = porcelainBaseClearcoat;
  material.clearcoatRoughness = 0.28;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBowlPulseWarmColor = { value: porcelainPulseWarmColor };
    shader.uniforms.uBowlPulseCoolColor = { value: porcelainPulseCoolColor };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aBowlToneRatio;
attribute float aBowlPulseEnvelope;
attribute vec2 aBowlImpactDirection;
varying float vBowlToneRatio;
varying float vBowlPulseEnvelope;
varying vec2 vBowlLocalRadial;
varying vec2 vBowlImpactDirection;`,
      )
      .replace(
        "#include <begin_vertex>",
        `vBowlToneRatio = aBowlToneRatio;
vBowlPulseEnvelope = aBowlPulseEnvelope;
vec2 bowlLocalOffset = position.xz;
vBowlLocalRadial = length(bowlLocalOffset) > 0.001 ? normalize(bowlLocalOffset) : vec2(1.0, 0.0);
vBowlImpactDirection = aBowlImpactDirection;
#include <begin_vertex>`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec3 uBowlPulseWarmColor;
uniform vec3 uBowlPulseCoolColor;
varying float vBowlToneRatio;
varying float vBowlPulseEnvelope;
varying vec2 vBowlLocalRadial;
varying vec2 vBowlImpactDirection;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float bowlPulseEnvelope = clamp(vBowlPulseEnvelope * ${bowlImpactColorIntensity.toFixed(3)}, 0.0, ${bowlPulseEnvelopeLimit.toFixed(3)});
vec2 bowlImpactDirection = length(vBowlImpactDirection) > 0.001
  ? normalize(vBowlImpactDirection)
  : vec2(1.0, 0.0);
vec2 bowlLocalRadial = length(vBowlLocalRadial) > 0.001
  ? normalize(vBowlLocalRadial)
  : bowlImpactDirection;
float bowlContactSide = smoothstep(-0.32, 0.82, dot(bowlLocalRadial, bowlImpactDirection));
float bowlBodyPulse = bowlPulseEnvelope * (0.24 + bowlContactSide * 0.52);
vec3 bowlPulseColor = mix(uBowlPulseWarmColor, uBowlPulseCoolColor, clamp(vBowlToneRatio, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, bowlPulseColor, clamp(bowlBodyPulse, 0.0, ${bowlPulseMixLimit.toFixed(3)}));`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor - bowlPulseEnvelope * ${bowlPulseRoughnessLift.toFixed(3)}, 0.24, roughness);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += bowlPulseColor * bowlPulseEnvelope * (${bowlPulseEmissiveBase.toFixed(3)} + bowlContactSide * ${bowlPulseEmissiveContact.toFixed(3)});`,
      );
  };
  material.customProgramCacheKey = () => `basin-instanced-porcelain-v3-${bowlImpactColorIntensity}`;
  return material;
}

export const reflectionMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uTime: waterUniforms.uTime,
    uHeightMap: waterUniforms.uHeightMap,
    uInteractionFieldMap: waterUniforms.uInteractionFieldMap,
    uSimWorld: waterUniforms.uSimWorld,
    uPoolData: waterUniforms.uPoolData,
    uSceneDim: waterUniforms.uSceneDim,
    uOpacity: { value: 0.5 },
  },
  vertexShader: `
    uniform float uTime;
    uniform sampler2D uHeightMap;
    uniform sampler2D uInteractionFieldMap;
    uniform vec4 uSimWorld;
    uniform vec4 uPoolData;

    varying vec3 vWorldPosition;
    varying float vReflectionFade;
    varying float vWaterMotion;
    varying vec2 vRefractionOffset;

    float basinMask(vec2 p) {
      float radius = max(uPoolData.z, 0.001);
      float softness = clamp(uPoolData.w * 0.22, 0.060, 0.180);
      float d = length(p - uPoolData.xy);
      return 1.0 - smoothstep(radius - softness, radius, d);
    }

    vec2 simulationUv(vec2 p) {
      return (p - uSimWorld.xy) / max(uSimWorld.zw, vec2(0.001));
    }

    vec3 simulatedStateAtUv(vec2 uv) {
      vec2 safeUv = clamp(uv, 0.001, 0.999);
      vec2 p = uSimWorld.xy + safeUv * uSimWorld.zw;
      float mask = basinMask(p);
      return texture2D(uHeightMap, safeUv).rgb * mask;
    }

    vec2 simulatedSlope(vec2 p, out float height, out float energy) {
      vec2 uv = simulationUv(p);
      vec2 texel = vec2(${1 / waterSimulationSize});
      vec2 worldTexel = max(uSimWorld.zw * texel, vec2(0.001));
      vec3 center = simulatedStateAtUv(uv);
      float leftHeight = simulatedStateAtUv(uv - vec2(texel.x, 0.0)).r;
      float rightHeight = simulatedStateAtUv(uv + vec2(texel.x, 0.0)).r;
      float downHeight = simulatedStateAtUv(uv - vec2(0.0, texel.y)).r;
      float upHeight = simulatedStateAtUv(uv + vec2(0.0, texel.y)).r;
      height = center.r;
      energy = center.b;
      return vec2(leftHeight - rightHeight, downHeight - upHeight) / (worldTexel * 2.0);
    }

    vec4 interactionFieldAt(vec2 p) {
      return texture2D(uInteractionFieldMap, clamp(simulationUv(p), 0.001, 0.999));
    }

    vec2 interactionFieldRefraction(vec2 p, out float interactionEnergy) {
      float sampleStep = 0.050;
      vec4 center = interactionFieldAt(p);
      vec2 slope = vec2(
        interactionFieldAt(p + vec2(sampleStep, 0.0)).x - interactionFieldAt(p - vec2(sampleStep, 0.0)).x,
        interactionFieldAt(p + vec2(0.0, sampleStep)).x - interactionFieldAt(p - vec2(0.0, sampleStep)).x
      ) / max(sampleStep * 2.0, 0.001);
      interactionEnergy = center.z + abs(center.x) * 0.72 + center.w * 0.18;
      return -slope * (0.026 + clamp(interactionEnergy, 0.0, 1.0) * 0.030);
    }

    vec2 clampReflectionOffset(vec2 offset) {
      float distance = length(offset);
      float limit = ${reflectionRefractionOffsetLimit.toFixed(3)};
      return distance > limit ? offset * (limit / max(distance, 0.001)) : offset;
    }

    void main() {
      vec4 instancePosition = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        instancePosition = instanceMatrix * instancePosition;
      #endif
      vec4 worldPosition = modelMatrix * instancePosition;
      float height = 0.0;
      float simulationEnergy = 0.0;
      float interactionEnergy = 0.0;
      vec2 slope = simulatedSlope(worldPosition.xz, height, simulationEnergy);
      vec2 interactionRefraction = interactionFieldRefraction(worldPosition.xz, interactionEnergy);
      vec2 shimmer = vec2(
        sin(worldPosition.z * 7.4 + uTime * 0.92) + sin((worldPosition.x + worldPosition.z) * 4.8 - uTime * 0.64),
        cos(worldPosition.x * 6.8 - uTime * 0.78) + sin((worldPosition.x - worldPosition.z) * 4.2 + uTime * 0.58)
      );
      float reflectionFade = smoothstep(-1.35, -0.04, worldPosition.y);
      float motion = clamp(
          abs(height) * 1.8
            + simulationEnergy * 0.50
          + interactionEnergy * 1.12
          + length(slope) * 0.080,
        0.0,
        1.0
      );
      vec2 refractionOffset = slope * (0.034 + motion * 0.036) * (0.62 + reflectionFade * 0.46)
        + interactionRefraction * (1.04 + reflectionFade * 0.40)
        + shimmer * (0.0025 + motion * 0.0065);
      refractionOffset = clampReflectionOffset(refractionOffset);
      worldPosition.xz += refractionOffset;

      vWorldPosition = worldPosition.xyz;
      vReflectionFade = reflectionFade;
      vWaterMotion = clamp(motion + length(refractionOffset) * 3.2 + length(shimmer) * 0.018, 0.0, 1.0);
      vRefractionOffset = refractionOffset;
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `,
  fragmentShader: `
    precision highp float;

    uniform float uOpacity;
    uniform float uSceneDim;
    uniform vec4 uPoolData;

    varying vec3 vWorldPosition;
    varying float vReflectionFade;
    varying float vWaterMotion;
    varying vec2 vRefractionOffset;

    float reflectionPoolVisibility(vec2 p) {
      float radius = max(uPoolData.z, 0.001);
      float edgeFeather = clamp(uPoolData.w * 0.20, ${reflectionEdgeFeatherMin.toFixed(3)}, ${reflectionEdgeFeatherMax.toFixed(3)});
      float distanceFromCenter = length(p - uPoolData.xy);
      return 1.0 - smoothstep(radius - edgeFeather, radius, distanceFromCenter);
    }

    void main() {
      vec3 poolBlue = vec3(0.000, 0.561, 0.776);
      vec3 bowlIvory = vec3(0.900, 0.880, 0.800);
      float body = clamp(vReflectionFade, 0.0, 1.0);
      float band = smoothstep(-1.08, -0.18, vWorldPosition.y) * (1.0 - smoothstep(-0.18, -0.02, vWorldPosition.y));
      float refractionBreakup = smoothstep(0.010, 0.090, length(vRefractionOffset));
      vec3 blueReflection = mix(poolBlue * 0.34, poolBlue * 1.02, body);
      vec3 ivoryReflection = mix(poolBlue * 0.46, bowlIvory, 0.34 + body * 0.30);
      vec3 color = mix(blueReflection, ivoryReflection, 0.46);
      color += mix(poolBlue, bowlIvory, 0.32) * band * 0.20;
      color = mix(color, poolBlue * 0.76, refractionBreakup * 0.16);
      float poolVisibility = reflectionPoolVisibility(vWorldPosition.xz);
      float alpha = uOpacity * (0.46 + body * 0.64) * (1.0 - vWaterMotion * 0.18 - refractionBreakup * 0.12) * poolVisibility;
      if (alpha <= 0.001) {
        discard;
      }
      gl_FragColor = vec4(color * uSceneDim, alpha);
    }
  `,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  toneMapped: false,
});

// The rim-flare fragment is shared: the instanced field rims feed it per-bowl
// state through attributes, the hero's intro rim feeds it through uniforms, but
// the flare itself renders identically.
const bowlResonanceFragmentShader = `
      precision highp float;

      uniform vec2 uOuterFeather;

      varying vec2 vRadial;
      varying float vRadiusBand;
      varying vec4 vRimPulse;
      varying vec2 vImpactDirection;

      const float BASIN_PI = 3.14159265359;

      void main() {
        float age = vRimPulse.x;
        float lifetime = vRimPulse.y;
        float strength = vRimPulse.z;
        float toneRatio = vRimPulse.w;

        if (strength <= 0.001) {
          discard;
        }

        float progress = clamp(age / max(lifetime, 0.001), 0.0, 1.0);
        float attack = smoothstep(0.0, 0.045, age);
        float fade = pow(1.0 - progress, 0.96) * attack;
        if (fade <= 0.001) {
          discard;
        }
        float pulseStrength = clamp(strength * ${bowlImpactColorIntensity.toFixed(3)}, 0.0, ${bowlRimPulseStrengthLimit.toFixed(3)});

        vec2 impactDirection = length(vImpactDirection) > 0.001
          ? normalize(vImpactDirection)
          : vec2(1.0, 0.0);
        float contactAngle = acos(clamp(dot(vRadial, impactDirection), -1.0, 1.0));
        float travel = smoothstep(0.0, 0.82, progress) * BASIN_PI;
        float frontWidth = mix(0.240, 0.520, progress) + pulseStrength * 0.070;
        float leadingWave = exp(-pow((contactAngle - travel) / max(frontWidth, 0.001), 2.0));
        float contactSpark = exp(-pow(contactAngle / 0.380, 2.0)) * (1.0 - smoothstep(0.0, 0.34, progress));
        float traveledAfterglow = 1.0 - smoothstep(travel - 0.100, travel + 0.420, contactAngle);
        traveledAfterglow *= smoothstep(0.025, 0.220, progress);
        float circumferencePulse = leadingWave * 1.86 + traveledAfterglow * 0.94 + contactSpark * 1.82;
        float inwardProgress = smoothstep(0.0, 0.72, progress);
        float inwardReach = (mix(0.030, 0.105, inwardProgress) + pulseStrength * 0.012) * ${bowlImpactInwardReachScale.toFixed(3)};
        float insideDistance = max(1.0 - vRadiusBand, 0.0);
        float rimCore = 1.0 - smoothstep(inwardReach * 0.62, inwardReach, insideDistance);
        float innerFeather = smoothstep(${bowlImpactRimInnerRadius.toFixed(3)}, ${bowlRimInnerFeatherEnd.toFixed(3)}, vRadiusBand);
        float outerFeather = 1.0 - smoothstep(uOuterFeather.x, uOuterFeather.y, vRadiusBand);
        float shimmer = 0.92
          + sin(atan(vRadial.y, vRadial.x) * 10.0 + age * 8.2 + toneRatio * BASIN_PI) * 0.08;

        float alpha = rimCore
          * innerFeather
          * outerFeather
          * circumferencePulse
          * fade
          * shimmer
          * mix(1.26, 2.56, pulseStrength / ${bowlRimPulseStrengthLimit.toFixed(3)})
          * ${bowlImpactColorIntensity.toFixed(3)};

        vec3 low = vec3(1.000, 0.515, 0.320);
        vec3 high = vec3(0.260, 0.965, 1.000);
        vec3 color = mix(low, high, toneRatio);
        color += vec3(1.0) * clamp((leadingWave * 0.55 + contactSpark * 0.88 + traveledAfterglow * 0.22) * fade, 0.0, 0.46);

        gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
      }
    `;

const bowlResonanceMaterialSettings: THREE.ShaderMaterialParameters = {
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  depthTest: true,
  side: THREE.DoubleSide,
  toneMapped: false,
};

export function createBowlResonanceMaterial() {
  return new THREE.ShaderMaterial({
    ...bowlResonanceMaterialSettings,
    // The flat field rims fade at the pool-facing edge, r = 1.
    uniforms: {
      uOuterFeather: { value: new THREE.Vector2(0.992, 1.0) },
    },
    vertexShader: `
      precision highp float;

      attribute vec4 aRimPulse;
      attribute vec2 aRimImpactDirection;

      varying vec2 vRadial;
      varying float vRadiusBand;
      varying vec4 vRimPulse;
      varying vec2 vImpactDirection;

      void main() {
        vec2 rim = position.xz;
        float radius = max(length(rim), 0.001);
        vRadial = rim / radius;
        vRadiusBand = radius;
        vRimPulse = aRimPulse;
        vImpactDirection = aRimImpactDirection;
        vec4 instancePosition = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          instancePosition = instanceMatrix * instancePosition;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instancePosition;
      }
    `,
    fragmentShader: bowlResonanceFragmentShader,
  });
}

// The intro's dedicated hero rim is a single non-instanced mesh, so its pulse
// state arrives as uniforms rather than per-instance attributes.
export function createBowlHeroResonanceMaterial() {
  return new THREE.ShaderMaterial({
    ...bowlResonanceMaterialSettings,
    uniforms: {
      uRimPulse: { value: new THREE.Vector4(0, 1, 0, 0) },
      uRimImpactDirection: { value: new THREE.Vector2(1, 0) },
      // The hero's 3D band curls past r = 1 over the rounded lip's outer face;
      // fade further out so that face lights and tapers softly at the edge
      // rather than being clipped at the pool line.
      uOuterFeather: { value: new THREE.Vector2(0.996, 1.018) },
    },
    vertexShader: `
      precision highp float;

      uniform vec4 uRimPulse;
      uniform vec2 uRimImpactDirection;

      varying vec2 vRadial;
      varying float vRadiusBand;
      varying vec4 vRimPulse;
      varying vec2 vImpactDirection;

      void main() {
        vec2 rim = position.xz;
        float radius = max(length(rim), 0.001);
        vRadial = rim / radius;
        vRadiusBand = radius;
        vRimPulse = uRimPulse;
        vImpactDirection = uRimImpactDirection;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: bowlResonanceFragmentShader,
  });
}

export function disposeBowlSharedMaterials() {
  porcelainMaterial.dispose();
  reflectionMaterial.dispose();
}
