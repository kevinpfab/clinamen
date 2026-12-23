// Bowls on their way up through the water, seen from above. The water traces
// them as it traces the hull of a floating bowl, and the shapes agree at every
// height, so nothing changes hands visibly when a bowl breaks the surface or
// comes to rest.
//
// The one place that branches, because all of it is for the few seconds of the
// intro. Afterwards uRising stays false and none of it runs.
uniform sampler2D uRisingCells;
uniform bool uRising;

vec4 risingBowl(vec2 p) {
  return nearestIn(uRisingCells, p);
}

float rimHeight(vec4 bowl) {
  return bowl.w + bowl.z * BOWL_RIM_HEIGHT;
}

// 0 on the floor, 1 well above it.
float clarity(vec4 bowl) {
  return step(0.001, bowl.z) * smoothstep(0.04, 0.32, bowl.w + WATER_DEPTH);
}

// 0 until the rim breaks the surface, 1 once the bowl floats.
float surfaced(vec4 bowl) {
  return step(0.001, bowl.z) * unit(rimHeight(bowl) / max(bowl.z * BOWL_FREEBOARD, 0.001));
}

// The part of a bowl that is under water is half an ellipsoid hanging from the
// surface, or from the rim once that is under too: its height, radius, depth.
vec3 submergedHull(vec4 bowl) {
  float top = min(rimHeight(bowl), 0.0);
  float depth = top - bowl.w;
  // How far the wall has yet to widen, 1 at the waterline of a floating bowl.
  float narrow = max((BOWL_WIDEST_HEIGHT * bowl.z - depth) / max((BOWL_WIDEST_HEIGHT - BOWL_DRAFT) * bowl.z, 0.001), 0.0);
  float radius = bowl.z * (BOWL_RIM_RADIUS - (BOWL_RIM_RADIUS - BOWL_WATERLINE_RADIUS) * narrow * narrow * narrow);
  return vec3(top, max(radius, 0.01), max(depth, 0.01));
}

// Distance along a ray to the wall of a bowl, or 100 if it misses. A ray that
// passes over the rim lands on the far wall, inside.
float toRisingBowl(vec3 p, vec3 ray, vec4 bowl) {
  vec3 hull = submergedHull(bowl);
  vec3 squash = 1.0 / hull.yzy;
  vec3 o = (p - vec3(bowl.x, hull.x, bowl.y)) * squash;
  vec3 d = ray * squash;
  float a = dot(d, d);
  float b = dot(o, d);
  float discriminant = b * b - a * (dot(o, o) - 1.0);
  float reach = sqrt(max(discriminant, 0.0));
  float near = (-b - reach) / a;
  float far = (-b + reach) / a;
  float hit = mix(near, far, step(0.0, o.y + d.y * near));
  float hits = step(0.0, discriminant) * step(0.0, hit) * step(o.y + d.y * hit, 0.0) * step(0.001, bowl.z);
  return mix(100.0, hit, hits);
}

// Sunlight reaching a point on the water's surface, or on its way there from
// the floor, past the rising bowls.
float shadeOfRising(vec2 entry, vec4 bowl) {
  float rimY = rimHeight(bowl);
  float reach = rimY * (rimY > 0.0 ? SUN_SLANT : length(BENT_SUN.xz) / BENT_SUN.y);
  vec2 offset = bowl.xy - entry;
  float along = clamp(dot(offset, SUN_HEADING), min(reach, 0.0), reach);
  float clearance = length(offset - SUN_HEADING * along) - bowl.z * BOWL_RIM_RADIUS;
  float softness = 0.050 + SUN_SOFTNESS;
  return clarity(bowl) * (1.0 - smoothstep(-softness, softness, clearance));
}

float sunPastRising(vec2 entry) {
  if (!uRising) {
    return 1.0;
  }
  float shade = shadeOfRising(entry, risingBowl(entry));
  shade = max(shade, shadeOfRising(entry, risingBowl(entry + SHADOW_STEP)));
  shade = max(shade, shadeOfRising(entry, risingBowl(entry - BENT_SUN.xz / BENT_SUN.y * WATER_DEPTH * 0.5)));
  return 1.0 - shade;
}

float skyPastRising(vec2 p) {
  if (!uRising) {
    return 1.0;
  }
  vec4 bowl = risingBowl(p);
  float clearance = length(p - bowl.xy) - bowl.z * 0.9;
  return 1.0 - 0.72 * clarity(bowl) * (1.0 - smoothstep(-0.32, 0.10, clearance));
}

// How much of the water is there to be seen: all of it, except inside a bowl
// that has come up full and is letting it go.
float waterCover(vec2 p) {
  if (!uRising) {
    return 1.0;
  }
  vec4 bowl = risingBowl(p);
  // Stop inside the wall's thickness, so that no edge pixel is left uncovered.
  float within = 1.0 - step(submergedHull(bowl).y * 0.96, length(p - bowl.xy));
  return 1.0 - within * smoothstep(0.0, 0.9, surfaced(bowl));
}

// The bowl whose waterline bends the surface at p: center, radius, and how much
// it does. Water inside a bowl lies flat.
vec4 waterlineBowl(vec2 p, vec4 floating) {
  if (!uRising) {
    return floating;
  }
  vec4 bowl = risingBowl(p);
  float waterline = submergedHull(bowl).y;
  float clearance = length(p - bowl.xy) - waterline;
  float isNearer = step(0.001, bowl.z) * step(clearance, length(p - floating.xy) - floating.z * BOWL_WATERLINE_RADIUS);
  vec4 emerging = vec4(bowl.xy, waterline / BOWL_WATERLINE_RADIUS, surfaced(bowl) * step(0.0, clearance));
  return mix(floating, emerging, isNearer);
}

// 0 for a bowl that has reached the surface but is still being drawn here.
float hasSettled(vec4 floating) {
  if (!uRising) {
    return 1.0;
  }
  vec4 bowl = risingBowl(floating.xy);
  return 1.0 - step(length(bowl.xy - floating.xy), 0.05) * step(0.001, bowl.z);
}

// What a ray sees that leaves the surface at p, given what it would see `limit`
// further on without the rising bowls.
vec3 pastRising(vec3 p, vec3 ray, float limit, vec3 behind) {
  if (!uRising) {
    return behind;
  }
  // Any bowl the ray passes may be in its way, so look at four depths.
  vec4 bowl = vec4(0.0, 0.0, 0.0, 0.0);
  float distance = 100.0;
  for (int i = 0; i < 4; i++) {
    float depth = WATER_DEPTH * 0.25 * float(i);
    vec4 other = risingBowl(p.xz + ray.xz * depth / max(-ray.y, 0.05));
    float toOther = toRisingBowl(p, ray, other);
    if (toOther < distance) {
      distance = toOther;
      bowl = other;
    }
  }
  if (distance > limit) {
    return behind;
  }

  vec3 hull = submergedHull(bowl);
  vec3 center = vec3(bowl.x, hull.x, bowl.y);
  vec3 h = p + ray * distance;
  vec3 outward = normalize((h - center) / (hull.yzy * hull.yzy));
  float inside = step(0.0, dot(outward, ray));
  vec2 exit = h.xz - bowl.xy + BENT_SUN.xz / BENT_SUN.y * (hull.x - h.y);
  float sunPastRim = 1.0 - inside * smoothstep(-0.02, 0.02, length(exit) - hull.y * 0.96);
  float gate = sunGate(h * uRoomScale);
  vec3 within = SKY_IRRADIANCE * 0.70 + SUN_IRRADIANCE * SUN_DIRECTION.y * 0.20;
  vec3 ambient = mix(POOL_BOUNCE + SKY_IRRADIANCE * 0.18, within, inside);
  vec3 wall = submergedPorcelain(outward * (1.0 - 2.0 * inside), sunPastRim * gate, ambient, distance - h.y);

  // The lip, seen where the ray passes over it.
  vec2 overRim = p.xz + ray.xz * (hull.x - p.y) / min(ray.y, -0.05) - bowl.xy;
  float onLip = inside * smoothstep(0.945, 0.960, length(overRim) / hull.y);
  vec3 lip = submergedPorcelain(vec3(0.0, 1.0, 0.0), gate, POOL_BOUNCE + SKY_IRRADIANCE, -2.0 * hull.x);

  // Deep down a bowl is the color of the pool around it, and it clears as it
  // comes up.
  vec3 pool = lambert(LINER_ALBEDO, SUN_IRRADIANCE * SUN_DIRECTION.y * gate + SKY_IRRADIANCE)
    * exp(-ABSORPTION * WATER_DEPTH * 2.3) + WATER_BODY * 0.45;
  float arrived = smoothstep(0.03, 0.12, bowl.w + WATER_DEPTH);
  return mix(behind, mix(pool, mix(wall, lip, onLip), clarity(bowl)), arrived);
}
