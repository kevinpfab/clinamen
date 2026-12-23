import * as THREE from "three";
import { circularPoolSegments } from "../config";
import { waterUniforms } from "../water/uniforms";
import { finishGlsl, hallShaderGlsl, worldVertexShader } from "./glsl";
import type { Mirror } from "./mirror";
import bowlsGlsl from "./shaders/bowls.glsl?raw";
import waterGlsl from "./shaders/water.glsl?raw";

export function createWater(uniforms: Record<string, THREE.IUniform>, mirror: Mirror) {
  const geometry = new THREE.CircleGeometry(1, circularPoolSegments).rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      uWaveDerivedMap: waterUniforms.uWaveDerivedMap,
      uReflectionMap: { value: mirror.texture },
      uReflectionMatrix: { value: mirror.matrix },
    },
    vertexShader: worldVertexShader,
    fragmentShader: `
      varying vec3 vPoint;
      ${hallShaderGlsl}
      ${bowlsGlsl}
      ${waterGlsl}

      void main() {
        gl_FragColor = vec4(waterRadiance(vPoint), 1.0);
        ${finishGlsl}
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 2;

  return {
    mesh,
    resize(poolRadius: number) {
      mesh.scale.set(poolRadius, 1, poolRadius);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
