// The floor around the pool and the low coping at the water's edge. Polished
// enough to hold a soft image of the walls and windows.
uniform vec4 uPoolData;
uniform float uDeckGloss;
uniform float uPixelAngle;

vec3 deckRadiance(vec3 p, vec3 normal) {
  vec3 q = p * uRoomScale;
  vec3 toSurface = p - cameraPosition;
  float range = length(toSurface);
  vec3 view = toSurface / range;
  float pixel = uPixelAngle * range / max(abs(view.y), 0.12);
  vec3 albedo = deckAlbedo(q.xz, pixel * uRoomScale);

  float edge = length(p.xz) - uPoolData.z;
  float damp = (1.0 - smoothstep(0.05, 0.62, edge + (noise4(p.xz * 1.6).r - 0.5) * 0.5));
  albedo = albedo * (1.0 - damp * 0.30);
  float sun = max(dot(normal, uSunDirection), 0.0) * sunGate(q);
  float nearWater = exp(-max(edge, 0.0) * 1.3);
  vec3 light = uSunIrradiance * sun
    + uSkyIrradiance * (0.60 + 0.30 * normal.y)
    + uSunIrradiance * vec3(0.35, 0.80, 0.86) * nearWater * 0.030;
  vec3 diffuse = lambert(albedo, light);

  vec3 mirrored = reflect(view, normal);
  mirrored = normalize(vec3(mirrored.x, max(abs(mirrored.y), 0.03), mirrored.z));
  float fresnel = 0.035 + 0.75 * pow(1.0 - unit(-dot(view, normal)), 5.0);
  float gloss = mix(uDeckGloss, 1.0, damp * 0.45);
  vec3 sheen = roomRadiance(q, mirrored, 0.030) * fresnel * gloss;
  return (diffuse + sheen) * uSceneDim;
}
