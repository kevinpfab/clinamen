import * as THREE from "three";
import { waterPlaneY } from "../config";
import { camera, renderer } from "../core/stage";

const pointerNdc = new THREE.Vector2();
const pointerWorld = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -waterPlaneY);

// Where on the water a pointer is, or null when it points above the horizon.
export function getPointerWaterPoint(event: PointerEvent) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -(((event.clientY - rect.top) / rect.height) * 2 - 1),
  );
  raycaster.setFromCamera(pointerNdc, camera);

  if (!raycaster.ray.intersectPlane(waterPlane, pointerWorld)) {
    return null;
  }

  return new THREE.Vector2(pointerWorld.x, pointerWorld.z);
}
