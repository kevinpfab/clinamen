import * as THREE from "three";
import { waterFieldSize } from "../config";
import { renderer } from "../core/stage";

// Every water field is a square of half floats laid over the pool. They share
// one grid, so a pass that reads another field at its own vUv gets exactly
// one texel.
export function createFieldTarget(name: string, format: THREE.PixelFormat) {
  const target = new THREE.WebGLRenderTarget(waterFieldSize, waterFieldSize, {
    type: THREE.HalfFloatType,
    format,
    depthBuffer: false,
  });
  target.texture.name = name;
  return target;
}

export const fieldVertexShader = `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// 1 on the water, fading to 0 at the wall.
export const basinMaskShader = `
  uniform vec4 uPoolData;

  float basinMask(vec2 p) {
    float radius = max(uPoolData.z, 0.001);
    float softness = clamp(uPoolData.w * 0.22, 0.060, 0.180);
    float d = length(p - uPoolData.xy);
    return 1.0 - smoothstep(radius - softness, radius, d);
  }
`;

const camera = new THREE.Camera();
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;

// The renderer clears the target to black before it draws.
export function renderToField(mesh: THREE.Mesh, target: THREE.WebGLRenderTarget) {
  renderer.setRenderTarget(target);
  renderer.render(mesh, camera);
  renderer.setRenderTarget(null);
}

export function renderFieldPass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) {
  quad.material = material;
  renderToField(quad, target);
}

export function disposeFieldPass() {
  quad.geometry.dispose();
}
