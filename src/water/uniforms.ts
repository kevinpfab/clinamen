import * as THREE from "three";
import { maxFlowJets, maxRipples, world } from "../config";
import { getWaterSurfaceRadius } from "../core/world";
import type { WaterUniforms } from "./types";

// The shared uniform store for the water passes, the room, and the intro. There
// is one instance so every pass reads the same time, ripples, and jets.
export const waterUniforms: WaterUniforms = {
  uTime: { value: 0 },
  // Dims the light in the room's own shaders. Tone-mapping exposure applies to
  // them as well as to the porcelain, but exposure alone can't reach black: the
  // windows would still show behind the title.
  uSceneDim: { value: 1 },
  uHeightMap: { value: null },
  uBowlFieldMap: { value: null },
  uWaveDerivedMap: { value: null },
  uNoiseMap: { value: null },
  uSimWorld: { value: new THREE.Vector4(-world.width / 2, -world.height / 2, world.width, world.height) },
  uPoolData: { value: new THREE.Vector4(0, 0, getWaterSurfaceRadius(), 0.72) },
  uRippleCenters: {
    value: Array.from({ length: maxRipples }, () => new THREE.Vector4()),
  },
  uRippleData: {
    value: Array.from({ length: maxRipples }, () => new THREE.Vector4()),
  },
  uRippleCount: { value: 0 },
  uFlowJetData: {
    value: Array.from({ length: maxFlowJets }, () => new THREE.Vector4()),
  },
  uFlowJetParams: {
    value: Array.from({ length: maxFlowJets }, () => new THREE.Vector3()),
  },
  uFlowJetCount: { value: 0 },
};
