import * as THREE from "three";
import { camera, renderer } from "../core/stage";

const pointerNdc = new THREE.Vector2();
const raycaster = new THREE.Raycaster();

// The line of sight through a pointer. Shared: the next call redirects it.
export function castPointer(event: PointerEvent) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -(((event.clientY - rect.top) / rect.height) * 2 - 1),
  );
  raycaster.setFromCamera(pointerNdc, camera);
  return raycaster;
}
