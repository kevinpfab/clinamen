import { getBowlCenterLimit } from "../bowls/tuning";
import type { BowlBody } from "../bowls/types";
import { pseudoRandom } from "../core/math";

// The spawn scatter can leave overlapping pairs (its sampler falls back to an
// unchecked center ring when the pool is crowded). Nothing moves until the
// simulation starts, so they would surface visibly intersecting. Relax the
// layout until every pair clears, with the hero immovable.
export function separateBowls(bowls: BowlBody[], hero: BowlBody) {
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
        if (distance >= gap) {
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
        if (a === hero || b === hero) {
          const mover = a === hero ? b : a;
          const sign = a === hero ? 1 : -1;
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
