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
  uInteractionFieldMap: { value: THREE.Texture | null };
  uWaveDerivedMap: { value: THREE.Texture | null };
  uNoiseMap: { value: THREE.Texture | null };
  uSimWorld: { value: THREE.Vector4 };
  uPoolData: { value: THREE.Vector4 };
  uRippleCenters: { value: THREE.Vector4[] };
  uRippleData: { value: THREE.Vector4[] };
  uRippleCount: { value: number };
  uFlowJetData: { value: THREE.Vector4[] };
  uFlowJetParams: { value: THREE.Vector3[] };
  uFlowJetCount: { value: number };
};

export type WaterSimulationUniforms = {
  uState: { value: THREE.Texture | null };
  uSimWorld: { value: THREE.Vector4 };
  uPoolData: { value: THREE.Vector4 };
  uImpulseData: { value: THREE.Vector4[] };
  uImpulseCount: { value: number };
  uStepScale: { value: number };
  uWaveKick: { value: number };
  uWallReflectance: { value: number };
};
