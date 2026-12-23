// The nearest bowl to any point, and the shade it casts. nearestBowl() returns
// (center.x, center.z, radius, 1 if there is one within reach).
uniform sampler2D uBowlCells;
uniform vec4 uSimWorld;

vec4 nearestBowl(vec2 p) {
  vec2 uv = clamp((p - uSimWorld.xy) / uSimWorld.zw, 0.0, 0.9999);
  vec2 texel = (floor(uv * 512.0) + 0.5) / 512.0;
  vec4 cell = texture2D(uBowlCells, texel);
  return vec4(uSimWorld.xy + texel * uSimWorld.zw + cell.xy, cell.z, step(0.001, cell.z));
}

// Horizontal distance from the rim of a bowl to a ray leaving p for the sun,
// over the stretch where the ray is still lower than the rim.
float rayClearance(vec2 p, vec2 towardSun, float reach, vec4 bowl) {
  vec2 offset = bowl.xy - p;
  float along = clamp(dot(offset, towardSun), 0.0, reach);
  return mix(9.0, length(offset - towardSun * along) - bowl.z * 0.985, bowl.w);
}

// Sunlight reaching a point on the water's surface past the floating bowls.
float sunPastBowls(vec2 p, float softness) {
  float slant = length(SUN_DIRECTION.xz) / SUN_DIRECTION.y;
  vec2 towardSun = normalize(SUN_DIRECTION.xz + vec2(0.00001, 0.0));
  float reach = 0.17 * slant;
  float near = rayClearance(p, towardSun, reach, nearestBowl(p));
  float far = rayClearance(p, towardSun, reach, nearestBowl(p + towardSun * (reach + 0.12)));
  return smoothstep(-softness, softness, min(near, far));
}
