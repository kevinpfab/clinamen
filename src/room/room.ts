import * as THREE from "three";
import { circularPoolSegments, maxWaterBowls, mirrorLayer, waterPlaneY } from "../config";
import type { LightingSystem } from "../core/lighting";
import { camera, renderer, scene } from "../core/stage";
import { getWaterlineRadius } from "../bowls/geometry";
import type { BowlBody } from "../bowls/types";
import { noiseTexture } from "../water/noise-texture";
import { waterUniforms } from "../water/uniforms";
import { createBowlCellMap } from "./bowl-cells";
import { createDeckGeometry } from "./deck-geometry";
import { createMirror } from "./mirror";
import { createRoomPorcelain } from "./porcelain";
import { createRippleTexture } from "./ripple-texture";
import { roomSettings } from "./settings";
import bowlsGlsl from "./shaders/bowls.glsl?raw";
import commonGlsl from "./shaders/common.glsl?raw";
import deckGlsl from "./shaders/deck.glsl?raw";
import hallGlsl from "./shaders/hall.glsl?raw";
import waterGlsl from "./shaders/water.glsl?raw";

// The physically lit hall around the pool. hall.glsl answers two questions:
// what does a ray see, and does the sun reach a point. The walls, the water's
// reflections, the polished floor, the shadows, and the glaze on the bowls all
// ask the same functions, so they always agree.

// The hall is drawn to this pool radius and scaled to the real one.
const canonicalPoolRadius = 7.9;
const deckHeight = 0.1;
const deckMargin = 17;
const copingDepth = 0.03;
const lidHeight = 0.004;
const lidRadiusSteps = 64;
const environmentPixelAngle = 0.012;

// Tone map, encode, and add half a level of noise so long gradients on plain
// walls don't band. The noise fades out before black.
const finishGlsl = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  gl_FragColor.rgb += grain / 255.0 * min(max(gl_FragColor.g, gl_FragColor.r) * 40.0, 1.0);
`;

const worldVertexShader = `
  varying vec3 vPoint;
  varying vec3 vFacing;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPoint = world.xyz;
    vFacing = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

// A single triangle over the whole view, at the far plane.
const backdropVertexShader = `
  varying vec3 vRay;

  void main() {
    vec4 far = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
    vRay = transpose(mat3(viewMatrix)) * (far.xyz / far.w);
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

function createBackdropGeometry() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  );
  return geometry;
}

// Renders the room once into a prefiltered environment map for the porcelain,
// with the lit pool standing in for everything below the horizon.
function captureEnvironment(
  geometry: THREE.BufferGeometry,
  uniforms: Record<string, THREE.IUniform>,
) {
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: backdropVertexShader,
    fragmentShader: `
      varying vec3 vRay;
      ${commonGlsl}
      ${hallGlsl}
      uniform vec3 uLinerAlbedo;
      uniform float uPixelAngle;

      void main() {
        vec3 ray = normalize(vRay);
        vec3 above = roomRadiance(cameraPosition, ray, uPixelAngle);
        vec3 pool = lambert(uLinerAlbedo, uSunIrradiance * uSunDirection.y * 0.45 + uSkyIrradiance * 0.8);
        gl_FragColor = vec4(mix(pool, above, smoothstep(-0.02, 0.02, ray.y)), 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const captureScene = new THREE.Scene();
  captureScene.add(mesh);

  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(captureScene, 0, 0.1, 100, {
    position: new THREE.Vector3(0, 0.5, 0),
  });
  generator.dispose();
  material.dispose();
  return target;
}

// Water must not fill the bowls, and the bowls are open. An invisible disc at
// each waterline writes depth only, so the water behind it is never drawn.
function createLids() {
  const geometry = new THREE.CircleGeometry(1, 48);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ colorWrite: false });
  const lids = new THREE.InstancedMesh(geometry, material, maxWaterBowls);
  lids.frustumCulled = false;
  // After the porcelain, before the water.
  lids.renderOrder = -0.5;

  const rimHeight = 1;
  const radii = Array.from({ length: lidRadiusSteps + 1 }, (_, step) =>
    getWaterlineRadius((step / lidRadiusSteps) * rimHeight));
  const matrix = new THREE.Matrix4();

  function radiusAt(depth: number) {
    const position = THREE.MathUtils.clamp(depth / rimHeight, 0, 1) * lidRadiusSteps;
    const step = Math.min(Math.floor(position), lidRadiusSteps - 1);
    const next = radii[step + 1];
    // Don't blend toward zero across the rim; a lid ends where the bowl does.
    return next === 0 ? 0 : THREE.MathUtils.lerp(radii[step], next, position - step);
  }

  return {
    mesh: lids,
    update(bowls: BowlBody[]) {
      const count = Math.min(bowls.length, maxWaterBowls);
      for (let i = 0; i < count; i += 1) {
        const { mesh, radius } = bowls[i];
        const size = radius * radiusAt((waterPlaneY - mesh.position.y) / radius);
        matrix.makeScale(size, 1, size);
        matrix.setPosition(mesh.position.x, waterPlaneY + lidHeight, mesh.position.z);
        lids.setMatrixAt(i, matrix);
      }
      lids.count = count;
      lids.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      lids.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

function setUpSun(lighting: LightingSystem, direction: THREE.Vector3) {
  lighting.key.position.copy(direction).multiplyScalar(20);
  lighting.key.color.setRGB(...roomSettings.sunIrradiance);
  lighting.key.intensity = 1;
  lighting.key.layers.enable(mirrorLayer);
}

export function createRoom(lighting: LightingSystem) {
  const sunDirection = new THREE.Vector3(...roomSettings.sunDirection).normalize();
  const rippleTexture = createRippleTexture();
  const cells = createBowlCellMap();
  const mirror = createMirror();

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: waterUniforms.uTime,
    uSceneDim: waterUniforms.uSceneDim,
    uNoiseMap: waterUniforms.uNoiseMap,
    uSimWorld: waterUniforms.uSimWorld,
    uPoolData: waterUniforms.uPoolData,
    uWaveDerivedMap: waterUniforms.uWaveDerivedMap,
    uRippleTile: { value: rippleTexture },
    uBowlCells: { value: cells.texture },
    uReflectionMap: { value: mirror.texture },
    uReflectionMatrix: { value: mirror.matrix },
    uRoomScale: { value: 1 },
    uPixelAngle: { value: environmentPixelAngle },
    uSunDirection: { value: sunDirection },
    uSunIrradiance: { value: new THREE.Vector3(...roomSettings.sunIrradiance) },
    uSkyIrradiance: { value: new THREE.Vector3(...roomSettings.skyIrradiance) },
    uSunSoftness: { value: roomSettings.sunSoftness },
    uLinerAlbedo: { value: new THREE.Vector3(...roomSettings.liner) },
    uAbsorption: { value: new THREE.Vector3(...roomSettings.absorption) },
    uTileSize: { value: roomSettings.tileSize },
    uRippleSlope: { value: roomSettings.rippleSlope },
    uDeckGloss: { value: roomSettings.deckGloss },
  };

  const backdropGeometry = createBackdropGeometry();
  const environment = captureEnvironment(backdropGeometry, uniforms);
  const porcelain = createRoomPorcelain(environment.texture, uniforms);

  const backdropMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: backdropVertexShader,
    fragmentShader: `
      varying vec3 vRay;
      ${commonGlsl}
      ${hallGlsl}
      uniform float uPixelAngle;

      void main() {
        vec3 light = roomRadiance(cameraPosition * uRoomScale, normalize(vRay), uPixelAngle);
        gl_FragColor = vec4(light * uSceneDim, 1.0);
        ${finishGlsl}
      }
    `,
    depthWrite: false,
  });
  const backdrop = new THREE.Mesh(backdropGeometry, backdropMaterial);
  backdrop.frustumCulled = false;
  // Last of the opaque layers, so only pixels nothing else covered are traced.
  backdrop.renderOrder = 3;

  const waterMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: worldVertexShader,
    fragmentShader: `
      varying vec3 vPoint;
      ${commonGlsl}
      ${hallGlsl}
      ${bowlsGlsl}
      ${waterGlsl}

      void main() {
        gl_FragColor = vec4(waterRadiance(vPoint), 1.0);
        ${finishGlsl}
      }
    `,
  });

  const deckMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: worldVertexShader,
    fragmentShader: `
      varying vec3 vPoint;
      varying vec3 vFacing;
      ${commonGlsl}
      ${hallGlsl}
      ${deckGlsl}

      void main() {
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

  const copingGeometry = new THREE.CylinderGeometry(
    1,
    1,
    deckHeight + copingDepth,
    circularPoolSegments,
    1,
    true,
  );
  const coping = new THREE.Mesh(copingGeometry, deckMaterial);
  coping.position.y = (deckHeight - copingDepth) / 2;
  const lids = createLids();

  const water = new THREE.Mesh(
    new THREE.CircleGeometry(1, circularPoolSegments).rotateX(-Math.PI / 2),
    waterMaterial,
  );
  water.renderOrder = 2;
  const deck = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(
    new THREE.BufferGeometry(),
    deckMaterial,
  );
  deck.position.y = deckHeight;
  scene.add(water, deck, coping, backdrop, lids.mesh);
  setUpSun(lighting, sunDirection);

  const clearColor = new THREE.Color();
  const drawingSize = new THREE.Vector2();

  return {
    porcelain,

    resize(poolRadius: number) {
      uniforms.uRoomScale.value = canonicalPoolRadius / poolRadius;
      water.scale.set(poolRadius, 1, poolRadius);
      coping.scale.set(poolRadius, 1, poolRadius);
      deck.geometry.dispose();
      deck.geometry = createDeckGeometry((poolRadius + deckMargin) * 2, poolRadius);
    },

    // Call once per frame, after the bowls have moved and before the scene
    // renders.
    update(bowls: BowlBody[]) {
      renderer.getDrawingBufferSize(drawingSize);
      const fov = THREE.MathUtils.degToRad(camera.fov);
      uniforms.uPixelAngle.value = (2 * Math.tan(fov / 2)) / drawingSize.y;
      lids.update(bowls);

      renderer.getClearColor(clearColor);
      const clearAlpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      cells.update(bowls);
      mirror.update();
      renderer.setClearColor(clearColor, clearAlpha);
    },

    dispose() {
      scene.remove(water, deck, coping, backdrop, lids.mesh);
      for (const resource of [
        rippleTexture,
        cells,
        mirror,
        environment,
        porcelain,
        backdropGeometry,
        backdropMaterial,
        water.geometry,
        waterMaterial,
        deck.geometry,
        deckMaterial,
        copingGeometry,
        lids,
      ]) {
        resource.dispose();
      }
    },
  };
}
