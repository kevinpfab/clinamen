// The floor around the pool and the low coping at the water's edge. Polished
// enough to hold a soft image of the walls and windows.
uniform vec4 uPoolData;
uniform float uPixelAngle;

vec3 deckAlbedo(vec2 p, float blur) {
  // Long oak boards laid toward the far wall, each with its own tone.
  float board = floor(p.x / 0.62);
  float shift = noise4(vec2(board * 7.31, 3.0)).r * 9.0;
  float plank = floor((p.y + shift * 3.0) / 7.0);
  float tone = noise4(vec2(board * 5.17 + plank * 3.3, plank * 9.1)).g;
  float grain = noise4(vec2(p.x * 9.0 + shift, p.y * 0.55)).b;
  float fine = noise4(vec2(p.x * 26.0, p.y * 1.2 + shift)).a;
  float joints = max(seam(p.x, 0.62, 0.008, blur), seam(p.y + shift * 3.0, 7.0, 0.008, blur));
  vec3 oak = mix(vec3(0.42, 0.27, 0.145), vec3(0.60, 0.42, 0.255), tone * 0.65 + grain * 0.35);
  return oak * (0.90 + fine * 0.18) * (1.0 - joints * 0.55);
}

// How far a ray travels before it leaves the room, measured on plan. Rays that
// start outside look in through the near wall.
float roomReach(vec3 ro, vec3 rd) {
  vec3 ray = rd + vec3(0.00001, 0.00001, 0.00001);
  vec3 ahead = mix(HALL_LOW, HALL_HIGH, step(0.0, ray));
  return min((ahead.x - ro.x) / ray.x, (ahead.z - ro.z) / ray.z);
}

vec3 deckRadiance(vec3 p, vec3 normal) {
  vec3 q = p * uRoomScale;
  vec3 toSurface = p - cameraPosition;
  float range = length(toSurface);
  vec3 view = toSurface / range;
  float pixel = uPixelAngle * range / max(abs(view.y), 0.12);
  vec3 albedo = deckAlbedo(q.xz, pixel * uRoomScale);

  float edge = length(p.xz) - uPoolData.z;
  float damp = 1.0 - smoothstep(0.05, 0.62, edge + (noise4(p.xz * 1.6).r - 0.5) * 0.5);
  albedo = albedo * (1.0 - damp * 0.30);
  float sun = max(dot(normal, SUN_DIRECTION), 0.0) * sunGate(q);
  float nearWater = exp(-max(edge, 0.0) * 1.3);
  vec3 light = SUN_IRRADIANCE * sun
    + SKY_IRRADIANCE * (0.60 + 0.30 * normal.y)
    + SUN_IRRADIANCE * vec3(0.35, 0.80, 0.86) * nearWater * 0.030;
  vec3 diffuse = lambert(albedo, light);

  vec3 mirrored = reflect(view, normal);
  mirrored = normalize(vec3(mirrored.x, max(abs(mirrored.y), 0.03), mirrored.z));
  float fresnel = 0.035 + 0.75 * pow(1.0 - unit(-dot(view, normal)), 5.0);
  float gloss = mix(DECK_GLOSS, 1.0, damp * 0.45);
  vec3 sheen = roomRadiance(q, mirrored, 0.030) * fresnel * gloss;
  return (diffuse + sheen) * uSceneDim;
}
