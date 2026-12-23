import * as THREE from "three";
import { applyCameraOrbit, cameraOrbit } from "../core/camera-controls";

// Moves the visitor's camera, within its limits. From then on the view is
// theirs and no longer follows the window.
export function moveCamera(turn: number, tilt: number, zoomFactor: number) {
  cameraOrbit.azimuth += turn;
  cameraOrbit.pitch = THREE.MathUtils.clamp(
    cameraOrbit.pitch + tilt,
    cameraOrbit.minPitch,
    cameraOrbit.maxPitch,
  );
  cameraOrbit.distance = THREE.MathUtils.clamp(
    cameraOrbit.distance * zoomFactor,
    cameraOrbit.minDistance,
    cameraOrbit.maxDistance,
  );
  cameraOrbit.hasUserControl = true;
  applyCameraOrbit();
}
