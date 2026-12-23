import * as THREE from "three";

export function smootherstep(value: number) {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function logLerp(from: number, to: number, t: number) {
  return Math.exp(THREE.MathUtils.lerp(Math.log(from), Math.log(to), t));
}
