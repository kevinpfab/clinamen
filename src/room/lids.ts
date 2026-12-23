import * as THREE from "three";
import { getWaterlineRadius } from "../bowls/geometry";
import type { BowlBody } from "../bowls/types";
import { maxWaterBowls } from "../config";
import { isRising } from "./rising";

const lidHeight = 0.004;
const radiusSteps = 64;

// The waterline radius of a bowl of radius 1, by how deep its center sits.
const radii = Array.from({ length: radiusSteps + 1 }, (_, step) =>
  getWaterlineRadius(step / radiusSteps));

function radiusAt(depth: number) {
  const position = THREE.MathUtils.clamp(depth, 0, 1) * radiusSteps;
  const step = Math.min(Math.floor(position), radiusSteps - 1);
  const next = radii[step + 1];
  // Don't blend toward zero across the rim; a lid ends where the bowl does.
  return next === 0 ? 0 : THREE.MathUtils.lerp(radii[step], next, position - step);
}

// Water must not fill the bowls, and the bowls are open. An invisible disc at
// each waterline writes depth only, so the water behind it is never drawn.
export function createLids() {
  const geometry = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ colorWrite: false });
  const mesh = new THREE.InstancedMesh(geometry, material, maxWaterBowls);
  mesh.frustumCulled = false;
  // After the porcelain, before the water.
  mesh.renderOrder = -0.5;
  const matrix = new THREE.Matrix4();

  return {
    mesh,

    update(bowls: BowlBody[]) {
      const count = Math.min(bowls.length, maxWaterBowls);
      for (let i = 0; i < count; i += 1) {
        const { position } = bowls[i].mesh;
        const { radius } = bowls[i];
        // A rising bowl comes up full; the water itself fades out inside it.
        const size = isRising(bowls[i]) ? 0 : radius * radiusAt(-position.y / radius);
        matrix.makeScale(size, 1, size);
        matrix.setPosition(position.x, lidHeight, position.z);
        mesh.setMatrixAt(i, matrix);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    },

    dispose() {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
