// Porcelain under water, whether it is the hull of a floating bowl or a whole
// one on its way up.

// The sun as a swimmer sees it, bent toward the vertical.
const vec3 BENT_SUN = vec3(
  SUN_DIRECTION.x / 1.333,
  sqrt(1.0 - dot(SUN_DIRECTION.xz, SUN_DIRECTION.xz) / (1.333 * 1.333)),
  SUN_DIRECTION.z / 1.333
);

// What the sunlit pool throws back at porcelain in it.
const vec3 POOL_BOUNCE = LINER_ALBEDO * (SUN_IRRADIANCE * SUN_DIRECTION.y * 0.42 + SKY_IRRADIANCE * 0.45);

// Light scattered toward the eye by the water itself.
const vec3 WATER_BODY = LINER_ALBEDO * (SUN_IRRADIANCE * SUN_DIRECTION.y * 0.030 + SKY_IRRADIANCE * 0.034);

// `path` is how much water the light has crossed on its way down and back.
vec3 submergedPorcelain(vec3 normal, float sun, vec3 ambient, float path) {
  float facing = max(dot(normal, BENT_SUN), 0.0);
  return lambert(vec3(0.86, 0.84, 0.79), SUN_IRRADIANCE * facing * sun + ambient) * exp(-ABSORPTION * path);
}
