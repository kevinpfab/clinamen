import * as THREE from "three";
import type { BowlBody } from "../bowls/types";
import { mirrorLayer } from "../config";
import type { LightingSystem } from "../core/lighting";
import { camera, renderer, scene } from "../core/stage";
import { waterUniforms } from "../water/uniforms";
import { createBackdrop } from "./backdrop";
import { createBowlCells } from "./bowl-cells";
import { createDeck } from "./deck";
import { captureEnvironment } from "./environment";
import { createLids } from "./lids";
import { createMirror } from "./mirror";
import { createRoomPorcelain } from "./porcelain";
import { createRippleTexture } from "./ripple-texture";
import { createSeenHall } from "./seen-hall";
import { roomSettings } from "./settings";
import { createWater } from "./water";

// The hall is drawn to this pool radius and scaled to the real one.
const canonicalPoolRadius = 7.9;

function setUpSun({ key }: LightingSystem) {
  key.position.copy(roomSettings.sunDirection).multiplyScalar(20);
  key.color.setRGB(...roomSettings.sunIrradiance);
  key.intensity = 1;
  key.layers.enable(mirrorLayer);
}

// The physically lit hall around the pool, and the porcelain that stands in it.
//
// Everything is opaque except the rims' glow, and each layer hides pixels from
// the costlier ones after it. By renderOrder:
//   -1    bowls (bowls/instances.ts)
//   -0.5  lids, which keep the water out of the bowls (lids.ts)
//    0    floor and coping (deck.ts)
//    2    water (water.ts)
//    3    walls, windows, and ceiling (backdrop.ts)
//    7    glow of struck rims (bowls/instances.ts, intro/hero-rim.ts)
export function createRoom(lighting: LightingSystem) {
  const ripples = createRippleTexture();
  const cells = createBowlCells();
  const mirror = createMirror();
  const seenHall = createSeenHall();
  const uniforms: Record<string, THREE.IUniform> = {
    uTime: waterUniforms.uTime,
    uSceneDim: waterUniforms.uSceneDim,
    uNoiseMap: waterUniforms.uNoiseMap,
    uSimWorld: waterUniforms.uSimWorld,
    uPoolData: waterUniforms.uPoolData,
    uRippleTile: { value: ripples },
    uBowlCells: { value: cells.floating },
    uRoomScale: { value: 1 },
    uPixelAngle: { value: 0 },
    uSeenLow: { value: seenHall.low },
    uSeenHigh: { value: seenHall.high },
  };

  let environment = captureEnvironment(uniforms);
  const porcelain = createRoomPorcelain(environment.texture, uniforms);
  const backdrop = createBackdrop(uniforms);
  const water = createWater(uniforms, mirror, cells.rising);
  const deck = createDeck(uniforms);
  const lids = createLids();
  const meshes = [water.mesh, ...deck.meshes, backdrop.mesh, lids.mesh];
  scene.add(...meshes);
  setUpSun(lighting);

  const drawingSize = new THREE.Vector2();

  // A lost WebGL context takes every GPU texture with it. three.js uploads the
  // baked ones again and the rest are drawn every frame; only the environment
  // is drawn once.
  function restoreEnvironment() {
    environment = captureEnvironment(uniforms);
    porcelain.envMap = environment.texture;
  }
  renderer.domElement.addEventListener("webglcontextrestored", restoreEnvironment);

  return {
    porcelain,

    resize(poolRadius: number) {
      uniforms.uRoomScale.value = canonicalPoolRadius / poolRadius;
      water.resize(poolRadius);
      deck.resize(poolRadius);
    },

    // Call once per frame, after the bowls have moved and before the scene
    // renders.
    update(bowls: BowlBody[]) {
      const fov = THREE.MathUtils.degToRad(camera.fov);
      renderer.getDrawingBufferSize(drawingSize);
      uniforms.uPixelAngle.value = (2 * Math.tan(fov / 2)) / drawingSize.y;
      seenHall.update(uniforms.uRoomScale.value);
      lids.update(bowls);
      water.setRising(cells.update(bowls));
      mirror.update();
    },

    dispose() {
      renderer.domElement.removeEventListener("webglcontextrestored", restoreEnvironment);
      scene.remove(...meshes);
      for (const part of [
        ripples,
        cells,
        mirror,
        environment,
        porcelain,
        backdrop,
        water,
        deck,
        lids,
      ]) {
        part.dispose();
      }
    },
  };
}
