import * as THREE from "three";

// Stable hash → [0, 1). Seeds the ripple texture, so it is the same every visit.
export function seededUnit(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453123;
  return value - Math.floor(value);
}

// Stable hash → [0, 1) used for bowl placement.
export function pseudoRandom(seed: number) {
  return THREE.MathUtils.euclideanModulo(Math.sin(seed) * 43758.5453123, 1);
}
