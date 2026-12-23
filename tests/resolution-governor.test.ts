import { describe, expect, test } from "bun:test";
import { getMinPixelRatio, ResolutionGovernor } from "../src/core/resolution-governor";

const smoothMs = 1000 / 60 + 0.01;

type Machine = {
  // Milliseconds of work per frame at a pixel ratio.
  workMs: (pixelRatio: number) => number;
  hz?: number;
  displayRatio?: number;
  minPixelRatio?: number;
};

// Runs the governor for two minutes against a display that shows a finished
// frame at its next refresh, so every interval is a whole number of refreshes.
function run({ workMs, hz = 60, displayRatio = 2, minPixelRatio = 1 }: Machine) {
  const governor = new ResolutionGovernor();
  const refreshMs = 1000 / hz;
  const ratios = [displayRatio];
  let frameMs = 0;
  for (let time = 0; time < 120_000; time += frameMs) {
    const pixelRatio = Math.min(displayRatio, governor.cap);
    frameMs = Math.max(1, Math.ceil(workMs(pixelRatio) / refreshMs)) * refreshMs;
    if (governor.sample(frameMs, pixelRatio, minPixelRatio)) {
      ratios.push(Math.min(displayRatio, governor.cap));
    }
  }
  return { pixelRatio: ratios[ratios.length - 1], frameMs, ratios };
}

// Work bound by pixels, given its cost at a pixel ratio of 2.
const pixelBound = (msAtTwo: number) => (ratio: number) => msAtTwo * (ratio / 2) ** 2;

describe("ResolutionGovernor", () => {
  test("leaves a smooth display untouched", () => {
    expect(run({ workMs: () => 14 }).ratios).toEqual([2]);
    expect(run({ workMs: () => 7, hz: 120 }).ratios).toEqual([2]);
  });

  test("finds the ratio a pixel-bound machine can hold at 60 Hz", () => {
    for (const ms of [18, 24, 28, 32, 48, 60]) {
      const { frameMs, ratios } = run({ workMs: pixelBound(ms) });
      expect(frameMs).toBeLessThanOrEqual(smoothMs);
      expect(ratios).toEqual([...ratios].sort((a, b) => b - a));
    }
  });

  test("softens no more than one step when one is enough", () => {
    expect(run({ workMs: pixelBound(24) }).ratios).toHaveLength(2);
  });

  test("asks a 120 Hz display for 60 frames a second, not 120", () => {
    expect(run({ workMs: pixelBound(16), hz: 120 }).ratios).toEqual([2]);
    expect(run({ workMs: pixelBound(30), hz: 120 }).frameMs).toBeLessThanOrEqual(smoothMs);
  });

  test("restores full resolution when frames are capped, not pixel-bound", () => {
    for (const hz of [60, 120]) {
      const { pixelRatio, ratios } = run({ workMs: () => 33, hz, displayRatio: 1.5 });
      expect(pixelRatio).toBe(1.5);
      expect(ratios).toHaveLength(4);
    }
  });

  test("relieves a machine slower than eight frames a second", () => {
    const { pixelRatio, frameMs } = run({ workMs: pixelBound(180) });
    expect(pixelRatio).toBe(1);
    expect(frameMs).toBeLessThanOrEqual(50.01);
  });

  test("stops at the lowest ratio it is given", () => {
    expect(run({ workMs: pixelBound(400), displayRatio: 1 }).ratios).toEqual([1]);
    expect(run({ workMs: pixelBound(240), displayRatio: 1, minPixelRatio: 0.5 }).pixelRatio).toBe(0.5);
  });

  test("ignores hitches and stalls", () => {
    for (const hitchMs of [110, 450, 4000]) {
      const governor = new ResolutionGovernor();
      for (let i = 0; i < 2000; i += 1) {
        governor.sample(i % 150 === 0 ? hitchMs : smoothMs, 2, 1);
      }
      expect(governor.cap).toBe(Number.POSITIVE_INFINITY);
    }
  });
});

describe("getMinPixelRatio", () => {
  test("keeps every CSS pixel up to full HD, and full HD's worth beyond", () => {
    expect(getMinPixelRatio(390, 844)).toBe(1);
    expect(getMinPixelRatio(1920, 1080)).toBe(1);
    expect(getMinPixelRatio(3840, 2160)).toBe(0.5);
  });
});
