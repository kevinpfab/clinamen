import * as THREE from "three";
import { circularPoolSegments } from "../config";
import { finishGlsl, hallShaderGlsl, skipDarkGlsl, worldVertexShader } from "./glsl";
import deckGlsl from "./shaders/deck.glsl?raw";

const deckHeight = 0.1;
const deckMargin = 17;
const copingDepth = 0.03;

// A square floor with a round hole for the pool.
function createFloorGeometry(extent: number, poolRadius: number) {
  const half = extent / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half, -half);
  shape.lineTo(half, -half);
  shape.lineTo(half, half);
  shape.lineTo(-half, half);
  shape.closePath();

  const hole = new THREE.Path();
  hole.moveTo(poolRadius, 0);
  for (let i = 1; i <= circularPoolSegments; i += 1) {
    const angle = -(i / circularPoolSegments) * Math.PI * 2;
    hole.lineTo(Math.cos(angle) * poolRadius, Math.sin(angle) * poolRadius);
  }
  shape.holes.push(hole);

  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

// The oak floor around the pool, and the coping that drops from it to the water.
export function createDeck(uniforms: Record<string, THREE.IUniform>) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: worldVertexShader,
    fragmentShader: `
      varying vec3 vPoint;
      varying vec3 vFacing;
      ${hallShaderGlsl}
      ${deckGlsl}

      void main() {
        ${skipDarkGlsl}
        // The floor stops at the walls.
        vec3 toPoint = (vPoint - cameraPosition) * uRoomScale;
        float range = length(toPoint);
        if (range > roomReach(cameraPosition * uRoomScale, toPoint / range)) {
          discard;
        }
        vec3 normal = normalize(gl_FrontFacing ? vFacing : -vFacing);
        gl_FragColor = vec4(deckRadiance(vPoint, normal), 1.0);
        ${finishGlsl}
      }
    `,
    side: THREE.DoubleSide,
  });

  const floor = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(
    new THREE.BufferGeometry(),
    material,
  );
  floor.position.y = deckHeight;
  const coping = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, deckHeight + copingDepth, circularPoolSegments, 1, true),
    material,
  );
  coping.position.y = (deckHeight - copingDepth) / 2;

  return {
    meshes: [floor, coping],
    resize(poolRadius: number) {
      coping.scale.set(poolRadius, 1, poolRadius);
      floor.geometry.dispose();
      floor.geometry = createFloorGeometry((poolRadius + deckMargin) * 2, poolRadius);
    },
    dispose() {
      floor.geometry.dispose();
      coping.geometry.dispose();
      material.dispose();
    },
  };
}
