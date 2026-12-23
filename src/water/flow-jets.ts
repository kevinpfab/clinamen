import {
  flowJetPulseInterval,
  maxFlowJets,
  simulationSettings,
} from "../config";
import { getWaterSurfaceRadius } from "../core/world";
import { getBasinJetSources } from "../physics/flow";
import { waterUniforms } from "./uniforms";
import { queueDirectionalWaterImpulseComponents } from "./simulation";

// Keeps the shared water uniforms in step with the basin jets, and pulses the
// jets into the simulation.
function getActiveFlowJetSources() {
  return getBasinJetSources(getWaterSurfaceRadius(), simulationSettings.flowShape);
}

export function updateFlowJetState() {
  const sources = getActiveFlowJetSources();
  waterUniforms.uFlowJetCount.value = sources.length;

  for (let i = 0; i < maxFlowJets; i += 1) {
    const source = sources[i];
    if (!source) {
      waterUniforms.uFlowJetData.value[i].set(0, 0, 1, 0);
      waterUniforms.uFlowJetParams.value[i].set(0, 0, 0, 0);
      continue;
    }

    waterUniforms.uFlowJetData.value[i].set(source.x, source.y, source.directionX, source.directionY);
    waterUniforms.uFlowJetParams.value[i].set(source.radius, source.strength, source.markerWidth, source.phase);
  }
}

// The jets pulse at a fixed cadence.
let lastFlowJetPulseAt = -10;

export function resetFlowJetTiming() {
  lastFlowJetPulseAt = -10;
}

export function emitFlowJetImpulses(elapsed: number) {
  if (elapsed - lastFlowJetPulseAt < flowJetPulseInterval) {
    return;
  }

  const sources = getActiveFlowJetSources();
  for (const source of sources) {
    const pulse = 0.88 + Math.sin(elapsed * 1.86 + source.phase) * 0.18;
    queueDirectionalWaterImpulseComponents(
      source.x,
      source.y,
      source.directionX,
      source.directionY,
      source.radius,
      source.strength * pulse,
    );
  }
  lastFlowJetPulseAt = elapsed;
}
