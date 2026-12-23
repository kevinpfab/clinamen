import * as THREE from "three";
import { isMobilePerformanceTarget, mirrorLayer } from "../config";
import { camera, renderer, scene } from "../core/stage";

// True mirror images of the bowls: the scene drawn again, at half size, from
// beneath the water. Only porcelain is on the mirror layer; the water shader
// traces the room itself.
const resolutionScale = 0.5;

const toTexture = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1,
);

export type Mirror = ReturnType<typeof createMirror>;

export function createMirror() {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: isMobilePerformanceTarget ? 0 : 4,
    // Only the picture is read back.
    resolveDepthBuffer: false,
  });
  target.texture.name = "Room bowl reflections";
  const matrix = new THREE.Matrix4();
  const eye = new THREE.PerspectiveCamera();
  eye.layers.set(mirrorLayer);

  const size = new THREE.Vector2();
  const forward = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const clipPlane = new THREE.Vector4();
  const corner = new THREE.Vector4();
  const surface = new THREE.Plane();

  function placeEye() {
    camera.updateMatrixWorld();
    camera.getWorldDirection(forward);
    eye.position.copy(camera.position);
    eye.position.y *= -1;
    eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    eye.up.y *= -1;
    aim.set(forward.x, -forward.y, forward.z).add(eye.position);
    eye.lookAt(aim);
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    matrix.multiplyMatrices(toTexture, eye.projectionMatrix).multiply(eye.matrixWorldInverse);
  }

  // Tilt the near plane onto the water so nothing submerged is reflected
  // (Lengyel, "Oblique View Frustum Depth Projection and Clipping").
  function clipAtSurface() {
    surface.normal.set(0, 1, 0);
    surface.constant = 0;
    surface.applyMatrix4(eye.matrixWorldInverse);
    clipPlane.set(surface.normal.x, surface.normal.y, surface.normal.z, surface.constant);

    const { elements } = eye.projectionMatrix;
    corner.set(
      (Math.sign(clipPlane.x) + elements[8]) / elements[0],
      (Math.sign(clipPlane.y) + elements[9]) / elements[5],
      -1,
      (1 + elements[10]) / elements[14],
    );
    clipPlane.multiplyScalar(2 / clipPlane.dot(corner));
    elements[2] = clipPlane.x;
    elements[6] = clipPlane.y;
    elements[10] = clipPlane.z + 1;
    elements[14] = clipPlane.w;
  }

  return {
    texture: target.texture,
    matrix,

    update() {
      renderer.getDrawingBufferSize(size).multiplyScalar(resolutionScale).ceil();
      if (target.width !== size.x || target.height !== size.y) {
        target.setSize(size.x, size.y);
      }
      placeEye();
      clipAtSurface();

      // Transparent wherever no bowl is, so the water shows the room there.
      const { background } = scene;
      scene.background = null;
      renderer.setClearAlpha(0);
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
      renderer.setRenderTarget(null);
      renderer.setClearAlpha(1);
      scene.background = background;
    },

    dispose() {
      target.dispose();
    },
  };
}
