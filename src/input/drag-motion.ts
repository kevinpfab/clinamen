import * as THREE from "three";
import {
  dragFastVelocityBlend,
  dragSlowVelocityBlend,
  dragStoppedVelocityRetention,
  dragVelocitySampleWindow,
  maxDragWorldSpeed,
  velocityWorldScale,
} from "../config";

type DragSample = {
  point: THREE.Vector2;
  time: number;
};

// Follows a dragged bowl and tells the velocity it has, which is also the one
// it is let go with. Times are in seconds.
export class DragMotion {
  // The movement of the last moments, or at least the last two samples.
  private readonly samples: DragSample[];
  private readonly velocity = new THREE.Vector2();
  private movedAt: number;

  constructor(point: THREE.Vector2, time: number) {
    this.samples = [{ point: point.clone(), time }];
    this.movedAt = time;
  }

  moveTo(point: THREE.Vector2, time: number) {
    const { samples, velocity } = this;
    const previous = samples[samples.length - 1];
    if (!point.equals(previous.point)) {
      // After a rest, only what was left of the old motion carries on.
      velocity.multiplyScalar(this.getMotionLeft(time));
      this.movedAt = time;
    }

    samples.push({ point: point.clone(), time });
    while (samples.length > 2 && time - samples[0].time > dragVelocitySampleWindow) {
      samples.shift();
    }

    const recentVelocity = this.getRecentVelocity();
    const recentSpeed = recentVelocity.length();
    if (recentSpeed <= 0.0001) {
      velocity.multiplyScalar(dragStoppedVelocityRetention ** (time - previous.time));
      return;
    }

    const blend = recentSpeed >= velocity.length() ? dragFastVelocityBlend : dragSlowVelocityBlend;
    velocity.lerp(recentVelocity, blend);
  }

  getVelocity(time: number) {
    return this.velocity.clone().multiplyScalar(this.getMotionLeft(time));
  }

  // A pointer held still sends no events. The bowl keeps its motion for as long
  // as they can be apart in a drag, then loses it over the same time again.
  private getMotionLeft(time: number) {
    const stillFor = time - this.movedAt;
    return THREE.MathUtils.clamp(2 - stillFor / dragVelocitySampleWindow, 0, 1);
  }

  private getRecentVelocity() {
    const first = this.samples[0];
    const last = this.samples[this.samples.length - 1];
    const duration = Math.max(0.008, last.time - first.time);
    return last.point.clone()
      .sub(first.point)
      .divideScalar(duration)
      .clampLength(0, maxDragWorldSpeed)
      .divideScalar(velocityWorldScale);
  }
}
