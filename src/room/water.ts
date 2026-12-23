import * as THREE from "three";
import { circularPoolSegments } from "../config";
import { waterUniforms } from "../water/uniforms";
import { bowlShaderGlsl, finishGlsl, hallShaderGlsl, worldVertexShader } from "./glsl";
import type { Mirror } from "./mirror";
import risingGlsl from "./shaders/rising.glsl?raw";
import submergedGlsl from "./shaders/submerged.glsl?raw";
import waterGlsl from "./shaders/water.glsl?raw";

export function createWater(uniforms: Record<string, THREE.IUniform>, mirror: Mirror, risingCells: THREE.Texture) {
  const geometry = new THREE.CircleGeometry(1, circularPoolSegments).rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      uWaveDerivedMap: waterUniforms.uWaveDerivedMap,
      uReflectionMap: { value: mirror.texture },
      uReflectionMatrix: { value: mirror.matrix },
      uRisingCells: { value: risingCells },
      uRising: { value: false },
    },
    vertexShader: worldVertexShader,
    fragmentShader: `
      varying vec3 vPoint;
      ${hallShaderGlsl}
      ${bowlShaderGlsl}
      ${submergedGlsl}
      ${risingGlsl}
      ${waterGlsl}

      void main() {
        gl_FragColor = vec4(waterRadiance(vPoint), waterCover(vPoint.xz));
        ${finishGlsl}
      }
    `,
  });
  // Only what a rising bowl still holds is see-through, so blending is off the
  // rest of the time.
  material.blending = THREE.NoBlending;
  material.blendSrcAlpha = THREE.OneFactor;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 2;

  return {
    mesh,
    resize(poolRadius: number) {
      mesh.scale.set(poolRadius, 1, poolRadius);
    },
    setRising(anyRising: boolean) {
      material.uniforms.uRising.value = anyRising;
      material.blending = anyRising ? THREE.CustomBlending : THREE.NoBlending;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
