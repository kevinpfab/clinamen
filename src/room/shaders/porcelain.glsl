// Sunlight and bounce on a floating bowl. World positions; `inside` is 1 on
// the inner wall.

// The rim shades the inside of its own bowl with a clean crescent.
float sunPastOwnRim(vec3 p, vec3 center, float radius, float inside) {
  float below = max(center.y + radius * 0.640 - p.y, 0.0);
  vec2 exit = p.xz - center.xz + SUN_DIRECTION.xz / SUN_DIRECTION.y * below;
  float softness = 0.006 + below * (0.018 + SUN_SOFTNESS * 1.6);
  return 1.0 - inside * smoothstep(-softness, softness, length(exit) - radius * 0.950);
}

float sunPastNeighbor(vec3 p, vec3 center, float radius) {
  float slant = length(SUN_DIRECTION.xz) / SUN_DIRECTION.y;
  vec2 towardSun = normalize(SUN_DIRECTION.xz + vec2(0.00001, 0.0));
  float reach = max(radius * 0.44 - p.y, 0.0) * slant;
  vec4 neighbor = nearestBowl(center.xz + towardSun * (radius + 0.10));
  vec4 beside = nearestBowl(p.xz + towardSun * (reach + 0.05));
  float isOther = step(radius * 0.5, length(neighbor.xy - center.xz));
  float besideOther = step(radius * 0.5, length(beside.xy - center.xz));
  float first = mix(9.0, rayClearance(p.xz, towardSun, reach, neighbor), isOther);
  float second = mix(9.0, rayClearance(p.xz, towardSun, reach, beside), besideOther);
  float softness = 0.020 + SUN_SOFTNESS;
  return smoothstep(-softness, softness, min(first, second));
}

float sunOnBowl(vec3 p, vec3 center, float radius, float inside) {
  return sunPastOwnRim(p, center, radius, inside)
    * sunPastNeighbor(p, center, radius)
    * sunGate(p * uRoomScale);
}

// Light that has already struck something: white porcelain lighting itself from
// within, and the lit pool glowing up under the outer wall.
vec3 bounceOnBowl(vec3 p, vec3 center, float radius, float inside, float depth) {
  float gate = sunGate(vec3(center.x, 0.0, center.z) * uRoomScale);
  vec3 sun = SUN_IRRADIANCE * SUN_DIRECTION.y * gate;
  vec3 within = sun * vec3(0.95, 0.92, 0.86) * (0.10 + 0.24 * depth);
  float low = 1.0 - smoothstep(0.0, radius * 0.44, p.y);
  float shimmer = min(poolGlimmer(vec2(p.x * 7.0 + p.z * 3.0, p.y * 11.0 + p.z * 6.0)), 2.2);
  vec3 fromPool = (sun * 0.14 * (0.4 + shimmer * 0.7) + SKY_IRRADIANCE * 0.12) * vec3(0.28, 0.80, 0.92) * (0.35 + low * 0.65);
  return (mix(fromPool, within, inside)) * uSceneDim;
}
