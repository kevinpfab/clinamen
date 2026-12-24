import { maxFlowJets } from "../config";
import { waterUniforms } from "./uniforms";
import { noisePeriod } from "./noise-texture";

// The wall jets, written as a formula instead of simulated. A shader that
// includes this can ask jetField(p) for their height and energy at p.
export const jetFieldUniforms = {
  uTime: waterUniforms.uTime,
  uNoiseMap: waterUniforms.uNoiseMap,
  uFlowJetData: waterUniforms.uFlowJetData,
  uFlowJetParams: waterUniforms.uFlowJetParams,
  uFlowJetCount: waterUniforms.uFlowJetCount,
};

export const jetFieldShader = `
    uniform float uTime;
    uniform sampler2D uNoiseMap;
    uniform vec4 uFlowJetData[${maxFlowJets}];
    uniform vec3 uFlowJetParams[${maxFlowJets}];
    uniform int uFlowJetCount;

    const float BASIN_TAU = 6.28318530718;

    float valueNoise(vec2 p) {
      return texture2D(uNoiseMap, p * ${(1 / noisePeriod).toFixed(6)}).r;
    }

    // Height and energy of the jets: their current (channel) and surface wake,
    // gathered in one loop. Each jet is a narrow plume along the wall, so most
    // of the pool skips it.
    vec2 jetField(vec2 p) {
      float channel = 0.0;
      vec2 wake = vec2(0.0);

      for (int i = 0; i < ${maxFlowJets}; i++) {
        if (i >= uFlowJetCount) {
          break;
        }

        vec4 jet = uFlowJetData[i];
        vec3 params = uFlowJetParams[i];
        vec2 direction = length(jet.zw) > 0.001 ? normalize(jet.zw) : vec2(1.0, 0.0);
        vec2 tangent = vec2(-direction.y, direction.x);
        float radius = max(params.x, 0.001);
        vec2 offset = p - jet.xy;
        float along = dot(offset, direction);
        float across = dot(offset, tangent);
        if (along < -radius * 4.0 || abs(across) > radius * 7.5) {
          continue;
        }

        float strength = params.y;
        float phase = params.z;
        float d = length(offset);
        float activeAlong = max(along, 0.0);

        float jetNozzleScaled = d / (radius * 1.36);
        float jetNozzle = exp(-(jetNozzleScaled * jetNozzleScaled));
        float plumeAcross = across / (radius * 2.75);
        float plume = smoothstep(-radius * 0.35, radius * 0.80, along)
          * exp(-(plumeAcross * plumeAcross))
          * exp(-activeAlong / (radius * 8.8));
        float advected = along / radius * 0.42 - uTime * 0.62 + phase;
        float axialNoise = valueNoise(vec2(advected, across / radius * 1.75 + phase));
        float lane = sin((across / radius * 0.52 + axialNoise * 0.34 + phase * 0.17) * BASIN_TAU) * 0.5 + 0.5;
        float threadScaled = across / (radius * 0.74);
        float sideScaled = (abs(across) - radius * 1.36) / (radius * 0.56);
        float centerThread = exp(-(threadScaled * threadScaled));
        float sideThread = exp(-(sideScaled * sideScaled));
        float downstreamTexture = 0.48 + centerThread * 0.22 + sideThread * 0.16 + lane * 0.12 + axialNoise * 0.10;
        float pulse = sin((advected * 0.34 + phase) * BASIN_TAU) * 0.5 + 0.5;
        channel += (jetNozzle * 0.56 + plume * (downstreamTexture + pulse * 0.035)) * strength * 19.0;

        float downstream = smoothstep(-radius * 0.16, radius * 0.60, along);
        float lateralSpread = radius * (0.86 + activeAlong * 0.085);
        float centerScaled = across / max(lateralSpread, 0.001);
        float centerEnvelope = downstream
          * exp(-(centerScaled * centerScaled))
          * exp(-activeAlong / (radius * 7.8));
        float shoulderDistance = abs(across) - radius * (0.72 + activeAlong * 0.022);
        float shoulderScaled = shoulderDistance / (radius * 0.38 + activeAlong * 0.014);
        float shoulderEnvelope = downstream
          * exp(-(shoulderScaled * shoulderScaled))
          * exp(-activeAlong / (radius * 6.2));
        float nozzleScaled = d / (radius * 1.18);
        float nozzle = exp(-(nozzleScaled * nozzleScaled));
        float nozzlePulse = sin(uTime * 2.35 + phase * 1.37) * 0.5 + 0.5;
        float centerPhase = activeAlong / radius * 3.10 - uTime * 1.86 + phase * 1.71;
        float shoulderPhase = activeAlong / radius * 5.20 - uTime * 2.42 + abs(across) / radius * 0.78 + phase;
        float crossRipple = sin((across / radius) * 2.20 + activeAlong / radius * 0.48 - uTime * 1.18 + phase);
        float force = strength * 30.0;
        float centerWave = sin(centerPhase) * centerEnvelope;
        float shoulderWave = sin(shoulderPhase) * shoulderEnvelope;
        float turbulentThread = crossRipple * centerEnvelope * (0.20 + nozzlePulse * 0.12);

        wake.x += (
          centerWave * 0.052
          + shoulderWave * 0.026
          + turbulentThread * 0.017
          + nozzle * (0.021 + nozzlePulse * 0.016)
        ) * force;
        wake.y += (
          centerEnvelope * 0.32
          + shoulderEnvelope * 0.26
          + nozzle * (0.48 + nozzlePulse * 0.18)
        ) * force;
      }

      return wake * vec2(0.84, 0.86) + clamp(channel, 0.0, 1.35) * vec2(0.0035, 0.072);
    }
`;
