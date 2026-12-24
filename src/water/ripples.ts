import * as THREE from "three";
import { maxDragWorldSpeed, velocityWorldScale } from "../config";
import { getWaterSurfaceRadius } from "../core/world";
import type { DragState } from "../input/types";
import { queueWaterImpulse } from "./simulation";

// Every ripple is one push into the simulation: a collision, a strike, a bowl
// surfacing, a step of a drag. A harder push is mostly a wider one, so the water
// never splashes.
export function addRipple(x: number, z: number, strength: number) {
  const radius = 0.14 + strength * 0.40;
  // A push against the wall would lose half of itself to it.
  const reach = getWaterSurfaceRadius() - radius;
  const inward = Math.min(1, reach / Math.max(Math.hypot(x, z), 0.001));
  queueWaterImpulse(x * inward, z * inward, radius, (0.6 * strength) / (1 + strength * 4));
}

// Behind a dragged or released bowl, where it leaves the water.
export function addDragRipple({ bowl }: DragState) {
  const speed = bowl.velocity.length() * velocityWorldScale;
  if (speed < 0.14) {
    return;
  }

  const setback = (bowl.radius * velocityWorldScale) / speed;
  addRipple(
    bowl.mesh.position.x - bowl.velocity.x * setback,
    bowl.mesh.position.z - bowl.velocity.y * setback,
    0.03 + 0.06 * Math.min(speed / maxDragWorldSpeed, 1),
  );
}

export function updateDragRipples(state: DragState, time: number) {
  const { bowl, lastRipplePoint, lastRippleAt } = state;
  const { x, z } = bowl.mesh.position;
  const moved = Math.hypot(x - lastRipplePoint.x, z - lastRipplePoint.y);
  if (moved < bowl.radius * 0.5 || time - lastRippleAt < 0.075) {
    return;
  }

  addDragRipple(state);
  lastRipplePoint.set(x, z);
  state.lastRippleAt = time;
}
