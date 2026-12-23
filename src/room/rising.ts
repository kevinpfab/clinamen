import * as THREE from "three";
import { getBowlShape } from "../bowls/geometry";
import type { BowlBody } from "../bowls/types";
import { roomSettings } from "./settings";

// During the intro bowls come up through the water. The porcelain itself is
// hidden below the surface, so the water draws what is under it from these.
const shape = getBowlShape();

export function isRising(bowl: BowlBody) {
  return bowl.emergence > 0 && bowl.emergence < 1;
}

// How much of its freeboard a bowl has: 0 until its rim breaks the surface, 1
// once it floats.
export function getSurfaced(bowl: BowlBody) {
  if (bowl.emergence >= 1) {
    return 1;
  }
  const rimY = bowl.mesh.position.y + bowl.radius * shape.rimHeight;
  return THREE.MathUtils.clamp(rimY / (bowl.radius * shape.rimFreeboard), 0, 1);
}

// Where the base of a rising bowl is seen. Bowls wait below the pool's floor;
// under the surface their way is shortened so that they come off the floor
// instead of through it, and it joins their true height as the rim gets there.
export function getSeenHeight(bowl: BowlBody) {
  const rimHeight = bowl.radius * shape.rimHeight;
  const overRim = -bowl.mesh.position.y - rimHeight;
  if (overRim <= 0) {
    return bowl.mesh.position.y;
  }
  const room = Math.max(roomSettings.waterDepth - rimHeight, 0.01);
  return -rimHeight - room * (1 - Math.exp(-overRim / room));
}
