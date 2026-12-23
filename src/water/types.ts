import * as THREE from "three";

export type Ripple = {
  center: THREE.Vector2;
  direction: THREE.Vector2;
  age: number;
  lifetime: number;
  strength: number;
  shape: 0 | 1;
  lastDisturbedAt: number;
};

export type WaterUniforms = {
  uTime: { value: number };
  uSceneDim: { value: number };
  uHeightMap: { value: THREE.Texture | null };
  uBowlFieldMap: { value: THREE.Texture | null };
  uWaveDerivedMap: { value: THREE.Texture | null };
  uNoiseMap: { value: THREE.Texture | null };
  // The square of water the fields cover: corner x, z, then width, depth.
  uSimWorld: { value: THREE.Vector4 };
  // Center x, z, radius, then the width of the band along the wall where the
  // fields fade out and waves reflect.
  uPoolData: { value: THREE.Vector4 };
  // Center x, z, then direction x, z. A wake's direction is longer than 1 by
  // how fast the bowl was moving.
  uRippleCenters: { value: THREE.Vector4[] };
  // Age, lifetime, strength, then shape: 0 for a ring, 1 for a wake.
  uRippleData: { value: THREE.Vector4[] };
  uRippleCount: { value: number };
  // Position x, z, then direction x, z.
  uFlowJetData: { value: THREE.Vector4[] };
  // Radius, strength, phase of the pulse.
  uFlowJetParams: { value: THREE.Vector3[] };
  uFlowJetCount: { value: number };
};
