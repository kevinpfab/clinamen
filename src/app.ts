import {
  debugSettings,
  rendererPixelRatioLimit,
  simulationSettings,
  waterSimulationMaxSubsteps,
  waterSimulationStep,
  world,
} from "./config";
import { camera, disposeStage, getWindowAspect, renderer, scene } from "./core/stage";
import { getWaterSurfaceRadius } from "./core/world";
import { frameCamera } from "./core/camera-controls";
import { waterUniforms } from "./water/uniforms";
import {
  clearWaterSimulation,
  disposeWaterSimulation,
  updateWaterSimulation,
} from "./water/simulation";
import { updateFlowJetState } from "./water/flow-jets";
import { createFlowShapeControl } from "./ui/flow-shape-control";
import { createIntroSequence, type IntroSequence } from "./intro/intro";
import { createLighting } from "./core/lighting";
import { createRoom } from "./room/room";
import { addRipple, addWakes } from "./water/ripples";
import { disposeWaveState, updateWaveState } from "./water/wave-state";
import { disposeNoiseTexture } from "./water/noise-texture";
import { BasinAudio } from "./audio/basin-audio";
import { EventBus, type BasinEvents } from "./core/events";
import { getMinPixelRatio, ResolutionGovernor } from "./core/resolution-governor";
import { createContextWatch } from "./core/context-watch";
import { createFrameDiagnostics } from "./core/frame-diagnostics";
import { BowlSystem } from "./bowls/system";
import { createPointerController, type PointerController } from "./input/pointer-controller";
import { createKeyboardController, type KeyboardController } from "./input/keyboard-controller";
import { moveCamera } from "./input/orbit";
import type { FlowShape } from "./physics/flow";

const bus = new EventBus<BasinEvents>();
const lighting = createLighting();
const room = createRoom(lighting);
const bowlSystem = new BowlSystem(bus, room.porcelain);
let pointerController: PointerController | null = null;
let keyboardController: KeyboardController | null = null;
let intro: IntroSequence | null = null;
let audioEngine: BasinAudio | null = null;
let animationFrame = 0;
let waterSimulationAccumulator = 0;
let disposed = false;
let elapsed = 0;
let lastTickAt: number | null = null;
let appliedDevicePixelRatio = 0;
let lastAnimationFrameAt = performance.now();
const resolutionGovernor = new ResolutionGovernor();
const watchContext = createContextWatch(
  renderer.getContext(),
  document.getElementById("basin-graphics-lost")!,
);
const diagnostics = import.meta.env.DEV ? createFrameDiagnostics() : null;

type Destroyable = {
  destroy: () => void;
};

function clearWaterState() {
  waterSimulationAccumulator = 0;
  clearWaterSimulation();
}

function applyResolution() {
  appliedDevicePixelRatio = window.devicePixelRatio;
  const pixelRatio = Math.min(
    window.devicePixelRatio,
    rendererPixelRatioLimit,
    Math.max(resolutionGovernor.cap, getMinPixelRatio(window.innerWidth, window.innerHeight)),
  );
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
}

// The black title skips most of its work, so only the lit hall shows what a
// machine can hold.
function governResolution(frameMs: number) {
  if (waterUniforms.uSceneDim.value === 0) {
    return false;
  }
  const minPixelRatio = getMinPixelRatio(window.innerWidth, window.innerHeight);
  return resolutionGovernor.sample(frameMs, renderer.getPixelRatio(), minPixelRatio);
}

function updateWorldSize() {
  const aspect = getWindowAspect();
  const poolDiameter = aspect < 1 ? 9.8 : aspect < 1.08 ? 12.8 : 14.4;
  const shrinks = poolDiameter < world.width;
  world.width = poolDiameter;
  world.height = poolDiameter;

  frameCamera(aspect);
  updateFlowJetState();
  const waterSurfaceRadius = getWaterSurfaceRadius();
  // The height field spans the pool, so a new size would stretch its waves.
  if (waterSurfaceRadius !== waterUniforms.uPoolData.value.z) {
    clearWaterState();
  }
  waterUniforms.uSimWorld.value.set(
    -waterSurfaceRadius,
    -waterSurfaceRadius,
    waterSurfaceRadius * 2,
    waterSurfaceRadius * 2,
  );
  waterUniforms.uPoolData.value.set(
    0,
    0,
    waterSurfaceRadius,
    Math.max(0.46, waterSurfaceRadius * 0.084),
  );
  room.resize(waterSurfaceRadius);
  applyResolution();
  if (shrinks) {
    // The bowls move over, so a held one is let go.
    pointerController?.cancelInteractions();
    bowlSystem.fitToPool();
  }
}

function rebuildBowls() {
  pointerController?.cancelInteractions();
  bowlSystem.rebuild();
  bowlSystem.separate();
  clearWaterState();
  updateWorldSize();
}

function setFlowShape(nextShape: FlowShape) {
  if (simulationSettings.flowShape === nextShape) {
    return;
  }

  simulationSettings.flowShape = nextShape;
  updateFlowJetState();
  clearWaterState();
}

function setBowlCount(nextCount: number) {
  if (simulationSettings.bowlCount === nextCount) {
    return;
  }

  simulationSettings.bowlCount = nextCount;
  rebuildBowls();
}

function setBowlSizeRange(minRadius: number, maxRadius: number) {
  simulationSettings.minRadius = minRadius;
  simulationSettings.maxRadius = maxRadius;
  rebuildBowls();
}

// The water always integrates fixed steps; slower devices catch up with extra
// ones, because a longer step would change wave speed and damping. Up to a step
// more than a frame may run waits for the next frame, or the water would fall
// behind the bowls whenever frames are uneven.
function stepWaterSimulation(delta: number) {
  waterSimulationAccumulator = Math.min(
    waterSimulationAccumulator + delta,
    waterSimulationStep * (waterSimulationMaxSubsteps + 1),
  );

  for (let step = 0; step < waterSimulationMaxSubsteps; step += 1) {
    if (waterSimulationAccumulator < waterSimulationStep) {
      return;
    }
    addWakes(bowlSystem.bowls);
    updateWaterSimulation();
    waterSimulationAccumulator -= waterSimulationStep;
  }
}

// Real seconds since the last tick. Time spent in a hidden tab counts toward
// elapsed, but the tick in startAnimationLoop keeps it out of the next step.
function tick() {
  const now = performance.now();
  const seconds = (now - (lastTickAt ?? now)) / 1000;
  lastTickAt = now;
  elapsed += seconds;
  return seconds;
}

function animate(now: DOMHighResTimeStamp) {
  animationFrame = window.requestAnimationFrame(animate);
  const rafDelta = now - lastAnimationFrameAt;
  lastAnimationFrameAt = now;
  // Moving to another screen changes the pixel ratio without a resize event.
  if (window.devicePixelRatio !== appliedDevicePixelRatio) {
    applyResolution();
  }
  // Resizing clears the canvas, so it has to happen before this frame draws.
  if (governResolution(rafDelta)) {
    applyResolution();
  }
  diagnostics?.beginFrame(now, rafDelta);

  const delta = Math.min(tick(), 0.04);
  watchContext(delta);
  waterUniforms.uTime.value = elapsed;

  pointerController?.update();
  const heldBowl = pointerController?.getDraggedBowl() ?? null;
  bowlSystem.update(delta, elapsed, heldBowl);
  diagnostics?.mark("bowls");
  bowlSystem.resolveCollisions(elapsed, heldBowl);
  diagnostics?.mark("collisions");
  bowlSystem.updateResonance(delta);
  diagnostics?.mark("resonance");
  intro?.update(delta);
  keyboardController?.update(delta);
  bowlSystem.updateInstances();
  diagnostics?.mark("instances");
  diagnostics?.beginGpuWork();
  stepWaterSimulation(delta);
  diagnostics?.mark("waterSim");
  updateWaveState();
  diagnostics?.mark("waveState");
  room.update(bowlSystem.bowls);
  renderer.render(scene, camera);
  diagnostics?.endFrame();
}

function startAnimationLoop() {
  if (animationFrame !== 0) {
    return;
  }

  tick();
  lastAnimationFrameAt = performance.now();
  animationFrame = window.requestAnimationFrame(animate);
}

function stopAnimationLoop() {
  if (animationFrame === 0) {
    return;
  }

  window.cancelAnimationFrame(animationFrame);
  animationFrame = 0;
}

async function startAudio() {
  audioEngine ??= new BasinAudio();
  await audioEngine.resume();
}

// iOS Safari often refuses to unlock audio from pointerdown (touchstart) and
// suspends the context when the tab loses focus or the phone locks, so every
// gesture keeps nudging the context until it is actually running — click
// fires on touchend, the gesture class WebKit reliably honors.
function handleAudioUnlockGesture() {
  if (audioEngine?.isRunning) {
    return;
  }

  if (audioEngine) {
    void audioEngine.resume().catch(() => {});
    return;
  }

  void startAudio().catch((error) => {
    console.error("clinamen could not start audio.", error);
  });
}

function handleVisibilityChange() {
  if (document.hidden) {
    stopAnimationLoop();
  } else {
    startAnimationLoop();
    // iOS leaves the context interrupted after a lock/app switch; resuming on
    // return is permitted without a fresh gesture once audio ran before.
    void audioEngine?.resume().catch(() => {});
  }
}

function disposeApp() {
  if (disposed) {
    return;
  }
  disposed = true;

  stopAnimationLoop();
  intro?.dispose();
  intro = null;
  pointerController?.dispose();
  pointerController = null;
  keyboardController?.dispose();
  keyboardController = null;
  window.removeEventListener("pointerdown", handleAudioUnlockGesture);
  window.removeEventListener("click", handleAudioUnlockGesture);
  window.removeEventListener("resize", updateWorldSize);
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  window.removeEventListener("pagehide", handlePageHide);
  offRipple();
  offTone();
  flowShapeControl?.destroy();
  debugPanel?.destroy();
  diagnostics?.dispose();
  bowlSystem.dispose();
  room.dispose();
  lighting.dispose();
  disposeWaveState();
  disposeWaterSimulation();
  disposeNoiseTexture();
  disposeStage();
  void audioEngine?.close();
  audioEngine = null;
}

function attachControls() {
  pointerController = createPointerController({ bowlSystem });
  keyboardController = createKeyboardController({ moveCamera });
}

// The browser may keep a page it leaves and show it again on Back, still
// running, so only a page that is really going away is taken down.
function handlePageHide(event: PageTransitionEvent) {
  if (!event.persisted) {
    disposeApp();
  }
}

const offRipple = bus.on("ripple", ({ x, z, strength }) => {
  addRipple(x, z, strength);
});
const offTone = bus.on("tone", ({ sizeRatio, strength, sustain }) => {
  audioEngine?.play(sizeRatio, strength, sustain);
});

clearWaterState();
updateWorldSize();
bowlSystem.rebuild();

// The title screen owns the first interaction (its strike doubles as the
// audio-unlock gesture); the controls attach once it hands off.
const skipIntro = import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has("skipIntro");
if (skipIntro) {
  document.body.classList.remove("is-intro");
  bowlSystem.separate();
  attachControls();
} else {
  intro = createIntroSequence({
    bus,
    bowlSystem,
    lighting,
    startAudio,
    onComplete: () => {
      if (disposed) {
        return;
      }
      attachControls();
    },
  });
}
const flowShapeControl = createFlowShapeControl({
  getFlowShape: () => simulationSettings.flowShape,
  getBowlCount: () => simulationSettings.bowlCount,
  setFlowShape,
  setBowlCount,
});

let debugPanel: Destroyable | undefined;
if (import.meta.env.DEV) {
  void import("./ui/debug-panel").then(({ createDebugPanel }) => {
    if (disposed) {
      return;
    }
    debugPanel = createDebugPanel({
      getMasterVolume: () => debugSettings.masterVolume,
      setMasterVolume: (value) => {
        debugSettings.masterVolume = value;
        audioEngine?.setMasterVolume(value);
      },
      getToneGain: () => debugSettings.toneGain,
      setToneGain: (value) => {
        debugSettings.toneGain = value;
        audioEngine?.setToneGain(value);
      },
      getImpactMomentumFloor: () => debugSettings.impactMomentumFloor,
      setImpactMomentumFloor: (value) => {
        debugSettings.impactMomentumFloor = value;
      },
      getWallReflectance: () => debugSettings.wallReflectance,
      setWallReflectance: (value) => {
        debugSettings.wallReflectance = value;
      },
      getRippleStrength: () => debugSettings.rippleStrength,
      setRippleStrength: (value) => {
        debugSettings.rippleStrength = value;
      },
      getWakeStrength: () => debugSettings.wakeStrength,
      setWakeStrength: (value) => {
        debugSettings.wakeStrength = value;
      },
      getBowlCount: () => simulationSettings.bowlCount,
      setBowlCount,
      getMinRadius: () => simulationSettings.minRadius,
      getMaxRadius: () => simulationSettings.maxRadius,
      setBowlSizeRange,
      playTestTone: async () => {
        await startAudio();
        audioEngine?.play(0.58, 0.72);
        addRipple(0, 0, 0.38);
      },
    });
  });
}

window.addEventListener("pointerdown", handleAudioUnlockGesture);
window.addEventListener("click", handleAudioUnlockGesture);
window.addEventListener("resize", updateWorldSize);
document.addEventListener("visibilitychange", handleVisibilityChange);
window.addEventListener("pagehide", handlePageHide);

startAnimationLoop();
