import * as THREE from "three";
import { circularPoolSegments } from "../config";
import { finishGlsl, hallShaderGlsl, skipDarkGlsl } from "./glsl";
import deckGlsl from "./shaders/deck.glsl?raw";

const deckHeight = 0.1;
const copingDepth = 0.03;
// In pool radii. The outer edge only has to lie beyond every wall.
const surroundHalf = 1.25;
const outerHalf = 100;

function squareShape(half: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-half, -half);
  shape.lineTo(half, -half);
  shape.lineTo(half, half);
  shape.lineTo(-half, half);
  shape.closePath();
  return shape;
}

// A square surround with a round hole for a pool of radius 1, and the rest of
// the floor around it. The rest has only its four outer corners to move, so the
// vertex shader can fit it to the walls without disturbing the hole.
function createFloorGeometry() {
  const surround = squareShape(surroundHalf);
  const hole = new THREE.Path();
  hole.moveTo(1, 0);
  for (let i = 1; i <= circularPoolSegments; i += 1) {
    const angle = -(i / circularPoolSegments) * Math.PI * 2;
    hole.lineTo(Math.cos(angle), Math.sin(angle));
  }
  surround.holes.push(hole);

  const rest = squareShape(outerHalf);
  rest.holes.push(squareShape(surroundHalf));
  return new THREE.ShapeGeometry([surround, rest]).rotateX(-Math.PI / 2);
}

// The oak floor around the pool, and the coping that drops from it to the water.
export function createDeck(uniforms: Record<string, THREE.IUniform>) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform vec3 uSeenLow;
      uniform vec3 uSeenHigh;
      uniform float uRoomScale;
      varying vec3 vPoint;
      varying vec3 vFacing;

      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        // The floor stops at the walls.
        world.xz = clamp(world.xz, uSeenLow.xz / uRoomScale, uSeenHigh.xz / uRoomScale);
        vPoint = world.xyz;
        vFacing = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      varying vec3 vPoint;
      varying vec3 vFacing;
      ${hallShaderGlsl}
      ${deckGlsl}

      void main() {
        ${skipDarkGlsl}
        vec3 normal = normalize(gl_FrontFacing ? vFacing : -vFacing);
        gl_FragColor = vec4(deckRadiance(vPoint, normal), 1.0);
        ${finishGlsl}
      }
    `,
    side: THREE.DoubleSide,
  });

  const floor = new THREE.Mesh(createFloorGeometry(), material);
  floor.position.y = deckHeight;
  const coping = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, deckHeight + copingDepth, circularPoolSegments, 1, true),
    material,
  );
  coping.position.y = (deckHeight - copingDepth) / 2;

  return {
    meshes: [floor, coping],
    resize(poolRadius: number) {
      floor.scale.set(poolRadius, 1, poolRadius);
      coping.scale.set(poolRadius, 1, poolRadius);
    },
    dispose() {
      floor.geometry.dispose();
      coping.geometry.dispose();
      material.dispose();
    },
  };
}
