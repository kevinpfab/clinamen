import * as THREE from "three";
import { camera, cameraTarget } from "./stage";
import { isMobilePerformanceTarget } from "../config";
import type { CameraOrbitState } from "../input/types";
import { getWaterSurfaceRadius } from "./world";

// Orbit camera state and the math that frames the pool responsively. Pointer and
// pinch handlers mutate cameraOrbit and call applyCameraOrbit to recompute the view.
export const cameraOrbit: CameraOrbitState = {
  azimuth: 0,
  pitch: 0.60,
  distance: 17.4,
  minDistance: 7,
  maxDistance: 36,
  minPitch: 0.12,
  maxPitch: 1.46,
  hasUserControl: false,
};

function getResponsiveCameraDefaults(aspect: number) {
  const isPortrait = aspect < 1;
  const useMobileOverview = isMobilePerformanceTarget || isPortrait;

  if (useMobileOverview) {
    return {
      fov: 54,
      azimuth: 0,
      pitch: 1.38,
      distance: 20.2,
    };
  }

  const height = 9.8;
  const depth = 14.4;
  return {
    fov: 48,
    azimuth: 0,
    pitch: Math.atan2(height, depth),
    distance: Math.hypot(height, depth),
  };
}

function getPoolFitDistance(radius: number, fovDeg: number, aspect: number) {
  // Treat the pool as a bounding sphere of `radius` and back the camera off far
  // enough that it sits inside the frustum on the narrower axis (width in
  // portrait). Keeps the whole basin on screen without page scrolling.
  const halfVertical = THREE.MathUtils.degToRad(fovDeg) / 2;
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * aspect);
  const halfAngle = Math.min(halfVertical, halfHorizontal);
  const margin = 1.1;
  return (radius * margin) / Math.sin(halfAngle);
}

// The resting view of the whole pool for a window of this shape.
export function getOverviewPose(aspect: number) {
  const { fov, azimuth, pitch, distance } = getResponsiveCameraDefaults(aspect);
  if (aspect >= 1) {
    return { azimuth, pitch, distance };
  }

  const fitDistance = getPoolFitDistance(getWaterSurfaceRadius(), fov, aspect);
  return { azimuth, pitch, distance: Math.max(distance, fitDistance) };
}

// Fits the camera to the window. Once the visitor has moved it, the view stays
// theirs and is only kept within reach.
export function frameCamera(aspect: number) {
  const { fov, distance } = getResponsiveCameraDefaults(aspect);
  const overview = getOverviewPose(aspect);
  camera.aspect = aspect;
  camera.fov = fov;
  cameraOrbit.minDistance = Math.max(getWaterSurfaceRadius() * 0.88, 6.8);
  // In a very narrow window the resting view alone is farther away than that.
  cameraOrbit.maxDistance = Math.max(distance * 2.2, overview.distance);

  if (!cameraOrbit.hasUserControl) {
    Object.assign(cameraOrbit, overview);
  }

  cameraOrbit.pitch = THREE.MathUtils.clamp(
    cameraOrbit.pitch,
    cameraOrbit.minPitch,
    cameraOrbit.maxPitch,
  );
  cameraOrbit.distance = THREE.MathUtils.clamp(
    cameraOrbit.distance,
    cameraOrbit.minDistance,
    cameraOrbit.maxDistance,
  );
  camera.updateProjectionMatrix();
  applyCameraOrbit();
}

export function applyCameraOrbit() {
  const horizontalDistance = Math.cos(cameraOrbit.pitch) * cameraOrbit.distance;
  camera.position.set(
    cameraTarget.x + Math.sin(cameraOrbit.azimuth) * horizontalDistance,
    cameraTarget.y + Math.sin(cameraOrbit.pitch) * cameraOrbit.distance,
    cameraTarget.z + Math.cos(cameraOrbit.azimuth) * horizontalDistance,
  );
  camera.lookAt(cameraTarget);
  camera.updateMatrixWorld();
}
