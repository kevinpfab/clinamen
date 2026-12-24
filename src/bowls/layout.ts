import { pseudoRandom } from "../core/math";
import { getBowlCenterLimit } from "./tuning";
import type { BowlBody } from "./types";

// Pairs settle against each other in ever smaller steps. This is close enough.
const tolerance = 0.000001;

// The spawn scatter can leave overlapping pairs (its sampler falls back to an
// unchecked center ring when the pool is crowded), and so does a pool that
// shrinks. The simulation would throw them apart, and while it waits for the
// intro they would be seen intersecting. Relax the layout until every pair
// clears, with the anchor immovable.
export function separateBowls(bowls: BowlBody[], anchor: BowlBody | null) {
  for (let iteration = 0; iteration < 120; iteration += 1) {
    let separated = true;
    for (let i = 0; i < bowls.length; i += 1) {
      for (let j = i + 1; j < bowls.length; j += 1) {
        const a = bowls[i];
        const b = bowls[j];
        const gap = a.radius + b.radius + 0.06;
        const dx = b.mesh.position.x - a.mesh.position.x;
        const dz = b.mesh.position.z - a.mesh.position.z;
        const distance = Math.hypot(dx, dz);
        if (distance >= gap - tolerance) {
          continue;
        }

        separated = false;
        let normalX: number;
        let normalZ: number;
        if (distance > 0.001) {
          normalX = dx / distance;
          normalZ = dz / distance;
        } else {
          const angle = pseudoRandom(a.id * 13.7 + b.id * 3.1 + iteration * 0.7) * Math.PI * 2;
          normalX = Math.cos(angle);
          normalZ = Math.sin(angle);
        }

        const shortfall = gap - distance;
        if (a === anchor || b === anchor) {
          const mover = a === anchor ? b : a;
          const sign = a === anchor ? 1 : -1;
          mover.mesh.position.x += normalX * shortfall * sign;
          mover.mesh.position.z += normalZ * shortfall * sign;
          clampToBasin(mover);
        } else {
          const push = shortfall * 0.55;
          a.mesh.position.x -= normalX * push;
          a.mesh.position.z -= normalZ * push;
          b.mesh.position.x += normalX * push;
          b.mesh.position.z += normalZ * push;
          clampToBasin(a);
          clampToBasin(b);
        }
      }
    }

    if (separated) {
      break;
    }
  }
}

function clampToBasin(bowl: BowlBody) {
  const limit = getBowlCenterLimit(bowl.radius);
  const length = Math.hypot(bowl.mesh.position.x, bowl.mesh.position.z);
  if (length > limit) {
    const scale = limit / length;
    bowl.mesh.position.x *= scale;
    bowl.mesh.position.z *= scale;
  }
}
