// The nearest bowl to any point, and the shade it casts.
uniform sampler2D uBowlCells;
uniform vec4 uSimWorld;

// The bowl nearest to p in a map of them: center, radius (0 if there is none
// within reach), and the height of its base.
vec4 nearestIn(sampler2D cells, vec2 p) {
  vec2 uv = clamp((p - uSimWorld.xy) / uSimWorld.zw, 0.0, 0.9999);
  vec2 texel = (floor(uv * BOWL_CELL_MAP_SIZE) + 0.5) / BOWL_CELL_MAP_SIZE;
  vec4 cell = texture2D(cells, texel);
  return vec4(uSimWorld.xy + texel * uSimWorld.zw + cell.xy, cell.zw);
}

// Center, radius, and 1 if there is one within reach.
vec4 nearestBowl(vec2 p) {
  vec4 bowl = nearestIn(uBowlCells, p);
  return vec4(bowl.xyz, step(0.001, bowl.z));
}

// Horizontal distance from the rim of a bowl to a ray leaving p for the sun,
// over the stretch where the ray is still lower than the rim.
float rayClearance(vec2 p, float reach, vec4 bowl) {
  vec2 offset = bowl.xy - p;
  float along = clamp(dot(offset, SUN_HEADING), 0.0, reach);
  return mix(9.0, length(offset - SUN_HEADING * along) - bowl.z * BOWL_RIM_RADIUS, bowl.w);
}

// Toward the sun by the shadow of a tall bowl, whose rim stands about 0.235 over
// the water.
const vec2 SHADOW_STEP = SUN_HEADING * 0.235 * SUN_SLANT;

// Sunlight reaching a point on the water's surface past the floating bowls.
float sunPastBowls(vec2 p, float softness) {
  // Shadows are as long as their bowl is tall. The second look is far enough
  // toward the sun to find the ones whose shadow only ends here.
  vec4 beside = nearestBowl(p);
  vec4 sunward = nearestBowl(p + SHADOW_STEP);
  float near = rayClearance(p, beside.z * BOWL_FREEBOARD * SUN_SLANT, beside);
  float far = rayClearance(p, sunward.z * BOWL_FREEBOARD * SUN_SLANT, sunward);
  return smoothstep(-softness, softness, min(near, far));
}
