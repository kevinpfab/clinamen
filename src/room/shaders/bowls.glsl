// The nearest bowl to any point, and the shade it casts. nearestBowl() returns
// (center.x, center.z, radius, 1 if there is one within reach).
uniform sampler2D uBowlCells;
uniform vec4 uSimWorld;

vec4 nearestBowl(vec2 p) {
  vec2 uv = clamp((p - uSimWorld.xy) / uSimWorld.zw, 0.0, 0.9999);
  vec2 texel = (floor(uv * BOWL_CELL_MAP_SIZE) + 0.5) / BOWL_CELL_MAP_SIZE;
  vec4 cell = texture2D(uBowlCells, texel);
  return vec4(uSimWorld.xy + texel * uSimWorld.zw + cell.xy, cell.z, step(0.001, cell.z));
}

// Horizontal distance from the rim of a bowl to a ray leaving p for the sun,
// over the stretch where the ray is still lower than the rim.
float rayClearance(vec2 p, float reach, vec4 bowl) {
  vec2 offset = bowl.xy - p;
  float along = clamp(dot(offset, SUN_HEADING), 0.0, reach);
  return mix(9.0, length(offset - SUN_HEADING * along) - bowl.z * BOWL_RIM_RADIUS, bowl.w);
}

// The height of an average bowl's rim, used for all of them. The real ones run
// from 0.116 to 0.231.
const float AVERAGE_RIM_HEIGHT = 0.17;

// Sunlight reaching a point on the water's surface past the floating bowls.
float sunPastBowls(vec2 p, float softness) {
  float reach = AVERAGE_RIM_HEIGHT * SUN_SLANT;
  float near = rayClearance(p, reach, nearestBowl(p));
  float far = rayClearance(p, reach, nearestBowl(p + SUN_HEADING * (reach + 0.12)));
  return smoothstep(-softness, softness, min(near, far));
}
