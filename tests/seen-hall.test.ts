import { expect, test } from "bun:test";
import { giveWay } from "../src/room/seen-hall";

test("a wall stands still until the camera comes close, then stays ahead of it", () => {
  expect(giveWay(10)).toBe(0);
  expect(giveWay(2)).toBe(0);
  let last = 2;
  // On through the wall and thirty units beyond it.
  for (let room = 2; room >= -30; room -= 0.25) {
    const seen = room + giveWay(room);
    expect(seen).toBeGreaterThanOrEqual(last);
    last = seen;
  }
});
