import { getBowlShape } from "../bowls/geometry";
import { noisePeriod } from "../water/noise-texture";
import { bowlCellMapSize } from "./bowl-cells";
import { roomSettings } from "./settings";
import bowlsGlsl from "./shaders/bowls.glsl?raw";
import commonGlsl from "./shaders/common.glsl?raw";
import hallGlsl from "./shaders/hall.glsl?raw";

const float = (value: number) => value.toPrecision(9);
const vec3 = (values: readonly number[]) => `vec3(${values.map(float).join(", ")})`;

// The light and materials of the hall never change, so they are compiled into
// the shaders and whatever follows from them is worked out once.
const settingsGlsl = `
const vec3 HALL_LOW = ${vec3(roomSettings.hallLow)};
const vec3 HALL_HIGH = ${vec3(roomSettings.hallHigh)};
const float WINDOW_PERIOD = ${float(roomSettings.windowPeriod)};
const vec3 SUN_DIRECTION = ${vec3(roomSettings.sunDirection.toArray())};
const vec3 SUN_IRRADIANCE = ${vec3(roomSettings.sunIrradiance)};
const vec3 SKY_IRRADIANCE = ${vec3(roomSettings.skyIrradiance)};
const float SUN_SOFTNESS = ${float(roomSettings.sunSoftness)};
const vec3 LINER_ALBEDO = ${vec3(roomSettings.liner)};
const float TILE_SIZE = ${float(roomSettings.tileSize)};
const float WATER_DEPTH = ${float(roomSettings.waterDepth)};
const vec3 ABSORPTION = ${vec3(roomSettings.absorption)};
const float RIPPLE_SLOPE = ${float(roomSettings.rippleSlope)};
const float DECK_GLOSS = ${float(roomSettings.deckGloss)};
const float NOISE_SCALE = ${float(1 / noisePeriod)};
`;

// hall.glsl answers two questions: what does a ray see, and does the sun reach
// a point. The walls, the water's reflections, the polished floor, the shadows,
// and the glaze on the bowls all ask the same functions, so they always agree.
export const hallShaderGlsl = `${settingsGlsl}${commonGlsl}${hallGlsl}`;

const bowlShape = getBowlShape();

// The same goes for the shape of a bowl, given for radius 1 and floating level.
export const bowlShaderGlsl = `
const float BOWL_DRAFT = ${float(bowlShape.draft)};
const float BOWL_WATERLINE_RADIUS = ${float(bowlShape.waterlineRadius)};
const float BOWL_RIM_HEIGHT = ${float(bowlShape.rimHeight)};
const float BOWL_WIDEST_HEIGHT = ${float(bowlShape.widestHeight)};
const float BOWL_RIM_RADIUS = ${float(bowlShape.rimRadius)};
const float BOWL_FREEBOARD = ${float(bowlShape.rimFreeboard)};
const float BOWL_CELL_MAP_SIZE = ${float(bowlCellMapSize)};
const vec2 BOWL_LIP = vec2(${float(bowlShape.lip.x)}, ${float(bowlShape.lip.y)});
${bowlsGlsl}`;

// Tone map, encode, and add half a level of noise so long gradients on plain
// walls don't band. The noise fades out before black.
export const finishGlsl = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  gl_FragColor.rgb += grain / 255.0 * min(max(gl_FragColor.g, gl_FragColor.r) * 40.0, 1.0);
`;

// The title is black but for one bowl. Goes first in main(), so that its
// darkness isn't worked out in full and multiplied by zero.
export const skipDarkGlsl = `
  if (uSceneDim == 0.0) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
`;

export const worldVertexShader = `
  varying vec3 vPoint;
  varying vec3 vFacing;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPoint = world.xyz;
    vFacing = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
