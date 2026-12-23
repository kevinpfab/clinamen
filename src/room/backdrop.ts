import * as THREE from "three";
import { finishGlsl, hallShaderGlsl, skipDarkGlsl } from "./glsl";

// A single triangle over the whole view, at the far plane.
export const backdropVertexShader = `
  varying vec3 vRay;

  void main() {
    vec4 far = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
    vRay = transpose(mat3(viewMatrix)) * (far.xyz / far.w);
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

export function createBackdropMesh(material: THREE.Material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

// The walls, windows, and ceiling, wherever nothing else is drawn.
export function createBackdrop(uniforms: Record<string, THREE.IUniform>) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: backdropVertexShader,
    fragmentShader: `
      varying vec3 vRay;
      ${hallShaderGlsl}
      uniform float uPixelAngle;
      uniform vec3 uSeenLow;
      uniform vec3 uSeenHigh;

      void main() {
        ${skipDarkGlsl}
        vec3 eye = cameraPosition * uRoomScale;
        vec3 light = hallRadiance(eye, normalize(vRay), uPixelAngle, uSeenLow, uSeenHigh);
        gl_FragColor = vec4(light * uSceneDim, 1.0);
        ${finishGlsl}
      }
    `,
    depthWrite: false,
  });
  const mesh = createBackdropMesh(material);
  // Last of the opaque layers, so only pixels nothing else covered are traced.
  mesh.renderOrder = 3;

  return {
    mesh,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
