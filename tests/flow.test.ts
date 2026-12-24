import { describe, expect, test } from "bun:test";
import {
  FLOW_SHAPES,
  getBasinJetSources,
  maxBasinJetSourceCount,
  sampleBasinCurrent,
  type FlowShape,
} from "../src/physics/flow";

const poolRadius = 7.9;
const bowlRadius = 0.35;
const directions = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2);

function sample(shape: FlowShape, angle: number, distance: number, elapsed: number) {
  const x = Math.cos(angle) * distance * poolRadius;
  const y = Math.sin(angle) * distance * poolRadius;
  const out = { x: 0, y: 0, energy: 0 };
  return sampleBasinCurrent(x, y, poolRadius, bowlRadius, elapsed, shape, out);
}

describe.each([...FLOW_SHAPES])("the %s current", (shape) => {
  test("flows gently inside the pool and not at all beyond its wall", () => {
    for (const angle of directions) {
      for (const elapsed of [0, 12.4, 300]) {
        const inside = sample(shape, angle, 0.7, elapsed);
        const speed = Math.hypot(inside.x, inside.y);
        expect(speed).toBeGreaterThan(0);
        expect(speed).toBeLessThan(0.2);
        expect(inside.energy).toBeWithin(0, 1.0001);
        expect(sample(shape, angle, 1.05, elapsed)).toEqual({ x: 0, y: 0, energy: 0 });
      }
    }
  });

  test("has no sudden change for a bowl to jerk on", () => {
    const step = 0.01;
    for (const angle of directions) {
      for (let distance = 0; distance < 1.1; distance += step) {
        const here = sample(shape, angle, distance, 5);
        const next = sample(shape, angle, distance + step, 5);
        expect(Math.hypot(next.x - here.x, next.y - here.y)).toBeLessThan(0.04);
      }
    }
  });

  test("comes from jets in the wall, no more than the shaders have room for", () => {
    const sources = getBasinJetSources(poolRadius, shape);
    expect(sources.length).toBeWithin(1, maxBasinJetSourceCount + 1);
    for (const source of sources) {
      expect(Math.hypot(source.x, source.y) / poolRadius).toBeCloseTo(0.99, 1);
      expect(Math.hypot(source.directionX, source.directionY)).toBeCloseTo(1);
      // Into the pool, not into the wall.
      expect(source.x * source.directionX + source.y * source.directionY).toBeLessThan(0);
    }
  });
});
