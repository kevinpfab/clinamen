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

const level = new THREE.Plane(new THREE.Vector3(0, 1, 0));
const crossing = new THREE.Vector3();

// Where a ray passes a height above the water, or null when it never does.
export function getPointAtHeight(ray: THREE.Ray, height: number) {
  level.constant = -height;
  if (!ray.intersectPlane(level, crossing)) {
    return null;
  }
  return new THREE.Vector2(crossing.x, crossing.z);
}
