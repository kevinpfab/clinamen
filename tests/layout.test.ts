import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import * as THREE from "three";
import { separateBowls } from "../src/bowls/layout";
import { getBowlCenterLimit, getBowlRadius } from "../src/bowls/tuning";
import type { BowlBody } from "../src/bowls/types";
import { world } from "../src/config";
import { pseudoRandom } from "../src/core/math";

const poolWidth = world.width;

// Bowls all over a wide pool, moved in to the wall of a phone's.
function rotatePhone(count = 100) {
  world.width = 14.4;
  const bowls = Array.from({ length: count }, (_, id) => {
    const radius = getBowlRadius(id, count);
    const angle = pseudoRandom(id * 3.7) * Math.PI * 2;
    const distance = Math.sqrt(pseudoRandom(id * 9.1 + 1)) * getBowlCenterLimit(radius);
    const position = new THREE.Vector3(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);
    return { id, radius, mesh: { position } } as BowlBody;
  });

  world.width = 9.8;
  for (const { radius, mesh } of bowls) {
    mesh.position.clampLength(0, getBowlCenterLimit(radius));
  }
  return bowls;
}

function countOverlaps(bowls: BowlBody[]) {
  let overlaps = 0;
  for (const [i, a] of bowls.entries()) {
    for (const b of bowls.slice(i + 1)) {
      if (a.mesh.position.distanceTo(b.mesh.position) < a.radius + b.radius) {
        overlaps += 1;
      }
    }
  }
  return overlaps;
}

beforeEach(() => {
  world.width = 9.8;
});

afterEach(() => {
  world.width = poolWidth;
});

describe("separateBowls", () => {
  test("parts every pair and keeps them in the pool", () => {
    const bowls = rotatePhone();
    expect(countOverlaps(bowls)).toBeGreaterThan(20);

    separateBowls(bowls, null);
    expect(countOverlaps(bowls)).toBe(0);
    for (const { radius, mesh } of bowls) {
      expect(mesh.position.length()).toBeLessThanOrEqual(getBowlCenterLimit(radius) + 1e-9);
    }
  });

  test("leaves the anchor where it is", () => {
    const bowls = rotatePhone();
    const anchor = bowls[0];
    anchor.mesh.position.set(0, 0, 0);

    separateBowls(bowls, anchor);
    expect(anchor.mesh.position.length()).toBe(0);
    expect(countOverlaps(bowls)).toBe(0);
  });

  test("comes to an end, after which nothing moves", () => {
    const bowls = rotatePhone(60);
    separateBowls(bowls, null);
    const before = bowls.map((bowl) => bowl.mesh.position.clone());

    separateBowls(bowls, null);
    expect(bowls.map((bowl) => bowl.mesh.position)).toEqual(before);
  });
});
