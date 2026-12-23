import * as THREE from "three";

// The pushes waiting for the next simulation step, each (x, z, radius,
// strength). The slots double as the shader's uniform array, so a push lands
// where the GPU reads it. When full, a new push replaces the oldest.
export class WaterImpulseQueue {
  readonly slots: THREE.Vector4[];
  private next = 0;
  private filled = 0;

  constructor(capacity: number) {
    this.slots = Array.from({ length: capacity }, () => new THREE.Vector4());
  }

  get count() {
    return this.filled;
  }

  enqueue(x: number, z: number, radius: number, strength: number) {
    this.slots[this.next].set(x, z, radius, strength);
    this.next = (this.next + 1) % this.slots.length;
    this.filled = Math.min(this.filled + 1, this.slots.length);
  }

  clear() {
    this.next = 0;
    this.filled = 0;
  }
}
