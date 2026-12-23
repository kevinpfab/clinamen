import { flowJetPulseInterval, simulationSettings } from "../config";
import { getWaterSurfaceRadius } from "../core/world";
import { getBasinJetSources, type BasinJetSource } from "../physics/flow";
import { waterUniforms } from "./uniforms";
import { queueDirectionalWaterImpulse } from "./simulation";

// Keeps the shared water uniforms in step with the basin jets, and pulses the
// jets into the simulation.
let sources: BasinJetSource[] = [];

// Call when the pool changes size or the flow changes shape.
export function updateFlowJetState() {
  sources = getBasinJetSources(getWaterSurfaceRadius(), simulationSettings.flowShape);
  waterUniforms.uFlowJetCount.value = sources.length;
  sources.forEach((source, i) => {
    waterUniforms.uFlowJetData.value[i].set(source.x, source.y, source.directionX, source.directionY);
    waterUniforms.uFlowJetParams.value[i].set(source.radius, source.strength, source.phase);
  });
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

  for (const source of sources) {
    const pulse = 0.88 + Math.sin(elapsed * 1.86 + source.phase) * 0.18;
    queueDirectionalWaterImpulse(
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
