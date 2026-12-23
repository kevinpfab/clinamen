import { describe, expect, test } from "bun:test";
import { getWaterlineRadius } from "../src/bowls/geometry";

describe("getWaterlineRadius", () => {
  test("widens as a bowl sits deeper, and closes once the rim is under", () => {
    const shallow = getWaterlineRadius(0.1);
    const deep = getWaterlineRadius(0.5);
    expect(shallow).toBeGreaterThan(0);
    expect(deep).toBeGreaterThan(shallow);
    expect(deep).toBeLessThan(1);
    expect(getWaterlineRadius(0.7)).toBe(0);
  });
});
