import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { velocityWorldScale } from "../src/config";
import { DragMotion } from "../src/input/drag-motion";

// Drags to the right at a steady speed, in world units per second.
function drag({ speed = 2, seconds = 0.3, rate = 60 }) {
  const motion = new DragMotion(new THREE.Vector2(0, 0), 0);
  const events = Math.round(seconds * rate);
  for (let i = 1; i <= events; i += 1) {
    motion.moveTo(new THREE.Vector2((i / rate) * speed, 0), i / rate);
  }
  const time = events / rate;
  return { motion, time, x: time * speed };
}

function getSpeed(motion: DragMotion, time: number) {
  return motion.getVelocity(time).length() * velocityWorldScale;
}

describe("the motion of a dragged bowl", () => {
  test.each([30, 60, 120])("is the pointer's in a flick with %p events a second", (rate) => {
    const { motion, time } = drag({ rate });
    expect(getSpeed(motion, time)).toBeCloseTo(2, 1);
  });

  test("lasts between the events of a drag and is gone soon after them", () => {
    const { motion, time } = drag({});
    expect(getSpeed(motion, time + 0.08)).toBe(getSpeed(motion, time));
    expect(getSpeed(motion, time + 0.13)).toBeLessThan(getSpeed(motion, time));
    expect(getSpeed(motion, time + 0.18)).toBe(0);
  });

  test("does not come back with a small move after a long hold", () => {
    const { motion, time, x } = drag({});
    motion.moveTo(new THREE.Vector2(x + 0.02, 0), time + 1);
    expect(getSpeed(motion, time + 1)).toBeLessThan(0.03);
  });

  test("starts afresh in a flick after a long hold", () => {
    const { motion, time, x } = drag({});
    for (let i = 1; i <= 12; i += 1) {
      motion.moveTo(new THREE.Vector2(x, i * 0.03), time + 1 + i / 60);
    }
    const velocity = motion.getVelocity(time + 1.2);
    expect(velocity.x).toBeCloseTo(0);
    expect(velocity.y * velocityWorldScale).toBeCloseTo(1.8, 1);
  });

  test("ends when the pointer rests, however many events it sends", () => {
    const { motion, time, x } = drag({});
    for (let i = 1; i <= 15; i += 1) {
      motion.moveTo(new THREE.Vector2(x, 0), time + i / 60);
    }
    expect(getSpeed(motion, time + 0.25)).toBe(0);
  });
});
