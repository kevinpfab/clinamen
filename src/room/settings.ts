import * as THREE from "three";

// The light and materials of the hall: a white room in late afternoon, with
// low sun through tall windows. Colors are linear RGB. The shaders see these as
// constants; glsl.ts writes them out.
export const roomSettings = {
  // The hall in its own units, where the pool's radius is 7.9. x runs from the
  // windows to the wall facing them, y from the floor to the ceiling.
  hallLow: [-13, 0, -17],
  hallHigh: [13, 10.5, 21],
  // From the middle of one window to the next.
  windowPeriod: 5.4,
  // Points toward the sun. Two limits if you move it: x must stay negative,
  // because the windows are on that side and hall.glsl divides by it; and below
  // roughly 10 degrees of elevation the bowls' shadows outreach cellReach in
  // bowl-cells.ts and break off.
  sunDirection: new THREE.Vector3(-0.84, 0.45, 0.3).normalize(),
  // Light arriving straight from the sun, and from everything else.
  sunIrradiance: [9.4, 7.0, 4.5],
  skyIrradiance: [0.95, 1.04, 1.16],
  // Widens shadow edges.
  sunSoftness: 0.012,
  liner: [0.2, 0.61, 0.82],
  tileSize: 0.36,
  waterDepth: 0.66,
  // How strongly each color is absorbed per unit of water.
  absorption: [1.45, 0.25, 0.1],
  // Ambient ripple steepness. Real indoor water is almost flat.
  rippleSlope: 0.018,
  deckGloss: 0.7,
} as const;
