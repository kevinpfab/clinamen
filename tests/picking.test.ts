import { expect, test } from "bun:test";
import * as THREE from "three";
import { BowlInstanceRenderer } from "../src/bowls/instances";
import { getBowlPlaneY } from "../src/bowls/tuning";
import type { BowlBody } from "../src/bowls/types";
import { getPointAtHeight } from "../src/core/math";

function bowlAt(x: number, z: number, radius = 0.5) {
  return {
    radius,
    emergence: 1,
    toneRatio: 0,
    mesh: { position: new THREE.Vector3(x, getBowlPlaneY(radius), z), rotation: new THREE.Euler() },
    resonance: { strength: 0, envelope: 0 },
  } as BowlBody;
}

// Looks low across the water from the near side at a point just under the
// crown of a bowl's far rim.
function lookAtFarRim(bowl: BowlBody) {
  const { x, z } = bowl.mesh.position;
  const from = new THREE.Vector3(0, 2, 12);
  const target = new THREE.Vector3(x, bowl.radius * 0.42, z - bowl.radius * 0.95);
  return new THREE.Raycaster(from, target.sub(from).normalize());
}

test("a ray picks the porcelain it meets, not the bowl where it meets the water", () => {
  const near = bowlAt(0, 0);
  const behind = bowlAt(0, -1.8);
  const drawn = new BowlInstanceRenderer([behind, near], new THREE.MeshPhysicalMaterial());
  drawn.update([behind, near]);

  const raycaster = lookAtFarRim(near);
  const onWater = getPointAtHeight(raycaster.ray, 0);
  expect(Math.abs((onWater?.y ?? 0) - behind.mesh.position.z)).toBeLessThan(behind.radius);
  expect(drawn.raycast(raycaster).instanceId).toBe(1);
});

test("bowls are picked where they are now, however far they have moved", () => {
  const bowl = bowlAt(0, 0);
  const drawn = new BowlInstanceRenderer([bowl], new THREE.MeshPhysicalMaterial());
  drawn.update([bowl]);
  expect(drawn.raycast(lookAtFarRim(bowl)).instanceId).toBe(0);

  bowl.mesh.position.x = 6;
  drawn.update([bowl]);
  expect(drawn.raycast(lookAtFarRim(bowl)).instanceId).toBe(0);
});
