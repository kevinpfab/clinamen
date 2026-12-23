// Full speed while a key is held, per second: radians around the pool, radians
// up and down, and the zoom as a natural log of distance.
const turnSpeed = 0.7;
const tiltSpeed = 0.45;
const zoomSpeed = 0.6;
// How quickly the camera takes up a key and glides out of it, per second.
const response = 5;
const stillSpeed = 0.0005;

type Motion = { turn: number; tilt: number; zoom: number };

const keyMotions: Record<string, Motion> = {
  ArrowLeft: { turn: -turnSpeed, tilt: 0, zoom: 0 },
  ArrowRight: { turn: turnSpeed, tilt: 0, zoom: 0 },
  ArrowUp: { turn: 0, tilt: tiltSpeed, zoom: 0 },
  ArrowDown: { turn: 0, tilt: -tiltSpeed, zoom: 0 },
  "+": { turn: 0, tilt: 0, zoom: -zoomSpeed },
  "=": { turn: 0, tilt: 0, zoom: -zoomSpeed },
  "-": { turn: 0, tilt: 0, zoom: zoomSpeed },
  _: { turn: 0, tilt: 0, zoom: zoomSpeed },
};

type KeyboardControllerDeps = {
  moveCamera: (turn: number, tilt: number, zoomFactor: number) => void;
};

export type KeyboardController = {
  update: (delta: number) => void;
  dispose: () => void;
};

// The buttons only use Enter and Space, but a slider or a text field has its
// own use for these keys.
function usesArrowKeys(target: EventTarget | null) {
  return target instanceof HTMLElement && target.matches("input, select, textarea");
}

// Arrow keys carry the camera around the pool and over it; plus and minus move
// it closer and farther.
export function createKeyboardController(deps: KeyboardControllerDeps): KeyboardController {
  // By physical key, because letting go of Shift first turns "+" into "=".
  const held = new Map<string, Motion>();
  const speed: Motion = { turn: 0, tilt: 0, zoom: 0 };

  function release() {
    held.clear();
  }

  function handleKeyDown(event: KeyboardEvent) {
    // Browser and system shortcuts. macOS sends no keyup while Command is
    // down, so a key held into one would never end.
    if (event.ctrlKey || event.metaKey || event.altKey) {
      release();
      return;
    }

    const motion = keyMotions[event.key];
    if (!motion || usesArrowKeys(event.target)) {
      return;
    }

    event.preventDefault();
    held.set(event.code, motion);
  }

  function handleKeyUp(event: KeyboardEvent) {
    held.delete(event.code);
  }

  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", release);

  return {
    update(delta: number) {
      const target: Motion = { turn: 0, tilt: 0, zoom: 0 };
      for (const motion of held.values()) {
        target.turn += motion.turn;
        target.tilt += motion.tilt;
        target.zoom += motion.zoom;
      }

      const blend = 1 - Math.exp(-response * delta);
      speed.turn += (target.turn - speed.turn) * blend;
      speed.tilt += (target.tilt - speed.tilt) * blend;
      speed.zoom += (target.zoom - speed.zoom) * blend;
      if (Math.max(Math.abs(speed.turn), Math.abs(speed.tilt), Math.abs(speed.zoom)) < stillSpeed) {
        return;
      }

      deps.moveCamera(speed.turn * delta, speed.tilt * delta, Math.exp(speed.zoom * delta));
    },

    dispose() {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", release);
    },
  };
}
