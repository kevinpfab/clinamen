import * as THREE from "three";
import {
  bowlImpactColorIntensity,
  bowlImpactFollowsWall,
  bowlImpactInwardReachScale,
  bowlImpactRimInnerRadius,
} from "../config";
import { replaceOnce } from "../core/replace-once";

// The blush and rim flare of a struck bowl.
const porcelainPulseWarmColor = new THREE.Color(0xff9f72);
const porcelainPulseCoolColor = new THREE.Color(0x70f4ff);
export const bowlResonancePulseLifetime = 0.68;
const bowlPulseEnvelopeLimit = 1.25 * bowlImpactColorIntensity;
const bowlPulseMixLimit = THREE.MathUtils.clamp(0.64 * bowlImpactColorIntensity, 0.64, 0.92);
const bowlPulseEmissiveBase = 0.18 * bowlImpactColorIntensity;
const bowlPulseEmissiveContact = 0.22 * bowlImpactColorIntensity;
const bowlPulseRoughnessLift = 0.155 * bowlImpactColorIntensity;
const bowlRimInnerFeatherEnd = Math.min(0.96, bowlImpactRimInnerRadius + 0.035);
const bowlRimPulseStrengthLimit = 1.4 * bowlImpactColorIntensity;

// The warm-to-cool blush that crosses a bowl when it is struck.
export function addBowlPulse(
  shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string },
  strength: number,
) {
  shader.uniforms.uBowlPulseWarmColor = { value: porcelainPulseWarmColor };
  shader.uniforms.uBowlPulseCoolColor = { value: porcelainPulseCoolColor };
  shader.vertexShader = replaceOnce(shader.vertexShader, "#include <common>", `#include <common>
attribute float aBowlToneRatio;
attribute float aBowlPulseEnvelope;
attribute vec2 aBowlImpactDirection;
varying float vBowlToneRatio;
varying float vBowlPulseEnvelope;
varying vec2 vBowlLocalRadial;
varying vec2 vBowlImpactDirection;`);
  shader.vertexShader = replaceOnce(shader.vertexShader, "#include <begin_vertex>", `vBowlToneRatio = aBowlToneRatio;
vBowlPulseEnvelope = aBowlPulseEnvelope;
vec2 bowlLocalOffset = position.xz;
vBowlLocalRadial = length(bowlLocalOffset) > 0.001 ? normalize(bowlLocalOffset) : vec2(1.0, 0.0);
vBowlImpactDirection = aBowlImpactDirection;
#include <begin_vertex>`);

  let fragment = replaceOnce(shader.fragmentShader, "#include <common>", `#include <common>
uniform vec3 uBowlPulseWarmColor;
uniform vec3 uBowlPulseCoolColor;
varying float vBowlToneRatio;
varying float vBowlPulseEnvelope;
varying vec2 vBowlLocalRadial;
varying vec2 vBowlImpactDirection;`);
  fragment = replaceOnce(fragment, "#include <color_fragment>", `#include <color_fragment>
float bowlPulseEnvelope = clamp(vBowlPulseEnvelope * ${(bowlImpactColorIntensity * strength).toFixed(3)}, 0.0, ${bowlPulseEnvelopeLimit.toFixed(3)});
vec2 bowlImpactDirection = length(vBowlImpactDirection) > 0.001
  ? normalize(vBowlImpactDirection)
  : vec2(1.0, 0.0);
vec2 bowlLocalRadial = length(vBowlLocalRadial) > 0.001
  ? normalize(vBowlLocalRadial)
  : bowlImpactDirection;
float bowlContactSide = smoothstep(-0.32, 0.82, dot(bowlLocalRadial, bowlImpactDirection));
float bowlBodyPulse = bowlPulseEnvelope * (0.24 + bowlContactSide * 0.52);
vec3 bowlPulseColor = mix(uBowlPulseWarmColor, uBowlPulseCoolColor, clamp(vBowlToneRatio, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, bowlPulseColor, clamp(bowlBodyPulse, 0.0, ${bowlPulseMixLimit.toFixed(3)}));`);
  fragment = replaceOnce(fragment, "#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor - bowlPulseEnvelope * ${bowlPulseRoughnessLift.toFixed(3)}, 0.24, roughness);`);
  fragment = replaceOnce(fragment, "#include <emissivemap_fragment>", `#include <emissivemap_fragment>
totalEmissiveRadiance += bowlPulseColor * bowlPulseEnvelope * (${bowlPulseEmissiveBase.toFixed(3)} + bowlContactSide * ${bowlPulseEmissiveContact.toFixed(3)});`);
  shader.fragmentShader = fragment;
}

// How far below the rim a point of the flare counts as being. The flat flare lies
// level with it.
const rimWallDepth = bowlImpactFollowsWall ? "max(-position.y, 0.0)" : "0.0";

// A band draped over the rim curls past r = 1 onto the lip's outer face; fade
// further out so that face lights and tapers softly rather than being clipped at
// the pool line. A flat one ends at r = 1.
const drapedOuterFeather = new THREE.Vector2(0.996, 1.018);
const flatOuterFeather = new THREE.Vector2(0.992, 1.0);

// The rim-flare fragment is shared: the instanced field rims feed it per-bowl
// state through attributes, the hero's intro rim feeds it through uniforms, but
// the flare itself renders identically.
const bowlResonanceFragmentShader = `
      precision highp float;

      uniform vec2 uOuterFeather;

      varying vec2 vRadial;
      varying float vRadiusBand;
      varying float vWallDepth;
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
        float leadingScaled = (contactAngle - travel) / max(frontWidth, 0.001);
        float leadingWave = exp(-leadingScaled * leadingScaled);
        float sparkScaled = contactAngle / 0.380;
        float contactSpark = exp(-sparkScaled * sparkScaled) * (1.0 - smoothstep(0.0, 0.34, progress));
        float traveledAfterglow = 1.0 - smoothstep(travel - 0.100, travel + 0.420, contactAngle);
        traveledAfterglow *= smoothstep(0.025, 0.220, progress);
        float circumferencePulse = leadingWave * 1.86 + traveledAfterglow * 0.94 + contactSpark * 1.82;
        float inwardProgress = smoothstep(0.0, 0.72, progress);
        float inwardReach = (mix(0.030, 0.105, inwardProgress) + pulseStrength * 0.012) * ${bowlImpactInwardReachScale.toFixed(3)};
        float insideDistance = max(1.0 - vRadiusBand, 0.0) + vWallDepth;
        float rimCore = 1.0 - smoothstep(inwardReach * 0.62, inwardReach, insideDistance);
        float innerFeather = smoothstep(${bowlImpactRimInnerRadius.toFixed(3)}, ${bowlRimInnerFeatherEnd.toFixed(3)}, vRadiusBand);
        float outerFeather = 1.0 - smoothstep(uOuterFeather.x, uOuterFeather.y, vRadiusBand);
        float wallFade = 1.0 - smoothstep(0.0, 0.34, vWallDepth);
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

        gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0) * wallFade);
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
    uniforms: {
      uOuterFeather: { value: bowlImpactFollowsWall ? drapedOuterFeather : flatOuterFeather },
    },
    vertexShader: `
      precision highp float;

      attribute vec4 aRimPulse;
      attribute vec2 aRimImpactDirection;

      varying vec2 vRadial;
      varying float vRadiusBand;
      varying float vWallDepth;
      varying vec4 vRimPulse;
      varying vec2 vImpactDirection;

      void main() {
        vec2 rim = position.xz;
        float radius = max(length(rim), 0.001);
        vRadial = rim / radius;
        vRadiusBand = radius;
        vWallDepth = ${rimWallDepth};
        vRimPulse = aRimPulse;
        vImpactDirection = aRimImpactDirection;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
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
      uOuterFeather: { value: drapedOuterFeather },
    },
    vertexShader: `
      precision highp float;

      uniform vec4 uRimPulse;
      uniform vec2 uRimImpactDirection;

      varying vec2 vRadial;
      varying float vRadiusBand;
      varying float vWallDepth;
      varying vec4 vRimPulse;
      varying vec2 vImpactDirection;

      void main() {
        vec2 rim = position.xz;
        float radius = max(length(rim), 0.001);
        vRadial = rim / radius;
        vRadiusBand = radius;
        vWallDepth = ${rimWallDepth};
        vRimPulse = uRimPulse;
        vImpactDirection = uRimImpactDirection;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: bowlResonanceFragmentShader,
  });
}
