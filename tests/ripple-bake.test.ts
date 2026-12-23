import { describe, expect, test } from "bun:test";
import { bakeRippleTile } from "../src/room/ripple-bake";

const size = 128;
const { light: field, slopes } = bakeRippleTile(size);

describe("bakeRippleTile", () => {
  test("scales slopes to unit RMS and leaves the surface level on average", () => {
    let energy = 0;
    let sumX = 0;
    for (let i = 0; i < slopes.length; i += 2) {
      energy += slopes[i] ** 2 + slopes[i + 1] ** 2;
      sumX += slopes[i];
    }
    expect(energy / (size * size)).toBeCloseTo(1, 3);
    expect(sumX / (size * size)).toBeCloseTo(0, 3);
  });

  test("only moves light around, never adds or loses it", () => {
    const mean = field.reduce((sum, value) => sum + value, 0) / field.length;
    expect(mean).toBeCloseTo(1, 3);
    expect(field.every((value) => Number.isFinite(value) && value >= 0)).toBe(true);
  });

  test("gathers light into threads brighter than their surroundings", () => {
    const sorted = Float32Array.from(field).sort();
    const median = sorted[Math.floor(sorted.length * 0.5)];
    const bright = sorted[Math.floor(sorted.length * 0.98)];
    expect(median).toBeLessThan(1);
    expect(bright).toBeGreaterThan(median * 2.5);
  });

  test("tiles without a visible seam", () => {
    const columnStep = (a: number, b: number) => {
      let sum = 0;
      for (let y = 0; y < size; y += 1) {
        sum += Math.abs(field[y * size + a] - field[y * size + b]);
      }
      return sum / size;
    };
    let interior = 0;
    for (let x = 1; x < size; x += 1) {
      interior += columnStep(x - 1, x) / (size - 1);
    }
    expect(columnStep(size - 1, 0)).toBeLessThan(interior * 2);
  });
});
