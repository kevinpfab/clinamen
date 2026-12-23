import * as THREE from "three";
import type { BowlSystem } from "../bowls/system";
import type { LightingSystem } from "../core/lighting";
import { renderer, scene } from "../core/stage";
import { waterUniforms } from "../water/uniforms";
import { logLerp } from "./easing";

// Exposure dims everything on screen. uSceneDim dims the room's own light on
// top of that, but not the spotlights, so in the title only their bowl shows.
// It starts from exactly zero, because even a trace of light would show the
// bright windows behind the title.
const titleExposure = 0.055;
const sceneDimExponent = 1.25;
const titleDim = titleExposure ** sceneDimExponent;

// Hero spotlights: the museum-vitrine light plus a soft front fill so the
// bowl's outer wall reads, and the only lights during the title (the sun is
// held at zero so the frame starts truly black). Intensity is candela, sized
// to read as normally-lit porcelain through the crushed title exposure. Only
// the porcelain reacts to them; the room is drawn by unlit shaders, so neither
// light stains the darkness.
const spotlightIntensity = 2600;
const fillLightIntensity = 680;
const warmupDelayMs = 1200;

function setExposure(exposure: number) {
  renderer.toneMappingExposure = exposure;
  waterUniforms.uSceneDim.value = (exposure ** sceneDimExponent - titleDim) / (1 - titleDim);
}

// The dark of the title, with light only on the bowl at the pool's center.
export function createDarkness(sun: LightingSystem["key"], bowlSystem: BowlSystem) {
  // Both lights sit on the camera's center axis (x = 0): off-axis light in a
  // black frame shifts the bowl's lit silhouette sideways and makes a
  // perfectly centered bowl read as off-center.
  const spotlight = new THREE.SpotLight(0xfff1de, spotlightIntensity, 0, 0.4, 0.9, 2);
  spotlight.position.set(0, 6.4, 1.6);
  // Front fill from the camera side so the outer porcelain wall stays visible
  // under the near-vertical key.
  const fillLight = new THREE.SpotLight(0xe8f0f4, fillLightIntensity, 0, 0.5, 0.95, 2);
  fillLight.position.set(0, 2.4, 5.2);
  fillLight.target.position.set(0, 0.1, 0);
  scene.add(spotlight, spotlight.target, fillLight, fillLight.target);

  const sunIntensity = sun.intensity;
  sun.intensity = 0;
  setExposure(titleExposure);

  // Lit programs are specialized by light count, so removing the two spotlights
  // at hand-off would compile a new one just as the first bowls surface. Build
  // it early, while the title screen is still. Only the porcelain is lit.
  const warmupTimer = window.setTimeout(() => {
    spotlight.visible = false;
    fillLight.visible = false;
    bowlSystem.compilePorcelain();
    spotlight.visible = true;
    fillLight.visible = true;
  }, warmupDelayMs);

  return {
    // 0 is the title's darkness, 1 the lit hall.
    lift(progress: number) {
      setExposure(logLerp(titleExposure, 1, progress));
      sun.intensity = sunIntensity * progress;
      spotlight.intensity = spotlightIntensity * (1 - progress);
      fillLight.intensity = fillLightIntensity * (1 - progress);
    },

    // Leaves the hall fully lit.
    dispose() {
      window.clearTimeout(warmupTimer);
      setExposure(1);
      sun.intensity = sunIntensity;
      scene.remove(spotlight, spotlight.target, fillLight, fillLight.target);
      spotlight.dispose();
      fillLight.dispose();
    },
  };
}
