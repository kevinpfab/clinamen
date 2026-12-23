import { describe, expect, test } from "bun:test";
import { getBowlRimY, getWaterlineRadius } from "../src/bowls/geometry";

describe("getWaterlineRadius", () => {
  test("widens as a bowl sits deeper, and closes once the rim is under", () => {
    const shallow = getWaterlineRadius(getBowlRimY(1) * 0.2);
    const deep = getWaterlineRadius(getBowlRimY(1) * 0.8);
    expect(shallow).toBeGreaterThan(0);
    expect(deep).toBeGreaterThan(shallow);
    expect(deep).toBeLessThan(1);
    expect(getWaterlineRadius(getBowlRimY(1))).toBe(0);
  });
});
