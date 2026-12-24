import { createFpsCounter } from "../ui/fps-counter";
import { createGpuFrameTimer } from "./gpu-timer";
import { renderer } from "./stage";

const slowFrameRafMs = 25;
const slowFrameWorkMs = 12;
const slowFrameGpuMs = 12;
const logIntervalMs = 500;

function roundTiming(value: number) {
  return Math.round(value * 10) / 10;
}

// Development-only: times the steps of each frame, shows them in the corner
// counter, and logs the slow ones.
export function createFrameDiagnostics() {
  // The renderer would otherwise start counting again at every pass.
  renderer.info.autoReset = false;
  const gpuTimer = createGpuFrameTimer(renderer);
  const counter = createFpsCounter();
  let steps: Record<string, number> = {};
  let frameAt = 0;
  let rafDelta = 0;
  let workStartedAt = 0;
  let stepStartedAt = 0;
  let lastLogAt = 0;
  let suppressed = 0;

  function mark(step: string) {
    const now = performance.now();
    steps[step] = roundTiming(now - stepStartedAt);
    stepStartedAt = now;
  }

  function measureFrame() {
    const { render, memory } = renderer.info;
    return {
      rafDelta,
      approxFps: Math.round(1000 / Math.max(rafDelta, 0.001)),
      work: roundTiming(performance.now() - workStartedAt),
      gpu: gpuTimer.collect(),
      steps,
      dpr: renderer.getPixelRatio(),
      canvas: {
        width: renderer.domElement.width,
        height: renderer.domElement.height,
      },
      renderer: {
        calls: render.calls,
        triangles: render.triangles,
        points: render.points,
        geometries: memory.geometries,
        textures: memory.textures,
      },
    };
  }

  function logSlowFrame(frame: ReturnType<typeof measureFrame>) {
    if (
      frame.rafDelta <= slowFrameRafMs &&
      frame.work <= slowFrameWorkMs &&
      (frame.gpu.frameMs ?? 0) <= slowFrameGpuMs
    ) {
      return;
    }

    if (frameAt - lastLogAt < logIntervalMs) {
      suppressed += 1;
      return;
    }

    console.log("Basin frame diagnostics", {
      ...frame,
      rafDelta: Math.round(frame.rafDelta),
      suppressed,
    });
    suppressed = 0;
    lastLogAt = frameAt;
  }

  return {
    beginFrame(now: DOMHighResTimeStamp, frameInterval: number) {
      renderer.info.reset();
      frameAt = now;
      rafDelta = frameInterval;
      steps = {};
      workStartedAt = performance.now();
      stepStartedAt = workStartedAt;
    },

    // Ends the step that started at the last mark.
    mark,

    beginGpuWork() {
      gpuTimer.beginFrame();
    },

    endFrame() {
      gpuTimer.endFrame();
      mark("render");
      const frame = measureFrame();
      logSlowFrame(frame);
      counter.update(frameAt, frame);
    },

    dispose() {
      renderer.info.autoReset = true;
      counter.destroy();
      gpuTimer.dispose();
    },
  };
}
