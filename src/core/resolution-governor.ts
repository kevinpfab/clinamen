// Lowers the render resolution on machines that can't hold a smooth frame rate.
// It checks its own work: if two steps don't make frames faster the bottleneck
// isn't pixels (a throttled browser, a busy CPU), so it takes them back and
// leaves the resolution alone for good.
//
// It takes two because a frame lasts a whole number of refreshes, and one step
// can save time without saving a refresh. Two leave 39% of the pixels, enough to
// show wherever pixels are the bottleneck.
const windowMs = 2500;
const slowFrameMs = 21;
// A stall, or a browser idling a window nobody is looking at.
const stalledFrameMs = 500;
const stepRatio = 0.79;
const trialSteps = 2;
const requiredImprovement = 0.9;
const minDrawnPixels = 1920 * 1080;

// One pixel per CSS pixel, or as few as a full HD screen has if that is fewer.
export function getMinPixelRatio(width: number, height: number) {
  return Math.min(1, Math.sqrt(minDrawnPixels / Math.max(1, width * height)));
}

export class ResolutionGovernor {
  private readonly frames: number[] = [];
  private sampledMs = 0;
  private trial: { previousCap: number; frameMs: number; steps: number } | null = null;
  private finished = false;
  private capInternal = Number.POSITIVE_INFINITY;

  // The highest pixel ratio the renderer should currently use.
  get cap() {
    return this.capInternal;
  }

  // Feed one frame interval; returns true when the cap changed.
  sample(frameMs: number, pixelRatio: number, minPixelRatio: number) {
    if (this.finished || frameMs <= 0 || frameMs > stalledFrameMs) {
      return false;
    }

    this.frames.push(frameMs);
    this.sampledMs += frameMs;
    if (this.sampledMs < windowMs) {
      return false;
    }
    return this.judge(this.takeTypicalFrame(), pixelRatio, minPixelRatio);
  }

  private judge(frameMs: number, pixelRatio: number, minPixelRatio: number) {
    if (this.trial && frameMs <= this.trial.frameMs * requiredImprovement) {
      this.trial = null;
    }

    const canStep = pixelRatio > minPixelRatio && (this.trial?.steps ?? 0) < trialSteps;
    if (this.trial && !canStep) {
      this.capInternal = this.trial.previousCap;
      this.finished = true;
      return true;
    }
    if (!canStep || frameMs <= slowFrameMs) {
      return false;
    }

    this.trial ??= { previousCap: this.capInternal, frameMs, steps: 0 };
    this.trial.steps += 1;
    this.capInternal = Math.max(minPixelRatio, pixelRatio * stepRatio);
    return true;
  }

  // The mean of the middle half: hitches fall outside it, and a machine that
  // alternates between one refresh and two lands in between.
  private takeTypicalFrame() {
    const quarter = Math.floor(this.frames.length / 4);
    const middle = this.frames.sort((a, b) => a - b).slice(quarter, this.frames.length - quarter);
    this.frames.length = 0;
    this.sampledMs = 0;
    return middle.reduce((sum, frame) => sum + frame, 0) / middle.length;
  }
}
