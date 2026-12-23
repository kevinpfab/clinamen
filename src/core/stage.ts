import * as THREE from "three";
import { rendererPixelRatioLimit } from "../config";

// The Stage owns the foundational Three.js singletons — renderer, scene, camera,
// clock — plus the DOM mount. main.ts creates it before loading scene systems.
export let clock: THREE.Clock;
export let scene: THREE.Scene;

// The point the camera orbits and looks at; shared with the camera controls.
export const cameraTarget = new THREE.Vector3(0, 0, 0);

export let renderer: THREE.WebGLRenderer;
export let camera: THREE.PerspectiveCamera;
// Set once the stage is up.
let app: HTMLDivElement | null = null;

export function getWindowAspect() {
  return window.innerWidth / Math.max(1, window.innerHeight);
}

function createRenderer() {
  const nextRenderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  nextRenderer.setPixelRatio(Math.min(window.devicePixelRatio, rendererPixelRatioLimit));
  nextRenderer.setSize(window.innerWidth, window.innerHeight);
  nextRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  nextRenderer.toneMappingExposure = 1.0;
  nextRenderer.outputColorSpace = THREE.SRGBColorSpace;
  return nextRenderer;
}

function createCamera() {
  const nextCamera = new THREE.PerspectiveCamera(
    38,
    getWindowAspect(),
    0.1,
    80,
  );
  nextCamera.position.set(0, 6.8, 8.8);
  nextCamera.lookAt(cameraTarget);
  return nextCamera;
}

export function createStage() {
  if (app) {
    if (!renderer.domElement.isConnected) {
      app.appendChild(renderer.domElement);
    }
    return;
  }

  const container = document.querySelector<HTMLDivElement>("#app");
  if (!container) {
    throw new Error("clinamen could not find its app container.");
  }

  clock = new THREE.Clock();
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  cameraTarget.set(0, 0, 0);
  renderer = createRenderer();
  camera = createCamera();
  container.appendChild(renderer.domElement);
  app = container;
}

export function disposeStage() {
  if (!app) {
    return;
  }

  renderer.domElement.remove();
  renderer.dispose();
  scene.clear();
  app = null;
}
