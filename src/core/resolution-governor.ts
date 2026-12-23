// Lowers the render resolution on machines that can't hold a smooth frame rate.
// It only ever steps down, and it checks its own work: if a step doesn't make
// frames faster the bottleneck isn't pixels (a throttled browser, a busy CPU),
// so it takes the step back and leaves the resolution alone for good.
const windowSize = 90;
const slowFrameMs = 21;
const hitchMs = 120;
const settleFrames = 12;
const stepRatio = 0.85;
const requiredImprovement = 0.94;
const minPixelRatio = 1;

export class ResolutionGovernor {
  private readonly frames: number[] = [];
  private framesToSkip = settleFrames;
  private trial: { previousCap: number; frameMs: number } | null = null;
  private finished = false;
  private capInternal = Number.POSITIVE_INFINITY;

  // The highest pixel ratio the renderer should currently use.
  get cap() {
    return this.capInternal;
  }

  // Feed one frame interval; returns true when the cap changed.
  sample(frameMs: number, pixelRatio: number) {
    if (this.finished || frameMs <= 0 || frameMs > hitchMs) {
      return false;
    }
    if (this.framesToSkip > 0) {
      this.framesToSkip -= 1;
      return false;
    }

    this.frames.push(frameMs);
    if (this.frames.length < windowSize) {
      return false;
    }

    const median = this.takeMedian();
    if (this.trial && median > this.trial.frameMs * requiredImprovement) {
      this.capInternal = this.trial.previousCap;
      this.finished = true;
      return true;
    }

    this.trial = null;
    if (median <= slowFrameMs || pixelRatio <= minPixelRatio) {
      return false;
    }

    this.trial = { previousCap: this.capInternal, frameMs: median };
    this.capInternal = Math.max(minPixelRatio, pixelRatio * stepRatio);
    this.framesToSkip = settleFrames;
    return true;
  }

  private takeMedian() {
    this.frames.sort((a, b) => a - b);
    const median = this.frames[Math.floor(this.frames.length / 2)];
    this.frames.length = 0;
    return median;
  }
}
