import * as THREE from "three";
import { bowlImpactFollowsWall, bowlImpactRimInnerRadius, bowlLatheSegments } from "../config";
import { bowlDraft, getBowlHeight } from "./tuning";

// Shared bowl profiles. The render path instances these unit-radius geometries
// and applies per-bowl transforms instead of allocating geometry per bowl.

// Points down each wall of a bowl.
const wallSteps = 10;

// How far a draped flare curls over the outside of the rounded
// rim, as a fraction of bowl height (the lip's outer base sits at ~1.0). Just
// below 1.0 wraps the rim's outer edge without running down the main bowl.
const rimOuterDrape = 0.96;

function getBowlRimRoundness(radius: number) {
  return Math.max(0.018, radius * 0.030);
}

export function getBowlRimY(radius: number) {
  return getBowlHeight(radius) + getBowlRimRoundness(radius);
}

function createBowlShellProfile(radius: number) {
  const height = getBowlHeight(radius);
  const rimRoundness = getBowlRimRoundness(radius);

  // The rim lip is a shallow arc bridging the outer and inner walls so the
  // profile never pinches into a knife edge at the top.
  const rimOuterX = radius * 0.985;
  const rimInnerX = radius * 0.940;
  const rimCenterX = (rimOuterX + rimInnerX) / 2;
  const rimHalfWidth = (rimOuterX - rimInnerX) / 2;
  const rimLip = (t: number) => {
    const angle = t * Math.PI;
    return new THREE.Vector2(
      rimCenterX + Math.cos(angle) * rimHalfWidth,
      height + Math.sin(angle) * rimRoundness,
    );
  };

  const outer = [
    ...createCurvedWall(radius * 0.998, height * 0.88, height * 0.03, 2.6).reverse(),
    rimLip(0),
    rimLip(0.25),
    rimLip(0.5),
  ];
  const inner = [
    rimLip(0.75),
    ...createCurvedWall(rimInnerX, height, height * 0.1, 2.7),
  ];
  return { full: [...outer, ...inner], outer, inner, rimY: height + rimRoundness };
}

// A superellipse from the widest point down to the center of the base: the
// continuous curve of a thrown bowl, with no facets for light to catch on.
function createCurvedWall(widest: number, top: number, bottom: number, exponent: number) {
  return Array.from({ length: wallSteps + 1 }, (_, step) => {
    const angle = (step / wallSteps) * Math.PI * 0.5;
    const across = step === wallSteps ? 0 : Math.cos(angle) ** (2 / exponent);
    const down = Math.sin(angle) ** (2 / exponent);
    return new THREE.Vector2(widest * across, top - (top - bottom) * down);
  });
}

// Where the water's surface meets the middle of the wall, for a unit bowl
// whose base sits `depth` below the water. 0 once the rim is under.
export function getWaterlineRadius(depth: number) {
  const { outer, inner, rimY } = createBowlShellProfile(1);
  if (depth >= rimY) {
    return 0;
  }
  const outerRadius = sampleWallRadius(outer, depth);
  // The very crest of the lip belongs to the outer curve alone.
  const innerRadius = sampleWallRadius(inner, depth) || outerRadius;
  return (outerRadius + innerRadius) / 2;
}

function sampleWallRadius(wall: THREE.Vector2[], height: number) {
  for (let i = 0; i < wall.length - 1; i += 1) {
    const a = wall[i];
    const b = wall[i + 1];
    if ((height - a.y) * (height - b.y) <= 0 && a.y !== b.y) {
      return THREE.MathUtils.lerp(a.x, b.x, (height - a.y) / (b.y - a.y));
    }
  }
  return 0;
}

// What the room's shaders need to know of the bowl's shape, for radius 1.
export function getBowlShape() {
  const { outer, inner, rimY } = createBowlShellProfile(1);
  // The three points of the lip follow the wall.
  const lipOuter = outer[outer.length - 3];
  const widest = outer[outer.length - 4];
  return {
    draft: bowlDraft,
    // Where the outside of the wall meets the water.
    waterlineRadius: sampleWallRadius(outer, bowlDraft),
    rimRadius: lipOuter.x,
    rimHeight: rimY,
    widestHeight: widest.y,
    rimFreeboard: rimY - bowlDraft,
    // The point of the lip that casts its shadow into the bowl: just inside
    // the crown.
    lip: inner[0],
  };
}

// Height of the bowl's inner/outer wall at a given radius, walking a descending
// profile polyline. Used to seat the hero rim band on the real wall surface.
function sampleWallHeight(wall: THREE.Vector2[], radius: number) {
  for (let i = 0; i < wall.length - 1; i += 1) {
    const a = wall[i];
    const b = wall[i + 1];
    if (radius <= a.x && radius >= b.x) {
      return THREE.MathUtils.lerp(a.y, b.y, (radius - a.x) / (b.x - a.x));
    }
  }
  return wall[wall.length - 1].y;
}

// Push each profile point along its outward surface normal. A flat vertical
// lift barely clears the near-vertical rim walls, so the band still z-fights
// the shell; a normal offset floats it a consistent margin proud of the
// porcelain the whole way round the lip. The arch runs inner edge -> crown ->
// outer edge, so the (-tangent.y, tangent.x) perpendicular consistently points
// to the air side.
function offsetAlongNormals(points: THREE.Vector2[], margin: number) {
  const last = points.length - 1;
  return points.map((point, i) => {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(last, i + 1)];
    const tangent = new THREE.Vector2(next.x - prev.x, next.y - prev.y);
    if (tangent.lengthSq() < 1e-8) {
      return point.clone();
    }
    tangent.normalize();
    return new THREE.Vector2(
      point.x - tangent.y * margin,
      point.y + tangent.x * margin,
    );
  });
}

// A high-resolution lathe band that traces the bowl's actual rounded rim: up
// the inner wall from the impulse inner radius, over the crowned lip, and down
// to the pool-facing edge. Unlike the shared flat RingGeometry, this drapes the
// flare onto the true rim contour, for the hero and, on phones, for every bowl.
// Built at unit radius so the resonance shader's radius math (which reads raw
// position.xz) stays in the same 0..1 space as the flat ring.
export function createDrapedRimGeometry(segments: number) {
  const profile = createBowlShellProfile(1);
  const { inner, outer } = profile;

  // Rim lip arc, as authored in the shell profile: the last three `outer`
  // points are rimLip(0 / 0.25 / 0.5), the first two `inner` points are
  // rimLip(0.75 / 1).
  const lipInner = inner[1]; // rimLip(1): inner edge of the lip
  const lipInnerMid = inner[0]; // rimLip(0.75)
  const lipPeak = outer[outer.length - 1]; // rimLip(0.5): crown
  const lipOuterMid = outer[outer.length - 2]; // rimLip(0.25)
  const lipOuter = outer[outer.length - 3]; // rimLip(0): outer base of the lip
  const outerWall = outer[outer.length - 4]; // widest bulge, just below the lip

  // Seat the inner edge on the real inner wall at the impulse inner radius.
  const innerWall = inner.slice(1);
  const innerEdgeY = sampleWallHeight(innerWall, bowlImpactRimInnerRadius);

  // Curl the outer edge just over the outside of the rounded lip, down toward
  // the top of the outer wall but no further, so the flare drapes the rim and
  // not the main bowl body.
  const outerCurlY = getBowlHeight(1) * rimOuterDrape;
  const curlT = (outerCurlY - lipOuter.y) / (outerWall.y - lipOuter.y);
  const outerCurlX = THREE.MathUtils.lerp(lipOuter.x, outerWall.x, curlT);

  // Stored peak-relative so placement can anchor the crown at getBowlRimY,
  // matching the instanced rim's plane.
  const peakY = profile.rimY;
  const at = (point: THREE.Vector2) =>
    new THREE.Vector2(point.x, point.y - peakY);

  const surface = [
    at(new THREE.Vector2(bowlImpactRimInnerRadius, innerEdgeY)),
    at(lipInner),
    at(lipInnerMid),
    at(lipPeak),
    at(lipOuterMid),
    at(lipOuter),
    at(new THREE.Vector2(outerCurlX, outerCurlY)),
  ];

  // Float the band clear of the porcelain along the surface normal so the
  // additive flare never z-fights the shell it hugs.
  const band = offsetAlongNormals(surface, getBowlRimRoundness(1) * 0.9);
  return new THREE.LatheGeometry(band, segments);
}

export function createInstancedBowlShellGeometry(segments: number) {
  const profile = createBowlShellProfile(1);
  // aBowlForm: x is 1 on the inner wall, y is depth inside the bowl from the
  // rim (0) to the base (near 1). Lathes store one whole profile per segment.
  const geometry = new THREE.LatheGeometry(profile.full, segments);
  const firstInnerPoint = profile.outer.length + 2;
  const form = new Float32Array((segments + 1) * profile.full.length * 2);
  for (let i = 0; i < form.length / 2; i += 1) {
    const point = i % profile.full.length;
    if (point >= firstInnerPoint) {
      form[i * 2] = 1;
      form[i * 2 + 1] = 1 - profile.full[point].y / profile.rimY;
    }
  }
  geometry.setAttribute("aBowlForm", new THREE.BufferAttribute(form, 2));
  return geometry;
}

export function createInstancedBowlRimGeometry() {
  if (bowlImpactFollowsWall) {
    return createDrapedRimGeometry(bowlLatheSegments);
  }

  const geometry = new THREE.RingGeometry(bowlImpactRimInnerRadius, 1.0, bowlLatheSegments, 1);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}
