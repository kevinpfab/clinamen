import { simulationSettings } from "../config";
import { getWaterSurfaceRadius } from "../core/world";
import { getBasinJetSources } from "../physics/flow";
import { waterUniforms } from "./uniforms";

// Keeps the shared water uniforms in step with the basin jets. Call when the
// pool changes size or the flow changes shape.
export function updateFlowJetState() {
  const sources = getBasinJetSources(getWaterSurfaceRadius(), simulationSettings.flowShape);
  waterUniforms.uFlowJetCount.value = sources.length;
  sources.forEach((source, i) => {
    waterUniforms.uFlowJetData.value[i].set(source.x, source.y, source.directionX, source.directionY);
    waterUniforms.uFlowJetParams.value[i].set(source.radius, source.strength, source.phase);
  });
}
