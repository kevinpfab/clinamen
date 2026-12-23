import * as THREE from "three";
import { addBowlPulse } from "../bowls/materials";
import bowlsGlsl from "./shaders/bowls.glsl?raw";
import commonGlsl from "./shaders/common.glsl?raw";
import hallGlsl from "./shaders/hall.glsl?raw";
import porcelainGlsl from "./shaders/porcelain.glsl?raw";

const pulseStrength = 0.5;

function replaceOnce(source: string, search: string, replacement: string) {
  if (!source.includes(search)) {
    throw new Error(`Porcelain shader is missing "${search}".`);
  }
  return source.replace(search, () => replacement);
}

// Glazed porcelain standing in the room: its reflections come from the room's
// environment map, and its sunlight passes the architecture, the other bowls,
// and its own rim before it lands.
export function createRoomPorcelain(
  environment: THREE.Texture,
  uniforms: Record<string, THREE.IUniform>,
) {
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color().setRGB(0.875, 0.85, 0.8),
    roughness: 0.55,
    metalness: 0,
    ior: 1.48,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    envMap: environment,
  });

  material.onBeforeCompile = (shader) => {
    addBowlPulse(shader, pulseStrength);
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = replaceOnce(shader.vertexShader, "#include <common>", `#include <common>
attribute vec2 aBowlForm;
varying vec2 vBowlForm;
varying vec3 vBowlPoint;
varying vec4 vBowlBody;`);
    shader.vertexShader = replaceOnce(shader.vertexShader, "#include <project_vertex>", `#include <project_vertex>
mat4 bowlToWorld = modelMatrix;
#ifdef USE_INSTANCING
  bowlToWorld = modelMatrix * instanceMatrix;
#endif
vBowlForm = aBowlForm;
vBowlPoint = (bowlToWorld * vec4(transformed, 1.0)).xyz;
vBowlBody = vec4(bowlToWorld[3].xyz, length(bowlToWorld[0].xyz));`);

    const sunlitLights = replaceOnce(
      THREE.ShaderChunk.lights_fragment_begin,
      "getDirectionalLightInfo( directionalLight, directLight );",
      `getDirectionalLightInfo( directionalLight, directLight );
		directLight.color *= bowlSun;`,
    );
    let fragment = replaceOnce(shader.fragmentShader, "#include <common>", `#include <common>
varying vec2 vBowlForm;
varying vec3 vBowlPoint;
varying vec4 vBowlBody;
${commonGlsl}
${hallGlsl}
${bowlsGlsl}
${porcelainGlsl}`);
    fragment = replaceOnce(fragment, "#include <lights_fragment_begin>", `
vec3 bowlNormal = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
float bowlSun = sunOnBowl(vBowlPoint, vBowlBody.xyz, vBowlBody.w, vBowlForm.x);
${sunlitLights}`);
    // Diffuse skylight is analytic, so the environment map only has to supply
    // what the glaze reflects.
    fragment = replaceOnce(fragment, "#include <lights_fragment_maps>", `#include <lights_fragment_maps>
iblIrradiance = vec3(0.0);
irradiance = uSkyIrradiance * (0.62 + 0.38 * bowlNormal.y) * (1.0 - vBowlForm.y * 0.42) * uSceneDim
  + bounceOnBowl(vBowlPoint, vBowlBody.xyz, vBowlBody.w, vBowlForm.x, vBowlForm.y);
float bowlOpening = (1.0 - vBowlForm.y * 0.5) * uSceneDim;
radiance *= bowlOpening;
clearcoatRadiance *= bowlOpening;`);
    // Sun behind a thin wall warms it from within. A light as broad as a
    // ceiling leaves no sharp highlight.
    fragment = replaceOnce(fragment, "#include <lights_fragment_end>", `#include <lights_fragment_end>
float bowlBacklight = max(dot(-bowlNormal, uSunDirection), 0.0) * (1.0 - vBowlForm.x) * sunGate(vBowlPoint * uRoomScale);
reflectedLight.indirectDiffuse += lambert(vec3(1.0, 0.86, 0.68), uSunIrradiance * bowlBacklight * 0.10) * uSceneDim;
float bowlHighlight = 1.0 - smoothstep(0.08, 0.20, uSunSoftness);
reflectedLight.directSpecular *= bowlHighlight;
clearcoatSpecularDirect *= bowlHighlight;`);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => "room-porcelain";
  return material;
}
