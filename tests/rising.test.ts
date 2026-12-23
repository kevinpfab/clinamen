import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { getBowlPlaneY } from "../src/bowls/tuning";
import type { BowlBody } from "../src/bowls/types";
import { bowlEmergenceDepth } from "../src/config";
import { getSeenHeight, getSurfaced } from "../src/room/rising";
import { roomSettings } from "../src/room/settings";

function bowlAt(emergence: number, radius: number) {
  const y = getBowlPlaneY(radius) - bowlEmergenceDepth * (1 - emergence);
  return { radius, emergence, mesh: { position: new THREE.Vector3(0, y, 0) } } as BowlBody;
}

describe("a rising bowl", () => {
  test.each([0.25, 0.5])("of radius %p is seen to leave the floor and only ever climb", (radius) => {
    let last = -roomSettings.waterDepth;
    for (let step = 0; step <= 100; step += 1) {
      const height = getSeenHeight(bowlAt(step / 100, radius));
      expect(height).toBeGreaterThan(last);
      last = height;
    }
  });

  test("is seen where it is once its rim is out", () => {
    const bowl = bowlAt(0.95, 0.5);
    expect(getSurfaced(bowl)).toBeGreaterThan(0);
    expect(getSeenHeight(bowl)).toBe(bowl.mesh.position.y);
  });
});
