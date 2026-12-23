import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createKeyboardController } from "../src/input/keyboard-controller";

const originals = { window: globalThis.window, HTMLElement: globalThis.HTMLElement };
let listeners: Map<string, (event: unknown) => void>;
let view: { turn: number; tilt: number; distance: number };

function moveCamera(turn: number, tilt: number, zoomFactor: number) {
  view.turn += turn;
  view.tilt += tilt;
  view.distance *= zoomFactor;
}

function press(type: string, key: string, more = {}) {
  let prevented = false;
  listeners.get(type)?.({ key, code: key, target: null, preventDefault: () => (prevented = true), ...more });
  return prevented;
}

function run(controller: { update: (delta: number) => void }, seconds: number) {
  for (let i = 0; i < seconds * 60; i += 1) {
    controller.update(1 / 60);
  }
}

beforeEach(() => {
  listeners = new Map();
  view = { turn: 0, tilt: 0, distance: 10 };
  Object.assign(globalThis, {
    window: {
      addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type),
    },
    HTMLElement: class {
      matches() {
        return true;
      }
    },
  });
});

afterEach(() => {
  Object.assign(globalThis, originals);
});

describe("createKeyboardController", () => {
  test("turns while an arrow is held and comes to rest after", () => {
    const controller = createKeyboardController({ moveCamera });
    expect(press("keydown", "ArrowRight")).toBe(true);
    run(controller, 1);
    press("keyup", "ArrowRight");
    run(controller, 3);
    expect(view.turn).toBeCloseTo(0.7, 1);
    const resting = view.turn;
    run(controller, 1);
    expect(view.turn).toBe(resting);
  });

  test("tilts up and moves closer", () => {
    const controller = createKeyboardController({ moveCamera });
    press("keydown", "ArrowUp");
    press("keydown", "+");
    run(controller, 1);
    expect(view.turn).toBe(0);
    expect(view.tilt).toBeGreaterThan(0.3);
    expect(view.distance).toBeLessThan(7);
  });

  test("leaves shortcuts and focused fields alone", () => {
    const controller = createKeyboardController({ moveCamera });
    expect(press("keydown", "+", { metaKey: true })).toBe(false);
    expect(press("keydown", "ArrowLeft", { target: new HTMLElement() })).toBe(false);
    run(controller, 1);
    expect(view).toEqual({ turn: 0, tilt: 0, distance: 10 });
  });

  test("lets go when a shortcut or another window takes over", () => {
    const controller = createKeyboardController({ moveCamera });
    press("keydown", "ArrowLeft");
    press("keydown", "Tab", { altKey: true });
    run(controller, 1);
    press("keydown", "ArrowLeft");
    listeners.get("blur")?.({});
    run(controller, 1);
    expect(view).toEqual({ turn: 0, tilt: 0, distance: 10 });
  });
});
