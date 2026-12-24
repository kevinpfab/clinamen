import { debugSettings, velocityWorldScale } from "../config";
import { getWaterSurfaceRadius } from "../core/world";
import type { BowlBody } from "../bowls/types";
import { queueWaterImpulse } from "./simulation";

// Every ripple is one push into the simulation: a collision, a strike, a bowl
// surfacing. A harder push is mostly a wider one, so the water never splashes.
export function addRipple(x: number, z: number, strength: number) {
  const radius = 0.22 + strength * 0.40;
  // A push against the wall would lose half of itself to it.
  const reach = getWaterSurfaceRadius() - radius;
  const inward = Math.min(1, reach / Math.max(Math.hypot(x, z), 0.001));
  const push = (debugSettings.rippleStrength * strength) / (1 + strength * 2);
  queueWaterImpulse(x * inward, z * inward, radius, push);
}

// Drifting bowls stay below this speed in every current, so only a thrown,
// dragged, or hard-hit bowl leaves a wake.
const wakeSpeedFloor = 0.6;

// Pushes the water up ahead of each fast bowl and down behind it. Call before
// every step of the simulation.
export function addWakes(bowls: BowlBody[]) {
  for (const { mesh, radius, velocity, emergence } of bowls) {
    const speed = velocity.length() * velocityWorldScale;
    if (speed <= wakeSpeedFloor || emergence < 1) {
      continue;
    }

    // Levels off, so that a quick drag doesn't tear the water.
    const excess = speed - wakeSpeedFloor;
    const strength = (debugSettings.wakeStrength * excess) / (1 + excess);
    const reach = (radius * 0.7 * velocityWorldScale) / speed;
    const aheadX = velocity.x * reach;
    const aheadZ = velocity.y * reach;
    const { x, z } = mesh.position;
    queueWaterImpulse(x + aheadX, z + aheadZ, radius * 0.6, strength);
    queueWaterImpulse(x - aheadX, z - aheadZ, radius * 0.6, -strength);
  }
}
