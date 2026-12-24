import { expect, test } from "bun:test";
import { createContextWatch } from "../src/core/context-watch";

function setUp() {
  const gl = { lost: false, isContextLost: () => gl.lost };
  const message = { hidden: true };
  const watchContext = createContextWatch(gl, message);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i += 1) {
      watchContext(1 / 60);
    }
  };
  return { gl, message, run };
}

test("says nothing when the graphics come back soon, however often they go", () => {
  const { gl, message, run } = setUp();
  for (let i = 0; i < 3; i += 1) {
    gl.lost = true;
    run(2.5);
    expect(message.hidden).toBe(true);
    gl.lost = false;
    run(0.1);
    expect(message.hidden).toBe(true);
  }
});

test("shows the message when they stay away, and hides it when they return", () => {
  const { gl, message, run } = setUp();
  gl.lost = true;
  run(3.1);
  expect(message.hidden).toBe(false);
  gl.lost = false;
  run(0.1);
  expect(message.hidden).toBe(true);
});
