// The pool as light sees it. One ray arrives from the eye: part of it reflects
// into the room by Fresnel's law, the rest bends into the water, crosses it,
// and lands on the liner, the wall, or the side of a bowl.
uniform sampler2D uWaveDerivedMap;
uniform sampler2D uReflectionMap;
uniform mat4 uReflectionMatrix;
uniform vec4 uPoolData;
uniform vec3 uLinerAlbedo;
uniform vec3 uAbsorption;
uniform float uTileSize;
uniform float uRippleSlope;
uniform float uPixelAngle;

const float WATER_DEPTH = 0.66;
const float HULL_RADIUS = 0.835;
const float HULL_DEPTH = 0.190;

vec2 waveUv(vec2 p) {
  return clamp((p - uSimWorld.xy) / uSimWorld.zw, 0.001, 0.999);
}

vec4 rippleA(vec2 p) {
  return texture2D(uRippleTile, p * 0.150 + uTime * vec2(0.0058, 0.0037));
}

vec4 rippleB(vec2 p) {
  return texture2D(uRippleTile, vec2(p.y, -p.x) * 0.230 - uTime * vec2(0.0049, -0.0066));
}

vec2 surfaceTilt(vec2 p, vec4 bowl) {
  vec4 a = rippleA(p);
  vec4 b = rippleB(p);
  vec2 ambient = -(a.rg + vec2(-b.g, b.r) * 0.7) * uRippleSlope;
  vec2 waves = texture2D(uWaveDerivedMap, waveUv(p)).xy * 0.50;
  // Water climbs the glaze where it touches a bowl.
  vec2 away = p - bowl.xy;
  float distance = length(away) + 0.0001;
  float meniscus = exp(-max(distance - bowl.z * HULL_RADIUS, 0.0) / 0.022) * bowl.w * 0.50;
  vec2 tilt = ambient + waves + away / distance * meniscus;
  return tilt / (1.0 + length(tilt) * 1.1);
}

// Sunlight on the floor: gated by the room and the bowls where it entered the
// water, then gathered into threads by the ripples it entered through.
float sunUnderwater(vec2 entry) {
  float still = min(rippleA(entry).b, rippleB(entry).b);
  float threads = 0.40 + 0.98 * still / (1.0 + still * 0.22);
  float moving = texture2D(uWaveDerivedMap, waveUv(entry)).z;
  float gate = sunGate(vec3(entry.x, 0.0, entry.y) * uRoomScale);
  return gate * sunPastBowls(entry, 0.050 + uSunSoftness) * (threads + moving * 0.55);
}

float skyPastBowl(vec2 p) {
  vec4 bowl = nearestBowl(p);
  float clearance = mix(9.0, length(p - bowl.xy) - bowl.z * 0.9, bowl.w);
  return 1.0 - 0.72 * (1.0 - smoothstep(-0.32, 0.55, clearance));
}

vec3 underwaterRadiance(vec3 p, vec3 ray, vec4 bowl) {
  float radius = uPoolData.z;
  float toFloor = WATER_DEPTH / max(-ray.y, 0.05);
  float a = dot(ray.xz, ray.xz) + 0.00001;
  float b = dot(p.xz, ray.xz);
  float toWall = (-b + sqrt(max(b * b - a * (dot(p.xz, p.xz) - radius * radius), 0.0))) / a;
  float onWall = step(toWall, toFloor);
  float t = min(toFloor, toWall);

  // The submerged part of the nearest hull, as a flattened ellipsoid.
  vec3 squash = 1.0 / vec3(max(bowl.z, 0.05) * HULL_RADIUS, max(bowl.z, 0.05) * HULL_DEPTH, max(bowl.z, 0.05) * HULL_RADIUS);
  vec3 center = vec3(bowl.x, 0.0, bowl.y);
  vec3 eo = (p - center) * squash;
  vec3 ed = ray * squash;
  float ha = dot(ed, ed);
  float hb = dot(eo, ed);
  float inside = hb * hb - ha * (dot(eo, eo) - 1.0);
  float toHull = (-hb - sqrt(max(inside, 0.0))) / ha;
  float onHull = step(0.0, inside) * step(0.0, toHull) * step(toHull, t) * bowl.w;

  vec3 q = p + ray * t;
  float slant = 1.0 / 1.333;
  vec3 sunward = normalize(vec3(uSunDirection.x * slant, sqrt(1.0 - dot(uSunDirection.xz, uSunDirection.xz) * slant * slant), uSunDirection.z * slant));
  vec2 entry = q.xz + sunward.xz / sunward.y * (-q.y);
  float sun = sunUnderwater(entry);
  float sky = skyPastBowl(q.xz);

  // A pale liner of small glazed tiles; the grout is what makes the bending of
  // the light legible.
  float around = atan(q.z, q.x) * radius;
  vec2 tiled = mix(q.xz, vec2(around, q.y), onWall);
  float pixel = uPixelAngle * (t + length(p - cameraPosition));
  float grout = max(seam(tiled.x, uTileSize, 0.0085, pixel), seam(tiled.y, uTileSize, 0.0085, pixel));
  vec2 tileId = floor(tiled / uTileSize + 0.5);
  float tileTone = noise4(tileId * vec2(3.71, 5.93)).r;
  float worn = noise4(tiled * 0.7).g;
  vec3 liner = uLinerAlbedo * (0.90 + tileTone * 0.14 + worn * 0.08) * (1.0 - grout * 0.24);

  float corner = 0.72 + 0.28 * smoothstep(0.0, 0.55, radius - length(q.xz) + onWall * (q.y + WATER_DEPTH));
  vec3 wallNormal = vec3(-q.x, 0.0, -q.z) / radius;
  float facing = mix(uSunDirection.y, max(dot(wallNormal, sunward), 0.0), onWall);
  vec3 light = uSunIrradiance * facing * 0.95 * sun + uSkyIrradiance * mix(0.92, 0.55, onWall) * sky * corner;
  vec3 floorLight = lambert(liner, light);

  // Beer-Lambert absorption down with the light and back up with the view.
  vec3 lightPath = exp(uAbsorption * q.y * 1.15);
  vec3 body = uLinerAlbedo * (uSunIrradiance * uSunDirection.y * 0.030 + uSkyIrradiance * 0.034);
  vec3 through = floorLight * lightPath * exp(-uAbsorption * t) + body * (1.0 - exp(-t * vec3(0.8, 0.8, 0.8)));

  vec3 h = p + ray * toHull;
  vec3 hullNormal = normalize((h - center) * squash * squash);
  float hullSun = max(dot(hullNormal, sunward), 0.0) * sunGate(h * uRoomScale);
  vec3 bounce = uLinerAlbedo * (uSunIrradiance * uSunDirection.y * 0.42 + uSkyIrradiance * 0.45);
  vec3 hull = lambert(vec3(0.86, 0.84, 0.79), uSunIrradiance * hullSun + bounce + uSkyIrradiance * 0.18)
    * exp(-uAbsorption * (toHull - h.y));

  return mix(through, hull, onHull);
}

vec3 waterRadiance(vec3 p) {
  vec4 bowl = nearestBowl(p.xz);
  vec2 tilt = surfaceTilt(p.xz, bowl);
  vec3 normal = normalize(vec3(tilt.x, 1.0, tilt.y));
  vec3 view = normalize(p - cameraPosition);
  float facing = max(-dot(view, normal), 0.02);
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);

  vec3 mirrored = reflect(view, normal);
  mirrored = normalize(vec3(mirrored.x, max(abs(mirrored.y), 0.02), mirrored.z));
  float range = length(p - cameraPosition);
  vec3 room = roomRadiance(p * uRoomScale, mirrored, uPixelAngle * 2.0 + range * 0.00006) * uSceneDim;
  vec4 screen = uReflectionMatrix * vec4(p.x + tilt.x * 0.55, 0.0, p.z + tilt.y * 0.55, 1.0);
  vec4 bowls = texture2D(uReflectionMap, screen.xy / screen.w);
  vec3 reflected = room * (1.0 - bowls.a) + bowls.rgb;

  float glint = pow(max(dot(mirrored, uSunDirection), 0.0), 1400.0) * sunGate(p * uRoomScale) * step(uSunSoftness, 0.1);
  reflected = reflected + uSunIrradiance * glint * 60.0 * uSceneDim * (1.0 - bowls.a);

  vec3 bent = refract(view, normal, 0.75);
  vec3 refracted = underwaterRadiance(p, bent, bowl) * uSceneDim;
  return mix(refracted, reflected, fresnel);
}
