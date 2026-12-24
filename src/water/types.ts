import * as THREE from "three";

export type WaterUniforms = {
  uTime: { value: number };
  uSceneDim: { value: number };
  uHeightMap: { value: THREE.Texture | null };
  uWaveDerivedMap: { value: THREE.Texture | null };
  uNoiseMap: { value: THREE.Texture | null };
  // The square of water the fields cover: corner x, z, then width, depth.
  uSimWorld: { value: THREE.Vector4 };
  // Center x, z, radius, then the width of the band along the wall where the
  // fields fade out and waves reflect.
  uPoolData: { value: THREE.Vector4 };
  // Position x, z, then direction x, z.
  uFlowJetData: { value: THREE.Vector4[] };
  // Radius, strength, phase of the pulse.
  uFlowJetParams: { value: THREE.Vector3[] };
  uFlowJetCount: { value: number };
};
