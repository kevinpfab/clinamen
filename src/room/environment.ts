import * as THREE from "three";
import { renderer } from "../core/stage";
import { backdropVertexShader, createBackdropMesh } from "./backdrop";
import { hallShaderGlsl } from "./glsl";

// Renders the room once into a prefiltered environment map for the porcelain,
// with the lit pool standing in for everything below the horizon.
export function captureEnvironment(uniforms: Record<string, THREE.IUniform>) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: backdropVertexShader,
    fragmentShader: `
      varying vec3 vRay;
      ${hallShaderGlsl}

      void main() {
        vec3 ray = normalize(vRay);
        vec3 above = roomRadiance(cameraPosition, ray, 0.012);
        vec3 pool = lambert(LINER_ALBEDO, SUN_IRRADIANCE * SUN_DIRECTION.y * 0.45 + SKY_IRRADIANCE * 0.8);
        gl_FragColor = vec4(mix(pool, above, smoothstep(-0.02, 0.02, ray.y)), 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = createBackdropMesh(material);
  const scene = new THREE.Scene();
  scene.add(mesh);

  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0, 0.1, 100, {
    position: new THREE.Vector3(0, 0.5, 0),
  });
  generator.dispose();
  mesh.geometry.dispose();
  material.dispose();
  return target;
}
