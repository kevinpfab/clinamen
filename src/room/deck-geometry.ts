import * as THREE from "three";
import { circularPoolSegments } from "../config";

// A square floor with a round hole for the pool.
export function createDeckGeometry(extent: number, poolRadius: number) {
  const half = extent / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half, -half);
  shape.lineTo(half, -half);
  shape.lineTo(half, half);
  shape.lineTo(-half, half);
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(poolRadius, 0);
  for (let i = 1; i <= circularPoolSegments; i += 1) {
    const angle = -(i / circularPoolSegments) * Math.PI * 2;
    hole.lineTo(Math.cos(angle) * poolRadius, Math.sin(angle) * poolRadius);
  }
  shape.holes.push(hole);

  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}
