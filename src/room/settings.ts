import * as THREE from "three";

// The light and materials of the hall: a white room in late afternoon, with
// low sun through tall windows. Colors are linear RGB. The shaders see these as
// constants; glsl.ts writes them out.
export const roomSettings = {
  // Points toward the sun.
  sunDirection: new THREE.Vector3(-0.84, 0.45, 0.3).normalize(),
  // Light arriving straight from the sun, and from everything else.
  sunIrradiance: [9.4, 7.0, 4.5],
  skyIrradiance: [0.95, 1.04, 1.16],
  // Widens shadow edges.
  sunSoftness: 0.012,
  liner: [0.2, 0.61, 0.82],
  tileSize: 0.36,
  // How strongly each color is absorbed per unit of water.
  absorption: [1.45, 0.25, 0.1],
  // Ambient ripple steepness. Real indoor water is almost flat.
  rippleSlope: 0.018,
  deckGloss: 0.7,
} as const;
