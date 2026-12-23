import * as THREE from "three";
import { maxWaterBowls } from "../config";
import { renderer } from "../core/stage";
import type { BowlBody } from "../bowls/types";
import { waterUniforms } from "../water/uniforms";

// A map of which bowl is nearest to every point on the pool, so the room
// shaders can shade around a bowl exactly without looping over all of them.
// Texels hold the bowl's center relative to the texel, and its radius. The
// size is repeated in shaders/bowls.glsl.
const cellMapSize = 512;
const cellReach = 0.9;

export function createBowlCellMap() {
  const target = new THREE.WebGLRenderTarget(cellMapSize, cellMapSize, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
    generateMipmaps: false,
  });
  target.texture.name = "Room nearest bowls";

  const quad = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(quad.getIndex());
  geometry.setAttribute("position", quad.getAttribute("position"));
  const circles = new THREE.InstancedBufferAttribute(new Float32Array(maxWaterBowls * 3), 3);
  circles.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("aCircle", circles);
  geometry.instanceCount = 0;

  const material = new THREE.ShaderMaterial({
    uniforms: { uSimWorld: waterUniforms.uSimWorld },
    vertexShader: `
      attribute vec3 aCircle;
      uniform vec4 uSimWorld;
      varying vec3 vCircle;

      void main() {
        vCircle = aCircle;
        vec2 world = aCircle.xy + position.xy * (aCircle.z + ${cellReach.toFixed(2)});
        gl_Position = vec4((world - uSimWorld.xy) / uSimWorld.zw * 2.0 - 1.0, 0.0, 1.0);
      }
    `,
    // Depth is the distance to the bowl's edge, so the depth test keeps the
    // nearest one.
    fragmentShader: `
      uniform vec4 uSimWorld;
      varying vec3 vCircle;

      void main() {
        vec2 world = uSimWorld.xy + gl_FragCoord.xy / ${cellMapSize.toFixed(1)} * uSimWorld.zw;
        vec2 toCenter = vCircle.xy - world;
        float clearance = length(toCenter) - vCircle.z;
        if (clearance > ${cellReach.toFixed(2)}) {
          discard;
        }
        gl_FragDepth = clamp((clearance + 1.0) * 0.5, 0.0, 1.0);
        gl_FragColor = vec4(toCenter, vCircle.z, 1.0);
      }
    `,
    blending: THREE.NoBlending,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const camera = new THREE.Camera();

  return {
    texture: target.texture,

    // Expects a transparent black clear color.
    update(bowls: BowlBody[]) {
      let count = 0;
      for (const bowl of bowls) {
        // A rising bowl's shadow and hull gather as it nears the surface.
        const size = bowl.radius * THREE.MathUtils.smoothstep(bowl.emergence, 0.8, 0.97);
        if (size < 0.01 || count === maxWaterBowls) {
          continue;
        }
        circles.setXYZ(count, bowl.mesh.position.x, bowl.mesh.position.z, size);
        count += 1;
      }
      circles.needsUpdate = true;
      geometry.instanceCount = count;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
    },

    dispose() {
      target.dispose();
      geometry.dispose();
      quad.dispose();
      material.dispose();
    },
  };
}
