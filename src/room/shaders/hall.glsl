// A white hall in late afternoon. Low sun comes through tall windows on the
// left and lies in long bars across the oak and the water.
// It fills HALL_LOW to HALL_HIGH (settings.ts), with the windows at HALL_LOW.x.

// Distance along the wall from the middle of the nearest window.
float fromWindow(float z) {
  return (fract(z / WINDOW_PERIOD + 0.5) - 0.5) * WINDOW_PERIOD;
}

float windowPanes(vec2 zy, float blur) {
  float z = fromWindow(zy.x);
  float opening = band(z, -1.75, 1.75, blur) * band(zy.y, 0.35, 9.5, blur);
  float mullion = 1.0 - smoothstep(max(0.055 - blur, 0.0), 0.055 + blur, abs(z));
  float bars = seam(zy.y - 0.35, 1.83, 0.035, blur);
  float inRow = band(zy.x, -16.5, 20.5, blur);
  return opening * (1.0 - mullion) * (1.0 - bars) * inRow;
}

float sunGate(vec3 p) {
  float t = (HALL_LOW.x - p.x) / SUN_DIRECTION.x;
  vec3 h = p + SUN_DIRECTION * t;
  return windowPanes(h.zy, 0.010 + abs(t) * 0.0045);
}

vec3 roomSky(vec3 rd) {
  vec3 low = vec3(6.20, 4.90, 3.30);
  vec3 high = vec3(2.70, 3.10, 3.50);
  float trees = smoothstep(0.42, 0.62, noise4(vec2(rd.z * 9.0, 4.0)).r * 0.6 + noise4(vec2(rd.z * 24.0, rd.y * 20.0)).g * 0.4 - rd.y * 1.1);
  vec3 sky = mix(low, high, smoothstep(0.0, 0.55, rd.y));
  return mix(sky, vec3(1.90, 1.75, 0.95), trees * 0.60);
}

// What a ray sees of a hall that fills the box from low to high. It must start
// inside the box.
vec3 hallRadiance(vec3 ro, vec3 rd, float blur, vec3 low, vec3 high) {
  vec3 ray = rd + vec3(0.00001, 0.00001, 0.00001);
  vec3 facing = sign(ray);
  vec3 ahead = mix(low, high, step(0.0, ray));
  float tx = (ahead.x - ro.x) / ray.x;
  float tz = (ahead.z - ro.z) / ray.z;
  // Rays that go down end on a wall too; the floor is drawn over them.
  float ty = mix(1000.0, (high.y - ro.y) / ray.y, step(0.0, ray.y));
  float t = min(min(tx, tz), ty);
  float onX = step(tx, t);
  float onZ = step(tz, t) * (1.0 - onX);
  float onCeiling = (1.0 - onX) * (1.0 - onZ);
  float onWindows = onX * step(ray.x, 0.0);
  vec3 hit = ro + ray * t;
  float footprint = blur * t;

  vec3 normal = vec3(-facing.x * onX, -onCeiling, -facing.z * onZ);
  float along = hit.z * onX + hit.x * onZ + hit.x * onCeiling;
  float up = mix(hit.y, hit.z, onCeiling);
  float trowel = noise4(vec2(along * 0.45, up * 0.45)).r * 0.6 + noise4(vec2(along * 1.9, up * 1.9)).g * 0.4;
  float skirting = (1.0 - onCeiling) * seam(hit.y - 0.42, 100.0, 0.012, footprint);
  vec3 plaster = vec3(0.80, 0.785, 0.755) * (0.94 + trowel * 0.10) * (1.0 - skirting * 0.35);

  // Window light falls off across the hall; the window wall itself is in shade.
  float distanceFromWindows = unit((hit.x - HALL_LOW.x) / (HALL_HIGH.x - HALL_LOW.x));
  float reach = mix(1.05, 0.62, distanceFromWindows);
  float facingWindows = 0.62 + 0.50 * (onX * step(0.0, ray.x)) - 0.30 * onWindows;
  float cornerY = 0.70 + 0.30 * smoothstep(0.0, 2.2, hit.y) * smoothstep(0.0, 2.0, high.y - hit.y + onCeiling * 9.0);
  float cornerX = 0.74 + 0.26 * smoothstep(0.0, 2.4, min(hit.x - low.x, high.x - hit.x) + onX * 9.0);
  float cornerZ = 0.74 + 0.26 * smoothstep(0.0, 2.4, min(hit.z - low.z, high.z - hit.z) + onZ * 9.0);
  float sun = max(dot(normal, SUN_DIRECTION), 0.0) * sunGate(hit + normal * 0.02);
  float glimmer = poolGlimmer(vec2(along, up));
  float glimmerReach = onCeiling * exp(-dot(hit.xz, hit.xz) * 0.010) + (1.0 - onCeiling) * exp(-max(hit.y, 0.0) * 0.16) * 0.7;
  vec3 light = SKY_IRRADIANCE * reach * facingWindows * cornerY * cornerX * cornerZ
    + SUN_IRRADIANCE * sun
    + SUN_IRRADIANCE * vec3(0.80, 0.96, 0.92) * glimmer * glimmerReach * 0.055
    + SUN_IRRADIANCE * vec3(1.0, 0.80, 0.58) * 0.040 * cornerY;
  vec3 wall = lambert(plaster, light);

  // The wall may run on past the hall (seen-hall.ts), but the windows don't.
  float reveal = onWindows * band(fromWindow(hit.z), -1.95, 1.95, 0.02 + footprint)
    * band(hit.y, 0.15, 9.7, 0.02 + footprint)
    * band(hit.z, HALL_LOW.z, HALL_HIGH.z, 0.02 + footprint);
  wall = mix(wall, vec3(0.52, 0.48, 0.42), reveal * 0.8);
  return mix(wall, roomSky(rd), onWindows * windowPanes(hit.zy, 0.006 + footprint));
}

vec3 roomRadiance(vec3 ro, vec3 rd, float blur) {
  return hallRadiance(ro, rd, blur, HALL_LOW, HALL_HIGH);
}
