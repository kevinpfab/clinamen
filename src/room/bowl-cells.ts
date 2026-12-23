import * as THREE from "three";
import { maxWaterBowls } from "../config";
import { renderer } from "../core/stage";
import type { BowlBody } from "../bowls/types";
import { waterUniforms } from "../water/uniforms";
import { getSeenHeight, getSurfaced, isRising } from "./rising";

export const bowlCellMapSize = 512;
const cellReach = 0.9;

// A map of which bowl is nearest to every point on the pool, so the room
// shaders can shade around a bowl exactly without looping over all of them.
// Texels hold the bowl's center relative to the texel, its radius, and the
// height of its base.
function createCellMap(name: string) {
  const target = new THREE.WebGLRenderTarget(bowlCellMapSize, bowlCellMapSize, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
    generateMipmaps: false,
  });
  target.texture.name = name;

  const quad = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(quad.getIndex());
  geometry.setAttribute("position", quad.getAttribute("position"));
  const bodies = new THREE.InstancedBufferAttribute(new Float32Array(maxWaterBowls * 4), 4);
  bodies.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("aBody", bodies);
  geometry.instanceCount = 0;

  const material = new THREE.ShaderMaterial({
    uniforms: { uSimWorld: waterUniforms.uSimWorld },
    vertexShader: `
      attribute vec4 aBody;
      uniform vec4 uSimWorld;
      varying vec4 vBody;

      void main() {
        vBody = aBody;
        vec2 world = aBody.xy + position.xy * (aBody.z + ${cellReach.toFixed(2)});
        gl_Position = vec4((world - uSimWorld.xy) / uSimWorld.zw * 2.0 - 1.0, 0.0, 1.0);
      }
    `,
    // Depth is the distance to the bowl's edge, so the depth test keeps the
    // nearest one.
    fragmentShader: `
      uniform vec4 uSimWorld;
      varying vec4 vBody;

      void main() {
        vec2 world = uSimWorld.xy + gl_FragCoord.xy / ${bowlCellMapSize.toFixed(1)} * uSimWorld.zw;
        vec2 toCenter = vBody.xy - world;
        float clearance = length(toCenter) - vBody.z;
        if (clearance > ${cellReach.toFixed(2)}) {
          discard;
        }
        gl_FragDepth = clamp((clearance + 1.0) * 0.5, 0.0, 1.0);
        gl_FragColor = vec4(toCenter, vBody.zw);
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
  let count = 0;

  return {
    texture: target.texture,

    clear() {
      count = 0;
    },

    add({ mesh: { position } }: BowlBody, radius: number, baseY: number) {
      if (radius < 0.01 || count === maxWaterBowls) {
        return;
      }
      bodies.setXYZW(count, position.x, position.z, radius, baseY);
      count += 1;
    },

    render() {
      bodies.needsUpdate = true;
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

// Two maps: the bowls that shade the surface, and, while there are any, the
// bowls still on their way up to it.
export function createBowlCells() {
  const floating = createCellMap("Room nearest bowls");
  const rising = createCellMap("Room nearest rising bowls");

  return {
    floating: floating.texture,
    rising: rising.texture,

    // Returns whether any bowl is rising.
    update(bowls: BowlBody[]) {
      floating.clear();
      rising.clear();
      let anyRising = false;
      for (const bowl of bowls) {
        const { y } = bowl.mesh.position;
        // The shade a bowl casts on its surroundings gathers as it comes out.
        floating.add(bowl, bowl.radius * THREE.MathUtils.smoothstep(getSurfaced(bowl), 0, 1), y);
        if (isRising(bowl)) {
          rising.add(bowl, bowl.radius, getSeenHeight(bowl));
          anyRising = true;
        }
      }
      floating.render();
      if (anyRising) {
        rising.render();
      }
      return anyRising;
    },

    dispose() {
      floating.dispose();
      rising.dispose();
    },
  };
}
