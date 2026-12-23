// Shared by every surface in the hall. Units: irradiance and radiance are linear
// and scene-referred; tone mapping happens last, in each surface's main().
//
// These files avoid branches and loops on purpose. It suits the GPU, and it
// keeps each function a plain expression of light that can be read (or
// evaluated elsewhere) on its own.
//
// Every function must stay finite for every ray, even ones that never reach the
// screen: the porcelain's environment map looks straight down, and blurring it
// spreads a single infinite texel over every bowl, which then renders black.
uniform float uTime;
uniform float uSceneDim;
uniform float uRoomScale;
uniform sampler2D uNoiseMap;
uniform sampler2D uRippleTile;

// Which way the sun lies on plan, and how far its light travels across the
// floor for every unit it falls.
const vec2 SUN_HEADING = normalize(SUN_DIRECTION.xz);
const float SUN_SLANT = length(SUN_DIRECTION.xz) / SUN_DIRECTION.y;

float unit(float x) {
  return clamp(x, 0.0, 1.0);
}

vec4 noise4(vec2 p) {
  return texture2D(uNoiseMap, p * NOISE_SCALE);
}

vec3 lambert(vec3 albedo, vec3 irradiance) {
  return albedo * irradiance * 0.31831;
}

// Coverage of a repeating line, filtered by the width of the pixel looking at
// it, so joints fade out with distance instead of shimmering.
float seam(float x, float period, float halfWidth, float blur) {
  float d = abs(fract(x / period + 0.5) - 0.5) * period;
  float reach = halfWidth + blur;
  return (1.0 - smoothstep(max(halfWidth - blur, 0.0), reach, d)) * min(1.0, 2.0 * halfWidth / reach);
}

float band(float x, float low, float high, float blur) {
  return smoothstep(low - blur, low + blur, x) * (1.0 - smoothstep(high - blur, high + blur, x));
}

// Sunlight the pool throws back onto the room: the same caustic threads,
// stretched and slowed by the distance they travel.
float poolGlimmer(vec2 p) {
  vec2 bend = noise4(p * 0.35 + vec2(uTime * 0.03, 0.0)).rg * 0.09;
  float first = texture2D(uRippleTile, p * 0.125 + bend + uTime * vec2(0.0032, 0.0021)).b;
  float second = texture2D(uRippleTile, vec2(p.y, -p.x) * 0.095 - bend - uTime * vec2(0.0024, -0.0029)).b;
  float gathered = max(min(first, second) * 0.6 + (first + second) * 0.2 - 0.30, 0.0);
  // It arrives in drifting patches, never as an even net.
  float patches = smoothstep(0.36, 0.72, noise4(p * 0.16 + vec2(uTime * 0.012, 5.0)).a);
  return gathered / (0.55 + gathered) * patches;
}
