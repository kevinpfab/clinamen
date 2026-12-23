import * as THREE from "three";
import { scene } from "./stage";

export type LightingSystem = {
  // The sun. Exposed so the room can aim it and the intro can fade it up.
  key: THREE.DirectionalLight;
  dispose: () => void;
};

// The only light Three.js evaluates; skylight and bounce are part of the room's
// shaders.
export function createLighting(): LightingSystem {
  const key = new THREE.DirectionalLight();
  scene.add(key, key.target);

  return {
    key,
    dispose() {
      scene.remove(key, key.target);
    },
  };
}
