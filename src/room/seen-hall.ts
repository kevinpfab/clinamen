import * as THREE from "three";
import { camera } from "../core/stage";
import { roomSettings } from "./settings";

// How near the camera comes to a wall or the ceiling before it gives way, and
// how far it then moves for every unit the camera keeps coming.
const clearance = 2;
const yielding = 2.5;

// Extra distance to a wall that stands `room` away from the camera, negative
// once the camera is past where it should be.
export function giveWay(room: number) {
  return Math.max(clearance - room, 0) * yielding;
}

// The camera can back out of the hall and rise above its ceiling. So that it
// never meets a wall from behind, the hall it sees grows to hold it: a side it
// comes close to slides away, faster than it approaches, while the others stay.
// Only the view itself uses this. Light, shadow, and what the water reflects
// belong to the hall as built.
export function createSeenHall() {
  const low = new THREE.Vector3(...roomSettings.hallLow);
  const high = new THREE.Vector3(...roomSettings.hallHigh);
  const eye = new THREE.Vector3();

  return {
    low,
    high,
    update(roomScale: number) {
      const { hallLow, hallHigh } = roomSettings;
      eye.copy(camera.position).multiplyScalar(roomScale);
      low.x = hallLow[0] - giveWay(eye.x - hallLow[0]);
      low.z = hallLow[2] - giveWay(eye.z - hallLow[2]);
      high.set(
        hallHigh[0] + giveWay(hallHigh[0] - eye.x),
        hallHigh[1] + giveWay(hallHigh[1] - eye.y),
        hallHigh[2] + giveWay(hallHigh[2] - eye.z),
      );
    },
  };
}
