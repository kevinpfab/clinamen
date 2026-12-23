import { describe, expect, test } from "bun:test";
import { ResolutionGovernor } from "../src/core/resolution-governor";

// Runs the governor against a machine whose frame time depends on pixel ratio.
function run(frameMsAt: (pixelRatio: number) => number, frames: number, displayRatio = 2) {
  const governor = new ResolutionGovernor();
  let changes = 0;
  for (let i = 0; i < frames; i += 1) {
    const pixelRatio = Math.min(displayRatio, governor.cap);
    if (governor.sample(frameMsAt(pixelRatio), pixelRatio)) {
      changes += 1;
    }
  }
  return { pixelRatio: Math.min(displayRatio, governor.cap), changes };
}

describe("ResolutionGovernor", () => {
  test("leaves a smooth display untouched", () => {
    expect(run(() => 16.7, 2000)).toEqual({ pixelRatio: 2, changes: 0 });
  });

  test("steps down until a pixel-bound machine is smooth", () => {
    const { pixelRatio } = run((ratio) => 8 * ratio * ratio, 4000);
    expect(pixelRatio).toBeLessThan(2);
    expect(pixelRatio).toBeGreaterThanOrEqual(1);
    expect(8 * pixelRatio * pixelRatio).toBeLessThanOrEqual(21);
  });

  test("restores full resolution when frames are throttled, not pixel-bound", () => {
    expect(run(() => 33.3, 4000)).toEqual({ pixelRatio: 2, changes: 2 });
  });

  test("never drops below one pixel per CSS pixel", () => {
    expect(run((ratio) => 100 * ratio, 4000, 1).pixelRatio).toBe(1);
    expect(run((ratio) => 40 * ratio * ratio, 4000, 1.5).pixelRatio).toBe(1);
  });

  test("ignores isolated hitches", () => {
    const governor = new ResolutionGovernor();
    for (let i = 0; i < 2000; i += 1) {
      governor.sample(i % 10 === 0 ? 110 : 16.7, 2);
    }
    expect(governor.cap).toBe(Number.POSITIVE_INFINITY);
  });
});
