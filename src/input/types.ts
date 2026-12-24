import * as THREE from "three";
import type { BowlBody } from "../bowls/types";
import type { DragMotion } from "./drag-motion";

export type DragState = {
  bowl: BowlBody;
  pointerId: number;
  // How far above the water the pointer holds the bowl, and where the bowl's
  // center is from there.
  grabHeight: number;
  offset: THREE.Vector2;
  lastRippleAt: number;
  lastRipplePoint: THREE.Vector2;
  motion: DragMotion;
};

export type CameraOrbitState = {
  azimuth: number;
  pitch: number;
  distance: number;
  minDistance: number;
  maxDistance: number;
  minPitch: number;
  maxPitch: number;
  hasUserControl: boolean;
};

export type CameraOrbitDragState = {
  pointerId: number;
  previousClientX: number;
  previousClientY: number;
};
