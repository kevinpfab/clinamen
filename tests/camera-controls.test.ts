import { afterAll, expect, test } from "bun:test";
import * as THREE from "three";
import { world } from "../src/config";
import { getOverviewPose } from "../src/core/camera-controls";
import { getWaterSurfaceRadius } from "../src/core/world";

const originalWidth = world.width;
afterAll(() => {
  world.width = originalWidth;
});

// How much of the window's width and height the pool takes up, 1 being all.
function getPoolExtent(aspect: number, fov: number) {
  const { azimuth, pitch, distance } = getOverviewPose(aspect);
  const camera = new THREE.PerspectiveCamera(fov, aspect);
  camera.position.setFromSphericalCoords(distance, Math.PI / 2 - pitch, azimuth);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  const radius = getWaterSurfaceRadius();
  let extent = 0;
  for (let angle = 0; angle < Math.PI * 2; angle += 0.05) {
    const edge = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    edge.project(camera);
    extent = Math.max(extent, Math.abs(edge.x), Math.abs(edge.y));
  }
  return extent;
}

test("the resting view shows the whole pool in a tall window", () => {
  world.width = 9.8;
  for (const aspect of [0.3, 0.46, 0.6, 0.75, 0.99]) {
    expect(getPoolExtent(aspect, 54)).toBeWithin(0.5, 1);
  }
});

test("the resting view shows the whole pool in a wide window", () => {
  world.width = 14.4;
  for (const aspect of [1.1, 1.33, 1.78, 2.4]) {
    expect(getPoolExtent(aspect, 48)).toBeWithin(0.5, 1);
  }
});
